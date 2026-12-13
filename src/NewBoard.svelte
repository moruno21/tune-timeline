<script lang="ts">
  import ConfirmDialog from './ConfirmDialog.svelte'

  let { confirm, onstartnew }: { confirm: boolean; onstartnew: () => void } = $props()
</script>

<ConfirmDialog
  {confirm}
  title="¿Empezar un cartón nuevo?"
  body="Perderás las casillas marcadas."
  cancelLabel="Cancelar"
  confirmLabel="Empezar"
  onconfirm={onstartnew}
>
  {#snippet trigger(request)}
    <button class="button secondary new-board" onclick={request}>Nuevo cartón</button>
  {/snippet}
</ConfirmDialog>

<style>
  .new-board {
    width: 100%;
  }
</style>
