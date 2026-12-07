<script lang="ts">
  import { cardColour } from './game/card-colour'
  import type { Card } from './game/game'

  let { card }: { card: Card } = $props()
</script>

<div class="flipper">
  <div class="back" aria-hidden="true">
    <span>♪</span>
  </div>
  <div class="front" style:--card-colour="var(--card-{cardColour(card.year)})">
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
    animation: flip-in 0.9s cubic-bezier(0.2, 0.8, 0.2, 1) both;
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
    color: var(--ink);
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
      animation: none;
    }
  }
</style>
