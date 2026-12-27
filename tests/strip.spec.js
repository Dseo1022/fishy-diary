// Moving between open catches: swipes, arrow keys, arrow buttons, and the card's own small movements.
const { test, expect, cards, tapCard, tapOpen } = require('./helpers');

const heading = page => page.locator('#flyer h2');
const openId = page => page.locator('#detailBody').getAttribute('data-id');
const cardId = (page, i) => cards(page).nth(i).getAttribute('data-open');
const resting = page => page.waitForFunction(() =>
  !document.querySelector('#pageNow').getAnimations().length && !document.querySelector('#pageNow').style.transform);

async function open(page, i = 0) {
  await tapCard(cards(page).nth(i));
  await expect(page.locator('#detailDialog')).toHaveClass(/has-strip/);
}
async function swipe(page, dx, { steps = 8, dy = 0 } = {}) {
  const touch = await page.context().newCDPSession(page);
  const { width, height } = page.viewportSize();
  let x = width / 2 - dx / 2, y = height / 2;
  const send = (type, points) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  await send('touchStart', [{ x, y }]);
  for (let i = 0; i < steps; i++) await send('touchMove', [{ x: x += dx / steps, y: y += dy / steps }]);
  await send('touchEnd', []);
}

test.beforeEach(async ({ page }) => {
  await page.goto('/index.html?demo');
  await expect(cards(page)).toHaveCount(22);
});

test('arrow keys move through the catches and closing lands on the last one', async ({ page }) => {
  await open(page);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => openId(page)).toBe(await cardId(page, 1));
  await resting(page);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight'); // pressed again mid-slide
  await expect.poll(() => openId(page)).toBe(await cardId(page, 3));
  await resting(page);
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => openId(page)).toBe(await cardId(page, 2));
  await resting(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('#detailDialog')).toBeHidden();
  await expect(cards(page).nth(2)).toBeFocused();
  await expect(cards(page).nth(2)).toBeInViewport();
  expect(await page.locator('.is-out').count()).toBe(0);
});

test('the gallery follows, even many catches later', async ({ page }) => {
  await open(page);
  for (let i = 1; i <= 12; i++) {
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => openId(page), { intervals: [50] }).toBe(await cardId(page, i));
  }
  await page.keyboard.press('Escape');
  await expect(page.locator('#detailDialog')).toBeHidden();
  await expect(cards(page).nth(12)).toBeInViewport({ ratio: 0.9 });
  await expect(cards(page).nth(12)).toBeVisible();
});

test('the first and last catch give a little and stay', async ({ page }) => {
  await open(page);
  const first = await openId(page);
  await expect(page.getByRole('button', { name: 'Previous catch' })).toHaveAttribute('aria-disabled', 'true');
  await page.keyboard.press('ArrowLeft');
  expect(await page.locator('#pageNow').evaluate(p => p.getAnimations().length)).toBe(1);
  await resting(page);
  expect(await openId(page)).toBe(first);
});

test('the arrow buttons work on a computer', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones swipe');
  await open(page);
  await page.getByRole('button', { name: 'Next catch' }).click();
  await expect(heading(page)).toHaveText('Bluegill');
  await resting(page);
  await page.getByRole('button', { name: 'Previous catch' }).click();
  await expect(heading(page)).toHaveText('Largemouth Bass');
});

test('swiping goes to the next catch, a short drag eases back', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'needs touch input');
  await open(page);
  await swipe(page, -220);
  await expect.poll(() => openId(page)).toBe(await cardId(page, 1));
  await resting(page);
  await swipe(page, 220);
  await expect.poll(() => openId(page)).toBe(await cardId(page, 0));
  await resting(page);
  await swipe(page, 220); // nothing before the first
  await resting(page);
  expect(await openId(page)).toBe(await cardId(page, 0));
  await swipe(page, 0, { dy: -200 }); // up and down stays scrolling
  await resting(page);
  expect(await openId(page)).toBe(await cardId(page, 0));
  expect(await page.evaluate(() => visualViewport.offsetLeft + scrollX)).toBe(0);
});

test('from Stats it goes through the personal bests', async ({ page }) => {
  await page.locator('[data-view="stats"]').first().click();
  const bests = page.locator('.pb-item');
  await bests.first().click();
  await expect(page.locator('#detailDialog')).toHaveClass(/has-strip/);
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => openId(page)).toBe(await bests.nth(1).getAttribute('data-open'));
  await resting(page);
  await tapOpen(page, 'Close');
  await expect(page.locator('#detailDialog')).toBeHidden();
  await expect(bests.nth(1)).toBeFocused();
});

test('editing after moving opens the catch you are looking at', async ({ page }) => {
  await open(page);
  await page.keyboard.press('ArrowRight');
  await expect(heading(page)).toHaveText('Bluegill');
  await resting(page);
  await tapOpen(page, 'Edit');
  await expect(page.locator('#catchDialog').getByLabel('Species')).toHaveValue('Bluegill');
});

test('an open card floats, and its sky and shine move', async ({ page }) => {
  await open(page); // a personal best
  const float = () => page.locator('#flyer').evaluate(f => getComputedStyle(f).transform);
  const before = await float();
  await expect.poll(float).not.toBe(before);
  expect(await page.locator('#detailBody .wash').evaluate(w => w.getAnimations({ subtree: true }).length)).toBeGreaterThan(0);
  await expect(page.locator('#openFoil')).toHaveClass(/is-on/);
});

test('with reduced motion the next catch just appears, and nothing moves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await page.keyboard.press('ArrowRight');
  await expect(heading(page)).toHaveText('Bluegill');
  expect(await page.locator('#detailDialog').evaluate(d => d.getAnimations({ subtree: true }).length)).toBe(0);
});

test('moving along leaves nothing behind for the next flip to carry', async ({ page }) => {
  await open(page);
  for (let i = 1; i <= 3; i++) {
    await page.keyboard.press('ArrowRight');
    await expect.poll(() => openId(page), { intervals: [50] }).toBe(await cardId(page, i));
    await resting(page);
  }
  // only the open card has its full-size photo
  await expect(page.locator('#detailBody img[data-sharp]')).toHaveCount(1);
  await expect(page.locator('.page.side img[data-sharp]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#detailDialog')).toBeHidden();
  const left = await page.locator('.page').evaluateAll(all => all.map(p => [p.classList.contains('side') && !p.hidden, p.style.transform, p.getAnimations().length, p.querySelector('.veil').style.opacity]));
  expect(left).toEqual([0, 1, 2].map(() => [false, '', 0, '']));
});

test('on a computer the neighbors show only while moving', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones keep the next card peeking in');
  await open(page, 1);
  await page.waitForTimeout(500);
  const shown = () => page.locator('.page.side').evaluateAll(all => all.map(p => p.hidden ? 0 : +getComputedStyle(p).opacity));
  expect(await shown()).toEqual([0, 0]);
  await page.keyboard.press('ArrowRight');
  const middle = await page.evaluate(() => {
    const runs = [...document.querySelectorAll('.page')].flatMap(p => p.getAnimations());
    runs.forEach(a => { a.pause(); a.currentTime = 260; });
    const seen = +getComputedStyle(document.querySelector('#pageNext')).opacity;
    runs.forEach(a => a.play());
    return seen;
  });
  expect(middle).toBeGreaterThan(0.3);
  await expect.poll(() => openId(page)).toBe(await cardId(page, 2));
  await resting(page);
  await page.waitForTimeout(400);
  expect(await shown()).toEqual([0, 0]);
  // nothing is there to click beside the card, so it closes
  const box = await page.locator('#flyer').boundingBox();
  await page.mouse.click(box.x + box.width + 160, box.y + 60);
  await expect(page.locator('#detailDialog')).toBeHidden();
});

test('the gallery behind fades in step with the slide', async ({ page }) => {
  await open(page);
  await resting(page);
  const seen = () => page.evaluate(() => [...document.querySelectorAll('#gallery .card')].slice(0, 3).map(c => {
    const s = getComputedStyle(c);
    return s.visibility === 'hidden' ? 0 : +getComputedStyle(c.closest('.raft')).opacity;
  }));
  await expect.poll(seen).toEqual([0, 1, 1]);
  // at any moment of the slide, both have come exactly as far as the big card has gone
  const steps = await page.evaluate(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true }));
    const two = [...document.querySelectorAll('#gallery .raft')].slice(0, 2), big = document.querySelector('#pageNow');
    const runs = [big, ...two].flatMap(x => x.getAnimations()).filter(a => a.effect.getTiming().iterations === 1);
    runs.forEach(a => a.pause());
    const place = t => { runs.forEach(a => { a.currentTime = t; }); return new DOMMatrix(getComputedStyle(big).transform).e; };
    const whole = place(559.9);
    const out = [90, 200, 280, 360, 470].map(t => [place(t) / whole, ...two.map(c => +getComputedStyle(c).opacity)]);
    runs.forEach(a => a.play());
    return out;
  });
  for (const [gone, left, next] of steps) {
    expect(Math.abs(left - gone)).toBeLessThan(0.03);
    expect(Math.abs(next - (1 - gone))).toBeLessThan(0.03);
  }
  await resting(page);
  await expect.poll(seen).toEqual([1, 0, 1]);
  // two quick moves leave only the last card's place empty, and nothing half faded
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(150);
  await page.keyboard.press('ArrowLeft');
  await resting(page);
  await expect.poll(seen).toEqual([1, 0, 1]);
  // closing in the middle of a slide still puts every card back
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(150);
  await page.keyboard.press('Escape');
  await expect(page.locator('#detailDialog')).toBeHidden();
  expect(await seen()).toEqual([1, 1, 1]);
  expect(await page.evaluate(() => [...document.querySelectorAll('#gallery .raft')].filter(c => c.style.opacity || c.getAnimations().length > 1).length)).toBe(0);
});
