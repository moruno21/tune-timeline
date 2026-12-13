<script lang="ts" module>
  import type { BoardMarking } from './Board.svelte'

  export type TurnBoardMarking = BoardMarking & {
    hasFreeSquare: boolean
    awaitingGuess: boolean
    fromPreviousTurn: boolean
  }
</script>

<script lang="ts">
  import { flushSync, untrack } from 'svelte'
  import BingoCelebration from './BingoCelebration.svelte'
  import Board from './Board.svelte'
  import type { Square } from './board/board'

  let {
    squares,
    bingoLines,
    celebrations,
    marking,
  }: {
    squares: Square[]
    bingoLines: number[][]
    celebrations: number
    marking?: TurnBoardMarking
  } = $props()

  const celebrationsBeforeShowing = untrack(() => celebrations)

  let dialog = $state<HTMLDialogElement>()
  let enlarged = $state(false)

  const notice = $derived.by(() => {
    if (marking === undefined || marking.markedIndex !== undefined) return undefined
    if (!marking.awaitingGuess) return 'No entregaste respuesta en este turno'
    if (!marking.hasFreeSquare) return 'No te quedan casillas de este color'
    if (marking.fromPreviousTurn) return 'Aún puedes marcar el turno anterior'
    return 'Si la mesa la acepta, marca este color'
  })

  function enlarge() {
    flushSync(() => (enlarged = true))
    dialog?.showModal()
  }
</script>

{#key celebrations}
  {#if celebrations > celebrationsBeforeShowing}
    <BingoCelebration />
  {/if}
{/key}

{#if squares.length > 0}
  {#if marking !== undefined}
    <section class="turn-board" aria-label="Mi cartón">
      {#if notice}
        <p class="notice" role="status">{notice}</p>
      {/if}
      <div class="turn-board-grid">
        <Board {squares} {bingoLines} {marking} />
      </div>
    </section>
  {:else}
    <button class="preview" type="button" aria-label="Ver mi cartón" onclick={enlarge}>
      <span class="preview-grid" aria-hidden="true">
        {#each squares as square, index (index)}
          <span class="preview-square" class:marked={square.marked} style:background="var(--sector-{square.colour})"
          ></span>
        {/each}
      </span>
      <span class="preview-label">Mi cartón</span>
    </button>
    <dialog bind:this={dialog} class="sheet" aria-label="Mi cartón" onclose={() => (enlarged = false)}>
      {#if enlarged}
        <h2>Mi cartón</h2>
        <Board {squares} {bingoLines} />
        <button class="button primary close" onclick={() => dialog?.close()}>Listo</button>
      {/if}
    </dialog>
  {/if}
{/if}

<style>
  .turn-board {
    display: grid;
    gap: 8px;
    justify-items: center;
    width: min(100%, 420px);
  }

  .turn-board-grid {
    width: min(100%, 300px, max(160px, calc(100dvh - 435px)));
  }

  .preview {
    display: grid;
    gap: 6px;
    justify-items: center;
    padding: 0;
    border: none;
    background: none;
    color: var(--text);
    font: inherit;
    font-weight: 800;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .preview:focus-visible {
    outline: none;
    box-shadow: var(--focus-ring);
    border-radius: 12px;
  }

  .preview-grid {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 3px;
    width: 96px;
    padding: 6px;
    border-radius: 12px;
    background: var(--surface);
  }

  .preview-square {
    position: relative;
    aspect-ratio: 1;
    border-radius: 3px;
  }

  .preview-square.marked::after {
    content: '';
    position: absolute;
    inset: 25%;
    border-radius: 50%;
    background: var(--ink);
  }

  .preview-label {
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  .sheet {
    box-sizing: border-box;
    width: 100%;
    max-width: 480px;
    max-height: 100dvh;
    margin: auto auto 0;
    padding: 24px 16px calc(env(safe-area-inset-bottom) + 24px);
    border: none;
    border-radius: var(--radius-panel) var(--radius-panel) 0 0;
    background: var(--arcade-violet);
    color: var(--text);
    box-shadow: 0 -8px 0 rgb(18 8 46 / 0.35);
    text-align: center;
  }

  .sheet[open] {
    display: grid;
    gap: 20px;
    justify-items: stretch;
  }

  .sheet::backdrop {
    background: rgb(18 8 46 / 0.7);
  }

  h2 {
    margin: 0;
    font-size: 2.2rem;
    text-shadow: 0 4px 0 rgb(18 8 46 / 0.35);
  }

  .close {
    width: 100%;
  }
</style>
