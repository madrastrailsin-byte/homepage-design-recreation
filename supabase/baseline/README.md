# CRM database baseline and release procedure

`team_crm_schema.sql` is a sanitized, schema-only reconstruction for a disposable Supabase project or PostgreSQL fixture. It is based on the audited CRM catalog. It contains no customer rows, account credentials, tokens, receipt snapshots, or itinerary data. It expects Supabase's platform schemas and API roles. It is a testing baseline, not a production restore script. The separately tracked public website enquiry migration is independent.

## Before approval

- Use a disposable database and synthetic accounts and bookings. Run the baseline, seed fixtures appropriate to the historical migrations, then apply the migrations in order. The two December 2 enquiry migrations are production-specific and deliberately abort if their audited data does not match. Use synthetic rows with matching IDs and references only in an isolated fixture. Never write those fixture rows to a shared or live project.
- Confirm the production backup and recovery point. Compare live grants, constraints, functions and migration history to the audited installation. Capture counts and checksums for genuine enquiries, receipt snapshots, and publications. Keep any backup inside the authorized infrastructure.
- The two December 2 enquiry repairs were previously applied to the live schema. Reconcile their migration history entries only after comparing their definitions and committed data. Do not replay counter rewrites from the SQL editor.
- Run `preflight.sql` to check normalized bank references for duplicates, preferred quote duplicates, and publications with quote/enquiry mismatches. Stop on a mismatch. Do not delete or merge historical rows to make the migration pass.
- In staging, verify username login for admin, sree and subi, session refresh, staff ownership and publishing, issued receipts, desktop and mobile screens, and WhatsApp preview rendering. Confirm an authorized AI Gateway model supports per-request zero data retention before testing nonpublic supplier documents. Start with a synthetic PDF. Confirm any provider and account-level data-handling requirements separately.

## After production authorization

1. Confirm the target database and Vercel project. Pause CRM edits during the database and application rollout and make a verified backup.
2. Apply the pending migrations in this order, each transactionally: financial numbering `20261202183000`, public itinerary `20261203010000`, finance integrity `20261203011000`, and access/concurrency `20261203012000`. Check historical row counts, preserved originals, live UUIDs and sequence continuity.
3. In Supabase Authentication, turn off **Allow new users to sign up**, leaving email/password sign-in enabled for the three existing accounts. Confirm existing login before ending the maintenance window. Evaluate MFA enrollment and recovery with the administrators before requiring MFA. See [Supabase Auth configuration](https://supabase.com/docs/guides/auth/general-configuration).
4. Stage the corresponding Vercel build and verify protected routes, published and unpublished fixture links, image optimization, share image and metadata, role authorization, representative finance records, and upstream AI behavior using a synthetic file. Promote only after checks pass.
5. Verify production anonymously and with the permitted roles using reads only. Recheck public customer links, admin receipt views, customer numbering, and application logs without printing confidential inputs.

## Rollback and audit

- A failing migration transaction rolls itself back. If a later phase fails, stop promotion and assess which migrations committed. Restore a backup only under a separately approved recovery plan that preserves any intervening genuine writes.
- Before financial writes resume, Vercel can be rolled back to the known previous application deployment after checking database compatibility. After recording new transactions, retain the append-only tables and the reference counters. Use an additive repair rather than dropping tables, resetting counters, rewriting issued snapshots, or reverting already-issued reference formats. If necessary, pause finance writes until the application is corrected.
- The admin-only `reverse_team_financial_transaction(kind, id, reason)` RPC records the actor, time and reason while leaving the original and any receipt snapshot intact. Reverse the wrong entry and record a fresh corrected transaction with the applicable reference. A reversal is a ledger correction and does not send money. Actual refunds remain separate numbered entries. The database blocks a collection reversal while a related customer refund remains active.
- While any eligible booking has negative or incomplete profit, new profit distributions and corpus spending are paused. The recorded actual profit is still shown. This is a safety hold pending an approved loss allocation policy.
