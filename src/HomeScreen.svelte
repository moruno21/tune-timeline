<script lang="ts">
  let {
    allowedSongCount,
    onstart,
    onopensettings,
  }: { allowedSongCount: number; onstart: () => void; onopensettings: () => void } = $props()
</script>

<section class="home">
  <button class="button primary next" onclick={onstart} disabled={allowedSongCount === 0}>Siguiente canción</button>
  {#if allowedSongCount === 0}
    <p class="notice">Elige al menos un mazo y una década con canciones en Ajustes</p>
  {/if}
  <button class="link" onclick={onopensettings}>Ajustes</button>
</section>
