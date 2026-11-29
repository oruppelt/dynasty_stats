import { useMemo, useState } from 'react'
import { Lock, RotateCcw, Trophy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { TeamLogo } from './TeamLogo'
import { Explainer } from './Explainer'
import { Playoffs } from '@/lib/league-data'
import { SimSeries, SimStanding, simulate } from '@/lib/simulator'
import { formatScore } from '@/lib/season'
import { teamCode } from '@/lib/teams'
import { cn } from '@/lib/utils'

// Click the winner of every game: the Swiss rounds pair up as you go, then the knockout bracket fills in.
// Games already played are locked. Nothing is saved (rules in LEAGUE.md, logic in lib/simulator.ts).

interface Side {
  team: string | null;
  seed: number | null;
  /** A played score, or a series' wins so far */
  note?: string;
}

/** A game or a series: two rows, each a button that picks that team */
function Matchup({ sides, winner, locked, selectedTeam, onPick }: {
  sides: [Side, Side];
  winner: string | null;
  locked: boolean;
  selectedTeam: string;
  onPick: (team: string) => void;
}) {
  return (
    <div className={cn('relative overflow-hidden rounded-md border bg-card text-sm', locked && 'bg-muted/50')}>
      {locked && <Lock className="absolute right-1 top-1 h-3 w-3 text-muted-foreground" aria-label="Played" />}
      {sides.map((s, i) => {
        const won = !!s.team && s.team === winner
        const lost = !!winner && !!s.team && !won
        return (
          <button
            key={i}
            type="button"
            disabled={locked || !s.team}
            onClick={() => s.team && onPick(s.team)}
            title={s.team ?? undefined}
            aria-pressed={won}
            className={cn(
              'flex w-full items-center gap-1.5 px-2 py-1.5 text-left',
              i === 0 && 'border-b',
              !locked && s.team && 'hover:bg-muted',
              won && 'bg-lucky/15 font-semibold',
              lost && 'text-muted-foreground',
              s.team === selectedTeam && !won && 'bg-muted',
            )}
          >
            <span className="w-4 shrink-0 text-right text-xs tabular-nums text-muted-foreground">{s.seed ?? ''}</span>
            {s.team ? <TeamLogo teamName={s.team} size={18} className="shrink-0" /> : <span className="h-[18px] w-[18px] shrink-0 rounded-full bg-muted" />}
            <span className={cn('min-w-0 flex-1 truncate', !s.team && 'text-muted-foreground')}>
              {s.team ? teamCode(s.team) : 'TBD'}
            </span>
            {s.note && <span className={cn('shrink-0 text-xs tabular-nums', locked && 'pr-3')}>{s.note}</span>}
          </button>
        )
      })}
    </div>
  )
}

function seriesSides(s: SimSeries): [Side, Side] {
  const played = s.wins[0] + s.wins[1] > 0
  return [0, 1].map(i => ({ team: s.teams[i], seed: s.seeds[i], note: played ? String(s.wins[i]) : undefined })) as [Side, Side]
}

function StageList({ title, teams }: { title: string; teams: SimStanding[] }) {
  return (
    <div>
      <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h4>
      {teams.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nobody yet</p>
      ) : (
        <ul className="flex flex-wrap gap-1.5">
          {teams.map(t => (
            <li key={t.team} title={t.team} className="flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs">
              <TeamLogo teamName={t.team} size={16} />
              {teamCode(t.team)}
              <span className="tabular-nums text-muted-foreground">{t.wins}–{t.losses}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** `seeds`: the 16 teams in seed order; `playoffs`: the games played so far (null before the playoffs) */
export function PlayoffSimulator({ seeds, playoffs, selectedTeam }: {
  seeds: string[];
  playoffs: Playoffs | null;
  selectedTeam: string;
}) {
  const [picks, setPicks] = useState<Record<string, string>>({})
  const sim = useMemo(() => simulate(seeds, playoffs, picks), [seeds, playoffs, picks])
  // Clicking the team already picked takes the pick back
  const pick = (key: string, team: string) =>
    setPicks(p => {
      const next = { ...p }
      if (next[key] === team) delete next[key]
      else next[key] = team
      return next
    })
  const through = sim.standings.filter(t => t.status === 'through')
  const out = sim.standings.filter(t => t.status === 'out')

  return (
    <div className="w-full space-y-4">
      <Card>
        <CardHeader className="flex flex-col gap-3 space-y-0 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2">
            <CardTitle>{playoffs ? 'Simulator' : 'Playoffs simulator'}</CardTitle>
            <CardDescription>
              {!playoffs && 'The playoffs start after the regular season: play them out with today’s top 16. '}
              Click the winner of each game; the next round pairs up from your picks.
              {playoffs && ' Games already played are locked.'} Nothing is saved.
            </CardDescription>
            <Explainer>
              <p>
                The Swiss stage: round 1 pairs seed 1 with 16, 2 with 15, and so on. After that, teams with the same
                record play each other, the best seed against the worst. 3 wins and a team is through, 3 losses and
                it&apos;s out.
              </p>
              <p>
                The 8 teams through play a best-of-3 knockout, ranked by their regular-season seed: 1 v 8 and 4 v 5 in
                one half, 2 v 7 and 3 v 6 in the other. Changing an early pick re-pairs everything after it.
              </p>
            </Explainer>
          </div>
          <Button variant="outline" size="sm" onClick={() => setPicks({})} disabled={!Object.keys(picks).length}>
            <RotateCcw className="mr-1.5 h-4 w-4" />
            Reset
          </Button>
        </CardHeader>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-lg">Swiss stage</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {sim.swiss.map(round => (
              <div key={round.round} className="space-y-3">
                <h3 className="text-sm font-semibold">Round {round.round}</h3>
                {round.groups.map(g => (
                  <div key={`${g.wins}-${g.losses}`} className="space-y-1.5">
                    <div className="text-xs font-medium tabular-nums text-muted-foreground">{g.wins}–{g.losses}</div>
                    {g.games.map(game => (
                      <Matchup
                        key={game.key}
                        sides={[0, 1].map(i => ({
                          team: game.teams[i],
                          seed: game.seeds[i],
                          note: game.scores ? formatScore(game.scores[i]) : undefined,
                        })) as [Side, Side]}
                        winner={game.winner}
                        locked={game.locked}
                        selectedTeam={selectedTeam}
                        onPick={team => pick(game.key, team)}
                      />
                    ))}
                  </div>
                ))}
              </div>
            ))}
            {sim.pending !== null && sim.pending < 5 && (
              <div className="flex items-start rounded-md border border-dashed p-3 text-sm text-muted-foreground">
                Pick every round {sim.pending} winner to pair round {sim.pending + 1}.
              </div>
            )}
          </div>
          <div className="grid grid-cols-1 gap-4 border-t pt-4 sm:grid-cols-2">
            <StageList title="Through" teams={through} />
            <StageList title="Out" teams={out} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="space-y-2 pb-3">
          <CardTitle className="text-lg">Knockout</CardTitle>
          <CardDescription>Best of 3 periods: pick the series winner.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 md:grid-cols-4 md:gap-4">
            {sim.knockout.map(round => (
              <div key={round.name} className="flex flex-col">
                <h3 className="mb-2 text-sm font-semibold">{round.name}</h3>
                {/* Spread out so each series sits level with the two it follows */}
                <div className="flex flex-1 flex-col justify-around gap-3">
                  {round.series.map((s, i) => (
                    <Matchup
                      key={s.key || `${round.name}-${i}`}
                      sides={seriesSides(s)}
                      winner={s.winner}
                      locked={s.locked}
                      selectedTeam={selectedTeam}
                      onPick={team => pick(s.key, team)}
                    />
                  ))}
                </div>
              </div>
            ))}
            <div className="flex flex-col">
              <h3 className="mb-2 text-sm font-semibold">Champion</h3>
              <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-md border p-4 text-center">
                {sim.champion ? (
                  <>
                    <TeamLogo teamName={sim.champion} size={48} />
                    <div className="flex items-center gap-1.5 font-semibold">
                      <Trophy className="h-4 w-4 text-rank-gold" />
                      {sim.champion}
                    </div>
                  </>
                ) : (
                  <span className="text-sm text-muted-foreground">Still to pick</span>
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
