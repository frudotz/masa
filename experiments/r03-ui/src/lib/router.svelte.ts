export type RoutingMode = 'history' | 'hash';

export type Route =
  | { readonly screen: 'catalogue' }
  | { readonly screen: 'lobby'; readonly code: string }
  | { readonly screen: 'game'; readonly gameId: string; readonly roomCode: string | null; readonly mode: string }
  | { readonly screen: 'settings' }
  | { readonly screen: 'not-found'; readonly rawPath: string };

export interface ConsumedCapability {
  readonly consumed: boolean;
  readonly forRoute: string | null;
  readonly byteLength: number;
}

function normalizeBase(rawBase: string | undefined): string {
  if (!rawBase || rawBase === '/') return '/';
  const withLeading = rawBase.startsWith('/') ? rawBase : `/${rawBase}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

function stripBase(pathname: string, base: string): string {
  if (base === '/') return pathname || '/';
  const baseNoSlash = base.slice(0, -1);
  if (pathname === baseNoSlash || pathname === base) return '/';
  if (pathname.startsWith(base)) {
    return `/${pathname.slice(base.length)}`;
  }
  return pathname || '/';
}

function parseRoute(path: string, search: string): Route {
  const cleanPath = path.replace(/\/+$/, '') || '/';
  if (cleanPath === '/' || cleanPath === '/index.html') {
    return { screen: 'catalogue' };
  }
  if (cleanPath === '/settings') {
    return { screen: 'settings' };
  }
  const roomMatch = /^\/room\/([A-Za-z0-9_-]{2,16})$/.exec(cleanPath);
  if (roomMatch && roomMatch[1]) {
    return { screen: 'lobby', code: roomMatch[1].toUpperCase() };
  }
  const playMatch = /^\/play\/([a-z0-9-]+)$/.exec(cleanPath);
  if (playMatch && playMatch[1]) {
    const params = new URLSearchParams(search);
    const room = params.get('room');
    const mode = params.get('mode') ?? 'local';
    return {
      screen: 'game',
      gameId: playMatch[1],
      roomCode: room ? room.toUpperCase() : null,
      mode
    };
  }
  return { screen: 'not-found', rawPath: cleanPath };
}

function extractHistoryCapability(hash: string): { cap: string | null; remainingHash: string } {
  if (!hash || hash === '#') return { cap: null, remainingHash: '' };
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  const params = new URLSearchParams(raw);
  const cap = params.get('cap');
  if (!cap) return { cap: null, remainingHash: hash };
  params.delete('cap');
  const rest = params.toString();
  return { cap, remainingHash: rest ? `#${rest}` : '' };
}

function parseHashRouteAndCapability(rawHash: string): {
  path: string;
  search: string;
  cap: string | null;
  cleanHash: string;
} {
  let body = rawHash.startsWith('#') ? rawHash.slice(1) : rawHash;
  if (!body) {
    return { path: '/', search: '', cap: null, cleanHash: '#/' };
  }

  let cap: string | null = null;

  // Handle secondary fragment conflict format: #/room/ABCD#cap=...
  const secondHashIndex = body.indexOf('#');
  if (secondHashIndex !== -1) {
    const trailing = body.slice(secondHashIndex + 1);
    const trailingParams = new URLSearchParams(trailing);
    const trailingCap = trailingParams.get('cap');
    if (trailingCap) {
      cap = trailingCap;
      body = body.slice(0, secondHashIndex);
    }
  }

  // Handle sub-query format inside hash: #/room/ABCD?cap=...
  const qIndex = body.indexOf('?');
  let path = qIndex === -1 ? body : body.slice(0, qIndex);
  let search = qIndex === -1 ? '' : body.slice(qIndex + 1);

  if (!path.startsWith('/')) {
    path = `/${path}`;
  }

  if (search) {
    const params = new URLSearchParams(search);
    const queryCap = params.get('cap');
    if (queryCap) {
      cap = queryCap;
      params.delete('cap');
      search = params.toString();
    }
  }

  const cleanHash = `#${path}${search ? `?${search}` : ''}`;
  return { path, search: search ? `?${search}` : '', cap, cleanHash };
}

class Router {
  readonly base: string = normalizeBase(import.meta.env.BASE_URL);
  readonly mode: RoutingMode =
    import.meta.env.VITE_ROUTING_MODE === 'hash' ? 'hash' : 'history';

  current = $state<Route>({ screen: 'catalogue' });
  capability = $state<ConsumedCapability>({
    consumed: false,
    forRoute: null,
    byteLength: 0
  });

  // Kept strictly in memory, never logged or persisted to storage.
  #ephemeralCap: string | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      this.syncFromLocation();
      window.addEventListener('popstate', () => this.syncFromLocation());
      window.addEventListener('hashchange', () => this.syncFromLocation());
    }
  }

  hasEphemeralCapability(): boolean {
    return this.#ephemeralCap !== null;
  }

  private syncFromLocation(): void {
    if (this.mode === 'hash') {
      const parsed = parseHashRouteAndCapability(window.location.hash);
      if (parsed.cap) {
        this.#ephemeralCap = parsed.cap;
        this.capability = {
          consumed: true,
          forRoute: parsed.path,
          byteLength: parsed.cap.length
        };
        const cleanUrl = `${window.location.pathname}${window.location.search}${parsed.cleanHash}`;
        window.history.replaceState(window.history.state, '', cleanUrl);
      }
      this.current = parseRoute(parsed.path, parsed.search);
      return;
    }

    const appPath = stripBase(window.location.pathname, this.base);
    const extracted = extractHistoryCapability(window.location.hash);
    if (extracted.cap) {
      this.#ephemeralCap = extracted.cap;
      this.capability = {
        consumed: true,
        forRoute: appPath,
        byteLength: extracted.cap.length
      };
      const cleanUrl = `${window.location.pathname}${window.location.search}${extracted.remainingHash}`;
      window.history.replaceState(window.history.state, '', cleanUrl);
    }
    this.current = parseRoute(appPath, window.location.search);
  }

  href(appPath: string): string {
    const normalized = appPath.startsWith('/') ? appPath : `/${appPath}`;
    if (this.mode === 'hash') {
      return `${this.base}#${normalized}`;
    }
    if (this.base === '/') {
      return normalized;
    }
    return normalized === '/' ? this.base : `${this.base}${normalized.slice(1)}`;
  }

  inviteUrl(roomCode: string, demoCapToken: string): string {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const routePath = `/room/${roomCode}`;
    if (this.mode === 'hash') {
      // Hash mode conflict: '#' is already occupied by the route, so capability must be embedded inside the hash.
      return `${origin}${this.base}#${routePath}?cap=${encodeURIComponent(demoCapToken)}`;
    }
    return `${origin}${this.href(routePath)}#cap=${encodeURIComponent(demoCapToken)}`;
  }

  navigate(appPath: string): void {
    const target = this.href(appPath);
    if (typeof window === 'undefined') return;
    if (this.mode === 'hash') {
      window.history.pushState(null, '', target);
      this.syncFromLocation();
      return;
    }
    window.history.pushState(null, '', target);
    this.syncFromLocation();
  }
}

export const router = new Router();
