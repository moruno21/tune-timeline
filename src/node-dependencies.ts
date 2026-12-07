import type { HttpTransport } from './game/dependencies'

const JSONP_CALLBACK = 'temazoJsonp'

export const nodeTransport: HttpTransport = {
  async getJson(url) {
    return JSON.parse(await fetchText(url))
  },
  async getJsonp(url) {
    const body = (await fetchText(`${url}${url.includes('?') ? '&' : '?'}callback=${JSONP_CALLBACK}`)).trim()
    const payload = body.match(new RegExp(`^${JSONP_CALLBACK}\\(([\\s\\S]*)\\);?$`))?.[1]
    if (payload === undefined) throw new Error(`Unexpected JSONP body for ${url}`)
    return JSON.parse(payload)
  },
}

async function fetchText(url: string): Promise<string> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`)
  return response.text()
}
