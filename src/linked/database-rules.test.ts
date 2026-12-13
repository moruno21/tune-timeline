import { describe, expect, it } from 'vitest'
import databaseRules from '../../database.rules.json'
import { CATEGORIES_BY_DIFFICULTY } from '../game/categories'
import {
  bingoCallPath,
  encodeEnded,
  encodeGame,
  encodeGuess,
  encodePlayer,
  encodeTurn,
  endedPath,
  gamePath,
  guessPath,
  playerPath,
  turnPath,
} from './linked-game-database'

type RuleNode = { [key: string]: RuleNode | string | boolean }

const JOIN_CODE = 'ABCD'
const GUEST_UID = 'guest-uid'
const PLAYER = playerPath(JOIN_CODE, GUEST_UID)
const GUESS = guessPath(JOIN_CODE, GUEST_UID)
const TURN = turnPath(JOIN_CODE)
const EIGHTIES = CATEGORIES_BY_DIFFICULTY.beginners[0]
const CARD = { artist: 'Queen', year: 1975, title: 'Bohemian Rhapsody' }

const WRITTEN_SHAPES: { name: string; path: string; value: unknown }[] = [
  { name: 'the game root', path: gamePath(JOIN_CODE), value: encodeGame('host-uid', 1_700_000_000_000) },
  { name: 'the end of the game', path: endedPath(JOIN_CODE), value: encodeEnded() },
  { name: 'a waiting Turn', path: TURN, value: encodeTurn({ phase: 'waiting' }) },
  {
    name: 'a roulette Turn',
    path: TURN,
    value: encodeTurn({ phase: 'roulette', category: EIGHTIES, difficulty: 'beginners' }),
  },
  {
    name: 'a snippet Turn',
    path: TURN,
    value: encodeTurn({ phase: 'snippet', category: EIGHTIES, difficulty: 'experts' }),
  },
  {
    name: 'a reveal Turn',
    path: TURN,
    value: encodeTurn({ phase: 'reveal', category: EIGHTIES, difficulty: 'beginners', card: CARD }),
  },
  { name: "a player's name", path: PLAYER, value: encodePlayer('Ana') },
  { name: 'a Bingo call', path: bingoCallPath(JOIN_CODE, GUEST_UID), value: 1_700_000_000_000 },
  { name: 'a handed-in Guess', path: GUESS, value: encodeGuess({ handedIn: true }) },
  { name: 'a revealed Guess', path: GUESS, value: encodeGuess({ handedIn: true, text: 'Queen' }) },
  { name: 'a marked Guess', path: GUESS, value: encodeGuess({ handedIn: true, text: 'Queen', marked: true }) },
]

describe('database rules', () => {
  it.each(WRITTEN_SHAPES)('allow the shape of $name', ({ path, value }) => {
    expect(violationsOf(path, value)).toEqual([])
  })

  it('reject a Guess with a key the app does not write', () => {
    expect(violationsOf(GUESS, { handedIn: true, text: 'Queen', verdict: 'accepted' })).toEqual([
      `${GUESS}/verdict is not allowed`,
    ])
  })

  it('reject a Turn without its required children', () => {
    expect(violationsOf(TURN, { categoryId: EIGHTIES.id })).toEqual([`${TURN} is missing phase`])
  })
})

function violationsOf(path: string, value: unknown): string[] {
  let node: RuleNode | undefined = (databaseRules as { rules: RuleNode }).rules
  for (const key of path.split('/')) {
    node = node && childRuleOf(node, key)
    if (node?.['.validate'] === false) return [`${path} is not allowed`]
  }
  return node === undefined ? [] : violationsIn(node, path, value)
}

function violationsIn(node: RuleNode, path: string, value: unknown): string[] {
  if (node['.validate'] === false) return [`${path} is not allowed`]
  if (typeof value !== 'object' || value === null) return []
  const missing = requiredChildrenOf(node)
    .filter((key) => !(key in value))
    .map((key) => `${path} is missing ${key}`)
  const nested = Object.entries(value).flatMap(([key, child]) => {
    const childRule = childRuleOf(node, key)
    return childRule === undefined ? [] : violationsIn(childRule, `${path}/${key}`, child)
  })
  return [...missing, ...nested]
}

function childRuleOf(node: RuleNode, key: string): RuleNode | undefined {
  const wildcard = Object.keys(node).find((candidate) => candidate.startsWith('$'))
  const rule = node[key] ?? (wildcard === undefined ? undefined : node[wildcard])
  return typeof rule === 'object' ? rule : undefined
}

function requiredChildrenOf(node: RuleNode): string[] {
  const validate = node['.validate']
  if (typeof validate !== 'string') return []
  const children = validate.match(/newData\.hasChildren\(\[([^\]]*)\]\)/)?.[1] ?? ''
  return [...children.matchAll(/'([^']+)'/g)].map(([, key]) => key)
}
