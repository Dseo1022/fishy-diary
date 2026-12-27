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

test('an open card holds the page still and keeps the keyboard, without being modal', async ({ page, isMobile }) => {
  await page.goto('/index.html?demo');
  await expect(cards(page)).toHaveCount(22);
  await page.evaluate(() => scrollTo(0, 400));
  await tapCard(cards(page).nth(3));
  await expect(page.locator('#detailDialog')).toHaveClass(/has-strip/);
  // a modal dialog redraws the whole page behind it, which froze phones
  expect(await page.locator('#detailDialog').evaluate(d => d.matches(':modal'))).toBe(false);
  const before = await page.evaluate(() => scrollY);
  if (!isMobile) {
    await page.mouse.move(60, 300);
    await page.mouse.wheel(0, 600);
  }
  for (const key of ['PageDown', 'End', 'ArrowDown']) await page.keyboard.press(key);
  for (let i = 0; i < 9; i++) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => !!document.activeElement.closest('#detailDialog'))).toBe(true);
  }
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => scrollY)).toBe(before);
  await page.keyboard.press('Escape');
  await expect(page.locator('#detailDialog')).toBeHidden();
});

test('phones skip drawing unseen cards without moving anything', async ({ page, isMobile }) => {
  await page.goto('/index.html?demo');
  await expect(cards(page)).toHaveCount(22);
  await expect(page.locator('.is-tucked')).toHaveCount(isMobile ? 1 : 0);
  const height = () => page.evaluate(() => document.documentElement.scrollHeight);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400); // the heights are taken once more when the font is in
  const start = await height();
  for (const y of [1200, 2400, 3600]) {
    await page.evaluate(y => scrollTo(0, y), y);
    await page.waitForTimeout(100);
    expect(Math.abs(await height() - start)).toBeLessThanOrEqual(1);
  }
});

test('the sun, moon and clouds are never cut off, at any hour or weather', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/index.html?demo');
  await expect(cards(page)).toHaveCount(22);
  await tapCard(cards(page).first());
  await expect(detail(page)).toBeVisible();
  const cut = await page.evaluate(() => {
    const wash = document.querySelector('#detailBody .wash'), box = wash.getBoundingClientRect(), out = [];
    for (const hour of ['dawn', 'day', 'dusk', 'night']) for (const sky of ['', 'partly', 'cloudy', 'windy', 'snowy']) {
      wash.className = `wash wash-${hour}`;
      wash.dataset.weather = sky;
      for (const part of ['.orb', '.c1', '.c2']) {
        const el = wash.querySelector(part), r = el.getBoundingClientRect();
        if (r.width && (r.top < box.top || r.bottom > box.bottom || r.left < box.left || r.right > box.right)) out.push(`${hour} ${sky} ${part}`);
      }
    }
    return out;
  });
  expect(cut).toEqual([]);
});

test('opening another card right after closing one keeps it open', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/index.html?demo');
  await expect(cards(page)).toHaveCount(22);
  // the browser reports a close a moment late, which used to shut the next card
  await page.evaluate(() => {
    const all = document.querySelectorAll('#gallery .card');
    all[0].click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    all[1].click();
  });
  await page.waitForTimeout(300);
  await expect(detail(page)).toBeVisible();
});
