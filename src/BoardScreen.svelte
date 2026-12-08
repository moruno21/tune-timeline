<script lang="ts">
  import { untrack } from 'svelte'
  import BingoCelebration from './BingoCelebration.svelte'
  import Board from './Board.svelte'
  import type { Square } from './board/board'
  import NewBoard from './NewBoard.svelte'

  let {
    squares,
    bingoLines,
    celebrations,
    onremove,
    newBoard,
    onclose,
  }: {
    squares: Square[]
    bingoLines: number[][]
    celebrations: number
    onremove: (index: number) => void
    newBoard: { confirm: boolean; onstartnew: () => void }
    onclose: () => void
  } = $props()

  const celebrationsBeforeOpening = untrack(() => celebrations)
</script>

{#key celebrations}
  {#if celebrations > celebrationsBeforeOpening}
    <BingoCelebration />
  {/if}
{/key}

<section class="board-screen">
  <h2>Mi cartón</h2>
  <Board {squares} {bingoLines} {onremove} />
  <button class="button primary close" onclick={onclose}>Listo</button>
  <NewBoard {...newBoard} />
</section>

<style>
  .board-screen {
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

  .close {
    width: 100%;
  }
</style>
