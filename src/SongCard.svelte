<script lang="ts">
  import confetti from 'canvas-confetti'
  import { onMount } from 'svelte'
  import { CARD_COLOURS, cardColour, cardInk } from './game/card-colour'
  import type { Card } from './game/game'

  let { card }: { card: Card } = $props()

  const ARCADE_ACCENTS = ['#ffe14d', '#ff3b5c', '#2d9cff', '#2ecc71', '#c04bff', '#ffffff']

  const colour = $derived(cardColour(card.year))

  onMount(() => {
    void confetti({
      particleCount: 140,
      spread: 90,
      startVelocity: 45,
      origin: { y: 0.6 },
      colors: [CARD_COLOURS[colour], CARD_COLOURS[colour], ...ARCADE_ACCENTS],
      disableForReducedMotion: true,
    })
  })
</script>

<div class="flipper">
  <div class="back" aria-hidden="true">
    <span>♪</span>
  </div>
  <div
    class="front"
    style:--card-colour="var(--card-{colour})"
    style:--card-ink={cardInk(colour) === 'dark' ? 'var(--ink)' : 'var(--text)'}
  >
    <p class="artist">{card.artist}</p>
    <p class="year">{card.year}</p>
    <p class="title">{card.title}</p>
  </div>
</div>

<style>
  .flipper {
    position: relative;
    width: min(84vw, 340px);
    aspect-ratio: 3 / 4;
    transform-style: preserve-3d;
    animation: flip-in 0.9s cubic-bezier(0.34, 1.45, 0.64, 1) both;
  }

  .back,
  .front {
    position: absolute;
    inset: 0;
    border-radius: 24px;
    backface-visibility: hidden;
    -webkit-backface-visibility: hidden;
    box-sizing: border-box;
  }

  .back {
    display: grid;
    place-items: center;
    transform: rotateY(180deg);
    background: var(--surface);
    color: var(--background);
    font-size: 5rem;
  }

  .front {
    display: grid;
    grid-template-rows: 1fr auto 1fr;
    align-items: center;
    padding: 24px 20px;
    text-align: center;
    color: var(--card-ink);
    background: var(--card-colour);
    box-shadow: 0 8px 0 rgb(18 8 46 / 0.35);
  }

  p {
    margin: 0;
    overflow-wrap: anywhere;
  }

  .artist {
    align-self: start;
    font-size: 1.6rem;
    font-weight: 800;
  }

  .year {
    font-family: var(--font-display);
    font-size: clamp(4.5rem, 26vw, 7rem);
    font-weight: 400;
    line-height: 1;
  }

  .title {
    align-self: end;
    font-size: 1.5rem;
    font-weight: 700;
    font-style: italic;
  }

  @keyframes flip-in {
    from {
      transform: perspective(1200px) rotateY(180deg);
    }
    to {
      transform: perspective(1200px) rotateY(0deg);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .flipper {
      animation: fade-in 0.2s ease-out both;
    }
  }

  @keyframes fade-in {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }
</style>
