import { describe, expect, it } from 'vitest'
import { markingNotice, type MarkingNoticeState } from './marking-notice'

describe('markingNotice', () => {
  const awaitingMark: MarkingNoticeState = {
    markedIndex: undefined,
    awaitingGuess: true,
    hasFreeSquare: true,
    fromPreviousTurn: false,
  }

  it('shows no notice outside a marking Turn', () => {
    expect(markingNotice(undefined)).toBeUndefined()
  })

  it('shows no notice once a square is marked', () => {
    expect(markingNotice({ ...awaitingMark, markedIndex: 3 })).toBeUndefined()
  })

  it('tells the player they handed in no Guess', () => {
    expect(markingNotice({ ...awaitingMark, awaitingGuess: false })).toBe('No entregaste respuesta en este turno')
  })

  it('tells the player no free square of that colour is left', () => {
    expect(markingNotice({ ...awaitingMark, hasFreeSquare: false })).toBe('No te quedan casillas de este color')
  })

  it('reminds the player the previous Turn is still markable', () => {
    expect(markingNotice({ ...awaitingMark, fromPreviousTurn: true })).toBe('Aún puedes marcar el turno anterior')
  })

  it('prompts the player to mark the colour by default', () => {
    expect(markingNotice(awaitingMark)).toBe('Si la mesa la acepta, marca este color')
  })
})
