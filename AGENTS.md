# Saudi Neon SFMS

Maintain exactly two private web applications. Keep authorization and workflow checks on the server, deny access by default, and preserve tenant/project boundaries. Use explicit transactions for mutations and require persisted, current evidence before approval or transition. Unsupported stages stay locked. Never place credentials or real customer data in source, fixtures or verification records. Keep documentation and tests aligned with behavior. Separate ownership before concurrent edits. Seek independent review for permissions, migrations and release decisions.
