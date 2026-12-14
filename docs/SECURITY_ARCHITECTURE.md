# Security architecture

Use scoped, default-deny PostgreSQL authorization with restricted schema grants and RLS. Route data through authenticated RPCs. Access Center additionally checks AAL2. Keep actor identity independent of form inputs. Use secret-free fixtures and deny unauthenticated requests by default. Development binds to loopback.
