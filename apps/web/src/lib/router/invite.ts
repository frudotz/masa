export interface ParsedInviteFragment {
  readonly roomId: string;
  readonly secret: string;
  readonly gameId: string | null;
}

const ROOM_ID_PATTERN = /^[A-Za-z0-9_-]{4,24}$/;
const SECRET_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;
const GAME_ID_PATTERN = /^[a-z0-9-]{2,32}$/;

/**
 * Parses invite credentials strictly from the URL fragment (`/j#<roomId>.<secret>`).
 * Secrets are never read from query strings and must never be logged.
 */
export function parseInviteFragment(
  rawHash: string,
): ParsedInviteFragment | null {
  if (!rawHash || rawHash === '#') return null;
  const trimmed = rawHash.startsWith('#') ? rawHash.slice(1) : rawHash;
  if (!trimmed) return null;

  const [credentialPart, metaPart] = trimmed.split(';', 2);
  if (!credentialPart) return null;

  const dotIndex = credentialPart.indexOf('.');
  if (dotIndex <= 0 || dotIndex === credentialPart.length - 1) {
    return null;
  }

  const roomId = credentialPart.slice(0, dotIndex).toUpperCase();
  const secret = credentialPart.slice(dotIndex + 1);

  if (!ROOM_ID_PATTERN.test(roomId) || !SECRET_PATTERN.test(secret)) {
    return null;
  }

  let gameId: string | null = null;
  if (metaPart && metaPart.startsWith('g=')) {
    const candidate = metaPart.slice(2);
    if (GAME_ID_PATTERN.test(candidate)) {
      gameId = candidate;
    }
  }

  return { roomId, secret, gameId };
}

/**
 * Builds an invite URL whose secret lives strictly in the fragment (`/j#<roomId>.<secret>`).
 */
export function buildInviteFragmentUrl(options: {
  origin: string;
  basePath: string;
  roomId: string;
  secret: string;
  gameId?: string;
}): string {
  const normalizedBase = options.basePath.endsWith('/')
    ? options.basePath
    : `${options.basePath}/`;
  const suffix =
    options.gameId && GAME_ID_PATTERN.test(options.gameId)
      ? `;g=${options.gameId}`
      : '';
  return `${options.origin}${normalizedBase}j#${options.roomId.toUpperCase()}.${options.secret}${suffix}`;
}
