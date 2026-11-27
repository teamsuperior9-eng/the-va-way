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
- **Later modules** (Inbox, Room board, Money and the rest): an honest page that says what each will do and when, so no link leads nowhere.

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
npm test           # deal math + guided-deal tests
npm run typecheck
npm run lint
npm run build
```

## How it's put together

| Path | What it holds |
| --- | --- |
| `src/lib/arch.ts` | The 4 stages, 17 modules, sidebar groups and tabs. One source for the navigation and the placeholder pages. |
| `src/lib/types.ts` | Shared records: Org, Person, House (rooms and beds), Lead, Deal, Task, Activity. |
| `src/lib/deal-math.ts` | Lease and buy deal math. Pure functions with tests. |
| `src/lib/deal-steps.ts` | The six guided steps: what each one needs and what it does automatically. |
| `src/lib/ops.ts` | Every change to the data, as pure functions with tests. |
| `src/lib/seed.ts` | Sample company (Sunrise Co-Living). Every name and address is made up. |
| `src/lib/store.tsx` | Keeps the data and saves it in this browser (`localStorage`). |

**Data is saved in the browser for now.** Every page changes data only through the functions in `ops.ts`, so moving to Firestore (`orgs/{orgId}/...` in the `cobunk-app` Firebase project) means replacing the store, not the pages. "Reset sample data" at the bottom of every page restores the sample company.
