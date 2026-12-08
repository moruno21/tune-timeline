<script lang="ts">
  import { flushSync } from 'svelte'
  import type { Guess, Square } from './board/board'
  import BoardScreen from './BoardScreen.svelte'

  type TurnMarkingView = {
    markedIndex: number | undefined
    hasFreeSquare: boolean
    onmark: (index: number) => void
    onundo: () => void
  }

  let {
    squares,
    bingoLines,
    celebrations,
    guess,
    turnMarking,
  }: {
    squares: Square[]
    bingoLines: number[][]
    celebrations: number
    guess: Guess
    turnMarking?: TurnMarkingView
  } = $props()

  let dialog: HTMLDialogElement
  let open = $state(false)
  let markingRequested = $state(false)

  const marking = $derived(markingRequested ? turnMarking : undefined)
  const notice = $derived(
    marking !== undefined && guess.status === 'handedIn' && marking.markedIndex === undefined && !marking.hasFreeSquare
      ? 'No te quedan casillas de este color'
      : undefined,
  )

  export function openForTurn() {
    showSheet(true)
  }

  function openToLook() {
    showSheet(false)
  }

  function showSheet(forTurn: boolean) {
    markingRequested = forTurn
    flushSync(() => (open = true))
    dialog.showModal()
  }

  function toggle(index: number) {
    if (turnMarking !== undefined && index === turnMarking.markedIndex) turnMarking.onundo()
    else if (marking !== undefined && !squares[index]?.marked) marking.onmark(index)
  }

  function isTurnMark(index: number) {
    return turnMarking !== undefined && index === turnMarking.markedIndex
  }
</script>

<button class="link" onclick={openToLook}>Mi cartón</button>

<dialog bind:this={dialog} class="sheet" aria-label="Mi cartón" onclose={() => (open = false)}>
  {#if open}
    <BoardScreen
      {squares}
      {bingoLines}
      {celebrations}
      {notice}
      ontoggle={toggle}
      removable={isTurnMark}
      onclose={() => dialog.close()}
    />
  {/if}
</dialog>

<style>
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
  }

  .sheet[open] {
    display: grid;
    justify-items: center;
  }

  .sheet::backdrop {
    background: rgb(18 8 46 / 0.7);
  }
</style>
