---
name: fishbytes-motion
description: Rules for animation in FishBytes. Use before adding or changing any motion, transition, hover effect or celebration.
---

# FishBytes motion

Calm, smooth and physical. The owner found two fast spins too aggressive and asked for the splash, then the ripple, to be removed when a card closes.

## Feel
- One movement at a time, on one curve from start to finish. An easing that restarts partway makes a visible surge.
- A card turns over once (180 degrees) as a whole object. Never spin it more, and never animate only its photo.
- Opening takes 850 ms on `cubic-bezier(.4, .05, .38, 1)`, closing about 15% less. The owner chose this pace: 950 was slightly slow, and the old 700 with two spins was too aggressive.
- Closing ends quietly. No splash, ripple or bounce. The splash belongs to logging a new catch.
- Start on the tap. Use the small photo at once and swap in the sharp one after the card has settled.
- Let people change their mind: Escape or a tap outside mid-turn sends the card back.

## Keeping it smooth
- Animate only `transform` and `opacity`. No animated shadows, filters, blend modes or background positions.
- Run it with `element.animate()` in one keyframe pair, so the browser can do it without the page's help.
- Keep the lake moving while a card turns. Pausing it saved almost nothing and the owner noticed the freeze.
- Don't fetch, decode or re-render during the movement.
- With reduced motion, open and close at once.

## Before calling it smooth
- Count late frames at 1920px wide and on a phone slowed four times, opening and closing, several times each.
- Look at still frames from the middle of the movement, not only the start and end.
- A test browser is not a real device. Say so, and ask the owner how it feels on theirs.
