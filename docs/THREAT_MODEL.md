# Threat model

Trust boundaries are browser → web app → gateway → Auth/PostgreSQL. Threats include cross-project reads, stale writes, replay, approval impersonation, unauthorized administration and audit tampering. Mitigate using canonical ancestry, database auth identity, row locks, exact revision, idempotency fingerprints and restricted writes. Future files, email, accounting and AI introduce distinct untrusted inputs and must pass separate reviews.
