# Database schema

The migration defines the v1 schema. Projects contain subprojects and products through foreign keys. Products reference versioned workflow stages and own RFQ evidence, design revisions and transition history. Members and rules determine access scope. Security events and a transactional outbox record significant actions. See [ERD](ERD.md).
