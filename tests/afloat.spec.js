const { test, expect, cards, tapCard } = require('./helpers');

const poses = page => page.evaluate(() =>
  [...document.querySelectorAll('.raft')].map(r => getComputedStyle(r).transform));
const floating = page => page.evaluate(() =>
  [...document.querySelectorAll('.raft')].filter(r => r.getAnimations().length).length);

test.beforeEach(async ({ page }) => {
  await page.goto('/index.html?demo');
  await expect(cards(page)).toHaveCount(22);
});

test('cards on screen float by themselves and the rest stay still', async ({ page }) => {
  await expect.poll(() => floating(page)).toBeGreaterThan(1);
  expect(await floating(page)).toBeLessThan(22);
  const before = await poses(page);
  await expect.poll(async () => (await poses(page))[0]).not.toBe(before[0]);
  expect((await poses(page))[21]).toBe('none');
});

test('scrolling stirs the cards, then they go back to floating', async ({ page }) => {
  await expect.poll(() => floating(page)).toBeGreaterThan(1);
  await page.evaluate(() => scrollBy(0, 120));
  await expect(page.locator('.raft[style*="perspective"]').first()).toBeAttached();
  await expect(page.locator('.raft[style*="perspective"]')).toHaveCount(0);
  expect(await floating(page)).toBeGreaterThan(1);
});

test('a card leaves and lands without a jump', async ({ page }) => {
  await expect.poll(() => floating(page)).toBeGreaterThan(1);
  await tapCard(cards(page).first());
  await expect(page.locator('#flyer')).toHaveClass(/is-flat/);
  expect(await page.locator('.raft').first().evaluate(r => r.getAnimations().length)).toBe(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#detailDialog')).toBeHidden();
  await expect.poll(() => page.locator('.raft').first().evaluate(r => r.getAnimations().length)).toBe(1);
});

test('with reduced motion no card moves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => scrollBy(0, 120));
  await expect.poll(() => floating(page)).toBe(0);
  expect(new Set(await poses(page))).toEqual(new Set(['none']));
});
