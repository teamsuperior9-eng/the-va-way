# Store listings: CoBunk and CoBunk Partners

Draft text for the App Store and Google Play, ready to paste. The owner signs in, pays the fees and accepts the
agreements; nothing here has been submitted. How the apps are built: `docs/MEMBER_APP.md`.

Character limits are noted in brackets; every line below fits.

---

## What only the owner can do

| | Apple App Store | Google Play |
|---|---|---|
| Account | Apple Developer Program, $99/year (an organization needs a D-U-N-S number) | Google Play developer account, $25 once |
| Agreements | Accept the Program License and the Paid/Free Apps agreements in App Store Connect | Accept the Developer Distribution Agreement |
| Create the apps | App Store Connect › Apps › New App, bundle ids `com.cobunk.member` and `com.cobunk.partner` | Play Console › Create app, twice |
| Signing | Codemagic's App Store Connect key "CoBunk App Store Connect", or Xcode on a Mac | An upload key per app, kept by you (`cobunk_upload_key`, `cobunk_partner_upload_key` in Codemagic); turn on Play App Signing |
| Notifications on iPhone | APNs key (.p8) uploaded in Firebase › Cloud Messaging | Nothing extra |
| Testing before release | TestFlight | A personal account made after Nov 2023 needs a closed test with 12+ testers for 14 days |
| Reviewer logins | A test member and a test partner, with sample data (below) | The same |

---

## 1. CoBunk (the member app), `com.cobunk.member`

**App name** [30]: CoBunk

**Subtitle** (App Store) [30]: Rent, repairs and your house

**Short description** (Google Play) [80]: Pay rent, report repairs, message your house and sign documents in one place.

**Promotional text** (App Store) [170]: Everything about your room in a CoBunk house: rent due dates, repair requests with photos, house rules, chores and messages from your house manager.

**Description** [4000]:

> CoBunk is the app for members of CoBunk shared homes. Your house invites you, and everything about your room is
> in one place.
>
> Rent
> - See what's due and when, and what you've paid
> - Pay rent from your phone
> - Get a reminder before rent is due
>
> Repairs
> - Report something that needs fixing, with photos
> - Follow it from sent to scheduled to fixed
>
> Your house
> - House rules and the chore chart
> - Who your house manager is and how to reach them
> - Documents to read and sign
>
> Messages
> - Write to your house team and get answers in the app
> - Notifications when your house writes to you
>
> You need an invite from your house to use CoBunk. Ask your house manager if you don't have one yet.

**Keywords** (App Store) [100]: rent,coliving,shared housing,room,repairs,house rules,roommates,tenant,chores,maintenance

**Category:** Lifestyle (second: Productivity)

**Review notes:**

> CoBunk is for members of CoBunk shared homes. Sign in with the test member below; it has a house, a rent plan and
> a repair request. Native features: push notifications for house messages and rent reminders, the camera for
> repair photos, links from emails that open the app, and sign-in kept on the phone. Rent is paid through the
> house's own Stripe payment page, opened in the in-app browser.
> Test member: [email] / [password]

---

## 2. CoBunk Partners (the partner app), `com.cobunk.partner`

**App name** [30]: CoBunk Partners

**Subtitle** (App Store) [30]: Refer clients, find open beds

**Short description** (Google Play) [80]: Refer clients to CoBunk homes, follow each step to move-in, and see open beds.

**Promotional text** (App Store) [170]: For caseworkers and referral partners: send a referral in a minute, see open beds with house tours, and follow every client from referral to move-in.

**Description** [4000]:

> CoBunk Partners is the app for caseworkers and referral partners who place clients in CoBunk shared homes.
>
> Refer
> - Send a quick referral, or open the Member Application for your client
> - Pick an open bed and refer straight to it
>
> Follow your clients
> - Every client's steps to a home, from referral to move-in
> - What's still needed, payments due and documents to sign
>
> Open beds
> - Houses with open beds and when they open
> - House tour videos
> - Bed alerts, in the app or by email or text
>
> Messages
> - Write to the house team and get answers in the app
> - Notifications for new messages and new open beds
>
> You need an invite from the house you work with to use CoBunk Partners.

**Keywords** (App Store) [100]: caseworker,referral,housing,shared housing,open beds,placement,coliving,social services,reentry

**Category:** Business (second: Productivity)

**Review notes:**

> CoBunk Partners is for caseworkers who refer clients to CoBunk shared homes. Sign in with the test partner below;
> it has two clients and an open bed. Native features: push notifications for team messages and bed alerts, links
> from emails that open the app, and sign-in kept on the phone.
> Test partner: [email] / [password]

---

## Both apps

**Support URL:** https://cobunk.com (a contact page works). **Marketing URL:** https://cobunk.com.
**Privacy policy URL:** https://cobunk.com/privacy. Check that it covers the apps: sign-in, photos you attach,
notifications and payments through Stripe.

**Age rating:** no objectionable content in either app. Apple: 4+. Google (IARC questionnaire): Everyone.

**App Privacy (Apple) / Data safety (Google).** The same answers for both apps:

| Data | Collected | Why | Linked to the user | Tracking |
|---|---|---|---|---|
| Name, email address | Yes | Account, messages from the house | Yes | No |
| Phone number | Partner app only, if they turn on text alerts | Bed alerts by text | Yes | No |
| Photos | Member app, only the ones they attach to a repair | Repair requests | Yes | No |
| Messages they write | Yes | Messages with the house team | Yes | No |
| Device ID (notification token) | Yes | Notifications | Yes | No |
| Payment info | No: Stripe handles it on its own page | | | |

Data is encrypted in transit. Members and partners can ask the house to delete their account.

**Screenshots.** Take them from the debug builds once a test account has sample data.
- iPhone 6.9" (1320 × 2868) and 6.5" (1284 × 2778): required by Apple.
- Android phone: at least 2, 1080 × 1920 or larger. Also a 1024 × 500 feature graphic for Google Play.
- Member app: Home, Rent, Repairs, Messages, House.
- Partner app: Home, Clients, a client's steps, Open beds, Refer.

**Icons.** Already made: `assets/icon-only.png` (member) and `assets/partner/icon-only.png` (partner), 1024 × 1024
with no transparency. Google Play also wants a 512 × 512 icon: the same artwork, smaller.

**Links that open the apps** (after the apps exist in the stores):
- `https://app.cobunk.com/.well-known/apple-app-site-association`: `<TeamID>.com.cobunk.member` for `/my*`, `/pay/*`,
  `/sign/*`, and `<TeamID>.com.cobunk.partner` for `/partner*`.
- `https://app.cobunk.com/.well-known/assetlinks.json`: one entry per app with its Play App Signing SHA-256.
