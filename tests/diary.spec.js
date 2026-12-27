const { test, expect, toast, cards, tapCard, logCatch } = require('./helpers');

test.beforeEach(async ({ page }) => {
  await page.goto('/index.html');
  await expect(page.getByText('No catches yet!')).toBeVisible();
});

test('logging a first species and then a personal best', async ({ page }) => {
  await logCatch(page, { species: 'Bluegill', length: 6 });
  await expect(toast(page)).toHaveText('Your first Bluegill in the diary!');
  await expect(cards(page)).toHaveCount(1);

  await logCatch(page, { species: 'Bluegill', length: 9 });
  await expect(toast(page)).toHaveText('New personal best Bluegill!');

  await logCatch(page, { species: 'Bluegill', length: 7 });
  await expect(toast(page)).toHaveText('Nice catch!');
  await expect(cards(page)).toHaveCount(3);

  // The 9 in fish carries the PB sticker; the others don't.
  await expect(cards(page).filter({ hasText: '9 in' }).getByText('PB')).toBeVisible();
  await expect(page.locator('#gallery .pb-sticker')).toHaveCount(1);
});

test('editing a catch and releasing it', async ({ page }) => {
  await logCatch(page, { species: 'Rock Bass' });
  await expect(cards(page)).toHaveCount(1);
  await expect(cards(page).getByText('Add a size')).toBeVisible();

  await tapCard(cards(page).first());
  const detail = page.locator('#detailDialog');
  await detail.getByRole('button', { name: 'Edit' }).click();
  const form = page.locator('#catchDialog');
  await form.getByLabel('Length').fill('5');
  await form.getByRole('button', { name: 'Save catch' }).click();
  await expect(toast(page)).toHaveText('Catch updated');
  await expect(cards(page).getByText('5 in')).toBeVisible();

  page.once('dialog', d => d.accept());
  await tapCard(cards(page).first());
  await detail.getByRole('button', { name: 'Delete' }).click();
  await expect(toast(page)).toHaveText('Catch deleted');
  await expect(cards(page)).toHaveCount(0);
});

test('switching units changes how sizes read', async ({ page }) => {
  await logCatch(page, { species: 'Pike', length: 20 });
  await expect(cards(page).getByText('20 in')).toBeVisible();

  await page.getByRole('button', { name: /in · lb/ }).click();
  await expect(page.locator('#unitToggle')).toHaveText('cm · kg');
  await expect(cards(page).getByText('50.8 cm')).toBeVisible();

  await page.reload();
  await expect(page.locator('#unitToggle')).toHaveText('cm · kg');
});
