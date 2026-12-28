/* The address of the room service comes from the build and nowhere else. This file also runs in
   `vite.config.ts`, so it uses nothing but `URL`. */

const loopback = ['localhost', '127.0.0.1', '[::1]'];

/** An https origin, or a loopback one for the local lab. Null for anything else. */
export function roomService(raw: string | undefined): string | null {
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const local = url.protocol === 'http:' && loopback.includes(url.hostname);
  if (url.protocol !== 'https:' && !local) return null;
  // A bare origin only: no credentials, path, query or fragment.
  if (raw !== url.origin && raw !== url.origin + '/') return null;
  // A CSP source must not be able to widen itself.
  if (!/^[a-z0-9.:[\]-]+$/.test(url.host)) return null;
  return url.origin;
}

/** Everything comes from this site itself, except the room service of this build. */
export function contentSecurityPolicy(service: string | null): string {
  const rooms = service ? ` ${service} ${service.replace(/^http/, 'ws')}` : '';
  return [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "font-src 'self'",
    "img-src 'self'",
    `connect-src 'self'${rooms}`,
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
}
