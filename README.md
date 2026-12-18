# Supply Desk

**Would you pay $22.50 more to receive a shipment three days earlier?** Supply Desk helps a buyer compare quotes, check budget and delivery constraints, and record why a supplier won. Suppliers can revise their own offers while quoting is open.

React · TypeScript · Node.js · SQLite · Docker Compose · Optional GPT-6.3 Astra

[Run locally](#start-with-docker-desktop) · [Architecture](docs/ARCHITECTURE.md) · [Security](docs/SECURITY.md) · [Release notes](CHANGELOG.md)

![Buyer dashboard showing two awards, supplier allocation and pricing benchmarks](docs/images/dashboard.png)

## Walk through the demo

These screenshots use synthetic quotes. The two awards total **$1,420.50**. The gloves purchase came in $72 below the highest bid. The buyer paid a $22.50 premium on the fixtures for faster delivery. The dashboard keeps those differences separate.

| Loading bay fixtures, 25 units | Total | Delivery | Score | Constraint missed |
| --- | ---: | ---: | ---: | --- |
| Summit Industrial | $472.50 | 5 days | 97.1 | $12.50 over budget |
| Harbor Supply | $450.00 | 8 days | 85.0 | 2 days late |

With a $460 budget and six-day limit, neither bid meets both constraints. Moving the cost weight from 60% to 100% puts Harbor first. The buyer can still choose Summit and explain the delivery requirement.

| Compare offers | Review the decision |
| --- | --- |
| [![Scorecard with budget and timing warnings](docs/images/scorecard.png)](docs/images/scorecard.png) | [![Award rationale and quote history](docs/images/history.png)](docs/images/history.png) |

## Engineering highlights

- [Workflow integrity](src/procurement.mjs) — SQLite transactions pair each change with an audit event. A concurrent award test verifies that only one buyer request succeeds.
- [Local imports](web/quotation.ts) — PDF and XLSX processing stays in the browser. Suppliers check values before submitting them.
- [Scoring](web/scoring.ts) and [analytics](web/analytics.ts) — buyers can reproduce the ranking and trace each dashboard amount back to a quote. Aggregate money uses integer cents with BigInt.
- [Optional AI assistance](src/brief.mjs) — a buyer can request a comparison or negotiation paragraph. The server limits quote data to numbered totals and delivery times. A human confirms each award.

The demo works without an API key. The local release checks used simulated AI responses. Live model access and output quality remain unverified.

## Start with Docker Desktop

From this directory in PowerShell, with Docker Desktop running Linux containers:

```powershell
if (!(Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
docker compose up --build --wait
```

Set a distinct password of at least 12 characters for each of `BUYER_PASSWORD`, `SUMMIT_PASSWORD`, and `HARBOR_PASSWORD`. Open http://127.0.0.1:8082 and sign in with the relevant account password. The fresh database has an open warehouse safety gloves request and two quotes, so the buyer can compare bids immediately. Change `HOST_PORT` if needed. The named volume persists requests, quotes and awards between launches. Use `docker compose down` to stop the service.

## Try the full workflow

1. Sign in as the buyer. Create and publish a new request.
2. Sign in separately as Summit Industrial and Harbor Supply and submit a USD unit price and lead time for the request.
3. Sign back in as the buyer. Compare totals and lead times, close quoting, and confirm an award. The awarded supplier sees its outcome on sign-in.

## Verify

Use Node 24.18.0. Run `npm ci`, `npm run lint`, `npm test`, and `npm run build`. The health endpoint is http://127.0.0.1:8082/health. For a host run, export the three passwords and use `npm start` after building. For the browser smoke test, export the passwords that match the running stack and run `node scripts/browser-smoke.mjs`. On Windows, set `$env:BROWSER_CHANNEL = 'msedge'` to use installed Edge. Otherwise run `npx --no-install playwright-core install chromium` first. Set `APP_URL` for a custom port. The smoke test creates and awards one fixture request.

## Release scope

The workspace has one buyer and two predefined suppliers. Each request covers one item priced in USD. The buyer can see quotes while a request is open. Closing and awarding are manual. Supplier onboarding, purchase orders and external notifications are outside this release.

## Procurement intelligence

After closing an RFQ with at least two quotes, buyers see the price premium for the fastest option or a shared price and speed leader. This comparison runs locally.

To enable **Generate Astra brief**, set OPENAI_API_KEY in the ignored .env file and run `docker compose up --build --wait` from this directory. Each click can incur API charges. The server sends only numbered totals in USD cents and lead days as quote data to OpenAI Responses (gpt-6.3-astra, store disabled). Supplier names, IDs and RFQ text stay local. Review suggestions against the table before manually confirming an award. Generated briefs are saved in local buyer history. Missing credentials or a failed request leave the award workflow available.

## Import a supplier quotation

Sign in as a supplier, open a request accepting quotes and choose **Import quotation**. Check the preview against the document and RFQ, select **Apply to quote**, edit if needed and submit. The browser reads the file locally. Only the submitted price and lead time enter the existing quote workflow.

Use one USD offer with labeled lines such as "Unit price: $18.90" and "Lead time: 5 days", or a simple table like [the Excel example](test/quote.xlsx). Limit files to 5 MiB, text PDFs to 10 pages and .xlsx workbooks to one sheet with at most 500 rows. Use manual entry for scans, .xls, complex layouts, multiple offers or ambiguous currencies. The parser assumes USD and cannot verify the RFQ identity, currency formatting or formula freshness. Only open trusted files.

## Supplier scoring and risk

After closing submissions, buyers can adjust cost weight from 0 to 100 percent. Delivery gets the remaining weight. The initial split is 60% cost and 40% delivery. For each quote the score out of 100 is

    cost weight × lowest total / quote total + delivery weight × shortest lead time / quote lead time

Scores equal at one decimal place share a rank. A single offer gets limit checks only. Enter a total USD budget and/or maximum lead days to see exact overruns. Limits are inclusive and advisory. They neither change the ranking nor block a manual award. The scorecard compares offered terms only and has no supplier performance history.

Settings stay in the browser and reset when leaving the RFQ. The optional Astra brief uses original numbered totals and days only.

## Negotiation email

As a buyer, close quoting and select a supplier and goal under **Negotiation email** before awarding. Choose **Draft with Astra** or **Use local template**. Review the subject, terms and signature, then copy the email into your mail client. Discard the draft to change suppliers or goals. Leaving the request or awarding clears the draft. Supply Desk does not send mail, reopen quoting or record revised terms.

Astra uses the existing server key. The server sends the selected numbered quote total in cents and lead days with a preset negotiation instruction. The browser adds supplier name, request title, quantity and reference locally. Edits, competing offers and scoring settings stay out of this call. Verify generated language before use.

## Procurement analytics and savings

Sign in as a buyer and expand **Procurement analytics and savings** above the request list. Counts cover all requests in the loaded workspace. Refresh requests to include changes from other sessions. Select an award row's RFQ button to review the original offers.

Award value sums winning quotes, including single offers. Supplier shares use that total. For awards with at least two quotes, estimated savings sum the highest submitted total minus the winning total. The percentage divides that sum by the sum of those highest totals. Premium sums the winning total minus the lowest submitted total. Single offers display a dash for comparisons. These are quote benchmarks. Actual payments, historical prices and negotiated savings are unavailable. Calculations use integer cents locally without an AI call.

## Decision history and audit trail

Open a request as a buyer and expand **Decision history and audit trail**. Reopen or refresh the timeline to see new events. Enter an optional rationale of up to 500 characters before confirming an award. Avoid secrets in this field.

SQLite migrates version 1 to 2 at startup. Existing RFQs retain their data. Tracking begins at migration without reconstructing prior actions. The buyer-only GET /api/rfqs/{id}/history endpoint returns newest first. Entries identify the authenticated account, UTC time (displayed locally), request and event. Shared accounts cannot identify individual employees.

Creation, publishing, quote submissions and revisions, closing and award confirmation are recorded in the same transaction as each change. AI events record completion or failure, model and offer context. Briefs include generated advice and ordered quote evidence. Email generation records the goal and selected offer without draft text. AI completion time may follow a concurrent award. No inference is made about whether advice influenced the buyer.

History remains in the local database with no automatic expiration. Protect the volume and backups. SQLite triggers block ordinary updates and deletes. Database administrators can still change the schema or files. Local scoring settings, template drafts, edits and clipboard activity are outside the server audit trail.
