const { test, expect, toast, cards, logCatch } = require('./helpers');

test('the sample diary shows 22 catches with photos', async ({ page }) => {
  await page.goto('/index.html?demo');
  await expect(page.getByText('Sample diary: nothing here is saved.')).toBeVisible();
  await expect(cards(page)).toHaveCount(22);

  const firstPhoto = cards(page).first().locator('img');
  await expect.poll(() => firstPhoto.evaluate(i => i.naturalWidth)).toBeGreaterThan(0);

  await cards(page).first().click();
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
