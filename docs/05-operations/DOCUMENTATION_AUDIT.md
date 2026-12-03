# Milestone 0 documentation audit

Reviewed 4 December 2026. Scope covered AGENTS.md, README.md and all 20 Markdown files originally under `docs/`. The checkout is a specification pack. It has no Git metadata, package manifest, lockfile, application, fixture dataset or CI workflow.

## Resolved by document precedence

- **Game rules and state machine.** Keep one impostor, an ordered clue/pass turn for every round participant, no revote, and no points on abort. A unique highest vote for the impostor leads to a final guess. A tie, all abstentions or a unique highest vote for an innocent gives the impostor the win. An accepted guess gives the impostor the win, and a wrong guess or timeout gives the others the win.
- **Start and run time.** The state machine requires at least three connected players. The UI should use that count for the start affordance. The 3–6 minute duration is a product target. All supported online timer maxima sum to 9m 30s at 12 players, excluding early submissions. Keep those presets and present actual phase timers.
- **Projection boundary.** A09's shorthand about unrevealed answers refers to unauthorized recipients. The data model explicitly permits an innocent to see the chosen name and each participant to see their own role once reveal starts. All other roles and the chosen answer for the impostor stay private until Results. The public footballer catalog is independently available for local mode.
- **Clue versus guess matching.** Treat canonical name and curated aliases as exact whole-clue matches after normalization. The clue rule cannot block clues that indirectly identify the answer. Document that in the tutorial. Keep server-side final guess normalization and exact matches.
- **Dataset naming.** Use `all` as the category value for Classic. Treat `all` as implicit membership. Enforce the ten-entry threshold for every selectable category/difficulty pair. The 30 reviewed fixtures gate M2 and the 500 reviewed entries gate release. Small fixture pools can be disabled while implementing and testing the app.
- **Local and online timers.** Online phases use authoritative preset deadlines. Local private handoffs have no forced input deadline, and verbal phases may use optional timers. Local isolation means a complete game after frontend assets load while the backend is blocked.
- **A12 release gate.** Local verification is required before deploy. Production smoke on separate devices requires deployment authorization and access, plus account/plan verification. A12 remains pending until then.

## Product decisions approved after the audit

The four rules below were approved for implementation in their respective milestones. GAME_RULES.md and STATE_MACHINE.md record the approved behavior.

| Decision | Ambiguity and recommended rule | Needed by |
| --- | --- | --- |
| Used pool on settings change | The model has one room-wide used-ID set. A global reset upon exhausting a narrow category would allow early repeats in another category. Keep room-wide history, reset only IDs eligible for the exhausted pool, and exclude the immediately previous footballer from the first draw after reset when eligible and alternatives exist. Track the last ID independently from the round. | M2 |
| Host disconnect | The rules specify a 60s grace period and migration but leave their ordering and reclaim unclear. Transfer control immediately to the earliest joined connected player, keep the disconnected player's membership for 60s, and leave the migrated host in place when the former host resumes. If everyone disconnects, the first valid resume may become host. | M4 |
| Starting with disconnected members | The connected minimum permits start while a lobby member remains in grace, but round membership determines roles, timers and whether expiry aborts play. Freeze the roster to connected members at start. A grace-held player can resume as a waiting room member until the round ends. A departure aborts only if the departing player was in the round roster. | M4 |
| Active hard cap | The performance budget sets a 15-minute cap without saying how to recover. Abort to Lobby without points, retain the used footballer, and show a reason. Use an absolute elapsed cap alongside phase deadlines. | M4 |

## Wire and security requirements to settle by M2–M6

| Finding | Required implementation and evidence |
| --- | --- |
| Socket wire types are incomplete | Specify which commands carry version/request ID and round ID. Define sync payload and acknowledgement, resume data, error priority, snapshot nullability, Results fields, reason enums and closure payload. Account for a leave acknowledgement whose successful session is already revoked. |
| Versioning competes with concurrent valid moves | Commit mutations atomically. Resolve any due transitions and verify phase, round and version before accepting a new action. Document same-tick ordering. Check the successful request-ID cache before rejecting an identical replay for version staleness, and define reuse of an ID with a different action or payload. Test simultaneous ready/vote, stale acknowledgements, exact deadline boundaries and timer callbacks from older rounds. |
| Counters need their own phase and visibility rules | Represent abstention, no submission and timeout distinctly internally. Define own vote status for an abstaining player and public Results representation. Retain display identities for completed round participants who leave Results. Specify clock synchronization and snapshot ordering without per-second server broadcasts. |
| Resume can race with disconnect or expiry | Reject expired memberships at action time. Replace bindings atomically, guard old socket cleanup by binding identity, and keep tokens out of URLs, diagnostics and projections. Test resume just before/at grace, overlapping refresh, restart, code reuse and stale request replay. Define unavailable storage and copied-tab behavior. |
| Origin filtering and quotas cover different threats | Filter exact origins at the Socket.IO handshake and authorize every event. Identify trusted proxy boundaries before deriving client IP. Bound rate-limit state and concurrent unbound connections, and account for families with shared IPs. Verify polling and upgrade and test that a failed or malformed command cannot change room state. Keep the proxy/IP behavior pending until checked in the hosting environment. |
| Input validation needs consistent boundaries | Define normalization for case, accents, punctuation and whitespace with Unicode-aware fixtures. Validate nonempty normalized input, guest-name uniqueness, control characters, token and ID shapes, unknown keys, clue/guess length and the emitted snapshot schema. Avoid using user input as HTML or spilling raw payloads into logs. |
| Client persistence and motion need explicit scope | Store only the reconnect credential and room identifier in per-tab session storage with cleanup on terminal errors and leave. Keep local secrets in memory. Respect system reduced motion, and allow the documented user preference without storing personal data. Confirm live-region announcements and actual gameplay focus on small screens. |
| Capacity and bandwidth are application gates | Existing 50-room/200-person values are hypotheses. Cap unbound connections, limit amplification from snapshots, test room and limiter cleanup under churn, and record bytes per room/round alongside warm acknowledgement p95 and memory. A workstation load result alone does not establish Free instance capacity. |

## Dataset and mobile release gaps

- Define evidence for historical club appearances, league membership, legends curation, and World Cup eligibility before bulk review. Specify senior versus youth and qualifiers versus finals. Review canonical names, aliases and normalized collisions across overlapping pools. Persist sources and review dates for each entry and keep source data out of the initial bundle.
- Choose fixtures that make the default pool playable and exercise enabled and disabled filtering. Add a release validation mode that requires 500 unique reviewed entries and reports coverage per category/difficulty. A validator checks structure and pool size. Human review establishes football facts.
- Include Safari/WebKit coverage for clipboard fallback, tab suspension/resume, viewport and safe-area behavior. Verify the local handoff removes previous role/vote/guess content from the DOM and accessibility tree, including when Back is used. Check preference changes, keyboard-only operation, focus restorations, and text errors at 320, 390, 768 and 1440 px.
- Confirm that lazy-loaded assets remain reachable from Vercel when Render is unavailable. Recovery needs distinct feedback for an initial cold start, retry after transient disruption, and permanent room/session loss. Ensure route rewrites preserve invite query parameters and preserve static assets.

## Current free-tier limits and deployment prerequisites

- **Vercel Hobby.** Static Vite frontend for personal, non-commercial use. Vercel lists 100 GB Fast Data Transfer, 10 GB Fast Origin Transfer and 1 million CDN requests as included usage, plus limits of 100 deploys per day and 45 minutes per build. Most exhausted Hobby features require waiting for usage to reset. Hobby Git integration excludes Git organization-owned repositories. Check the actual repository ownership before configuring deploys. [Hobby plan](https://vercel.com/docs/plans/hobby) · [Fair Use](https://vercel.com/docs/limits/fair-use-guidelines) · [Vercel limits](https://vercel.com/docs/limits)
- **Render Hobby workspace and Free web service.** Render lists 5 GB outbound bandwidth, 500 standard build minutes per month and 750 running Free instance hours per workspace per calendar month. Free runtime allocation is 0.1 CPU and 512 MB RAM. Keep one Free service and use the provider subdomains. [Outbound bandwidth](https://render.com/docs/outbound-bandwidth) · [Build pipeline](https://render.com/docs/build-pipeline) · [Free services](https://render.com/docs/free) · [Compute plans](https://render.com/docs/compute-plans)
- **₹0 billing control.** Render can charge for outbound traffic and build minutes with a payment method linked, even for Free compute. Use a Hobby workspace with no payment method and verify this in the dashboard before deploy. Exceeding bandwidth can suspend service until next month, while exhausting pipeline minutes pauses new builds. Confirm selected service and workspace plans, remaining quota and payment status at M8. [Render billing FAQ](https://render.com/docs/faq)
- **Availability.** Render Free idles after 15 minutes without inbound traffic. A cold start takes about a minute per provider documentation, and rooms are lost whenever the process is replaced. Use Socket.IO transport heartbeat for connection health, bounded reconnect/backoff, and no synthetic activity to defeat service idle. A cold first connection can exceed the 10-second command acknowledgement timeout. Start that timeout once transport is ready to submit. Render positions Free instances for hobby projects. [Free services](https://render.com/docs/free) · [Render WebSockets](https://render.com/docs/websocket)
- **Configuration.** Use static SPA routing on Vercel with an explicit production backend URL in the frontend build and a CSP allowing only its HTTPS/WSS endpoints. Render serves the one backend directly with exact origin allowlisting. Align Node/npm pins, build order and commands, and validate on Linux CI. Confirm solo workspace eligibility, provider dashboard settings and production hostnames before rollout. No accounts or services were created for this audit.

## Acceptance and test mapping

| Acceptance | Coverage and milestone |
| --- | --- |
| A01 · P01–P03 | M2 preset validation. M4 server authorization and bounds. M5 Playwright home/setup/lobby with 2/3/12 players plus rejection of a 13th. |
| A02 · P04–P06 | M2 deterministic reducer and selector tests for all winner paths, all abstain, ties, score-once, rematch, abort, pool and deadline boundaries. M3 local and M5 online complete round. |
| A03 · P07 | M4 binding and resume integration. M6 grace, migration, stale deadlines, restart and expiry recovery tests. |
| A04 · P08 | M3 Playwright full Pass & Play game with backend blocked, obsolete private views removed and refresh reset. |
| A05 · P09 | M3 keyboard/reduced-motion basics. M7 mobile and desktop screenshots, keyboard, contrast, safe-area and reduced-motion checks. |
| A06 · P10 | M1–M8 dependency, runtime, configuration and provider dashboard inspection. |
| A07 · P11 | M2 reviewed fixtures and pool validator. M7 500 unique source-reviewed entries and disabled-small-pool coverage. |
| A08 · P12 | M4 API and M5 Playwright coverage for invites, copy fallback, invalid code, duplicate name, full, active, expiry and explicit leave. |
| A09 | M4 payload assertions by phase and role, including adversarial inputs. M6 resume/replaced-socket and replay privacy regressions. |
| A10 | M1 establishes scripts and workflow. Each milestone logs applicable lint, typecheck, tests and production build. M3+ Playwright and M8 CI run with actual logs. |
| A11 | M6 local load and churn at proposed caps. Record p95, memory and payload bytes, then adjust caps to evidence. |
| A12 | M8 current provider eligibility and dashboard checks. Authorized live deploy and separate-device cold/warm/restart/offline smoke. |

M0 verification is limited to documentation, links, acceptance coverage and workspace inspection. Application checks become applicable with M1.
