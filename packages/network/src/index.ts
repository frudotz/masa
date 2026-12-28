import type { MessageEnvelope } from '@masa/protocol';

export function encodeMessage<Payload>(
  message: MessageEnvelope<Payload>,
): string {
  return JSON.stringify(message);
}
