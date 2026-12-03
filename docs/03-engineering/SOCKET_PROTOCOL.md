# Socket protocol v1
All client commands use acknowledgement `{ok:true,data}` or `{ok:false,error:{code,message}}`. Mutations after join include `requestId` (UUID), `expectedVersion` (integer), and `roundId` when round-specific. Reject stale versions with STALE_STATE and send fresh snapshot; client retries only after user intent is still valid. Cache successful request IDs per session (last 64, bounded); duplicates return original acknowledgement without reapplying. Validate all payloads with Zod, reject unknown keys. Socket bound to one session; create/join/resume only before binding.
| Event | Payload beyond common fields | Permission |
|---|---|---|
| room:create | name, settings | unbound |
| room:join | code, name | unbound |
| room:resume | code, token | unbound |
| room:settings | settings | host, lobby |
| game:start | none | host, lobby |
| game:ready | none | reveal |
| game:clue | text or null | current turn |
| game:vote | targetId or null | voting |
| game:guess | text | impostor, final guess |
| game:rematch | none | host, results |
| room:leave | none | bound |
| room:sync | none | bound |
Create/join return code, selfId, opaque token and private snapshot; resume returns snapshot, replaces old socket binding and invalidates old connection. Server sends `room:snapshot` individually to each socket after committed mutation, including timer transitions; `room:closed` with reason on expiry. No broadcasting internal room. Acknowledgement data for other commands is version only. Error codes: INVALID_INPUT, ROOM_NOT_FOUND, ROOM_FULL, ROOM_ACTIVE, NAME_TAKEN, UNAUTHORIZED, WRONG_PHASE, NOT_YOUR_TURN, ALREADY_SUBMITTED, STALE_STATE, RATE_LIMITED, CAPACITY, SESSION_EXPIRED, POOL_EMPTY. Client ignores older snapshots, syncs on reconnect. Ack timeout 10s; no blind retries with new IDs. Connection startup may take longer; show waking state and allow manual retry.
