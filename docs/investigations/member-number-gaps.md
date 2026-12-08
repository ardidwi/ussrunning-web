# Why member numbers jump

## What happens

USS-000975 and USS-000976 can be issued when only about 40 accounts exist. The number comes from a database counter. A new row is only one of the things that can advance it. The code explains how the gap can arise. The history of those two numbers remains unverified.

## Root cause

[Migration 020, lines 2–22](../../database/migrations/020_member_identity.sql#L2) backfills existing rows and sets `member_number` to `nextval(...)` by default. PostgreSQL takes that number before it checks whether an insert conflicts. It keeps the advance even if the statement fails or its transaction rolls back.

[Account provisioning, lines 12–26 and 34–44](../../lib/auth/account-repository.ts#L12) takes a lock for the provider ID, then attempts an insert every time. A repeat call reaches `ON CONFLICT ... DO NOTHING` after taking a number. A duplicate email can fail the insert after taking a number. A later failure while creating the profile or assigning the member role can roll back the account and still leave a gap. A retry attempts another insert. [First trusted account access, lines 7–16](../../lib/auth/account-provisioning.ts#L7) calls provisioning even for an existing account, so ordinary signed-in requests can also contribute.

The [lifecycle tests, lines 7–18 and 83–125](../../tests/auth-account-lifecycle.test.mjs#L7) exercise repeats, conflicts, and rollbacks against their own in-memory PGlite database. They can advance its sequence only.

## Local reproduction — To verify later

Use the PGlite setup in the lifecycle tests. Record account count and `uss.member_number_sequence.last_value` after provisioning one synthetic account. Record both again after each of these actions.

1. Provision the same identity again.
2. Try a different provider identity with the same fixture email.
3. Make the member role unavailable for a new signup, then restore it and retry, as the existing rollback case does.

Expect the counter to advance on the first three attempts without increasing the account count. The successful retry should create an account with the next number.

## Smallest safe fix and risk

After the existing provider lock, guard the account insert with `WHERE NOT EXISTS` for that provider ID. Keep the unique constraints, conflict handling, profile and role repair, and final account read. Existing numbers stay unchanged. Leave the sequence in place and accept occasional gaps from genuine failed inserts.

**No migration.** The main risk is concurrent provisioning or skipping repair for an existing account. Verify that repeat calls stop advancing the counter, concurrent first calls still converge, and partial accounts still get repaired.
