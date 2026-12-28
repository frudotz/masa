import { budgetOf } from './env';
import type { Env } from './env';
import { dayOf } from './ledger';
import type { Denied } from './ledger';
import { HTTP_BODY_BYTES } from './limits';
import { isCreate, isJoin, isKnock, isResume, PROTOCOL } from './messages';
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
};

/** `quota` always says when to try again. Every refusal by a room looks the same. */
const failure = (failed: Failed): object =>
  'resetAt' in failed
    ? { error: 'quota', reason: failed.reason, resetAt: failed.resetAt }
    : { error: failed.reason };

function allowed(origin: string | null, url: URL, env: Env): origin is string {
  return (
    origin !== null &&
    (origin === url.origin || env.ALLOWED_ORIGINS.split(',').includes(origin))
  );
}

/** For the platform's rate limiter only, and never stored. IPv6 is cut to /64. */
function clientKey(request: Request): Promise<string> {
  const address = request.headers.get('CF-Connecting-IP') ?? '';
  const network = address.includes(':')
    ? address.split(':').slice(0, 4).join(':')
    : address;
  const { pathname } = new URL(request.url);
  return sha256(`${dayOf(Date.now())} ${pathname} ${network}`);
}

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
    return env.ROOMS.getByName(room).create(room, input);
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
    // An unknown code takes the same way as a known one and gets the same answer.
    const room = await budgetOf(env).resolve(await sha256(code));
    return env.ROOMS.getByName(room ?? 'unknown').knock(code, guest);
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
