<script lang="ts">
  import { cardColour } from './game/card-colour'
  import type { Difficulty } from './game/categories'
  import type { DeckChoice, DecadeChoice } from './game/game'
  import { summarizeDecades, summarizeDecks } from './game-summary'

  let {
    difficulty,
    decks,
    decades,
    allowedSongCount,
    onstart,
    onopensettings,
    onopenboard,
  }: {
    difficulty: Difficulty
    decks: DeckChoice[]
    decades: DecadeChoice[]
    allowedSongCount: number
    onstart: () => void
    onopensettings: () => void
    onopenboard: () => void
  } = $props()

  const DIFFICULTY_LABELS: Record<Difficulty, string> = {
    beginners: 'Principiantes',
    experts: 'Expertos',
  }

  const selectedDeckNames = $derived(decks.filter((deck) => deck.selected).map((deck) => deck.name))
</script>

<section class="home">
  <header class="brand">
    <h1 class="wordmark">Temazo</h1>
    <p class="tagline">El juego de adivinar temazos</p>
  </header>

  <dl class="summary">
    <div class="row">
      <dt>Dificultad</dt>
      <dd>{DIFFICULTY_LABELS[difficulty]}</dd>
    </div>
    <div class="row">
      <dt>Mazos</dt>
      <dd>{summarizeDecks(selectedDeckNames)}</dd>
    </div>
    <div class="row">
      <dt>Décadas</dt>
      <dd>
        {summarizeDecades(decades)}
        <span class="swatches" aria-hidden="true">
          {#each decades as choice (choice.decade)}
            <span
              class="swatch"
              class:dimmed={!choice.allowed}
              style:--swatch-colour="var(--card-{cardColour(choice.decade)})"
            ></span>
          {/each}
        </span>
      </dd>
    </div>
  </dl>

  <button class="button secondary change" onclick={onopensettings}>Cambiar partida</button>

  <div class="dock">
    <p class="count">{allowedSongCount === 1 ? '1 canción en juego' : `${allowedSongCount} canciones en juego`}</p>
    {#if allowedSongCount === 0}
      <p class="notice">No hay canciones en juego. Cambia la partida para elegir mazos y décadas.</p>
    {/if}
    <div class="actions">
      <button class="button secondary board" onclick={onopenboard}>Mi cartón</button>
      <button class="button primary start" onclick={onstart} disabled={allowedSongCount === 0}>Empezar partida</button>
    </div>
  </div>
</section>

<style>
  .home {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 20px;
    width: min(100%, 420px);
    min-height: calc(100dvh - max(16px, env(safe-area-inset-top)) - max(16px, env(safe-area-inset-bottom)));
    box-sizing: border-box;
    text-align: left;
  }

  .brand {
    display: grid;
    gap: 4px;
    justify-items: center;
    padding-top: 12px;
    text-align: center;
  }

  .wordmark {
    margin: 0;
    font-size: clamp(3rem, 16vw, 4.5rem);
    line-height: 1;
    text-shadow: 0 5px 0 rgb(18 8 46 / 0.35);
  }

  .tagline {
    margin: 0;
    color: var(--text-muted);
    font-size: 1.05rem;
  }

  .summary {
    display: grid;
    gap: 14px;
    margin: 0;
    padding: 18px 20px;
    border-radius: var(--radius-panel);
    background: var(--surface);
    color: var(--ink);
  }

  .row {
    display: grid;
    gap: 2px;
    min-width: 0;
  }

  dt {
    font-size: 0.85rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    opacity: 0.6;
  }

  dd {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 12px;
    margin: 0;
    font-family: var(--font-display);
    font-size: 1.35rem;
    overflow-wrap: anywhere;
  }

  .swatches {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .swatch {
    width: 20px;
    height: 20px;
    border-radius: 6px;
    background: var(--swatch-colour);
    box-shadow: inset 0 -3px 0 rgb(18 8 46 / 0.2);
  }

  .swatch.dimmed {
    opacity: 0.2;
  }

  .dock {
    display: grid;
    gap: 12px;
    margin-top: auto;
    text-align: center;
  }

  .count {
    margin: 0;
    font-family: var(--font-display);
    font-size: 1.3rem;
  }

  .actions {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 12px;
  }

  .board {
    min-height: 68px;
  }

  .start {
    min-height: 68px;
    font-size: 1.5rem;
  }
</style>
