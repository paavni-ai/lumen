# Lumen launch policy (BRD OD-05)

The product owner adopted a starting draft on 20 December 2026. This implementation review accompanies privacy notice version 2026-12-29. Public launch remains pending operator decisions and qualified review for the intended market, initially Australia. This document describes the software and open decisions. It does not establish legal compliance.

## Registration and consent

Lumen is designed for individual learners. Registration requires confirmation that the learner is 13 or older and has read the notice. The server records the version and time. It relies on self-report and has no parental-consent process. The notice suggests reading it with a parent or guardian for ages 13 to 17.

The version in `server/app.js` applies to new registrations. Existing accounts retain their original records. There is no automatic re-acceptance prompt. The original draft called for renewed confirmation after material changes. Before public launch, decide how to notify existing learners and collect any required new confirmation. Never backfill a version as accepted without the learner's action.

## Data and access

- Account data includes name, email, password hash, registration confirmation and session records. Sessions expire after 30 days. Signing out ends the current session. A password change replaces the current session and revokes the others. Expiration alone does not guarantee immediate deletion of the database row.
- Learner records include subjects, notes, reviews, assessments, tasks, calendar entries, activity, uploaded documents and images, extracted text, journal entries, settings and rewards. Activity informs study recommendations and estimates. Optional check-in answers and time are stored with the profile. The learner can edit or clear the check-in. It does not count toward grades or rewards.
- The app separates learner accounts. Administrators can see account details, counts and storage use, reset passwords, disable accounts and delete learner accounts. Infrastructure access to files, databases and backups is a separate privilege. Limit and review both kinds of access.
- The server uses request addresses for rate limiting. The hosting service may process request metadata and logs. Review log access, redaction and retention, especially for calendar URLs. Browser storage can retain timer details, reminders, game progress and preferences on shared devices.
- A calendar subscription is optional. Anyone holding the secret URL can see event and deadline titles, subject names, dates and times. Replacing or disabling the URL stops future access through the old URL. A subscribing service may retain copies.
- AI is off by default. Study recommendations use application logic. A configured administrator connection test sends a fixed message to the selected provider when enabled. Review any change to external processing before enabling it.

## Storage and retention

| Area | Current behaviour |
|---|---|
| Server disk | SQLite, documents and images live on the machine running Lumen. A temporary filesystem can lose data on restart or replacement. |
| Private Vercel Blob | The server works on a temporary database copy, publishes a compressed snapshot and stores referenced uploads as separate private objects. The live snapshot alone is insufficient for recovery of uploads. |
| Account lifetime | No automatic deletion for inactivity. The operator must decide and publish a retention policy for the installation. |
| Trash | Supported deleted items have a 30-day recovery window. Cleanup runs when the trash is listed and at local startup. Expired rows may remain until cleanup. |
| Learner deletion | The live database deletion cascades through linked records. File removal is best effort. In Blob mode cleanup follows successful snapshot publication. Check for failed cleanup or unreferenced uploads. Deletion does not erase downloaded files, browser storage, calendar copies or backups. |
| Local backups | The original draft proposed 30 days. Running `npm run backup -- --prune-days 30` prunes eligible older backup folders after a successful local backup. Scheduling, monitoring, and pruning copies elsewhere require separate setup. |
| Hosted copies | Local backup commands do not cover Blob. Confirm the host's retention, any other copies, storage locations and recovery procedures before promising a deletion deadline. |

## Learner controls

In Personalisation, open Your data. **Export my data** produces JSON containing selected account details and learner records, potentially including journal entries, check-ins, extracted text and trash. It excludes password hashes, sessions, browser-only state and original file contents. Download original documents separately in the Resource Library. The export is not a restorable server backup.

Use the relevant editing controls for corrections where available. **Delete account** requires a password and typing DELETE. Administrator accounts cannot use this self-service action. The operator still needs a contact route for complaints, corrections outside the app, inaccessible accounts and deletion requests.

## Incident preparation

Before launch, name a responder, establish a reporting channel and rehearse containment, investigation and recovery. For a suspected incident, restrict access, preserve relevant evidence securely, assess the affected data and accounts and obtain qualified advice on notification obligations and timing. Rotate affected credentials and revoke compromised sessions or feed links. Verify restored data and reconcile deletions before reopening access.

## Before public launch

- [ ] Publish the actual operator name and monitored contact email in the notice. Preflight flags the placeholder. The check does not verify that an address works.
- [ ] Obtain qualified review of the intended market, age threshold, parental involvement, registration, notice changes, processing, retention and incident response.
- [ ] Document the installation's providers, storage locations, logs, backup schedule, deletion process and inactive-account decisions in the notice.
- [ ] Confirm HTTPS, proxy configuration, secure cookies, account isolation, administrator access and rate limits in the deployed environment.
- [ ] Test backup and recovery for the actual storage mode, including uploads. Verify cleanup after deletion and decide who handles failures.
- [ ] Check that sign-up, Personalisation, exports and the public notice describe the same behaviour.
