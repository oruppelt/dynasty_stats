# UX/UI Improvement Plan

Started 2026-10-22 after a full review of `stats-app/` and `backend/`.
Replaces the old `ROADMAP.md` (deleted). Focused on what the ~30 league
members actually use the app for.

## Guiding idea

People open the app to answer three questions:

1. **How is my team doing?**
2. **Am I actually good, or just lucky?**
3. **What happened this week?**

The current UI is a generic analytics dashboard: it opens on a scatter plot,
there is no plain standings table, and the most interesting stat (schedule
luck) is buried in the last tab as an unlabeled number like `-2.950`.

What the existing metrics mean (useful for labelling them in plain words):

- **Strength** (`/strength`, `matrix[].Strength`) = all-play win %: in each
  scoring period, how often the team's score beat every other team's score.
- **Schedule luck** (`/schedule_strength`, `matrix[].Strength`) = actual wins
  minus all-play expected wins, summed over opponents. Units are "wins".
- **Scoring periods**: two matchups per week (Mon–Thu and Fri–Sun). `Match`
  is the period number (1, 2, ...) and `PERIOD` the same as text ("Scoring
  Period 14"). A calendar week is two consecutive periods. No time dimension
  reaches the UI today.

## Why this order

- **Foundations before features.** Phases 2 and 3 both need new data (records,
  per-week numbers). Today every endpoint re-downloads the CSV and copy-pastes
  the same pandas pipeline; adding features on top would mean a 4th and 5th
  copy. One shared computation first makes every later phase smaller.
- **Decide the architecture once, early.** Static JSON vs. live backend
  changes *how* Phases 2–3 get their data. Deciding later means building the
  data layer twice. (Decided: static JSON, see 1.3.)
- **Mobile and plain language are built into each feature**, not a separate
  pass at the end. New views are designed phone-first from the start.
- **Pick one chart library before building new charts** (Phase 3), so new
  work doesn't add a fourth.

## Working practices

- Each phase (or a meaningful chunk of one) gets its own branch, e.g.
  `ux/phase-2-my-team`. Commit in small, logical
  steps; merge to `main` when it is verified. `main` is what gets deployed.
- Before each commit: `npm run lint` and `npm run build` in `stats-app/`;
  `pytest` in `pipeline/` for calculation changes.
- Verify UI changes in the browser in **light and dark mode** and at
  **phone width**.
- Update the changelog at the bottom of this file when a phase or item lands.
- The hourly refresh commits to `main`, so a branch that changes the JSON
  format will conflict on `stats-app/public/data/`. Resolve by re-running
  `build_data.py` on the branch after merging `main` in.

## Decisions

- **Season rollover** (2026-10-23, replaces the sheet-per-season decision):
  a new season is a new entry in `pipeline/seasons.json`; the site has a
  season picker (see the changelog).
- **Recap unit** (2026-10-22): one scoring period, labelled "Period N".
- **Ties** (2026-10-22): rare; records are W-L with a tie as half a win and
  half a loss (no T column).

---

## Phase 0: Bug fixes ✅ (done 2026-10-22)

Merged into the monorepo's `main` with the old histories.

- [x] Luck tab "Best Luck" tile showed the *worst* luck value.
- [x] All-vs-All tooltip "Record" was `{wins}-{100 - wins}` (nonsense like 1-99).
      Backend now sends `matrix_games`; tooltip shows the real head-to-head.
- [x] Dark mode broken: hardcoded gray text/backgrounds in cards, heatmap
      labels/borders/empty cells, scatter median lines and axis text.
- [x] Scatter quadrant colors used the *average* while the dashed lines were
      drawn at the *median*.
- [x] Backend endpoints returned HTTP 200 + `{"error": ...}` on failure.
- [x] Scatter chart created 30 new `Image` objects on every render.
- [x] Tab badges showed stale "6598h ago" from old localStorage data.
- [x] Theme toggle needed two clicks when the theme was "system".

---

## Phase 1: Foundations (small, unblocks everything else)

### 1.1 Quick follow-ups from Phase 0 testing
- [x] ~~Re-run the snapshot~~ No longer needed: data is rebuilt hourly.
- [x] ~~Remove `Cache-Control` from the Next API routes~~ The API routes are gone.
- [x] Fix the nivo version mismatch (`@nivo/heatmap` 0.88 vs
      `@nivo/scatterplot` 0.99, which appears unused). It causes 2 React
      errors inside `@nivo/legends` in the dev console.
      Scatterplot removed, heatmap upgraded to 0.99; console is clean.
- [x] Delete dead code: `components/Auth.tsx`, `components/widgets/HeatMap.tsx`
      (also `ErrorBoundary.tsx`, `ui/empty-state.tsx` and the unused
      `recharts` package).
      (The stray root-level Next.js files stayed behind in the old folder.)
- [x] Fix doc drift in `CLAUDE.md` (rewritten for the new architecture).
- [x] Upgrade Next.js 15.0.3 to the latest 15.x and run `npm audit fix`.
      Render's build log reports 31 vulnerabilities (1 critical). Most of
      them affect a running Next.js server or dev tooling, so a static site is
      barely exposed, but they shouldn't stay.
      Now 15.5.28; audit 30 → 12. The remaining 12 are all build tooling
      and need Next 16 / Tailwind 4 / ESLint 9 (see Phase 5).
- [x] Render build command: change `npm ci && npm run build` to
      `npm run build`. Render already installs dependencies before the build
      command, so they currently install twice (~15s wasted per deploy).

### 1.2 Repository layout ✅ (done 2026-10-22)
One repo, `oruppelt/dynasty_stats` on GitHub (local folder `dynasty-stats`), with `pipeline/` and `stats-app/`. Both old
histories were merged with `git subtree`. Setup steps are in `DEPLOYMENT.md`.

### 1.3 Architecture ✅ (done 2026-10-22): static data
An hourly GitHub Action runs `pipeline/build_data.py`, which commits
`stats-app/public/data/*.json` when the data changed. Render serves the
static export. No backend server, cache layers or rate limits.

### 1.4 One computation, one payload
- [x] `pipeline/league_data.py`: the CSV is fetched **once**, and every
      dataset is computed from that one dataframe as pure functions. Output
      is identical to the old endpoints (verified on the live sheet).
- [x] `pytest` tests on a small hand-checked fixture league.
- [x] Clean column names (trailing spaces leak into the JSON as `'Team1 '`
      keys everywhere in the frontend) and keep `PERIOD`.
      Matrix rows now use `Team`; `PERIOD` is kept as `Period` in the
      dataframe but not yet in any output (`Match` is the numeric form of it).
- [x] Add actual W-L and per-period numbers (score, all-play wins, result).
      `teams` and `results` in `league.json`.
- [x] Single `league.json` payload in the shape Phases 2–3 need.
      The old datasets live inside it until their widgets are retired; the
      separate files are gone.

### 1.5 Frontend data layer
- [x] One `useLeagueData()` hook plus shared types in `lib/league-data.ts`.
      This replaces the five copy-pasted fetch blocks.
- [x] Remove `logger.info` calls from render paths. (`lib/logger.ts` deleted.)
- [x] `api-client.ts` retry/timeout/request-ID machinery is overkill for
      static files. (Deleted; React Query's retry covers it.)

---

## Phase 2: "My Team" home + standings ✅ (done 2026-10-22)

Reviewed 2026-10-22 after 1.4 landed: `league.json` now has W-L, all-play
W-L, luck and per-period results, so Phase 2 needs no pipeline work, and a
little of Phase 3 (recent periods) comes almost free.

### 2.1 Persistent team selection
- Team picker in the `Header`, with the team's logo. A native `<select>`:
  on phones it opens the system picker, and typing jumps to a team. A custom
  searchable combobox isn't worth the code for 30 teams.
- Persist in `localStorage` **and** sync to the URL
  (`?team=Dallas+Mavericks`) so links can be shared in the group chat. A
  `?team=` link wins over the stored team.
- Remove the centered `<select>` from `Dashboard.tsx`.
- Remove the sidebar (`components/layout/Sidebar.tsx`, `lib/layout-store.ts`):
  it only holds non-functional Settings/Help buttons and takes 280px.
- Header shows "Through period N" next to the update time (was Phase 3).

### 2.2 New tab: "My Team" (default when a team is selected)
- Record (W-L) and standings rank.
- All-play record, e.g. "770–158 (.830)", and its rank.
- Luck in plain language: "Won 5.9 more games than their scores earned",
  with a lucky/unlucky color.
- Points for / against, each with league rank.
- Recent periods (last 5): result, score, opponent, and how many teams the
  score would have beaten. (From Phase 3; the data is in `results`.)
- Easiest and toughest opponents from the all-play matrix.
- Phone-first: a single column, tiles in a grid from `sm:` up.
- No team selected: a grid of team logos to pick from.

### 2.3 Standings table (default when no team is selected)
`# | Team | W-L | All-play | All-play % | Luck | PF | PA`, sorted by win rate,
then points for; every column sortable.
- Selected team's row highlighted.
- On phones: sticky team column, horizontal scroll for the rest.
- Its own small table on TanStack Table: all 30 rows, no pagination or
  search (`data-table.tsx` pages by 10).

### 2.4 Retire the Strength and Luck tabs (was Phase 5)
The standings table shows both numbers (all-play % and luck) side by side
with the record, so the 30 tall ranking cards go: `TeamStrengthWidget`,
`ScheduleLuckWidget`, `ModernRankingCard`, `BidirectionalBar`,
`TeamStrengthTable`. Tabs become My Team, Standings, Points, All vs All,
Schedule.

---

## Phase 2.5: Visual pass ✅ (done 2026-10-22)

Review on 2026-10-22 (all tabs, light and dark, 390px phone width). The two
new tabs read well; the three older chart tabs are the weak spots. Doing
this before Phase 3 sets the chart style (palette, logos, team labels,
card layout, one library) that the new charts then follow. It absorbs
the old Phase 4.

### Points scatter (worst)
- [x] Axis ticks: odd values (`13,648.10`, `6,879.8`), a tick every 250,
      labels rotated. Use round ticks (every 1,000) with no rotation.
- [x] The selected team isn't visibly highlighted, and the quadrant colors
      never render (chart.js ignores borders on image points). Shade the
      quadrants, label the corners ("Scores a lot, allows little", ...),
      and fade the other teams when one is selected.
- [x] Remove the "📊 Viewing: …" panel; it only restates the picker.
- [x] Rebuild it in nivo (`@nivo/scatterplot`, logos as custom nodes).
      That leaves one chart library and drops chart.js before Phase 3.

### Heatmaps (All vs All, Schedule)
- [x] 900 two-decimal numbers in tiny cells read as noise. Show color only,
      with the value in the tooltip (or numbers only at large widths).
      Numbers stay where they fit (cells of 22px+ for %, 30px+ for luck),
      shortened to "66" / "+0.7". Smaller screens rely on seven stepped
      colors with a legend, a row/column highlight on hover, and tooltips;
      below 640px the default is a list of the selected team's opponents.
- [x] Column labels are clipped ("Minnesota Timberwolv"). Use 3-letter
      team codes (MEM, OKC) on the axes and full names in tooltips.
- [x] Highlight the selected team's row and column.
- [x] Schedule uses saturated red–green (hard for colorblind viewers, and
      it has no legend). Use a single diverging palette for both heatmaps
      (e.g. orange–white–blue), with a legend.
- [x] Dark mode: black cell labels on dark cells.
- [x] Schedule tab is mislabeled (was Phase 4): it shows luck per opponent,
      not schedule difficulty. Rename it ("Luck by opponent") and reword.
- [x] Phones (was Phase 4): the matrix is unusable at 390px. Below `md:`,
      show the selected team's row as a list ("vs BOS: 93%").

### Across the site
- [x] Team logos with dark ink (Nets, Spurs, ...) vanish in dark mode. Put
      logos on a light disc in `TeamLogo` and in charts.
- [x] Card titles in the old tabs are dashboard-speak ("Points For vs Points
      Against Analysis", "Schedule Strength Analysis"). Use plain titles and
      one-line explanations like the new tabs, with a collapsible "What does
      this mean?" (was Phase 4).
- [x] Emoji in the UI (📊, 🟢, 🔴) next to lucide icons elsewhere. Use icons
      or color only.
- [x] Content widths differ per tab (My Team `max-w-4xl`, the rest 7xl).
      Pick one reading width for text views; charts may go wider.
- [x] Every tab switch fades content in (framer-motion), so the page looks
      washed out for ~0.3s. Drop the animation (and probably the dependency).
- [x] Friendly error state with a "Retry" button instead of raw
      `HTTP 500: ...` (was Phase 4).

---

## Phase 3: Time dimension (scoring periods, `Match`) ✅ (done 2026-10-22)

Biggest new-feature opportunity and the most shareable content.

- [x] **Chart library:** nivo. Both season charts use `@nivo/line` (one
  shared `SeasonLines`); `@nivo/bump` wasn't needed.
- [x] **Recap** tab for a scoring period, "Period N", latest by default, with
  a picker (previous/next and a list):
  - Top and lowest score of the period.
  - "Unluckiest loss": lost, but would have beaten N teams that period.
  - "Luckiest win": won, but would have beaten only N teams.
  - Biggest blowout, closest game.
  - All games, the viewer's first, each score with how many teams it beat.
- [x] **Rank over the season** (Season tab): rank after each period,
  standings or all-play (toggle). Selected team highlighted, others faded,
  hover highlights any team.
- [x] **Luck over the season** (Season tab): luck to date per team. The
  pipeline computes it (`luck_to_date` in `results`) with the same formula
  as the season luck, on the games played so far, so the last point is the
  standings number.
- [x] **Last 5** in the standings table: one bar per period, height = share
  of teams the score beat, dark = won.

- [x] **Share a recap** (2026-10-22): `?period=N` opens that period's recap;
  a Share button uses the phone's share sheet or copies the link.

- [x] **Recap card on My Team** (2026-10-23): the viewer's game in the
  latest period, where its score ranked, any recap highlights it made (top
  score, closest game, ...), and a "Full recap" button that opens the Recap
  tab on that period.

---

## Phase 4: Polish the existing analysis views

Merged into Phase 2.5 (2026-10-22).

## Phase 5: Cleanup

- [x] Next.js 16, Tailwind 4 and the ESLint 9 flat config (2026-10-23).
  `npm audit` for what ships: 0. One advisory is left in lint tooling
  (`braces` under eslint-config-next, no fixed release yet).
- [x] Delete `ROADMAP.md` (pre-monorepo; described the cache layers and
  backend that no longer exist).
- [x] One `matchups` block in `league.json` replaces the older `strength`,
  `schedule_strength` and `for_against` datasets (and their duplicated
  totals and ranks).
- [x] ~~Remove the legacy endpoints and the cache layers~~ Done with the
  move to static data (Phase 1.3).

---

## Changelog

### 2026-12-26: Projected wins and strength of schedule (branch `ux/sos-projection`)
- Standings → Table: **Proj. W** (projected regular-season wins), **SoS played** and **SoS left** (1 = hardest).
  My Team's header adds "Projected 24.3 wins · the 2nd-easiest schedule left".
- `pipeline/projection.py`: a rating per team (score average, recent periods x0.9 per period back, and its
  spread); a game's win chance is the chance one score beats the other (normal). Chosen on a backtest of
  2021-22 to 2025-26 over the elite-score ratio and the all-play rate. Swiss games not set yet count half a win.
  The season file's `projection` block (null for sheet data; finished seasons don't have it, so the columns hide).

### 2026-11-29: Playoffs simulator (branch `playoffs/simulator`)
- Standings → Playoffs has a simulator: click the winner of every game and the Swiss rounds pair up from the picks,
  then the knockout bracket and the champion. Before the playoffs it uses today's top 16 (it's the whole view
  then); during them it's a Results / Simulator switch, with every game played locked (a series stays open until
  someone has 2 wins). Nothing is saved. Hidden once there's a champion.
- Pairing rules checked by replaying 2021-22 to 2025-26: the Swiss stage avoids rematches (the best seed plays the
  worst seed it hasn't met), and the semifinals are reseeded (best seed left v worst). Every season matches except
  2024-25's quarterfinals, which fit neither rule.

### 2026-11-25: Franchise → Draft (branch `draft/franchise`)
- History → Franchise has a Draft tab (after Legends): the franchise's draft score and rank among the drafters, per
  pick, hits, kept, best and worst pick; every pick it made, sortable, with vs slot, lineup points for it and
  elsewhere (a bar each) and seasons on its roster; a player opens to his seasons since.
- A re-drafted player (a placeholder for a rookie not in Fantrax yet) now counts as a miss: value 0, none of his
  points, like a retired player taken.

### 2026-11-25: Draft (branch `draft/history`)
- History → Draft: every pick of every draft (season picker, or all drafts; round filter), sortable by any column:
  value, vs slot, rookie points (first 3 seasons), regular-season and total points, starts, salary earned, points for
  the team that drafted him. A player opens to his seasons since (teams, contract, salary, points).
- Value: the average salary after the rookie deal for drafts whose 4th season has started; regular-season points on
  any roster (lineup or bench) for the newer ones. vs slot: compared with the picks two either side in every draft.
- Drafters: each team's draft score (vs slot in average first-round picks, so salary and points drafts add up), per
  pick, hits, best and worst pick, points for itself and the share it kept. This season's draft and re-drafted
  players aren't counted.

### 2026-11-25: Rings table, take two (branch `champions/rings-v2`)
- A lost final: on the runner-up's roster (lineup or bench) in any game of the final, so a pickup between games counts.
- Columns: rings, lost finals, finals points (every final, won or lost), career playoff points and starts (any
  team). Points and salary are gone. Every ring holder is listed, 30 at a time ("Show 30 more").

### 2026-11-25: Champions' players and rings (branch `champions/rings`)
- History → Champions: every title opens to the champion's players (a player gets a ring for scoring for the
  champion that season, playoffs included): regular-season, playoff and final points, starts (+ playoff starts)
  and the salary the champion paid, with the final's top scorer.
- A **Rings** table: the top 30 ring holders by rings, then finals reached, then points in finals, with lost
  finals, points for the champions and salary. `pipeline/champions.py` → `data/champions.json`.

### 2026-11-24: Rivalry page (branch `rivalry/history`)
- History → **Rivalry** (`?rivals=<team>,<team>`), replacing Matchups → Rivalry: two franchises over every season.
  A header in both teams' colors (all-time record, playoffs, streak, last meeting, team pickers), storylines
  worked out from the data (one-way traffic, a streak, playoff series, the rivalry's top scorer, who won their
  trades, players who played for both), a timeline of every meeting (playoffs in gold, record games tagged) and
  trade (with links to the trade page), the rivalry's records, its players (top scorers in their games, best
  game, played for both), the trades' balance, and this season's comparison and score chart.
- My Team: a **Next: <opponent>** card under the latest period (record over every season, last meeting, two
  storylines, a Rivalry button); the opponents in Up next open the rivalry too.
- History → Franchises renamed **All-time table** (next to Franchise, the one team's page).
- `pipeline/rivalry.py` writes `data/rivalries/<team>.json`.

### 2026-11-23: Honor in the Recap and on My Team (branch `honor/recap`)
- Recap: an **Honor this period** card under the highlights, only when honor was earned that period
  (players passing 6,000 / 17,000 for their franchise). The regular season's last period also carries what the
  season's end decided (title, final, first seed, season high and low, bottom five) and milestones passed in
  the playoffs. The viewer's team first; team names open the franchise page; in the PDF too.
- My Team: **Honor this season**: every achievement of the team this season, the season's total, and the
  franchise's honor, rank and balance, with a link to its page.
- `honor.json`: every achievement has its `recap_period`.

### 2026-11-16: Franchise page and honor (branch `franchise/prestige`)
- History → Franchise (`?franchise=`): a header in the team's colors (logo, the motto as a big quote, record,
  honor and its rank, small title banners), then three tabs: **Trophy room** (what honor buys and its prices;
  retired jerseys in the rafters; declared highlights, with a priced empty slot and muted ideas
  from the games), **Honor** (by season, rules, what was spent, every franchise) and **Legends**. Free things
  (title banners) stay small; bought ones are the show. Runner-up banners dropped; the rival reward dropped
  (it bought nothing).
- `pipeline/honor.py` writes `data/honor.json`: achievements from every season (title +100, runner-up +25,
  regular-season winner +15, season high +15, bottom five −10, fewest points of a season −10, a player passing 6,000 / 17,000 points for the
  franchise +10 / +70, playoffs included; every achievement dated, a milestone by the period it was passed in), and the rewards in `pipeline/data/honor_rewards.json`, checked against each franchise's
  honor. A reward can bring a picture (`stats-app/public/honor/`): a retired jersey's, a highlight's.
- The Franchises table's team names open the page.

### 2026-11-16: How this team was built (branch `players/team-built`)
- Players → Teams gets a second card, **How this team was built**: for a
  team (the viewer's by default), every player on today's roster with how he
  got there (drafted, with whose pick and the trade that brought it; signed,
  with the bid; traded for, from whom and when) and his lineup points and
  starts with the team since. A summary line ("5 drafted, 2 traded for, 5
  signed") and the trades behind the most of today's points.
- A row from a trade opens to what the team gave for him, and how it had got
  each of those, back to drafts and signings (the trade tree run
  backwards). Every trade date links to the trade page.
- Pipeline: `lineage._compute_built` writes `data/players/built.json` (40 KB
  compressed). A player page's trades are now in timeline order, so the
  pages don't change on every run.

### 2026-11-16: A page for each trade (branch `players/trade-page`)
- Players → Trade: one trade, shareable as `?trade=<id>` (like `?player=`):
  the teams, date, season and period; each side's items with what each got
  out of it (the split bar and per-item points, `TradeSides`, now shared with
  the trade panel on the player page); and the trade tree for every side.
- Before a trade is picked: every trade, newest first, filtered by team (the
  viewer's by default) and by a player or pick, 25 at a time.
- Links to it: "Open the trade" in the player page's trade panel, and each
  "traded <date>" in a trade tree opens that trade.
- The view picker wraps to a second row on phones (six views no longer fit
  in one).

### 2026-11-16: Career leaders: sort and filter (branch `players/career-sort`)
- Players → All-time → Career leaders gets **Sort by** (points, points per
  game, points per $1M, career salary, games played, seasons) and **At
  least** (any, 25, 50, 100 or 200 starts). Picking a rate (per game, per
  $1M) sets the minimum to 50 starts, which can be changed. 25 rows, then
  "Show 25 more"; the count of players that qualify is shown.
- The sorted column has the arrow and is bold. On a phone, sorted by
  anything but points, the sorted stat comes right after the player (the
  team logos make room), since its own column is off to the right.
- `alltime.json`'s `career` (and `with_playoffs.career`) now has every player
  with a start, not the top 25 (752 KB, 95 KB compressed, from 288 KB).

### 2026-11-15: Career path: points per game, picks, trade results, trade trees (branch `lineage/ppg-strip`)
- The career strip drops the per-period points bars (they can't cover a
  pick, and doubled the player pages): each stint block shows his points
  per game there instead, and the stint card has points, starts, periods
  and per game. A "now" line marks the season in progress.
- **Picks as assets:** a drafted player's path starts with the pick he was
  drafted with, as striped blocks from its original team through every
  trade to the draft ("Drafted: round 1, 2nd pick with PHI's pick"). In a
  trade, a pick says who it became ("2025 round 1 pick (PHI) → #2 Dylan
  Harper"); round-2 picks the order only infers are marked "likely".
- **Trade results:** the trade panel shows what each side got out of it
  (lineup points and starts, regular season, while the player stayed; a
  pick: the player drafted with it, if that team used it), per item and per
  team, with a split bar in the teams' colors.
- **Trade trees:** "Follow the trade tree" opens, across the stint card,
  what each team did with everything it got: kept, dropped, or traded on,
  and then what came back, and so on (8 levels), with each tree's points in
  all. Every trade is in `data/players/trades.json`, loaded only then.

### 2026-11-15: Player timeline (branch `lineage/player-timeline`)
- Players → Player gets a **Career path**: a strip read left to right,
  oldest to newest, with one block per stint in the team's colors (dashed:
  free agency) over his points in every period (faded: bench; shaded: the
  playoffs; a "now" line in a season in progress). Click a block or a bar
  to open the stint; the card under it (arrows step through the stints, it
  opens on the latest) shows how he got there (drafted with round and pick,
  signed with the bid, re-signed, traded), what he did there (points,
  starts, periods, best period, contract) and how he left. A trade opens to
  show what each team got, and a player in it opens his page. Every move
  is also a list, oldest first. Labels show only where they fit, so the
  same strip works at phone width.
- The page header: the current team "since <date> (traded/signed/...)", and
  a "This season" stat.
- Data: `pipeline/lineage.py` (from `pipeline/data/transactions/` and the
  player cache), `timeline` and `trades` in `data/players/player/<id>.json`;
  tests in `pipeline/tests/test_lineage.py`.

### 2026-11-15: Player page and more player records (branch `players/page`)
- Players → **Player**: search any player ever on a roster; career totals,
  season by season (team, points, starts, games, playoffs, bench, periods
  on the roster, salary, contract) and the 5 best periods
  (`data/players/index.json`, `data/players/player/<id>.json`). Any player
  name on the site opens it; `?player=<id>` links to it.
- All-time: longest-serving (most starts for a franchise; also a
  Points/Starts switch on Franchise scorers), journeymen (most franchises),
  best value (points per $1M of salary), share of team points.
- Teams: "Kept", the share of lineup points by players on the roster at
  the end of last regular season.
- Salary: player views (season and career leaders, best seasons, best
  value, the player page's career salary) count each season's salary in
  full, whichever team paid it (`players.season_salary`); team views
  (Franchise scorers, the player page's Paid per team) count what the team
  paid, a share per period on its roster (`players.salary_paid`). The
  season in progress counts the share played so far. Each card says which.

### 2026-11-15: All-time player records with playoffs (branch `players/alltime-playoffs`)
- Players → All-time: a "Regular season / With playoffs" toggle. With
  playoffs, the franchise scorers, career leaders, best seasons and best
  periods count playoff lineup points too (`with_playoffs` in
  `data/players/alltime.json`); the bench list stays regular season.
- The all-time playoff lists (periods, career leaders) show 15, not 10.

### 2026-11-15: Player records, My Team and Recap players, playoffs (branch `players/stats`)
- Players → All-time: franchise scorers (a team picker, your team first),
  career leaders, best seasons, best periods ever (lineup, bench,
  playoffs), playoff career leaders (`data/players/alltime.json`).
- Playoff leaders and playoff periods in Leaders and Best periods.
- My Team: "Your players" (top 5 scorers, best period, the latest
  period's top scorer, bench points and rank).
- Recap: "Players of the period" (top 5, the best bench games, your top
  scorer). Not in the PDF yet.
- 2019-20 period 29 left out of the player stats (`skip_player_periods`).

### 2026-11-15: Players section (branch `players/stats`)
- Player data from Fantrax: every team's roster with each player's points
  per period, all seasons from 2019-20 (`pipeline/players.py`, cached in
  `pipeline/data/players/`). The lineup's points match the team scores.
- A new top-level **Players** section: Leaders (season points for a
  fantasy team, starts, games, per game), Best periods (in the lineup and
  left on the bench), Teams (lineup and bench points, top scorer).
- Roadmap: what Fantrax has for trades, claims, drafts and picks, and the
  player lineage goal (ROADMAP.md, section 3).

### 2026-10-26: Top-5 periods instead of period highs (branch `ux/top5-periods`)
- Season → Records and History → Records: "Most period highs" (the single
  best score of 30) becomes **Most top-5 periods**: periods with one of the
  5 best scores (a tie for 5th counts for each team). Data key
  `top5_periods` (`records.top_period_counts`). The season files' records
  were recomputed from their stored results; the rest of each record book is
  unchanged.

### 2026-10-26: Results the morning after the last game (branch `data/refresh-after-periods`)
- A period counts as played from 03:00 ET on the day Fantrax ends it
  (Monday or Friday; `fantrax.played_from`), once its last games (Sunday or
  Thursday night) are over, instead of at Fantrax's 19:00 ET close. Scores
  can still move a little until then, and stat corrections come later anyway.
- The refresh runs every 2 hours on Monday and Friday from 08:17 UTC, once
  at 00:17 UTC on Tuesday and Saturday (after Fantrax's close), and daily at
  12:17 UTC on the other days.

### 2026-10-25: Default season picks itself (branch `data/auto-default-season`)
- The site opens on the newest season with at least 4 periods played, else
  the newest season with data (`write_index`, `DEFAULT_MIN_PERIODS`).
  `default` is gone from `pipeline/seasons.json`, so 2026-27 takes over
  after its 4th period without a manual change.

### 2026-10-25: Recap as a PDF (branch `ux/recap-pdf`)
- A **PDF** button on the Recap, next to Share: the period's recap (the six
  highlights and every game) as a one-page PDF, light theme and a fixed
  layout whatever the screen, with a link back to that recap. Phones open the
  share sheet (straight into a chat); computers download it.
- Made in the browser (`lib/pdf.ts`: html-to-image draws an off-screen
  `RecapReport`, jsPDF wraps it; both load on first click). The page is as
  tall as the report, so later additions (standings, charts) extend it.
- `@theme inline` in `globals.css`, so a `.theme-light` subtree can be light
  inside the dark theme.

### 2026-10-23: History section (branch `ux/all-time`)
- The Records tab becomes **History**, for every season together (the season
  picker doesn't apply; the season note is hidden there):
  - Champions: each season's champion, finalist and best regular season,
    and the teams that reached a final.
  - Franchises: career table by rates (win %, all-play %, score index,
    luck, average finish, playoffs, finals, titles), and a season-by-season
    grid of regular-season ranks shaded by the playoff run.
  - Head to head: a team's career record against every team (playoff
    games apart), and the all-pairs heatmap.
  - Records: top-10 lists across seasons (best/worst/luckiest seasons,
    games against the period average, streaks). Games with a 0 score
    (Fantrax re-scoring) are left out of the game lists.
- The season's record book moves to Season → Records.
- The view buttons under the tabs (e.g. Standings → Table · Form ·
  Playoffs) are now a bigger segmented control with the picked view in the
  accent color, full width on phones; the small pills were easy to miss.
- 2020-21: Chicago champion, Charlotte runner-up; 2019-20: no champion.
- Franchises → Season by season: a Standings / Playoffs switch. Playoffs
  labels each season's run (champion, F, SF, QF, R1). The earlier formats'
  rounds come from their best-of-3 series (`alltime.knockout_rounds`);
  2019-20 stopped after the quarterfinals.
- New `data/alltime.json` from `pipeline/alltime.py`; a season with an
  earlier format can name its `"champion"` in `seasons.json`.

### 2026-10-23: Swiss stage for 2022-23 and 2023-24 (branch `fix/allstar-playoff-rounds`)
- Both seasons get the full Playoffs view (Swiss board, bracket, champion)
  again. One Swiss round ran over two periods at the All-Star break; the
  first of the two is left out (`"skip_playoff_periods"`), since the second
  period's score decided the game.

### 2026-10-23: Earlier playoff formats, unplayed periods (branch `ux/earlier-playoffs`)
- A season with an earlier playoff format shows its playoff games period by
  period in Standings → Playoffs, instead of nothing.
- 2022-23 and 2023-24 marked as an earlier format for now (their Swiss stage
  ran differently, which stopped their build).
- A period where every team scored 0 is left out (2020-21 period 22) rather
  than counted as 15 ties.

### 2026-10-23: Past seasons 2019-20 to 2024-25 (branch `ux/add-past-seasons`)
- Six earlier seasons in `pipeline/seasons.json`, with notes: the COVID
  season and 2020-21 (no Swiss stage: their playoffs aren't shown), 2021-22
  (first Swiss stage), 2023-24 (regular season ended after period 32).
- `"regular_periods"` for 2023-24: Fantrax counts its period 33 as regular
  season, but it was the first Swiss round.

### 2026-10-23: Ready for past seasons (branch `ux/past-seasons`)
- The refresh workflow's Run button takes a season, to build one past
  season with the stored cookie.
- Per-season settings in `pipeline/seasons.json`: a note shown above the
  tabs (e.g. a shorter regular season), and `"playoffs": "other"` for
  seasons before the Swiss stage: the Playoffs view says the format was
  different instead of showing a wrong Swiss board.

### 2026-10-23: Grouped tabs, Records, Rivalry, What if (branch `ux/more-views`)
- Nine tabs become six sections, one row on phones: My Team, Recap,
  Standings (Table, Form, Playoffs), Season (Rank & luck, Points), Matchups
  (Rivalry, All vs All, Luck, What if) and Records. A section with several
  views shows them as a row of buttons under the tabs.
- **Records** (`pipeline/records.py`): top-5 lists of highest scores, best
  and worst against the period average (periods with more NBA games score
  higher), blowouts, closest games, unluckiest losses, luckiest wins, win
  and losing streaks, and most period highs. Your team is highlighted.
- **Rivalry**: any two teams: head-to-head record and games, how often each
  outscores the other, a side-by-side comparison, and both teams' scores
  period by period (the periods they met marked).
- **What if** (`matchups.schedule_swap`): a team's record with each other
  team's schedule, the easiest and hardest schedules, and the full grid.
### 2026-10-23: Schedule (branch `ux/schedule`)
- The pipeline adds a `schedule` block from Fantrax's public league info:
  each period's dates, the last regular-season period, and the
  regular-season games still to play.
- My Team: an "Up next" card with your next 4 games (dates, the opponent's
  record and rank, how often your score has beaten theirs). Swiss periods
  not paired yet say so. Hidden once the regular season is over.
- Period dates next to the period on My Team and in the Recap.
- 2025-26 got its period dates (its games are all played).

### 2026-10-23: Wording pass before the public release (branch `ux/copy-review`)
- My Team speaks to the viewer ("you", "your scores") instead of an unclear
  "it" or "their": the latest game, the stat tiles, recent periods and the
  easiest and toughest opponents.
- "Beat 13 of 29" is explained the same way on My Team and in the Recap;
  the recap's luckiest win and unluckiest loss say what the score beat.
- Standings: a one-line description, with the definitions (all-play, luck,
  PF/PA, last 5) moved into "What does this mean?".
- Shorter descriptions on Form, Season, Points and Luck; "hover or tap".
- Bigger key numbers: team name and record, the latest score, stat tiles and
  recap highlights.

### 2026-10-23: Form tab (branch `ux/form-view`)
- `pipeline/form.py` (tests in `tests/test_form.py`): each period's score
  ranks; per team the top-7 finishes, an elite score (7 points for the best
  score down to 1 for the 7th), both weighted 0.9 per period back, and the
  all-play rate over the last 5 periods; the form rank averages the three
  ranks. From the `playoff_strength_analyzer` notebook. `form` block in each
  season file (added to the frozen 2025-26 file from its own games; the rest
  of the file rebuilt identically).
- New Form tab after Standings: the teams by form, the score rank in each of
  the last 8 periods (top 7 in blue), top-7 count, elite score with a bar,
  last-5 all-play and the standings rank to compare. Phones show the ranks
  and the elite score. The tab bar is 5 columns on phones, 9 on desktop.

### 2026-10-23: Team colors in the Season charts (branch `ux/season-team-colors`)
- "Teams in color": quick picks (top 8, top 16, 17–30, all, none) and a chip
  per team; it applies to both Season charts and doubles as their legend.
  The default is the top 8; the viewer's team is always in color.
- Lines in team colors (`teamLineColor` in `lib/nba-team-colors.ts`: one
  color per team, spread over as many hues as the brands allow, lightened on
  the dark theme or darkened on the light one), with a small logo and code at
  each line's end, spread apart so they don't overlap.
- Fixed the Clippers' entry in the team colors ("Los Angeles Clippers").

### 2026-10-23: Season switch (branch `ux/season-switch`)
- Seasons and their Fantrax league IDs in `pipeline/seasons.json`; the data
  is one file per season (`data/seasons/<season>.json`) plus a season list
  (`data/seasons.json`). Finished seasons are frozen; the hourly job builds
  the others. The `FANTRAX_LEAGUE_ID` and `LEAGUE_SHEET` variables are gone.
- Season picker in the header (only with more than one season) and a
  `?season=` link; the default season stays out of the URL. Switching resets
  each view's own picks (period, Swiss round); the team stays.
- The header says "Final" once a season has a champion.

### 2026-10-23: Playoffs tab (branches `fantrax/playoffs`, `ux/playoffs-tab`)
- `league.json` gets a `playoffs` block from Fantrax (Swiss rounds and
  standings, knockout series, champion; rules in `LEAGUE.md`).
- New Playoffs tab: the champion; the knockout bracket (series score, seeds,
  every period's score); the Swiss table (seed, a W/L chip per round with
  the opponent and score on hover, record, through or out); the Swiss games
  by round. The viewer's team is highlighted. Before the playoffs it shows
  how they work.

### 2026-10-23: Fantrax data source (branches `fantrax/client`, `fantrax/switch`)
- `pipeline/fantrax.py` reads the schedule (public API) and the scores
  (with a browser's session cookie) into the same games table as the sheet.
  Checked on the real 2025-26 and 2026-27 leagues.
- The hourly workflow uses it once `FANTRAX_LEAGUE_ID` and `FANTRAX_COOKIE`
  are set (see `DEPLOYMENT.md`); until then it reads the sheet.

### 2026-10-23: Roadmap and league rules (branch `docs/roadmap-fantrax`)
- `ROADMAP.md`: the plan to replace the Google Sheet with Fantrax data, and
  feature ideas. `LEAGUE.md`: the league format.

### 2026-10-23: Tooling upgrade (branch `ux/tooling-upgrade`)
- Next.js 15.5 → 16 (Turbopack builds), ESLint 8 → 9 with a flat config,
  Tailwind 3 → 4 (config moved into `globals.css`). React stays on 18.
- The newer React hooks lint rules led to two small fixes (no setState
  straight in an effect). Buttons keep the pointer cursor.
- Removed unused packages: `@radix-ui/react-icons`, `@shadcn/ui`,
  `tailwindcss-animate`, `autoprefixer` (built into Tailwind 4).

### 2026-10-23: Recap card on My Team (branch `ux/my-team-recap-card`)
- My Team shows the latest period under the team header: result and score,
  the score's place that period, the recap highlights the team made, and a
  "Full recap" button (opens the Recap tab with `?period=`).

### 2026-10-22: Recap links and cleanup (branch `ux/cleanup-period-link`)
- `?period=` recap links and a Share button.
- `league.json`: `matchups` (all-play, head-to-head wins and games, luck
  matrices) replaces `strength`, `schedule_strength`, `for_against`; never
  played is `null` in every matrix. ~10% smaller; tests updated.
- Loading placeholder uses fixed bar heights (random ones differed between
  server and client). `ROADMAP.md` deleted.
- Checked in the browser: a period link, picker updates the URL, leaving
  the tab clears it, heatmap tooltips and Points on the new data, phone
  width. Lint, build, 20 pytest tests pass.

### 2026-10-22: Phase 3 season views (branch `ux/phase-3-season`)
- Pipeline: `luck_to_date` per team per period (test: zero after period 1,
  equals season luck at the end, sums to zero every period).
- New tabs Recap and Season (seven tabs: two rows of four/three on phones,
  one row from `md:`). Standings get a Last 5 column.
- `@nivo/line` added (first-load JS 270 -> 286 kB).
- Checked in the browser: dark and light, desktop and 390px, hover
  tooltips, period picker, rank toggle, no-team state. Lint, build, 21
  pytest tests pass.

### 2026-10-22: Luck fix and Phase 2.5 visual pass (branch `ux/visual-review`)
- **Luck was wrong.** Expected wins were counted once per opponent, actual
  wins once per game, so the 45 rematches inflated luck: it summed to +45
  across the league. Expected wins are now win rate x games played; luck
  sums to zero (test added). Strength is now the exact all-play win %.
- Matrices use `null` for never-played pairs: -1 was a real luck value
  (Hawks-Pelicans and Pistons-Bucks showed as blank).
- Standings ordered by win rate, then points for. Phone header title
  "Fantasy Stats".
- Heatmaps: one shared component, colorblind-safe orange-blue scale with a
  legend, team codes, selected team outlined, hover crosshair, plain
  tooltips, numbers when they fit, a list view on phones. Schedule tab is
  now Luck ("Luck by opponent").
- Points scatter rebuilt on nivo: round ticks, quadrants shaded and
  captioned (top right = best), selected team highlighted. chart.js,
  react-chartjs-2 and framer-motion removed (first-load JS 336 -> 270 kB).
- Logos on white discs, explainers, Retry error state, one content width,
  no fade-in on tab switch.
- Checked in the browser: all tabs in light and dark, 390px phone width
  (list and grid), tooltips. Lint, build, 20 pytest tests pass.

### 2026-10-22: Phase 2 My Team and standings (branch `ux/phase-2-my-team`)
- Plan reviewed first: recent periods pulled in from Phase 3, the Strength
  and Luck tabs retired now instead of in Phase 5, a mislabeled Schedule
  tab noted for Phase 4, and the chart-library choice narrowed to nivo vs
  chart.js.
- Header: team picker (logo + native select), "Through period N", update
  time. The team is remembered in localStorage and put in the URL
  (`?team=...`); a shared link shows its team without replacing yours.
  Sidebar removed.
- New My Team tab: record and rank, all-play record, luck in words, points
  for/against with ranks, last 5 periods, easiest/toughest opponents; a
  grid of teams to pick from when none is selected.
- New Standings tab: sortable table with W-L, all-play, all-play %, luck,
  PF, PA; selected team highlighted; rank and team columns pinned on phones.
- Default tab is My Team with a team picked, else Standings. Tabs show
  labels on phones.
- Removed: Strength and Luck tabs, ranking cards, `data-table.tsx` and the
  other UI pieces only they used, `@radix-ui/react-progress`.
- Checked in the browser: light and dark, 390px phone width (no sideways
  page scroll), `?team=` link vs stored team. Lint and build pass.

### 2026-10-22: Phase 1.4–1.5 league.json and data hook (branch `ux/phase-1-league-data`)
- Pipeline writes one `league.json`: the three existing datasets (unchanged,
  verified against the old files), plus `teams` (actual and all-play W-L,
  points, luck) and `results` (one row per team per period). A tie counts
  half a win and half a loss. 7 new tests (17 total).
- New season: the sheet comes from the `LEAGUE_SHEET` repository variable
  (a browser link works); unset means the current sheet. A sheet with no
  played games keeps the old data; scheduled games without scores are skipped.
- Site: `useLeagueData()` in `lib/league-data.ts` with shared types, one
  request for everything. Deleted `lib/logger.ts` and `lib/api-client.ts`
  and all logging calls.
- Checked in the browser: all five tabs and the header from a single
  `league.json` request, no console errors.

### 2026-10-22: Phase 1.1 cleanup and clean data keys (branch `ux/phase-1-cleanup`)
- Removed dead code (`Auth.tsx`, old `HeatMap.tsx`, `ErrorBoundary.tsx`,
  `ui/empty-state.tsx`) and the unused `@nivo/scatterplot` and `recharts`.
- Next.js 15.0.3 → 15.5.28, `@nivo/heatmap` 0.88 → 0.99, `npm audit fix`
  (30 findings → 12, all build tooling). Heatmap tooltips got a fixed width
  because nivo 0.99 let them shrink.
- Pipeline uses clean column names and strips team names; matrix rows in the
  JSON use `Team` instead of `'Team1 '`. Data otherwise unchanged (verified
  against the previous files). 2 new tests.
- Checked in the browser: all five tabs, heatmap tooltips, light and dark,
  phone width. No console errors.
- Docs: `Match` is the scoring period (two per week), not the matchweek.
- Merged as PR #4.

### 2026-10-22: Points chart logos fix (branch `fix/points-chart-logos`)
- Live site: most team logos were missing from the Points scatter. chart.js
  draws an image point only if it has already loaded, and never repaints when
  it arrives later. Locally logos load instantly, so this only showed on Render.
  `PointsWidget` now re-renders as each logo loads; a logo that fails to load
  falls back to a plain dot. Reproduced and verified with a local server
  delaying logos by 1.5s.
- Team logos resized from 400px to 128px (1.1 MB → ~0.6 MB); they are shown
  at 40–48px.

### 2026-10-22: Phase 1.2–1.4 monorepo and static data (branch `ux/phase-1-static-data`)
- New repo `oruppelt/dynasty_stats` combining `stats-app` and `stats-app-backend` with
  history. The old folder `dynasty_stats/` is kept as a backup.
- `backend/` → `pipeline/`. FastAPI server, cache, logging and snapshot code
  removed. `league_data.py` holds pure calculations (identical output,
  verified on the live sheet), `build_data.py` writes the JSON, plus 8
  pytest tests.
- `stats-app`: static export (`output: "export"`), API routes removed, data
  read from `/data/*.json`, and the header shows "Updated <date>".
- GitHub Actions: `refresh-data.yml` (hourly and manual) and `ci.yml`.
- `DEPLOYMENT.md`: one-time GitHub/Render setup and day-to-day operations.
  `CLAUDE.md` rewritten; `README.md` added.

### 2026-10-22: Phase 0 bug fixes (branch `ux/phase-0-bugfixes`)
- `ScheduleLuckWidget.tsx`: "Best Luck" uses rank 1 (was the last item, i.e.
  the worst luck).
- `backend/strength.py`: response includes `matrix_games` (head-to-head games
  per pair). The `NivoHeatMap` tooltip shows a real head-to-head W-L, falls
  back to a wins count for old snapshots, and shows "Not played yet" for
  pairs that haven't met.
- New `stats-app/lib/chart-theme.ts`: `useChartTheme()` gives theme-aware
  colors for chart.js and nivo. Used in `NivoHeatMap`,
  `NivoScheduleHeatMap` and `PointsWidget`.
- `ModernRankingCard`, `ErrorBoundary`, `BidirectionalBar`, `TeamLogo`:
  hardcoded grays replaced with theme tokens.
- `PointsWidget`: quadrants use the median (matching the dashed lines); logo
  images are cached.
- `backend/strength.py`, `schedule_strength.py`, `for_against.py`: errors
  return HTTP 500.
- `Dashboard.tsx`: removed the "Xh ago" tab badges. `layout-store.ts` now
  persists only `sidebarOpen`, which drops the stale fields from storage.
- `theme-toggle.tsx`: toggles based on `resolvedTheme`.
- Verified in the browser (light and dark) against the live sheet. Lint and
  type check pass.
