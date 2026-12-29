# House rules as options

A difference between tables that at least two independent sources describe is a choice, not our decision.
A difference without such sources is not offered. It stays a question in the rules file of the game.

1. **Sources.** Record them in `docs/rules/<game>.md`, with the access date, and move the settled question.
2. **Declare.** Add `games/<game>/src/options.ts` with plain data and put it in the manifest as `options`:

   ```ts
   export const okeyOptions = [
     { id: 'hands', values: [11, 5], default: 11 },
   ] as const satisfies readonly GameOption[];
   ```

   Values are strings or whole numbers. The default is the rule the game had before.
   Export it as `./options` in `package.json`.
3. **Only combinations that exist.** If two choices depend on each other, make them one option with one value for
   each supported combination. Nobody can then choose, or forge, a table without rules.
4. **Engine.** `create` takes `options` from the setup and keeps them in the public table only if they were given,
   so old matches and digests stay as they are. Read them through one helper that falls back to the defaults.
   Legal moves, bot, projections, scoring and winners follow them.
5. **Runtime.** `optionsFor` in `apps/web/src/runtime/rules.ts` reads the manifest. `terms` signs the values in START
   and `readSettings` refuses anything but exactly the declared options and values. If winners or guest checks
   depend on an option, extend `isWon` and the port of the game. There is no new message and no server storage.
6. **Words.** Add a question to `apps/web/src/catalog/questions.ts` and to the game in `games.ts`: a short question,
   an everyday word per value, and a hint of one sentence where the word is not enough. An
   answer such as "Yes" says nothing without its question, so give it a `rule` for the line guests read. Texts are in
   `packages/i18n`, Turkish and English. Room, setup, rules page and dialog need nothing more.
   The table shows the form that is played.
   The question repeats id, values and default and imports only their type: the compiler compares them, and the
   first page stays free of game code.
7. **Rules text.** If a value changes how the game is explained, call the option `form` and add
   `docs/rules/short/<game>-<value>.{tr,en}.md`. The default value uses `<game>.{tr,en}.md`.
8. **Tests.** Every value: whole matches with conservation and projected replay, scoring examples, bot, forged
   settings and views, old saves, the secrecy search in `tests/security/hidden.spec.ts` and the table at 320 px.
9. **Cost.** Measure the longest combination over the relay (`MEASURE=1`) and add it to
   `experiments/r06-cost/model.mjs`. One match may not need more than the 40 leases of a room.
