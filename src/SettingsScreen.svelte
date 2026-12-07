<script lang="ts">
  import { untrack } from 'svelte'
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
  let decks = $state(untrack(() => game.decks))
  let decades = $state(untrack(() => game.decades))
  let allowedSongCount = $state(untrack(() => game.allowedSongCount))

  function chooseDifficulty(chosen: Difficulty) {
    game.setDifficulty(chosen)
    difficulty = game.difficulty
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
  <h1>Ajustes</h1>
  <section class="difficulty">
    <h2>Dificultad</h2>
    <div class="options" role="group" aria-label="Dificultad">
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
  <section class="decks">
    <h2>Mazos</h2>
    <ul>
      {#each decks as deck (deck.id)}
        <li>
          <label>
            <input
              type="checkbox"
              checked={deck.selected}
              onchange={(event) => toggleDeck(deck.id, event.currentTarget.checked)}
            />
            {deck.name}
          </label>
          {#if deck.id === IMPORTED_DECK_ID}
            <button class="link" aria-label={`Eliminar el mazo ${deck.name}`} onclick={removeImportedDeckFromSettings}>Eliminar</button>
          {/if}
        </li>
      {/each}
    </ul>
    <h2>Décadas</h2>
    <div class="decades" role="group" aria-label="Décadas">
      {#each decades as choice (choice.decade)}
        <button class="chip" aria-pressed={choice.allowed} onclick={() => toggleDecade(choice.decade, !choice.allowed)}>
          {decadeLabel(choice.decade)}
        </button>
      {/each}
    </div>
    <p class="notice">{allowedSongCount === 1 ? '1 canción' : `${allowedSongCount} canciones`}</p>
  </section>
  <div class="controls">
    <label class="button secondary file-button">
      Importar CSV
      <input type="file" accept=".csv,text/csv" onchange={importDeckFromFile} />
    </label>
    <button class="button secondary" onclick={reshuffleFromSettings}>Barajar de nuevo</button>
    {#if settingsNotice}
      <p class="notice">{settingsNotice}</p>
    {/if}
  </div>
  <section class="rejected">
    <h2>Filas descartadas del CSV</h2>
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
  <section class="silent-songs">
    <h2>Canciones sin audio</h2>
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
  <div class="controls">
    <button class="button primary" onclick={onclose}>Volver</button>
  </div>
</section>
