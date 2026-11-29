import type { Playoffs } from './league-data'

// The playoff simulator: the Swiss stage and the knockout (rules in LEAGUE.md) played out from the games already
// played plus the winners the viewer clicks. Nothing is saved. A played game (or a decided series) is locked; every
// later pairing is worked out again from the results so far, so a pick that no longer fits its pairing is just ignored.

const SWISS_WINS = 3
const SWISS_LOSSES = 3
const SERIES_WINS = 2
const MAX_SWISS_ROUNDS = SWISS_WINS + SWISS_LOSSES - 1

/** A Swiss game; the better seed first */
export interface SimGame {
  key: string;
  teams: [string, string];
  seeds: [number, number];
  /** Scores in the teams' order, once played */
  scores: [number, number] | null;
  /** Null: not picked yet, or a played tie (neither a win nor a loss) */
  winner: string | null;
  locked: boolean;
}

export interface SimSwissRound {
  round: number;
  /** By record before the round, best first */
  groups: { wins: number; losses: number; games: SimGame[] }[];
}

export interface SimStanding {
  team: string;
  seed: number;
  wins: number;
  losses: number;
  status: 'through' | 'out' | 'playing';
}

/** A knockout series; a null team is still to be decided. The better seed first */
export interface SimSeries {
  key: string;
  teams: [string | null, string | null];
  seeds: [number | null, number | null];
  /** Periods won so far (played games) */
  wins: [number, number];
  winner: string | null;
  locked: boolean;
}

export interface Simulation {
  swiss: SimSwissRound[];
  /** The round whose winners are still to pick before the next one can be paired; null when the stage is done */
  pending: number | null;
  standings: SimStanding[];
  knockout: { name: string; series: SimSeries[] }[];
  champion: string | null;
}

const pairKey = (prefix: string, a: string, b: string) => `${prefix}:${[a, b].sort().join('|')}`

/**
 * Pair a record group (in seed order): the best seed plays the worst seed it hasn't met yet, then the next best,
 * going back a step when the rest can't be paired without a rematch (as in 2025-26 round 4: 3 had met 12, so 3 v 9).
 * Rematches only when there's no other way.
 */
function pairGroup(teams: string[], met: Set<string>): [string, string][] {
  const go = (left: string[], allowRematch: boolean): [string, string][] | null => {
    if (!left.length) return []
    const [top, ...rest] = left
    for (let i = rest.length - 1; i >= 0; i--) {
      if (!allowRematch && met.has(pairKey('', top, rest[i]))) continue
      const after = go(rest.filter((_, j) => j !== i), allowRematch)
      if (after) return [[top, rest[i]], ...after]
    }
    return null
  }
  return go(teams, false) ?? go(teams, true)!
}

/**
 * Play the playoffs out. `seeds` is the 16 teams in seed order (1 first); `picks` maps a game's or a series' key
 * to the winner the viewer clicked.
 */
export function simulate(seeds: string[], playoffs: Playoffs | null, picks: Record<string, string>): Simulation {
  const seed = new Map(seeds.map((t, i) => [t, i + 1]))
  const bySeed = (a: string, b: string) => (seed.get(a) ?? 99) - (seed.get(b) ?? 99)
  const record = new Map(seeds.map(t => [t, { wins: 0, losses: 0 }]))
  const playing = (t: string) => {
    const r = record.get(t)!
    return r.wins < SWISS_WINS && r.losses < SWISS_LOSSES
  }

  const met = new Set<string>()
  const swiss: SimSwissRound[] = []
  let pending: number | null = null
  for (let round = 1; round <= MAX_SWISS_ROUNDS; round++) {
    const active = seeds.filter(playing)
    if (!active.length) break
    const played = playoffs?.swiss.rounds.find(r => r.round === round)

    let pairs: [string, string][]
    if (played) {
      pairs = played.games.map(g => [g.team, g.opponent].sort(bySeed) as [string, string])
    } else {
      // Same record plays each other, the best seed against the worst it hasn't met; an odd one out drops to the next group
      const groups = new Map<string, string[]>()
      for (const t of active) {
        const r = record.get(t)!
        const k = `${r.wins}-${r.losses}`
        groups.set(k, [...(groups.get(k) ?? []), t])
      }
      const ordered = [...groups.values()].sort((a, b) => {
        const ra = record.get(a[0])!, rb = record.get(b[0])!
        return rb.wins - ra.wins || ra.losses - rb.losses
      })
      pairs = []
      let carry: string[] = []
      for (const group of ordered) {
        const teams = [...carry, ...group].sort(bySeed)
        carry = teams.length % 2 ? [teams.pop()!] : []
        pairs.push(...pairGroup(teams, met))
      }
    }
    for (const [a, b] of pairs) met.add(pairKey('', a, b))

    const games: (SimGame & { record: { wins: number; losses: number } })[] = pairs.map(([a, b]) => {
      const key = pairKey(`s${round}`, a, b)
      const game = played?.games.find(g => (g.team === a && g.opponent === b) || (g.team === b && g.opponent === a))
      const scores: [number, number] | null = game
        ? game.team === a ? [game.score, game.opp_score] : [game.opp_score, game.score]
        : null
      const winner = scores ? (scores[0] > scores[1] ? a : scores[1] > scores[0] ? b : null)
        : [a, b].includes(picks[key]) ? picks[key] : null
      return { key, teams: [a, b], seeds: [seed.get(a)!, seed.get(b)!], scores, winner, locked: !!scores,
               record: { ...record.get(a)! } }
    })

    const groups: SimSwissRound['groups'] = []
    for (const g of games) {
      let group = groups.find(x => x.wins === g.record.wins && x.losses === g.record.losses)
      if (!group) groups.push(group = { ...g.record, games: [] })
      const { record: _, ...game } = g
      group.games.push(game)
    }
    groups.sort((a, b) => b.wins - a.wins || a.losses - b.losses)
    swiss.push({ round, groups })

    for (const g of games) {
      if (!g.winner) continue
      for (const t of g.teams) record.get(t)![t === g.winner ? 'wins' : 'losses'] += 1
    }
    if (games.some(g => !g.winner && !g.locked)) {
      pending = round
      break
    }
  }

  const status = (t: string): SimStanding['status'] => {
    const r = record.get(t)!
    return r.wins >= SWISS_WINS ? 'through' : r.losses >= SWISS_LOSSES ? 'out' : 'playing'
  }
  const standings = seeds
    .map(t => ({ team: t, seed: seed.get(t)!, ...record.get(t)!, status: status(t) }))
    .sort((a, b) => b.wins - a.wins || a.losses - b.losses || a.seed - b.seed)

  // Knockout: the 8 through ranked by seed, 1v8, 4v5, 2v7, 3v6
  const done = standings.every(t => t.status !== 'playing')
  const through = done ? standings.filter(t => t.status === 'through').map(t => t.team).sort(bySeed) : []
  const qualified = through.length === 8 ? through : []
  const series = (prefix: string, a: string | null, b: string | null): SimSeries => {
    const teams = (a && b ? [a, b].sort(bySeed) : [a, b]) as [string | null, string | null]
    const s = { key: '', teams, seeds: teams.map(t => (t ? seed.get(t)! : null)) as [number | null, number | null],
                wins: [0, 0] as [number, number], winner: null as string | null, locked: false }
    if (!teams[0] || !teams[1]) return s
    s.key = pairKey(prefix, teams[0], teams[1])
    const actual = playoffs?.knockout.flatMap(r => r.series).find(x => x.teams.includes(teams[0]!) && x.teams.includes(teams[1]!))
    if (actual) s.wins = actual.teams[0] === teams[0] ? actual.wins : [actual.wins[1], actual.wins[0]]
    if (actual?.winner) return { ...s, winner: actual.winner, locked: true }
    // A series already at 2 wins is over, whatever the pick
    const leader = s.wins.findIndex(w => w >= SERIES_WINS)
    if (leader >= 0) return { ...s, winner: teams[leader], locked: true }
    return { ...s, winner: teams.includes(picks[s.key]) ? picks[s.key] : null }
  }
  const at = (i: number) => qualified[i] ?? null
  const quarters = [series('q', at(0), at(7)), series('q', at(3), at(4)), series('q', at(1), at(6)), series('q', at(2), at(5))]
  // Reseeded: the best seed left plays the worst seed left (the semifinals of 2021-22 to 2025-26)
  const left = quarters.every(q => q.winner) ? quarters.map(q => q.winner!).sort(bySeed) : []
  const semis = [series('sf', left[0] ?? null, left[3] ?? null), series('sf', left[1] ?? null, left[2] ?? null)]
  const final = series('f', semis[0].winner, semis[1].winner)

  return {
    swiss,
    pending,
    standings,
    knockout: [
      { name: 'Quarterfinals', series: quarters },
      { name: 'Semifinals', series: semis },
      { name: 'Final', series: [final] },
    ],
    champion: final.winner,
  }
}
