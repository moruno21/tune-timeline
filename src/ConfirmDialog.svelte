<script lang="ts">
  import type { Snippet } from 'svelte'

  let {
    confirm,
    title,
    body,
    cancelLabel,
    confirmLabel,
    onconfirm,
    trigger,
  }: {
    confirm: boolean
    title: string
    body: string
    cancelLabel: string
    confirmLabel: string
    onconfirm: () => void
    trigger: Snippet<[() => void]>
  } = $props()

  const id = $props.id()
  let dialog: HTMLDialogElement

  function request() {
    if (confirm) dialog.showModal()
    else onconfirm()
  }

  function accept() {
    dialog.close()
    onconfirm()
  }
</script>

{@render trigger(request)}

<dialog bind:this={dialog} aria-labelledby="{id}-title" aria-describedby="{id}-body">
  <h2 id="{id}-title">{title}</h2>
  <p id="{id}-body">{body}</p>
  <div class="controls">
    <button class="button primary" onclick={() => dialog.close()}>{cancelLabel}</button>
    <button class="button secondary" onclick={accept}>{confirmLabel}</button>
  </div>
</dialog>

<style>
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
