# CoBunk helper

One small Chrome extension for CoBunk. It fills in, you publish or send.

## Facebook (Fill rooms › Post on Facebook)

- **Groups**: opens the group in its own window, opens "Write something…", adds the photos and the post, and outlines Post. You read it and press Post.
- **Marketplace**: opens "Property for rent", fills in the fields it recognises (rent or sale, room only, price, description, photos) and outlines Next / Publish. You add the address and press Publish.

It never presses Post, Publish, Join, Send or Comment, never reads your messages, and never sees your Facebook password.

## Zillow (Leads › Find leads, and a CoBunk panel on zillow.com)

It follows The Open Door, Chapter 3.1 (search Zillow the right way) and 3.2 (send the landlord script, 20 in 20).

- **Save to Leads**: on a Zillow rental listing, the CoBunk panel in the bottom right corner saves it to CoBunk Leads with its address, rent, beds, baths, size, link and who listed it (property owner or property manager). On a search page it saves the homes that make the cut on type, beds, size and rent. Homes already in Leads are skipped.
- **Fill in the landlord message**: opens Zillow's "Ask a question" box and puts in Brandi's landlord script word for word, with her placeholders filled from the listing and your company. You read it and press Send yourself. When Zillow says it was sent, CoBunk marks the lead messaged and counts it in your 20 on 20.
- From CoBunk, **Leads › Find leads › Zillow** shows "Helper ready" or "Helper not installed", opens your saved Zillow search, and lists the Zillow homes still waiting for the script, each with **Fill in on Zillow**.

Keep a CoBunk tab open while you search, so saves go straight into Leads. Without one they wait in the helper and go in the next time CoBunk is open.

It never presses Send, never opens your Zillow messages or account pages, and never reads a password box.

## Safety

- It acts only when someone presses a button: in CoBunk, or on the CoBunk panel on Zillow. One job at a time.
- Facebook: at least 3 minutes between fills and 15 a day (`rules.js`). CoBunk adds its own daily caps, a 10-minute gap and your quiet hours.
- Zillow: at least 45 seconds between messages and 25 a day, 20 seconds between pages it opens and 80 a day, and 150 saved listings a day (`zrules.js`).
- Any Facebook warning (blocked, limited, "confirm it's you", a removed post, signed out) stops Facebook work until someone presses **Resume** in CoBunk.
- Any Zillow check or block page ("Press & Hold to confirm you are a human", "Access to this page has been denied", too many requests, a message limit) stops Zillow work until someone presses **Resume** in Leads › Find leads.

## Install (until it's in the Chrome Web Store)

1. Open `chrome://extensions` and turn on **Developer mode**.
2. **Load unpacked** and pick this `extension` folder.
3. Reload CoBunk. Post on Facebook and Leads › Find leads show "Helper ready".

## Reload it after an update

When these files change (for example after the Zillow part was added, version 1.1.0):

1. Open `chrome://extensions`.
2. Find **CoBunk helper** and press its **Reload** button (the round arrow).
3. Reload any open CoBunk and Zillow tabs.

If Find leads says "Helper needs a reload", that's this step. Chrome asks you to allow zillow.com the first time after the update; say yes, or the Zillow panel won't show.

## Files

- `manifest.json` runs `bridge.js` only on CoBunk's own pages, and `zillow.js` on zillow.com (never on its inbox, account or rental-manager pages). It asks for facebook.com and zillow.com only.
- `bridge.js` passes messages between CoBunk's page and the worker.
- `background.js` checks each job, opens the helper window, keeps the pace and the stop, and reports what happened. Zillow saves and sent messages go to CoBunk as events, and wait in an outbox if no CoBunk tab is open.
- `fill.js` works inside the Facebook tab. `zillow.js` is the CoBunk panel inside Zillow tabs.
- `rules.js` and `zrules.js` the pure rules (tested in `src/lib/fb-helper-rules.test.ts` and `src/lib/zillow-helper-rules.test.ts`).
