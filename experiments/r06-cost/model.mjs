// R-06 cost model. Run: node experiments/r06-cost/model.mjs
// Counts are read from R-02 raw results; limits are from R-01 (Cloudflare free plan, 2026-12-28).
import { readFileSync } from 'node:fs'
const read = f => JSON.parse(readFileSync(new URL(`../r02-webrtc/results/${f}`, import.meta.url)))
const trials = Object.values(read('recovery.json')).find(Array.isArray) ?? read('recovery.json')
const LIMIT = { workerReq: 100_000, doReq: 100_000, rowsWritten: 100_000, rowsRead: 5_000_000, activeSec: 13_000 / 0.128 }
const FREE_TURN_GB = 1000
const ICE_MARGIN = 3 // ASSUMED: real devices trickle more candidates (lab Firefox sent 2.2x Chromium)
const cost = (c, m = 1) => ({
  workerReq: c.http * m,
  doReq: (c.http + (c.wsIn * ICE_MARGIN) / 20 + c.alarms) * m, // 20:1 inbound messages
  rowsWritten: (c.rowsWritten + c.alarmSets) * m, // each setAlarm is one row
  rowsRead: c.rowsRead * m,
})
const table = {}
for (const n of [2, 3, 4]) {
  const c = trials.find(t => t.engines.length === n).lifecycle
  for (const [label, m] of [['measured lifecycle', 1], ['x3 safety', 3]]) {
    const k = cost(c, m)
    const rooms = Object.fromEntries(Object.entries(k).map(([f, v]) => [f, Math.floor(LIMIT[f] / v)]))
    const [limit, max] = Object.entries(rooms).sort((a, b) => a[1] - b[1])[0]
    table[`${n}p ${label}`] = { ...k, roomsPerDay: max, firstLimit: limit, activeSecPerRoomBudget: +(LIMIT.activeSec / max).toFixed(1) }
  }
}
console.log('Per room and daily capacity'); console.table(table)
const cap = table['4p x3 safety'].roomsPerDay
console.log('Concurrent rooms, 45 min per room, 6 h busy window per day (both ASSUMED)')
console.table([10, 100, 1000].map(r => { const day = r * 6 * 60 / 45; return { concurrent: r, roomsPerDay: day, shareOfCapacity: (100 * day / cap).toFixed(0) + '%', fits: day <= cap } }))
// TURN: 422.93 bytes per proposal+ACK on one link (R-02). A commit reaches every guest, so count one exchange per guest + 1.
const perExchange = read('summary.json').modes[1].burstBytesPerAction.p50
const turn = (players, actionsPerMin, relayedLegs) => (players * actionsPerMin * players * perExchange * 60 * 1.5 * relayedLegs) / 1e6 // 1.5 = ASSUMED overhead
console.log('TURN MB per fully relayed room-hour (upper bound: both legs billed, every guest relayed)')
console.table([[2, 6], [4, 6]].map(([p, a]) => { const mb = turn(p, a, 2); return { players: p, actionsPerMinPerPlayer: a, MBperRoomHour: +mb.toFixed(2), roomHoursIn1000GB: Math.floor(FREE_TURN_GB * 1000 / mb) } }))
console.log('One abuser at 100 Mbps uses 1000 GB in', (FREE_TURN_GB * 8e9 / 100e6 / 3600).toFixed(1), 'h, then', (0.05 * 100e6 / 8e9 * 86400).toFixed(0), 'USD/day')
const moves = 150
console.log(`DO dealer, ${moves} moves (ASSUMED), 2 rows + 1 inbound message per move: +${moves * 2} rows -> ${Math.floor(LIMIT.rowsWritten / (moves * 2 + table['4p measured lifecycle'].rowsWritten))} matches/day`)
console.log('Requests/s that exhaust the daily quota:', (LIMIT.workerReq / 86400).toFixed(2))

// --- Zero-cost budget (ADR-0007). Structure from R-07's guard: fixed reservations, split and thresholds per resource ---
const SHARE = 0.5 // ASSUMED default, other projects in the account use the rest
const LEASE = Number(process.argv[2] ?? 300) // relayed inbound messages per lease
// Relay writes almost no rows, rooms use almost no active time: split each resource by who needs it.
const SPLIT = {
  workerReq: { rooms: 0.9, relay: 0, reserve: 0.1 },
  doReq: { rooms: 0.6, relay: 0.3, reserve: 0.1 },
  rowsWritten: { rooms: 0.85, relay: 0.05, reserve: 0.1 },
  activeSec: { rooms: 0.3, relay: 0.6, reserve: 0.1 },
}
const w = table['4p x3 safety']
// One Budget call and one ledger row are included. Active time is ASSUMED: 50 ms per event, 20 s per room.
// (activeSecPerRoomBudget above is left-over allowance, NOT a cost.)
const ROOM = { workerReq: w.workerReq, doReq: Math.ceil(w.doReq) + 1, rowsWritten: w.rowsWritten + 1, activeSec: 20 }
const LEASE_COST = { workerReq: 0, doReq: LEASE / 20 + 1, rowsWritten: 2 /* ledger, and the room's own count (P-03) */, activeSec: LEASE * 0.05 + 0.1 }
const fit = (pool, c, share) => Object.keys(SPLIT).filter(k => c[k] > 0)
  .map(k => [k, Math.floor(LIMIT[k] * share * SPLIT[k][pool] / c[k])]).sort((a, b) => a[1] - b[1])[0]
const msgs = (n, moves) => (n + 2) * moves // MEASURED in R-07 for guest moves with the unanimous commit
console.log(`Lease ${LEASE} messages. Thresholds: relay starts stop at 70%, code rooms at 85%, link rooms and renewals at 95%`)
console.table([1, SHARE, 0.25, 0].map(share => {
  const [roomLimit, rooms] = fit('rooms', ROOM, share), [relayLimit, leases] = fit('relay', LEASE_COST, share)
  const m = (n, moves) => Math.floor(leases * 0.7 / Math.ceil(msgs(n, moves) / LEASE)) // no new relay match after 70%
  return { share: share * 100 + '%', hardRooms: rooms, linkRooms: Math.floor(rooms * 0.95), roomLimit, leases, relayLimit, relayed2p150: m(2, 150), relayed4p150: m(4, 150), relayed4p300: m(4, 300) }
}))

// --- P-03: the product room service -------------------------------------------------------------
// MEASURED on local workerd (counts are exact, not sampled). Source and command:
// MEASURE=1 corepack pnpm vitest run workers/signaling/src/cost.test.ts --disable-console-intercept
// doReq = calls + alarms + Budget calls + socket messages / 20. Rows include alarms and the ledger.
const P03_ROOM = {
  2: { workerReq: 8, doReq: 11.85, rowsWritten: 19 },
  3: { workerReq: 10, doReq: 14.6, rowsWritten: 29 },
  4: { workerReq: 12, doReq: 17.15, rowsWritten: 33 },
  // Q-02c: six seats for color-cards, same command. A room of six still uses less than half of one block.
  5: { workerReq: 14, doReq: 19.7, rowsWritten: 37 },
  6: { workerReq: 16, doReq: 22.25, rowsWritten: 41 },
}
const P03_RELAYED_MATCH = {
  2: { workerReq: 0, doReq: 32, rowsWritten: 4 },
  3: { workerReq: 0, doReq: 40.5, rowsWritten: 6 },
  4: { workerReq: 0, doReq: 48, rowsWritten: 6 },
  5: { workerReq: 0, doReq: 56.5, rowsWritten: 8 },
  6: { workerReq: 0, doReq: 64, rowsWritten: 8 },
}
const P03_UNCOUNTED_ROWS = 1 // later removal of the code row; rows of deleteAll() are not known locally
console.log('P-03 measured room (create, START, resume, reload, change of members if 3+, end) and relayed match of 150 moves')
console.table(Object.fromEntries([2, 3, 4, 5, 6].flatMap(n => {
  const room = { ...P03_ROOM[n], rowsWritten: P03_ROOM[n].rowsWritten + P03_UNCOUNTED_ROWS }
  const share = c => Object.fromEntries(Object.entries(c).map(([k, v]) => [k + ' %block', Math.round(100 * v / ROOM[k])]))
  const perDay = Math.floor(Math.min(...Object.entries(room).map(([k, v]) => LIMIT[k] / v)))
  return [[`${n}p room`, { ...room, ...share(room), 'rooms/day, whole quota, no safety': perDay }],
    [`${n}p relayed match`, { ...P03_RELAYED_MATCH[n], leases: Math.ceil(msgs(n, 150) / LEASE) }]]
})))

// P-03 limits against one attacker, at the default share. Per action: MEASURED in cost.test.ts ("attacker").
const P03_CAP = { blocks: 12, leases: 40, entriesPerMinute: 30, createsPerMinute: 5, seatPoints: 960 } // limits.ts and wrangler.toml
{
  const [, rooms] = fit('rooms', ROOM, SHARE), [, leases] = fit('relay', LEASE_COST, SHARE)
  const entries = P03_CAP.entriesPerMinute * 1440, creates = P03_CAP.createsPerMinute * 1440
  console.log('P-03: most that one attacker can use of a day')
  console.table({
    'one room: % of the room blocks': +(100 * P03_CAP.blocks / rooms).toFixed(1),
    'one guest that stays: blocks': +(P03_CAP.seatPoints / 240).toFixed(1),
    'one guest that stays: % of the room blocks': +(100 * P03_CAP.seatPoints / 240 / rooms).toFixed(1),
    'one room: % of the relay leases': +(100 * P03_CAP.leases / leases).toFixed(1),
    'one address, joins, resumes, sockets: % of account DO requests': 100 * entries / LIMIT.doReq,
    'one address, creates (2 DO requests each): % of account DO requests': 100 * creates * 2 / LIMIT.doReq,
    'one address: minutes until no new rooms today': Math.ceil(rooms * 0.95 / P03_CAP.createsPerMinute),
  })
}

// --- P-06: a whole relayed race of 4 (Kızma Birader), the longest classic game -------------------
// MEASURED on local workerd, binary frames that the clients hand to their sockets: two matches, by
// the author (3,751 frames, 470 rolls) and by the reviewer (4,064 frames, 503 rolls).
{
  const races = [{ frames: 3751, rolls: 470 }, { frames: 4064, rolls: 503 }]
  const [relayLimit, leases] = fit('relay', LEASE_COST, SHARE)
  console.log('P-06: relayed race of 4')
  console.table(races.map(({ frames, rolls }) => {
    const used = Math.ceil(frames / LEASE)
    return { rolls, frames, framesPerRoll: +(frames / rolls).toFixed(2), leases: used, matchesPerRoom: Math.floor(P03_CAP.leases / used), matchesPerDay: Math.floor(leases * 0.7 / used), relayLimit }
  }))
}

// P-06b MEASURED on Darwin arm64, Node 24.24.0, local workerd, all links relayed:
// MEASURE=1 corepack pnpm exec vitest run apps/web/src/runtime/runtime.test.ts -t 'card guest lost' --disable-console-intercept
// From disconnect through committed remove-seat, before any reload. Includes agreement, GRANT,
// BASE and the projected game entry. Relay frames are a subset of incoming socket messages.
// No new HTTP requests, alarms or lease renewals in these samples. Charge frames to the existing lease.
console.log('P-06b: one lost card guest (incremental, same dealer)')
console.table([
  { seats: 4, samples: 4, messages: 23, relayFrames: 15, rowsWritten: 8 },
  { seats: 3, samples: 1, messages: 14, relayFrames: 8, rowsWritten: 7 },
].map(sample => ({ ...sample, workerReq: 0, doReq: sample.messages / 20 })))

// P-06, MEASURED with Node 24.24.0 on macOS arm64, local workerd, one match per case.
// MEASURE=1 corepack pnpm exec vitest run apps/web/src/runtime -t workerd --reporter=verbose
// Fresh rooms over relay. Each row counts inbound binary frames from room setup through the
// last certificate. The Worker routes them using the P-03 lease, without a new HTTP endpoint,
// signaling command, timer or per-move row. Local play and bots use no server resources.
{
  // Tavla (G-06): the median of five matches with 306, 321, 405, 414 and 509 frames, 38 to 65 rolls.
  // MEASURE=1 corepack pnpm exec vitest run apps/web/src/runtime -t 'workerd backgammon' --disable-console-intercept
  // Okey (G-07): medians of five whole matches each, people playing as the bot does, 8 to 10 hands.
  // 2 people: 1335, 1480, 1557, 1574, 1659. 3: 2898, 3392, 3667, 3806, 3825. 4: 3145, 3471, 4495, 4560, 5317.
  // MEASURE=1 corepack pnpm exec vitest run apps/web/src/runtime -t 'workerd okey' --disable-console-intercept
  // Pişti (G-10): medians of five whole matches each, 8 to 15 hands; two people play alone, three with a bot.
  // 2 people: 1548, 1719, 1890, 1890, 2232. 3: 2330, 2330, 2587, 2844, 2844. 4: 3060, 3439, 3818, 4576, 5713.
  // MEASURE=1 corepack pnpm exec vitest run apps/web/src/runtime -t 'workerd pisti' --disable-console-intercept
  // 101 (G-08): medians of five whole matches of nine counted hands each, bots in the empty chairs.
  // 2 people: 1250, 1333, 1387, 1440, 1446. 3: 2497, 2541, 2622, 2758, 2882. 4: 3522, 3673, 3837, 3903, 4078.
  // MEASURE=1 corepack pnpm exec vitest run apps/web/src/runtime -t 'workerd okey-101' --disable-console-intercept
  // Batak (G-10) MEASURED on macOS arm64, Node 24.24.0, local workerd, five 11-hand matches per size.
  // MEASURE=1 corepack pnpm exec vitest run apps/web/src/runtime/runtime.test.ts -t 'workerd batak' --reporter=verbose
  // 2 people: 1887, 1887, 1888, 1893, 1893. 3: 3499, 3502, 3503, 3506, 3509. 4: 5083, 5087, 5093, 5098, 5112.
  // Humans choose as bots do. Largest match used 18 of the 40 room leases.
  // Batak house rules (P-12) MEASURED the same way, one 11-hand match per size: pairs 1942, 3536, 5125, Koz Maça
  // with 4 people 5034, and 5 hands of it with 2 people 869. The longest needs 18 of 40 leases. Changing a rule in
  // the lobby sends the table note that choosing a game sends, one per guest, and every guest who was ready takes it back: 2 frames with 2 people and 4 with 4,
  // if all were ready. No new message, request or row.
  // P-12 board options, MEASURED on macOS arm64, Node 24.24.0, local workerd, two samples per row except race with another roll after a hit (one).
  // MEASURE=1 corepack pnpm exec vitest run apps/web/src/runtime/runtime.test.ts -t 'resumes between games|race-board blocks' --disableConsoleIntercept
  // Tavla to 5, with a guest reload between games: mars 2 used 2035/266 and 3144/409 frames/rolls,
  // and mars 3 used 2830/372 and 3398/440. Race with blocks and three tries: no new roll after a hit
  // used 2802/340 and 4319/494, and another roll after a hit used 4128/488. No extra message type.
  // Largest observed sample in each case below.
  const matches = [
    ['chess', 2, 250], ['checkers', 2, 61], ['fleet', 2, 387],
    ['color-cards', 2, 427], ['color-cards', 3, 163], ['color-cards', 4, 544],
    ['backgammon', 2, 405], ['backgammon 5 / mars 2', 2, 3144], ['backgammon 5 / mars 3', 2, 3398],
    ['color-cards stack', 4, 220],
    // Q-02c, whole matches from one address with a reload of all six (MEASURE=1 ... full-room.test.ts):
    // 490, 528, 896, 1126, 1144 and 1251 frames, 35 to 106 moves.
    ['color-cards', 6, 1251],
    ['okey colour', 4, 4301], ['okey-101 rising', 4, 3724], ['okey-101 pairs rising', 4, 4009],
    ['okey', 2, 1557], ['okey', 3, 3667], ['okey', 4, 4495],
    ['okey-101', 2, 1387], ['okey-101', 3, 2622], ['okey-101', 4, 3837],
    ['batak', 2, 1888], ['batak', 3, 3503], ['batak', 4, 5093],
    ['batak pairs', 2, 1942], ['batak pairs', 3, 3536], ['batak pairs', 4, 5125], ['batak spades', 4, 5034],
    ['pisti', 2, 1890], ['pisti', 3, 2587], ['pisti', 4, 3818],
    ['race-board', 2, 733], ['race-board', 3, 1776], ['race-board', 4, 3751], ['race-board blocks', 4, 4319], ['race-board blocks and roll again', 4, 4128],
  ]
  // P-12 cards and tiles, same command with -t 'workerd.*(stack|colour|rising)'.
  // One four-person match per option: 220 frames for stacking, 4301 for colour at 20 points,
  // and 3724 for rising over nine hands. All finished within the enforced room quota.
  // 101 with partners (P-12d), MEASURED on macOS arm64, Node 24.24.0, local workerd.
  // MEASURE=1 corepack pnpm exec vitest run apps/web/src/runtime/matches.test.ts -t 'workerd okey-101' --disableConsoleIntercept
  // 4 people, nine hands, rising: 3595, 3877, 4009 frames (three matches). Two people 482 and three 843 over
  // three hands, one match each. No new message type, request or row.
  console.log('P-06 measured relay traffic and additional budget costs, excluding room signaling')
  console.table(matches.map(([game, seats, frames]) => {
    const leases = Math.ceil(frames / LEASE)
    return { game, seats, frames, leases, doReq: frames / 20 + leases, rowsWritten: leases * LEASE_COST.rowsWritten }
  }))

  // Okey with people who finish less often than the bot. Frames per decision are the measured ones of
  // the five matches above; hands and discards are the medians of docs/rules/okey.md for one bot against
  // three careless players (13 hands of 49 discards), each discard with a draw before it. ASSUMED.
  const okeyFrames = [[2, 1391, 7605], [3, 2505, 17588], [4, 2689, 20988]]
  console.log('G-07 long relayed Okey match, model')
  console.table(okeyFrames.map(([people, decisions, frames]) => {
    const long = Math.ceil(13 * 49 * 2 * (people / 4) * frames / decisions)
    return { people, framesPerDecision: +(frames / decisions).toFixed(2), frames: long, leases: Math.ceil(long / LEASE), roomLeases: P03_CAP.leases }
  }))

  // 101 with four people who lay their tiles one by one. The length of a hand is bounded by the 20
  // tiles in the pile; 130 decisions a hand and 8 frames each are ASSUMED and lie above the measured ones.
  {
    const long = 9 * 130 * 8
    console.log('G-08 long relayed 101 match of nine hands, model')
    console.table([{ people: 4, frames: long, leases: Math.ceil(long / LEASE), roomLeases: P03_CAP.leases }])
  }

  // Different real rolls. Before: 47ee65a. After: b429f9d. The setup remainder includes the
  // initial commitment. The 200 forced moves in the second match used no separate frames.
  const phases = [
    ['before', 'roll', 479, 479, 1544, 1758, 586],
    ['before', 'move', 367, 271, 367, 1101, 367],
    ['after', 'roll', 470, 582, 470, 1410, 470],
    ['after', 'move', 137, 100, 137, 411, 137],
  ]
  console.log('P-06 measured four-seat race frames by message kind, excluding setup')
  const rows = phases.map(([version, phase, actions, ACTION, PROPOSAL, VOTE, VOTE_CERTIFICATE]) => {
    const frames = ACTION + PROPOSAL + VOTE + VOTE_CERTIFICATE
    return { version, phase, actions, ACTION, PROPOSAL, VOTE, VOTE_CERTIFICATE, frames, framesPerAction: +(frames / actions).toFixed(2) }
  })
  console.table(rows)
  const setup = 3751 - rows[2].frames - rows[3].frames
  if (setup !== 6507 - rows[0].frames - rows[1].frames) throw new Error('Inconsistent setup counts')

  // ASSUMED equal turns, no losses. docs/rules/race-board.md measured a 449-roll median
  // and 31.9% choice rate. Guest roll = 6, host roll = 7, chosen move = 6 or 5.
  const projected = Math.ceil(setup + 450 * (6.25 + 0.319 * 5.75))
  console.log('P-06 model for 450 rolls, frames and leases', projected, Math.ceil(projected / LEASE))
}

// P-11. Direct and piggybacked chat add no inbound frames. An idle batch uses an
// existing lease only, with a lifetime ceiling paid from the room's three spare
// DO requests. ASSUMED 50 ms per event inside the 20 s room allowance.
const idle = 40
console.table([{ feature: 'P-11 idle chat upper bound per room', messages: idle,
  workerReq: 0, doReq: idle / 20, rowsWritten: 0, activeSec: idle * 0.05,
  gameFramesDebited: 0, additionalLeases: 0 }])
