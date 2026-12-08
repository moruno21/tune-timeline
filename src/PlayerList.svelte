<script lang="ts">
  import type { LinkedPlayer } from './linked/linked-game'

  let { players }: { players: LinkedPlayer[] } = $props()
</script>

<section class="players" aria-label="Jugadores">
  <h2>Jugadores ({players.length})</h2>
  {#if players.length === 0}
    <p class="notice">Todavía no se ha unido nadie</p>
  {:else}
    <ul>
      {#each players as player, index (index)}
        <li>
          {player.name}
          {#if player.host}<span class="tag">Anfitrión</span>{/if}
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .players {
    display: grid;
    gap: 10px;
    width: 100%;
    text-align: left;
  }

  h2 {
    margin: 0;
    font-size: 1.3rem;
  }

  ul {
    display: grid;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 12px 16px;
    border-radius: var(--radius-button);
    background: var(--surface);
    color: var(--ink);
    font-weight: 700;
    overflow-wrap: anywhere;
  }

  .tag {
    font-size: 0.8rem;
    font-weight: 800;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    opacity: 0.6;
  }
</style>
