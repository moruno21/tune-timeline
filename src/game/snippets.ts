import type { Song } from './deck'
import type { HttpTransport } from './dependencies'

type ItunesSearchResponse = {
  results: { previewUrl?: string }[]
}

export async function findSnippetUrl(song: Song, transport: HttpTransport): Promise<string | undefined> {
  const query = new URLSearchParams({
    term: `${song.artist} ${song.title}`,
    country: 'ES',
    entity: 'song',
    limit: '10',
  })
  const response = (await transport.getJson(`https://itunes.apple.com/search?${query}`)) as ItunesSearchResponse
  return response.results.find((result) => result.previewUrl)?.previewUrl
}
