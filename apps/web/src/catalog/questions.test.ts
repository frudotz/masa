import { batak } from '@masa/game-batak';
import { defaultsOf } from '@masa/game-sdk';
import { messages, type MessageKey } from '@masa/i18n';
import { describe, expect, it } from 'vitest';
import { GAME_CATALOG } from './games';
import { defaultRules, rulesHints, rulesInWords } from './questions';

describe('the questions before a game', () => {
  const asked = GAME_CATALOG.filter(({ questions }) => questions);

  it('ask Batak about everything its rules leave open, and other games nothing', () => {
    expect(asked.map(({ gameId }) => gameId)).toEqual(['batak']);
    const { questions } = asked[0]!;
    expect(questions!.map(({ option }) => option)).toEqual(
      batak.manifest.options,
    );
    expect(defaultRules(questions)).toEqual(defaultsOf(batak.manifest.options));
    expect(defaultRules()).toEqual({});
  });

  it('have words for every answer in both languages', () => {
    for (const { questions } of asked)
      for (const { option, ask, answers } of questions!) {
        expect(Object.keys(answers).sort()).toEqual(
          option.values.map(String).sort(),
        );
        for (const { label, hint } of Object.values(answers))
          for (const words of [messages.tr, messages.en])
            for (const key of [
              ask,
              label,
              ...(hint ? [hint] : []),
            ] as MessageKey[])
              expect(words[key], key).toBeTruthy();
      }
  });

  it('are answered in one short line, with what it means below', () => {
    const { questions } = asked[0]!;
    const rules = { form: 'pairs', hands: 5 };
    expect(rulesInWords(questions, rules, (key) => messages.tr[key])).toBe(
      'Eşli, 5 el',
    );
    expect(rulesHints(questions, rules)).toEqual(['batakFormPairsHint']);
    expect(rulesInWords(undefined, {}, (key) => key)).toBe('');
  });
});
