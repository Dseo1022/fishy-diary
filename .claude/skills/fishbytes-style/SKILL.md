---
name: fishbytes-style
description: How FishBytes looks and talks. Use before changing any screen, card, color, icon or label in this app.
---

# FishBytes style

A pixel-art fishing diary set in a lake. The pixel feeling comes from the lettering, icons and scenery. The things you hold and read, the catch cards, are smooth and calm.

## Catch cards
- Smooth rounded corners: 16px in the gallery, 24px when open. The owner compared these with stepped pixel corners and chose smooth.
- A 2px edge. The edge and the card take their colors from the sky at catch time (`data-sky`: dawn, day, dusk, night), in the gallery and when open. The owner picked this over one color for every card. A catch with no time is lake blue.
- Gold is only for keyboard focus, a just-logged catch and personal bests.
- No tape, pins or other props holding a card up. The owner had the tape removed.
- Photos run to the edges of the card. No frame inside a frame.
- Details are plain rows, label then value. Don't put each fact in its own box.
- Hide a row that has no value. Missing length or weight shows an "Add length" or "Add weight" link.
- The sky at catch time is a wash of color under the photo that fades into the card. Keep it, with clouds or rain from the logged weather. The sun and moon are always whole: low at dawn and dusk, high at midday, never tucked behind the photo. The owner reported a half-hidden sun as a bug.

## Type
- Pixelify Sans for names, labels and buttons.
- VT323 for dates and measurements in the catch view. In Pixelify Sans, "2026" and "25" are hard to read.
- Press Start 2P only for the logo.

## Icons and words
- Pixel icons from the sprite in `index.html`. No emoji.
- Short, plain, friendly sentences. Buttons say what happens: "Edit", "Delete", "Add length".

## Before you build
- The owner likes to talk through big visual changes first. Make a separate preview they can try, with the choices side by side, and wait for their pick.
- Check with odd data too: a very wide photo, no photo, no size, no date, a long note, a 360px screen.
