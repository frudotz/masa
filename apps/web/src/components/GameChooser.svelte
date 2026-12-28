<script lang="ts">
  import type { MessageKey } from '@masa/i18n';
  import { Dialog } from '@masa/ui/components';
  import { GAME_CATALOG } from '../catalog/games';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';

  interface Props {
    open: boolean;
    current: string;
    onchoose: (gameId: string) => void;
    onclose: () => void;
  }

  let { open, current, onchoose, onclose }: Props = $props();

  const t = (
    key: MessageKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tLocale($preferences.locale, key, params);
</script>

<Dialog
  {open}
  title={t('roomChangeGameTitle')}
  closeLabel={t('actionClose')}
  testId="change-game-dialog"
  {onclose}
>
  <ul class="games">
    {#each GAME_CATALOG as option (option.gameId)}
      <li>
        <button
          type="button"
          aria-pressed={option.gameId === current}
          data-testid="choose-{option.gameId}"
          onclick={() => onchoose(option.gameId)}
        >
          {t(option.nameKey)}
          <span>
            {option.minPlayers === option.maxPlayers
              ? t('playersExact', { count: option.maxPlayers })
              : t('playersRange', {
                  min: option.minPlayers,
                  max: option.maxPlayers,
                })}
          </span>
        </button>
      </li>
    {/each}
  </ul>
</Dialog>

<style>
  .games li + li {
    border-top: 1px solid var(--rule);
  }
  .games button {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    min-height: 54px;
    padding: 0;
    border: 0;
    background: none;
    font-weight: 700;
    font-size: 20px;
    text-align: left;
    cursor: pointer;
  }
  .games button:hover,
  .games button[aria-pressed='true'] {
    text-decoration: underline;
    text-decoration-thickness: 3px;
    text-underline-offset: 5px;
  }
  .games span {
    font-size: 16px;
    font-weight: 500;
  }
</style>
