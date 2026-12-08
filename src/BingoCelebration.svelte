<script lang="ts">
  import confetti from 'canvas-confetti'
  import { onMount } from 'svelte'

  const BINGO_COLOURS = ['#e84fd8', '#2d9cff', '#ffe14d', '#2ecc71', '#c04bff', '#ffffff']

  let canvas: HTMLCanvasElement
  let messageShown = $state(true)

  onMount(() => {
    const fire = confetti.create(canvas, { resize: true, disableForReducedMotion: true })
    void fire({
      particleCount: 160,
      spread: 100,
      startVelocity: 45,
      origin: { y: 0.6 },
      colors: BINGO_COLOURS,
    })
    return () => fire.reset()
  })
</script>

<canvas bind:this={canvas} class="confetti" aria-hidden="true"></canvas>
{#if messageShown}
  <p class="bingo" role="status" onanimationend={() => (messageShown = false)}>¡Bingo!</p>
{/if}

<style>
  .confetti {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    z-index: 10;
  }

  .bingo {
    position: fixed;
    top: 40%;
    left: 50%;
    z-index: 11;
    margin: 0;
    color: var(--primary);
    font-family: var(--font-display);
    font-size: 4rem;
    text-shadow: 0 6px 0 var(--ink);
    pointer-events: none;
    animation: bingo-pop 2.2s cubic-bezier(0.34, 1.45, 0.64, 1) both;
  }

  @keyframes bingo-pop {
    0% {
      opacity: 0;
      transform: translate(-50%, -50%) scale(0.4);
    }
    20%,
    75% {
      opacity: 1;
      transform: translate(-50%, -50%) scale(1);
    }
    100% {
      opacity: 0;
      transform: translate(-50%, -50%) scale(1);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .bingo {
      animation: bingo-fade 2.2s linear both;
    }

    @keyframes bingo-fade {
      0%,
      75% {
        opacity: 1;
        transform: translate(-50%, -50%);
      }
      100% {
        opacity: 0;
        transform: translate(-50%, -50%);
      }
    }
  }
</style>
