# BorrowBox

[Open BorrowBox](https://priince02x.github.io/BorrowBox/) · [Student login](https://priince02x.github.io/BorrowBox/#signin) · [Admin login](https://priince02x.github.io/BorrowBox/#admin)

Rent equipment, borrow for free or buy second-hand from students at your own college. The public home page includes categories and a cost calculator. The campus inventory and conversations require a signed-in account.

## Joining the campus

1. Choose **Join campus**. Use a personal or college email, an Indian mobile number and a password.
2. Enter your full name, college name as printed on your ID, branch, graduation year and student number. No college is preselected. Send a clear photo of the front of your college ID. Cover unrelated details.
3. Save your recovery key privately. Browse and save items while an administrator checks your ID.
4. Check **Account** for the decision. If asked to correct a photo, upload a replacement there.

The ID photo and readable student number are deleted from the active review table after approval or rejection. A keyed fingerprint supports duplicate checks. An approved badge only indicates a manual check of the submitted document. Phone numbers and email addresses are self-reported.

## Appearance and campus selection

The sun or moon button toggles the theme. It follows the device preference until you choose a mode, then remembers that choice on this browser. Password fields have a visibility button. The checklist requires uppercase, lowercase, a digit and a special character when creating or changing a password. Existing credentials still work.

The hosted app scopes listings, member profiles, photos and requests by college. Names are normalized for capitalization, spacing and common punctuation. Use the full college name and the campus location if needed. Different abbreviations may create separate groups. Existing members keep their original campus. The admin reviews all campuses and sees the college name beside each pending ID.

## Verification and reporting

- Yellow means pending review or an update is needed.
- Green means the student ID was approved.
- Red means an administrator restricted trading. The member can appeal via Help and finish returns of active rentals.
- Suspension ends sessions. Resolve outstanding exchanges before suspension.

Use **Report** on a member profile for conduct issues. Only one open report per reporting member and target is counted. Three independent reports raise priority and five trigger urgent review. A human reviews the evidence and records the decision. Existing booking disputes stay attached to the relevant exchange.

## Account security

The administrator uses **First time? Set up admin access** with the preconfigured owner email and single-use temporary password. Complete setup privately and enable a time-based authenticator under **Security**. No credentials belong in the repository.

**Account** supports editing contact details, changing passwords, replacing the recovery key and ending other sessions. **Forgot password?** accepts an unused recovery key. Reset ends other sessions, replaces the key and clears two-step login. Students without a recovery key can ask the admin for a 15-minute reset code. Verify identity independently before sharing one. No automatic email or SMS service is configured.

The GitHub Pages client holds its live session in page memory. Reloading or closing the page signs the browser out. Use **Sign out** to revoke the session on the server. The practice login uses a separate fictional campus in browser memory and never sends sample transactions or photos to the live campus.

## Exchanges

Search, save, list, make offers, message the other party and request dates. Smart Kit compares the rental cost and pickup locations for parts from multiple owners. Campus Relay supports consecutive time slots. Pickup and return use separate time-limited codes with optional condition photos. Settle payments and deposit refunds directly with the other student.

### Campus tools

- **Campus Relay** lets the owner link two approved rental slots up to an hour apart once the first loan is active. At the same public pickup point, the outgoing student submits the condition record and the incoming student confirms receipt within ten minutes. Both steps must take place within 30 minutes of the next start, before its end. The two orders change together. Cancel a handoff to use the usual owner codes.
- **Urgent requests** offers opt-in, in-app alerts. While the app is open, the server checks title keywords, category, budget, campus and one-day availability. Alerts disappear when offered, closed, expired or no longer eligible. The heatmap compares outstanding requests with 24-hour inventory. Missed demand covers closed or expired requests without a booking over the last 30 days.
- **Demand & impact** counts completed loans, distinct borrowed items, rental income and sales separately. Savings count the first recorded comparable purchase price once per item, then subtract all its loan fees. Listings without a reference or sale price are excluded. Reference prices come from owners and are estimates.
- **Photo check** runs a nearest-neighbour anomaly detector in the browser. Use matching camera angles. It can miss changes or highlight shadows. The standalone tool never uploads images. A booking can store evidence photos and accessory checks. During a direct handoff the photo is shared with the owner and both borrowers. An administrator can inspect evidence for reported disputes. There are no automated fees, moderation decisions or money transfers.

## Development

Use Node.js 24 or newer. Run `npm test` for local tests with disposable databases. The production release is built by `node cloud/build.mjs <worker-project-directory>`. The Worker serves the same app and exposes the API. The GitHub Pages entry loads the frontend from `public/` and talks to that API over HTTPS.

The Worker requires a D1 binding named `DB`, migrations from `cloud/drizzle/` and a private `BUCKET` for marketplace photos. Supply `COORDINATOR_EMAIL`, `CREDENTIAL_PEPPER`, `ADMIN_SETUP_HASH` (SHA-256 hex digest of a randomly generated temporary password) and `ADMIN_SETUP_UNTIL` (epoch milliseconds) as runtime secrets. Never commit the secret values. A new deployment needs both the matching Worker and GitHub Pages assets. Keep applied database migrations unchanged.

The legacy loopback test fixtures use synthetic data. Do not use them as the production service. Review data retention, backup access, support capacity and deployment quotas before expanding.

DM Sans, Fraunces, Lucide icons and the QR encoder are bundled locally. See `licenses/` for the corresponding notices.
