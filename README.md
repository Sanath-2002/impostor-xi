# Impostor XI
Trust nobody. Know your football.
A personal, non-commercial football social deduction game for 3–12 friends. The specification describes local Pass & Play and online rooms on a single server.

## Project status

Milestone 1 establishes the workspace foundation. It serves the static Impostor XI frontend and the Express HTTP health endpoint. The shared and dataset workspaces have package manifests for Milestone 2. See the [audit](docs/05-operations/DOCUMENTATION_AUDIT.md) for game decisions and the [tracker](docs/05-operations/TASKS.md) for verification results.

## Local development

Use Node.js 24.18.0 from `.node-version`, which ships with npm 11.16.0. Run these commands from the directory containing `AGENTS.md` and `package.json`. Defaults work without environment files. To override them, copy the relevant app's `.env.example` to `.env`. On Windows PowerShell, use `npm.cmd` or `npx.cmd` if script execution policy blocks the PowerShell shims.

```sh
npm ci
npm run dev
```

The frontend runs on `http://127.0.0.1:5173` and the health endpoint is `http://127.0.0.1:3001/healthz`.

## Verification

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx --no-install playwright install --only-shell chromium
npm run test:e2e
```

Playwright starts Vite against the production frontend build on port 4173. The server build runs with `npm run start -w @impostor/server`. GitHub Actions uses the same Node pin; CI installs Chromium with its Linux system dependencies.
For a local run with an installed browser, set `PLAYWRIGHT_BROWSER_CHANNEL` to `chrome` or `msedge` before running the same tests.

The hosting target is ₹0 using Vercel Hobby and a single Render Free web service. See the [deployment specification](docs/05-operations/DEPLOYMENT.md) for release prerequisites.
