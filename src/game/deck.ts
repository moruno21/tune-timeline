export type Song = {
  id: string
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
const SPOTIFY_TRACK_LINK =
  /^(?:(?:https?:\/\/)?(?:www\.)?open\.spotify\.com\/(?:intl-[a-z-]+\/)?track\/|spotify:track:)[A-Za-z0-9]{22}(?:[/?#].*)?$/

export function parseDeck(csv: string): ParsedDeck {
  const [header = '', ...rows] = csv.replace(/^﻿/, '').split(/\r?\n/)
  const columns = splitFields(header).map((column) => column.trim())
  const songs: Song[] = []
  const rejectedRows: RejectedRow[] = []
  rows.forEach((row, index) => {
    const fields = Object.fromEntries(splitFields(row).map((value, column) => [columns[column], value.trim()]))
    if (fields.type !== 'song') return
    const reject = (reason: RejectionReason) => rejectedRows.push({ line: index + 2, row, reason })
    const url = fields.url ?? ''
    const title = fields.top ?? ''
    const artist = fields.bottom ?? ''
    const id = songId(artist, title)
    if (url !== '' && !SPOTIFY_TRACK_LINK.test(url)) reject('invalid-spotify-link')
    else if (!FOUR_DIGIT_YEAR.test(fields.center ?? '')) reject('invalid-year')
    else if (songs.some((song) => song.id === id)) reject('duplicate-song')
    else songs.push({ id, title, year: Number(fields.center), artist })
  })
  return { songs, rejectedRows }
}

function songId(artist: string, title: string): string {
  return JSON.stringify([normalizeIdentity(artist), normalizeIdentity(title)])
}

function normalizeIdentity(text: string): string {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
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

export type IncludedDeck = {
  id: string
  name: string
  csv: string
}
