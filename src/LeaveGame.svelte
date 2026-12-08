<script lang="ts">
  let { confirm, onleave }: { confirm: boolean; onleave: () => void } = $props()

  let dialog: HTMLDialogElement

  function requestLeave() {
    if (confirm) dialog.showModal()
    else onleave()
  }

  function leave() {
    dialog.close()
    onleave()
  }
</script>

<button class="link leave" onclick={requestLeave}>← Salir</button>

<dialog bind:this={dialog} aria-labelledby="leave-title" aria-describedby="leave-body">
  <h2 id="leave-title">¿Terminar la partida?</h2>
  <p id="leave-body">Volverás a la pantalla de inicio.</p>
  <div class="controls">
    <button class="button primary" onclick={() => dialog.close()}>Seguir jugando</button>
    <button class="button secondary" onclick={leave}>Terminar</button>
  </div>
</dialog>

<style>
  .leave {
    position: absolute;
    top: calc(env(safe-area-inset-top) + 16px);
    left: max(8px, env(safe-area-inset-left));
    text-decoration: none;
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
