<script lang="ts">
  import type { MessageKey } from '@masa/i18n';
  import { Button } from '@masa/ui/components';
  import { GAME_CATALOG, type GameManifest } from '../catalog/games';
  import GamePreview from '../components/GamePreview.svelte';
  import Link from '../components/Link.svelte';
  import { roomPath } from '../lib/connection/play';
  import { onlineTable } from '../lib/connection/store';
  import { tLocale } from '../lib/i18n';
  import { SOURCE_REPOSITORY_URL } from '../lib/legal';
  import { preferences } from '../lib/preferences/preferences';
  import { router } from '../lib/router/router';

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);

  /* Where somebody put each game down, on a table of 1280 by 690; `up` on one of 800 by 960. */
  const places: Readonly<
    Record<
      string,
      {
        x: number;
        y: number;
        w: number;
        r: number;
        up: readonly [x: number, y: number, w: number];
      }
    >
  > = {
    'race-board': { x: 44, y: 18, w: 346, r: -3, up: [30, 18, 350] },
    backgammon: { x: 414, y: 22, w: 390, r: 1, up: [420, 18, 356] },
    fleet: { x: 26, y: 452, w: 236, r: 2, up: [24, 704, 344] },
    chess: { x: 966, y: 16, w: 252, r: -2, up: [96, 434, 204] },
    'color-cards': { x: 810, y: 96, w: 150, r: 0, up: [376, 598, 134] },
    okey: { x: 272, y: 470, w: 186, r: -2, up: [404, 822, 184] },
    'okey-101': { x: 472, y: 466, w: 170, r: 1, up: [606, 826, 172] },
    batak: { x: 656, y: 448, w: 142, r: -4, up: [650, 610, 130] },
    pisti: { x: 812, y: 446, w: 146, r: 3, up: [514, 612, 132] },
    checkers: { x: 972, y: 350, w: 254, r: 3, up: [496, 352, 200] },
  };

  let code = $state('');
  let codeError = $state(false);

  const players = ({ minPlayers: min, maxPlayers: max }: GameManifest) =>
    min === max
      ? t('playersExact', { count: max })
      : t('playersRange', { min, max });

  function writeCode(event: Event & { currentTarget: HTMLInputElement }): void {
    const typed = event.currentTarget.value
      .toLocaleUpperCase('en')
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 8);
    code = typed.length > 4 ? `${typed.slice(0, 4)} ${typed.slice(4)}` : typed;
    event.currentTarget.value = code;
    codeError = false;
  }

  function enter(event: SubmitEvent): void {
    event.preventDefault();
    const typed = code.replace(' ', '');
    codeError = typed.length !== 8;
    if (!codeError) router.navigate(`/room/${typed}?join=1`);
  }
</script>

<svelte:head><title>{t('homeTitle')}</title></svelte:head>

<div class="home" data-testid="screen-home">
  <header>
    <h1 class="logo">masa</h1>
    <p class="lead">{t('homeLead')}</p>
    {#if roomPath($onlineTable)}
      <Link to={roomPath($onlineTable)!} testId="home-room-link">
        {t('homeBackToRoom')}
      </Link>
    {/if}
    <form onsubmit={enter} novalidate>
      <label class="sr-only" for="room-code">{t('homeCodeLabel')}</label>
      <input
        type="text"
        id="room-code"
        value={code}
        placeholder={t('homeCodeLabel')}
        autocomplete="off"
        autocapitalize="characters"
        spellcheck="false"
        aria-invalid={codeError}
        aria-describedby={codeError ? 'room-code-error' : undefined}
        data-testid="home-code-input"
        oninput={writeCode}
      />
      <Button type="submit" testId="home-code-submit">
        {t('homeCodeEnter')}
      </Button>
      {#if codeError}
        <p id="room-code-error" class="code-error" role="alert">
          {t('homeCodeError')}
        </p>
      {/if}
    </form>
  </header>

  <ul class="table" aria-label={t('homeGamesLabel')}>
    {#each GAME_CATALOG as game (game.gameId)}
      {const { x, y, w, r, up } = $derived(places[game.gameId]!)}
      <li
        class="game {game.gameId}"
        style:--x={x}
        style:--y={y}
        style:--w={w}
        style:--up-x={up[0]}
        style:--up-y={up[1]}
        style:--up-w={up[2]}
        style:--r="{r}deg"
      >
        <button
          type="button"
          data-testid="home-game-{game.gameId}"
          onclick={() => router.navigate(`/play/${game.gameId}`)}
        >
          <span class="thing"><GamePreview gameId={game.gameId} /></span>
          <span class="name">
            <b>{t(game.nameKey)}</b>
            <span class="count">{players(game)}</span>
          </span>
        </button>
      </li>
    {/each}
  </ul>

  <footer>
    <span class="owner" data-testid="home-attribution">{t('footerOwner')}</span>
    <button
      type="button"
      class="plain"
      lang={$preferences.locale === 'tr' ? 'en' : 'tr'}
      data-testid="home-language"
      onclick={() =>
        preferences.setLocale($preferences.locale === 'tr' ? 'en' : 'tr')}
    >
      {t('homeLanguage')}
    </button>
    <Link to="/rules" testId="home-rules">{t('navRules')}</Link>
    <Link to="/settings" testId="home-settings">{t('navSettings')}</Link>
    <Link to="/about" testId="home-about">{t('navAbout')}</Link>
    <a class="plain" href={SOURCE_REPOSITORY_URL} data-testid="home-source">
      {t('navSource')}
    </a>
  </footer>
</div>

<style>
  .home {
    display: flex;
    flex-direction: column;
    min-height: 100dvh;
    overflow-x: clip;
  }
  header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px 32px;
    padding: 18px 40px 0;
  }
  .lead {
    margin-right: auto;
    font-size: 20px;
    font-weight: 600;
    font-stretch: 94%;
  }
  form {
    position: relative;
    display: flex;
    gap: 8px;
  }
  input {
    width: 176px;
    height: 48px;
    padding: 0 14px;
    border: 2px solid var(--ink);
    border-radius: 8px;
    background: var(--paper);
    font-weight: 700;
    font-size: 20px;
  }
  input::placeholder {
    color: #5b6966;
    font-weight: 500;
    opacity: 1;
  }
  .code-error {
    position: absolute;
    top: 54px;
    right: 0;
    z-index: 1;
    padding: 6px 12px;
    border-radius: 8px;
    background: var(--ink);
    color: #fff;
    font-weight: 600;
    white-space: nowrap;
  }

  /* --u is one unit of the drawn table; everything on it scales together. */
  .table {
    --u: min(100vw / 1280, (100dvh - 118px) / 690);
    position: relative;
    width: calc(1280 * var(--u));
    height: calc(690 * var(--u));
    margin: 0 auto;
  }
  .game {
    position: absolute;
    top: calc(var(--y) * var(--u));
    left: calc(var(--x) * var(--u));
    width: calc(var(--w) * var(--u));
  }
  .game button {
    display: block;
    width: 100%;
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
  }
  .thing {
    display: block;
    rotate: var(--r);
    filter: drop-shadow(0 7px 6px rgb(18 50 43 / 0.34));
    transition:
      rotate 0.2s,
      translate 0.2s;
  }
  .game button:hover .thing,
  .game button:focus-visible .thing {
    rotate: 0deg;
    translate: 0 -6px;
  }
  .name {
    display: block;
    margin-top: calc(18 * var(--u));
    text-align: center;
  }
  .name b {
    font-weight: 800;
    font-stretch: 88%;
    font-size: max(22px, calc(31 * var(--u)));
    line-height: 1.05;
  }
  .count {
    margin-left: 8px;
    font-size: 17px;
    font-weight: 600;
    white-space: nowrap;
  }
  .game button:hover b {
    text-decoration: underline;
    text-decoration-thickness: 3px;
    text-underline-offset: 5px;
  }

  footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 24px;
    margin-top: auto;
    padding: 0 40px 8px;
    font-size: 16px;
  }
  .owner {
    margin-right: auto;
  }
  .plain {
    display: inline-flex;
    align-items: center;
    min-width: 44px;
    min-height: 44px;
    padding: 0;
    border: 0;
    background: none;
    font-weight: 600;
    text-decoration: underline;
    text-decoration-thickness: 2px;
    text-underline-offset: 4px;
    cursor: pointer;
  }

  /* Upright tablets: the same things, laid out higher than wide. */
  @media (orientation: portrait) and (min-width: 761px) {
    .table {
      --u: min(100vw / 800, (100dvh - 130px) / 960);
      width: calc(800 * var(--u));
      height: calc(960 * var(--u));
    }
    .game {
      top: calc(var(--up-y) * var(--u));
      left: calc(var(--up-x) * var(--u));
      width: calc(var(--up-w) * var(--u));
    }
  }
  @media (max-width: 760px), (max-height: 480px) {
    header {
      padding: 14px 18px 0;
      gap: 8px 16px;
    }
    .lead {
      order: 3;
      width: 100%;
      font-size: 18px;
    }
    form {
      order: 2;
      margin-left: auto;
    }
    input {
      width: 128px;
      padding: 0 10px;
      font-size: 18px;
    }
    /* Things lie along the left edge of the table and hang over it. */
    .table {
      width: 100%;
      height: auto;
      /* The last board hangs over its row; the name of the author stays free. */
      padding: 18px 0 26px;
    }
    .game {
      position: static;
      width: 100%;
    }
    .game button {
      position: relative;
      display: flex;
      align-items: center;
      width: 100%;
      height: calc((100dvh - 194px) / 9);
      min-height: 122px;
    }
    .thing {
      flex: none;
      width: 148px;
      margin-left: -20px;
    }
    .backgammon .thing {
      width: 186px;
      margin-left: -42px;
    }
    .fleet .thing {
      width: 246px;
      margin-left: -112px;
    }
    .chess .thing {
      width: 138px;
      margin-left: -14px;
    }
    .color-cards .thing {
      width: 176px;
      margin-left: -30px;
    }
    .okey .thing {
      width: 196px;
      margin-left: -52px;
    }
    .okey-101 .thing {
      width: 176px;
      margin-left: -36px;
    }
    .batak .thing,
    .pisti .thing {
      width: 176px;
      margin-left: -36px;
    }
    .checkers .thing {
      width: 142px;
      margin-left: -16px;
    }
    .name {
      position: absolute;
      left: 166px;
      margin: 0;
      text-align: left;
    }
    .name b {
      display: block;
      font-size: 29px;
    }
    .count {
      margin: 0;
      font-size: 18px;
    }
    footer {
      padding: 0 18px 8px;
      gap: 0 18px;
    }
    .owner {
      width: 100%;
    }
  }
</style>
