const SECOND = 1_000;
const MINUTE = 60 * SECOND;

/** Times come from ADR-0003 and ADR-0004, sizes and rates from R-04 section 7. */
export const TICKET_MS = 30 * SECOND;
export const KNOCK_MS = 60 * SECOND;
export const RETURN_ONLY_MS = 30 * SECOND;
export const AGREEMENT_MS = 30 * SECOND;
export const ABSENCE_MS = 120 * SECOND;
export const EMPTY_ROOM_MS = 30 * MINUTE;
export const ROOM_LIFE_MS = 12 * 60 * MINUTE;

/** The relay frame format has four seats. */
export const SEATS = 4;
export const OPEN_KNOCKS = 3;
export const RESUMES = { limit: 10, ms: 10 * MINUTE };
export const SOCKET_RATE = { limit: 60, ms: 10 * SECOND };
export const ROOM_RATE = { limit: 600, ms: MINUTE };

export const HTTP_BODY_BYTES = 1_024;
export const TEXT_BYTES = 16_384;
export const SDP_BYTES = 12_288;
export const CANDIDATE_BYTES = 1_024;
export const CANDIDATES = 40;

/** WebSocket close codes. A client that sees REPLACED must not reconnect by itself. */
export const CLOSE = {
  left: 1000,
  tooBig: 1009,
  replaced: 4001,
  removed: 4003,
  expired: 4004,
  rate: 4008,
} as const;
