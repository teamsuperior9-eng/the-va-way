# CoBunk Facebook helper

A small Chrome extension for **Fill rooms › Post on Facebook**. It fills in, you publish.

- **Groups**: opens the group in its own window, opens "Write something…", adds the photos and the post, and outlines Post. You read it and press Post.
- **Marketplace**: opens "Property for rent", fills in the fields it recognises (rent or sale, room only, price, description, photos) and outlines Next / Publish. You add the address and press Publish.

It never presses Post, Publish, Join, Send or Comment, never reads your messages, and never sees your Facebook password.

## Safety

- One job at a time, only when someone presses **Fill in on Facebook** in CoBunk.
- Its own pace on top of CoBunk's: at least 3 minutes between fills and 15 a day (`rules.js`). CoBunk adds its own daily caps, a 10-minute gap and your quiet hours.
- Any Facebook warning (blocked, limited, "confirm it's you", a removed post, signed out) stops it, and CoBunk stops all Facebook work, until someone presses **Resume** in CoBunk.

## Install (until it's in the Chrome Web Store)

1. Open `chrome://extensions` and turn on **Developer mode**.
2. **Load unpacked** and pick this `extension` folder.
3. Reload CoBunk. Post on Facebook shows "Helper ready".

## Files

- `manifest.json` runs `bridge.js` only on CoBunk's own pages, and asks for facebook.com only.
- `bridge.js` passes messages between CoBunk's page and the worker.
- `background.js` checks each job, opens the helper window, and reports what happened.
- `fill.js` works inside the Facebook tab.
- `rules.js` the pure rules (tested in `src/lib/fb-helper-rules.test.ts`).
