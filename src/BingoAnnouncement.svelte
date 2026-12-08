<script lang="ts">
  let { caller }: { caller: string } = $props()
</script>

<p class="bingo-announcement" role="status">¡Bingo de {caller}!</p>

<style>
  .bingo-announcement {
    position: absolute;
    top: calc(env(safe-area-inset-top) + 64px);
    left: 50%;
    transform: translateX(-50%);
    max-width: calc(100vw - 32px);
    margin: 0;
    padding: 10px 20px;
    border-radius: var(--radius-pill);
    background: var(--surface);
    color: var(--ink);
    font-family: var(--font-display);
    font-size: 1.3rem;
    text-align: center;
    overflow-wrap: anywhere;
  }
</style>
