# Project status

## Local development increment

- Factory Management and Access Control Center are separate Next.js applications with separate authentication cookies. Both support Arabic RTL and English LTR.
- The shared PostgreSQL foundation stores generated project, subproject and product identifiers, exact design revisions, scoped membership, policy rules, transactional workflow history, audit and an outbox.
- Factory operations cover project creation, manually recorded RFQ intake and manual dimension entry with independent review of the current design revision. Design completion opens Quotation. Quotation and later stages remain locked. The increment includes the complete 18-stage definition.
- The Access Control Center supports membership grant/revoke, audit and permission simulation for the supplied scope. The sandbox security login represents an AAL2 assertion supplied by the test harness.

## Pending operational release

- Managed Supabase MFA challenge and staging verification. The current Supabase adapter supports password authentication and RPCs but does not complete the AAL2 exchange needed for the Access Control Center.
- Private file storage and controlled engineering document uploads, corporate mailbox, approved AI/OCR, quotation and the remaining business modules, verified accounting integration and external notification dispatch.
- Full linked scenario data, simultaneous requests across independent managed database connections, backup restoration, real Android Chrome and iPhone Safari, and factory acceptance.
- Approved infrastructure, corporate policy details, vendor access and production deployment authorization.

**Release decision:** Keep the system in local development. No staging or production deployment was performed.
