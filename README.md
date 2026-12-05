# B2B Procurement RFQ Engine

Supply Desk is a local procurement workspace. Buyers draft and publish requests, compare supplier quotes by price and lead time, close quoting, and award one supplier. Suppliers see published requests, can revise their own quote while quoting is open, and see whether they won.

## Start with Docker Desktop

From this directory in PowerShell, with Docker Desktop running Linux containers:

```powershell
Copy-Item .env.example .env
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
