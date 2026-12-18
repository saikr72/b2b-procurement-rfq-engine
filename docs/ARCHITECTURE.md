# Architecture

```mermaid
flowchart LR
    S[Supplier] --> I[Local PDF or XLSX review]
    I -->|Confirmed fields| API[Node HTTP and role checks]
    B[Buyer] --> UI[React workspace]
    UI -->|Requests and awards| API
    API -->|Scoped data| UI
    UI --> D[Local scoring and analytics]
    API --> T[Transactional workflow]
    T --> DB[(SQLite and audit events)]
    API -->|Buyer request| A[AI adapter]
    A -->|Numbered totals and days| O[OpenAI Responses API]
    O -->|Advisory text| A
    A -->|Outcome| DB
```

## Award lifecycle

```mermaid
stateDiagram-v2
    [*] --> Draft
    Draft --> Open: Buyer publishes
    Open --> Open: Supplier revises own quote
    Open --> Closed: Buyer closes submissions
    Closed --> Awarded: Buyer confirms existing quote
    Awarded --> [*]
```

The AI adapter has no award or email delivery tools. Generation runs outside write transactions. AI events reflect completion time. Schema 2 adds an indexed history table with update and delete guards. Existing requests retain their status during migration.


The same-origin Node HTTP server serves the React build and routes API calls into the procurement module. SQLite runs a transactional schema migration and seeds a sample RFQ with two quotes. Unique quote keys allow one current quote per supplier and RFQ. Immediate transactions serialize quote changes and buyer transitions. A composite foreign key ensures an award points to an existing quote on the same request. Compose mounts a named database volume and binds to loopback.
