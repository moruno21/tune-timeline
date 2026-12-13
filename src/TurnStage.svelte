<script lang="ts" module>
  import type { Category } from './game/categories'
  import type { Card, Playback } from './game/game'

  export type SnippetStageControls = {
    playback: Playback
    onreplay: () => void
    onpause: () => void
    onresume: () => void
  }

  export type TurnStageView =
    | { phase: 'roulette'; categories: readonly Category[]; category: Category }
    | { phase: 'countdown'; category: Category }
    | { phase: 'snippet'; category: Category; playing: boolean; controls?: SnippetStageControls }
    | { phase: 'card'; category: Category; card: Card }
</script>

<script lang="ts">
  import { fade } from 'svelte/transition'
  import { categoryColour } from './game/categories'
  import Equalizer from './Equalizer.svelte'
  import Roulette from './Roulette.svelte'
  import SnippetControls from './SnippetControls.svelte'
  import SongCard from './SongCard.svelte'

  let { stage }: { stage: TurnStageView } = $props()

  const CROSS_FADE_MILLISECONDS = 200

  function crossFadeDuration(): number {
    const reducedMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
    return reducedMotion ? 0 : CROSS_FADE_MILLISECONDS
  }
</script>

{#snippet categoryLabel(category: Category)}
  <p class="category" style:background="var(--sector-{categoryColour(category.id)})">{category.label}</p>
{/snippet}

<div class="stage">
  {#key stage.phase}
    <div class="phase {stage.phase}" transition:fade={{ duration: crossFadeDuration() }}>
      {#if stage.phase === 'roulette'}
        <Roulette categories={stage.categories} category={stage.category} />
      {:else if stage.phase === 'countdown'}
        {@render categoryLabel(stage.category)}
        <div class="countdown-numbers" aria-hidden="true">
          <span>3</span>
          <span>2</span>
          <span class="last">1</span>
        </div>
        <p class="visually-hidden" role="status">Prepárate</p>
      {:else if stage.phase === 'snippet'}
        {@render categoryLabel(stage.category)}
        <Equalizer active={stage.playing} />
        {#if stage.controls !== undefined}
          <SnippetControls {...stage.controls} />
        {/if}
      {:else}
        <SongCard card={stage.card} />
        {@render categoryLabel(stage.category)}
      {/if}
    </div>
  {/key}
</div>

<style>
  .stage {
    display: grid;
    width: 100%;
    height: 208px;
  }

  .phase {
    grid-area: 1 / 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-width: 0;
  }

  .phase.card {
    flex-direction: row;
    gap: 16px;
  }

  .category {
    margin: 0;
    padding: 4px 18px;
    border-radius: var(--radius-pill);
    font-family: var(--font-display);
    font-size: 1.4rem;
    line-height: 1.2;
    color: var(--ink);
    box-shadow: 0 4px 0 rgb(18 8 46 / 0.35);
  }

  .phase.card .category {
    max-width: 40%;
    text-align: center;
  }

  .countdown-numbers {
    display: grid;
    place-items: center;
    height: 140px;
  }

  .countdown-numbers span {
    grid-area: 1 / 1;
    font-family: var(--font-display);
    font-size: 6rem;
    line-height: 1;
    text-shadow: 0 6px 0 rgb(18 8 46 / 0.35);
    opacity: 0;
    animation: count 1s ease-out both;
  }

  .countdown-numbers span:nth-child(2) {
    animation-delay: 1s;
  }

  .countdown-numbers span.last {
    animation-name: count-last;
    animation-delay: 2s;
  }

  @keyframes count {
    0% {
      opacity: 0;
      transform: scale(1.4);
    }
    20%,
    80% {
      opacity: 1;
      transform: scale(1);
    }
    100% {
      opacity: 0;
      transform: scale(1);
    }
  }

  @keyframes count-last {
    0% {
      opacity: 0;
      transform: scale(1.4);
    }
    20%,
    100% {
      opacity: 1;
      transform: scale(1);
    }
  }

  @keyframes count-still {
    0%,
    99% {
      opacity: 1;
    }
    100% {
      opacity: 0;
    }
  }

  @keyframes appear-last {
    to {
      opacity: 1;
    }
  }

  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  @media (prefers-reduced-motion: reduce) {
    .countdown-numbers span {
      animation-name: count-still;
      animation-timing-function: step-end;
      animation-fill-mode: forwards;
    }

    .countdown-numbers span.last {
      animation: appear-last 0s linear 2s forwards;
    }
  }
</style>
