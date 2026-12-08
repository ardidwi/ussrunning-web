# Why the welcome email said “USS”

## What happens

A queued welcome can greet a member as “USS” if its saved display name starts with that word. A missing or blank display name produces a neutral subject and substitutes “runner” where editable copy uses the first-name field. An empty profile name alone cannot explain “USS”. The exact value stored for the reported delivery remains unverified.

## Root cause

The first provisioning call copies the trusted provider name into the account's `display_name` and the profile's `full_name`. Later provisioning calls leave existing values in place. [Provider identity, lines 5–13](../../lib/auth/identity.ts#L5) · [Account provisioning, lines 12–21](../../lib/auth/account-repository.ts#L12)

When verification activates the account, [migration 028, lines 61–79](../../database/migrations/028_email_settings_and_welcome.sql#L61) saves the account's display name in the welcome delivery. Sending uses that saved payload. [The renderer, lines 73–91](../../lib/notifications/notification-branded.ts#L73) uses its first word in the subject and in `{firstName}` substitutions. It never reads the profile at send time. A profile update after activation therefore cannot change the queued greeting. If “USS” appeared only in the body, the editable copy saved with the delivery could also contain the literal word. [Copy snapshot, lines 39–53](../../database/migrations/028_email_settings_and_welcome.sql#L39) · [Delivery renderer, lines 8–10](../../lib/notifications/notification-envelope.ts#L8)

## Local reproduction — To verify later

Use the [welcome email PGlite fixture](../../tests/welcome-email.test.mjs#L78) and its fake sender. Activate one synthetic account whose display name starts with “USS” and another whose display name is null. Leave both profiles blank at activation, then fill one profile before running the fake sender. Check that the first greeting still shows “USS” and the second stays neutral. The [rendering fixtures](../../tests/email-branded-layout.test.mjs#L132) cover copy substitution and a blank-name subject.

## Smallest safe fix and risk

At activation, have the welcome trigger use the trimmed, nonblank profile name first, then the account display name. If the source of the incident confirms an exact stock placeholder, treat that whole value as missing. Send a neutral greeting when both sources give no usable name.

**Additive migration required** to replace the trigger function. Keep the payload shape and one-welcome-per-account rule. This affects newly queued welcomes only. Rewriting a previously attempted delivery could break safe retries because the send compares a fingerprint of the message. [Retry guard, lines 171–175](../../database/migrations/028_email_settings_and_welcome.sql#L171)
