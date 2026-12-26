import { useMemo } from 'react'
import { ArrowRight } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { WidgetSkeleton } from './WidgetSkeleton'
import { TeamLogo } from './TeamLogo'
import { YourPlayers } from './PlayerParts'
import { SeasonHonorCard } from './HonorParts'
import { NextRivalCard } from './RivalryPage'
import { useSelectedRivalry } from '@/lib/selected-rivalry'
import { ErrorState } from './ErrorState'
import { LeagueData, useLeagueData } from '@/lib/league-data'
import { formatScore, periodRecap, recapHighlights } from '@/lib/season'
import { UpcomingGame, periodDates, upcomingGames } from '@/lib/schedule'
import { useSelectedTeam } from '@/lib/selected-team'
import {
  Standing,
  computeStandings,
  formatCount,
  formatLuck,
  formatPct,
  formatPoints,
  formatRecord,
  luckColor,
  ordinal,
} from '@/lib/standings'
import { cn } from '@/lib/utils'

const RECENT_PERIODS = 5
const OPPONENTS_SHOWN = 3
const UPCOMING_SHOWN = 4

function luckSentence(luck: number): string {
  const amount = Math.abs(luck).toFixed(1)
  if (luck >= 0.5) return `You've won ${amount} more games than your scores earned`
  if (luck <= -0.5) return `You've won ${amount} fewer games than your scores earned`
  return 'Your record matches your scores'
}

/** Share of periods the team outscored each opponent (all-play), best first. */
/** 1 → "the hardest", 2 → "the 2nd-hardest", 30 of 30 → "the easiest", 29 → "the 2nd-easiest". */
function scheduleLeft(rank: number, teams: number): string {
  if (rank === 1) return 'the hardest'
  if (rank === teams) return 'the easiest'
  return rank <= teams / 2 ? `the ${ordinal(rank)}-hardest` : `the ${ordinal(teams + 1 - rank)}-easiest`
}

function opponentsByWinRate(league: LeagueData, team: string) {
  const row = league.matchups.all_play.find(r => r.Team === team)
  if (!row) return []
  return league.matchups.teams
    .filter(opponent => opponent !== team && typeof row[opponent] === 'number')
    .map(opponent => ({ opponent, rate: row[opponent] as number }))
    .sort((a, b) => b.rate - a.rate)
}

function ResultBadge({ win }: { win: number }) {
  const result = win === 1 ? 'W' : win === 0 ? 'L' : 'T'
  return (
    <span
      className={cn(
        'w-6 shrink-0 rounded text-center text-xs font-bold leading-6 text-white',
        result === 'W' ? 'bg-lucky' : result === 'L' ? 'bg-very-unlucky' : 'bg-neutral',
      )}
    >
      {result}
    </span>
  )
}

/** The team's game in the latest period, its place in that period, and a way into the full recap. */
function LatestPeriod({ league, team, onOpenRecap }: {
  league: LeagueData;
  team: string;
  onOpenRecap?: (period: number) => void;
}) {
  const period = league.meta.latest_period
  const rows = league.results.filter(r => r.period === period)
  const mine = rows.find(r => r.team === team)
  if (!mine) return null

  const highlights = recapHighlights(periodRecap(rows), team)
  const scoreRank = 1 + rows.filter(r => r.score > mine.score).length
  const place = scoreRank === 1 ? 'the highest' : scoreRank === rows.length ? 'the lowest' : `the ${ordinal(scoreRank)}-highest`
  const verb = mine.win === 1 ? 'Beat' : mine.win === 0 ? 'Lost to' : 'Tied'

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3 space-y-0 pb-2">
        <div className="space-y-1.5">
          <CardTitle className="text-lg">
            Period {period}
            {periodDates(league, period) && (
              <span className="block text-sm font-normal text-muted-foreground sm:inline sm:text-lg">
                <span className="hidden sm:inline"> · </span>{periodDates(league, period)}
              </span>
            )}
          </CardTitle>
          <CardDescription>Your latest game</CardDescription>
        </div>
        {onOpenRecap && (
          <Button variant="outline" size="sm" className="h-9 shrink-0 gap-1.5" onClick={() => onOpenRecap(period)}>
            Full recap <ArrowRight className="h-4 w-4" />
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-center gap-3">
          <ResultBadge win={mine.win} />
          <TeamLogo teamName={mine.opponent} size={28} className="shrink-0" />
          <div className="min-w-0">
            <div className="truncate">{verb} {mine.opponent}</div>
            <div className="text-2xl font-bold tabular-nums">
              {formatScore(mine.score)}–{formatScore(mine.opp_score)}
            </div>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          Your {formatScore(mine.score)} was {place} score of the period: it beat{' '}
          {formatCount(mine.all_play_wins)} of the other {mine.all_play_wins + mine.all_play_losses} teams&apos; scores.
        </p>
        {highlights.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {highlights.map(h => (
              <li key={h} className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium">{h}</li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

/** The team's next games, with how often it outscores each opponent. */
function UpNext({ league, team, games, standings }: {
  league: LeagueData;
  team: string;
  games: UpcomingGame[];
  standings: Standing[];
}) {
  const allPlay = league.matchups.all_play.find(r => r.Team === team)
  const openRivalry = useSelectedRivalry(state => state.openRivalry)

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-lg">Up next</CardTitle>
        <CardDescription>Your next games, and how often your score has beaten each opponent&apos;s in the same period.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y">
          {games.map(g => {
            const opponent = g.opponent ? standings.find(s => s.team === g.opponent) : undefined
            const rate = g.opponent ? allPlay?.[g.opponent] : null
            return (
              <li key={g.period} className="flex items-center gap-3 py-2.5 text-sm sm:text-base">
                <div className="w-16 shrink-0 sm:w-24">
                  <div className="font-medium tabular-nums">
                    P{g.period}
                    {g.now && <span className="ml-1.5 rounded bg-strong px-1 py-0.5 text-[10px] font-semibold uppercase text-white">Now</span>}
                  </div>
                  <div className="text-xs text-muted-foreground">{periodDates(league, g.period)}</div>
                </div>
                {g.opponent ? (
                  <>
                    <TeamLogo teamName={g.opponent} size={28} className="shrink-0" />
                    <div className="min-w-0 flex-1">
                      <button type="button" onClick={() => openRivalry(team, g.opponent as string)} title="The rivalry"
                              className="block max-w-full truncate text-left font-semibold underline-offset-2 hover:underline focus:outline-hidden focus-visible:underline">
                        {g.opponent}
                      </button>
                      {opponent && (
                        <div className="truncate text-sm text-muted-foreground">
                          {formatRecord(opponent.wins, opponent.losses)} · {ordinal(opponent.rank)}
                        </div>
                      )}
                    </div>
                    {typeof rate === 'number' && (
                      <span className="shrink-0 text-right tabular-nums">
                        <span className="font-semibold">{Math.round(rate * 100)}%</span>
                      </span>
                    )}
                  </>
                ) : (
                  <div className="min-w-0 flex-1 text-muted-foreground">
                    A neighbor in the standings, paired after the previous period
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </CardContent>
    </Card>
  )
}

function StatTile({ label, value, detail, className }: {
  label: string;
  value: string;
  detail?: string;
  className?: string;
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-sm text-muted-foreground">{label}</div>
        <div className={cn('mt-1 text-3xl font-bold tabular-nums', className)}>{value}</div>
        {detail && <div className="mt-1 text-sm text-muted-foreground">{detail}</div>}
      </CardContent>
    </Card>
  )
}

function TeamChooser({ teams }: { teams: string[] }) {
  const setTeam = useSelectedTeam(state => state.setTeam)
  return (
    <Card>
      <CardHeader>
        <CardTitle>Pick your team</CardTitle>
        <CardDescription>
          See your record, luck and recent games. You can change it any time at the top of the page.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {teams.map(team => (
            <button
              key={team}
              type="button"
              onClick={() => setTeam(team)}
              className="flex items-center gap-2 rounded-lg border p-2 text-left text-sm transition-colors hover:bg-muted focus:outline-hidden focus:ring-2 focus:ring-ring"
            >
              <TeamLogo teamName={team} size={28} className="shrink-0" />
              <span className="min-w-0 truncate">{team}</span>
            </button>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

export function MyTeamWidget({ selectedTeam, onOpenRecap }: {
  selectedTeam: string;
  /** Opens the Recap tab on a period */
  onOpenRecap?: (period: number) => void;
}) {
  const { data: league, isLoading, error } = useLeagueData()
  const standings = useMemo(() => league ? computeStandings(league.teams) : [], [league])

  if (isLoading) {
    return <WidgetSkeleton variant="list" />;
  }

  if (error || !league) return <ErrorState />

  const standing = standings.find(s => s.team === selectedTeam)
  if (!standing) {
    return <TeamChooser teams={league.matchups.teams} />
  }

  const teamCount = standings.length
  const recent = league.results
    .filter(r => r.team === selectedTeam)
    .sort((a, b) => b.period - a.period)
    .slice(0, RECENT_PERIODS)
  const opponents = opponentsByWinRate(league, selectedTeam)
  const easiest = opponents.slice(0, OPPONENTS_SHOWN)
  const toughest = opponents.slice(-OPPONENTS_SHOWN).reverse()
  const upcoming = upcomingGames(league, selectedTeam, UPCOMING_SHOWN)
  const nextRival = upcoming.find(g => g.opponent)
  const projection = league.projection?.teams.find(p => p.team === selectedTeam)

  return (
    <div className="w-full space-y-4">
      {/* Hero */}
      <Card>
        <CardContent className="flex items-center gap-4 p-4 sm:p-6">
          <TeamLogo key={selectedTeam} teamName={selectedTeam} size={64} className="shrink-0" />
          <div className="min-w-0">
            <div className="truncate text-2xl font-bold sm:text-3xl">{selectedTeam}</div>
            <div className="text-muted-foreground">
              <span className="text-2xl font-bold text-foreground tabular-nums">
                {formatRecord(standing.wins, standing.losses)}
              </span>
              {' · '}{ordinal(standing.rank)} of {teamCount} in the standings
            </div>
            {projection && projection.games_left > 0 && (
              <div className="text-sm text-muted-foreground">
                Projected {projection.projected_wins.toFixed(1)} wins
                {projection.sos_left_rank != null && ` · ${scheduleLeft(projection.sos_left_rank, teamCount)} schedule left`}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <div className={cn('grid grid-cols-1 items-start gap-4', upcoming.length > 0 && 'lg:grid-cols-2')}>
        <div className="space-y-4">
          <LatestPeriod league={league} team={selectedTeam} onOpenRecap={onOpenRecap} />
          {nextRival?.opponent && (
            <NextRivalCard
              team={selectedTeam}
              opponent={nextRival.opponent}
              when={`Period ${nextRival.period}${periodDates(league, nextRival.period) ? ` · ${periodDates(league, nextRival.period)}` : ''}${nextRival.now ? ' · playing now' : ''}`}
            />
          )}
        </div>
        {upcoming.length > 0 && <UpNext league={league} team={selectedTeam} games={upcoming} standings={standings} />}
      </div>

      {/* Stat tiles */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="All-play record"
          value={formatRecord(standing.all_play_wins, standing.all_play_losses)}
          detail={`Your record if you played every team every period: ${ordinal(standing.all_play_rank)} of ${teamCount} (${formatPct(standing.all_play_pct)})`}
        />
        <StatTile
          label="Luck"
          value={`${formatLuck(standing.luck)} wins`}
          detail={luckSentence(standing.luck)}
          className={luckColor(standing.luck)}
        />
        <StatTile
          label="Points for"
          value={formatPoints(standing.points_for)}
          detail={`${ordinal(standing.points_for_rank)} most in the league`}
        />
        <StatTile
          label="Points against"
          value={formatPoints(standing.points_against)}
          detail={`Scored against you: ${ordinal(standing.points_against_rank)} most in the league`}
        />
      </div>

      <SeasonHonorCard team={selectedTeam} season={league.meta.season} />

      <YourPlayers team={selectedTeam} />

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
      {/* Recent periods */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Recent periods</CardTitle>
          <CardDescription>&ldquo;Beat 13 of 29&rdquo;: your score beat 13 of the other 29 teams&apos; scores that period.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="divide-y">
            {recent.map(r => {
              const others = r.all_play_wins + r.all_play_losses
              return (
                <li key={r.period} className="flex items-center gap-3 py-2.5 text-sm sm:text-base">
                  <span className="w-8 shrink-0 text-muted-foreground tabular-nums">P{r.period}</span>
                  <ResultBadge win={r.win} />
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold tabular-nums">
                      {r.score.toFixed(1)}–{r.opp_score.toFixed(1)}
                    </div>
                    <div className="truncate text-sm text-muted-foreground">vs {r.opponent}</div>
                  </div>
                  <span className="shrink-0 text-right text-muted-foreground tabular-nums">
                    Beat {formatCount(r.all_play_wins)} of {others}
                  </span>
                </li>
              )
            })}
          </ul>
        </CardContent>
      </Card>

      {/* Opponents */}
      {opponents.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-1">
          {[
            { title: 'Easiest opponents', note: 'The teams you outscore most often in the same period', list: easiest },
            { title: 'Toughest opponents', note: 'The teams you outscore least often in the same period', list: toughest },
          ].map(({ title, note, list }) => (
            <Card key={title}>
              <CardHeader className="pb-2">
                <CardTitle className="text-lg">{title}</CardTitle>
                <CardDescription>{note}</CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2">
                  {list.map(({ opponent, rate }) => (
                    <li key={opponent} className="flex items-center gap-2 text-sm sm:text-base">
                      <TeamLogo teamName={opponent} size={24} className="shrink-0" />
                      <span className="min-w-0 flex-1 truncate">{opponent}</span>
                      <span className="font-semibold tabular-nums">{Math.round(rate * 100)}%</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      </div>
    </div>
  )
}
