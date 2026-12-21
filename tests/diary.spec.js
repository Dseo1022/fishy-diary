const { test, expect, toast, cards, logCatch } = require('./helpers');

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

  await cards(page).first().click();
  const detail = page.locator('#detailDialog');
  await detail.getByRole('button', { name: 'Edit' }).click();
  const form = page.locator('#catchDialog');
  await form.getByLabel('Length').fill('5');
  await form.getByRole('button', { name: 'Save catch' }).click();
  await expect(toast(page)).toHaveText('Catch updated');
  await expect(cards(page).getByText('5 in')).toBeVisible();

  page.once('dialog', d => d.accept());
  await cards(page).first().click();
  await detail.getByRole('button', { name: 'Delete' }).click();
  await expect(toast(page)).toHaveText('Catch released');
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

test('sound stays off and downloads nothing until switched on', async ({ page }) => {
  const soundRequests = [];
  page.on('request', r => { if (r.url().includes('/sounds/')) soundRequests.push(r.url()); });

  const toggle = page.getByRole('button', { name: 'Sound effects' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await logCatch(page, { species: 'Perch', length: 8 });
  await expect(cards(page)).toHaveCount(1);
  expect(soundRequests).toHaveLength(0);

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(toast(page)).toHaveText('Sound on');
  await expect.poll(() => soundRequests.length).toBeGreaterThan(0);

  await page.reload();
  await expect(page.getByRole('button', { name: 'Sound effects' })).toHaveAttribute('aria-pressed', 'true');
});
