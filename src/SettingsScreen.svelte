<script lang="ts">
  import { untrack } from 'svelte'
  import { cardColour } from './game/card-colour'
  import type { Difficulty } from './game/categories'
  import type { RejectionReason } from './game/deck'
  import { IMPORTED_DECK_ID, type Game } from './game/game'

  let { game, onclose }: { game: Game; onclose: () => void } = $props()

  const REJECTION_MESSAGES: Record<RejectionReason, string> = {
    'invalid-spotify-link': 'Enlace de Spotify no válido',
    'invalid-year': 'Año no válido',
    'duplicate-song': 'Canción repetida',
  }

  const DIFFICULTY_OPTIONS: { difficulty: Difficulty; label: string }[] = [
    { difficulty: 'beginners', label: 'Principiantes' },
    { difficulty: 'experts', label: 'Expertos' },
  ]

  let settingsNotice = $state<string | undefined>()
  let rejectedRows = $state(untrack(() => game.rejectedRows))
  let silentSongs = $state(untrack(() => game.silentSongs))
  let difficulty = $state<Difficulty>(untrack(() => game.difficulty))
  let linked = $state(untrack(() => game.linked))
  let decks = $state(untrack(() => game.decks))
  let decades = $state(untrack(() => game.decades))
  let allowedSongCount = $state(untrack(() => game.allowedSongCount))
  let importedDeck = $derived(decks.find(({ id }) => id === IMPORTED_DECK_ID))

  function chooseDifficulty(chosen: Difficulty) {
    game.setDifficulty(chosen)
    difficulty = game.difficulty
  }

  function chooseLinked(chosen: boolean) {
    game.setLinked(chosen)
    linked = game.linked
  }

  function refreshDecks() {
    decks = game.decks
    decades = game.decades
    allowedSongCount = game.allowedSongCount
  }

  function toggleDeck(deckId: string, selected: boolean) {
    game.setDeckSelected(deckId, selected)
    refreshDecks()
  }

  function toggleDecade(decade: number, allowed: boolean) {
    game.setDecadeAllowed(decade, allowed)
    refreshDecks()
  }

  function decadeLabel(decade: number) {
    return decade < 2000 ? `${decade % 100}s` : `${decade}s`
  }

  function reshuffleFromSettings() {
    game.reshuffle()
    settingsNotice = 'Mazo barajado'
  }

  async function importDeckFromFile(event: Event & { currentTarget: HTMLInputElement }) {
    const input = event.currentTarget
    const file = input.files?.[0]
    if (!file) return
    try {
      settingsNotice = game.importDeck(await file.text(), file.name)
        ? `Mazo importado: ${file.name}`
        : 'El CSV no tiene ninguna canción válida'
    } catch {
      settingsNotice = 'No se pudo importar el CSV'
    }
    input.value = ''
    rejectedRows = game.rejectedRows
    silentSongs = game.silentSongs
    refreshDecks()
  }

  function removeImportedDeckFromSettings() {
    game.removeImportedDeck()
    rejectedRows = game.rejectedRows
    silentSongs = game.silentSongs
    refreshDecks()
    settingsNotice = 'Mazo importado eliminado'
  }
</script>

<section class="settings">
  <h1>Partida</h1>
  <section class="group">
    <h2>Dificultad</h2>
    <div class="segmented" role="group" aria-label="Dificultad">
      {#each DIFFICULTY_OPTIONS as option (option.difficulty)}
        <button
          class="segment"
          aria-pressed={difficulty === option.difficulty}
          onclick={() => chooseDifficulty(option.difficulty)}
        >
          {option.label}
        </button>
      {/each}
    </div>
  </section>
  <section class="group">
    <h2>Modo</h2>
    <div class="segmented" role="group" aria-label="Modo">
      <button class="segment" aria-pressed={!linked} onclick={() => chooseLinked(false)}>Un móvil</button>
      <button class="segment" aria-pressed={linked} onclick={() => chooseLinked(true)}>Conectada</button>
    </div>
  </section>
  <section class="group">
    <h2>Mazos</h2>
    <div class="chips" role="group" aria-label="Mazos">
      {#each decks as deck (deck.id)}
        <button class="chip" aria-pressed={deck.selected} onclick={() => toggleDeck(deck.id, !deck.selected)}>
          {deck.name}
          <span class="count">{game.deckSongCount(deck.id)}</span>
        </button>
      {/each}
    </div>
  </section>
  <section class="group">
    <h2>Décadas</h2>
    <div class="chips" role="group" aria-label="Décadas">
      {#each decades as choice (choice.decade)}
        <button
          class="chip decade"
          style:--decade-colour="var(--card-{cardColour(choice.decade)})"
          aria-pressed={choice.allowed}
          onclick={() => toggleDecade(choice.decade, !choice.allowed)}
        >
          {decadeLabel(choice.decade)}
        </button>
      {/each}
    </div>
  </section>
  <p class="song-count" aria-live="polite">
    {allowedSongCount === 1 ? '1 canción en juego' : `${allowedSongCount} canciones en juego`}
  </p>
  <details class="more">
    <summary>Más opciones</summary>
    <div class="more-content">
      <div class="actions">
        <label class="button secondary file-button">
          Importar CSV
          <input type="file" accept=".csv,text/csv" onchange={importDeckFromFile} />
        </label>
        <button class="button secondary" onclick={reshuffleFromSettings}>Barajar de nuevo</button>
        {#if importedDeck}
          <button class="link" onclick={removeImportedDeckFromSettings}>Eliminar el mazo {importedDeck.name}</button>
        {/if}
        {#if settingsNotice}
          <p class="notice" role="status">{settingsNotice}</p>
        {/if}
      </div>
      <section class="group">
        <h2>Filas descartadas del CSV ({rejectedRows.length})</h2>
        {#if rejectedRows.length === 0}
          <p class="notice">Todas las filas del CSV son válidas</p>
        {:else}
          <ul>
            {#each rejectedRows as rejected (rejected.line)}
              <li>
                <strong>Línea {rejected.line}: {REJECTION_MESSAGES[rejected.reason]}</strong>
                <code>{rejected.row}</code>
              </li>
            {/each}
          </ul>
        {/if}
      </section>
      <section class="group">
        <h2>Canciones sin audio ({silentSongs.length})</h2>
        {#if silentSongs.length === 0}
          <p class="notice">Todas las canciones tienen audio</p>
        {:else}
          <ul>
            {#each silentSongs as song, index (index)}
              <li>{song.artist} · {song.title} · {song.year}</li>
            {/each}
          </ul>
        {/if}
      </section>
    </div>
  </details>
  <button class="button primary done" onclick={onclose}>Listo</button>
</section>

<style>
  .settings {
    width: min(100%, 420px);
  }

  h1 {
    margin: 0;
    font-size: 2.4rem;
  }

  h2 {
    margin: 0;
    font-size: 1.3rem;
  }

  .group {
    display: grid;
    gap: 12px;
    width: 100%;
    text-align: left;
  }

  .segmented {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    max-width: 100%;
    overflow-wrap: anywhere;
    text-align: left;
  }

  .count {
    padding: 2px 8px;
    border-radius: var(--radius-pill);
    background: rgb(18 8 46 / 0.2);
    font-size: 0.85rem;
  }

  .chip.decade[aria-pressed='true'] {
    background: var(--decade-colour);
    color: var(--ink);
  }

  .song-count {
    margin: 0;
    font-family: var(--font-display);
    font-size: 1.4rem;
  }

  .more {
    width: 100%;
    border-radius: var(--radius-panel);
    background: rgb(18 8 46 / 0.25);
    text-align: left;
  }

  summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 56px;
    padding: 0 20px;
    border-radius: var(--radius-panel);
    font-family: var(--font-display);
    font-size: 1.2rem;
    cursor: pointer;
    list-style: none;
  }

  summary::-webkit-details-marker {
    display: none;
  }

  summary::after {
    content: '▾';
    transition: transform 0.15s ease-out;
  }

  .more[open] summary::after {
    transform: rotate(180deg);
  }

  summary:focus-visible {
    outline: none;
    box-shadow: var(--focus-ring);
  }

  .more-content {
    display: grid;
    gap: 24px;
    padding: 4px 20px 20px;
  }

  .actions {
    display: grid;
    gap: 16px;
  }

  .file-button {
    position: relative;
    cursor: pointer;
  }

  .file-button input {
    position: absolute;
    width: 1px;
    height: 1px;
    opacity: 0;
  }

  ul {
    display: grid;
    gap: 8px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    display: grid;
    gap: 4px;
    padding: 12px;
    border-radius: var(--radius-button);
    background: var(--surface);
    color: var(--ink);
  }

  code {
    font-size: 0.85rem;
    overflow-wrap: anywhere;
  }

  .group .notice {
    text-align: left;
  }

  .done {
    width: 100%;
    min-height: 64px;
  }

  @media (prefers-reduced-motion: reduce) {
    summary::after {
      transition: none;
    }
  }
</style>
