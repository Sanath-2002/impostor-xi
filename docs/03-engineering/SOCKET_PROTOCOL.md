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
| game:rematch | round metadata only | host, results |
| room:leave | none | bound |
| room:sync | none | bound |
Create/join return code, selfId, opaque token and private snapshot; resume returns snapshot, replaces old socket binding and invalidates old connection. Server sends `room:snapshot` individually to each socket after committed mutation, including timer transitions; `room:closed` with reason on expiry. No broadcasting internal room. Acknowledgement data for other commands is version only. Error codes: INVALID_INPUT, ROOM_NOT_FOUND, ROOM_FULL, ROOM_ACTIVE, NAME_TAKEN, UNAUTHORIZED, WRONG_PHASE, NOT_YOUR_TURN, ALREADY_SUBMITTED, STALE_STATE, RATE_LIMITED, CAPACITY, SESSION_EXPIRED, POOL_EMPTY. Client ignores older snapshots, syncs on reconnect. Ack timeout 10s; no blind retries with new IDs. Connection startup may take longer; show waking state and allow manual retry.

The shared schemas define payloads, version acknowledgements, public and private snapshots, and closure notifications. Send `room:sync` with an empty object. The server responds with a fresh private snapshot event and a version acknowledgement. The closure event carries `{reason:"ROOM_EXPIRED"}`. Snapshots include `serverNow` in epoch milliseconds and a nullable `abortReason` for an aborted round that returned to the lobby. In Results, each vote includes `submitted` so a timeout can be distinguished from an explicit abstention. Both have a null target. Results include the round roster so player names remain available for the vote breakdown if a participant leaves after scoring.

The server owns membership, host authorization, version comparisons and the replay cache. A retry of an identical already-acknowledged successful request returns the stored acknowledgement without applying the mutation again. Validate a request ID against its original event and payload before accepting it as a replay.

The server validates the Origin for initial connections, polling requests and WebSocket upgrades. All commands take one object and an acknowledgement callback. Joining is permitted in Lobby and Results. A successful leave acknowledges the final mutation and closes the connection, and the departed session can no longer replay commands. Resume inside the grace period returns the current private view and keeps the existing opaque token. Snapshots are sent only to current, bound sockets. The server may send a snapshot before the acknowledgement for the same committed action.

Snapshots expose `roundPlayerIds` as the frozen set of participants in sorted ID order. This lets browsers count readiness and votes and show eligible targets when disconnected or waiting room members are present. Clue turn order is represented by the current turn field. The browser stores only the room code and opaque token per tab and replaces the setup URL with `/room` after joining.
