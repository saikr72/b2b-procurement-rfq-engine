# Security

Each predefined account has a unique environment password. The server compares hashes in constant time and derives the role from the authenticated account on every request. Supplier responses exclude competitor quotes and the winner identity. Prepared statements and bounded JSON requests limit input handling. Request logs exclude credentials, payloads and raw URLs. The runtime uses a non-root account and Compose binds to loopback. The browser keeps the password in memory until sign-out or reload.

This release is a single-tenant local demo. Use synthetic data. The SQLite volume retains quotes, buyer rationales and generated briefs in plaintext. Database triggers block routine updates and deletes to history. Administrators with database access can change the schema. Shared accounts identify roles rather than individuals.

Only buyers can request AI output on closed requests. The API key stays on the server. The provider receives numbered totals and days with fixed instructions. Draft edits, supplier names and RFQ text are excluded. Review generated text before copying it. Leave the key unset to disable paid requests.

Use trusted documents only. Compressed input limits do not bound expanded workbook memory. Before shared deployment, add isolated parsing, individual identities, tenant controls, TLS, rate and spending limits, encrypted storage, retention policies and independently protected audit records.
