# CoBunk helper

One small Chrome extension for CoBunk. On Facebook it does the work your team asks for and approves, slowly, on a paired computer. Everywhere else it fills in, and you publish or send.

## Facebook: the paired computer (version 2.0.0)

Since 2.0.0 the helper does CoBunk's Facebook work on its own, on a computer you pair with your company. It works like this:

- **Pairing**: in CoBunk, an owner opens **Settings › CoBunk helper** and presses **Pair a computer**. CoBunk shows a code that works once, for 15 minutes. Type it in the helper's popup (the CoBunk icon in Chrome's toolbar) with a name for the computer, or press **Pair this computer** in CoBunk on that computer. Up to 5 computers per company. The popup also has **Running** (off means it does nothing) and **Unpair**.
- **Jobs from CoBunk**: every minute the helper asks CoBunk's server what to do next. The server decides, in a fixed order: leaving groups and canceling join requests, approved replies and join answers, approved posts and weekly-thread comments, reading notifications and comments, joining, checking groups, then searching. Each job runs in the helper's own Chrome window, which opens without taking your focus and is reused.
- **Approved posts are posted by the helper.** When someone on the team presses **Approve and post** in CoBunk, the helper opens the group, adds the photos and the words, and presses Post itself. Before pressing, it asks CoBunk's server, which says yes once for that post. If anything goes wrong after that point, CoBunk marks it "look on Facebook" and never tries it again, so nothing goes up twice.
- **The pace** is kept by CoBunk's server for all your computers together: 5 to 10 minutes between actions, at most 6 an hour, nothing from 22:00 to 07:00 in your business's time (from the state in Settings › Company profile), and daily limits (group posts follow Settings; 5 joins, 10 searches, 40 group checks). **Run now** in CoBunk skips the wait for one job.
- **The "CoBunk ▾" menu**: on Facebook posts in your own tabs, once the computer is paired: **Share to groups** (sends the words to CoBunk, where you pick the groups and approve), **Save as lead**, **Suggest a reply** (saved with a first message for you to send) and **Add this group**.
- **Marketplace** stays as it was: from Post on Facebook, the helper opens "Property for rent", fills in what it recognises and outlines Next / Publish. You add the address and press Publish.

The helper never sees your Facebook password and never reads your messages.

## Zillow (Leads › Find leads, and a CoBunk panel on zillow.com)

It follows The Open Door, Chapter 3.1 (search Zillow the right way) and 3.2 (send the landlord script to as many owners as you can).

- **Save to Leads**: on a Zillow rental listing, the CoBunk panel in the bottom right corner saves it to CoBunk Leads with its address, rent, beds, baths, size, link and who listed it (property owner or property manager). On a search page it saves the homes that make the cut on type, beds, size and rent. Homes already in Leads are skipped.
- **Fill in the landlord message**: opens Zillow's "Ask a question" box and puts in Brandi's landlord script word for word, with her placeholders filled from the listing and your company. You read it and press Send yourself. When Zillow says it was sent, CoBunk marks the lead messaged and counts it in today's owners.
- From CoBunk, **Leads › Find leads › Zillow** shows "Helper ready" or "Helper not installed", opens your saved Zillow search, and lists the Zillow homes still waiting for the script, each with **Fill in on Zillow**.

Keep a CoBunk tab open while you search, so saves go straight into Leads. Without one they wait in the helper and go in the next time CoBunk is open.

It never presses Send, never opens your Zillow messages or account pages, and never reads a password box.

## Craigslist (Leads › Find leads, Post on Facebook, and a CoBunk panel on craigslist.org)

It follows The Open Door, Chapter 3.2 (owners outside Zillow get Brandi's outreach script) and 5.5 step 5 (post the open room in rooms & shares).

- **Save to Leads**: on a Craigslist housing listing, the CoBunk panel saves it to Leads with its address or area, rent, beds, baths, size, link and who posted it. Houses already in Leads are skipped.
- **Fill in the reply**: Craigslist has no message box, so the helper opens the listing's reply, writes the outreach script word for word into its email links (your email app, Gmail, Outlook, Yahoo or AOL) and copies it too. You add anything still in brackets, like your contact details, and press Send in your own email. Then press **Yes, I sent it** on the panel, and CoBunk counts it in today's owners.
- **Post a room**: from Post on Facebook › Craigslist, **Fill in on Craigslist** opens the posting form, picks housing offered › rooms & shares, and fills in the title, rent, description, room details and photos from the real open room. You pick the neighborhood, add your contact details, check the map and press publish yourself.
- **Leads › Find leads › Craigslist** shows the helper's status, opens your Craigslist search, and lists the Craigslist houses still waiting for the script.

It never presses publish, send or the form's continue, never opens your Craigslist account or your email login, and never reads a password box. The only buttons it presses are "continue" on the first two pickers (type of posting, category).

## LinkedIn (Referral network, and a CoBunk panel on linkedin.com)

It follows The Open Door, Chapter 4.4 (find who to ask for by name before you call) and 4.6 (Email 1, the intro).

- **The book's searches**: in the Referral network, open an agency and use **Find them on LinkedIn**. Each of the four buttons opens a LinkedIn people search in the helper's window: "[place] discharge planner", "homeless housing navigator", "housing navigator" and "caseworker".
- **Save to CoBunk**: each search result gets a small "Save to CoBunk" button. Only the people you press it on are saved, as caseworkers at that place, with their name, title, workplace and LinkedIn profile. The CoBunk panel in the corner shows which place they go to, and you can change it. People already there are skipped.
- **Fill in Email 1**: on a profile, the panel writes Email 1 into a LinkedIn message box, word for word, with their first name, your name, city, phone and website filled in. If no message box is open, it presses the profile's **Message** button, which only opens one. You fill in who you've placed, read it and press Send yourself. Then press **Yes, I sent it**, and CoBunk logs it and sets an Email 2 follow-up 4 days later. LinkedIn's connection note holds 300 characters, too few for Email 1, so the helper doesn't use it.

It saves only the people you click. It never pages through results, never opens profiles by itself, never presses Send, Connect or Follow, and never runs on LinkedIn's sign-in, messages or settings pages.

## Safety

- Zillow, Craigslist, LinkedIn and Marketplace: it acts only when someone presses a button, in CoBunk or on the CoBunk panel. One job at a time.
- Facebook jobs from CoBunk's server: the pace above, one computer per job (a 10-minute hold, so two computers never do the same one), a time limit per job, and a check every 20 seconds so **Stop** in CoBunk ends a job within moments.
- Marketplace fills: at least 3 minutes between fills and 15 a day (`rules.js`), plus CoBunk's caps, gap and quiet hours.
- Zillow: at least 45 seconds between messages and 25 a day, 20 seconds between pages it opens and 80 a day, and 150 saved listings a day (`zrules.js`).
- Any Facebook warning (blocked, limited, "confirm it's you", a removed post, signed out) stops Facebook work on every computer, and CoBunk adds a task for the owner. Only an owner can press **Resume**, and for 24 hours after that the helper does only what the team asked for or approved, nothing on its own.
- Craigslist: at least 45 seconds between replies and 25 a day, room posts 30 minutes apart and 3 a day, 20 seconds between pages it opens and 60 a day, and 100 saved listings a day (`crules.js`).
- LinkedIn: searches 30 seconds apart and 30 a day, saves 8 seconds apart and 40 a day, Email 1 filled in 90 seconds apart and 10 a day (`lrules.js`).
- Any Zillow check or block page ("Press & Hold to confirm you are a human", "Access to this page has been denied", too many requests, a message limit) stops Zillow work until someone presses **Resume** in Leads › Find leads.
- Any Craigslist block, flag or check (a blocked IP, a flagged post, "verify your phone", "are you a human", a posting limit) stops Craigslist work until someone presses **Resume** in Leads › Find leads or Post on Facebook.
- Any LinkedIn warning, restriction, limit, security check or sign-in page stops LinkedIn work until someone presses **Resume** in the Referral network.

## Install (until it's in the Chrome Web Store)

1. Open `chrome://extensions` and turn on **Developer mode**.
2. **Load unpacked** and pick this `extension` folder. (CoBunk's Settings › CoBunk helper also has a download of this folder as a zip.)
3. Pin the CoBunk helper in Chrome's toolbar, open it, and pair it with the code from Settings › CoBunk helper.
4. Reload CoBunk. Settings › CoBunk helper shows the computer with a green dot: "Helper connected".

## Moving to 2.0.0 from an older helper

Version 2.0.0 is a new helper core, so load it fresh:

1. Open `chrome://extensions`, find the old **CoBunk helper** and press **Remove**.
2. **Load unpacked** and pick this `extension` folder again (after updating it, or unzip the new download).
3. Pair it (step 3 above). Chrome asks to allow CoBunk's server and facebook.com, zillow.com, craigslist.org and linkedin.com; say yes.

## Reload it after an update

From 2.0.0 on, a paired helper reloads itself within a minute when the files in its folder get a newer version (it checks its own `manifest.json`, and waits for a job to finish). If you'd rather not wait, or the helper isn't paired:

1. Open `chrome://extensions`.
2. Find **CoBunk helper** and press its **Reload** button (the round arrow).
3. Reload any open CoBunk, Facebook, Zillow, Craigslist and LinkedIn tabs.

## Changing the helper

After changing anything in this folder, run `npm run pack:helper` in `cobunk/`. It rebuilds the download,
`public/downloads/cobunk-helper.zip` (Settings › CoBunk helper › Download). `src/lib/zip.test.ts` fails if the
download is out of date.

If a page says "Helper needs a reload", that's this step. A computer whose helper is too old for a job is given only the jobs it can do.

## Files

- `manifest.json` runs `bridge.js` only on CoBunk's own pages, `zillow.js` on zillow.com (never on its inbox, account or rental-manager pages) `craigslist.js` on craigslist.org (never on accounts.craigslist.org) and `linkedin.js` on linkedin.com (never on its sign-in, messages or settings pages). It asks for facebook.com, zillow.com, craigslist.org and linkedin.com only.
- `bridge.js` passes messages between CoBunk's page and the worker.
- `core.js` is the server-driven core: pairing, the minute tick, the job window, the 20-second stop check, the publish gate (`/submit`, then a "pressed" mark in storage before pressing) and the self-update. CoBunk's server side is `functions/src/helper-fn.ts`, with its rules in `src/lib/helper-core.ts`.
- `actions.js` does each server job inside the Facebook tab; `arules.js` holds its pure rules (tested in `src/lib/helper-jobs-rules.test.ts`). `postmenu.js` is the "CoBunk ▾" menu. `popup.html` and `popup.js` are the toolbar popup.
- `background.js` checks each job, opens the helper window, keeps the pace and the stop, and reports what happened. Zillow and Craigslist saves and sent messages go to CoBunk as events, and wait in an outbox if no CoBunk tab is open.
- `fill.js` works inside the Facebook tab. `zillow.js`, `craigslist.js` and `linkedin.js` are the CoBunk panels inside Zillow, Craigslist and LinkedIn tabs (`craigslist.js` also does each step of the posting form).
- `rules.js`, `zrules.js`, `crules.js` and `lrules.js` are the pure rules, with `common.js` (the script fill and the pace) shared by Zillow, Craigslist and LinkedIn. Tested in `src/lib/fb-helper-rules.test.ts`, `src/lib/zillow-helper-rules.test.ts`, `src/lib/craigslist-helper-rules.test.ts` and `src/lib/linkedin-helper-rules.test.ts`.
