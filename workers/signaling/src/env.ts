import type { Budget } from './budget';
import type { Room } from './room';

export interface Env {
  readonly ROOMS: DurableObjectNamespace<Room>;
  readonly BUDGET: DurableObjectNamespace<Budget>;
  readonly CREATE_RATE: RateLimit;
  readonly ENTER_RATE: RateLimit;
  /** Part of the free daily quota this project may plan with, above 0 and up to 1. */
  readonly ACCOUNT_SHARE: string;
  /** Comma-separated origins besides the Worker's own. */
  readonly ALLOWED_ORIGINS: string;
  /** Kill switch: the relay runs only when this is exactly "on". */
  readonly RELAY: string;
}

export const budgetOf = (env: Env) => env.BUDGET.getByName('account');
