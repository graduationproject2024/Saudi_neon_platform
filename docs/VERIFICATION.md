# Verification report

December 14, 2026

## Automated verification

`npm test` ran nine checks against embedded PostgreSQL and a live local HTTP listener. All nine passed, including a fresh database reopen and refusal of an outdated schema fingerprint. Two HTTP cases require local loopback connectivity. The database checks cover project identifier uniqueness, project isolation, RLS, explicit denies, grant expiry, revoked project membership, exact design revision review, same-key replay, stage locks, rollback and product independence.

The independent security reviewer reproduced all nine passing cases and approved the local core. Earlier findings on project-scoped security administration, simulator visibility and repeated project/design writes were corrected and retested.

Both TypeScript checks and optimized Next.js builds passed. See the [test output](evidence/automated-tests.txt), [typecheck output](evidence/typecheck.txt) and [build output](evidence/build.txt). The [first GitHub Actions run](https://github.com/graduationproject2024/Saudi_neon_platform/actions/runs/49300675718) also passed installation, TypeScript, automated tests, optimized builds and the two-application Chromium journey on a remote Ubuntu runner.

## Browser verification

Chrome 159 at 1440 and 390 CSS pixels rendered both applications in Arabic RTL and English LTR. The browser journey covers separate login, project creation, missing RFQ evidence rejection, successful progression to Design, permission simulation, grant and revocation, security audit and independent sign-out. The test checks page overflow and visible form labels. The narrow RTL identifier display was corrected and retested. The final rerun verified that revocation clears the prior simulator result and a new check returns a denial. The browser widths represent desktop and phone emulation.

See the [browser log](evidence/browser-check.txt), [Factory Management desktop](evidence/factory-en-desktop.png), [Factory Management Arabic mobile](evidence/factory-ar-mobile.png), [Arabic product view](evidence/factory-product-ar-mobile.png), [Access Control Center desktop](evidence/access-en-desktop-audit.png) and [Access Control Center Arabic mobile](evidence/access-ar-mobile.png).

## Unverified release criteria

Managed Supabase and MFA, private uploads, the complete factory lifecycle, independent managed database connections under load, physical Android and iPhone devices, backup restore and stakeholder acceptance require separate verification. Embedded database persistence tests do not certify backup recovery. The release gate covers the full backlog, including these requirements.
