export type SwStatus = 'unsupported' | 'registering' | 'active' | 'update-available';

class ServiceWorkerClient {
  status = $state<SwStatus>('unsupported');
  offline = $state<boolean>(false);
  updateAvailable = $state<boolean>(false);

  #registration: ServiceWorkerRegistration | null = null;
  #applyingUpdate = false;

  constructor() {
    if (typeof window === 'undefined') return;
    this.offline = !navigator.onLine;
    window.addEventListener('online', () => {
      this.offline = false;
    });
    window.addEventListener('offline', () => {
      this.offline = true;
    });

    if ('serviceWorker' in navigator) {
      this.status = 'registering';
      void this.register();
    }
  }

  private async register(): Promise<void> {
    try {
      const base = import.meta.env.BASE_URL || '/';
      const swUrl = `${base.endsWith('/') ? base : `${base}/`}sw.js`;
      const reg = await navigator.serviceWorker.register(swUrl, {
        scope: base.endsWith('/') ? base : `${base}/`
      });
      this.#registration = reg;

      if (reg.waiting && navigator.serviceWorker.controller) {
        this.updateAvailable = true;
        this.status = 'update-available';
      } else {
        this.status = 'active';
      }

      reg.addEventListener('updatefound', () => {
        const installing = reg.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            // Do NOT force reload; offer update on demand instead.
            this.updateAvailable = true;
            this.status = 'update-available';
          }
        });
      });

      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (this.#applyingUpdate) {
          window.location.reload();
        }
      });
    } catch {
      this.status = 'unsupported';
    }
  }

  async checkForUpdate(): Promise<void> {
    if (!this.#registration) return;
    try {
      await this.#registration.update();
      if (this.#registration.waiting && navigator.serviceWorker.controller) {
        this.updateAvailable = true;
        this.status = 'update-available';
      }
    } catch {
      // Offline or unreachable
    }
  }

  applyUpdate(): void {
    const waiting = this.#registration?.waiting;
    if (!waiting) return;
    this.#applyingUpdate = true;
    waiting.postMessage({ type: 'SKIP_WAITING' });
  }
}

export const swClient = new ServiceWorkerClient();
