<script lang="ts">
  import { Button } from '@masa/ui/components';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';

  interface Props {
    /** Seat with an open offer, or -1. */
    offer: number;
    seat: number | null;
    names: readonly string[];
    disabled: boolean;
    onaccept: () => void;
  }

  let { offer, seat, names, disabled, onaccept }: Props = $props();
</script>

{#if offer !== -1 && seat !== null}
  <div class="offer" role="status" data-testid="draw-offer">
    {#if offer === seat}
      <p>{tLocale($preferences.locale, 'boardDrawMine')}</p>
    {:else}
      <p>
        {tLocale($preferences.locale, 'boardDrawOffered', {
          player: names[offer]!,
        })}
        {tLocale($preferences.locale, 'boardDrawHint')}
      </p>
      <Button {disabled} testId="draw-accept" onclick={onaccept}>
        {tLocale($preferences.locale, 'boardDrawAccept')}
      </Button>
    {/if}
  </div>
{/if}

<style>
  .offer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 14px;
    margin-top: 12px;
    font-weight: 600;
  }
</style>
