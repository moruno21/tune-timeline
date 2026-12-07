export type Song = {
  spotifyId: string
  title: string
  year: number
  artist: string
}

const SPOTIFY_TRACK_ID = /open\.spotify\.com\/track\/([A-Za-z0-9]{22})/

export function parseDeck(csv: string): Song[] {
  const [header, ...rows] = csv.trim().split(/\r?\n/)
  const columns = header.split(',')
  return rows
    .map((row) => Object.fromEntries(row.split(',').map((value, index) => [columns[index], value.trim()])))
    .filter((row) => row.type === 'song')
    .map((row) => ({
      spotifyId: row.url.match(SPOTIFY_TRACK_ID)?.[1] ?? '',
      title: row.top,
      year: Number(row.center),
      artist: row.bottom,
    }))
}
