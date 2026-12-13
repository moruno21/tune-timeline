<script lang="ts">
  import ConfirmDialog from './ConfirmDialog.svelte'

  let { confirm, onleave }: { confirm: boolean; onleave: () => void } = $props()
</script>

<ConfirmDialog
  {confirm}
  title="¿Terminar la partida?"
  body="Volverás a la pantalla de inicio."
  cancelLabel="Seguir jugando"
  confirmLabel="Terminar"
  onconfirm={onleave}
>
  {#snippet trigger(request)}
    <button class="link" onclick={request}>← Salir</button>
  {/snippet}
</ConfirmDialog>
