<script lang="ts" module>
  export type GuessActions = {
    onwrite: (text: string) => void
    onhandin: () => void
    onaccept: () => void
    onreject: () => void
  }
</script>

<script lang="ts">
  import type { Guess } from './board/board'

  let {
    guess,
    locked = false,
    onwrite,
    onhandin,
    onaccept,
    onreject,
  }: { guess: Guess; locked?: boolean } & GuessActions = $props()

  const blank = $derived(guess.text.trim() === '')

  function handIn(event: SubmitEvent) {
    event.preventDefault()
    onhandin()
  }
</script>

<form class="guess" onsubmit={handIn}>
  <label for="guess-text">Tu respuesta</label>
  <input
    id="guess-text"
    type="text"
    autocomplete="off"
    placeholder="Escribe tu respuesta"
    value={guess.text}
    readonly={guess.status !== 'draft' || locked}
    oninput={(event) => onwrite(event.currentTarget.value)}
  />
  {#if guess.status === 'draft' && locked}
    <p class="hint" role="status">Sin respuesta en este turno</p>
  {:else if guess.status === 'draft'}
    <button class="button primary" type="submit" disabled={blank}>Entregar</button>
  {:else if guess.status === 'handedIn'}
    <p class="hint" role="status">Respuesta entregada. ¿La da por buena la mesa?</p>
    <div class="judgement">
      <button class="button primary" type="button" onclick={onaccept}>Aceptar</button>
      <button class="button secondary" type="button" onclick={onreject}>Rechazar</button>
    </div>
  {:else}
    <p class="hint" role="status">Respuesta aceptada: marca una casilla libre</p>
  {/if}
</form>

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

  .hint {
    margin: 0;
    color: var(--text-muted);
    text-align: center;
  }

  .judgement {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
</style>
