import type { NoticeTone } from './tokens';

export interface ToastItem {
  readonly id: number;
  readonly message: string;
  readonly tone: NoticeTone;
}

export interface ToastController {
  getItems(): readonly ToastItem[];
  subscribe(listener: (items: readonly ToastItem[]) => void): () => void;
  push(message: string, tone?: NoticeTone, autoDismissMs?: number): number;
  dismiss(id: number): void;
  clear(): void;
}

const MAX_TOASTS = 4;

export function createToastController(): ToastController {
  let nextId = 1;
  let items: ToastItem[] = [];
  const listeners = new Set<(current: readonly ToastItem[]) => void>();
  const timers = new Map<number, ReturnType<typeof setTimeout>>();

  function notify(): void {
    const snapshot = [...items];
    for (const listener of listeners) {
      listener(snapshot);
    }
  }

  function dismiss(id: number): void {
    const timer = timers.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      timers.delete(id);
    }
    const next = items.filter((item) => item.id !== id);
    if (next.length !== items.length) {
      items = next;
      notify();
    }
  }

  function clear(): void {
    for (const timer of timers.values()) {
      clearTimeout(timer);
    }
    timers.clear();
    if (items.length > 0) {
      items = [];
      notify();
    }
  }

  function push(
    message: string,
    tone: NoticeTone = 'info',
    autoDismissMs = 5500,
  ): number {
    const id = nextId++;
    items = [...items.slice(-(MAX_TOASTS - 1)), { id, message, tone }];
    notify();

    if (autoDismissMs > 0) {
      const timer = setTimeout(() => {
        timers.delete(id);
        dismiss(id);
      }, autoDismissMs);
      timers.set(id, timer);
    }
    return id;
  }

  function subscribe(
    listener: (current: readonly ToastItem[]) => void,
  ): () => void {
    listeners.add(listener);
    listener([...items]);
    return () => {
      listeners.delete(listener);
    };
  }

  return {
    getItems: () => [...items],
    subscribe,
    push,
    dismiss,
    clear,
  };
}
