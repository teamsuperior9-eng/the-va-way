# Members + Today redesign: audit and plan

Status: plan, waiting for the owner's OK. Nothing here is built yet.

Sources: the app as it is today (an audit of `src/`, `functions/`), and the book (`playbook/manual/ch/*.md`,
`lp-all.json`, `member-journey.json`, `partner-journey.json`, `member-book.json`). Book references are Ch X.Y
(manual chapters) and LP NN (Launch Pack items).

---

## 1. Should the Waitlist and Screening rules become one Members system?

Yes. Today they are three disconnected things, and the person's life after move-in has no home at all:

| Today | Where | Problem |
|---|---|---|
| Waitlist | `/placements` (table + 6-step workspace) | Ends at move-in. Status is worked out from hard-coded step numbers. |
| Screening rules | `/placements/rules` | A list of sentences. Nothing evaluates them; results are clicked by hand. Finishing or skipping the decision step approves the person even with a failed rule (`ops-fill.ts:123`). |
| Members | a "Member" chip in Contacts (`/people`) | No member list, no stage, no rent/deposit/repairs/placement on the person's record. Notice and move-out sit on the person page and the house page. |
| Member terms | deposit on the rules page, house rules in Launch, notice days in Settings › Member app | Four places for one set of terms. |

The same stages are coded four times (`PLACEMENT_STEPS`, partner portal `CLIENT_STEPS`, member app `MOVE_IN_STEPS`,
the waitlist filters) and the status three ways (`placementLabel`, `clientStage`, `applicationStatus`).

**Decision: one Members module, one lifecycle model, one record per person.** The Waitlist, the screening rules,
the member terms and the member list all become parts of it. The partner portal and the member app read the
same model, so a stage means the same thing everywhere.

---

## 2. The lifecycle (one model, `src/lib/lifecycle.ts`)

Nine stages, worked out from the records that already exist (placement, rent account, notices, turnover). No
new status field to keep in sync.

```
 Interested → Applied → Documents → Decision → Ready to move in → Moving in → Living here → Leaving → Moved out
 (waitlist)                         (rules)    (agreement, hold     (day-of)     (first 30 days    (notice)
                                                payment)                          flagged)
                         ↘ Declined (names a rule)      ↘ Withdrew
```

Each stage defines: who owns it (VA, Owner, House manager, Bookkeeper), what it needs, what CoBunk does when
it's done (tasks, messages, automations), how long it should take (so stuck people surface), and the book's
checks for it. Stages are data, not hard-coded indexes, so steps can be configured without breaking the flow.

What each stage adds over today (book source in brackets):

1. **Interested.** Pre-screen: the two quick questions, move-in date and "stable income?" (LP 22 Day 3, Ch 5.3);
   serious / just asking; tour video sent (LP 08); the waitlist built before the house opens (Ch 4.1, LP 48/49).
   New: "still interested?" check-ins and a rule for when a quiet person leaves the list (the book has none, gap).
2. **Applied.** The Member Application (LP 31), with every answer on the record. The three questions with
   written answers (LP 43). No application fee (none in the book).
3. **Documents.** ID, proof of income (any lawful source), background-check consent. Uploads tick the needs.
4. **Decision.** The screening engine (section 3). Approve only when every rule passes; decline must name one.
5. **Ready to move in.** Bed held, Member Agreement (LP 11) sent and signed through Documents (no more
   auto-"signed" record), Room Inventory (LP 40), hold payment / deposit logged (LP 04/22/44, Ch 6.1), move-in
   details sent the day before (LP 01-1).
6. **Moving in.** Walkthrough, inventory signed item by item, first rent collected and logged that day, welcome
   kit, welcome message that evening (LP 02-1), caseworker thank-you (LP 03-3), "Room filled" post (LP 22).
7. **Living here.** Rent account, payments, deposit, repairs, chores, documents, messages in one place.
   First 30 days flagged; mid-month check-in around the 15th (LP 01-2); referral ask (LP 19); house reminder and
   conflict messages one click away (LP 02-2/3); "house lead" member with a discount (LP 25).
8. **Leaving.** Notice from either side: the team (exists) and, new, the member from the member app. Copy the
   caseworker (Ch 6.4, LP 12). The bed shows as opening on the end date, and the waitlist match starts at once.
9. **Moved out.** Move-out inspection against the move-in inventory (new; LP 40 says "similar condition"),
   deposit returned or itemized within 14 days (exists), turnover.

**Refill loop (Ch 6.5).** The day a bed opens or a notice is given, CoBunk ranks the waitlist (needs it soonest,
serious, documents in) and offers "Tour today?" (LP 20) to the top people, with the time-sensitive script
(LP 49 #2). The 7-day room-fill checklist (LP 22) runs on that bed.

**Referral partners.** Each stage change can update the caseworker, but only after the applicant signs a
release (the book has no release form; this is a gap CoBunk must close before sharing anything).

---

## 3. Screening engine (`src/lib/screening.ts`)

Rules stop being sentences and become checks with evidence:

| Kind | Checks | Example |
|---|---|---|
| Answer | an Application answer | Agrees to the house rules |
| Income | proof of income against the bed price, any lawful source | Income at least 2× the bed price |
| Date | move-in date | Can move in by the date |
| Document | a document is in | Signed background-check consent |
| Review | a person decides, with a written reason | Background reviewed case by case |

- Each rule evaluates to **passes / waiting for … / doesn't meet it**, showing what it was decided from. Answers and
  documents fill most of them in; a person confirms.
- "Waiting" blocks the decision. Skipping the decision step no longer approves anyone.
- The rules in force are saved on each decision (a snapshot), so changing a rule later never rewrites history.
- The fair-housing guard runs on every edit, not only on Add. Rules about where income comes from (VA, SSI,
  vouchers), disability, religion, race, family, age and so on can't be saved.
- Same questions and same terms for everyone (member-book.json guards).

**The book's own screening lists (LP 32, LP 42) conflict with fair housing.** "No one in a program or on
assistance", "no ESAs", "no criminal history in 10 years", "no one from shelters" are flagged in
`member-journey.json` `fair_housing_flags`. Recommended: they stay out of the rules; what the book really screens
for (can pay on time, ready to move in, peaceful home, agrees to the rules) becomes rules that are allowed, and
LP 43's red and green flags become interview notes, not pass/fail rules.

---

## 4. The Members module (screens)

Navigation: **Members** joins Today and Message center at the top of the sidebar (it's daily work). Stage 3
"Sign up members" opens Members on the applicant half. `/placements/*` redirects.

Tabs: **Flow · Rules · Automations & AI**

**Flow (home).** One continuous funnel across the top: a band that narrows stage by stage (the visual language
of Leads › Pipeline), each stage showing its count, how many are stuck past its time, and the next action.
Choosing a stage opens that stage's lane below: people as rows with their progress, what they wait on and one
action. Above the funnel: open beds and beds opening (from notices), so supply and demand sit side by side.
Plus Add someone, the application link, and "Tour today?" when a bed is open.

**Member record (one page per person, `/members/[id]`).**
- Header: name, stage on a horizontal rail, house and bed, caseworker, call / text / message.
- The current stage's work: needs, checks, the action.
- One timeline of everything: application answers, screening with evidence, decision, documents, payments,
  messages, repairs, notices, stage changes, automations.
- Side: rent and deposit, documents, tasks.
- It replaces both `/placements/[id]` and the member part of `/people/[id]` (Contacts keeps the contact card and
  links here).

**Rules (one place for member terms).** Screening rules (the engine above), payment and deposit, house rules,
notice days, waitlist upkeep (check-in cadence, when someone leaves the list), and the stage timings that mark
someone as stuck.

**Automations & AI.** Covers applicants *and* members. Today the member automations appear on no tab.

---

## 5. Today: the command center

Today stops being a long list. It reads the whole business and answers "what do I do now?".

1. **The pulse.** One sentence on the day and a progress ring for today's work, across everything (not only
   deals): members, houses, money, leads.
2. **Do these first.** One ranked list merging urgent alerts, decisions waiting (screening), move-ins and
   move-outs in the next 3 days, late rent, messages unanswered since this morning (the book: reply the same
   day), notices, overdue tasks and stuck people. Each item has its action and opens the record or step it's
   about. The ranking is rules, so it's predictable. An optional AI line explains the plan for the day.
3. **The members funnel, small.** The same band as Members; a tap opens that stage.
4. **The book's daily routine (Ch 6.7, LP 15).** Its seven daily moves with live counts: answer messages,
   contact one partner, repost the listing, send one tour, follow up one lead, review rooms opening, one
   visibility action. They tick themselves from what actually happened.
5. **The next 7 days.** A strip of move-ins, move-outs, tours, rent due, lease ends and inspections.
6. **Money and houses.** Rent collected against expected, balance owed (the book's ledger dashboard, Ch 6.1),
   beds lit (the windows).
7. **What happened.** Activity and alerts in one feed.

"Run by" remembers your role, and defaults to it when you're signed in.

---

## 6. Design language (shared by Members and Today)

- A few shared pieces, built once in `src/components/flow/`: FunnelBand (SVG), StageRail, Timeline, PriorityRow,
  WeekStrip, PulseRing.
- Open layouts: sections divided by space and thin rules, not boxed cards; one accent per stage; motion only
  where something changes (a person moving stage, a count updating).
- Responsive: the funnel turns vertical on phones and the lanes become stacked rows.
- Everything reads the live store, so Members, Today, the bell, the partner portal and the member app always
  agree.

---

## 7. Gaps and clean-up

**Missing (book):** pre-screen and serious/just-asking; tour sent; hold payment; Room Inventory; move-in details
and welcome messages tied to the stages; mid-month check-in; referral ask; house lead; member-initiated notice;
move-out inspection; waitlist ranking and "Tour today?" on a bed opening; "Room filled" post; caseworker thanks.

**Missing (book gaps CoBunk must fill):** waitlist check-ins and removal; release before telling a caseworker
anything; approve/decline messages that are fair (the book only says to "politely stop"); renewals (the book has
none; lease end date tracked).

**Fix:**
- Screening approve-on-skip.
- The rule guard runs on edits too.
- The auto-"signed" Member Agreement.
- Duplicate tasks, where the steps and the built-in automations both make the same ones.
- Referral income stored in the accommodations note.
- The application link: `/form` in Documents vs `/apply` in templates.
- Member automations with no tab.
- Referral intake only running in cloud mode.

**Remove:** `Settings.alerts` (old alert rules, replaced by `alertRules`), `Settings.digest` (never used), the three
duplicate step lists and status functions (replaced by `lifecycle.ts`).

**Done in phase 5:**
- The Member Agreement step no longer files a signed agreement on its own. If a signed one is on record it adds
  nothing; if not, it files "Member Agreement · signed on paper", which is what the tick means.
- Duplicate tasks: with the built-in "Approved" automation on, the screening step doesn't also add "Send the Member
  Agreement"; with "Declined" on, a decline doesn't also add "Send the written notice".
- Every old `/placements` link goes to the member record or Members; the joining steps lost their own History box
  (the record's timeline shows everything).
- `Settings.alerts`, `AlertRule` and `Settings.digest` are gone; "Room board" is "Members › Beds" everywhere.
- Notice from the member app: Moving in & out › "Give your written notice" (date no sooner than the agreement's
  days, a reason if they like, a second tap to send). It goes as a message with `notice`; the team's app saves it
  as their notice (`membership-end.ts › noticesFromApp`), or adds a task to write back if it can't be saved. The
  Firestore rules let a member add `notice` (a date and a 200-character reason) to their own message.

**Done in the last clean-up:**
- The partner portal and the member app read the team's stages. A caseworker's client track follows the stage
  (approved is past Screening), and a housed client shows "Moving out" or "Moved out" from `lifecycle.ts`. The
  member app's status is the team's stage in a member's words ("Documents needed", "Being reviewed", "Moving in").
- The link to apply in documents is the Member Application (`/apply/{orgId}`) or the company's own link, never the
  website contact form (`/form`), which takes questions, not applications (`member-application.ts › applyLink`).
- Referral income: already kept out of the note since phase 1. The amount goes to `income` for screening, and
  where it comes from isn't stored.
- Automations: member workflows are on Members › Automations & AI since phase 2, and the bed and house ones (a room
  opens, a bed sits empty, a house opens) now are too. A test checks every kind of workflow has a tab.
- Referral intake: works in both modes. In the sample, the partner portal adds the referral straight to the
  waitlist; with accounts, the first team app to see it does (checked in the app).

**Still open:** nothing from this plan.

---

## 8. Build order (each phase ships on its own)

1. **Lifecycle model and screening engine.** `lifecycle.ts`, `screening.ts`, migrating current placements and
   rules, the bypass fixed, tests. The current screens keep working on top.
2. **Members module.** Flow, the member record and Rules; the old routes redirect; Contacts links in.
3. **Book gaps.** Pre-screen and tour, hold payment and inventory, move-in and welcome, the first 30 days,
   notice from the member app, move-out inspection, the refill loop, caseworker updates with a release.
4. **Today command center.**
5. **Clean-up.** The partner portal and the member app read `lifecycle.ts`; duplicate tasks and automations
   are merged; dead settings are removed.

---

## 9. Members and beds as one flow (added during phase 4)

**Audit: two systems describing the same events.**

| The same event | Members (`/members`) | Beds to fill (`/rooms`) |
|---|---|---|
| Who gets a bed | "Who's next for a bed": ranked by need-by date, serious, documents, waiting time (`joining.ts`) | Bed panel › "Match from the waitlist": sorted by step number only |
| Ending a stay | Notice → countdown → move-out inspection → deposit → turnover (`membership-end.ts`, `joining.ts`) | "Start turnover": marks them moved out on the spot, skipping notice, inspection and deposit |
| Late rent | Real rent rows in Money (`lateRows`) | A hand-set `bed.late` flag that can disagree with Money |
| Who's waiting | Stages from `lifecycle.ts` | "Active placements without a bed", a second count |
| Links | `/members/{person}` | Still to the old `/placements` |

**The model: a bed is the other side of a member's stage.** A bed's state is read from the person in it,
never set separately:

| Member stage | Bed state | Light |
|---|---|---|
| Interested → Decision | Open (who's next is ranked for it) | pulsing green |
| Ready to move in | Held for them | outlined, their initials |
| Moving in | Moving in on {date} | half lit |
| Living here | Filled | lit (red edge if Money says late) |
| Leaving | Opens on {move-out date} | lit, with a countdown |
| Moved out | Turning over until {ready date} | striped |

Turnover done → Open → the ranking offers it again. That loop is the whole business: one flow.

**Screens.**
- **Members › Flow** keeps the people funnel and adds the bed band under it, column for column (open beds under
  the joining stages, held under Ready, filled under Living, opening under Leaving, turning over under Moved
  out). One picture: people coming in, beds going round.
- **Members › Beds** is today's room board, moved: every house and bed as a window. Picking a bed shows the
  person's stage and record. On an open bed it shows the same "who's next" ranking. On a filled bed, "Record
  notice" runs the real notice flow instead of the shortcut. Late comes from Money.
- **Members › Listings** is today's "Post on Facebook", since it fills beds.
- **Open a house** keeps only the launch steps (a house's flow, not a member's).
- `/rooms` and `/rooms/facebook` redirect. One ranking, one move-out and one late signal.
