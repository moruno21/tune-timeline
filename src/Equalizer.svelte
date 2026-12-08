<script lang="ts">
  let { active }: { active: boolean } = $props()

  const BAR_COLOURS = [
    'var(--sector-pink)',
    'var(--sector-blue)',
    'var(--sector-yellow)',
    'var(--sector-green)',
    'var(--sector-purple)',
    'var(--sector-pink)',
    'var(--sector-blue)',
  ]
</script>

<div class="equalizer" class:active aria-hidden="true">
  {#each BAR_COLOURS as colour, index (index)}
    <span style:background={colour} style:animation-delay="{index * -0.17}s"></span>
  {/each}
</div>

<style>
  .equalizer {
    display: flex;
    align-items: flex-end;
    justify-content: center;
    gap: 10px;
    height: 160px;
    width: min(80vw, 320px);
  }

  span {
    flex: 1;
    height: 100%;
    border-radius: 10px;
    box-shadow: inset 0 -6px 0 rgb(18 8 46 / 0.25);
    transform: scaleY(0.15);
    transform-origin: bottom;
    animation: bounce 0.9s ease-in-out infinite alternate;
  }

  .equalizer:not(.active) span {
    animation-play-state: paused;
    opacity: 0.6;
  }

  @media (prefers-reduced-motion: reduce) {
    span {
      animation-name: breathe;
      animation-duration: 2.4s;
    }
  }

  @keyframes bounce {
    0% {
      transform: scaleY(0.15);
    }
    35% {
      transform: scaleY(0.9);
    }
    65% {
      transform: scaleY(0.4);
    }
    100% {
      transform: scaleY(1);
    }
  }

  @keyframes breathe {
    from {
      transform: scaleY(0.5);
    }
    to {
      transform: scaleY(0.6);
    }
  }
</style>
