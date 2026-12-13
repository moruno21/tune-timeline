<script lang="ts">
  import { summarizeHandedIn } from './guess-summary'
  import type { PlayerGuess } from './linked/linked-game'

  let { guesses, revealed }: { guesses: PlayerGuess[]; revealed: boolean } = $props()
</script>

{#if revealed}
  <section class="guesses" aria-label="Respuestas">
    <ul>
      {#each guesses as guess, index (index)}
        <li>
          <span class="name">{guess.name}</span>
          <span class="text" class:missing={!guess.handedIn}>{guess.text ?? (guess.handedIn ? '…' : 'Sin respuesta')}</span>
          {#if guess.marked}
            <span class="tick" aria-label="Ha marcado">✓</span>
          {/if}
        </li>
      {/each}
    </ul>
  </section>
{:else}
  <p class="handed-in" role="status">{summarizeHandedIn(guesses)}</p>
{/if}

<style>
  .guesses {
    width: 100%;
    max-height: 30dvh;
    overflow-y: auto;
    text-align: left;
  }

  ul {
    display: grid;
    gap: 4px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding: 6px 12px;
    border-radius: var(--radius-button);
    background: var(--surface);
    color: var(--ink);
  }

  .name {
    flex: none;
    max-width: 40%;
    overflow: hidden;
    font-size: 0.85rem;
    text-overflow: ellipsis;
    white-space: nowrap;
    opacity: 0.7;
  }

  .text {
    flex: 1;
    min-width: 0;
    font-weight: 800;
    overflow-wrap: anywhere;
  }

  .text.missing {
    font-weight: 400;
    opacity: 0.5;
  }

  .tick {
    flex: none;
    font-weight: 800;
  }

  .handed-in {
    margin: 0;
    font-size: 0.8rem;
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--text-muted);
  }
</style>
