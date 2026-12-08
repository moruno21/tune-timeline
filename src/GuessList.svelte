<script lang="ts">
  import type { PlayerGuess } from './linked/linked-game'

  let { guesses, revealed }: { guesses: PlayerGuess[]; revealed: boolean } = $props()
</script>

<section class="guesses" class:revealed aria-label="Respuestas">
  <ul>
    {#each guesses as guess, index (index)}
      <li>
        <span class="name">{guess.name}</span>
        {#if revealed}
          <span class="answer">
            <span class="text" class:missing={!guess.handedIn}>{guess.text ?? (guess.handedIn ? '…' : 'Sin respuesta')}</span>
            {#if guess.verdict === 'accepted'}
              <span class="verdict accepted" aria-label="Aceptada">✓</span>
            {:else if guess.verdict === 'rejected'}
              <span class="verdict rejected" aria-label="Rechazada">✗</span>
            {/if}
          </span>
        {:else}
          <span class="state" class:handed-in={guess.handedIn}>{guess.handedIn ? 'Entregada' : 'Pensando…'}</span>
        {/if}
      </li>
    {/each}
  </ul>
</section>

<style>
  .guesses {
    width: 100%;
    text-align: left;
  }

  .revealed {
    max-height: 50dvh;
    overflow-y: auto;
  }

  ul {
    display: grid;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 12px 16px;
    border-radius: var(--radius-button);
    background: var(--surface);
    color: var(--ink);
    overflow-wrap: anywhere;
  }

  .revealed li {
    display: grid;
    justify-content: stretch;
    gap: 2px;
  }

  .name {
    font-size: 0.9rem;
    opacity: 0.7;
  }

  .text {
    font-family: var(--font-display);
    font-size: 2rem;
    line-height: 1.1;
  }

  .answer {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }

  .verdict {
    flex: none;
    font-size: 1.6rem;
    font-weight: 800;
  }

  .verdict.rejected {
    opacity: 0.6;
  }

  .text.missing {
    opacity: 0.5;
  }

  .state {
    font-size: 0.8rem;
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    opacity: 0.6;
  }

  .state.handed-in {
    opacity: 1;
  }
</style>
