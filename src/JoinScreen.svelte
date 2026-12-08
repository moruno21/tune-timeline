<script lang="ts">
  import { untrack } from 'svelte'
  import type { JoinResult, LinkedGuest } from './linked/linked-game'

  let {
    initialJoinCode,
    join,
    oncreateboard,
    onjoined,
    onclose,
  }: {
    initialJoinCode: string
    join: (joinCode: string, name: string) => Promise<JoinResult>
    oncreateboard: () => void
    onjoined: (guest: LinkedGuest) => void
    onclose: () => void
  } = $props()

  let joinCode = $state(untrack(() => initialJoinCode))
  let name = $state('')
  let joining = $state(false)
  let error = $state<string | undefined>()
  let needsBoard = $state(false)
  const incomplete = $derived(joinCode.trim() === '' || name.trim() === '')

  async function submit(event?: SubmitEvent) {
    event?.preventDefault()
    if (incomplete || joining) return
    joining = true
    error = undefined
    try {
      const result = await join(joinCode, name)
      needsBoard = result.outcome === 'needs-board'
      if (result.outcome === 'unknown-join-code') error = 'No hay ninguna partida con ese código. Revísalo.'
      if (result.outcome === 'joined') onjoined(result.guest)
    } catch {
      error = 'No se pudo conectar. Inténtalo de nuevo.'
    } finally {
      joining = false
    }
  }

  function createBoardAndJoin() {
    oncreateboard()
    needsBoard = false
    void submit()
  }
</script>

<button class="link back" onclick={onclose}>← Volver</button>

{#if needsBoard}
  <section class="join">
    <h1>Necesitas un cartón</h1>
    <p class="notice">Crea tu cartón para jugar desde el primer turno.</p>
    <button class="button primary submit" onclick={createBoardAndJoin}>Crear cartón y unirme</button>
  </section>
{:else}
  <form class="join" onsubmit={submit}>
    <h1>Unirse a una partida</h1>
    <label>
      Código
      <input
        class="code"
        bind:value={joinCode}
        oninput={() => (error = undefined)}
        maxlength="4"
        autocapitalize="characters"
        autocomplete="off"
        spellcheck="false"
      />
    </label>
    <label>
      Tu nombre
      <input bind:value={name} maxlength="24" autocomplete="nickname" enterkeyhint="go" />
    </label>
    {#if error}
      <p class="error" role="alert">{error}</p>
    {/if}
    <button class="button primary submit" type="submit" disabled={incomplete || joining}>Unirse</button>
  </form>
{/if}

<style>
  .back {
    position: absolute;
    top: calc(env(safe-area-inset-top) + 16px);
    left: max(8px, env(safe-area-inset-left));
    text-decoration: none;
  }

  .join {
    display: grid;
    gap: 20px;
    justify-items: center;
    width: min(100%, 420px);
    text-align: center;
  }

  h1 {
    margin: 0;
    font-size: 2.2rem;
  }

  label {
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

  input.code {
    font-family: var(--font-display);
    font-size: 2rem;
    letter-spacing: 0.15em;
    text-align: center;
    text-transform: uppercase;
  }

  input:focus-visible {
    outline: none;
    box-shadow: var(--focus-ring);
  }

  .error {
    margin: 0;
    font-weight: 700;
  }

  .submit {
    width: 100%;
    min-height: 64px;
  }
</style>
