# BorrowBox

A single-campus web app for renting, lending for free and buying used items. Students can assemble project kits from several owners, reserve times, negotiate a sale, message one another and confirm exchanges in person.

![BorrowBox campus exchange](public/media/20.webp)

## [Open BorrowBox](https://priince02x.github.io/BorrowBox/)

The public link opens the live campus app. Sign in to see listings, message members or request items. The public rent-or-buy calculator works without an account.

- **New students** can select **Join campus → Request an invite**. Once approved, register with the same college email and the single-use invitation code. Invitations expire in 24 hours.
- **Returning students** can select **Log in** and use their email and password.
- **Campus coordinator** can use **Log in → Coordinator sign-in → Open dashboard → Students**. Verify each request, generate a code and send it privately to the verified college address. Email delivery is manual. Only the site owner can use coordinator access.

## Hosted app

The root page forwards visitors to the HTTPS app and preserves links to specific views. The browser and API share one origin. The server checks permissions for each request, including private photos. The hosted campus starts empty and never enables sample sign-in.

The Worker source is in `cloud/`. It uses the `DB` database with migrations in `cloud/drizzle/`, a private `BUCKET` for uploads, and server secrets `COORDINATOR_EMAIL` and `CREDENTIAL_PEPPER`. The host must supply verified identity headers and strip client-supplied identity headers. Configure its sign-in and sign-out paths when running `node cloud/build.mjs <build-directory> <sign-in-path> <sign-out-path>`. Updating the repository does not redeploy the Worker.

## Local development

Use **Node.js 24 or newer**. Everything needed at runtime is included. There is no package installation, API key, cloud account or payment setup.

On Windows, extract the whole release and double-click **Start-BorrowBox.cmd**. Keep the terminal open while using the app. On any supported operating system you can run the following command from the project folder.

```sh
node server.js --demo
```

Open [the local app](http://127.0.0.1:3000), select **Log in**, then choose **Student**, **Owner** or **Admin**. The sample campus is restricted to loopback. It uses its own `sample-data` directory. Anyone with access to this local demo can switch roles, so use fictional data only.

### Try a complete exchange

1. Select **Student** in a normal window and **Owner** in a private window. Separate browser profiles keep the sessions independent.
2. As Student, open Studio headphones and request one day. The total at pickup is ₹390 including a ₹300 refundable deposit.
3. As Owner, open Activity, select the incoming request and approve it.
4. As Student, open the booking and show the pickup code. As Owner, select Enter or scan code, enter the six digits, check the condition and confirm. Code generation opens one hour before pickup. Camera scanning requires a supported browser. Manual entry works without camera access.
5. Repeat with a new code at return. After both confirmations you can review the exchange or print a receipt.
6. To try resale, send an offer on Engineering textbooks. The owner can counter, accept or decline. The listing closes when the handover is confirmed.

### Try Smart Kit

Open **Smart Kit** as Student. For the default one-day parking sensor example, compare ₹95 in rent across three pickup locations with ₹110 across two. Both require ₹250 in deposits. Each owner approves their own item. If an owner declines, open a related booking and choose a replacement. The other approvals stay in place.

The matcher checks listing titles, dates, rental duration, parts already owned and budget. It supports up to eight distinct part descriptions and compares a bounded set of options. Check electrical and physical compatibility yourself. A replacement shows the new cost before any request is sent.

## Run a separate campus locally

The operator creates one invitation for an already verified college email. Replace the example address below with the intended administrator's address.

```sh
node src/invite.js coordinator@college.example --admin
node server.js
```

Choose **Join campus** and enter the same email and the single-use invite code. Private mode starts empty. It stores data in `data/campus.sqlite` and disables sample sign-in. Use **Account → Admin dashboard → Students** to issue student invitations after verifying membership. Send each code privately to the verified campus address. An invite expires in 24 hours. No automated mail is sent.

The operator can also issue a student invite or a 15-minute password recovery code from a second terminal in the same directory.

```sh
node src/invite.js student@college.example
node src/invite.js student@college.example --reset
```

For recovery, verify the recipient independently and deliver the code only to the registered college address. Use **Log in → Forgot password?**. Resetting a password ends previous sessions.

### Configuration

Set environment variables before the first launch. Use the same settings for the operator commands and the server.

| Variable | Default | Purpose |
| --- | --- | --- |
| `CAMPUS_NAME` | Campus Exchange | Label for the private campus |
| `CAMPUS_DOMAIN` | Empty | Optional exact domain such as `college.example`, fixed when the database is created |
| `DATA_DIR` | `data` or `sample-data` | Private persistent directory outside the public web root |
| `HOST` | `127.0.0.1` | Listening interface |
| `PORT` | `3000` | HTTP port |
| `APP_ORIGIN` | Empty | Exact public HTTPS origin without a trailing slash when using a reverse proxy |

## What the app handles

- Search, filters, saved items, listing edits, photo uploads, availability and overlap checks.
- Rental and free loan bookings, resale offers, counteroffers, cancellations and reviews.
- Campus Relay for consecutive reservations with the owner supervising each return and pickup.
- Urgent one-day requests with deadlines, owner offers and a rent-versus-resale calculator.
- Private listing conversations, in-app notifications, demand and personal reuse summaries.
- Three-minute single-use handover codes with a five-attempt limit. Optional condition photos are accessible to the parties and coordinators.
- Support cases, dispute replies, account restrictions, listing moderation and an audit log.

## Storage and operating limits

In the local version, Node serves the responsive frontend and same-origin JSON API. The built-in SQLite database stores accounts, photos and exchange records. The browser compresses photos to JPEG. The server limits each image to 1.2 MB and each member to 50 MB. Local disk space is finite. Back up the private directory with the server stopped and protect backups like the database. Keep runtime data, invitation codes and credentials out of Git.

Students settle payments and refunds directly at the meetup. The app records confirmations. It cannot verify a bank transfer, hold a deposit or issue a refund. No government ID or home address is required. Coordinators verify membership manually. Removing an account disables access and anonymises the profile. Messages, photos and transaction records may remain for support.

For a self-hosted campus on one persistent Node server, use HTTPS and a reverse proxy for network access. Configure `APP_ORIGIN` and keep the backend port private. A static file host alone cannot run SQLite or the API. The service worker caches public assets. A live connection is required for the marketplace and messages, which refresh periodically.

Before inviting real users, define retention and dispute policies, assign trained coordinators, test backups, review upload handling and run security and load tests for the expected usage. The current implementation fetches campus inventory in one response. Larger deployments will need pagination and more granular updates.

## Tests

```sh
npm test
```

Tests use disposable databases. They cover invitations, account recovery, access controls, photo permissions, bookings, disputes, replay prevention, sale offers, kit replacement, HTML rendering and price comparisons. The optional `node tests/ui.cjs` suite requires a separately installed Playwright and Chromium. Neither is required to run the app.

## Included assets

DM Sans, Fraunces, Lucide icons and the QR encoder are bundled locally. License notices are in `licenses/`. The sample products and campus profiles are illustrative.
