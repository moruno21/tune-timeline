<script lang="ts">
  import type { Playback } from './game/game'

  let {
    playback,
    onreplay,
    onpause,
    onresume,
  }: { playback: Playback; onreplay: () => void; onpause: () => void; onresume: () => void } = $props()
</script>

<div class="snippet-controls">
  <button class="icon" aria-label="Repetir fragmento" onclick={onreplay}>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 12a8 8 0 1 0 2.34-5.66" />
      <path d="M4 4v4.5h4.5" />
    </svg>
  </button>
  {#if playback === 'running'}
    <button class="icon" aria-label="Pausar fragmento" onclick={onpause}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M9 5v14M15 5v14" />
      </svg>
    </button>
  {:else if playback === 'paused'}
    <button class="icon" aria-label="Reanudar fragmento" onclick={onresume}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path class="filled" d="M8 5l11 7-11 7z" />
      </svg>
    </button>
  {/if}
</div>

<style>
  .snippet-controls {
    display: flex;
    justify-content: center;
    gap: 12px;
  }

  .icon {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    padding: 0;
    border: none;
    border-radius: var(--radius-pill);
    background: var(--secondary);
    color: var(--secondary-ink);
  }

  .icon:active {
    transform: scale(0.92);
  }

  svg {
    width: 22px;
    height: 22px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .filled {
    fill: currentColor;
  }
</style>
