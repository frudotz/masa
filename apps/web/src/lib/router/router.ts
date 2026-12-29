import { get, writable } from 'svelte/store';
import { getGameById } from '../../catalog/games';
import { buildInviteFragmentUrl, parseInviteFragment } from './invite';

export type ErrorScreenKind =
  | 'room-not-found'
  | 'room-full'
  | 'version-mismatch'
  | 'connection-failed'
  | 'host-lost'
  | 'quota-exhausted'
  | 'offline'
  | 'not-found';

export type AppRoute =
  | { readonly screen: 'catalogue' }
  | {
      readonly screen: 'lobby';
      readonly code: string;
      readonly preJoin: boolean;
      readonly invitedGameId: string | null;
    }
  | { readonly screen: 'setup'; readonly gameId: string }
  | {
      readonly screen: 'table';
      readonly gameId: string;
      /** Set for a match in a room: a reload takes the seat in it again. */
      readonly room: string | null;
    }
  | { readonly screen: 'result' }
  | { readonly screen: 'settings' }
  | { readonly screen: 'about' }
  | { readonly screen: 'rules'; readonly gameId: string | null }
  | { readonly screen: 'error'; readonly kind: ErrorScreenKind };

export interface RouterState {
  readonly current: AppRoute;
  readonly inviteFragmentCleared: boolean;
}

const KNOWN_ERRORS = new Set<ErrorScreenKind>([
  'room-not-found',
  'room-full',
  'version-mismatch',
  'connection-failed',
  'host-lost',
  'quota-exhausted',
  'offline',
  'not-found',
]);

function normalizeBase(rawBase: string | undefined): string {
  if (!rawBase || rawBase === '/') return '/';
  const withLeading = rawBase.startsWith('/') ? rawBase : `/${rawBase}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

function stripBase(pathname: string, base: string): string {
  if (base === '/') return pathname || '/';
  const noTrailing = base.slice(0, -1);
  if (pathname === noTrailing || pathname === base) return '/';
  if (pathname.startsWith(base)) {
    return `/${pathname.slice(base.length)}`;
  }
  return pathname || '/';
}

function parseAppPath(path: string, search: string): AppRoute {
  const clean = path.replace(/\/+$/, '') || '/';
  if (clean === '/' || clean === '/index.html') {
    return { screen: 'catalogue' };
  }
  if (clean === '/settings') {
    return { screen: 'settings' };
  }
  if (clean === '/about' || clean === '/legal') {
    return { screen: 'about' };
  }
  if (clean === '/result') {
    return { screen: 'result' };
  }

  const roomMatch = /^\/room\/([A-Za-z0-9_-]{4,24})$/.exec(clean);
  if (roomMatch?.[1]) {
    const params = new URLSearchParams(search);
    const preJoin = params.get('join') === '1';
    const invitedGameId = params.get('game');
    return {
      screen: 'lobby',
      code: roomMatch[1].toUpperCase(),
      preJoin,
      invitedGameId,
    };
  }

  // A mistyped game must not open another one.
  const game = /^\/(?:play|table|rules)\/([^/]+)$/.exec(clean)?.[1];
  if (game && !getGameById(game)) return { screen: 'error', kind: 'not-found' };

  const setupMatch = /^\/play\/([a-z0-9-]+)$/.exec(clean);
  if (setupMatch?.[1]) {
    return { screen: 'setup', gameId: setupMatch[1] };
  }

  const tableMatch = /^\/table\/([a-z0-9-]+)$/.exec(clean);
  if (tableMatch?.[1]) {
    const room = new URLSearchParams(search).get('room');
    return {
      screen: 'table',
      gameId: tableMatch[1],
      room: room && /^[A-Z0-9]{4,24}$/.test(room) ? room : null,
    };
  }

  const rulesMatch = /^\/rules(?:\/([a-z0-9-]+))?$/.exec(clean);
  if (rulesMatch) {
    return { screen: 'rules', gameId: rulesMatch[1] ?? null };
  }

  const errorMatch = /^\/error\/([a-z-]+)$/.exec(clean);
  if (errorMatch?.[1]) {
    const candidate = errorMatch[1] as ErrorScreenKind;
    return {
      screen: 'error',
      kind: KNOWN_ERRORS.has(candidate) ? candidate : 'not-found',
    };
  }

  return { screen: 'error', kind: 'not-found' };
}

const base = normalizeBase(import.meta.env.BASE_URL);
const internalRouter = writable<RouterState>({
  current: { screen: 'catalogue' },
  inviteFragmentCleared: false,
});

// Kept strictly in private module closure memory, never persisted or logged.
let pendingInviteSecret: string | null = null;
let pendingInviteRoomId: string | null = null;

function href(appPath: string): string {
  const normalized = appPath.startsWith('/') ? appPath : `/${appPath}`;
  if (base === '/') return normalized;
  return normalized === '/' ? base : `${base}${normalized.slice(1)}`;
}

function syncFromLocation(): void {
  if (typeof window === 'undefined') return;
  const appPath = stripBase(window.location.pathname, base);
  const cleanPath = appPath.replace(/\/+$/, '') || '/';

  if (cleanPath === '/j') {
    const parsed = parseInviteFragment(window.location.hash);
    if (parsed) {
      pendingInviteSecret = parsed.secret;
      pendingInviteRoomId = parsed.roomId;
      const cleanUrl = href(`/room/${parsed.roomId}`);
      // Strip the fragment immediately from the address bar (ADR-0001 / ADR-0004).
      window.history.replaceState(null, '', cleanUrl);
      internalRouter.set({
        current: {
          screen: 'lobby',
          code: parsed.roomId,
          preJoin: true,
          invitedGameId: parsed.gameId,
        },
        inviteFragmentCleared: true,
      });
      return;
    }

    if (window.location.hash) {
      window.history.replaceState(null, '', href('/error/room-not-found'));
    }
    internalRouter.update((prev) => ({
      ...prev,
      current: { screen: 'error', kind: 'room-not-found' },
    }));
    return;
  }

  let cleared = get(internalRouter).inviteFragmentCleared;
  if (window.location.hash && window.location.hash !== '#main') {
    const parsed = parseInviteFragment(window.location.hash);
    if (parsed) {
      pendingInviteSecret = parsed.secret;
      pendingInviteRoomId = parsed.roomId;
      cleared = true;
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${window.location.search}`,
      );
    }
  }

  internalRouter.set({
    current: parseAppPath(appPath, window.location.search),
    inviteFragmentCleared: cleared,
  });
}

if (typeof window !== 'undefined') {
  syncFromLocation();
  window.addEventListener('popstate', syncFromLocation);
}

export const router = {
  base,
  subscribe: internalRouter.subscribe,
  href,
  buildInviteUrl(roomId: string, secret: string, gameId?: string): string {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return buildInviteFragmentUrl({
      origin,
      basePath: base,
      roomId,
      secret,
      ...(gameId !== undefined ? { gameId } : {}),
    });
  },
  navigate(appPath: string): void {
    if (typeof window === 'undefined') return;
    window.history.pushState(null, '', href(appPath));
    syncFromLocation();
  },
  consumeInviteSecret(roomId: string): string | null {
    if (
      pendingInviteSecret !== null &&
      pendingInviteRoomId === roomId.toUpperCase()
    ) {
      const secret = pendingInviteSecret;
      pendingInviteSecret = null;
      pendingInviteRoomId = null;
      return secret;
    }
    return null;
  },
  hasPendingInvite(roomId: string): boolean {
    return (
      pendingInviteSecret !== null &&
      pendingInviteRoomId === roomId.toUpperCase()
    );
  },
};
