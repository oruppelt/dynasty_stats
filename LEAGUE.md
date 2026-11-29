# League rules and format

How the league works. The pipeline and the site rely on these rules. Items
marked *(to confirm)* were inferred from the Fantrax schedule, not stated by
the commissioner.

## Basics
- 30 teams, one per NBA franchise name (Fantrax league "Ligue des
  telegramistes"). Each Fantrax season is a new league with a new ID; the
  IDs are in `pipeline/seasons.json`.
- Head-to-head points league. Fantrax also lists six divisions, but they
  don't affect the schedule or seeding *(to confirm)*.
- A **scoring period** is half a week: Mon–Thu and Fri–Sun. Around the
  All-Star break a period can be longer (2025-26 period 33 lasted 11 days).
- A tied game counts as half a win and half a loss. Fantrax shows it as
  W-L-T, e.g. `21-11-1`.

## Earlier seasons
Always 30 teams, with the same franchise names. Settings per season are in
`pipeline/seasons.json`; the format changed over the years:
- **2019-20:** the COVID season. 34 regular-season periods in Fantrax
  (period 34, during the NBA's pause, has no games); the playoffs didn't
  follow the usual format (`"playoffs": "other"`). No champion
  (`"champion": null`). The knockout (best-of-3 series, 16 teams) stopped
  in the quarterfinals.
- A season marked `"playoffs": "other"` lists its playoff games period by
  period (`playoff_games`) instead of the Swiss board and bracket.
- **2020-21:** a shorter season that started in December: 30 regular-season
  periods. Playoffs before the Swiss stage (`"playoffs": "other"`).
  The playoffs: a knockout of best-of-3 series, 16 teams.
  Champion: Chicago Bulls, who beat Charlotte in the final (`"champion"`
  and `"runner_up"` in `seasons.json`). In
  period 22 Fantrax recorded 0 for every team; a period where nobody scored
  is left out (`fantrax.games_from_fantrax`).
- **2021-22:** the first season with the Swiss stage.
- **2022-23 and 2023-24:** today's Swiss stage, but one round ran over two
  Fantrax periods around the All-Star break, with the same pairings in
  both (2022-23: periods 36 and 37; 2023-24: 34 and 35). The second
  period's score decided the game: only those results agree with the
  pairings of the rounds after it (in 2023-24, Phoenix won period 35 but
  would have lost on the two periods added up). `"skip_playoff_periods"`
  leaves out the first one. Champions: Houston Rockets (2022-23),
  Sacramento Kings (2023-24).
- **2023-24:** the regular season ended after period 32. Fantrax still
  counts period 33 as regular season, but it held the first Swiss round, so
  `"regular_periods": 32` moves it to the playoffs.
  Its Fantrax scores include commissioner adjustments; the pipeline uses the
  adjusted total, the score that decided each game.
- **2026-27:** the scoring settings changed slightly, so raw scores aren't
  fully comparable with earlier seasons.
- Some games have a score of 0. Fantrax re-scores old games with today's
  roster rules, so a lineup that was legal at the time can now count as
  illegal and score 0. They're kept as they are.
- **2018-19**, the first season, isn't included: too many of these 0s, and
  the league has never counted it in its history.

## Regular season: 33 periods
- **Periods 1–29: round robin.** Every team plays every other team once.
  This schedule is set before the season starts.
- **Periods 30–33: Swiss-style.** Each team plays a current neighbor in the
  standings. These matchups are set one period at a time, so they aren't
  known in advance.
- The top 16 teams in the regular season reach the playoffs. The final
  standings (win rate, then points for) set the seeds. In 2025-26 this
  matched Fantrax's own ranking exactly.

## Playoffs, round 1: Swiss stage (16 teams, up to 5 periods)
- The top 16 of the regular season, seeded by their final rank.
- **3 wins:** through to the knockout. **3 losses:** out. That leaves 8
  teams for the knockout.
- Pairings, one game per period:
  - **Round 1:** seed 1 vs 16, 2 vs 15, ..., 8 vs 9.
  - **Later rounds:** teams with the same record play each other. Within
    each record group, the best seed plays the worst seed it hasn't met
    yet, then the next best, and so on (2025-26 round 4: seed 3 had played
    12, so 3 v 9, 5 v 7, 6 v 12). Every Swiss round from 2021-22 to 2025-26
    fits this.
- In 2025-26: periods 34–38, with 8, 8, 8, 6 and 3 games.
- How a tied game counts *(to confirm)*. The pipeline counts it as neither a
  win nor a loss.

## Playoffs, round 2: knockout (8 teams)
- **Bracket:** rank the 8 qualifiers by their regular-season seed (the
  Swiss record doesn't matter), then play 1v8, 2v7, 3v6 and 4v5.
- **Semifinals:** reseeded: the best seed left plays the worst seed left,
  the other two play each other. Then the final. *(To confirm.)* This fits
  every season from 2021-22 to 2025-26 (2024-25 aside: its quarterfinals
  fit no rule); a fixed bracket (1v8's winner against 4v5's) gives the
  wrong semifinals in 2021-22 and 2022-23.
- **Every round is a best-of-3 series of periods.** A third period is played
  only when the series is 1–1.
- 2025-26:
  - Quarterfinals: periods 39–41. Miami beat the Knicks and New Orleans
    beat Indiana, both 2–1.
  - Semifinals: periods 42–43.
  - Final: periods 44–45, Miami beat Oklahoma City 2–0.
  - **Champion: Miami Heat** (seed 3).
- How a tied game in a series counts *(to confirm)*. The pipeline counts it
  as neither a win nor a loss.

## In the data
- Our stats (all-play, luck, records) cover the **regular season only**,
  periods 1–33. Playoff games go to the `playoffs` block of `league.json`
  (`pipeline/playoffs.py`). In Fantrax they're in the PLAYOFFS view:
  "Playoffs - Round N" is period 33 + N.
- Fantrax's own playoff setting (`numPlayoffTeams: 4`, first playoff period
  34) doesn't describe the real format. Use the matchups, not that setting.
