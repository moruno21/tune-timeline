<script lang="ts" module>
  export type GuessActions = {
    onwrite: (text: string) => void
    onhandin: () => void
  }
</script>

<script lang="ts">
  import type { Guess } from './board/board'

  let {
    guess,
    locked = false,
    marked = false,
    onwrite,
    onhandin,
  }: { guess: Guess; locked?: boolean; marked?: boolean } & GuessActions = $props()

  const blank = $derived(guess.text.trim() === '')

  function handIn(event: SubmitEvent) {
    event.preventDefault()
    onhandin()
  }
</script>

{#if locked}
  <p class="collapsed" role="status">
    {#if marked}
      Casilla marcada en este turno
    {:else if guess.status === 'handedIn'}
      Tu respuesta: <strong>{guess.text}</strong>
    {:else}
      Sin respuesta entregada
    {/if}
  </p>
{:else}
  <form class="guess" onsubmit={handIn}>
    <label for="guess-text">Tu respuesta</label>
    <input
      id="guess-text"
      type="text"
      autocomplete="off"
      placeholder="Escribe tu respuesta"
      value={guess.text}
      readonly={guess.status !== 'draft'}
      oninput={(event) => onwrite(event.currentTarget.value)}
    />
    {#if marked}
      <p class="hint" role="status">Casilla marcada en este turno</p>
    {:else if guess.status === 'draft'}
      <button class="button primary" type="submit" disabled={blank}>Entregar</button>
    {:else}
      <p class="hint" role="status">Respuesta entregada</p>
    {/if}
  </form>
{/if}

<style>
  .guess {
    box-sizing: border-box;
    width: min(100%, 420px);
    display: grid;
    gap: 10px;
    text-align: left;
  }

  label {
    font-weight: 700;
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

  input:read-only {
    opacity: 0.85;
    font-weight: 700;
  }

  input:focus-visible {
    outline: none;
    box-shadow: var(--focus-ring);
  }

  .collapsed {
    box-sizing: border-box;
    width: min(100%, 420px);
    margin: 0;
    color: var(--text-muted);
    overflow-wrap: anywhere;
  }

  .collapsed strong {
    color: var(--text);
  }

  .hint {
    margin: 0;
    color: var(--text-muted);
    text-align: center;
  }
</style>
