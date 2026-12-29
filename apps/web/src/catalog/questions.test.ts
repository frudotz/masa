import { backgammon } from '@masa/game-backgammon';
import { batak } from '@masa/game-batak';
import { fleet } from '@masa/game-fleet';
import { colorCards } from '@masa/game-color-cards';
import { okey } from '@masa/game-okey';
import { okey101 } from '@masa/game-okey-101';
import { pisti } from '@masa/game-pisti';
import { raceBoard } from '@masa/game-race-board';
import { defaultsOf } from '@masa/game-sdk';
import { messages, type MessageKey } from '@masa/i18n';
import { describe, expect, it } from 'vitest';
import { GAME_CATALOG } from './games';
import { defaultRules, rulesHints, rulesInWords } from './questions';

const modules = [
  backgammon,
  batak,
  colorCards,
  fleet,
  okey,
  okey101,
  pisti,
  raceBoard,
];

describe('the questions before a game', () => {
  const asked = GAME_CATALOG.filter(({ questions }) => questions);

  it('ask about everything the rules of a game leave open, and other games nothing', () => {
    expect(asked.map(({ gameId }) => gameId).sort()).toEqual(
      modules.map(({ manifest }) => manifest.id).sort(),
    );
    for (const { manifest } of modules) {
      const { questions } = GAME_CATALOG.find(
        ({ gameId }) => gameId === manifest.id,
      )!;
      expect(questions!.map(({ option }) => option)).toEqual(manifest.options);
      expect(defaultRules(questions)).toEqual(defaultsOf(manifest.options!));
    }
    expect(defaultRules()).toEqual({});
  });

  it('have words for every answer in both languages', () => {
    for (const { questions } of asked)
      for (const { option, ask, answers } of questions!) {
        expect(Object.keys(answers).sort()).toEqual(
          option.values.map(String).sort(),
        );
        for (const { label, rule, hint } of Object.values(answers)) {
          if (/^rule(Yes|No)$/.test(label)) expect(rule).toBeTruthy();
          for (const words of [messages.tr, messages.en])
            for (const key of [
              ask,
              label,
              ...(rule ? [rule] : []),
              ...(hint ? [hint] : []),
            ] as MessageKey[])
              expect(words[key], key).toBeTruthy();
        }
      }
  });

  it('are answered in one short line, with what it means below', () => {
    const { questions } = asked.find(({ gameId }) => gameId === 'batak')!;
    const rules = { form: 'pairs', hands: 5 };
    expect(rulesInWords(questions, rules, (key) => messages.tr[key])).toBe(
      'Eşli, 5 el',
    );
    expect(rulesHints(questions, rules)).toEqual(['batakFormPairsHint']);
    const race = asked.find(({ gameId }) => gameId === 'race-board')!;
    expect(
      rulesInWords(
        race.questions,
        { tries: 3, hit: 'again', block: 'yes' },
        (key) => messages.tr[key],
      ),
    ).toBe('çıkarken üç zar hakkı, yiyen bir daha atar, kale var');
    expect(rulesInWords(undefined, {}, (key) => key)).toBe('');
  });
});
