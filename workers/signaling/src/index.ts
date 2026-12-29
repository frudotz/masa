import { budgetOf } from './env';
import type { Env } from './env';
import { dayOf } from './ledger';
import type { Denied } from './ledger';
import { HTTP_BODY_BYTES } from './limits';
import { isCreate, isJoin, isKnock, isResume, PROTOCOL } from './messages';
import { groupOf, networkOf } from './network';
import type { Refused, TooOften } from './room';
import { randomBase32, sha256 } from './secrets';

export { Budget } from './budget';
export { Room } from './room';

const HEALTH = '/v1/health';
const SOCKET = '/v1/socket';
const TICKET = new RegExp(`^${PROTOCOL}, ?([A-Z2-7]{24})\\.[A-Za-z0-9_-]{22}$`);
const malformed = { ok: false, reason: 'format' } as const;
type Failed = Refused | TooOften | Denied | typeof malformed;
type Outcome = { readonly ok: true } | Failed;

const STATUS: Readonly<Record<Failed['reason'], number>> = {
  format: 400,
  refused: 403,
  rate: 429,
  daily: 503,
  unknown: 503,
  room: 503,
  seat: 503,
};

/** `quota` always says when to try again. Every refusal by a room looks the same. */
const failure = (failed: Failed): object =>
  'resetAt' in failed
    ? { error: 'quota', reason: failed.reason, resetAt: failed.resetAt }
    : { error: failed.reason };

function allowed(origin: string | null, url: URL, env: Env): origin is string {
  return (
    origin !== null &&
    origin !== '' &&
    (origin === url.origin ||
      env.ALLOWED_ORIGINS.split(',').some((item) => item.trim() === origin))
  );
}

const addressOf = (request: Request): string =>
  request.headers.get('CF-Connecting-IP') ?? '';

/** For the platform's rate limiter only, and never stored. */
const clientKey = (request: Request): Promise<string> =>
  sha256(`${dayOf(Date.now())} ${networkOf(addressOf(request))}`);

async function limited(rate: RateLimit, request: Request): Promise<boolean> {
  return !(await rate.limit({ key: await clientKey(request) })).success;
}

async function body(request: Request): Promise<unknown> {
  const length = Number(request.headers.get('Content-Length') ?? Infinity);
  if (!(length <= HTTP_BODY_BYTES)) return null;
  try {
    return await request.json();
  } catch {
    return null;
  }
}

async function enter(
  path: string,
  request: Request,
  env: Env,
): Promise<Outcome> {
  const input = await body(request);
  const tooOften = { ok: false, reason: 'rate' } as const;

  if (path === '/v1/create' && isCreate(input)) {
    if (await limited(env.CREATE_RATE, request)) return tooOften;
    const room = randomBase32(24);
    const network = await groupOf(addressOf(request), dayOf(Date.now()));
    return env.ROOMS.getByName(room).create(room, input, network);
  }
  if (path === '/v1/resume' && isResume(input)) {
    if (await limited(env.ENTER_RATE, request)) return tooOften;
    return env.ROOMS.getByName(input.room).resume(input.current, input.next);
  }
  if (path === '/v1/join' && isJoin(input)) {
    if (await limited(env.ENTER_RATE, request)) return tooOften;
    const { room, secret, ...guest } = input;
    return env.ROOMS.getByName(room).join(secret, guest);
  }
  if (path === '/v1/join' && isKnock(input)) {
    if (await limited(env.ENTER_RATE, request)) return tooOften;
    const { code, ...guest } = input;
    // The answer is the same for a wrong code. Only its time may tell, and a code gives a knock.
    const room = await budgetOf(env).resolve(await sha256(code));
    if (room === null) return { ok: false, reason: 'refused' };
    return env.ROOMS.getByName(room).knock(code, guest);
  }
  return malformed;
}

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === HEALTH && request.method === 'GET')
      return Response.json({ ok: true, version: 1, relay: env.RELAY === 'on' });
    const origin = request.headers.get('Origin');
    if (!allowed(origin, url, env) || url.search !== '')
      return new Response(null, { status: 403 });
    if (url.pathname === SOCKET) {
      const room = TICKET.exec(
        request.headers.get('Sec-WebSocket-Protocol') ?? '',
      )?.[1];
      if (
        !room ||
        request.method !== 'GET' ||
        request.headers.get('Upgrade')?.toLowerCase() !== 'websocket'
      )
        return new Response(null, { status: 403 });
      try {
        if (await limited(env.ENTER_RATE, request))
          return new Response(null, { status: 429 });
        return await env.ROOMS.getByName(room).fetch(request);
      } catch {
        return new Response(null, { status: 503 });
      }
    }
    if (request.method !== 'POST') return new Response(null, { status: 404 });
    const headers = {
      'Access-Control-Allow-Origin': origin,
      'Cache-Control': 'no-store',
      Vary: 'Origin',
    };
    try {
      const outcome = await enter(url.pathname, request, env);
      if (!outcome.ok)
        return Response.json(failure(outcome), {
          status: STATUS[outcome.reason],
          headers,
        });
      const { ok, ...answer } = outcome;
      void ok;
      return Response.json(answer, { headers });
    } catch {
      // Also the state in which the provider's daily limit stops the objects.
      return Response.json({ error: 'unavailable' }, { status: 503, headers });
    }
  },
} satisfies ExportedHandler<Env>;
