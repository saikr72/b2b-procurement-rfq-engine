# Build log

## 2026-12-05

- Passed TypeScript and server syntax checks with `npm run lint`. The frontend production build succeeded.
- Passed `npm test` with 3 tests and 0 failures. Checks cover exact currency conversion, deterministic seed order, supplier isolation, permissions, quote revisions, workflow transitions and concurrent award attempts.
- Built the production image and started a healthy Compose service. Verified one seeded open RFQ and two quotes on the fresh volume.
- Passed headless Edge smoke for sign-in, drafting, publishing, both suppliers, buyer comparison, award confirmation, 390 px layout and winner visibility. Captured the buyer's completed award.
- Verified the award and its two quotes survived container recreation. Verified Git ignores .env, dependencies, npm cache and build output.
- GitHub Actions is configured. The checks above ran locally.
