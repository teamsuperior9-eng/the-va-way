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

## Craigslist (Leads › Find leads, Post on Facebook, and a CoBunk panel on craigslist.org)

It follows The Open Door, Chapter 3.2 (owners outside Zillow get Brandi's outreach script) and 5.5 step 5 (post the open room in rooms & shares).

- **Save to Leads**: on a Craigslist housing listing, the CoBunk panel saves it to Leads with its address or area, rent, beds, baths, size, link and who posted it. Houses already in Leads are skipped.
- **Fill in the reply**: Craigslist has no message box, so the helper opens the listing's reply, writes the outreach script word for word into its email links (your email app, Gmail, Outlook, Yahoo or AOL) and copies it too. You add anything still in brackets, like your contact details, and press Send in your own email. Then press **Yes, I sent it** on the panel, and CoBunk counts it in your 20 on 20.
- **Post a room**: from Post on Facebook › Craigslist, **Fill in on Craigslist** opens the posting form, picks housing offered › rooms & shares, and fills in the title, rent, description, room details and photos from the real open room. You pick the neighborhood, add your contact details, check the map and press publish yourself.
- **Leads › Find leads › Craigslist** shows the helper's status, opens your Craigslist search, and lists the Craigslist houses still waiting for the script.

It never presses publish, send or the form's continue, never opens your Craigslist account or your email login, and never reads a password box. The only buttons it presses are "continue" on the first two pickers (type of posting, category).

## Safety

- It acts only when someone presses a button: in CoBunk, or on the CoBunk panel on Zillow or Craigslist. One job at a time.
- Facebook: at least 3 minutes between fills and 15 a day (`rules.js`). CoBunk adds its own daily caps, a 10-minute gap and your quiet hours.
- Zillow: at least 45 seconds between messages and 25 a day, 20 seconds between pages it opens and 80 a day, and 150 saved listings a day (`zrules.js`).
- Any Facebook warning (blocked, limited, "confirm it's you", a removed post, signed out) stops Facebook work until someone presses **Resume** in CoBunk.
- Craigslist: at least 45 seconds between replies and 25 a day, room posts 30 minutes apart and 3 a day, 20 seconds between pages it opens and 60 a day, and 100 saved listings a day (`crules.js`).
- Any Zillow check or block page ("Press & Hold to confirm you are a human", "Access to this page has been denied", too many requests, a message limit) stops Zillow work until someone presses **Resume** in Leads › Find leads.
- Any Craigslist block, flag or check (a blocked IP, a flagged post, "verify your phone", "are you a human", a posting limit) stops Craigslist work until someone presses **Resume** in Leads › Find leads or Post on Facebook.

## Install (until it's in the Chrome Web Store)

1. Open `chrome://extensions` and turn on **Developer mode**.
2. **Load unpacked** and pick this `extension` folder.
3. Reload CoBunk. Post on Facebook and Leads › Find leads show "Helper ready".

## Reload it after an update

When these files change (for example after the Zillow part, version 1.1.0, and the Craigslist part, version 1.2.0):

1. Open `chrome://extensions`.
2. Find **CoBunk helper** and press its **Reload** button (the round arrow).
3. Reload any open CoBunk, Zillow and Craigslist tabs.

If Find leads says "Helper needs a reload", that's this step. Chrome asks you to allow zillow.com and craigslist.org the first time after the update; say yes, or the panels won't show.

## Files

- `manifest.json` runs `bridge.js` only on CoBunk's own pages, `zillow.js` on zillow.com (never on its inbox, account or rental-manager pages) and `craigslist.js` on craigslist.org (never on accounts.craigslist.org). It asks for facebook.com, zillow.com and craigslist.org only.
- `bridge.js` passes messages between CoBunk's page and the worker.
- `background.js` checks each job, opens the helper window, keeps the pace and the stop, and reports what happened. Zillow and Craigslist saves and sent messages go to CoBunk as events, and wait in an outbox if no CoBunk tab is open.
- `fill.js` works inside the Facebook tab. `zillow.js` and `craigslist.js` are the CoBunk panels inside Zillow and Craigslist tabs (`craigslist.js` also does each step of the posting form).
- `rules.js`, `zrules.js` and `crules.js` are the pure rules, with `common.js` (the script fill and the pace) shared by Zillow and Craigslist. Tested in `src/lib/fb-helper-rules.test.ts`, `src/lib/zillow-helper-rules.test.ts` and `src/lib/craigslist-helper-rules.test.ts`.
