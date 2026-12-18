# Build log

## 2026-12-05

- Passed TypeScript and server syntax checks with `npm run lint`. The frontend production build succeeded.
- Passed `npm test` with 3 tests and 0 failures. Checks cover exact currency conversion, deterministic seed order, supplier isolation, permissions, quote revisions, workflow transitions and concurrent award attempts.
- Built the production image and started a healthy Compose service. Verified one seeded open RFQ and two quotes on the fresh volume.
- Passed headless Edge smoke for sign-in, drafting, publishing, both suppliers, buyer comparison, award confirmation, 390 px layout and winner visibility. Captured the buyer's completed award.
- Verified the award and its two quotes survived container recreation. Verified Git ignores .env, dependencies, npm cache and build output.
- GitHub Actions is configured. The checks above ran locally.

## Procurement intelligence

Lint, five Node tests, production build and isolated Docker Compose health and Edge browser smoke passed. Browser smoke verified the brief button and manual award flow with synthetic quotes. Mocked provider tests covered payload minimization, success, incomplete output and upstream failure. Live model access and advice quality remain unverified.

## Supplier quotation import

Lint, eight Node tests, Vite production build, isolated Docker health check and Edge browser smoke passed. Synthetic PDF and XLSX imports populated editable fields after review. Malformed workbook input preserved manual pricing. Confirmed buyer totals, award and supplier isolation. No external document processing or live Astra call.

## Weighted scoring and risk checks

Lint, all 11 Node tests, production build, isolated Docker health check and Edge browser smoke passed. Changing the weight to cost only switched the leader. A $472.49 budget and six-day limit flagged a one-cent overrun and a two-day delay across the two test quotes. Checked mobile width and manual award of a lower-ranked offer.

## Negotiation email

Lint, 12 Node tests, production build, isolated Docker health and Edge workflow passed. Verified role and lifecycle guards, invalid suppliers and goals, single-quote payload, editable preview, discard and local template. Provider and browser draft responses were simulated. Live Astra quality and system clipboard contents were not verified.

## Procurement analytics and savings

Lint, all 15 Node tests, production build, isolated Docker health check and Edge workflow passed. Tests covered mixed statuses, single bids, ties, supplier aggregation and totals beyond safe integer cents. Edge verified the $472.50 award against a $450.00 alternative, $0.00 estimated savings, $22.50 premium, narrow layout, RFQ navigation and supplier isolation.

## Decision history and audit trail

Lint, 17 Node tests, production build, isolated Docker health and Edge workflow passed. Verified version 1 migration, reopening, rollback on failed audit insert, update and delete protections, supplier refusal, simulated AI success and disabled API, concurrent award handling and buyer rationale display. No live AI call or production migration performed.

## Portfolio release 0.2.0

A clean npm ci, lint, 17 tests, production build and isolated Docker Compose health and Edge checks passed. npm audit reported zero known vulnerabilities at verification. The showcase used synthetic quotes and simulated AI responses. Live Astra verification was skipped because no key was configured. The first dashboard capture clipped the bottom edge. A second run at 1360 × 960 captured both award rows.

To refresh the screenshots use a fresh disposable Compose project with only the default seed, matching test passwords and an empty OPENAI_API_KEY. Point APP_URL to that isolated instance. Set SHOWCASE=1 for node scripts/browser-smoke.mjs. This mode awards the seed, creates and awards a second RFQ and replaces the three images in docs/images. Never use a working database for this demo.
