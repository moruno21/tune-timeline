export type Song = {
  spotifyId: string
  title: string
  year: number
  artist: string
}

export type RejectionReason = 'invalid-spotify-link' | 'invalid-year' | 'duplicate-song'

export type RejectedRow = {
  line: number
  row: string
  reason: RejectionReason
}

export type ParsedDeck = {
  songs: Song[]
  rejectedRows: RejectedRow[]
}

const FOUR_DIGIT_YEAR = /^[12]\d{3}$/
const SPOTIFY_TRACK_ID =
  /^(?:(?:https?:\/\/)?(?:www\.)?open\.spotify\.com\/(?:intl-[a-z-]+\/)?track\/|spotify:track:)([A-Za-z0-9]{22})(?:[/?#].*)?$/

export function parseDeck(csv: string): ParsedDeck {
  const [header = '', ...rows] = csv.replace(/^﻿/, '').split(/\r?\n/)
  const columns = splitFields(header).map((column) => column.trim())
  const songs: Song[] = []
  const rejectedRows: RejectedRow[] = []
  rows.forEach((row, index) => {
    const fields = Object.fromEntries(splitFields(row).map((value, column) => [columns[column], value.trim()]))
    if (fields.type !== 'song') return
    const reject = (reason: RejectionReason) => rejectedRows.push({ line: index + 2, row, reason })
    const spotifyId = fields.url?.match(SPOTIFY_TRACK_ID)?.[1]
    if (!spotifyId) reject('invalid-spotify-link')
    else if (!FOUR_DIGIT_YEAR.test(fields.center ?? '')) reject('invalid-year')
    else if (songs.some((song) => song.spotifyId === spotifyId)) reject('duplicate-song')
    else songs.push({ spotifyId, title: fields.top ?? '', year: Number(fields.center), artist: fields.bottom ?? '' })
  })
  return { songs, rejectedRows }
}

function splitFields(line: string): string[] {
  const fields: string[] = []
  let field = ''
  let quoted = false
  for (let index = 0; index < line.length; index++) {
    const character = line[index]
    if (quoted && character === '"' && line[index + 1] === '"') {
      field += '"'
      index++
    } else if (character === '"') {
      quoted = !quoted
    } else if (character === ',' && !quoted) {
      fields.push(field)
      field = ''
    } else {
      field += character
    }
  }
  fields.push(field)
  return fields
}
