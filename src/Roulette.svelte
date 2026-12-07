<script lang="ts">
  import type { Category } from './game/categories'

  let { categories, category }: { categories: readonly Category[]; category: Category } = $props()

  const RADIUS = 96
  const LABEL_RADIUS = 58
  const FULL_TURNS = 5
  const SECTOR_COLOURS = [
    'var(--sector-red)',
    'var(--sector-blue)',
    'var(--sector-yellow)',
    'var(--sector-green)',
    'var(--sector-purple)',
  ]

  const sectorAngle = $derived(360 / categories.length)
  const landingIndex = $derived(Math.max(0, categories.findIndex((candidate) => candidate.id === category.id)))
  const landingRotation = $derived(FULL_TURNS * 360 - (landingIndex + 0.5) * sectorAngle)

  function pointAt(angle: number, radius: number): string {
    const radians = (angle * Math.PI) / 180
    return `${radius * Math.sin(radians)} ${-radius * Math.cos(radians)}`
  }

  function sectorPath(index: number): string {
    const start = index * sectorAngle
    const end = start + sectorAngle
    return `M 0 0 L ${pointAt(start, RADIUS)} A ${RADIUS} ${RADIUS} 0 0 1 ${pointAt(end, RADIUS)} Z`
  }

  function labelTransform(index: number): string {
    const middle = (index + 0.5) * sectorAngle
    return middle > 180
      ? `rotate(${middle + 90}) translate(${-LABEL_RADIUS} 0)`
      : `rotate(${middle - 90}) translate(${LABEL_RADIUS} 0)`
  }
</script>

<div class="roulette">
  <svg viewBox="-104 -116 208 220" role="img" aria-label="Ruleta">
    <circle class="rim" r="102" />
    <g class="wheel" style:--landing-rotation="{landingRotation}deg">
      {#each categories as sector, index (sector.id)}
        <path class="sector" d={sectorPath(index)} style:fill={SECTOR_COLOURS[index % SECTOR_COLOURS.length]} />
        <text transform={labelTransform(index)}>{sector.label}</text>
      {/each}
    </g>
    <circle class="hub" r="14" />
    <path class="pointer" d="M -11 -116 L 11 -116 L 0 -90 Z" />
  </svg>
  <p class="landed" aria-live="polite">{category.label}</p>
</div>

<style>
  .roulette {
    display: grid;
    gap: 20px;
    justify-items: center;
    width: min(84vw, 340px);
  }

  svg {
    display: block;
    width: 100%;
    height: auto;
  }

  .wheel {
    transform-origin: 0 0;
    transform: rotate(var(--landing-rotation));
    animation: spin 2.4s cubic-bezier(0.12, 0.8, 0.2, 1) both;
  }

  .rim {
    fill: var(--ink);
  }

  .sector {
    stroke: var(--ink);
    stroke-width: 2.5;
    stroke-linejoin: round;
  }

  text {
    fill: var(--ink);
    font-family: var(--font-display);
    font-size: 10px;
    text-anchor: middle;
    dominant-baseline: central;
  }

  .hub {
    fill: var(--ink);
    stroke: var(--surface);
    stroke-width: 4;
  }

  .pointer {
    fill: var(--surface);
    stroke: var(--ink);
    stroke-width: 3;
    stroke-linejoin: round;
  }

  .landed {
    margin: 0;
    font-family: var(--font-display);
    font-size: clamp(2.2rem, 11vw, 3rem);
    line-height: 1.05;
    text-align: center;
    color: var(--text);
    text-shadow: 0 4px 0 rgb(18 8 46 / 0.35);
    animation: land 0.35s cubic-bezier(0.34, 1.56, 0.64, 1) 2.4s both;
  }

  @keyframes spin {
    from {
      transform: rotate(0deg);
    }
    to {
      transform: rotate(var(--landing-rotation));
    }
  }

  @keyframes land {
    from {
      opacity: 0;
      transform: scale(0.6);
    }
    to {
      opacity: 1;
      transform: scale(1);
    }
  }

  @keyframes settle {
    from {
      transform: rotate(calc(var(--landing-rotation) - 20deg));
    }
    to {
      transform: rotate(var(--landing-rotation));
    }
  }

  @keyframes appear {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .wheel {
      animation: settle 0.4s ease-out both;
    }

    .landed {
      animation: appear 0.2s ease-out 0.4s both;
    }
  }
</style>
