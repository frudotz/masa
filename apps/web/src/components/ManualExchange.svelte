<script lang="ts">
  import type { MessageKey } from '@masa/i18n';
  import { Button, TextField } from '@masa/ui/components';
  import { connection } from '../lib/connection/store';
  import { tLocale } from '../lib/i18n';
  import { preferences } from '../lib/preferences/preferences';

  const t = (key: MessageKey): string => tLocale($preferences.locale, key);
  const manual = $derived($connection.manual);
  let answer = $state('');
  let error = $state<string | undefined>(undefined);

  function apply(event: SubmitEvent): void {
    event.preventDefault();
    error = connection.adapter.acceptManualAnswer(answer)
      ? undefined
      : t('manualAnswerError');
  }
</script>

<section class="manual" data-testid="manual-exchange">
  <h2>{t('manualTitle')}</h2>
  <p data-testid="manual-limit-warning">{t('manualLimitWarning')}</p>
  {#if manual.step === 'connected'}
    <p class="done" role="status">{t('manualConnected')}</p>
  {:else}
    <p>{t('manualSecurityNote')} {t('manualConstraints')}</p>
    {#if manual.offerCode}
      <TextField
        id="manual-offer"
        label={t('manualOfferLabel')}
        value={manual.offerCode}
        readonly
        testId="manual-offer-input"
      />
      <form onsubmit={apply}>
        <TextField
          id="manual-answer"
          label={t('manualAnswerLabel')}
          bind:value={answer}
          {error}
          autocomplete="off"
          testId="manual-answer-input"
        />
        <Button type="submit" testId="manual-apply-btn">
          {t('manualApplyAnswer')}
        </Button>
      </form>
    {:else}
      <div>
        <Button
          testId="manual-create-offer-btn"
          onclick={() => connection.adapter.createManualOffer()}
        >
          {t('manualCreateOffer')}
        </Button>
      </div>
    {/if}
  {/if}
</section>

<style>
  .manual,
  form {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  form {
    align-items: start;
  }
  form :global(.ui-field) {
    width: 100%;
  }
  h2 {
    font-size: 24px;
  }
  .done {
    font-weight: 700;
    font-size: 20px;
  }
</style>
