<script lang="ts">
  import { untrack } from 'svelte'
  import BingoCelebration from './BingoCelebration.svelte'
  import type { Guess, Square } from './board/board'
  import GuessField, { type GuessActions } from './GuessField.svelte'
  import NewBoard from './NewBoard.svelte'

  let {
    squares,
    bingoLines,
    celebrations,
    guess,
    guessLocked = false,
    guessActions,
    notice,
    ontoggle,
    confirmStartNew,
    onstartnew,
    onclose,
  }: {
    squares: Square[]
    bingoLines: number[][]
    celebrations: number
    guess: Guess
    guessLocked?: boolean
    guessActions: GuessActions
    notice?: string
    ontoggle: (index: number) => void
    confirmStartNew: boolean
    onstartnew: () => void
    onclose: () => void
  } = $props()

  const celebrationsBeforeOpening = untrack(() => celebrations)
  const bingoSquares = $derived(new Set(bingoLines.flat()))

  let inspectedIndex = $state<number | undefined>()
  const inspected = $derived(inspectedIndex === undefined ? undefined : squares[inspectedIndex])

  function tap(index: number) {
    if (squares[index]?.marked) inspectedIndex = index === inspectedIndex ? undefined : index
    else {
      inspectedIndex = undefined
      ontoggle(index)
    }
  }

  function removeInspectedMark() {
    if (inspectedIndex === undefined) return
    ontoggle(inspectedIndex)
    inspectedIndex = undefined
  }
</script>

{#key celebrations}
  {#if celebrations > celebrationsBeforeOpening}
    <BingoCelebration />
  {/if}
{/key}

<section class="board">
  <h2>Mi cartón</h2>
  {#if notice}
    <p class="notice" role="status">{notice}</p>
  {/if}
  <ul class="grid" aria-label="Cartón">
    {#each squares as square, index (index)}
      <li>
        <button
          class="square"
          class:marked={square.marked}
          class:bingo={bingoSquares.has(index)}
          class:inspected={index === inspectedIndex && square.marked}
          style:background="var(--sector-{square.colour})"
          aria-label={bingoSquares.has(index) ? `Casilla ${index + 1}, bingo` : `Casilla ${index + 1}`}
          aria-pressed={square.marked}
          onclick={() => tap(index)}
        ></button>
      </li>
    {/each}
  </ul>
  {#if inspectedIndex !== undefined && inspected?.marked}
    <div class="mark-guess" role="status">
      <p class="mark-guess-label">Casilla {inspectedIndex + 1}</p>
      {#if inspected.guess === undefined}
        <p class="mark-guess-text missing">Sin respuesta guardada</p>
      {:else}
        <p class="mark-guess-text">{inspected.guess}</p>
      {/if}
      <div class="mark-guess-actions">
        <button class="button secondary" type="button" onclick={removeInspectedMark}>Quitar marca</button>
        <button class="button secondary" type="button" onclick={() => (inspectedIndex = undefined)}>Cerrar</button>
      </div>
    </div>
  {/if}
  <GuessField {guess} locked={guessLocked} {...guessActions} />
  <button class="button primary close" onclick={onclose}>Listo</button>
  <NewBoard confirm={confirmStartNew} {onstartnew} />
</section>

<style>
  .board {
    display: grid;
    gap: 20px;
    justify-items: stretch;
    width: min(100%, 420px);
    text-align: center;
  }

  h2 {
    margin: 0;
    font-size: 2.2rem;
    text-shadow: 0 4px 0 rgb(18 8 46 / 0.35);
  }

  .grid {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 8px;
    margin: 0;
    padding: 12px;
    border-radius: var(--radius-panel);
    background: var(--surface);
    list-style: none;
  }

  .square {
    position: relative;
    display: block;
    width: 100%;
    aspect-ratio: 1;
    padding: 0;
    border: 0;
    border-radius: 10px;
    box-shadow: inset 0 -4px 0 rgb(18 8 46 / 0.2);
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .square.bingo {
    z-index: 1;
    outline: 4px solid var(--ink);
    outline-offset: 2px;
  }

  .square.inspected {
    z-index: 2;
    outline: 4px dashed var(--ink);
    outline-offset: 2px;
  }

  .square:focus-visible {
    outline: none;
    box-shadow: var(--focus-ring);
  }

  .square.marked::before,
  .square.marked::after {
    content: '';
    position: absolute;
    top: 50%;
    left: 50%;
    width: 80%;
    height: 12%;
    border-radius: 999px;
    background: var(--ink);
  }

  .square.marked::before {
    transform: translate(-50%, -50%) rotate(45deg);
  }

  .square.marked::after {
    transform: translate(-50%, -50%) rotate(-45deg);
  }

  .close {
    width: 100%;
  }

  .mark-guess {
    display: grid;
    gap: 10px;
    padding: 16px;
    border-radius: var(--radius-panel);
    background: rgb(18 8 46 / 0.35);
  }

  .mark-guess p {
    margin: 0;
  }

  .mark-guess-label {
    color: var(--text-muted);
    font-weight: 700;
  }

  .mark-guess-text {
    font-size: 1.3rem;
    font-weight: 700;
    overflow-wrap: anywhere;
  }

  .mark-guess-text.missing {
    font-size: 1rem;
    font-weight: 400;
    font-style: italic;
  }

  .mark-guess-actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
</style>
