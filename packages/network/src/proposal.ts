import { canonicalBytes, parseCanonical } from '@masa/game-engine';
import type { Json } from '@masa/game-sdk';
import { encodeWire, relayPayloadLimit, WIRE_LIMITS } from '@masa/protocol';
import type { Body, Signed } from '@masa/protocol';
import { pair } from './packet';
import type { Item } from './packet';

type Entry = Signed<Body<'ENTRY'>>;
type Action = Signed<Body<'ACTION'>>;

/** A signed action repeats its entry's entire position. Omit it only to fit a broadcast. */
export function proposalItem(
  entry: Entry,
  action: Action | null,
  detail: Item,
): Item {
  const full = encodeWire({ kind: 'PROPOSAL', entry, action });
  if (
    action &&
    action.body.actionId === entry.body.revision &&
    full.length + detail.length + 7 > relayPayloadLimit(3)
  ) {
    const short = canonicalBytes({
      proposal: [entry, action.body.payload, action.sig],
    });
    if (short.length + detail.length + 7 <= relayPayloadLimit(3))
      return pair(short, detail);
  }
  return pair(full, detail);
}

/** Reconstitute the canonical v1 envelope *before* any checks. Both signatures are still required. */
export function expandProposal(bytes: Item): Item | null {
  if (bytes.length > WIRE_LIMITS.bytes) return null;
  try {
    const {
      proposal: [entry, payload, sig],
    } = parseCanonical(bytes) as { proposal: [Entry, Json, string] };
    const { room, start, epoch, revision, previous, actor } = entry.body;
    if (actor === null) return null;
    return encodeWire({
      kind: 'PROPOSAL',
      entry,
      action: {
        body: {
          kind: 'ACTION',
          room,
          start,
          epoch,
          revision,
          previous,
          seat: actor,
          actionId: revision,
          payload,
        },
        sig,
      },
    });
  } catch {
    return null;
  }
}
