const fs = require('fs');
const { test, expect, offline, toast, cards, logCatch, FISH_JPG } = require('./helpers');

test('cropping a picked photo to a square', async ({ page }) => {
  await page.goto('/index.html');
  await page.getByRole('button', { name: 'Log a new catch' }).click();
  await page.locator('#photoInput').setInputFiles(FISH_JPG);

  const preview = page.locator('#photoDrop img');
  await expect(preview).toBeVisible();
  // The 1600x1000 test photo is kept at 1280 px wide.
  await expect.poll(() => preview.evaluate(i => [i.naturalWidth, i.naturalHeight])).toEqual([1280, 800]);

  await page.locator('#editPhoto').click();
  const editor = page.locator('#editorDialog');
  await expect(editor.locator('.cropper-container')).toBeVisible();
  await editor.getByRole('button', { name: 'Turn right' }).click();
  await editor.getByText('Square').click();
  await editor.getByRole('button', { name: 'Use this photo' }).click();
  await expect(editor).toBeHidden();

  await expect.poll(() => preview.evaluate(i => i.naturalWidth === i.naturalHeight && i.naturalWidth > 0)).toBe(true);

  await page.locator('#catchDialog').getByLabel('Species').fill('Bluegill');
  await page.locator('#catchDialog').getByRole('button', { name: 'Save catch' }).click();
  await expect(cards(page).locator('img')).toBeVisible();
});

test('a backup restores into an empty diary', async ({ page, browser }) => {
  await page.goto('/index.html');
  await logCatch(page, { species: 'Bowfin', length: 14, photo: FISH_JPG });
  await logCatch(page, { species: 'Croaker', weight: 1.3 });
  await expect(cards(page)).toHaveCount(2);

  await page.getByRole('button', { name: 'Stats' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save backup' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^fishbytes-\d{4}-\d{2}-\d{2}\.json$/);
  const file = await download.path();
  expect(JSON.parse(fs.readFileSync(file, 'utf8')).catches).toHaveLength(2);

  // A separate browser profile starts with no catches.
  const fresh = await browser.newContext();
  const other = await offline(await fresh.newPage());
  await other.goto('/index.html');
  await expect(other.getByText('No catches yet!')).toBeVisible();
  await other.getByRole('button', { name: 'Stats' }).click();
  await other.locator('#importInput').setInputFiles(file);
  await expect(toast(other)).toHaveText('Restored 2 catches');
  await other.getByRole('button', { name: 'Catches' }).click();
  await expect(cards(other)).toHaveCount(2);
  await expect(cards(other).locator('img')).toHaveCount(1);
  await fresh.close();
});

test('a file that is not a backup is refused', async ({ page }) => {
  await page.goto('/index.html');
  await page.getByRole('button', { name: 'Stats' }).click();
  await page.locator('#importInput').setInputFiles({ name: 'notes.json', mimeType: 'application/json', buffer: Buffer.from('{"hello": 1}') });
  await expect(toast(page)).toHaveText("That doesn't look like a FishBytes backup");
});
