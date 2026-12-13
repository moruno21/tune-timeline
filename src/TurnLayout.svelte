<script lang="ts">
  import type { Snippet } from 'svelte'
  import TurnStage, { type TurnStageView } from './TurnStage.svelte'

  let { stage, children }: { stage: TurnStageView; children: Snippet } = $props()
</script>

<section class="turn-layout">
  <TurnStage {stage} />
  {@render children()}
</section>

<style>
  .turn-layout {
    display: grid;
    gap: 10px;
    justify-items: center;
    align-content: start;
    width: min(100%, 420px);
    text-align: center;
  }
</style>
