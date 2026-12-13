<script lang="ts">
  import JoinCodePanel from './JoinCodePanel.svelte'
  import type { LinkedHost, LinkedPlayer } from './linked/linked-game'
  import PlayerList from './PlayerList.svelte'

  let {
    host,
    players,
    onstart,
  }: { host: LinkedHost; players: LinkedPlayer[]; onstart: () => void } = $props()

  let name = $state('')
  const blank = $derived(name.trim() === '')

  function start(event: SubmitEvent) {
    event.preventDefault()
    if (blank) return
    void host.setName(name)
    onstart()
  }
</script>

<form class="lobby" onsubmit={start}>
  <h1>Partida conectada</h1>
  <JoinCodePanel joinCode={host.joinCode} />
  <label class="name">
    Tu nombre
    <input
      bind:value={name}
      onchange={() => !blank && host.setName(name)}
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
    box-shadow: var(--focus-ring);
  }

  .start {
    width: 100%;
    min-height: 64px;
  }
</style>
