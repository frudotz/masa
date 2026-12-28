export { ManualError } from './link';
export type { ManualErrorCode, ManualLinkState } from './link';
export { ManualSession } from './session';
export type { ManualOptions, ManualSnapshot } from './session';

/** Default Firefox did not pass the delayed-answer gate in ADR-0008. */
export const MANUAL_EXPERIMENTAL = true;
