# FishBytes

A cute, pixel-themed fishing log that runs entirely in your browser. It's plain HTML, CSS, and JavaScript with no build step.

## Features

- Log catches with a photo, species, length, weight, location, date/time, bait or lure, weather, and a note
- Auto-fills date, time, and GPS location from photo EXIF data (via [exifr](https://github.com/MikeKovarik/exifr))
- HEIC/HEIF photo support (converted with [heic2any](https://github.com/alexcorvi/heic2any) when the browser can't display them)
- Photo editor: crop, rotate, flip, and aspect-ratio presets (via [Cropper.js](https://github.com/fengyuanchen/cropperjs))
- Gallery with a species filter and sorting by date or size. Sorted by date, it reads as a lake: newer catches near the surface, older ones deeper, grouped by season, and a bobber on the depth gauge shows how far down you are. Wide screens also name the seasons on the gauge
- Catch cards float in a slow current and tilt under a mouse. With reduced motion turned on, they stay still
- Each card is colored by the sky at the time of the catch (dawn, daylight, dusk or night). Tap it and it turns over to show the details, with a moving sky for the time of day and logged weather
- Go from one open catch to the next by swiping, with the left and right arrow keys, or with the arrow buttons
- Stats: total catches, biggest fish, most-caught species, favorite bait, and personal-best badges per species
- Switch between in/lb and cm/kg
- Backup and restore your diary as a JSON file

## Running it

Open `index.html` in a browser.

To use it on your phone, host the folder anywhere static (GitHub Pages, Netlify Drop, etc.) and open the link. On iPhone, use "Add to Home Screen" so Safari keeps your data.

## Where data lives

Catches are stored in your browser's IndexedDB, and nothing is uploaded anywhere. Each browser/device keeps its own diary, so use **Stats → Save backup** to keep a copy or move it to another device.

## Tests

The browser tests need Node and Python 3. They cover logging catches and personal bests, editing and deleting a catch, the floating cards, the card turn and moving between open catches, the photo editor, backup and restore, the sample diary and units, on a desktop and a phone screen size.

```bash
npm install
npx playwright install chromium
npm test
```
