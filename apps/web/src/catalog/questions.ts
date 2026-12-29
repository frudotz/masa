import type { GameOption, Options, OptionValue } from '@masa/game-sdk';
import type { MessageKey } from '@masa/i18n';
import type { backgammonOptions } from '@masa/game-backgammon/options';
import type { batakOptions } from '@masa/game-batak/options';
import type { colorCardsOptions } from '@masa/game-color-cards/options';
import type { fleetOptions } from '@masa/game-fleet/options';
import type { okeyOptions } from '@masa/game-okey/options';
import type { okey101Options } from '@masa/game-okey-101/options';
import type { pistiOptions } from '@masa/game-pisti/options';
import type { raceOptions } from '@masa/game-race-board/options';

/* Only the types come from the games, so the first page loads none of their code. The compiler sees to
   it that the values here are the declared ones. */
type Batak = typeof batakOptions;

export interface RuleAnswer {
  readonly label: MessageKey;
  /** The rule by itself, where the answer says nothing without its question. */
  readonly rule?: MessageKey;
  /** What it means at the table, for somebody who does not know the word. */
  readonly hint?: MessageKey;
}
/** An option of the rules in everyday words. See docs/rules/OPTIONS.md. */
export interface RuleQuestion {
  readonly option: GameOption;
  readonly ask: MessageKey;
  readonly answers: Readonly<Record<string, RuleAnswer>>;
}

const ask = <O extends GameOption>(
  option: O,
  ask: MessageKey,
  answers: Readonly<Record<O['values'][number], RuleAnswer>>,
): RuleQuestion => ({ option, ask, answers });

export const batakQuestions: readonly RuleQuestion[] = [
  ask<Batak[0]>(
    { id: 'form', values: ['auction', 'pairs', 'spades'], default: 'auction' },
    'batakFormAsk',
    {
      auction: { label: 'batakFormAuction', hint: 'batakFormAuctionHint' },
      pairs: { label: 'batakFormPairs', hint: 'batakFormPairsHint' },
      spades: { label: 'batakFormSpades', hint: 'batakFormSpadesHint' },
    },
  ),
  ask<Batak[1]>(
    { id: 'hands', values: [11, 5], default: 11 },
    'batakHandsAsk',
    {
      11: { label: 'batakHands11' },
      5: { label: 'batakHands5' },
    },
  ),
];

export const backgammonQuestions: readonly RuleQuestion[] = [
  ask<(typeof backgammonOptions)[0]>(
    { id: 'target', values: [1, 3, 5], default: 1 },
    'tavlaTargetAsk',
    {
      1: { label: 'tavlaTarget1' },
      3: { label: 'tavlaTarget3' },
      5: { label: 'tavlaTarget5' },
    },
  ),
  ask<(typeof backgammonOptions)[1]>(
    { id: 'mars', values: [2, 3], default: 2 },
    'tavlaMarsAsk',
    {
      2: { label: 'ruleNo', rule: 'tavlaMars2Rule', hint: 'tavlaMars2Hint' },
      3: { label: 'ruleYes', rule: 'tavlaMars3Rule', hint: 'tavlaMars3Hint' },
    },
  ),
];

export const colorCardsQuestions: readonly RuleQuestion[] = [
  ask<(typeof colorCardsOptions)[0]>(
    { id: 'stack', values: ['no', 'yes'], default: 'no' },
    'cardsStackAsk',
    {
      no: { label: 'ruleNo', rule: 'cardsStackNo' },
      yes: { label: 'ruleYes', rule: 'cardsStackYes', hint: 'cardsStackHint' },
    },
  ),
];
export const fleetQuestions: readonly RuleQuestion[] = [
  ask<(typeof fleetOptions)[0]>(
    { id: 'hit', values: ['pass', 'again'], default: 'pass' },
    'fleetHitAsk',
    {
      pass: { label: 'ruleNo', rule: 'fleetHitPassRule' },
      again: { label: 'ruleYes', rule: 'fleetHitAgainRule' },
    },
  ),
];
export const raceQuestions: readonly RuleQuestion[] = [
  ask<(typeof raceOptions)[0]>(
    { id: 'tries', values: [3, 1], default: 3 },
    'raceTriesAsk',
    {
      3: { label: 'raceTries3', rule: 'raceTries3Rule' },
      1: {
        label: 'raceTries1',
        rule: 'raceTries1Rule',
        hint: 'raceTries1Hint',
      },
    },
  ),
  ask<(typeof raceOptions)[1]>(
    { id: 'hit', values: ['pass', 'again'], default: 'pass' },
    'raceHitAsk',
    {
      pass: { label: 'ruleNo', rule: 'raceHitPassRule' },
      again: { label: 'ruleYes', rule: 'raceHitAgainRule' },
    },
  ),
  ask<(typeof raceOptions)[2]>(
    { id: 'block', values: ['no', 'yes'], default: 'no' },
    'raceBlockAsk',
    {
      no: { label: 'ruleNo', rule: 'raceBlockNoRule' },
      yes: {
        label: 'ruleYes',
        rule: 'raceBlockYesRule',
        hint: 'raceBlockHint',
      },
    },
  ),
];
export const okeyQuestions: readonly RuleQuestion[] = [
  ask<(typeof okeyOptions)[0]>(
    { id: 'points', values: [20, 10], default: 20 },
    'okeyPointsAsk',
    {
      20: { label: 'okeyPoints20' },
      10: { label: 'okeyPoints10', hint: 'okeyPoints10Hint' },
    },
  ),
  ask<(typeof okeyOptions)[1]>(
    { id: 'colour', values: ['no', 'yes'], default: 'no' },
    'okeyColourAsk',
    {
      no: { label: 'ruleNo', rule: 'okeyColourNo' },
      yes: { label: 'ruleYes', rule: 'okeyColourYes', hint: 'okeyColourHint' },
    },
  ),
];
export const okey101Questions: readonly RuleQuestion[] = [
  ask<(typeof okey101Options)[0]>(
    { id: 'form', values: ['solo', 'pairs'], default: 'solo' },
    'okey101FormAsk',
    {
      solo: { label: 'okey101FormSolo', hint: 'okey101FormSoloHint' },
      pairs: { label: 'okey101FormPairs', hint: 'okey101FormPairsHint' },
    },
  ),
  ask<(typeof okey101Options)[1]>(
    { id: 'hands', values: [9, 5, 3], default: 9 },
    'okey101HandsAsk',
    {
      9: { label: 'okey101Hands9' },
      5: { label: 'okey101Hands5' },
      3: { label: 'okey101Hands3' },
    },
  ),
  ask<(typeof okey101Options)[2]>(
    { id: 'rising', values: ['no', 'yes'], default: 'no' },
    'okey101RisingAsk',
    {
      no: { label: 'ruleNo', rule: 'okey101RisingNo' },
      yes: {
        label: 'ruleYes',
        rule: 'okey101RisingYes',
        hint: 'okey101RisingHint',
      },
    },
  ),
];
export const pistiQuestions: readonly RuleQuestion[] = [
  ask<(typeof pistiOptions)[0]>(
    { id: 'target', values: [101, 151], default: 101 },
    'pistiTargetAsk',
    {
      101: { label: 'pistiTarget101', rule: 'pistiTarget101Rule' },
      151: {
        label: 'pistiTarget151',
        rule: 'pistiTarget151Rule',
        hint: 'pistiTarget151Hint',
      },
    },
  ),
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
    .flatMap((question) => {
      const answer = answerOf(question, rules);
      return answer ? (answer.rule ?? answer.label) : [];
    })
    .map(t)
    .join(', ');
export const rulesHints = (
  questions: readonly RuleQuestion[] = [],
  rules: Options,
): readonly MessageKey[] =>
  questions.flatMap((question) => answerOf(question, rules)?.hint ?? []);
