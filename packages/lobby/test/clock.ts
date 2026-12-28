import type { Clock } from '../src/index';

export class FakeClock implements Clock {
  private time = 1_000_000;
  private timers: { due: number; work: () => void }[] = [];
  now = () => this.time;
  after(ms: number, work: () => void) {
    const timer = { due: this.time + ms, work };
    this.timers.push(timer);
    return () => {
      this.timers = this.timers.filter((item) => item !== timer);
    };
  }
  advance(ms: number): void {
    const end = this.time + ms;
    for (;;) {
      const [next] = this.timers.sort((a, b) => a.due - b.due);
      if (!next || next.due > end) break;
      this.timers.shift();
      this.time = Math.max(this.time, next.due);
      next.work();
    }
    this.time = end;
  }
}

/** Exclusive locks of one browser profile, shared by its tabs. */
export class Locks {
  private readonly tails = new Map<string, Promise<unknown>>();
  /** Requests that wait for another holder. */
  waiting = 0;
  private readonly held = new Map<string, number>();
  request = (async (name: string, work: () => Promise<unknown>) => {
    const held = this.held.get(name) ?? 0;
    this.held.set(name, held + 1);
    if (held > 0) this.waiting++;
    const next = (this.tails.get(name) ?? Promise.resolve())
      .then(() => {
        if (held > 0) this.waiting--;
        return work();
      })
      .finally(() => this.held.set(name, this.held.get(name)! - 1));
    this.tails.set(
      name,
      next.catch(() => undefined),
    );
    return next;
  }) as LockManager['request'];
}

/** Real time, but waits of a second and more end at once when a test asks for it. */
export class TestClock implements Clock {
  private readonly timers = new Set<{ ms: number; work: () => void }>();
  private offset = 0;
  now = () => Date.now() + this.offset;
  after(ms: number, work: () => void) {
    const timer = { ms, work };
    this.timers.add(timer);
    const handle = setTimeout(() => {
      if (this.timers.delete(timer)) work();
    }, ms);
    return () => {
      this.timers.delete(timer);
      clearTimeout(handle);
    };
  }
  skip(ms: number): void {
    this.offset += ms;
    for (const timer of [...this.timers])
      if (timer.ms <= ms && this.timers.delete(timer)) timer.work();
  }
}
