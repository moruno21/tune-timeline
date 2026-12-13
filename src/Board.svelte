<script lang="ts" module>
  export type BoardMarking = {
    markable: number[]
    markedIndex: number | undefined
    onmark: (index: number) => void
    onundo: () => void
  }
</script>

<script lang="ts">
  import type { Square } from './board/board'
  import { isRemovable, removeInspectedMark, tapSquare, type SquareTapResult, type SquareTapState } from './square-tap'

  let {
    squares,
    bingoLines,
    marking,
    onremove,
  }: {
    squares: Square[]
    bingoLines: number[][]
    marking?: BoardMarking
    onremove?: (index: number) => void
  } = $props()

  const bingoSquares = $derived(new Set(bingoLines.flat()))
  const markable = $derived(new Set(marking?.markable ?? []))

  let inspectedIndex = $state<number | undefined>()
  const inspected = $derived(inspectedIndex === undefined ? undefined : squares[inspectedIndex])

  const tapState = $derived<SquareTapState>({
    squares,
    inspectedIndex,
    markable,
    markedIndex: marking?.markedIndex,
    removalAllowed: onremove !== undefined,
  })

  function apply({ inspectedIndex: next, action }: SquareTapResult) {
    inspectedIndex = next
    if (action.kind === 'mark') marking?.onmark(action.index)
    else if (action.kind === 'undo') marking?.onundo()
    else if (action.kind === 'remove') onremove?.(action.index)
  }

  function label(index: number) {
    if (bingoSquares.has(index)) return `Casilla ${index + 1}, bingo`
    if (markable.has(index)) return `Casilla ${index + 1}, marcable`
    return `Casilla ${index + 1}`
  }
</script>

<div class="board">
  <ul class="grid" class:marking={markable.size > 0} aria-label="Cartón">
    {#each squares as square, index (index)}
      <li>
        <button
          class="square"
          class:marked={square.marked}
          class:markable={markable.has(index)}
          class:bingo={bingoSquares.has(index)}
          class:inspected={index === inspectedIndex && square.marked}
          style:background="var(--sector-{square.colour})"
          aria-label={label(index)}
          aria-pressed={square.marked}
          onclick={() => apply(tapSquare(tapState, index))}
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
        {#if isRemovable(tapState, inspectedIndex)}
          <button class="button secondary" type="button" onclick={() => apply(removeInspectedMark(tapState))}>Quitar marca</button>
        {/if}
        <button class="button secondary" type="button" onclick={() => (inspectedIndex = undefined)}>Cerrar</button>
      </div>
    </div>
  {/if}
</div>

<style>
  .board {
    display: grid;
    gap: 20px;
    width: 100%;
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

  .marking .square:not(.markable) {
    opacity: 0.3;
  }

  .square.markable {
    z-index: 1;
    outline: 4px solid var(--ink);
    outline-offset: 2px;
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

  .mark-guess {
    display: grid;
    gap: 10px;
    padding: 16px;
    border-radius: var(--radius-panel);
    background: rgb(18 8 46 / 0.35);
    text-align: center;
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
