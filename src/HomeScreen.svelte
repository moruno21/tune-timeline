<script lang="ts">
  import { cardColour } from './game/card-colour'
  import type { Difficulty } from './game/categories'
  import type { DrawPile } from './game/draw-pile'
  import type { Preferences } from './game/preferences'
  import { summarizeDecades, summarizeDecks } from './game-summary'

  let {
    drawPile,
    preferences,
    onstart,
    onopensettings,
    onopenboard,
    onjoin,
  }: {
    drawPile: DrawPile
    preferences: Preferences
    onstart: () => void
    onopensettings: () => void
    onopenboard: () => void
    onjoin: () => void
  } = $props()

  const DIFFICULTY_LABELS: Record<Difficulty, string> = {
    beginners: 'Principiantes',
    experts: 'Expertos',
  }

  const decades = $derived($drawPile.decades)
  const allowedSongCount = $derived($drawPile.songCount)
  const selectedDeckNames = $derived($drawPile.decks.filter((deck) => deck.selected).map((deck) => deck.name))
</script>

<section class="home">
  <header class="brand">
    <h1 class="wordmark">Temazo</h1>
    <p class="tagline">El juego de adivinar temazos</p>
  </header>

  <button class="summary" onclick={onopensettings} aria-label="Editar partida" aria-describedby="game-summary">
    <svg class="edit" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4" />
    </svg>
    <span class="rows" id="game-summary">
      <span class="row">
        <span class="label">Dificultad</span>
        <span class="value">{DIFFICULTY_LABELS[$preferences.difficulty]}</span>
      </span>
      <span class="row">
        <span class="label">Modo</span>
        <span class="value">{$preferences.linked ? 'Conectada' : 'Un móvil'}</span>
      </span>
      <span class="row">
        <span class="label">Mazos</span>
        <span class="value">{summarizeDecks(selectedDeckNames)}</span>
      </span>
      <span class="row">
        <span class="label">Décadas</span>
        <span class="value">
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
        </span>
      </span>
    </span>
  </button>

  <div class="dock">
    <p class="count">{allowedSongCount === 1 ? '1 canción en juego' : `${allowedSongCount} canciones en juego`}</p>
    {#if allowedSongCount === 0}
      <p class="notice">No hay canciones en juego. Toca la partida para elegir mazos y décadas.</p>
    {/if}
    <div class="actions">
      <button class="button secondary board" onclick={onopenboard}>Mi cartón</button>
      <button class="button primary start" onclick={onstart} disabled={allowedSongCount === 0}>Empezar partida</button>
    </div>
    <button class="link join" onclick={onjoin}>Unirse a una partida</button>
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
    position: relative;
    display: block;
    margin: 0;
    padding: 18px 56px 18px 20px;
    border: none;
    border-radius: var(--radius-panel);
    background: var(--surface);
    color: var(--ink);
    box-shadow: var(--secondary-shadow);
    text-align: left;
    transition:
      transform 0.08s ease-out,
      box-shadow 0.08s ease-out;
  }

  .summary:active {
    transform: translateY(6px);
    box-shadow: none;
  }

  .summary:focus-visible {
    box-shadow: var(--secondary-shadow), var(--focus-ring);
  }

  .edit {
    position: absolute;
    top: 16px;
    right: 16px;
    width: 24px;
    height: 24px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.5;
    stroke-linecap: round;
    stroke-linejoin: round;
    opacity: 0.6;
  }

  .rows {
    display: grid;
    gap: 14px;
  }

  .row {
    display: grid;
    gap: 2px;
    min-width: 0;
  }

  .label {
    font-size: 0.85rem;
    font-weight: 800;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    opacity: 0.6;
  }

  .value {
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

  @media (prefers-reduced-motion: reduce) {
    .summary {
      transition: none;
    }

    .summary:active {
      transform: none;
    }
  }
</style>
