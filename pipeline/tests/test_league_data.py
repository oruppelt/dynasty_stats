"""
Tests for league_data on a tiny hand-checked league.

Fixture (tests/fixtures/games.csv), 4 teams over 2 scoring periods:
    Period 1: Alpha 100 - 90 Bravo,   Charlie 80 - 70 Delta
    Period 2: Alpha  60 - 95 Charlie, Bravo   85 - 85 Delta (tie)
The last row is blank, like trailing empty rows in the Google Sheet.
"""
import json
from pathlib import Path

import pytest

import build_data
from build_data import SEASONS_CONFIG, build, season_path, to_json, write_index
from league_data import compute_league, compute_results, load_games, sheet_csv_url

FIXTURE = Path(__file__).parent / 'fixtures' / 'games.csv'


@pytest.fixture(scope='module')
def data():
    return compute_league(load_games(FIXTURE))


def by_team(rows, key='Team'):
    return {row[key]: row for row in rows}


def test_load_games_skips_blank_rows():
    assert len(load_games(FIXTURE)) == 4


def test_load_games_strips_team_names(tmp_path):
    padded = tmp_path / 'padded.csv'
    padded.write_text(FIXTURE.read_text().replace('Alpha,60', 'Alpha ,60'))
    assert set(load_games(padded)['Team']) == {'Alpha', 'Bravo', 'Charlie'}


def test_load_games_skips_unplayed_games(tmp_path):
    # A new season's sheet may list the schedule before the scores are in
    scheduled = tmp_path / 'scheduled.csv'
    scheduled.write_text(FIXTURE.read_text() + 'Alpha,,Delta,,Scoring Period 3,3,,,,,,\n')
    assert len(load_games(scheduled)) == 4


def test_sheet_csv_url():
    sheet_id = '1gzQTlP9P4LtWXPgZOOAPsDsxAYbO70eCcHxyHmsl794'
    expected = f'https://docs.google.com/spreadsheets/d/{sheet_id}/gviz/tq?tqx=out:csv&sheet=DATA'
    assert sheet_csv_url(f'https://docs.google.com/spreadsheets/d/{sheet_id}/edit?gid=0#gid=0') == expected
    assert sheet_csv_url(sheet_id) == expected
    assert sheet_csv_url(expected) == expected
    assert sheet_csv_url('tests/fixtures/games.csv') == 'tests/fixtures/games.csv'


def test_all_play_win_rates(data):
    # Share of periods a team outscored each other team (ties count half)
    matrix = by_team(data['matchups']['all_play'])
    assert matrix['Alpha']['Bravo'] == 0.5      # beat 90, lost to 85
    assert matrix['Bravo']['Delta'] == 0.75     # beat 70, tied 85
    assert matrix['Charlie']['Delta'] == 1.0
    assert matrix['Delta']['Charlie'] == 0.0
    assert matrix['Alpha']['Alpha'] is None     # no self-comparison


def test_head_to_head(data):
    wins = by_team(data['matchups']['wins'])
    games = by_team(data['matchups']['games'])
    assert wins['Alpha']['Bravo'] == 1 and games['Alpha']['Bravo'] == 1
    assert wins['Alpha']['Charlie'] == 0 and games['Alpha']['Charlie'] == 1
    assert wins['Bravo']['Delta'] == 0.5                                  # tie
    assert wins['Alpha']['Delta'] is None and games['Alpha']['Delta'] is None  # never played


def test_schedule_luck(data):
    # Actual head-to-head wins minus all-play expected wins, over opponents played
    matrix = by_team(data['matchups']['luck'])
    assert matrix['Alpha']['Bravo'] == 0.5 and matrix['Alpha']['Charlie'] == -0.5
    assert matrix['Bravo']['Alpha'] == -0.5 and matrix['Bravo']['Delta'] == -0.25
    luck = {team['team']: team['luck'] for team in data['teams']}
    assert luck == pytest.approx({'Alpha': 0, 'Bravo': -0.75, 'Charlie': 0.5, 'Delta': 0.25})


def test_schedule_luck_counts_rematches(tmp_path):
    # Period 3 adds rematches: Alpha 50 - 40 Bravo, Charlie 30 - 20 Delta
    rematch = tmp_path / 'rematch.csv'
    rematch.write_text(FIXTURE.read_text().replace(
        ',,,,,,,,,,,', 'Alpha,50,Bravo,40,Scoring Period 3,3,W,Alpha,Bravo,,,\n'
                       'Charlie,30,Delta,20,Scoring Period 3,3,W,Charlie,Delta,,,'))
    luck = {team['team']: team['luck'] for team in compute_league(load_games(rematch))['teams']}
    # Bravo vs Alpha: all-play 1/3, lost both games: 0 - 2 x 1/3.
    # Bravo vs Delta: all-play 2.5/3, tied once: 0.5 - 2.5/3. Total -1.
    assert luck['Bravo'] == pytest.approx(-1, abs=0.01)
    assert luck['Charlie'] == pytest.approx(2 / 3, abs=0.01)
    assert sum(luck.values()) == pytest.approx(0, abs=0.02)


def test_schedule_swap(data):
    swap = {row['Team']: row for row in data['matchups']['schedule_swap']}
    # Alpha with Bravo's schedule: P1 Bravo met Alpha, so Alpha plays Bravo (100-90 W); P2 Delta (60-85 L)
    assert swap['Alpha']['Bravo'] == 1
    # Bravo with Charlie's: P1 Delta (90-70 W), P2 Alpha (85-60 W)
    assert swap['Bravo']['Charlie'] == 2
    # Bravo with Delta's: P1 Charlie (90-80 W), P2 Delta met Bravo, so Bravo plays Delta (85-85 tie)
    assert swap['Bravo']['Delta'] == 1.5
    assert swap['Delta']['Alpha'] == 0
    # The diagonal is the actual record
    for team in data['teams']:
        assert swap[team['team']][team['team']] == team['wins']


def test_matrix_gaps_are_null(data):
    # Only pairs that never played (and a team against itself) are null; a real
    # value such as a luck of exactly -1.0 must never be mistaken for a gap
    games = by_team(data['matchups']['games'])
    for name in ['luck', 'wins', 'games']:
        for row in data['matchups'][name]:
            for opponent, value in row.items():
                if opponent == 'Team':
                    continue
                played = opponent != row['Team'] and (games[row['Team']][opponent] or 0) > 0
                assert (value is not None) == played, (name, row['Team'], opponent)


def test_luck_sums_to_zero(data):
    assert sum(team['luck'] for team in data['teams']) == pytest.approx(0)


def test_luck_to_date(data):
    luck = {(r['period'], r['team']): r['luck_to_date'] for r in data['results']}
    # Period 1: both winners had the higher score, so nobody was lucky yet
    assert [luck[(1, team)] for team in ['Alpha', 'Bravo', 'Charlie', 'Delta']] == [0, 0, 0, 0]
    # The last period is the season luck, and every period sums to zero
    for team in data['teams']:
        assert luck[(2, team['team'])] == pytest.approx(team['luck'])
    for period in [1, 2]:
        assert sum(v for (p, _), v in luck.items() if p == period) == pytest.approx(0)


def test_points_for_against(data):
    teams = by_team(data['teams'], key='team')
    assert teams['Alpha']['points_for'] == 160 and teams['Alpha']['points_against'] == 185
    assert teams['Delta']['points_for'] == 155 and teams['Delta']['points_against'] == 165


def test_team_records(data):
    # Actual W-L (a tie is half a win and half a loss) and all-play W-L over both periods
    teams = by_team(data['teams'], key='team')
    assert (teams['Alpha']['wins'], teams['Alpha']['losses']) == (1, 1)
    assert (teams['Bravo']['wins'], teams['Bravo']['losses']) == (0.5, 1.5)
    assert (teams['Charlie']['wins'], teams['Charlie']['losses']) == (2, 0)
    assert (teams['Alpha']['all_play_wins'], teams['Alpha']['all_play_losses']) == (3, 3)
    assert (teams['Bravo']['all_play_wins'], teams['Bravo']['all_play_losses']) == (3.5, 2.5)
    assert (teams['Delta']['all_play_wins'], teams['Delta']['all_play_losses']) == (1.5, 4.5)
    assert teams['Bravo']['points_for'] == 175 and teams['Bravo']['points_against'] == 185
    assert teams['Bravo']['luck'] == pytest.approx(-0.75)


def test_all_play_record_matches_matrix(data):
    # Every team plays every period, so all-play win % is the mean of its matrix row
    matrix = by_team(data['matchups']['all_play'])
    for team in data['teams']:
        row = [v for k, v in matrix[team['team']].items() if k != 'Team' and v is not None]
        win_pct = team['all_play_wins'] / (team['all_play_wins'] + team['all_play_losses'])
        assert win_pct == pytest.approx(sum(row) / len(row), abs=0.01)


def test_period_results(data):
    results = {(r['period'], r['team']): r for r in data['results']}
    assert len(results) == 8  # 4 teams x 2 periods
    alpha = results[(2, 'Alpha')]
    assert (alpha['score'], alpha['opponent'], alpha['opp_score'], alpha['win']) == (60, 'Charlie', 95, 0)
    assert (alpha['all_play_wins'], alpha['all_play_losses']) == (0, 3)
    assert results[(1, 'Alpha')]['all_play_wins'] == 3
    # Period 2: Bravo and Delta tie at 85, both beat Alpha and lose to Charlie
    assert results[(2, 'Delta')]['win'] == 0.5
    assert (results[(2, 'Delta')]['all_play_wins'], results[(2, 'Delta')]['all_play_losses']) == (1.5, 1.5)
    assert data['meta'] == {'games': 4, 'latest_period': 2}


def test_output_keys_are_clean(data):
    # The sheet's headers have trailing spaces ('Team1 '); none may leak into the JSON
    def keys(value):
        if isinstance(value, dict):
            for key, child in value.items():
                yield key
                yield from keys(child)
        elif isinstance(value, list):
            for child in value:
                yield from keys(child)

    assert all(key == key.strip() for key in keys(data))
    assert data['matchups']['teams'] == ['Alpha', 'Bravo', 'Charlie', 'Delta']
    for name in ['all_play', 'wins', 'games', 'luck']:
        assert [row['Team'] for row in data['matchups'][name]] == data['matchups']['teams']


def test_output_is_valid_json(data):
    json.loads(to_json(data))  # raises on NaN or non-serializable values


def test_wrong_column_count_fails_clearly(tmp_path):
    bad = tmp_path / 'bad.csv'
    bad.write_text('Team1,Score1\nAlpha,100\n')
    with pytest.raises(ValueError, match='Expected 12 columns'):
        load_games(bad)


def test_build_writes_only_when_data_changes(tmp_path):
    path = tmp_path / 'seasons' / 'test.json'
    assert build(load_games(FIXTURE), path, 'test').startswith('test: updated')
    first = path.read_text()
    assert json.loads(first)['meta']['season'] == 'test'
    assert 'updated_at' in json.loads(first)['meta']

    assert build(load_games(FIXTURE), path, 'test').startswith('test: no changes')
    assert path.read_text() == first  # same update time

    changed = tmp_path / 'changed.csv'
    changed.write_text(FIXTURE.read_text().replace('Alpha,60', 'Alpha,61'))
    assert build(load_games(changed), path, 'test').startswith('test: updated')


def test_build_keeps_data_when_sheet_has_no_games(tmp_path):
    # e.g. a new season before the first period is played
    path = tmp_path / 'test.json'
    build(load_games(FIXTURE), path, 'test')
    before = path.read_text()
    empty = tmp_path / 'empty.csv'
    empty.write_text(FIXTURE.read_text().splitlines()[0] + '\n')
    assert build(load_games(empty), path, 'test').startswith('test: no played games')
    assert path.read_text() == before


def test_season_index_lists_seasons_with_data(tmp_path, monkeypatch):
    monkeypatch.setattr(build_data, 'DEFAULT_MIN_PERIODS', 2)  # the fixture has 2 periods
    config = {'seasons': [{'id': '2026-27'}, {'id': '2025-26'}, {'id': '2024-25'}]}
    write_index(config, tmp_path)
    assert not (tmp_path / 'seasons.json').exists()  # no data at all yet

    build(load_games(FIXTURE), season_path(tmp_path, '2024-25'), '2024-25')
    build(load_games(FIXTURE), season_path(tmp_path, '2025-26'), '2025-26')
    write_index(config, tmp_path)
    # 2026-27 has no played games yet, so the site opens on the newest season with data
    assert json.loads((tmp_path / 'seasons.json').read_text()) == {
        'default': '2025-26', 'seasons': [{'id': '2025-26'}, {'id': '2024-25'}]}

    games = load_games(FIXTURE)
    # a new season with fewer periods played is listed, but the site still opens on the last one
    build(games[games['Match'] < 2], season_path(tmp_path, '2026-27'), '2026-27')
    write_index(config, tmp_path)
    index = json.loads((tmp_path / 'seasons.json').read_text())
    assert index['default'] == '2025-26'
    assert [s['id'] for s in index['seasons']] == ['2026-27', '2025-26', '2024-25']

    build(games, season_path(tmp_path, '2026-27'), '2026-27')
    write_index(config, tmp_path)
    assert json.loads((tmp_path / 'seasons.json').read_text())['default'] == '2026-27'

    # with only that young season, it is the default anyway
    write_index({'seasons': [{'id': '2026-27'}]}, tmp_path)
    assert json.loads((tmp_path / 'seasons.json').read_text())['default'] == '2026-27'


def test_season_index_notes(tmp_path):
    config = {'seasons': [
        {'id': '2025-26'},
        {'id': '2019-20', 'note': 'Before the Swiss stage', 'playoffs': 'other', 'final': True},
    ]}
    for season in ('2025-26', '2019-20'):
        build(load_games(FIXTURE), season_path(tmp_path, season), season)
    write_index(config, tmp_path)
    assert json.loads((tmp_path / 'seasons.json').read_text())['seasons'] == [
        {'id': '2025-26'}, {'id': '2019-20', 'note': 'Before the Swiss stage', 'playoffs': 'other'}]


def test_seasons_config():
    config = json.loads(SEASONS_CONFIG.read_text())
    ids = [s['id'] for s in config['seasons']]
    assert ids == sorted(ids, reverse=True)  # newest first: the order of the site's season picker
    assert all(s['fantrax_league_id'] for s in config['seasons'])
    assert all(s.get('playoffs', 'swiss') in ('swiss', 'other') for s in config['seasons'])


def test_projection():
    import math
    from projection import ratings
    schedule = {'periods': [], 'regular_periods': 4,
                'upcoming': [{'period': 3, 'team': 'Alpha', 'opponent': 'Delta'},
                             {'period': 3, 'team': 'Bravo', 'opponent': 'Charlie'}]}
    league = compute_league(load_games(FIXTURE), schedule=schedule)
    proj = league['projection']
    teams = by_team(proj['teams'], 'team')
    # Recent periods count more: Alpha (100 in P1 x 0.9, 60 in P2) = 150 / 1.9
    assert teams['Alpha']['rating'] == round(150 / 1.9, 1)
    assert teams['Charlie']['rating'] == round(167 / 1.9, 1)
    # Alpha: 1 win, the Delta game, and period 4 not set yet (half a win)
    r = ratings(compute_results(load_games(FIXTURE)))
    p = 0.5 * (1 + math.erf((r['Alpha']['mu'] - r['Delta']['mu'])
                            / math.hypot(r['Alpha']['sd'], r['Delta']['sd']) / math.sqrt(2)))
    game = next(g for g in proj['games'] if g['team'] == 'Alpha')
    assert game['win_chance'] == round(p, 3)
    assert teams['Alpha']['projected_wins'] == round(1 + p + 0.5, 1)
    assert teams['Alpha']['games_left'] == 2 and teams['Alpha']['unscheduled'] == 1
    # Every period has one win per game: 4 periods x 2 games
    assert sum(t['projected_wins'] for t in proj['teams']) == pytest.approx(8, abs=0.2)
    # Alpha's opponent left (Delta) is weaker than Bravo's (Charlie): an easier schedule
    assert teams['Alpha']['sos_left'] > teams['Bravo']['sos_left']
    assert teams['Bravo']['sos_left_rank'] < teams['Alpha']['sos_left_rank']
    assert compute_league(load_games(FIXTURE))['projection'] is None
