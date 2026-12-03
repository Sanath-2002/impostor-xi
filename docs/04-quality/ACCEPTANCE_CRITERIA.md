# Release acceptance
| ID | Evidence required |
|---|---|
| A01 P01–03 | Home/setup/lobby E2E; 3 minimum, 12 maximum, host settings enforced. |
| A02 P04–06 | Full round tests for every winner path, tie, abstain, scoring once, rematch. |
| A03 P07 | Reconnect same role, host migration, grace expiry abort, restart clear error. |
| A04 P08 | Complete local round with backend blocked; private handoff tested. |
| A05 P09 | Mobile/desktop screenshots, keyboard and contrast checks, reduced motion. |
| A06 P10 | No paid dependencies, accounts, database or artificial keep-alive. |
| A07 P11 | 500 unique reviewed entries, validator passes, small pools disabled. |
| A08 P12 | Invite, invalid code, duplicate name, full room and leave tests. |
| A09 | Unauthorized clients never receive answer or roles before results; inspect payloads. |
| A10 | CI lint/typecheck/test/build/E2E green with actual logs. |
| A11 | Local load test recorded; resource caps adjusted to evidence. |
| A12 | Deployed Vercel/Render smoke test and current free-plan eligibility verified. |
No release-complete claim until all pass. If deployment access unavailable, mark A12 pending, not passed.
