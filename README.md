# Headless Patient Scheduling for Knack

A ready-made **headless Knack** app: a modern patient scheduling app on top of Knack's **Patient Scheduling** template. Knack stays the backend data layer and the place you manage users and access; this repo is the separately built front end, a fast, mobile-first app for patients, doctors and administrators. (New to the idea? Read Knack's [What Is Headless Knack and When Does It Make Sense?](https://www.knack.com/blog/headless-knack/))

It follows the split Knack describes: the **Knack MCP server** at build time, so your AI assistant can read your app's schema and set this up against your real tables and fields, and the **Knack API** at runtime for every record operation, called only from this app's server. You don't build the front end yourself; it's already built, tested and HIPAA-minded. You point it at your Knack app.

**Try the demo:** https://patientscheduling-2e5kvldfgq-uc.a.run.app (synthetic data, reset nightly; the sign-in page lists demo logins).

It's the sibling of the [Headless Patient Portal](https://github.com/Fine-Mountain-Consulting/Headless-Patient-Portal-Template) and shares its engine.

- **Patients:** find a doctor (profile, skills and rates), book from real open times, see and cancel their appointments, prescriptions with one-tap refill requests, and their documents.
- **Doctors:** today's visits, a calendar of their schedule with real start and end times, edit appointments, request time off, their documents and profile, approve refill requests (which writes the refill prescription), their prescriptions, and the patient list with each patient's record.
- **Admin:** a time-off queue (approve or decline doctors' requests; approving adds the day off, which blocks booking), all data, **portal feature switches**, an **Access map** showing what each role can do and why, an activity log, Knack API usage, and Knack sync status.
- **Every table:** search (and choose which field to search), filter, sort, group rows, add, remove and reorder columns, and edit cells in place where the role may. Each table remembers its layout in the browser; search text is never stored.

> [!IMPORTANT]
> **Using this code does not make you HIPAA compliant.** It is built to support HIPAA requirements, but compliance depends on how you run it. You may store protected health information (PHI) only when **all** of these are true:
>
> - you have a signed **Business Associate Agreement (BAA) with Knack** (a Knack HIPAA plan);
> - you have a signed **BAA with your hosting provider** (for example Google Cloud for Firebase), covering every service that handles PHI;
> - you have done the rest of [Before real patients use it](#before-real-patients-use-it), plus your organization's own HIPAA risk assessment, policies and training.
>
> AI coding tools (Claude Code, Cursor, Lovable, Base44 and others) generally **don't sign BAAs**. Use them to set up and change the code, never to view or handle real patient records.
>
> HIPAA compliance is your responsibility. Fine Mountain Consulting and the contributors to this repo make no guarantee of compliance and accept no liability for how it is deployed or used. Until those steps are done, use synthetic test data only.

## Set it up

You need:

- **A Knack app made from Knack's "Patient Scheduling" template.** In Knack, choose **Create App → Select a Template App**, pick **Patient Scheduling** (under *Healthcare*), and click **Create App**. It has the tables *Appointment, Skills, Documents, Rates, Time Off Request, Days Off, Prescription, Prescription Refill Request* and the roles *Doctor, Patient, Admin*. Other healthcare templates (*Patient Portal*, *Electronic Medical Records*) have different tables and won't work here. An app you already built from the Patient Scheduling template works too.
- **The right Knack plan.** Any plan for testing with synthetic data; a **Knack HIPAA plan with a signed BAA** for real patients.
- **Node 22** and the app's **REST API key** (Knack Builder → Settings → API & Code).

**Need help?** Fine Mountain Consulting can configure and install it for you: [finemountainconsulting.com](https://finemountainconsulting.com).

### With your AI assistant (recommended)

1. Open this repo in your AI coding tool (Claude Code, Cursor, Codex, Copilot…).
2. Connect it to **your** Knack account through Knack's MCP server, `https://mcp.knack.com/mcp`. In Claude Code: `claude mcp add --transport http knack https://mcp.knack.com/mcp`. In other tools, add a remote (HTTP) MCP server with that URL.
3. Ask: *"Set up this app for my Knack app"*.

[AGENTS.md](AGENTS.md) gives the assistant the whole procedure. It finds your app, creates `.env`, adds what the template needs to your Knack app (usually just your admin login), checks everything with `npm run setup`, and starts the app. It will ask you for the REST API key when it needs it; the key is passed on the command line and never saved to a file.

### By hand

1. **Install and configure.** The app id is the 24-character id in your Knack Builder URL.

   ```bash
   npm install
   npm run setup -- --app-id <your app id> --test    # test app with synthetic data
   npm run setup -- --app-id <your app id> --hipaa   # HIPAA plan (GovCloud), for real patients
   ```

   This creates `.env` (git-ignored) with a fresh session secret and the right Knack host, reads your app's structure, and lists anything missing with the fix.

2. **Add yourself as an Admin in Knack.** The template already has the **Admin** user role but no users in it. In the Knack Builder, add a record to **Admin** (name, email, password, status Active). This is the login that administers the app.

3. **Optional: doctors' working hours.** Booking works out of the box with Monday–Friday, 9–5, 30-minute visits. To let each doctor set their own, add the fields listed under [Online booking](#online-booking).

4. **Check, then run.**

   ```bash
   KNACK_API_KEY=your-key npm run setup   # adds live checks: key accepted, admin user exists
   KNACK_API_KEY=your-key npm run dev
   ```

   Open http://localhost:5173 and sign in as your Admin user.

Run `npm run setup` any time: it's safe to repeat and tells you exactly what's left.

**Keep the REST API key out of files.** Pass it on the command line locally, and use Secret Manager (Firebase) or your host's secret store in production. `npm run check:keys` (also run in CI) fails if a key, secret or Knack id appears in the repo or the built app.

## How access works

**Access is whatever your Knack app says it is.** The server reads your Knack pages and enforces the same rules:

| In Knack | In the headless app |
| --- | --- |
| A login page limited to a role | That role can use the pages under it |
| A table showing "records connected to the logged-in user" | The role sees only those records |
| A table on a details page (records connected to *this* record) | The role sees them only under a parent record it can see |
| An add or edit form | The role can create or update, and only the form's fields |
| A delete link | The role can delete those rows |
| The columns and fields a page shows | The only fields the role receives |
| Form record rules ("set Patient to the logged-in patient", "today's date") | Applied by the server the same way |
| A table of "records connected to the X records connected to the logged-in user" (Knack's parent source: *prescriptions on my appointments*) | The role sees exactly those records |
| An action link in a table (*Approve request*, *Request*) | The same button, on the same rows, with the same condition, writing the same values and adding the same records |

Pages with no login are **ignored**: there is no anonymous data access. The **Access map** (admin) lists every rule and the Knack page it came from.

Two things are added on top of your Knack pages:

- **Admin**, the template's own user role, gets full access to **every table in the Knack app** (not only the template's) to administer the app, even though the Knack template gives it no pages. Give it only to people who should see everything. (The role is named in the template manifest, `roles.admin`.)
- **Portal features**: abilities this app adds that the Knack template has no page for (see below). Each is **off until an Admin switches it on** under *Administration → Portal features*. A feature only ever covers people's **own** records, can't be switched on if your Knack app lacks a table or field it needs, and shows in the Access map as "Portal feature". Who switched it, and when, is shown there and written to the activity log.

### Portal features

| Feature | When switched on |
| --- | --- |
| **Doctor time off** | Doctors see whether their time-off requests were accepted, and add or delete their own Days Off (the template's *My Days Off* page is an empty placeholder). Days off block booking. |
| **Doctors write prescriptions** | Doctors add prescriptions for their own patients. In the stock template, prescriptions are only created when a doctor approves a refill request. |
| **Doctor working hours** | Doctors set their own working days, hours, appointment length and whether they take online bookings. Needs the optional Doctor fields under [Online booking](#online-booking). |

Booking itself needs no switch: the template's *Book an Appointment* form already lets patients book, and the headless app adds real open times on top (see [Online booking](#online-booking)).

Features are defined in [templates/patient-scheduling/manifest.json](templates/patient-scheduling/manifest.json) by Knack table and field name. If you'd rather grant the same thing with Knack pages, that works too: access from pages and features is combined.

### Security model

- The browser never talks to Knack and never holds a Knack credential. All Knack calls go through the server with your REST API key, which never leaves the server.
- That key bypasses Knack's own permissions, so **the server is the only thing enforcing access**. Scope is applied server-side as a filter; get, update and delete re-check the stored record; "not found" and "not yours" are the same answer.
- Sessions are an HMAC-signed, `HttpOnly`, `SameSite=Strict` cookie that ends when the browser closes. Users are signed out after 15 minutes idle (or Knack's own inactivity setting, if stricter), with a one-minute warning.
- Roles are re-checked against Knack every 2 minutes, so a removed role or deactivated account stops working without waiting for sign-out.
- Every sign-in, record view, list, download, upload, create, update and delete is written to an append-only activity log.
- File downloads go through the server, which checks access and logs the download first. Knack's asset links open without any credential, so they never reach the browser.

## Demo deployment

For showing the app to people, on a **non-HIPAA test app with synthetic data only**. Both scripts refuse the GovCloud host.

1. Create one login per role (Patient, Doctor, Admin), all at `@example.com` addresses. Running it again resets the passwords.

   ```bash
   KNACK_API_KEY=your-key node scripts/demo-logins.mjs --password 'choose-a-demo-password'
   ```

2. Add the two lines the first script prints to `.env` (or your host's config):

   ```bash
   DEMO_MODE=true
   DEMO_LOGINS=Patient|demo.patient@example.com|…;Doctor|demo.doctor@example.com|…;Admin|demo.admin@example.com|…
   ```

3. Fill the demo with synthetic records: appointments (past, today, upcoming), the doctor's rates and profile, prescriptions with a pending and an approved refill, documents, a time-off request waiting for the admin, a day off, and two extra synthetic patients. It first deletes whatever belongs to the demo logins and restores their passwords, so it's safe to repeat; nothing else in the app is touched.

   ```bash
   KNACK_API_KEY=your-key node scripts/seed-demo.mjs            # reset and seed
   KNACK_API_KEY=your-key node scripts/seed-demo.mjs --remove   # delete the demo records only
   ```

**Nightly reset.** On Firebase, a second function, `patientSchedulingDemoReset`, runs the same reset every night at 3:00 AM Eastern when `DEMO_MODE=true`, so testers always start from a clean, current demo (dates move with today). It does nothing when demo mode is off.

With `DEMO_MODE=true`, the sign-in page says this is a test site: no PHI, no HIPAA compliance implied or performed, demo data only. It lists the demo logins for one-click sign-in. The server refuses `DEMO_MODE` on the GovCloud host.

**The demo logins are public.** Anyone who opens the page can use them. The Admin login can change or delete every record and switch portal features. The nightly reset restores the demo's own records, but not other records an admin deletes; leave Admin out of `DEMO_LOGINS` if that matters.

## Keeping up with Knack

`npm run sync` reads your Knack app's structure (tables, fields, pages) from Knack's public metadata endpoint into `.knack/snapshot.json` (git-ignored; it describes *your* app). It checks the app against the template ([templates/patient-scheduling/manifest.json](templates/patient-scheduling/manifest.json)) and prints the access it implies. `npm run access` prints the full access report.

After deploy, the server **re-syncs by itself** every `SYNC_MINUTES` (default 5), and admins can press **Sync now**:

- **Fields added:** appear wherever a Knack page shows them to a role. Generic screens pick them up automatically.
- **Fields or tables renamed:** keep working. Each field's name in the app is locked to its Knack key the first time it's seen.
- **Fields deleted:** the admin overview says which screens are affected. Required template fields make `npm run sync` fail at deploy time.
- **Choices or types changed:** forms and validation follow Knack.
- **Pages or access changed:** the new rules apply at the next sync. Access always follows Knack, even when the template no longer matches.

If Knack can't be reached, the last good structure stays in use.

## Online booking

Patients book from a doctor's page, as in the Knack template, but pick from **real open times** instead of typing any date. Each appointment is written with its **start and end** (the template's *Date/Time* is a calendar field), so its length is on the record and the doctor's calendar shows it.

A time is open when it's within the doctor's working hours and isn't taken by:

- another appointment with that doctor (or one of the patient's own);
- one of the doctor's **Days Off**;
- a **Time Off Request** that an admin has **accepted**.

Working hours are Monday–Friday, 9–5, 30-minute visits unless you add these optional fields to **Doctor** in the Knack Builder (fields only; no pages needed) and switch on **Doctor working hours**: *Available Days* (multiple choice, checkboxes, Monday…Sunday), *Day Starts* and *Day Ends* (multiple choice, single, times like `9:00 AM`), *Appointment Length* (number, minutes), *Online Booking* (yes/no; a doctor with it off isn't offered). An optional *Status* field on Appointment (with a *Cancelled* choice) lets cancelled visits free their time instead of being deleted.

Patients receive only *when* doctors are busy, never whose appointment it is. Every booking is re-checked on the server against fresh data: working hours, at least 2 hours' notice, no more than 90 days ahead, no double-booking.

## Deploy

### Firebase (recommended)

One Cloud Function (`patientScheduling`) serves the whole site: the built web app and the API, from one origin. The activity log and the feature switches are stored in Firestore.

**Shares a project with other templates.** Fine Mountain Consulting's headless templates can run side by side in one Firebase project, so everything this one owns is named after its template id, `patient-scheduling`:

| What | Name |
| --- | --- |
| Functions codebase (`firebase.json`) | `patient-scheduling` |
| Function | `patientScheduling` (the Patient Portal's is `api`) |
| Secrets | `PATIENT_SCHEDULING_KNACK_API_KEY`, `PATIENT_SCHEDULING_SESSION_SECRET` |
| Firestore | `templates/patient-scheduling/audit/…`, `templates/patient-scheduling/settings/features` |

Always deploy with `--only functions:patient-scheduling`. A plain `firebase deploy` would also deploy Firestore rules, and a deploy under another template's codebase offers to **delete** that template's functions: say no to any delete prompt. This repo doesn't deploy Firestore rules; the project's rules (deny all client access) are shared.

**No Firebase Hosting.** Hosting is not a covered service under Google's HIPAA BAA, and a Hosting rewrite would carry every patient request through it. Cloud Functions, Cloud Run and Firestore are covered. One origin also keeps the session cookie first-party.

Before the first deploy: install the [Firebase CLI](https://firebase.google.com/docs/cli), have a Firebase project on the **Blaze** plan (Cloud Functions need it) with a **Firestore** database, then `firebase login`.

```bash
npm run sync
firebase functions:secrets:set PATIENT_SCHEDULING_KNACK_API_KEY --project <project>
firebase functions:secrets:set PATIENT_SCHEDULING_SESSION_SECRET --project <project>
# packages/server-firebase/.env (not committed): KNACK_APP_ID, KNACK_API_HOST,
#   COMPLIANCE_TIER, APP_NAME, SYNC_MINUTES, …
npm run build:firebase
firebase functions:list --project <project>        # check nothing else will be replaced
firebase deploy --only functions:patient-scheduling --project <project>
gcloud run services describe patientscheduling --region us-central1 --project <project> --format='value(status.url)'
```

Open the **Cloud Run URL** that last command prints. Don't use the `cloudfunctions.net` address: it puts the function name in front of every path, and the app's own `/api/...` calls would miss. For your own domain, map it to the Cloud Run service (Cloud Run domain mapping, or an HTTPS load balancer). Both are covered. Don't put Firebase Hosting in front.

### Any Node host (Docker, Render, Fly, a VM)

```bash
npm run sync && npm run build
KNACK_API_KEY=… SESSION_SECRET=… KNACK_APP_ID=… npm start   # port 8787
```

Put it behind TLS. The activity log goes to `DATA_DIR/audit.jsonl`, which may contain PHI: keep it on an encrypted volume readable only by the service. Feature switches are kept in `DATA_DIR/features.json`.

## Before real patients use it

This code does not make a deployment HIPAA compliant; it can only be as compliant as everything it runs on and the practices of the organization running it. **No PHI until you have a BAA with Knack and a BAA with your hosting provider.** Before the first real patient record:

1. **Business Associate Agreements** with Knack (HIPAA plan, GovCloud), your cloud (Google Cloud BAA, which covers Cloud Functions, Cloud Run and Firestore but **not** Firebase Hosting or plain Firebase Auth), and anything else that touches PHI.
2. **Knack HIPAA tenant.** Set `KNACK_API_HOST=https://usgc-api.knack.com/v1`. The commercial host *accepts* writes for a GovCloud app, answers 200, and drops them. With `COMPLIANCE_TIER=hipaa` the server refuses the commercial host unless `ALLOW_COMMERCIAL_HOST_FOR_DEMO=true`, which is only for synthetic demo data.
3. **Front door.** The function is the front door, with no Firebase Hosting in front of it (see Deploy). If you add a custom domain, use Cloud Run domain mapping or an HTTPS load balancer. This template signs people in with its own Knack-backed session, not Firebase Auth. If you add Firebase sign-in, upgrade it to **Identity Platform**, which the BAA covers; plain Firebase Auth is not.
4. **Retention** for the activity log, agreed with the practice. Leave `AUDIT_VALUES=false` unless the practice needs before/after values (which makes the log itself PHI).
5. **Lock down Knack's own live app.** It is still reachable at your Knack URL. Remove public pages, or turn the live app off once the headless app replaces it.
6. **Demo mode off.** `DEMO_MODE` unset, and never run `seed-demo.mjs` or `demo-logins.mjs` against a real tenant. All three are refused on GovCloud hosts.

## Repository layout

| Path | What it is |
| --- | --- |
| [packages/core](packages/core) | Platform-neutral server: Knack client, app model, access policy derived from Knack pages, sessions, booking, the HTTP API. No platform imports. |
| [packages/server-node](packages/server-node) | Runs core on any Node host. |
| [packages/server-firebase](packages/server-firebase) | Runs core as a Firebase Cloud Function. |
| [apps/web](apps/web) | The React app (Vite, Tailwind, TanStack Query, [@fmc/knack-ui](https://github.com/Fine-Mountain-Consulting/knack-ui)). |
| [templates/patient-scheduling](templates/patient-scheduling) | What this template needs from the Knack app, by name. |
| [scripts](scripts) | `setup`, `sync`, `access-report`, `check-no-keys`, `dev`, and for demo apps `demo-logins` and `seed-demo`. |

`npm run verify` runs what CI runs: key check, typecheck, tests, build.

Working on the code with an AI assistant? [AGENTS.md](AGENTS.md) has the rules it must follow.

## Help

Fine Mountain Consulting built this template and can configure, install or extend it for you: [finemountainconsulting.com](https://finemountainconsulting.com).

## Contributing

This repository doesn't accept outside contributions; see [CONTRIBUTING.md](CONTRIBUTING.md). Fork it to make your own changes.

## License

[MIT](LICENSE) © Fine Mountain Consulting LLC. You may use, change and redistribute this code, including commercially, as long as you keep the copyright and license notice. It comes with no warranty; see the HIPAA notice at the top.
