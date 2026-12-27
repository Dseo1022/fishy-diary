const { test, expect, cards, tapCard, tapOpen } = require('./helpers');

const detail = page => page.locator('#detailDialog');
const leftovers = page => page.evaluate(() =>
  document.querySelectorAll('.is-out, #flyerFront > *').length);

test.beforeEach(async ({ page }) => {
  await page.goto('/index.html?demo');
  await expect(cards(page)).toHaveCount(22);
});

test('a card turns over to its details and back into its place', async ({ page }) => {
  const card = cards(page).first();
  await tapCard(card);
  await expect(page.locator('#flyer').getByRole('heading', { name: 'Largemouth Bass' })).toBeVisible();
  await expect(page.locator('#flyer').getByText('Caught at dusk')).toBeVisible();
  await expect(page.locator('#flyer')).toHaveClass(/is-flat/);

  await tapOpen(page, 'Close');
  await expect(detail(page)).toBeHidden();
  await expect(card).toBeVisible();
  await expect(card).toBeFocused();
  expect(await leftovers(page)).toBe(0);
});

test('pressing Escape halfway through the turn sends the card back', async ({ page }) => {
  await tapCard(cards(page).first());
  // mid-turn: the card is in the air, and the lake behind it keeps moving
  const mid = await page.evaluate(() => ({
    turning: document.querySelector('#flyer').getAnimations().length,
    bubbles: getComputedStyle(document.querySelector('.bubbles span')).animationPlayState,
  }));
  expect(mid).toEqual({ turning: 1, bubbles: 'running' });
  await page.keyboard.press('Escape');
  await expect(detail(page)).toBeHidden();
  expect(await leftovers(page)).toBe(0);

  await tapCard(cards(page).nth(1));
  await expect(page.locator('#flyer').getByRole('heading', { name: 'Bluegill' })).toBeVisible();
});

test('a catch opens from Stats too, and tapping outside closes it', async ({ page }) => {
  await page.locator('[data-view="stats"]').first().click();
  await page.locator('.pb-item').first().click();
  await expect(page.locator('#flyer')).toHaveClass(/is-flat/);
  await expect(page.locator('#flyer').getByText('Personal best')).toBeVisible();
  await page.mouse.click(4, 4);
  await expect(detail(page)).toBeHidden();
  expect(await leftovers(page)).toBe(0);
});

test('with reduced motion the card opens and closes at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await tapCard(cards(page).first());
  await expect(page.locator('#flyer').getByRole('button', { name: 'Edit' })).toBeVisible();
  expect(await page.locator('#flyer').evaluate(f => f.getAnimations().length)).toBe(0);
  await page.keyboard.press('Escape');
  await expect(detail(page)).toBeHidden();
});

test('a very wide photo still opens centred on the screen', async ({ page }) => {
  await tapCard(cards(page).filter({ hasText: 'Pickerel' }).first());
  await expect(page.locator('#flyer')).toHaveClass(/is-flat/);
  const off = await page.locator('#flyer').evaluate(f => {
    const r = f.getBoundingClientRect();
    return Math.abs(r.left - (document.documentElement.clientWidth - r.right));
  });
  expect(off).toBeLessThan(2);
});

test('a card keeps the color of its time of day when it opens', async ({ page }) => {
  const night = page.locator('#gallery .card[data-sky="night"]').first();
  await expect(cards(page).first()).toHaveAttribute('data-sky', 'dusk');
  await tapCard(night);
  await expect(page.locator('#flyer').getByText('Caught at night')).toBeVisible();
  await expect(page.locator('#flyer')).toHaveAttribute('data-sky', 'night');
});
