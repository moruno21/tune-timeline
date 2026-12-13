import { describe, expect, it } from 'vitest'
import databaseRules from '../../database.rules.json'

type RuleNode = { [key: string]: RuleNode | string | boolean }

const GAME = 'games/ABCD'
const PLAYER = `${GAME}/players/guest-uid`
const CARD = { artist: 'Queen', year: 1975, title: 'Bohemian Rhapsody' }

const WRITTEN_SHAPES: { name: string; path: string; value: unknown }[] = [
  { name: 'the game root', path: GAME, value: { hostUid: 'host-uid', createdAt: 1_700_000_000_000 } },
  { name: 'the end of the game', path: `${GAME}/ended`, value: true },
  { name: 'a waiting Turn', path: `${GAME}/turn`, value: { phase: 'waiting' } },
  {
    name: 'a roulette Turn',
    path: `${GAME}/turn`,
    value: { phase: 'roulette', categoryId: 'eighties', difficulty: 'beginners' },
  },
  {
    name: 'a snippet Turn',
    path: `${GAME}/turn`,
    value: { phase: 'snippet', categoryId: 'eighties', difficulty: 'experts' },
  },
  {
    name: 'a reveal Turn',
    path: `${GAME}/turn`,
    value: { phase: 'reveal', categoryId: 'eighties', difficulty: 'beginners', card: CARD },
  },
  { name: "a player's name", path: PLAYER, value: { name: 'Ana' } },
  { name: 'a Bingo call', path: `${PLAYER}/bingoCalledAt`, value: 1_700_000_000_000 },
  { name: 'a handed-in Guess', path: `${PLAYER}/guess`, value: { handedIn: true } },
  { name: 'a revealed Guess', path: `${PLAYER}/guess`, value: { handedIn: true, text: 'Queen' } },
  { name: 'a marked Guess', path: `${PLAYER}/guess`, value: { handedIn: true, text: 'Queen', marked: true } },
]

describe('database rules', () => {
  it.each(WRITTEN_SHAPES)('allow the shape of $name', ({ path, value }) => {
    expect(violationsOf(path, value)).toEqual([])
  })

  it('reject a Guess with a key the app does not write', () => {
    expect(violationsOf(`${PLAYER}/guess`, { handedIn: true, text: 'Queen', verdict: 'accepted' })).toEqual([
      `${PLAYER}/guess/verdict is not allowed`,
    ])
  })

  it('reject a Turn without its required children', () => {
    expect(violationsOf(`${GAME}/turn`, { categoryId: 'eighties' })).toEqual([`${GAME}/turn is missing phase`])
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
