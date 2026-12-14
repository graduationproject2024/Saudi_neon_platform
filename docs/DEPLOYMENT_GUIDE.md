# Deployment guide

## Local verification

The [README](../README.md) starts the embedded PostgreSQL gateway and the two applications on loopback. Keep the generated account export and data directory outside Git. Node.js 24 is required.

## Staging preparation

1. Complete managed MFA and private storage. Confirm vendor and data-handling approvals.
2. Build the two applications using the lockfile. Give each an independent HTTPS origin, connect each to a private gateway and retain secure cookies.
3. Provision an approved isolated Supabase project. Review the SQL with its database owner, take a recovery point, and apply the versioned migration there. Keep the local synthetic seed separate from managed environments.
4. Provision real users in Supabase Auth and provision their employee records and roles through an approved administrative process. Configure `SFMS_MODE=supabase`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and the internal `SFMS_API_URL`. The gateway currently binds to loopback. Host the three processes together or formally configure a private gateway listener and network boundary before separating them.
5. Exercise managed Auth, PostgreSQL, file access, restore, operational end-to-end scenarios and device acceptance before release. The current software cannot pass this step without the remaining modules.

For application rollback, retain the previous deployable version and run schema compatibility checks before switching traffic. Use the approved database recovery point for incompatible schema incidents. No staged deployment or restore has been exercised.
