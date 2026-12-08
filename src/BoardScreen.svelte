<script lang="ts">
  import type { Square } from './board/board'

  let { squares, onclose }: { squares: Square[]; onclose: () => void } = $props()
</script>

<section class="board">
  <h2>Mi cartón</h2>
  <ul class="grid" aria-label="Cartón">
    {#each squares as square, index (index)}
      <li class="square" style:background="var(--sector-{square.colour})"></li>
    {/each}
  </ul>
  <button class="button primary close" onclick={onclose}>Listo</button>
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
    aspect-ratio: 1;
    border-radius: 10px;
    box-shadow: inset 0 -4px 0 rgb(18 8 46 / 0.2);
  }

  .close {
    width: 100%;
  }
</style>
