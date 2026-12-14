# Saudi Neon SFMS

Initial integrated development increment for Saudi Neon's factory operations and access control. Both applications use a shared PostgreSQL schema and server-side permissions. Local accounts and project records are synthetic.

## Run locally

Install Node.js 24 and run `npm ci --ignore-scripts` at the repository root. Start the gateway and both applications in separate terminals.

```powershell
npm run gateway -- --local
npm run dev:factory
npm run dev:access
```

- [Factory Management](http://127.0.0.1:4110)
- [Access Control Center](http://127.0.0.1:4111)

The gateway generates new sandbox credentials at startup and writes them to the Git-ignored `local-data/sandbox-credentials.json`. Account aliases identify the corresponding workspace role. The gateway stores synthetic records in `local-data/sfms` by default and remains on loopback. Set `SFMS_LOCAL_PATH` to use a separate directory. If the local migration fingerprint differs, keep the previous directory and choose a different path for this checkout.

Sign in as sales to register an RFQ, then as designer to submit measurements and a design reference. Use the separate reviewer account for approval on the exact revision. Use the security account in the Access Control Center to simulate a policy decision, update project membership and review security events.

## Verify

```powershell
npm run typecheck
npm test
npm run build
```

The HTTP tests require permission to connect to ephemeral local ports. The production build compiles both web applications. GitHub Actions runs these commands when this repository is connected to an authorized remote.

## Handover

- [Project status and release decision](docs/PROJECT_STATUS.md) and [verification report](docs/VERIFICATION.md)
- [Requirements backlog](docs/backlog.json)
- [Architecture](docs/SYSTEM_ARCHITECTURE.md), [ERD](docs/ERD.md), [workflow](docs/WORKFLOW_TRANSITIONS.md) and [security](docs/SECURITY_ARCHITECTURE.md)
- [Operator guide](docs/USER_GUIDE.md), [administrator guide](docs/ADMIN_GUIDE.md) and [deployment preparation](docs/DEPLOYMENT_GUIDE.md)

The shipped transitions end at the opening of Quotation. Subsequent stages remain locked. Supabase Auth/PostgREST configuration is provided for integration work and needs an approved managed environment and a complete MFA challenge flow for the Access Control Center. Production rollout is blocked.
