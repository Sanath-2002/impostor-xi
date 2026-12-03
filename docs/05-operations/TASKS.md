# Implementation tracker
Status: Milestone 1 implemented and verified locally. Awaiting review before Milestone 2.
- [x] M0 Audit documents, resolve issues covered by document precedence, and log remaining product decisions.
- [x] M1 Scaffold workspaces and CI, and verify the root checks locally. Hosted CI run pending repository setup.
- [ ] M2 Shared rules, contracts, fixture dataset and unit tests.
- [ ] M3 Design system and local mode E2E.
- [ ] M4 Server, sessions, projections and integration tests.
- [ ] M5 Online UI and multi-browser E2E.
- [ ] M6 Resilience, security and load tests.
- [ ] M7 Review 500-player dataset and accessibility.
- [ ] M8 Deployment configuration, free-plan verification and smoke tests.
## Evidence log
For each milestone record date, changed files, commands, exit codes, test counts, acceptance IDs, known failures and next action. Do not check boxes on intent alone.

### 2026-12-04 · M0 documentation audit

- Read AGENTS.md, README.md and all 20 original Markdown files under `docs/`. Added [DOCUMENTATION_AUDIT.md](DOCUMENTATION_AUDIT.md) and updated README.md, TASKS.md, FREE_TIER_CONSTRAINTS.md and DEPLOYMENT.md.
- Verified the published Vercel Hobby and Render Hobby/Free terms and allowances. Account and repository eligibility remain unverified until deployment. Render payment-method status is a deployment gate for the ₹0 budget.
- Mapped P01–P12 and A01–A12 to planned checks. No acceptance criteria have been claimed as passed. There are zero application tests to run at M0, since the pack has no manifest, source code or test suite.
- Node documentation check exited 0. It counted 21 Markdown files after adding the audit, checked all 24 product and acceptance IDs and verified six local links and their referenced headings.
- Workspace inspection found Node v24.18.0 and npm 11.16.0. `git status --short` exited 128 because the pack has no Git metadata. Hosted CI and Git-based deployment require an actual checkout later.
- M1 preflight `npm ping --fetch-retries=0 --fetch-timeout=8000` exited 1 with `ENOTFOUND registry.npmjs.org` under the current shell sandbox. Restore registry access before generating or verifying the dependency lockfile.
- The user approved the audit and confirmed all four [product decisions](DOCUMENTATION_AUDIT.md#product-decisions-approved-after-the-audit). GAME_RULES.md, STATE_MACHINE.md and DATA_MODEL.md record the approved rules for M2 and M4.

### 2026-12-04 · M1 workspace foundation

- Created private npm workspaces for web, server, shared and dataset, strict TypeScript settings, an ESLint flat configuration, Vitest and Playwright checks, per-app environment examples and a GitHub Actions Linux workflow. Shared and dataset are manifest-only until M2. The frontend serves a responsive product title and tagline. Express serves the root, `/healthz` and the documented JSON 404.
- Pinned Node 24.18.0 in `.node-version` for local setup, Actions and Render, with bundled npm 11.16.0. Vercel manages the patch version for its 24.x static build. Documented runtime and environment settings in README.md and DEPLOYMENT.md. No hosting services provisioned.
- `npm ping --fetch-retries=0 --fetch-timeout=8000` exited 0 with PONG 604 ms with public registry access. `npm install --no-audit --no-fund` generated `package-lock.json`. `npm ci --no-audit --no-fund` exited 0, installed 286 packages and left the lockfile unchanged. Manifest pins, public registry integrity entries and Vite/Tailwind native lock entries for Linux and Windows were verified.
- `npm run lint`, `npm run typecheck` and `npm run build` each exited 0 after the clean install. The initial frontend JS was 68.66 kB gzip and CSS was 1.96 kB gzip. The compiled Express server bound to 0.0.0.0 and returned the expected health response with `NODE_ENV=production` and `PORT=3011`. The `npm run dev` frontend and backend smoke also passed.
- `npm test` exited 0 with 3 HTTP integration tests passing after granting localhost TCP access. The default sandbox had denied loopback connections with EACCES.
- `npm run test:e2e` exited 0 with 1 test passing using installed Chrome 158.0.8127.89 via `PLAYWRIGHT_BROWSER_CHANNEL=chrome`. Production frontend rendered at 320 px with backend requests blocked and no horizontal overflow. The Playwright CDN timed out for the bundled Chromium download, including the headless-only attempt. CI is configured to install the bundled headless browser on Linux.
- `npm audit --audit-level=moderate --fetch-retries=0` exited 0 with zero reported vulnerabilities. Initialized local Git at the specification pack root to record this milestone and the lockfile. No remote is configured.
- These checks establish part of A10. A hosted CI run requires a GitHub repository, and A12 remains pending until authorized deployment and live smoke tests. Gameplay and the reviewed dataset belong to later milestones.

## Open decisions

Milestone 1 must be reviewed and approved before work on Milestone 2.
