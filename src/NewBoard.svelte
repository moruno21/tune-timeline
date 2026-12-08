<script lang="ts">
  let { confirm, onstartnew }: { confirm: boolean; onstartnew: () => void } = $props()

  let dialog: HTMLDialogElement

  function requestNewBoard() {
    if (confirm) dialog.showModal()
    else onstartnew()
  }

  function startNew() {
    dialog.close()
    onstartnew()
  }
</script>

<button class="button secondary new-board" onclick={requestNewBoard}>Nuevo cartón</button>

<dialog bind:this={dialog} aria-labelledby="new-board-title" aria-describedby="new-board-body">
  <h2 id="new-board-title">¿Empezar un cartón nuevo?</h2>
  <p id="new-board-body">Perderás las casillas marcadas.</p>
  <div class="controls">
    <button class="button primary" onclick={() => dialog.close()}>Cancelar</button>
    <button class="button secondary" onclick={startNew}>Empezar</button>
  </div>
</dialog>

<style>
  .new-board {
    width: 100%;
  }

  dialog {
    width: min(84vw, 340px);
    padding: 24px;
    border: none;
    border-radius: var(--radius-panel);
    background: var(--arcade-violet);
    color: var(--text);
    text-align: center;
    box-shadow: 0 8px 0 rgb(18 8 46 / 0.35);
  }

  dialog::backdrop {
    background: rgb(18 8 46 / 0.7);
  }

  h2 {
    margin: 0 0 8px;
    font-size: 1.8rem;
  }

  p {
    margin: 0 0 24px;
    color: var(--text-muted);
  }

  .controls {
    width: 100%;
  }
</style>
