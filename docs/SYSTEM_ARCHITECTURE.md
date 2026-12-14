# System architecture

Two independent Next.js entry points call a shared server-side gateway. The gateway speaks Supabase Auth and PostgreSQL RPCs with the caller's token. The explicit local sandbox runs the same SQL against embedded PostgreSQL (PGlite). Only the gateway contacts either database mode. Project, subproject and product ancestry is relational.
