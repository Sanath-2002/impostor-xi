# Performance budgets
Configured application caps are 50 rooms, 200 total participants, 12 per room, an 8 KB inbound socket payload and 64 cached command IDs per session. Lobby and Results expire after 15 minutes of inactivity, active rounds have a 15-minute hard cap, and disconnect grace is 60 seconds. The server sweeps every 30 seconds while running. Snapshot traffic follows state changes or a requested sync, and browsers derive the countdown from server timestamps. The initial JavaScript target is 250 kB gzip and the local warm acknowledgement p95 target is below 250 ms. Room creation and joins over the caps receive CAPACITY.

## Local load evidence

M6 ran on Windows x64 with Node 24.18.0 and eight logical CPUs. The final benchmark ran three waves of 50 rooms and 200 concurrent players against a separate loopback server. Each wave had five 12-player rooms, one eight-player room and 44 three-player rooms. Each room completed a round, rematched and then emptied through explicit leave commands. Admission probes verified CAPACITY and ROOM_FULL at the corresponding limits.

| Measure | Result |
| --- | ---: |
| Warm gameplay acknowledgements | 2,100 |
| Warm acknowledgement p50 / p95 | 30.93 / 78.65 ms |
| Per-wave warm p95 | 117.51 / 45.83 / 52.77 ms |
| Admission / leave p95 | 88.58 / 35.13 ms |
| Snapshot JSON p95 / maximum | 3,144 / 5,817 bytes |
| Process RSS baseline / sampled peak | 91.70 / 114.30 MiB |
| Post-GC heap after each wave | 22.04 / 22.30 / 17.73 MiB |

Room, member, session-binding and transport counts returned to zero after every wave. The local run supports retaining the configured caps. The RSS samples and acknowledgement percentiles describe this workstation run. Render Free's CPU allocation, ingress behavior and live performance remain unverified. Snapshot byte counts cover JSON payloads and exclude transport framing and headers.
