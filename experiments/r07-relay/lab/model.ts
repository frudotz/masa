import { initial, capacity, cost, reserve, type Kind } from "../src/budget.ts";
import { writeFile } from "node:fs/promises";
// Model projections, not observed platform limits. No unused credit returned.
function model(share: number) {
  const fill = (kind: Kind) => {
    const ledger = initial(1);
    let count = 0;
    while (reserve(ledger, kind, 1, share).ok) count++;
    return count;
  };
  const hard = (pool: keyof typeof cost) =>
    Math.floor(
      Math.min(
        ...Object.entries(cost[pool])
          .filter(([, amount]) => amount > 0)
          .map(
            ([key, amount]) =>
              capacity(pool, share)[key as keyof typeof cost.rooms] / amount,
          ),
      ),
    );
  const rooms = fill("link"),
    first = fill("first"),
    leases = fill("renew");
  return {
    share,
    roomsHard: hard("rooms"),
    leasesHard: hard("relay"),
    rooms,
    code: fill("code"),
    first,
    leases,
    matches2p: Math.min(rooms, first),
    matches4pSerial: Math.min(
      rooms,
      Math.ceil(first / 2),
      Math.floor(leases / 2),
    ),
    matches4pBest: Math.min(rooms, first, Math.floor(leases / 2)),
  };
}
const projections = [0, 0.25, 0.5, 1].map(model);
console.table(projections);
await writeFile(
  "results/model.json",
  JSON.stringify({ cost, projections }, null, 2) + "\n",
);
