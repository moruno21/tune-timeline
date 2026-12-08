<script lang="ts">
  import { flushSync } from 'svelte'
  import type { Guess, Square } from './board/board'
  import BoardScreen from './BoardScreen.svelte'
  import type { GuessActions } from './GuessField.svelte'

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
    guessLocked,
    guessActions,
    onunmark,
    turnMarking,
    confirmStartNew,
    onstartnew,
  }: {
    squares: Square[]
    bingoLines: number[][]
    celebrations: number
    guess: Guess
    guessLocked: boolean
    guessActions: GuessActions
    onunmark: (index: number) => void
    turnMarking?: TurnMarkingView
    confirmStartNew: boolean
    onstartnew: () => void
  } = $props()

  let dialog: HTMLDialogElement
  let open = $state(false)
  let markingRequested = $state(false)

  const marking = $derived(markingRequested ? turnMarking : undefined)
  const notice = $derived(
    marking !== undefined && guess.status === 'accepted' && marking.markedIndex === undefined && !marking.hasFreeSquare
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
    if (marking !== undefined && index === marking.markedIndex) marking.onundo()
    else if (marking === undefined || squares[index]?.marked) onunmark(index)
    else marking.onmark(index)
  }
</script>

<button class="link open-board" onclick={openToLook}>Mi cartón</button>

<dialog bind:this={dialog} class="sheet" aria-label="Mi cartón" onclose={() => (open = false)}>
  {#if open}
    <BoardScreen
      {squares}
      {bingoLines}
      {celebrations}
      {guess}
      {guessLocked}
      {guessActions}
      {notice}
      ontoggle={toggle}
      {confirmStartNew}
      {onstartnew}
      onclose={() => dialog.close()}
    />
  {/if}
</dialog>

<style>
  .open-board {
    position: absolute;
    top: calc(env(safe-area-inset-top) + 16px);
    right: max(8px, env(safe-area-inset-right));
    text-decoration: none;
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
  }

  .sheet[open] {
    display: grid;
    justify-items: center;
  }

  .sheet::backdrop {
    background: rgb(18 8 46 / 0.7);
  }
</style>
