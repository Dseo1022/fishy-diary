const { test, expect, toast, cards, tapCard, logCatch } = require('./helpers');

test('the sample diary shows 22 catches with photos', async ({ page }) => {
  await page.goto('/index.html?demo');
  await expect(page.getByText('Sample diary: nothing here is saved.')).toBeVisible();
  await expect(cards(page)).toHaveCount(22);

  const firstPhoto = cards(page).first().locator('img');
  await expect.poll(() => firstPhoto.evaluate(i => i.naturalWidth)).toBeGreaterThan(0);

  await tapCard(cards(page).first());
  const photo = page.locator('#detailDialog .detail-photo img');
  await expect.poll(() => photo.evaluate(i => i.naturalWidth)).toBeGreaterThan(0);
});

test('nothing done in the sample diary is saved', async ({ page }) => {
  await page.goto('/index.html?demo');
  await expect(cards(page)).toHaveCount(22);
  await logCatch(page, { species: 'Sunfish', length: 5 });
  await expect(toast(page)).toHaveText('Your first Sunfish in the diary!');
  await expect(cards(page)).toHaveCount(23);

  await page.reload();
  await expect(cards(page)).toHaveCount(22);

  await page.goto('/index.html');
  await expect(page.getByText('No catches yet!')).toBeVisible();
  await expect(cards(page)).toHaveCount(0);
});

test('a backup of the sample diary keeps its photos in a real diary', async ({ page }) => {
  await page.goto('/index.html?demo');
  await expect(cards(page)).toHaveCount(22);
  await page.getByRole('button', { name: 'Stats' }).click();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Save backup' }).click(),
  ]);
  const file = await download.path();

  await page.goto('/index.html');
  await page.getByRole('button', { name: 'Stats' }).click();
  await page.locator('#importInput').setInputFiles(file);
  await expect(toast(page)).toHaveText('Restored 22 catches');
  await page.getByRole('button', { name: 'Catches' }).click();
  await expect(cards(page).locator('img')).toHaveCount(22);
});

test('background fish keep swimming after leaving the screen', async ({ page }) => {
  await page.goto('/index.html?demo');
  await expect(cards(page)).toHaveCount(22);
  // Fast-forward the first fish's swim so it sits past the right edge.
  const fish = page.locator('.swimmer').first();
  await fish.evaluate(el => el.getAnimations()[0].currentTime = el.getAnimations()[0].effect.getTiming().duration * 0.99);
  await page.waitForTimeout(300);
  expect(await fish.evaluate(el => el.getAnimations()[0].playState)).toBe('running');
});
