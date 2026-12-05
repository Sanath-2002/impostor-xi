# Impostor XI
Trust nobody. Know your football.
A personal, non-commercial football social deduction game for 3–12 friends. The specification describes local Pass & Play and online rooms on a single server.

## Project status

Start from **Create room**, share its invite link, and start once at least three players are connected. Refresh the room tab or return online to resume within the server's grace period. Pass & Play supports 3–12 people on one device and keeps its game in memory. Both modes use the [500-player release catalog](docs/03-engineering/FOOTBALL_DATASET.md), with all 27 category and difficulty combinations available. The [local capacity benchmark](docs/04-quality/PERFORMANCE.md#local-load-evidence) records room capacity and acknowledgement timings. See the [tracker](docs/05-operations/TASKS.md) for verification results.

## Local development

Use Node.js 24.18.0 from `.node-version`, which ships with npm 11.16.0. Run these commands from the directory containing `AGENTS.md` and `package.json`. Defaults work without environment files. To override them, copy the relevant app's `.env.example` to `.env`. On Windows PowerShell, use `npm.cmd` or `npx.cmd` if script execution policy blocks the PowerShell shims.

```sh
npm ci
npm run dev
```

The frontend runs on `http://127.0.0.1:5173` and the health endpoint is `http://127.0.0.1:3001/healthz`. On localhost the browser uses port 3001 unless `VITE_SERVER_URL` is set. For production, set `VITE_SERVER_URL` to the Render HTTPS origin before building and allow the exact Vercel frontend origin in `ALLOWED_ORIGINS`. For a frontend-only development session, run `npm run build:packages` and then `npm run dev -w @impostor/web`.

## Verification

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx --no-install playwright install --only-shell chromium
npm run test:e2e
```

Vitest connects real Socket.IO clients to verify private snapshots, deadlines and sessions. Playwright starts Vite preview on port 4173 and the compiled backend on port 3001, then tests the backend-blocked local flow and a full online round across three independent browser contexts. For a manual Playwright run, build with the local backend URL or leave `VITE_SERVER_URL` unset for the loopback default. GitHub Actions uses the same Node pin and runs the audit and browser suites in Chromium and WebKit.

Run `npm run test:load` to measure the room service at its configured caps. It starts a separate loopback server and runs three waves of complete rounds with real discussion timers. Allow about two minutes. Keep `TRUSTED_PROXY_CIDRS` unset in ordinary local development.
For a local run with an installed Chromium browser, set `PLAYWRIGHT_BROWSER_CHANNEL` to `chrome` or `msedge` before running the same tests. To use WebKit, install it with Playwright and set PLAYWRIGHT_BROWSER to webkit. If port 3001 is occupied, set PLAYWRIGHT_SERVER_PORT to a free loopback port and build the frontend with VITE_SERVER_URL pointing to that port before running Playwright.

## Deployment

The hosting target is ₹0 using Vercel Hobby and a single Render Free web service. [vercel.json](vercel.json) publishes the static frontend, and [render.yaml](render.yaml) runs the backend from the same lockfile. The [deployment runbook](docs/05-operations/DEPLOYMENT.md) records free-plan prerequisites and the live smoke checklist.
