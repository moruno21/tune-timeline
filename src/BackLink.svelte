<script lang="ts">
  let { onclick }: { onclick: () => void } = $props()
</script>

<button class="link back" {onclick}>← Volver</button>

<style>
  .back {
    position: absolute;
    top: calc(env(safe-area-inset-top) + 16px);
    left: max(8px, env(safe-area-inset-left));
    text-decoration: none;
  }
</style>
