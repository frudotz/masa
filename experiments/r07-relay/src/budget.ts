// Planning units from R-06. Round costs up and capacities down, independently.
export const dayOf = (ms: number) => Math.floor(ms / 86_400_000);
export const leaseSize = 600;
export const limits = {
  worker: 100_000,
  requests: 100_000,
  activeMs: 101_562_500,
  writes: 100_000,
};
type Resources = typeof limits;
const dimensions = Object.keys(limits) as (keyof Resources)[];
export const split = { rooms: 60, relay: 30, reserve: 10 };
type Pool = keyof typeof split;
export type Kind = "link" | "code" | "first" | "renew";
export const cost = {
  // 4p R-06 x3 + one Budget call and ledger update. 94s + 100ms assumed.
  rooms: { worker: 36, requests: 55, activeMs: 94_100, writes: 94 },
  relay: {
    worker: 0,
    requests: leaseSize / 20 + 1,
    activeMs: leaseSize * 50 + 100,
    writes: 1,
  },
};
const empty = (): Resources => ({
  worker: 0,
  requests: 0,
  activeMs: 0,
  writes: 0,
});
export const initial = (day: number) => ({
  day,
  rooms: empty(),
  relay: empty(),
  reserve: empty(),
});
export type Ledger = ReturnType<typeof initial>;
export type Decision =
  | { ok: false; reason: string }
  | { ok: true; day: number; warning: boolean; count: number };
export const denied = (reason = "budget unknown"): Decision => ({
  ok: false,
  reason,
});

export function capacity(pool: Pool, share: number): Resources {
  const cap = empty();
  for (const k of dimensions)
    cap[k] = Math.floor((limits[k] * share * split[pool]) / 100);
  return cap;
}
export function valid(l: Ledger | null): l is Ledger {
  return (
    !!l &&
    Number.isSafeInteger(l.day) &&
    l.day >= 0 &&
    (Object.keys(split) as Pool[]).every((p) =>
      dimensions.every(
        (k) =>
          Number.isSafeInteger(l[p]?.[k]) &&
          l[p][k] >= 0 &&
          l[p][k] <= limits[k],
      ),
    )
  );
}
// Caller owns a fresh transaction-local copy. The reserve is fenced off;
// existing cleanup/resume is already included in the lifecycle block.
export function reserve(
  l: Ledger | null,
  kind: Kind,
  day: number,
  share = 0.5,
): Decision {
  if (
    !valid(l) ||
    !Number.isSafeInteger(day) ||
    day < l.day ||
    !Number.isFinite(share) ||
    share < 0 ||
    share > 1 ||
    !["link", "code", "first", "renew"].includes(kind)
  )
    return denied();
  if (day > l.day) Object.assign(l, initial(day));
  const pool = kind === "first" || kind === "renew" ? "relay" : "rooms";
  const cap = capacity(pool, share);
  const used = l[pool];
  const charge = cost[pool];
  // High water of the relevant lane, before admission. A full relay must
  // not cut off signaling. A last indivisible block may cross a warning.
  const at = (pct: number) =>
    dimensions.some((k) => cap[k] > 0 && used[k] * 100 >= pct * cap[k]);
  if (
    at(95) ||
    (at(85) && kind !== "link") ||
    (at(70) && kind === "first") ||
    dimensions.some((k) => used[k] + charge[k] > cap[k])
  )
    return denied("daily quota");
  for (const k of dimensions) used[k] += charge[k];
  const relayCap = capacity("relay", share);
  const relayWarning = dimensions.some(
    (k) => relayCap[k] > 0 && l.relay[k] * 100 >= 70 * relayCap[k],
  );
  return {
    ok: true,
    day,
    warning: at(70) || relayWarning,
    count: pool === "rooms" ? 1 : leaseSize,
  };
}
