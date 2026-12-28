# P-02 integration contract

## Parse, authenticate, apply

- Use `parseWire` and `encodeWire` for the v1 envelope. The payload kinds and their fields are defined in [the runtime schemas](src/schema.ts). The encoding is canonical UTF-8 JSON with safe integers, sorted object keys and no duplicate keys. Unknown fields in protocol records and prototype-related keys anywhere in the frame are rejected. Limits are 16 KiB of input, 20 levels of nesting, 4,096 encoded bytes per string, 64 fields per object or items per array and 2,048 JSON values.
- Pass an injected SHA-256 and P-256 implementation to `authenticate` and `signBody`. `webCryptoP256` accepts `SubtleCrypto` and a non-extractable room-session signing key. Bind `RoomTrust` to the authenticated room, service key and current match. START binds the signed roster. A reconnect changes the socket generation while the room-session signing key stays the same.
- `authenticate` verifies bytes and signatures. The epoch reducer checks current membership and the predecessor. Give it `gameChecked: true` only after validating the action, event and result for the matching game and predecessor. `VIEW` and `SYNC` use connection-level identity. Check the sender and the intended audience before accepting either message.
- An actor's `ACTION` is signed and linked from the authority's `ENTRY` in `PROPOSAL`. A proposal names the previous entry hash. A participant that is behind must sync the missing rows and certificates before it can vote. `VOTE_CERTIFICATE` and `BASE_CERTIFICATE` carry the complete set of signatures for the relevant membership.

## Durable integration

1. Initialize `startEpoch` from an authenticated START certificate for a new match. On reload use `restoreEpoch` with the saved record and append-only log. Losing the vote store in an existing match ends participation.
2. Pass messages and local events to `transitionEpoch`. A store effect returns the replacement record and new log rows. Persist both in one compare-and-swap transaction. For an authority draft, include the private engine entry, facts and salt in that same transaction.
3. After the transaction succeeds, get `signingIntents` from the latest durable state. Serialize the whole load, transition, write and signature release sequence across tabs. A restart may resend the same intention. The local choice cannot change.
4. The room service closes the missing seat's return path before issuing its removal permission. During recovery, send the signed tips and stored proofs. Retain a signed clash as evidence. It ends play while the equivocating authority is still eligible under ADR-0003. The already committed result remains available.

## Engine and private views

- `GameModule` separates player intent, committed events, authority state and audience-specific views. Use `Authority.prepare` to validate, decide and reduce without advancing the head. Apply a certified entry with `applyCertified`. `snapshot` and the prepared entry's `forViewer` supply data for `replayView`. `gameConformance` and the hidden-information conformance check live in `@masa/test-fixtures`.
- An `actionId` is a positive, increasing sequence scoped to the actor and match, carried across epochs. The engine saves one receipt per actor. The current ID acknowledges a retry with the same action and rejects different content. Every older ID is rejected before game code runs. Applying a new entry requires an ID strictly above the durable watermark. Restoring a checkpoint or opening an epoch preserves it, so a compacted receipt cannot let an old action through.
- Send only a recipient's projected state, events and view hash. For a hidden game use `eventDigest` with a fresh private 32-byte salt, and `sealAction` for private action payloads. Send the private action and its salt only to the authority. Keep full authority hashes, events and checkpoints local. The dealer and the action sender must generate salts through a CSPRNG.
- Persist dice commitments, secrets and the chosen nonce before sending the relevant messages. `applyDice` requires the coordinator to attest inclusion of the commitment in the certified log. For Fleet, commitment checking binds the opening to the seat and match. Layout legality and replay of both players' signed shot answers are game rules.

## Relay boundary

`encodeRelay` and `parseRelay` frame opaque per-recipient records. A 4 KiB relay frame allows 4,060 bytes for one recipient or 1,333 bytes per recipient in a three-guest broadcast. P-03 stamps the sender from the authenticated relay connection. P-04 owns encryption, recipient order, delivery of proof and recovery messages, and any message splitting within the transport limits. Account for the resulting frames in the R-06 cost model before enabling relay.
