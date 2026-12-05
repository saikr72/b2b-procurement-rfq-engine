# Architecture

The same-origin Node HTTP server serves the React build and routes API calls into the procurement module. SQLite runs a transactional schema migration and seeds a sample RFQ with two quotes. Unique quote keys allow one current quote per supplier and RFQ. Immediate transactions serialize quote changes and buyer transitions. A composite foreign key ensures an award points to an existing quote on the same request. Compose mounts a named database volume and binds to loopback.
