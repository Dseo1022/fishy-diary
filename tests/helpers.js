// Shared setup: the app's photo libraries and fonts come from CDNs, so tests serve the
// libraries from node_modules and skip the fonts. That keeps them fast and offline.
const path = require('path');
const { test: base, expect } = require('@playwright/test');

const lib = p => path.join(__dirname, '..', 'node_modules', p);

async function offline(page) {
  await page.route('**/cropper.min.js', r => r.fulfill({ path: lib('cropperjs/dist/cropper.min.js'), contentType: 'text/javascript' }));
  await page.route('**/cropper.min.css', r => r.fulfill({ path: lib('cropperjs/dist/cropper.min.css'), contentType: 'text/css' }));
  await page.route('**/exifr@*/**', r => r.fulfill({ path: lib('exifr/dist/full.umd.js'), contentType: 'text/javascript' }));
  await page.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  return page;
}

const test = base.extend({
  page: async ({ page }, use) => {
    await use(await offline(page));
  },
});

const toast = page => page.locator('#toast');
const cards = page => page.locator('#gallery .card');
// Cards never stop floating, in the gallery or open, so skip Playwright's wait for them to hold still.
const tapCard = card => card.click({ force: true });
const tapOpen = async (page, name) => {
  await expect(page.locator('#flyer')).toHaveClass(/is-flat/);
  await page.locator('#flyer').getByRole('button', { name }).click({ force: true });
};

// Fill and save the log-a-catch form.
async function logCatch(page, { species, length, weight, photo }) {
  await page.getByRole('button', { name: 'Log a new catch' }).click();
  const form = page.locator('#catchDialog');
  await expect(form).toBeVisible();
  if (photo) {
    await page.locator('#photoInput').setInputFiles(photo);
    await expect(page.locator('#editPhoto')).toBeVisible();
  }
  await form.getByLabel('Species').fill(species);
  if (length != null) await form.getByLabel('Length').fill(String(length));
  if (weight != null) await form.getByLabel('Weight').fill(String(weight));
  await form.getByRole('button', { name: 'Save catch' }).click();
  await expect(form).toBeHidden();
}

const FISH_JPG = path.join(__dirname, 'fixtures', 'fish.jpg');

module.exports = { test, expect, offline, toast, cards, tapCard, tapOpen, logCatch, FISH_JPG };
