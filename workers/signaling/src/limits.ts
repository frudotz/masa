import { RELAY_SEATS } from '@masa/protocol';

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

/** As many as a relay frame can name, and as the largest game takes. */
export const SEATS = RELAY_SEATS;
export const OPEN_KNOCKS = 3;
export const RESUMES = { limit: 10, ms: 10 * MINUTE };
/** Per seat, also over reconnects: a fair part of the 600 per minute that R-04 gave a room of four. */
export const SEAT_RATE = { limit: 150, ms: MINUTE };
/** Per seat: commands that write a row because the sender chose so. */
export const WRITES = { limit: 20, ms: 10 * MINUTE };
/** Messages that no correct client sends often. One more closes the socket. */
export const STRIKES = { limit: 20, ms: 10 * MINUTE };
/**
 * Messages after the room closed a socket. At most the pace of a correct client, 120, can still be
 * on its way. The platform delivers and counts them until the client answers the close.
 */
export const LATE_MESSAGES = SEAT_RATE.limit;
/** What such a client costs its invite, so that it can restart the room twice at most. */
export const FLOOD_ENTRIES = 10;
/** New links and codes by request. A kick always gets one. */
export const ROTATES = { limit: 5, ms: 10 * MINUTE };
export const KNOCK_TICKETS = 3;
/**
 * New seats and knock tickets of one invite. A seat that leaves adds the part of its share that
 * it used. A new invite starts at zero.
 */
export const INVITE_ENTRIES = 20;

/**
 * Budget blocks one room may ever use. ASSUMED, a generous evening of 12 h with four seats:
 * ten matches with two changes of members each and ten reconnects per seat. From the measured
 * steps in docs/research/P-03-room-service.md this is about 90 HTTP requests, 280 rows and
 * 500 messages, so 3 blocks. Phones that lose their socket on every change of app need far more
 * reconnects than that. A block is only taken when it is needed, so the rest costs nothing.
 */
export const ROOM_BLOCKS = 12;
/**
 * What one seat other than the owner's may use of that, in messages: a third of the 12 x 240.
 * An HTTP request counts 7 and a write 2 on top, because a block has 240 / 36 / 94 of them. The
 * same evening takes such a seat about 310, and one reconnect about 20.
 */
export const SEAT_SHARE = 960;
export const REQUEST_POINTS = 7;
export const WRITE_POINTS = 2;
/** Relay leases one room may ever use: ten such matches of 150 moves take 30, plus a third. */
export const ROOM_LEASES = 40;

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
