# Lumen launch policy (BRD OD-05) - adopted draft, needs legal review

**Status:** adopted by the product owner on 20 Dec 2026 as the starting point. **It is not legal advice.** Before any public launch, have it reviewed by someone qualified in privacy and consumer law for the launch market (assumed: Australia first). Where this draft says "check", the answer depends on current law and must be confirmed.

## What this document decides, in plain words
Before strangers can sign up, a product has to decide who may use it, what it asks them to agree to, what it keeps about them and for how long, how they get it back or delete it, and what happens if something goes wrong. That is what BRD item OD-05 calls the "authentication, age/consent, privacy and retention policy".

## 1. Who can sign up
| Decision | Detail |
|---|---|
| Launch market | Australia first. Other countries only after this policy is reviewed for them. |
| Minimum age | **13.** At sign-up the learner confirms they are 13 or older. Lumen v1 has no parental-consent flow, so it does not accept under-13s. |
| Learners aged 13 to 17 | Allowed. The sign-up screen and privacy notice suggest telling a parent or guardian, and say plainly what is stored. *Check:* whether the launch market's rules for children's data (for example any children's privacy code in force at launch) require more, such as parental consent or stricter defaults. |
| Accounts | Individual learners only (BRD OD-03). No school or teacher accounts, and no sharing between users. |

## 2. What the learner agrees to
At sign-up the learner ticks one box: *"I am 13 or older and I have read the privacy notice."* The server refuses sign-up without it and records **which version** of the notice was accepted and **when**. If the notice changes materially, the version changes and learners are asked again (re-acceptance flow: to build when the notice first changes).

## 3. What Lumen stores (and does not)
- **Stored:** name, email, a salted password hash (never the password), the learner's own study records (subjects, topics, notes, flashcards and reviews, questions and attempts, marks, tasks and calendar, focus sessions, journal, mistakes, uploaded files and their extracted text), settings, progression (XP, quests, badges), the optional wellbeing check-in answers, and login sessions.
- **Not collected:** date of birth, address, phone number, payment details, location, device fingerprints, advertising identifiers.
- **Not shared:** no third parties, no advertising, no analytics trackers, no external scripts or fonts, and **no AI services** (the AI features were removed; the dormant AI layer makes no calls). Nothing is sold.
- **The wellbeing check-in** is optional, private to the learner, never used for grades or progression, and can be cleared at any time. It is not a medical or psychological assessment.

## 4. How long it is kept
| Data | Retention |
|---|---|
| Account and study records | While the account exists. |
| Deleted account | Removed immediately from the live database, with every uploaded file. (Already built and tested.) |
| Backups | Kept for **30 days**, then deleted automatically (`npm run backup -- --prune-days 30`). A deleted account can therefore survive in backups for up to 30 days; the privacy notice says so. |
| Login sessions | 30 days, or until sign-out; changing the password signs out every other session. |
| Inactive accounts | Not deleted automatically in v1 (there is no email system to warn people first). *Revisit* before launch. |

## 5. The learner's rights, and how they use them
| Right | How |
|---|---|
| See and download their data | Personalisation > Your data > Export my data (a complete JSON file). Built and tested. |
| Correct it | Everything is editable in the app. |
| Delete it | Personalisation > Your data > Delete account (password and confirmation required). Built and tested. |
| Ask a question or complain | A contact address must be published in the privacy notice before launch. **To fill in:** the operator's name and contact email. |

## 6. Security baseline (already built)
Hashed passwords (scrypt), HttpOnly SameSite session cookies (Secure in production), CSRF protection on every change, per-account and per-address login limits, a strict Content Security Policy, upload type and size checks with zip-bomb protection, strict per-account data isolation (tested), and verified backups. An independent security review found no cross-account data access, injection or cross-site scripting; the issues it did find are fixed.

## 7. If something goes wrong (breach response)
1. Contain: take the service offline or revoke sessions (`DELETE FROM sessions`), and rotate any server secrets.
2. Assess within 72 hours: what data, whose, how.
3. Notify affected learners, and the regulator where the law requires it. *Check:* the notification rules in the launch market (Australia has a notifiable data breaches scheme).
4. Restore from a verified backup if data was damaged (`npm run restore`, drill documented in the README).

## 8. What the app enforces (built with this policy)
- Sign-up requires the age and privacy confirmation; the accepted version and time are stored.
- A plain-language privacy notice at `/privacy.html`, linked from sign-up and from Personalisation.
- Backup pruning after 30 days.

## Before public launch (checklist)
- [ ] Legal review of this policy and the privacy notice for the launch market.
- [ ] Fill in the operator name and contact email in the privacy notice.
- [ ] Confirm the minimum age and any extra rules for 13 to 17 year olds.
- [ ] Decide on inactive-account deletion.
- [ ] Run production over HTTPS (Secure cookies), schedule the backup cron with pruning, and test a restore.
