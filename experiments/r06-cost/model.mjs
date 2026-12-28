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

// --- Zero-cost budget (ADR-0007): only part of the account quota belongs to this project ---
const SHARE = 0.5 // ASSUMED default, other projects in the account use the rest
const SPLIT = { rooms: 0.6, relay: 0.3, reserve: 0.1 } // reserve = resume, leave, clean-up of running rooms
const worst = table['4p x3 safety']
const own = Object.fromEntries(Object.entries(LIMIT).map(([k, v]) => [k, v * SHARE]))
const byRows = own.rowsWritten * (1 - SPLIT.reserve) / worst.rowsWritten // relay writes no rows
const byReq = own.doReq * SPLIT.rooms / worst.doReq, byWorker = own.workerReq * (1 - SPLIT.reserve) / worst.workerReq
const roomsDay = Math.floor(Math.min(byRows, byReq, byWorker))
const relayMsgs = own.doReq * SPLIT.relay * 20, relaySec = own.activeSec * SPLIT.relay
// Unanimous commit (ADR-0003): guest proposal, one host broadcast fanned out by the relay, one vote per guest, certificate
const perMove = n => 1 + 1 + (n - 1) + 1
console.log(`Budget with ${SHARE * 100}% of the account: ${roomsDay} worst-case rooms/day, ${relayMsgs} relayed inbound messages/day, ${(relaySec * 1000 / relayMsgs).toFixed(0)} ms active time allowed per message`)
console.table([2, 3, 4].flatMap(n => [60, 150, 300].map(moves => ({ players: n, moves, messages: perMove(n) * moves, relayedMatchesPerDay: Math.floor(relayMsgs / (perMove(n) * moves)), perMonth30: 30 * Math.floor(relayMsgs / (perMove(n) * moves)) }))))
console.log('Worst cases, rooms per day'); console.table([1, 0.5, 0.25, 0].map(s => ({ accountShareLeft: s * 100 + '%', rooms: Math.floor(roomsDay * s / SHARE), relayed4p150: Math.floor(relayMsgs * s / SHARE / (perMove(4) * 150)) })))
