<script lang="ts">
  import { flushSync } from 'svelte'
  import type { Square } from './board/board'
  import BoardScreen from './BoardScreen.svelte'

  let {
    squares,
    bingoLines,
    celebrations,
    onunmark,
  }: {
    squares: Square[]
    bingoLines: number[][]
    celebrations: number
    onunmark: (index: number) => void
  } = $props()

  let dialog: HTMLDialogElement
  let open = $state(false)

  function openSheet() {
    flushSync(() => (open = true))
    dialog.showModal()
  }
</script>

<button class="link open-board" onclick={openSheet}>Mi cartón</button>

<dialog bind:this={dialog} class="sheet" aria-label="Mi cartón" onclose={() => (open = false)}>
  {#if open}
    <BoardScreen {squares} {bingoLines} {celebrations} ontoggle={onunmark} onclose={() => dialog.close()} />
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
