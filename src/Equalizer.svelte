<script lang="ts">
  let { active }: { active: boolean } = $props()

  const BAR_COUNT = 7
</script>

<div class="equalizer" class:active aria-hidden="true">
  {#each { length: BAR_COUNT }, index}
    <span style:animation-delay="{index * -0.17}s"></span>
  {/each}
</div>

<style>
  .equalizer {
    display: flex;
    align-items: flex-end;
    justify-content: center;
    gap: 8px;
    height: 160px;
    width: min(80vw, 320px);
  }

  span {
    flex: 1;
    height: 100%;
    border-radius: 6px;
    background: linear-gradient(to top, var(--neon-pink), var(--neon-cyan));
    box-shadow: 0 0 16px var(--neon-pink);
    transform: scaleY(0.12);
    transform-origin: bottom;
    animation: bounce 0.9s ease-in-out infinite alternate;
  }

  .equalizer:not(.active) span {
    animation: none;
    opacity: 0.5;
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
</style>
