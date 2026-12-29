# PostgreSQL rehearsal and migration gates

The current runtime uses synchronous SQLite. In private Blob mode every request checks out a snapshot and writes compete on its ETag. PostgreSQL could remove the whole-database transfer and allow independent transactions to proceed concurrently. Moving requires application changes and a tested import.

## Generate the schema rehearsal

```sh
node scripts/postgres-plan.js > rehearsal.sql
node --test test/postgres-plan.test.js
```

The generator applies the current migrations to an empty temporary SQLite database. It does not read production data, open a PostgreSQL connection or export records. At SQLite version 17 the output covers 59 tables, 43 indexes beyond primary keys and 112 foreign keys. Check the generated diff after migration changes. The SQL creates a fresh lumen_rehearsal schema inside a transaction and ends with ROLLBACK. Use only an empty disposable PostgreSQL database for syntax validation. With a locally configured disposable database the review command is `psql -X -v ON_ERROR_STOP=1 -d lumen_disposable -f rehearsal.sql`. Confirm the schema is absent afterward. Automated tests inspect generated SQL, they do not execute it on PostgreSQL.

The draft retains text dates and JSON, integer flags, double precision values, compound keys, delete actions, current enumerated checks and UTC timestamp defaults. It creates identity columns for single integer id keys. It maps NOCASE indexed terms to lower with C collation. This preserves an ASCII case-folding strategy for uniqueness. Queries and conflict targets must use matching expressions. Review SQLite nullable primary keys, text sorting, implicit casts and defaults on real fixtures. Unsupported checks, partial indexes, expression indexes and some other features stop generation. Review future triggers, views, collations and schema features manually.

## Before any cutover

1. Replace synchronous get, all, run and tx in server/db.js with an awaited repository interface. Pin a pooled connection per transaction and roll back on rejected promises. Replace question marks, lastInsertRowid, changes, SQLite date arithmetic and INSERT OR IGNORE with parameterized PostgreSQL equivalents. Define safe conversion for BIGINT values returned as strings, particularly IDs and millisecond deadlines.
2. Separate file access from database checkout. Keep private uploads immutable and owner-scoped. Stage new files before committing their references. Queue deletion only after commit and retry safely. Preserve the account-deletion workflow and verify missing-file recovery.
3. Build a separate versioned PostgreSQL migration and importer after validating the draft. Test with synthetic multi-user data first. Copy explicit IDs and reset each identity sequence above its imported maximum. Load parent tables first or validate foreign keys after loading. Check rows by table and owner, orphan counts, uniqueness with mixed-case email and topic names, JSON validity, date precision and file counts and sizes. Keep old sessions and calendar links revoked for disaster recovery.
4. Compare both backends for registration, duplicate requests, concurrent practice submissions, scheduling, quizzes, uploads, export and deletion. Test isolation across accounts, connection exhaustion, retries and rollback after partial failure. Measure restore time and rehearse PostgreSQL backup recovery independently.
5. For an approved cutover, freeze writes, take and verify a final [private archive](cloud-recovery.md), import into an isolated target and reconcile counts again. Keep the original store frozen while smoke testing. Roll back to it before accepting new writes if validation fails. After writes resume, reconcile new transactions before switching back to avoid losing learner progress.

This preparation leaves the live storage mode unchanged. PostgreSQL execution, application porting, data transfer and deployment remain separate work.
