<script lang="ts">
  import { cardColour } from './game/card-colour'
  import type { Card } from './game/game'

  let { card }: { card: Card } = $props()
</script>

<div class="flipper">
  <div class="back" aria-hidden="true">
    <span>♪</span>
  </div>
  <div class="front neon-{cardColour(card.year)}">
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
    background: repeating-linear-gradient(45deg, #1a1030 0 14px, #24143f 14px 28px);
    border: 3px solid var(--neon-pink);
    box-shadow: 0 0 32px var(--neon-pink);
    color: var(--neon-pink);
    font-size: 5rem;
  }

  .front {
    display: grid;
    grid-template-rows: 1fr auto 1fr;
    align-items: center;
    padding: 24px 20px;
    text-align: center;
    color: #0b0b12;
    background: var(--card-colour);
    box-shadow:
      0 0 24px var(--card-colour),
      0 0 64px var(--card-colour);
  }

  p {
    margin: 0;
    overflow-wrap: anywhere;
  }

  .artist {
    align-self: start;
    font-size: 1.6rem;
    font-weight: 700;
  }

  .year {
    font-size: clamp(4.5rem, 26vw, 7rem);
    font-weight: 900;
    line-height: 1;
    letter-spacing: -0.03em;
  }

  .title {
    align-self: end;
    font-size: 1.5rem;
    font-weight: 600;
    font-style: italic;
  }

  .neon-gold {
    --card-colour: #ffc53d;
  }
  .neon-yellow {
    --card-colour: #fff23d;
  }
  .neon-orange {
    --card-colour: #ff8a1f;
  }
  .neon-pink {
    --card-colour: #ff4fb8;
  }
  .neon-violet {
    --card-colour: #b26bff;
  }
  .neon-cyan {
    --card-colour: #2ef2ff;
  }
  .neon-lime {
    --card-colour: #9dff2e;
  }
  .neon-red {
    --card-colour: #ff3b4a;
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
