<script lang="ts">
  import type { Category } from './game/categories'

  let { categories, category }: { categories: readonly Category[]; category: Category } = $props()

  const RADIUS = 96
  const LABEL_RADIUS = 58
  const FULL_TURNS = 5
  const SECTOR_COLOURS = ['#ff3b5c', '#2d9cff', '#ffe14d', '#2ecc71', '#c04bff']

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

<div class="roulette" role="img" aria-label="Ruleta">
  <svg viewBox="-100 -112 200 212">
    <g class="wheel" style:--landing-rotation="{landingRotation}deg">
      {#each categories as sector, index (sector.id)}
        <path d={sectorPath(index)} fill={SECTOR_COLOURS[index % SECTOR_COLOURS.length]} />
        <text transform={labelTransform(index)}>{sector.label}</text>
      {/each}
      <circle r="10" />
    </g>
    <path class="pointer" d="M -9 -112 L 9 -112 L 0 -92 Z" />
  </svg>
</div>

<style>
  .roulette {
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
    animation: spin 3s cubic-bezier(0.12, 0.8, 0.2, 1) both;
  }

  path {
    stroke: var(--ink);
    stroke-width: 2;
  }

  text {
    fill: var(--ink);
    font-family: var(--font-display);
    font-size: 9px;
    text-anchor: middle;
    dominant-baseline: central;
  }

  circle {
    fill: var(--ink);
    stroke: var(--surface);
    stroke-width: 3;
  }

  .pointer {
    fill: var(--surface);
    stroke: var(--ink);
  }

  @keyframes spin {
    from {
      transform: rotate(0deg);
    }
    to {
      transform: rotate(var(--landing-rotation));
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .wheel {
      animation: none;
    }
  }
</style>
