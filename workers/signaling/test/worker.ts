/** Test build of the product Worker: a movable clock, counters and faults. Never deployed. */
import worker, { Budget as RealBudget, Room as RealRoom } from '../src/index';
import type { Env } from '../src/env';

const zero = () => ({
  worker: 0,
  requests: 0,
  messages: 0,
  alarms: 0,
  rows: 0,
  budgetRequests: 0,
  budgetRows: 0,
  boots: 0,
});
const lab = {
  offset: 0,
  budgetDown: false,
  roomsDown: false,
  writesFail: false,
};
let counts = zero();
const cursors: { cursor: SqlStorageCursor<never>; budget: boolean }[] = [];

function settle(): void {
  for (const { cursor, budget } of cursors.splice(0))
    counts[budget ? 'budgetRows' : 'rows'] += cursor.rowsWritten;
}

function meter(ctx: DurableObjectState, budget: boolean): DurableObjectState {
  const { sql } = ctx.storage;
  const exec = sql.exec.bind(sql);
  Object.defineProperty(sql, 'exec', {
    value: (query: string, ...values: SqlStorageValue[]) => {
      if (lab.writesFail && !query.startsWith('SELECT'))
        throw new Error('Exceeded allowed rows written');
      const cursor = exec(query, ...values);
      cursors.push({ cursor: cursor as never, budget });
      return cursor;
    },
  });
  const setAlarm = ctx.storage.setAlarm.bind(ctx.storage);
  Object.defineProperty(ctx.storage, 'setAlarm', {
    value: (time: number) => {
      counts.rows++;
      return setAlarm(time);
    },
  });
  counts.boots++;
  return ctx;
}

type Method = (...values: unknown[]) => unknown;
function count(target: object, names: string[], add: () => void): void {
  const methods = target as Record<string, Method>;
  for (const name of names) {
    const original = methods[name]!;
    methods[name] = function (this: unknown, ...values) {
      add();
      return original.apply(this, values);
    };
  }
}
count(
  RealRoom.prototype,
  ['create', 'join', 'knock', 'resume', 'fetch'],
  () => {
    counts.requests++;
    if (lab.roomsDown) throw new Error('Exceeded free tier limits');
  },
);
count(RealRoom.prototype, ['webSocketMessage'], () => counts.messages++);
count(RealRoom.prototype, ['alarm'], () => counts.alarms++);
count(RealBudget.prototype, ['reserve', 'resolve', 'replaceCode'], () => {
  counts.budgetRequests++;
  if (lab.budgetDown) throw new Error('Budget object is down');
});

const table = (ctx: DurableObjectState, name: string) =>
  ctx.storage.sql
    .exec('SELECT 1 FROM sqlite_master WHERE name = ?', name)
    .toArray().length > 0
    ? ctx.storage.sql
        .exec(`SELECT * FROM ${name}`)
        .toArray()
        .map((row) => String(row['body'] ?? JSON.stringify(row)))
    : [];

export class Room extends RealRoom {
  constructor(ctx: DurableObjectState, env: Env) {
    super(meter(ctx, false), env);
  }
  protected override now(): number {
    return Date.now() + lab.offset;
  }
  async inspect() {
    return {
      rows: table(this.ctx, 'room'),
      attachments: this.ctx
        .getWebSockets()
        .map((socket) => JSON.stringify(socket.deserializeAttachment())),
      alarm: await this.ctx.storage.getAlarm(),
    };
  }
  fireAlarm(): Promise<void> {
    counts.rows--; // Called by the test, not by the product.
    return this.ctx.storage.setAlarm(Date.now());
  }
}

export class Budget extends RealBudget {
  constructor(ctx: DurableObjectState, env: Env) {
    super(meter(ctx, true), env);
  }
  protected override now(): number {
    return Date.now() + lab.offset;
  }
  inspect() {
    return { rows: table(this.ctx, 'ledger'), codes: table(this.ctx, 'codes') };
  }
  write(body: string | null): void {
    const { sql } = this.ctx.storage;
    if (body === null) sql.exec('DELETE FROM ledger');
    else sql.exec('INSERT OR REPLACE INTO ledger VALUES (1, ?)', body);
  }
}

type LabEnv = Omit<Env, 'ROOMS' | 'BUDGET'> & {
  readonly ROOMS: DurableObjectNamespace<Room>;
  readonly BUDGET: DurableObjectNamespace<Budget>;
};

export default {
  async fetch(
    request: Request<unknown, IncomingRequestCfProperties>,
    env: LabEnv,
  ): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith('/lab/')) {
      counts.worker++;
      return worker.fetch(request, env as unknown as Env);
    }
    const input = await request.json<{
      room?: string;
      set?: Partial<typeof lab>;
      body?: string | null;
    }>();
    switch (pathname) {
      case '/lab/set':
        Object.assign(lab, input.set);
        return Response.json(lab);
      case '/lab/counts': {
        settle();
        const now = counts;
        counts = zero();
        return Response.json(now);
      }
      case '/lab/room':
        return Response.json(await env.ROOMS.getByName(input.room!).inspect());
      case '/lab/alarm':
        await env.ROOMS.getByName(input.room!).fireAlarm();
        return Response.json(null);
      case '/lab/budget':
        return Response.json(await env.BUDGET.getByName('account').inspect());
      default:
        await env.BUDGET.getByName('account').write(input.body ?? null);
        return Response.json(null);
    }
  },
};
