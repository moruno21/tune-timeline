<script lang="ts">
  import type { GameSettingsSummary } from './game-summary'
  import JoinCodePanel from './JoinCodePanel.svelte'
  import type { LinkedPlayer } from './linked/linked-game'
  import PlayerList from './PlayerList.svelte'

  let {
    joinCode,
    players,
    settings,
    onname,
    onstart,
  }: {
    joinCode: string
    players: LinkedPlayer[]
    settings: GameSettingsSummary | undefined
    onname: (name: string) => void
    onstart: (name: string) => void
  } = $props()

  let name = $state('')
  const blank = $derived(name.trim() === '')

  function start(event: SubmitEvent) {
    event.preventDefault()
    if (blank) return
    onstart(name)
  }
</script>

<form class="lobby" onsubmit={start}>
  <h1>Partida conectada</h1>
  <JoinCodePanel {joinCode} />
  {#if settings !== undefined}
    <section class="settings" aria-labelledby="fixed-settings">
      <h2 id="fixed-settings">Ajustes de esta partida</h2>
      <dl>
        <div class="row">
          <dt>Dificultad</dt>
          <dd>{settings.difficulty}</dd>
        </div>
        <div class="row">
          <dt>Mazos</dt>
          <dd>{settings.decks}</dd>
        </div>
        <div class="row">
          <dt>Décadas</dt>
          <dd>{settings.decades}</dd>
        </div>
      </dl>
      <p class="fixed">No se pueden cambiar mientras dure la partida. Para cambiarlos, sal de la partida.</p>
    </section>
  {/if}
  <label class="name">
    Tu nombre
    <input
      bind:value={name}
      onchange={() => !blank && onname(name)}
      maxlength="24"
      autocomplete="nickname"
      enterkeyhint="go"
    />
  </label>
  <PlayerList {players} />
  <button class="button primary start" type="submit" disabled={blank}>Empezar partida</button>
</form>

<style>
  .lobby {
    display: grid;
    gap: 16px;
    justify-items: center;
    width: min(100%, 420px);
    text-align: center;
  }

  h1 {
    margin: 0;
    font-size: 2.2rem;
  }

  .lobby :global(.qr) {
    width: min(48vw, 180px);
  }

  .settings {
    display: grid;
    gap: 10px;
    box-sizing: border-box;
    width: 100%;
    padding: 16px 20px;
    border-radius: var(--radius-panel);
    background: var(--surface);
    color: var(--ink);
    text-align: left;
  }

  h2 {
    margin: 0;
    font-size: 1rem;
  }

  dl {
    display: grid;
    gap: 6px;
    margin: 0;
  }

  .row {
    display: flex;
    justify-content: space-between;
    gap: 12px;
  }

  dt {
    opacity: 0.7;
  }

  dd {
    margin: 0;
    font-weight: 700;
    text-align: right;
  }

  .fixed {
    margin: 0;
    font-size: 0.9rem;
    opacity: 0.7;
  }

  .name {
    display: grid;
    gap: 8px;
    width: 100%;
    font-weight: 700;
    text-align: left;
  }

  input {
    box-sizing: border-box;
    width: 100%;
    padding: 14px 16px;
    border: none;
    border-radius: var(--radius-button);
    background: var(--surface);
    color: var(--ink);
    font: inherit;
  }

  input:focus-visible {
    outline: none;
  }

  .start {
    width: 100%;
    min-height: 64px;
  }
</style>
