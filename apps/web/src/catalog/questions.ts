import type { GameOption, Options, OptionValue } from '@masa/game-sdk';
import type { MessageKey } from '@masa/i18n';
import { batakOptions } from '@masa/game-batak/options';

export interface RuleAnswer {
  readonly label: MessageKey;
  /** What it means at the table, for somebody who does not know the word. */
  readonly hint?: MessageKey;
}
/** An option of the rules in everyday words. See docs/rules/OPTIONS.md. */
export interface RuleQuestion {
  readonly option: GameOption;
  readonly ask: MessageKey;
  readonly answers: Readonly<Record<string, RuleAnswer>>;
}

const ask = <const O extends GameOption>(
  option: O,
  ask: MessageKey,
  answers: Readonly<Record<O['values'][number], RuleAnswer>>,
): RuleQuestion => ({ option, ask, answers });

export const batakQuestions: readonly RuleQuestion[] = [
  ask(batakOptions[0], 'batakFormAsk', {
    auction: { label: 'batakFormAuction', hint: 'batakFormAuctionHint' },
    pairs: { label: 'batakFormPairs', hint: 'batakFormPairsHint' },
    spades: { label: 'batakFormSpades', hint: 'batakFormSpadesHint' },
  }),
  ask(batakOptions[1], 'batakHandsAsk', {
    11: { label: 'batakHands11' },
    5: { label: 'batakHands5' },
  }),
];

export const defaultRules = (
  questions: readonly RuleQuestion[] = [],
): Options =>
  Object.fromEntries(
    questions.map(({ option }) => [option.id, option.default]),
  );
const answerOf = ({ option, answers }: RuleQuestion, rules: Options) =>
  answers[String(rules[option.id] as OptionValue)];

type Translate = (key: MessageKey) => string;
/** "Eşli, 5 el", or nothing for a game without a choice. */
export const rulesInWords = (
  questions: readonly RuleQuestion[] = [],
  rules: Options,
  t: Translate,
): string =>
  questions
    .flatMap((question) => answerOf(question, rules)?.label ?? [])
    .map(t)
    .join(', ');
export const rulesHints = (
  questions: readonly RuleQuestion[] = [],
  rules: Options,
): readonly MessageKey[] =>
  questions.flatMap((question) => answerOf(question, rules)?.hint ?? []);
