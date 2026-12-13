<script lang="ts" module>
  export type TurnAction = { label: string; onclick: () => void }

  export type TurnActionBar = { action?: TurnAction }
</script>

<script lang="ts">
  import type { Snippet } from 'svelte'
  import TurnStage, { type TurnStageView } from './TurnStage.svelte'

  let {
    stage,
    actionBar,
    children,
  }: { stage: TurnStageView; actionBar?: TurnActionBar; children: Snippet } = $props()
</script>

<section class="turn-layout" class:with-action-bar={actionBar !== undefined}>
  <TurnStage {stage} />
  {@render children()}
  {#if actionBar !== undefined}
    <div class="action-bar">
      {#if actionBar.action !== undefined}
        <button class="button primary" onclick={actionBar.action.onclick}>{actionBar.action.label}</button>
      {/if}
    </div>
  {/if}
</section>

<style>
  .turn-layout {
    --action-bar-height: 88px;

    display: grid;
    gap: 16px;
    justify-items: center;
    align-content: start;
    width: min(100%, 420px);
    text-align: center;
  }

  .turn-layout.with-action-bar {
    padding-bottom: var(--action-bar-height);
  }

  .action-bar {
    position: fixed;
    right: 0;
    bottom: 0;
    left: 0;
    z-index: 1;
    display: grid;
    justify-items: center;
    align-content: start;
    box-sizing: border-box;
    height: calc(var(--action-bar-height) + env(safe-area-inset-bottom));
    padding: 12px max(16px, env(safe-area-inset-right)) env(safe-area-inset-bottom) max(16px, env(safe-area-inset-left));
    background-color: var(--background);
    background-image: var(--background-stripes);
    background-size: 48px 48px;
    background-attachment: fixed;
    box-shadow: 0 -6px 16px rgb(18 8 46 / 0.35);
  }

  .action-bar .button {
    width: min(84vw, 340px);
  }
</style>
