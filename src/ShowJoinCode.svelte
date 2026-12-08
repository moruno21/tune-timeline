<script lang="ts">
  import JoinCodePanel from './JoinCodePanel.svelte'
  import type { LinkedPlayer } from './linked/linked-game'
  import PlayerList from './PlayerList.svelte'

  let { joinCode, players }: { joinCode: string; players: LinkedPlayer[] } = $props()

  let dialog: HTMLDialogElement
</script>

<button class="link show-code" onclick={() => dialog.showModal()}>Código {joinCode}</button>

<dialog bind:this={dialog} aria-label="Unirse a la partida">
  <JoinCodePanel {joinCode} />
  <PlayerList {players} />
  <button class="button primary close" onclick={() => dialog.close()}>Cerrar</button>
</dialog>

<style>
  .show-code {
    position: absolute;
    top: calc(env(safe-area-inset-top) + 16px);
    right: max(8px, env(safe-area-inset-right));
    text-decoration: none;
  }

  dialog {
    width: min(88vw, 380px);
    max-height: 90dvh;
    padding: 24px;
    border: none;
    border-radius: var(--radius-panel);
    background: var(--arcade-violet);
    color: var(--text);
    text-align: center;
    box-shadow: 0 8px 0 rgb(18 8 46 / 0.35);
  }

  dialog[open] {
    display: grid;
    gap: 20px;
    justify-items: center;
  }

  dialog::backdrop {
    background: rgb(18 8 46 / 0.7);
  }

  .close {
    width: 100%;
  }
</style>
