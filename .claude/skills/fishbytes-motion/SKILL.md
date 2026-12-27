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

## Cards afloat
- Cards should feel alive on phones and computers with nobody touching them. The owner chose the livelier of two strengths: 6 px bob, 3.6 degree nod, 5.2 degree turn, each card slightly behind the last.
- One animation on one layer per card (`.raft`), run by the browser. Code takes a card over only while it is hovered or, on a computer, stirred by scrolling, then hands it back at the same point of the path.
- On touch screens cards only float and personal bests glimmer. The owner had holding, tilting and scroll sway removed there.
- Only cards on or near the screen float. Reduced motion stops them all.
- Don't animate photos inside idle cards. A slow zoom on every photo made large screens drop up to half their frames.
- Compare the pointer with a card's resting place, never with the tilted card, or it shivers at the edges.
- In tests, open cards with `tapCard`. Playwright's normal click waits for them to hold still, and they never do.

## Open cards and the strip
- Open cards sit in a side-by-side strip in the order you came from, with a soft stop at each end. The owner chose this over a deck, a turn and cards drifting on a current.
- On wide screens (720px and up) the open card is alone at rest. Neighbors show only while moving: the next one comes out of the dark, the old one sinks back into it. The owner chose this over neighbors that always stay. On phones the edge of the next card still peeks in.
- Swipe on phones; arrow keys and arrow buttons on computers. Swiping between open cards is the only touch gesture on cards.
- An open card floats gently (3 px, under 2 degrees), its sky moves to match the hour and weather, and a personal best glimmers. Text must stay easy to read.
- Behind the strip, a gallery card shows only as far as its big card is from the middle, during slides and under a finger (`seenAt`). The owner found a blink too abrupt, and a fade that started after the landing out of step. Fade the `.raft`, which already has its own layer, and don't stop and restart its float between slides.
- Only the middle card's sky moves. Neighbors are still, upright and shaded.
- On large screens slides use only `translate` and `scale`. Any rotation, even `rotate(0deg)`, made them about a quarter slower. Phones lean 1.6 degrees.
- A new swipe or key press picks the cards up from where they are, never from a jump.

## Keeping it smooth
- Animate only `transform` and `opacity`. No animated shadows, filters, blend modes or background positions.
- Run it with `element.animate()` in one keyframe pair, so the browser can do it without the page's help.
- Keep the lake moving while a card turns. Pausing it saved almost nothing and the owner noticed the freeze.
- Anything that follows the scroll, like the gauge's bobber, glides after it on a spring with `transform`. Measure the page when it changes size, not while it scrolls.
- Don't fetch, decode or re-render during the movement.
- Never open the catch view with `showModal()`. It switches off the page behind it, which redraws the whole lake on opening and again on closing (about 400 ms each in Safari's engine, even for an empty dialog). It opens with `show()`, and app.js handles Escape, the back gesture, Tab and page scrolling.
- No blurred `box-shadow` on gallery cards. The soft shadow is a ready-made picture in style.css.
- On touch screens, cards out of sight are skipped with `content-visibility`, each with its exact height.
- When a card lands, do the follow-up work (sharp photo, neighbors, moving sky, float) in small steps, not in one go. All at once made the landing stutter and the owner noticed.
- With reduced motion, open and close at once.

## Before calling it smooth
- Test the whole sequence with photos stored in the diary: open, swipe twice, close, reopen, close. Nothing from the strip may stay behind, and only the open card keeps its full-size photo.
- After any change to open cards, measure opening, landing and closing again against the previous version, not only the new part.
- Count late frames at 1920px wide and on a phone slowed four times, opening and closing, several times each.
- Look at still frames from the middle of the movement, not only the start and end.
- Test in Safari's engine too (WebKitGTK: `apt-get install webkit2gtk-driver xvfb`). Every browser on an iPhone uses it, Chrome included, and Chrome's engine hid a half-second freeze three times.
- A test browser is not a real device. Say so, and ask the owner how it feels on theirs.
