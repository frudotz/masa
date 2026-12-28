export interface MessageEnvelope<Payload> {
  readonly version: number;
  readonly payload: Payload;
}

export function hasVersion(value: unknown, expected: number): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    Object.hasOwn(value, 'version') &&
    'version' in value &&
    value.version === expected
  );
}

export * from './schema';
export * from './relay';
export * from './signatures';
export * from './epoch';
export * from './game-commitments';
