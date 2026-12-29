import type { ActResult, TableEvent } from './types';

/** One moment of a running match, as one viewer sees it. */
export interface MatchFrame {
  readonly view: unknown;
  readonly seat: number | null;
  readonly events: readonly TableEvent<unknown>[];
  readonly busy: boolean;
  /** Every event of the match, if the runtime keeps them. */
  readonly past?: readonly unknown[];
}

/**
 * Where a table gets its match from. `local/` runs one on this device; the online runtime (P-06)
 * gives the same four things.
 */
export interface MatchFeed {
  /** Calls back at once and then after every change. */
  subscribe(listener: (frame: MatchFrame) => void): () => void;
  act(intent: unknown): Promise<ActResult>;
  /** The table has shown everything up to this revision. */
  shown(revision: number): void;
  stop(): void;
}
