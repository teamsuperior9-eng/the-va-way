# CoBunk

The CRM for rent-by-the-room operators. A separate product from The VA Way's own website and app (`../web`, `../app`). CoBunk is sold to other co-living operators, so every record carries an `orgId`.

## Stage 1 (this build): Find houses

- **Today**: tasks for everyone (filter by Owner, VA, House manager or Bookkeeper), "Pick up where you left off" for unfinished deals, key numbers, calls to make, and recent activity.
- **Leads**
  - House hunt: every owner and house in one list. Add a lead without making duplicates (people are matched by phone or email, houses by address). Log calls with a call script. Start a deal.
  - Facebook finder: the plan for the AI finder (coming in build stage 4), plus a form to save a post you found yourself.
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
- **Later modules** (Inbox, Money and the rest): an honest page that says what each will do and when, so no link leads nowhere.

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
- **Settings**: a setup guide (ticks itself where it can see the work in your data), a business setup checklist, alert rules and the integrations planned for stages 3 and 4.

Nothing is sent for you. Texts, email, payments, e-signing and uploads arrive in build stage 3; until then CoBunk copies the message for you to send.

## Public site

`/` is the landing page from the approved mockup (v35): the animated house cutaway, the street, "Follow one house" (five scenes you click through), tools, sample stories, pricing and FAQ.

- Words and numbers live in `src/app/(marketing)/landing-data.ts`. The markup in `Landing.tsx` was converted from the mockup.
- Its styles are in `landing.css`. Every class and animation starts with `lp-`, and the app's styles load only inside the app, so the two never clash.
- Links into the app (Sign in, plan buttons) are plain links that load a fresh page, for the same reason.
- Still to fill in: `[PRICE]` on each plan and `[TRIAL LENGTH]` under the hero.

## Run it

```
npm install
npm run dev        # http://localhost:3100
npm test           # deal math, guided deals, launches, placements and calendar
npm run typecheck
npm run lint
npm run build
```

## How it's put together

| Path | What it holds |
| --- | --- |
| `src/lib/arch.ts` | The 4 stages, 17 modules, sidebar groups and tabs. One source for the navigation and the placeholder pages. |
| `src/lib/types.ts` | Shared records: Org, Person, House (rooms and beds), Lead, Deal, Task, Activity, Launch, Placement, Agency, CalEvent, Settings. |
| `src/lib/deal-math.ts` | Lease and buy deal math. Pure functions with tests. |
| `src/lib/deal-steps.ts` | The six guided steps: what each one needs and what it does automatically. |
| `src/lib/flow.ts` | The guided-step pattern shared by deals, launches and placements. |
| `src/lib/launch-steps.ts`, `src/lib/placement-steps.ts` | The eight launch steps and six placement steps. |
| `src/lib/ops.ts` | Every change to the data, as pure functions with tests. |
| `src/lib/ops-launch.ts`, `src/lib/ops-fill.ts` | Changes for launches and the room board; placements, agencies and settings. |
| `src/lib/listing.ts` | The photo shot list and the ad wording check. |
| `src/lib/calendar.ts` | Builds the calendar from tasks, events, launches, move-ins and rent. |
| `src/lib/settings-data.ts` | Default house rules, screening rules, alerts, setup and business checklists, integrations. |
| `src/lib/seed.ts` | Sample company (Sunrise Co-Living). Every name and address is made up. |
| `src/lib/store.tsx` | Keeps the data and saves it in this browser (`localStorage`). |

**Data is saved in the browser for now.** Every page changes data only through the functions in `ops.ts`, so moving to Firestore (`orgs/{orgId}/...` in the `cobunk-app` Firebase project) means replacing the store, not the pages. "Reset sample data" at the bottom of every page restores the sample company. Saved data from stage 1 (version 1) is upgraded on load: the new launches, placements, agencies, events and settings come from the sample company.
