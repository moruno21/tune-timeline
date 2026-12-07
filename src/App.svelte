<script lang="ts">
  import { onDestroy } from 'svelte'
  import { fetchTransport, localStorageStorage, mathRandom, realClock } from './browser-dependencies'
  import { CATEGORIES_BY_DIFFICULTY, type Difficulty } from './game/categories'
  import type { RejectionReason } from './game/deck'
  import { createGame, IMPORTED_DECK_ID, type Card, type Turn } from './game/game'
  import { INCLUDED_DECKS } from './game/included-decks'
  import Equalizer from './Equalizer.svelte'
  import { hideSongFromSystem } from './no-spoilers'
  import Roulette from './Roulette.svelte'
  import SongCard from './SongCard.svelte'

  const SILENT_SOURCE = `${import.meta.env.BASE_URL}silent.wav`

  const REJECTION_MESSAGES: Record<RejectionReason, string> = {
    'invalid-spotify-link': 'Enlace de Spotify no válido',
    'invalid-year': 'Año no válido',
    'duplicate-song': 'Canción repetida',
  }

  const DIFFICULTY_OPTIONS: { difficulty: Difficulty; label: string }[] = [
    { difficulty: 'beginners', label: 'Principiantes' },
    { difficulty: 'experts', label: 'Expertos' },
  ]

  const game = createGame({
    includedDecks: INCLUDED_DECKS,
    transport: fetchTransport,
    storage: localStorageStorage,
    random: mathRandom,
    clock: realClock,
  })

  let audio: HTMLAudioElement
  let turn = $state<Turn>(game.turn)
  let settingsOpen = $state(false)
  let settingsNotice = $state<string | undefined>()
  let rejectedRows = $state(game.rejectedRows)
  let silentSongs = $state<Card[]>([])
  let difficulty = $state<Difficulty>(game.difficulty)
  let decks = $state(game.decks)
  let decades = $state(game.decades)
  let allowedSongCount = $state(game.allowedSongCount)
  let startedTake: { snippetUrl: string; take: number } | undefined

  const unsubscribe = game.subscribe((next) => {
    turn = next
    hideSongFromSystem()
    syncAudio(next)
  })
  onDestroy(unsubscribe)

  function syncAudio(next: Turn) {
    if (next.phase !== 'playing') {
      startedTake = undefined
      if (next.phase === 'revealed') audio.pause()
      return
    }
    if (next.playback === 'paused') {
      audio.pause()
      return
    }
    if (next.playback === 'ended') return
    if (startedTake?.snippetUrl === next.snippetUrl && startedTake.take === next.take) {
      void audio.play()
      return
    }
    startedTake = { snippetUrl: next.snippetUrl, take: next.take }
    if (audio.src !== next.snippetUrl) audio.src = next.snippetUrl
    audio.currentTime = 0
    void audio.play()
  }

  function unlockAudio() {
    audio.src = SILENT_SOURCE
    void audio.play().catch(() => {})
  }

  function openSettings() {
    settingsNotice = undefined
    silentSongs = game.silentSongs
    settingsOpen = true
  }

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

  function startTurn() {
    unlockAudio()
    void game.nextSong()
  }
</script>

<main>
  {#if turn.phase === 'idle' && settingsOpen}
    <section class="settings">
      <h1>Ajustes</h1>
      <section class="difficulty">
        <h2>Dificultad</h2>
        <div class="options" role="group" aria-label="Dificultad">
          {#each DIFFICULTY_OPTIONS as option (option.difficulty)}
            <button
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
            <button aria-pressed={choice.allowed} onclick={() => toggleDecade(choice.decade, !choice.allowed)}>
              {decadeLabel(choice.decade)}
            </button>
          {/each}
        </div>
        <p class="notice">{allowedSongCount === 1 ? '1 canción' : `${allowedSongCount} canciones`}</p>
      </section>
      <div class="controls">
        <label class="file-button">
          Importar CSV
          <input type="file" accept=".csv,text/csv" onchange={importDeckFromFile} />
        </label>
        <button onclick={reshuffleFromSettings}>Barajar de nuevo</button>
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
        <button onclick={() => (settingsOpen = false)}>Volver</button>
      </div>
    </section>
  {:else if turn.phase === 'idle'}
    <section class="home">
      <button class="next" onclick={startTurn} disabled={allowedSongCount === 0}>Siguiente canción</button>
      {#if allowedSongCount === 0}
        <p class="notice">Elige al menos un mazo y una década con canciones en Ajustes</p>
      {/if}
      <button class="link" onclick={openSettings}>Ajustes</button>
    </section>
  {:else if turn.phase === 'exhausted'}
    <section class="exhausted">
      <p class="status">¡Se acabaron los temazos!</p>
      <div class="controls">
        <button class="reveal" onclick={() => game.reshuffle()}>Barajar de nuevo</button>
      </div>
    </section>
  {:else if turn.phase === 'offline'}
    <section class="offline">
      <p class="status">Necesitas conexión para escuchar los temazos</p>
      <div class="controls">
        <button class="reveal" onclick={startTurn}>Reintentar</button>
      </div>
    </section>
  {:else if turn.phase === 'spinning'}
    <section class="spinning">
      <Roulette categories={CATEGORIES_BY_DIFFICULTY[difficulty]} category={turn.category} />
    </section>
  {:else if turn.phase === 'countdown'}
    <section class="countdown">
      <p class="category">{turn.category.label}</p>
      <p class="status">Prepárate…</p>
    </section>
  {:else if turn.phase === 'playing'}
    <section class="playing">
      <p class="category">{turn.category.label}</p>
      <Equalizer active={turn.playback === 'running'} />
      <p class="status">{turn.playback === 'ended' ? 'Fin del fragmento' : turn.playback === 'paused' ? 'En pausa' : 'Sonando'}</p>
      <div class="controls">
        <button onclick={() => game.replay()}>Repetir</button>
        {#if turn.playback === 'running'}
          <button onclick={() => game.pause()}>Parar</button>
        {:else if turn.playback === 'paused'}
          <button onclick={() => game.resume()}>Seguir</button>
        {/if}
        <button class="reveal" onclick={() => game.reveal()}>Ver carta</button>
      </div>
    </section>
  {:else}
    <section class="card">
      <p class="category">{turn.category.label}</p>
      <SongCard card={turn.card} />
      <button class="next" onclick={startTurn}>Siguiente canción</button>
    </section>
  {/if}
  <audio bind:this={audio} preload="auto" onended={() => game.snippetEnded()}></audio>
</main>
