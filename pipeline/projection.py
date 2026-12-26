"""
Projected wins and strength of schedule (Standings → Table, My Team).

Each team's rating is its average score with recent periods counting more (a period n periods back counts
DECAY^n, as in form.py), and its spread the standard deviation around it, weighted the same way. A game's win
chance is the chance that one score beats the other, taking both as normal: Phi((mu_a - mu_b) / sqrt(sd_a^2 +
sd_b^2)). Tested on the 2021-22 to 2025-26 seasons (cut at periods 8, 12, 16, 20 and 24, the round-robin games
left), it beat the all-play win rate (weighted or not) and the elite-score ratio.

- projected_wins: the wins so far, plus the win chances of the scheduled games left, plus 0.5 for each
  regular-season game not scheduled yet (the Swiss periods, LEAGUE.md: a team then plays a neighbour in the
  table, so a coin flip is fair).
- sos_left / sos_played: how often a league-average team (the average rating and spread) would beat those
  opponents, by today's ratings; lower is harder. Ranks: 1 is the hardest.
"""
import math

import pandas as pd

DECAY = 0.9


def _phi(x: float) -> float:
    return 0.5 * (1 + math.erf(x / math.sqrt(2)))


def win_chance(a: dict, b: dict) -> float:
    """The chance that a rating {mu, sd} beats another."""
    spread = math.hypot(a['sd'], b['sd'])
    return _phi((a['mu'] - b['mu']) / spread) if spread else 0.5 + 0.5 * ((a['mu'] > b['mu']) - (a['mu'] < b['mu']))


def ratings(results: pd.DataFrame, decay: float = DECAY) -> dict[str, dict]:
    """{team: {mu, sd}} from compute_results() rows (Match, Team, Score)."""
    latest = results['Match'].max()
    w = decay ** (latest - results['Match'])
    weight = w.groupby(results['Team']).sum()
    mu = (results['Score'] * w).groupby(results['Team']).sum() / weight
    var = ((results['Score'] - results['Team'].map(mu)) ** 2 * w).groupby(results['Team']).sum() / weight
    sd = var.pow(0.5)
    # A team with a single period has no spread yet: the league's typical one
    typical = float(sd[sd > 0].mean()) if (sd > 0).any() else 0.0
    sd = sd.where(sd > 0, typical)
    return {t: {'mu': float(mu[t]), 'sd': float(sd[t])} for t in mu.index}


def _rank_hardest(values: dict[str, float | None]) -> dict[str, int | None]:
    """1 = the lowest chance (the hardest schedule); None stays None."""
    s = pd.Series({t: v for t, v in values.items() if v is not None}, dtype=float)
    ranks = s.rank(method='min').astype(int).to_dict()
    return {t: ranks.get(t) for t in values}


def compute_projection(results: pd.DataFrame, schedule: dict | None, decay: float = DECAY) -> dict | None:
    """The projection block of a season file (null without a schedule, i.e. data from the sheet)."""
    if schedule is None or results.empty:
        return None
    rate = ratings(results, decay)
    teams = sorted(rate)
    average = {'mu': sum(r['mu'] for r in rate.values()) / len(rate),
               'sd': math.sqrt(sum(r['sd'] ** 2 for r in rate.values()) / len(rate))}
    vs_average = {t: 1 - win_chance(rate[t], average) for t in teams}   # an average team's chance against t

    games = [{**g, 'win_chance': round(win_chance(rate[g['team']], rate[g['opponent']]), 3)}
             for g in schedule['upcoming'] if g['team'] in rate and g['opponent'] in rate]
    left: dict[str, list[tuple[str, float]]] = {t: [] for t in teams}
    for g in games:
        left[g['team']].append((g['opponent'], g['win_chance']))
        left[g['opponent']].append((g['team'], 1 - g['win_chance']))

    wins = results.groupby('Team')['WIN'].sum()
    played = results.groupby('Team')['Match'].count()
    opponents = results.groupby('Team')['Opponent'].agg(list)
    mean = lambda xs: sum(xs) / len(xs) if xs else None
    sos_left = {t: mean([vs_average[o] for o, _ in left[t]]) for t in teams}
    sos_played = {t: mean([vs_average[o] for o in opponents[t] if o in vs_average]) for t in teams}
    left_rank, played_rank = _rank_hardest(sos_left), _rank_hardest(sos_played)

    out = []
    for t in teams:
        unscheduled = max(0, schedule['regular_periods'] - int(played[t]) - len(left[t]))
        expected = sum(p for _, p in left[t])
        out.append({
            'team': t,
            'rating': round(rate[t]['mu'], 1),
            'spread': round(rate[t]['sd'], 1),
            'wins': float(wins[t]),
            'games_left': len(left[t]) + unscheduled,
            'unscheduled': unscheduled,
            'projected_wins': round(float(wins[t]) + expected + 0.5 * unscheduled, 1),
            'sos_left': None if sos_left[t] is None else round(sos_left[t], 3),
            'sos_left_rank': left_rank[t],
            'sos_played': None if sos_played[t] is None else round(sos_played[t], 3),
            'sos_played_rank': played_rank[t],
        })
    out.sort(key=lambda r: (-r['projected_wins'], r['team']))
    return {'decay': decay, 'teams': out, 'games': games}
