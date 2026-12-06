# CoBunk

The CRM for rent-by-the-room operators. A separate product from The VA Way's own website and app (`../web`, `../app`). CoBunk is sold to other co-living operators, so every record carries an `orgId`.

## Stage 1: Find houses

- **Today**: tasks for everyone (filter by Owner, VA, House manager or Bookkeeper), "Pick up where you left off" for unfinished deals, key numbers, calls to make, and recent activity.
- **Leads** (one system since the Leads update; see "Leads" below)
  - Leads: every house from every source in one list, with stages New finds → To contact → Waiting on a reply → Interested → In a deal (or Not a fit). Add a lead without making duplicates (people are matched by phone or email, houses by address). Log calls with a call script. Start a deal.
  - Find leads: add listings from Zillow, Craigslist, Facebook, HotPads or any site, course search links, and the Facebook searches.
  - Market check: compare nearby room prices and send the suggested price into a deal.
- **Deals**
  - Pipeline: the six steps as columns, plus signed deals.
  - Deal workspace: Lead found → First call → Check the numbers → Tour → Offer → Sign.
    - Each step shows what it needs and where each answer comes from (records, you, or worked out).
    - It also shows what will happen automatically when the step is finished.
    - Everything saves as you type. "Save & finish later" brings you back to Today.
    - Works for leasing a house or buying it with seller financing.
  - Analyze a deal: a quick lease or buy calculator.
- **Houses** and **People**: one record each, with linked deals, tasks, beds, notes and history.

## Stage 2: Launch houses and fill rooms

- **Calendar & tasks**: a month grid that merges tasks, events, launch open days, approved move-ins and rent due on the 1st, colored by kind.
- **House launches**
  - Launch steps: signing a deal starts a launch. Eight guided steps from lease to open beds (permits and insurance, utilities, furnishing, safety, house rules, photos and listing, open). Opening sets the beds to open and tells caseworkers whose clients were matched.
  - House rules & poster: edit, reorder and print the rules poster in three styles and three sizes.
  - Photos & listing: a 14-shot list with how to take each one, and an ad wording check that flags fair-housing problems and offers a fix.
- **Room board**: every bed as a window (open, filled, matched, turnover, late, not open yet). Mark rent late, start a turnover, match someone to a bed.
- **Placements**
  - Waitlist: applicants from referrals, listings and walk-ins, with filters.
  - Placement workspace: Inquiry → Application → Documents → Screening decision → Agreement & deposit → Move-in.
  - Screening rules: the same written rules for everyone. A decline must name one of them, and the editor blocks rules about protected classes or where income comes from.
- **Referral partners**: agencies and caseworkers, an agency call queue with a script and outcomes that create the follow-up tasks, and a preview of the caseworker portal.
- **Settings**: a setup guide (ticks itself where it can see the work in your data), a business setup checklist, alert rules and the integrations that arrive with cloud accounts.

## Stage 3: Run your homes

- **Inbox**: one conversation per person, filtered by landlords, caseworkers, members and applicants. Ready-made replies for each role (templates, not AI); a company can edit one, remove and restore it, or write its own, and every use picks up its words. "Copy & log as sent" puts the message on their record; you can also log calls and messages you got. Text is turned off for anyone who hasn't agreed to texts. An owner who replies can be moved to Interested in Leads.
- **Money**
  - Rent & bills: every payment due this month (weekly, every two weeks or monthly), what came in, who is late after the grace days, bills you pay, profit by house and deposits held apart from income. Record payments (including part payments), copy rent reminders and export the month for QuickBooks as CSV.
  - Rent plans: a default plan per house, late and returned-payment fees, and each member's plan.
  - Seller-finance loans: payment schedule, balloon date and readiness, escrow, credit lines and cards with promo end dates, and an income summary (collected rent only) as CSV.
- **Upkeep & safety**
  - Repairs & turnover: New, Scheduled and Done boards; whose job it is (yours or the landlord's, with a copied request); a repair you pay for becomes a paid bill in Money. The turnover checklist links the deposit and reopens the bed. Vendors and the monthly deep clean.
  - Safety & renewals: monthly checks per house (smoke, CO, extinguisher with its expiry, exits), tasks for the house manager, lease renewal dates, insurance and members' renters insurance (optional), an incident log with no medical details, and the crisis card (911; Veterans Crisis Line: dial 988, then press 1).
- **Documents & signatures**: who has signed and who you're waiting on, with reminders; templates for members and landlords; files by house (as links); and the support-services switch, off unless you run a licensed program.
- **Wired into stages 1 and 2**: signing a lease files it in Documents, adds the rent bill and a renewal reminder; a seller-finance close adds the loan; a move-in starts the member's rent (with a pro-rated first payment), holds the deposit and files the signed agreement; a move-out opens the turnover. Today, the sidebar and the calendar show late rent, unread messages, safety checks due, signatures waiting, and every rent and bill date.

## Stage 4: Grow

- **Campaigns**
  - Follow-up sequences for landlords, caseworkers, applicants and members: email, text and task steps on set days after someone is added.
  - "Due today" lists each step that is ready. Copy & mark sent logs it on the person's record. You can also skip a step or turn it into a call task.
  - A reply stops that person's sequence. A message that starts with "stop" unsubscribes them.
  - Safeguards:
    - Every email gets your mailing address and a way to stop.
    - Texts go only to people who agreed to texts, and landlord sequences have no text steps.
    - Unsubscribed people are skipped, and there is a daily limit and a sending window.
    - Address checks: before a send, every address is checked for valid syntax and a mail server (MX). Bounced, complained-about and Resend-suppressed addresses are blocked; catch-all or unknown ones are held for a person. A separate verifier worker can do deep SMTP checks for high-value addresses.
  - Announcements: one message to a whole group, copied for BCC and logged on each person.
- **Facebook finder** (now part of Leads)
  - Posts are sorted into owner, agent and not-a-house. CoBunk reads the bedrooms, rent, phone and email and runs a quick deal check.
  - New posts show in Leads as New finds. You get a first message to edit and copy, and you can make the post a lead.
  - Searches are kept as a list in Find leads. A post you found yourself can be pasted in and read the same way.
  - The browser extension that runs the searches arrives with cloud accounts. You send every message, comment and group request yourself.
- **Homeowner & ADU** (Deals tab):
  - Rent rooms in a home you live in.
  - Add an ADU, with build cost, payback and a home equity line payment.
  - Partner with a homeowner who leases their house to your company.
- **Map** arrives with cloud accounts (it needs a Google Maps key).

Nothing is sent or charged for you. Campaign messages are copied for you to send, and you record payments and signatures yourself. (Uploads arrived in Stage 7, single emails you send in Stage 8 and rent paid online in Stage 9. Texts, e-signing and the Facebook extension come later.)

## Stage 5: Accounts

- **Sign in** (`/signin`)
  - Sign in with email and password or Google, and reset a forgotten password.
  - A new account sets up its company on `/start`, empty or with the sample records (best kept as a separate practice company).
  - One person can belong to several companies and switch between them in the sidebar.
- **Team** (Settings → Team)
  - Roles: Owner, VA, House manager, Bookkeeper.
  - Owners invite people by email, then email the invite from CoBunk (Stage 8) or copy the message and send it themselves.
  - The invited person signs in with that email, confirms it, and joins with the role they were given.
  - Owners change roles and remove people, and changes reach that person right away.
- **Your data in Firestore**
  - Each company's records live under `orgs/{orgId}/`, one document per record, and only its members can read them.
  - Every change writes only the records it touched, and everyone on the team sees it live.
- **Rules** (`firestore.rules`, tested in `rules/`)
  - Only members see a company.
  - Only owners manage the team and the company details.
  - Only owners and VAs change settings.
  - An invite can only be used by the person whose confirmed email it was sent to, with the role it names.
- **Sample mode is unchanged.** With no Firebase settings, CoBunk runs on the sample company in your browser, as before.

### Turn accounts on

Local test mode (nothing touches a real Firebase project):

```
cp .env.example .env.local        # NEXT_PUBLIC_FIREBASE_EMULATOR=1
npm --prefix functions install    # once: the server code's packages
npm run emulators                 # sign-in on :9199, Firestore on :8180, file storage on :9299, functions on :5101, emulator UI on :4100
npm run dev
```

The emulators start empty each time. To confirm an email address in test mode, open the link listed in the emulator UI (Authentication).

For the real `cobunk-app` project:
1. Add a web app in the Firebase console.
2. Put its settings in `.env.local` (see `.env.example`).
3. Turn on the Email/Password and Google sign-in methods.
4. Publish the rules and indexes with `firebase deploy --only firestore`.
5. For uploads (Stage 7) and email (Stage 8): see below.

## Stage 6: Member app

The app for the people renting the rooms, at `/my`. It's built for phones, with four tabs:
- **Home**: documents waiting for their signature (see E-signing), what they owe now or their next payment, open repair requests, the house manager to call or text.
- **Rent**: their rent plan, what's coming up, every payment you recorded, their deposit, and how to pay (you write that in Settings → Member app).
- **Repairs**: report a problem and follow it from Sent to Scheduled to Fixed. Requests land in Upkeep → Repairs with the member's name and note. Requests come in as yours to fix; under a company lease you can mark one the landlord's job. Members can add up to 3 photos.
- **House**: their address and bed, the house manager and the house rules.

911 and the Veterans Crisis Line (988, then press 1) are on Home, Repairs and House.

**Giving members access** (Settings → Member app, or the Member app card on a person's record)
- Owners, VAs and house managers invite a member by the email on their person record, then email the invite from CoBunk (Stage 8) or copy it and send it themselves.
- The member signs up at `/signin` with that email, confirms it, and opens their member app from `/start`. After that, signing in takes them straight to `/my`.
- Remove access any time. It takes effect right away.

**What members can see.** Members never read your records.
- Your team's app writes one page per member, `orgs/{orgId}/portal/{personId}`, holding only that member's room, rent, payments, deposit, requests, the house rules and how to pay.
- That page updates a moment after you change their records, while someone on your team has CoBunk open.
- The rules let a member read only their own page and the company's name, and add a repair request only for their own house, as themselves, as a new request.

**Sample mode**: open `/my` (or "See their member app" on a member's record) to see the app as any sample member.

## Stage 7: Files and photos

Upload photos and PDFs where the work happens, and each upload ticks what it proves:
- **Documents → Add a file**: upload to a house (or link to it, as before) and pick who can open it: everyone on the team, owners and VAs, or owners only. Uploads show under Files by house.
- **Launch → Photos & listing**: upload each shot on the list. It's ticked for you.
- **Launch → Safety**: a photo of the smoke alarms, CO alarm, extinguisher and exits.
- **Placement → Documents**: the applicant's photo ID, proof of income and signed consent. Only owners and VAs can open these.
- **Upkeep**: photos on any repair (before and after) and on a turnover's move-out inspection (counted for you).
- **Member app → Repairs**: members add up to 3 photos to a request. You see them on the repair card.
- **Settings → Business**: put the EIN letter and operating agreement in Documents as owners only.

Photos and PDFs only, up to 15 MB (member photos up to 8 MB). Big photos are shrunk to 1600 px on the long side before upload, so a phone photo is usually well under 1 MB. SVG isn't allowed because it can carry scripts. Deleting a file removes it for good.

**Where files live**
- Sample mode: in this browser (IndexedDB), next to the sample company.
- Accounts mode: Firebase Storage, at `orgs/{orgId}/{team|office|owners}/{fileId}/{name}`, and `orgs/{orgId}/fromMembers/{uid}/{fileId}/{name}` for member photos. The file's record (name, size, what it's attached to) is in Firestore with the rest.
- `storage.rules` checks the team list in Firestore for every read, upload and delete. Files are opened through the rules, never through public links, so removing someone from the team cuts off their access at once. Members can add photos only to their own folder in the company they live in, and can't delete them.

**Turning it on for the real `cobunk-app` project** (needs the Blaze plan, which Cloud Storage requires):
1. Firebase console → Storage → Get started (pick the same region as Firestore).
2. Add the bucket name to `.env.local` as `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`.
3. Publish the rules with `firebase deploy --only storage`.
4. Let the app read files from its web address: `gcloud storage buckets update gs://<bucket> --cors-file=storage.cors.json`. Edit the list in `storage.cors.json` if the app runs somewhere else.

## Stage 8: Email

CoBunk sends the emails you write. Each one goes out only when someone on the team presses Send.
- **Inbox**: email anyone with an address on their record. The email lands on their thread as "from CoBunk" with how it went. Texts are still copied for you to send from your phone.
- **Settings → Team**: email a team invite. **Member app** cards: email a member app invite.
- **Documents → Remind**: an email reminder to sign. The first request is still copied, because it needs the document attached.
- **Placements**: email the referring caseworker an update written from where the application is now (only the client's first name and last initial in the subject), and email an applicant a proof-of-income reminder.
- **Inbox → Sent email**: every email the company sent, newest first, with how it went and the day's count.
- **Not sent from CoBunk:** campaigns, announcements and texts. You still copy them and send them yourself, so nothing goes out to a list or a cold contact on its own.

Every email is from "Your company via CoBunk". Replies go to the email of the team member who sent it, and CoBunk adds a footer naming them. Plain text only, no attachments.

**How it works**
- The app saves the email to `orgs/{orgId}/outbox/{id}`: what it's about (a person, or an invite), the subject and the words.
- The `sendMail` function (`functions/`) checks the sender is still on the team and their role may send it.
- It reads the address from the person or invite record (the app never picks it), counts it against the company's limit of 100 emails a day, and sends it through Resend. Then it writes back sent, failed or "not sent" with the reason.
- `firestore.rules`: only the team can save an email, only as themselves, only about a real person or open invite, and nobody can change one after that. The daily count (`mailCounts/{orgId}`) is out of the app's reach.
- With no Resend key (always so on the emulators), the function writes the email to its log and marks it "Logged, not delivered". In sample mode emails are shown as sent but never leave the browser.

**Turning it on for the real `cobunk-app` project** (needs the Blaze plan, like Storage):
1. Own the sending domain (cobunk.com), create a Resend account, add the domain there and add the DNS records it gives you.
2. Store the Resend API key as a secret: `firebase functions:secrets:set RESEND_API_KEY`.
3. If the sending address isn't `mail@cobunk.com`, set `MAIL_FROM` when you deploy (the CLI asks for it, or put it in `functions/.env.cobunk-app`).
4. Publish the rules and the function: `firebase deploy --only firestore,functions`.

## Leads

House hunt and the Facebook finder are now one system, **Leads**.
- **Leads**: one list of every house you might lease, whatever it came from (a rental listing, Facebook, a mailer reply, county records, a referral). Each row shows where it came from, who to reach, the deal check and its stage. Filter by stage or source, or search.
- **The side panel fits the lead**: who to call and what to say, the outcome buttons and Start the deal; the Facebook post and your first message for a post. Every lead gets the same deal check.
- **Find leads**: the sites you search yourself (Facebook Marketplace, Zillow, Craigslist, HotPads and any other). Paste a listing's link and text under **Add a listing**: CoBunk reads it, runs the deal check, drafts your first message and adds it under New finds. Course search links and the Facebook searches are here too.
- CoBunk never calls, texts or messages anyone from here. You do.
- RentCast (a paid listing search and owner lookup) was removed. Leads it found earlier keep their listing details and owner on record.

## Stage 9: Rent paid online (Stripe)

Members pay rent by card or bank from the member app, straight into the company's own Stripe account. CoBunk never holds the money and takes no fee; Stripe's own fees come out of each payment.
- **Settings → Integrations → Stripe**: an owner presses Connect Stripe and finishes Stripe's own sign-up (a new Stripe account, or the company's details for one). The card shows whether Stripe still needs anything, and links to the Stripe Dashboard once it's on.
- **Member app → Rent**: a **Pay now** button pays everything owed now (oldest first, up to 6 due dates), or the next rent early when nothing is owed. It opens Stripe Checkout; coming back shows "Thank you" or "Cancelled". The house's own "How to pay" text stays as other ways to pay. Members whose agency pays don't get the button.
- **Money**: payments made online record themselves ("Card, online"), mark the bed paid, close the rent reminder and log "Rent paid online" on Today. Bank payments show once they clear, a few business days later.
- Late fees aren't added online; record them the usual way.

**How it works**
- `connectStripe` (owners only) creates the company's Stripe account: the full Stripe Dashboard, the company pays its own Stripe fees, and Stripe (not CoBunk) covers losses and collects what it needs. Then it sends the owner to Stripe's sign-up. `refreshStripe` and the `account.updated` webhook keep `orgs/{orgId}/stripe/account` current. Only these functions write it; the team and members read it.
- `payRent` (members only) works out what's owed from the rent records, using the same rent math as the app (`functions/src/rent.ts`), never an amount from the app. It makes a Stripe Checkout Session on the company's account (a direct charge), with the due dates in its metadata.
- `stripeWebhook` checks Stripe's signature, then for a paid checkout (or a bank payment that cleared) saves one payment per due date (ids from the checkout, so a repeat changes nothing) and adds them to the member's page. The first team app to see them settles them (`src/lib/online.ts`): bed no longer late, reminder done, one log entry.
- Stripe only sends people back to CoBunk's own addresses (`APP_ORIGINS`).
- With no Stripe key (always so on the emulators) Connect turns on test mode, and Pay records the payment at once, marked "no money moved". In sample mode it all happens in this browser.

**Turning it on for the real `cobunk-app` project** (needs the Blaze plan):
1. Create CoBunk's own Stripe account and turn on Connect (Platform). Use test mode first.
2. Store the secret key: `firebase functions:secrets:set STRIPE_SECRET_KEY`.
3. Deploy: `firebase deploy --only firestore,functions`. Then in Stripe, add a webhook endpoint for **connected accounts** at the `stripeWebhook` function's address, with the events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed` and `account.updated`.
4. Store its signing secret: `firebase functions:secrets:set STRIPE_WEBHOOK_SECRET`, and deploy the functions again.
5. If the app runs somewhere other than app.cobunk.com, cobunk.com or cobunk-app.web.app, set `APP_ORIGINS` when you deploy.

## Stage 10: CoBunk plans (subscriptions)

Companies pay CoBunk each month, on CoBunk's own Stripe account (not the companies' connected accounts from Stage 9).
- **Free trial**: 14 days of everything, with no card, starting when the company is created. Five days before it ends, a banner says so.
- **Plans**: Starter $49 a month (up to 12 beds), Growth $149 (up to 50), Portfolio $349 (unlimited). Every plan has every part of CoBunk; they differ only by beds. Beds count in houses being launched, open or full, not leads or deals. The prices and trial length live in `functions/src/plans.ts` (the landing page reads them too).
- **Settings → Billing**: the trial's days left, the three plans (the smallest that fits is marked), and the owner's buttons: Choose a plan (Stripe Checkout), Switch plans, and "Card, invoices and cancelling, in Stripe" (Stripe's billing page). Choosing a plan during the trial charges nothing until the trial ends.
- **When the trial ends without a plan, or a plan ends**: everything stays readable, but changes aren't saved until an owner chooses a plan. Members can still pay rent and send repair requests. A banner on every page says so, and nothing is deleted.
- **Bed limit**: on a plan, the app won't add beds past its limit, and a plan too small for the company's beds can't be chosen.
- **Past due**: while Stripe retries a card, everything keeps working, with a banner to update the card.
- Companies created before plans have no trial date and aren't limited.

**How it works**
- `orgs/{orgId}.trialStart` is set by the server's clock when the company is created; the rules refuse any other value and never let it change.
- `subscribe` (owners only) counts the beds on the server, makes the company a Stripe customer, and opens Stripe Checkout for the plan's price (made once per plan and found again by its lookup key). During the trial, the subscription's own trial runs to the same end date, so the first charge waits. `changePlan` swaps the price (Stripe charges or credits the difference). `billingPortal` opens Stripe's billing page. `refreshBilling` asks Stripe for the latest after Checkout.
- `billingWebhook` checks Stripe's signature (its own secret), then for `checkout.session.completed` and `customer.subscription.*` fetches the subscription from Stripe and saves it to `orgs/{orgId}/billing/subscription`. An old subscription ending never undoes a newer one, and another customer's can't change it. Only these functions write that document; the team reads it.
- `firestore.rules` (`paidUp`) lets the team change records, settings, invites and email only during the trial or with a subscription that's active, trialing or past due. `functions/src/plans.ts` works out the same thing for the app and the functions (`access`), and the store says why a change wasn't saved (`src/lib/billing-watch.ts`).
- With no Stripe key (always so on the emulators) choosing a plan turns it on at once in test mode. In sample mode it's all in this browser, and Billing can pretend the trial has ended.

**Turning it on for the real `cobunk-app` project** (needs the Blaze plan and the Stage 9 Stripe key):
1. In Stripe, set up the customer portal (Settings → Billing → Customer portal): allow updating the card, seeing invoices and cancelling. Save it, in test mode first.
2. Deploy: `firebase deploy --only firestore,functions`. Then add a second webhook endpoint, for **your account** (not connected accounts), at the `billingWebhook` function's address, with the events `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated` and `customer.subscription.deleted`.
3. Store its signing secret: `firebase functions:secrets:set STRIPE_BILLING_WEBHOOK_SECRET`, and deploy the functions again.
4. The three prices are made in Stripe the first time each plan is chosen. To change a price later, change it in `plans.ts` and bump the lookup key's version (`priceKey`); existing subscribers stay on their old price until moved.

## Partner portal (caseworkers)

Caseworkers at agencies that refer residents get their own sign-in, at `/partner`.
- **What they see**: your open and soon-open beds, by city and street, never a house number, with the price and when. Also a short referral form, and where each of their referrals stands (Sent, Approved, Housed and so on).
- **What they never see**: members, payments or any of your records.
- **Referrals** land on your waitlist as an applicant referred by that caseworker, with first name and last initial only. The form asks them not to include diagnoses or medical details.

**Giving a caseworker access** (Referral partners → Caseworker portal, or the Partner portal card on their person record)
- Owners, VAs and house managers invite them by the email on their record, then email the invite from CoBunk or copy it.
- They sign up at `/signin` with that email, confirm it, and accept the invite on `/start`. After that, signing in takes them straight to `/partner`.
- Removing access takes effect right away.

**How it works** (like the member app)
- Any open team app keeps one page per caseworker at `orgs/{orgId}/partnerPages/{personId}`.
- A referral is saved to `orgs/{orgId}/partnerReferrals/{id}`. The rules check it's from a caseworker with access, as themselves, with only the form's short fields.
- The first open team app adds it to the waitlist, using ids made from the referral so two apps can't add it twice, then removes it. While the plan doesn't allow changes, referrals wait.

**Sample mode**: Caseworker portal shows the portal as any sample caseworker, and you can send a referral as them.

## VA facilities in Find partners

Find partners (Referral network › Find partners) lists the VA places near a city or ZIP from the VA's own facility list, the VA Facilities API: medical centers and clinics, Vet Centers and VA benefits offices, each with its address, phone, website and distance. Vet Centers, and VA places that list a homeless program or social work office, are marked **Referral desk** with a gold ring on the map: start there and ask for the HUD-VASH or HCHV social worker.

It needs a free key from the VA, kept on the server as `VA_API_KEY`. Without it the VA Facilities API is skipped and the results say so in one line; VA clinics still come from the VA's public list, and every other directory runs as usual.

**Getting the key**
1. Sign up at [developer.va.gov](https://developer.va.gov), pick the **VA Facilities API**, and request sandbox access. The sandbox key arrives by email.
2. Request production access for the VA Facilities API from the same site (the "Request production access" form). The VA reviews it and sends a production key, which works with `https://api.va.gov`.

**Sandbox or production** (`VA_API_BASE`): a sandbox key only works on `sandbox-api.va.gov`, and a production key only on `api.va.gov`. The app uses the sandbox unless `VA_API_BASE` says `production`. The VA calls the sandbox's data "test data", "not guaranteed to be up-to-date", so treat its places as leads to confirm by phone. When the production key arrives, replace the `VA_API_KEY` secret with it and set `VA_API_BASE=production` (in `.env.production` for a Hosting deploy, or `.env.local` on your computer). `VA_API_BASE` also takes a full `https://….va.gov` address; anything that isn't an https va.gov address falls back to the sandbox, so the key never goes anywhere else.

**Where the key goes**
- Running it on your computer: add `VA_API_KEY=...` to `.env.local` (not tracked) and restart `npm run dev`.
- Running it on your computer: also add `VA_API_BASE=production` there once you use the production key.
- The live site (`cobunk-app`): the Next.js server runs as the Hosting function, which takes its options from `frameworksBackend` in `firebase.json`. That lists `"secrets": ["VA_API_KEY"]`, so the deploy mounts the Secret Manager secret `VA_API_KEY` as an environment variable on the function and gives the function access to it. Save the key with `firebase functions:secrets:set VA_API_KEY` before deploying Hosting: a deploy stops if the secret doesn't exist. After changing the secret, deploy Hosting again so the function picks up the new version.
- Only `src/server/va-facilities.ts` reads the key, and it is only ever sent to the VA, in the `apikey` header.

## E-signing

Send a document from **Documents → Send for signature**:
1. Pick the document and who it's for.
2. CoBunk fills a starting draft from your records: names, address, fee, due dates, late fees and deposit. The drafts are for the membership agreement, house rules, inspection, background check consent, rental application, company lease and permission to rent by the room.
3. Edit the draft or paste your own lawyer-reviewed text. A note counts any blanks left. They sign exactly this text.
4. **Make signing link** gives you a private link to email from CoBunk or copy.

**What the signer does**
- They open the link with no account needed, read the document, tick that they agree to sign electronically, and type their name.
- Members also find the document on the home page of their member app.
- Afterwards they see the signed copy and can print it or save it as a PDF.

**What you see**
- Documents shows each one as Sent, then Opened, then Signed.
- For documents both sides sign (the company lease), it shows "needs yours" until someone on the team countersigns.
- Open shows the signed copy at any time.
- Documents sent on paper still use "Send on paper instead" and "Mark as…".

**How it works**
- The request lives at `signing/{token}`. Its key is 32 random letters and digits, and the link is the only way in: anyone with the link can read that one request, and only your team can list them.
- The request holds the text and its SHA-256 fingerprint. The signing page checks the text against the fingerprint and refuses to sign a mismatch.
- The rules let the signer add their open time, then their typed name and agreement, once each, stamped with the server's clock. The text and who it's for can't change.
- The team can countersign once, only after the signer. Unsigned links can be withdrawn.
- Any open team app copies opens and signatures onto the document and logs them (`src/lib/signing.ts`, `applySignatures`).
- No Cloud Functions are needed, so it works on the free Firebase plan.
- In sample mode the requests are kept in this browser, so `/sign/…` and the sample team app see the same ones.

The drafts are plain starting points, not legal advice. Have a lawyer in your state review the agreement, lease and consent before first use.

## PadSplit import

For houses PadSplit fills: **Money → Import PadSplit**. There's no live link with PadSplit; you download a CSV from your PadSplit host account and pick it here. The file is read in the browser.

**Payouts**
- One row per payout: the date and amount, and if the report has them, the property, room and reference.
- Each becomes a PadSplit payment on that house's PadSplit rent account. The account is made if needed, and the house is marked as filled through PadSplit.
- Each payout counts toward the latest due date on or before the day it arrived, so it shows in Rent & bills and in profit by house.
- Importing the same file again adds nothing: each payout's id comes from its row.

**Rooms**
- One row per room: its name, and if the report has them, the property, the weekly price and whether it's taken.
- New rooms are added with one bed each. Rooms you already have keep their beds and members; their price and open or filled state follow the file.

**Columns**
- They're guessed from the header row, because report layouts vary, and you can change them before importing.
- Rows are matched to houses by house number and street. If there's no property column, you pick the house.
- Rows that can't be read or matched are listed with the reason and left out.

## Public site

`/` is the landing page from the approved mockup (v35): the animated house cutaway, the street, "Follow one house" (five scenes you click through), tools, sample stories, pricing and FAQ.

- Words and numbers live in `src/app/(marketing)/landing-data.ts`. The markup in `Landing.tsx` was converted from the mockup.
- Its styles are in `landing.css`. Every class and animation starts with `lp-`, and the app's styles load only inside the app, so the two never clash.
- Links into the app (Sign in, plan buttons) are plain links that load a fresh page, for the same reason.
- Plan prices and the free trial's length come from `functions/src/plans.ts`, the same numbers Billing charges.

**Addresses**: one deploy to Firebase Hosting (`firebase deploy --only hosting`, using the CLI's Next.js support) serves both.
- **cobunk.com** (and www) is the public site. Any other path on it, like `/signin`, moves to the same path on app.cobunk.com.
- **app.cobunk.com** is the app. Its root opens Today, which sends signed-out people to sign-in.
- A small script in the root layout does this before the page draws (`src/lib/hosts.ts`). Other addresses (localhost, cobunk-app.web.app) are left alone.

**Sign-in on a hosting deploy**: the build reads the Firebase web values from `NEXT_PUBLIC_FIREBASE_*` (`API_KEY`, `AUTH_DOMAIN`, `PROJECT_ID`, `STORAGE_BUCKET`, `MESSAGING_SENDER_ID`, `APP_ID`). They are baked in at build time, so put them in `.env.production` (not tracked) before `firebase deploy --only hosting`; without them the build stops and names the values it is missing, instead of deploying a site that serves the sample company with no accounts (set `COBUNK_SAMPLE_BUILD=1` only for a build that is meant to use the sample company). The values are the project's web app config (Firebase console → Project settings → Your apps, or `firebase apps:sdkconfig web <appId>`).

## Run it

```
npm install
npm run dev        # http://localhost:3100
npm test           # deal math, guided steps, launches, placements, calendar, rent, loans, campaigns, saving to Firestore, the member app, uploads, email, leads, rent paid online, CoBunk's plans, the partner portal, e-signing and PadSplit import
npm run test:rules # firestore.rules and storage.rules against the emulators (needs Java)
npm run test:functions  # the email, Stripe and billing functions on the emulators
npm run emulators  # local sign-in, Firestore, file storage, email and Stripe (test mode) for accounts mode
npm run typecheck
npm run lint
npm run build
```

## How it's put together

| Path | What it holds |
| --- | --- |
| `src/lib/arch.ts` | The 4 stages, 17 modules, sidebar groups and tabs. One source for the navigation, and for the placeholder page of any module not built yet (none right now). |
| `src/lib/types.ts` | Shared records: Org, Person, House (rooms and beds), Lead, Deal, Task, Activity, Launch, Placement, Agency, CalEvent, Settings. |
| `src/lib/deal-math.ts` | Lease and buy deal math. Pure functions with tests. |
| `src/lib/deal-steps.ts` | The six guided steps: what each one needs and what it does automatically. |
| `src/lib/flow.ts` | The guided-step pattern shared by deals, launches and placements. |
| `src/lib/launch-steps.ts`, `src/lib/placement-steps.ts` | The eight launch steps and six placement steps. |
| `src/lib/ops.ts` | Every change to the data, as pure functions with tests. |
| `src/lib/ops-launch.ts`, `src/lib/ops-fill.ts` | Changes for launches and the room board; placements, agencies and settings. |
| `src/lib/ops-run.ts` | Stage 3 changes: rent accounts and payments, bills, deposits, loans, repairs, turnovers, safety, documents, files and messages. Also the hooks the earlier flows call (move-in, signed lease, seller note). |
| `src/lib/money.ts` | Rent due dates and status (paid, part, late, due), the month summary, profit by house, loan schedules and balloons, CSV exports. Pure functions with tests. |
| `src/lib/run-data.ts` | Safety status, renewals, turnover checklist, document templates and the inbox threads and ready-made replies. |
| `src/lib/grow.ts` | Campaign audiences, who can be sent what, templates with the email footer, steps due today, reading Facebook posts and the homeowner and ADU math. Pure functions with tests. |
| `src/lib/ops-grow.ts` | Stage 4 changes: campaigns, adding people, sending or skipping steps, stopping on reply, unsubscribes, announcements, outreach safeguards, Facebook posts and searches. |
| `src/lib/listing.ts` | The photo shot list and the ad wording check. |
| `src/lib/calendar.ts` | Builds the calendar from tasks, events, launches, move-ins, each member's rent dates and bills. |
| `src/lib/settings-data.ts` | Default house rules, screening rules, alerts, money rules, setup and business checklists, integrations. |
| `src/lib/seed.ts`, `src/lib/seed-run.ts`, `src/lib/seed-grow.ts` | Sample company (Sunrise Co-Living), with rent since June, bills, loans, repairs, messages, campaigns and sample Facebook posts. Every name and address is made up. |
| `src/lib/migrate.ts` | Upgrades data saved by an earlier build. |
| `src/lib/store.tsx` | Keeps the data and saves every change: in this browser (sample mode) or to your company in Firestore (accounts mode). |
| `src/lib/cloud/state.ts` | Turns the app's state into Firestore documents and back, and works out which records a change touched. Pure functions with tests. |
| `src/lib/cloud/sync.ts`, `src/lib/cloud/auth.tsx` | Reading and writing companies, the team and invites; who is signed in and which company is open. |
| `src/lib/cloud/team.ts`, `src/lib/cloud/firebase.ts` | Roles and what each can do; Firebase setup from `.env.local`. |
| `src/lib/portal.ts` | The member app's data: what a member may see (their portal page), which pages the team's app writes, rent as the member sees it, and repair requests. Pure functions with tests. |
| `src/lib/member.tsx`, `src/app/(member)/` | The member app: its data in sample and accounts mode, and its four pages. |
| `src/components/MemberAccess.tsx` | Inviting a member, copying the invite, cancelling it and removing access. |
| `src/lib/attach.ts` | Uploads: storage paths, safe file names, what can be uploaded, who can open what, and attaching a file to the record it proves. Pure functions with tests. |
| `src/lib/files.ts`, `src/components/Files.tsx` | Saving, opening and deleting the bytes (Firebase Storage or this browser), shrinking photos; upload buttons, photo thumbnails and file lists. |
| `functions/src/compose.ts` | What an email from CoBunk looks like (sender, reply-to, footer), who may send which kind, size checks and the daily limit. Pure functions with tests, shared by the app and the server. |
| `functions/src/index.ts`, `functions/src/resend.ts`, `functions/test/` | The `sendMail` function: checks an email, finds its recipient, counts it and sends it through Resend; with tests on the emulators. Also `connectStripe`, `refreshStripe`, `payRent` and `stripeWebhook`, and CoBunk's own plans: `subscribe`, `changePlan`, `billingPortal`, `refreshBilling` and `billingWebhook`. |
| `src/lib/mail.tsx`, `src/lib/cloud/mail.ts`, `src/components/Email.tsx` | Sending from the app (Firestore outbox or this browser), each email's status, the email draft and invite buttons. |
| `src/lib/mail-text.ts` | Ready-made emails: the caseworker update and the proof-of-income reminder. |
| `src/lib/leads.ts` | The one list of leads (leads and Facebook posts, by stage), 20 on 20 and standby. Pure functions with tests. |
| `src/components/leads/` | The lead panel and owner lookup, the Facebook post panel, pasting a post and the Facebook searches. |
| `functions/src/rent.ts` | Rent schedules, what's owed and what paying online covers, and the payment records it makes. Pure functions with tests, shared by the app and `payRent`. |
| `functions/src/stripe.ts` | Stripe requests, the company's account settings and status, the rent checkout, and checking webhook signatures. Pure helpers with tests. |
| `functions/src/plans.ts`, `functions/src/billing.ts` | CoBunk's plans, prices and free trial, and where a company stands (`access`), shared by the app and the functions; Stripe Checkout and subscription helpers for billing. Pure, with tests. |
| `src/lib/billing-watch.ts`, `src/lib/billing.ts`, `src/app/(app)/settings/billing/` | Watching the trial and plan for the store (which won't save what the plan doesn't allow); choosing and changing the plan; the Billing page. |
| `src/lib/online.ts`, `src/lib/stripe.ts`, `src/components/StripeConnect.tsx` | Settling online payments and sample-mode paying; the Stripe status and calls from the app; the Stripe card in Integrations. |
| `src/lib/partner.ts`, `src/components/PartnerPortal.tsx`, `src/components/CaseworkerAccess.tsx`, `src/app/(partner)/` | The partner portal: what a caseworker may see, referrals and taking them onto the waitlist (pure, with tests); the portal view shared by `/partner` and the team's preview; inviting caseworkers. |
| `src/lib/signing.ts`, `src/lib/doc-drafts.ts`, `src/lib/signing-store.ts`, `src/components/SignDocument.tsx`, `src/app/(sign)/` | E-signing: sending, fingerprints and copying signatures onto documents (pure, with tests); the starting drafts; where signing requests live; the signing page at `/sign/…`, also used in the member app. |
| `src/lib/padsplit.ts`, `src/app/(app)/money/import/` | PadSplit import: reading the CSV, guessing columns, matching houses, and turning rows into payouts or rooms without duplicates (pure, with tests); the import page. |
| `src/lib/landlord-answers.ts`, `src/components/leads/LandlordAnswers.tsx` | Answers to the questions landlords ask on owner calls, with a search, in each lead's panel. |
| `firestore.rules`, `storage.rules`, `rules/` | Who can read and change what, and who can open, add and delete files, with tests. |

**Pages never talk to the database.** Every page changes data only through the functions in `ops*.ts` and the store's `act`, so sample mode and accounts mode share every page. "Reset sample data" at the bottom of every page restores the sample company. Data saved by stages 1 to 3 (versions 1 to 3) is upgraded on load by `migrate.ts`: anything new in later stages comes from the sample company, and your own records are kept.
