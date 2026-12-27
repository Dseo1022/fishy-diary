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

test('scrolling stirs the cards on a computer, then they go back to floating', async ({ page, isMobile }) => {
  test.skip(isMobile, 'touch screens only float');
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

test('on a touch screen, holding and swiping leave the cards alone', async ({ page, isMobile, browserName }) => {
  test.skip(!isMobile || browserName !== 'chromium', 'needs touch input');
  await expect.poll(() => floating(page)).toBeGreaterThan(1);
  const touch = await page.context().newCDPSession(page);
  const send = (type, x, y) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: x ? [{ x, y }] : [] });
  const box = await cards(page).nth(1).boundingBox();
  let x = box.x + box.width * 0.8;
  const y = box.y + box.height / 2;
  await send('touchStart', x, y);
  await page.waitForTimeout(300);
  for (let i = 0; i < 12; i++) await send('touchMove', x -= 20, y);
  const seen = await page.evaluate(() => ({
    handled: document.querySelectorAll('.is-leaning, .is-lit, .raft[style*="perspective"]').length,
    sideways: visualViewport.offsetLeft + scrollX,
  }));
  await send('touchEnd');
  expect(seen).toEqual({ handled: 0, sideways: 0 });
  await page.evaluate(() => scrollBy(0, 150));
  await page.waitForTimeout(100);
  expect(await page.locator('.raft[style*="perspective"]').count()).toBe(0);
});

test('the page stays put behind an open card', async ({ page }) => {
  await tapCard(cards(page).first());
  await expect(page.locator('#flyer')).toHaveClass(/is-flat/);
  const before = await page.evaluate(() => scrollY);
  await page.mouse.move(5, 5);
  if (!page.viewportSize() || page.viewportSize().width > 600) await page.mouse.wheel(0, 400);
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => scrollY)).toBe(before);
});

test('the bobber glides to where you are in the diary', async ({ page }) => {
  const steps = await page.evaluate(() => new Promise(done => {
    const bob = document.querySelector('#gaugeBob'), seen = [];
    scrollTo(0, (document.documentElement.scrollHeight - innerHeight) / 2);
    const look = () => {
      seen.push(bob.getBoundingClientRect().top);
      if (seen.length < 12) requestAnimationFrame(look); else done(seen);
    };
    look();
  }));
  expect(new Set(steps.map(Math.round)).size, 'several steps, not one jump').toBeGreaterThan(3);
  await expect.poll(() => page.evaluate(() => {
    const track = document.querySelector('#gauge').getBoundingClientRect();
    const bob = document.querySelector('#gaugeBob').getBoundingClientRect();
    const here = scrollY / (document.documentElement.scrollHeight - innerHeight);
    return Math.abs((bob.top + bob.height / 2 - track.top) / track.height - here);
  })).toBeLessThan(0.01);
});
