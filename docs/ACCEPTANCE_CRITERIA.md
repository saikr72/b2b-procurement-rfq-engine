# First release acceptance criteria

- Fresh Compose start becomes healthy with one open warehouse safety gloves RFQ and two seeded quotes in price order.
- Buyers can create, publish, compare, close and award an RFQ. A concurrent repeat award is rejected.
- Suppliers see published requests, only their own quotes, and their own award outcome. Drafts and buyer-only actions are inaccessible to suppliers.
- Invalid prices and out-of-order transitions are rejected. A supplier may revise a quote while the RFQ is open.
- A completed award and its quotes persist across container recreation.
- Lint, unit and API tests, frontend build, Docker build, and browser smoke pass.
