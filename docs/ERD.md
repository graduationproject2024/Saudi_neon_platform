# Core data relationships

```mermaid
erDiagram
  AUTH_USERS ||--|| PEOPLE : profile
  PEOPLE ||--o{ EMPLOYEE_ROLES : holds
  ROLES ||--o{ EMPLOYEE_ROLES : assigned
  PEOPLE ||--o{ MEMBERS : receives
  PROJECTS ||--o{ MEMBERS : scopes
  PROJECTS ||--|{ SUBPROJECTS : contains
  SUBPROJECTS ||--|{ PRODUCTS : contains
  WORKFLOW_DEFINITIONS ||--|{ STAGE_DEFINITIONS : versions
  STAGE_DEFINITIONS ||--o{ PRODUCTS : current_stage
  PRODUCTS ||--o| RFQ_INTAKES : tracks
  PRODUCTS ||--o{ DESIGN_REVISIONS : versions
  DESIGN_REVISIONS ||--o| DESIGN_REVIEWS : approved_by
  PRODUCTS ||--o{ TRANSITIONS : records
  TRANSITIONS ||--|| OUTBOX : publishes
  PEOPLE ||--o{ AUDIT : initiates
  PEOPLE ||--o{ MUTATION_REQUESTS : deduplicates
```

`RULES` can target an employee or role and narrow the decision by project, subproject, product, stage, action, category and expiry. `BLOCKING_ISSUES` belong to products. The authoritative foreign keys and indexes are defined by the migration.
