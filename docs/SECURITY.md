# Security

Each predefined account has a unique environment password. The server compares hashes in constant time and derives the role from the authenticated account on every request. Supplier responses exclude competitor quotes and the winner identity. Prepared statements and bounded JSON requests limit input handling. Request logs exclude credentials, payloads and raw URLs. The runtime uses a non-root account and Compose binds to loopback. The browser keeps the password in memory until sign-out or reload.

This release is a single-tenant local demo. The SQLite volume stores commercial data in plaintext. Before any shared deployment, add individual accounts, tenant controls, TLS, rate limiting, retention policies, and an audit trail. Use synthetic data for demos.
