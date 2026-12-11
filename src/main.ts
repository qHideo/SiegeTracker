import { invoke } from "@tauri-apps/api/core";

interface SlugEntry {
  display?: string;
  slug?: string;
  started_at?: string;
  ended_at?: string;
  color?: string;
  side?: "attacker" | "defender";
}

interface Config {
  constants: {
    slugs: {
      current_season: string;
      ranked_bomb_mode: string;
    };
  };
  ranks: Record<string, SlugEntry>;
  maps: Record<string, SlugEntry>;
  modes: Record<string, SlugEntry>;
  operators: Record<string, SlugEntry>;
  seasons: Record<string, SlugEntry>;
  platforms: Record<string, SlugEntry>;
  playlists: Record<string, SlugEntry>;
  profile_match_outcomes: Record<string, SlugEntry>;
}

interface RankRecord {
  rank: string;
  rank_points: number;
  max_rank: string;
  max_rank_points: number;
  rank_position?: number | null;
  max_rank_position?: number | null;
}

interface ModeRecord {
  matches: number;
  wins: number;
  losses: number;
  draws?: number;
  abandons?: number;
  kills?: number;
  deaths?: number;
  assists?: number;
  headshots?: number;
  hs?: number;
  wr: number;
  kd: number;
  kpm: number;
}

interface Ban {
  created_at: string;
  expired_at?: string | null;
  reason: string;
}

interface ExternalBan {
  created_at: string;
  provider: string;
  reason: string;
}

interface Profile {
  id: string;
  username: string;
  platform: string;
  level: number;
  hs: number;
  ranked_season_records?: Record<string, RankRecord>;
  ranked_solo_season_records?: Record<string, RankRecord>;
  season_mode_records?: Record<string, Record<string, ModeRecord>>;
  bans?: Ban[];
  external_bans?: ExternalBan[];
  is_cheating_banned?: boolean | null;
  is_cheating_flagged?: boolean | null;
  leaderboard_position?: number | null;
  fetched_at?: string;
  last_played_at?: string | null;
}

interface MatchSummary {
  kills: number;
  deaths: number;
  outcome: string;
  team?: number;
  assists?: number;
  headshots?: number;
  rounds?: number;
  round_wins?: number;
  round_losses?: number;
  opening_kills?: number;
  opening_deaths?: number;
}

interface Match {
  id: string;
  map: string;
  mode: string;
  playlist?: string;
  ended_at: string;
  scores: number[];
  player_summary: MatchSummary;
  ranked_session?: { rank_points_delta?: number | null } | null;
  ranked_solo_session?: { rank_points_delta?: number | null } | null;
}

interface Session {
  created_at: string;
  rank: string;
  rank_points?: number | null;
  rank_points_delta?: number | null;
  wins: number;
  losses: number;
  abandons: number;
  top_rank_position?: number | null;
}

interface RoundPlayer {
  profile_id: string;
  operator?: string | null;
  kills: number;
  deaths: number;
  assists: number;
  headshots: number;
  opening_kills: number;
  opening_deaths: number;
  clutch: number;
}

interface Round {
  index: number;
  end_reason: string;
  winner_team?: number | null;
  scores: number[];
  kill_feed: { killer_profile_id: string; victim_profile_id: string }[];
  player_summaries: RoundPlayer[];
}

interface MatchDetails {
  id: string;
  map: string;
  mode: string;
  playlist: string;
  ended_at: string;
  scores: number[];
  rounds: Round[];
  profiles: { id: string; username: string; platform: string }[];
  player_summaries: (MatchSummary & {
    profile_id: string;
    username: string;
    team: number;
    assists: number;
    headshots: number;
    opening_kills: number;
    opening_deaths: number;
  })[];
}

interface Operator {
  operator: string;
  rounds_played: number;
  wins: number;
  losses: number;
  kills: number;
  deaths: number;
  assists?: number;
  headshots?: number;
}

interface LeaderboardEntry {
  position: number;
  profile: {
    username: string;
    ranked_season_record?: RankRecord | null;
  };
  value: number;
}

interface Leaderboard {
  entries: LeaderboardEntry[];
  season?: string | null;
  stat: string;
}

interface Tracked {
  profile_id: string;
  platform: string;
  username: string;
  last_match_id?: string | null;
}

interface Notice {
  username: string;
  map: string;
  outcome: string;
  kills: number;
  deaths: number;
}

interface OverlaySettings {
  self_platform: string;
  self_username: string;
}

interface Bundle {
  platform: string;
  username: string;
  profile: Profile;
  matches: Match[];
  operators: Operator[];
  sessions: Session[];
}

type DashTab = "overview" | "matches" | "operators" | "maps";
type OperatorSide = "all" | "attacker" | "defender";

interface DashState {
  season: string;
  playlist: string;
  map: string;
  tab: DashTab;
  side: OperatorSide;
}

interface MatchTotals {
  matches: number;
  wins: number;
  losses: number;
  kills: number;
  deaths: number;
  wr: number;
  kd: number;
}

interface MapStats {
  map: string;
  matches: number;
  wins: number;
  losses: number;
  kills: number;
  deaths: number;
  wr: number;
  kd: number;
}

let config: Config | null = null;
let bundle: Bundle | null = null;
let bundleAt: number | null = null;
let dash: DashState = {
  season: "",
  playlist: "ranked",
  map: "all",
  tab: "overview",
  side: "all",
};

const LAST_SEARCH_KEY = "siege-tracker:last-search";

function esc(value: unknown): string {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character] ?? character,
  );
}

function prettify(slug: string): string {
  return slug
    .replace(/^v\d+-/, "")
    .split("-")
    .filter(Boolean)
    .map((word) => (word.length ? word[0]!.toUpperCase() + word.slice(1) : word))
    .join(" ");
}

function label(group: Record<string, SlugEntry> | undefined, slug: string): string {
  return group?.[slug]?.display ?? prettify(slug);
}

function seasonLabel(slug: string): string {
  return label(config?.seasons, slug);
}

function season(): string {
  return config?.constants.slugs.current_season ?? "";
}

function rankedMode(): string {
  return config?.constants.slugs.ranked_bomb_mode ?? "ranked-bomb";
}

function int(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return Math.round(value).toLocaleString("en-GB");
}

function num(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return value.toFixed(digits);
}

function pct(value: number | null | undefined): string {
  return value === null || value === undefined || !Number.isFinite(value)
    ? "—"
    : `${num(value, 1)}%`;
}

async function ensureConfig(): Promise<void> {
  if (config) return;
  try {
    config = await invoke<Config>("get_config");
  } catch {
    config = null;
  }
}

function currentRank(profile: Profile): RankRecord | undefined {
  const key = season();
  return key ? profile.ranked_season_records?.[key] : undefined;
}

function currentMode(profile: Profile): ModeRecord | undefined {
  const key = season();
  const records = key ? profile.season_mode_records?.[key] : undefined;
  if (!records) return undefined;
  const ranked = records[rankedMode()];
  if (ranked) return ranked;
  return Object.values(records).sort((a, b) => b.matches - a.matches)[0];
}

function toast(message: string): void {
  const element = document.querySelector<HTMLDivElement>("#toast")!;
  element.textContent = message;
  element.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    element.hidden = true;
  }, 5000);
}

let toastTimer: number | undefined;

function sortedSessions(sessions: Session[]): Session[] {
  return [...sessions].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
}

function updatedLabel(): string {
  if (!bundleAt) return "";
  const seconds = Math.max(0, Math.round((Date.now() - bundleAt) / 1000));
  if (seconds < 30) return "Updated just now";
  if (seconds < 3600) return `Updated ${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `Updated ${Math.floor(seconds / 3600)}h ago`;
  return `Updated ${Math.floor(seconds / 86400)}d ago`;
}

function rememberSearch(platform: string, username: string): void {
  try {
    localStorage.setItem(LAST_SEARCH_KEY, JSON.stringify({ platform, username }));
  } catch {
    // Storage can be unavailable; the app works without it.
  }
}

function restoreSearch(): { platform: string; username: string } | null {
  try {
    const raw = localStorage.getItem(LAST_SEARCH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { platform?: unknown; username?: unknown };
    if (typeof parsed.platform === "string" && typeof parsed.username === "string" && parsed.username) {
      return { platform: parsed.platform, username: parsed.username };
    }
  } catch {
    // Ignore unreadable or corrupt entries.
  }
  return null;
}

/* ---- Dashboard data ---- */

function playlistLabel(value: string): string {
  const names: Record<string, string> = {
    all: "All playlists",
    ranked: "Ranked",
    "ranked-solo": "Ranked Solo/Duo",
    "quick-match": "Quick Match",
    unranked: "Unranked",
  };
  return names[value] ?? label(config?.playlists, value);
}

function playlistModes(playlist: string, seasonSlug: string): string[] {
  const records = bundle?.profile.season_mode_records?.[seasonSlug] ?? {};
  if (playlist === "all") return Object.keys(records);
  if (playlist === "ranked") return ["ranked-bomb"];
  if (playlist === "ranked-solo") return ["ranked-solo-bomb"];
  return Object.keys(records).filter((mode) => mode.startsWith(`${playlist}-`));
}

function seasonStats(seasonSlug: string, playlist: string): ModeRecord | null {
  const records = bundle?.profile.season_mode_records?.[seasonSlug];
  if (!records) return null;
  const modes = playlistModes(playlist, seasonSlug).filter((mode) => records[mode]);
  if (modes.length === 0) return null;

  let matches = 0;
  let wins = 0;
  let losses = 0;
  let draws = 0;
  let abandons = 0;
  let kills = 0;
  let deaths = 0;
  let assists = 0;
  let headshots = 0;
  let kpm = 0;
  for (const mode of modes) {
    const record = records[mode]!;
    matches += record.matches ?? 0;
    wins += record.wins ?? 0;
    losses += record.losses ?? 0;
    draws += record.draws ?? 0;
    abandons += record.abandons ?? 0;
    kills += record.kills ?? 0;
    deaths += record.deaths ?? 0;
    assists += record.assists ?? 0;
    headshots += record.headshots ?? 0;
    kpm += (record.kpm ?? 0) * (record.matches ?? 0);
  }

  const decided = wins + losses;
  return {
    matches,
    wins,
    losses,
    draws,
    abandons,
    kills,
    deaths,
    assists,
    headshots,
    // stats.cc counts only decided matches: abandons and draws do not lower the rate.
    wr: decided > 0 ? (wins / decided) * 100 : 0,
    kd: deaths > 0 ? kills / deaths : kills,
    kpm: matches > 0 ? kpm / matches : 0,
    hs: kills > 0 ? (headshots / kills) * 100 : 0,
  };
}

function orderedSeasons(): { slug: string; display: string; startedAt: number }[] {
  const profile = bundle?.profile;
  const recorded = new Set<string>();
  for (const key of Object.keys(profile?.ranked_season_records ?? {})) recorded.add(key);
  for (const key of Object.keys(profile?.ranked_solo_season_records ?? {})) recorded.add(key);
  for (const key of Object.keys(profile?.season_mode_records ?? {})) recorded.add(key);

  const pool = config?.seasons ?? {};
  const rows = Object.keys(pool)
    .filter((slug) => recorded.has(slug))
    .map((slug) => ({
      slug,
      display: pool[slug]?.display ?? prettify(slug),
      startedAt: Date.parse(pool[slug]?.started_at ?? "") || 0,
    }));

  const current = season();
  if (current && !rows.some((row) => row.slug === current)) {
    rows.push({ slug: current, display: seasonLabel(current), startedAt: 0 });
  }

  rows.sort((a, b) => b.startedAt - a.startedAt);
  return rows;
}

function previousSeasonSlug(seasonSlug: string, playlist: string): string | null {
  const rows = orderedSeasons();
  const index = rows.findIndex((row) => row.slug === seasonSlug);
  for (let cursor = index + 1; cursor < rows.length; cursor += 1) {
    if (seasonStats(rows[cursor]!.slug, playlist)) return rows[cursor]!.slug;
  }
  return null;
}

function playlistChoices(): { value: string; label: string }[] {
  const choices = [
    { value: "all", label: "All playlists" },
    { value: "ranked", label: "Ranked" },
    { value: "ranked-solo", label: "Ranked Solo/Duo" },
    { value: "quick-match", label: "Quick Match" },
    { value: "unranked", label: "Unranked" },
  ];
  return choices.filter((choice) => choice.value === "all" || seasonStats(dash.season, choice.value));
}

function rankFor(seasonSlug: string, playlist: string): RankRecord | undefined {
  const profile = bundle?.profile;
  if (playlist === "ranked-solo") return profile?.ranked_solo_season_records?.[seasonSlug];
  if (playlist === "all") {
    return (
      profile?.ranked_season_records?.[seasonSlug] ??
      profile?.ranked_solo_season_records?.[seasonSlug]
    );
  }
  if (playlist === "ranked") return profile?.ranked_season_records?.[seasonSlug];
  return undefined;
}

function operatorMeta(slug: string): SlugEntry | undefined {
  return config?.operators?.[slug];
}

function operatorSide(slug: string): "attacker" | "defender" | null {
  const side = operatorMeta(slug)?.side;
  return side === "attacker" || side === "defender" ? side : null;
}

function operatorColor(slug: string): string {
  const color = operatorMeta(slug)?.color ?? "";
  return /^#[0-9a-f]{3,8}$/i.test(color) ? color : "#8b97ab";
}

function operatorNumbers(operator: Operator): { rounds: number; wr: number; kd: number } {
  const rounds = operator.rounds_played || operator.wins + operator.losses;
  const kd = operator.deaths > 0 ? operator.kills / operator.deaths : operator.kills;
  return { rounds, wr: rounds > 0 ? (operator.wins / rounds) * 100 : 0, kd };
}

function matchDelta(match: Match): number | null {
  return match.ranked_session?.rank_points_delta ?? match.ranked_solo_session?.rank_points_delta ?? null;
}

function matchTotals(matches: Match[]): MatchTotals {
  let wins = 0;
  let losses = 0;
  let kills = 0;
  let deaths = 0;
  for (const match of matches) {
    const outcome = match.player_summary.outcome;
    if (outcome === "win") wins += 1;
    else if (outcome === "loss") losses += 1;
    kills += match.player_summary.kills ?? 0;
    deaths += match.player_summary.deaths ?? 0;
  }
  const decided = wins + losses;
  return {
    matches: matches.length,
    wins,
    losses,
    kills,
    deaths,
    wr: decided > 0 ? (wins / decided) * 100 : 0,
    kd: deaths > 0 ? kills / deaths : kills,
  };
}

function filteredMatches(): Match[] {
  const matches = bundle?.matches ?? [];
  return dash.map === "all" ? matches : matches.filter((match) => match.map === dash.map);
}

function mapStats(matches: Match[]): MapStats[] {
  const groups = new Map<string, Match[]>();
  for (const match of matches) {
    const list = groups.get(match.map) ?? [];
    list.push(match);
    groups.set(match.map, list);
  }
  return [...groups.entries()].map(([map, list]) => {
    const totals = matchTotals(list);
    return { map, ...totals };
  });
}

function groupPlaySessions(matches: Match[], gapMinutes = 180): Match[][] {
  const sorted = [...matches].sort((a, b) => Date.parse(a.ended_at) - Date.parse(b.ended_at));
  const groups: Match[][] = [];
  for (const match of sorted) {
    const current = groups[groups.length - 1];
    const previous = current?.[current.length - 1];
    if (previous && Date.parse(match.ended_at) - Date.parse(previous.ended_at) <= gapMinutes * 60_000) {
      current!.push(match);
    } else {
      groups.push([match]);
    }
  }
  return groups;
}

/* ---- Charts ---- */

function trendChart(values: number[], tone: "rp" | "kd"): string {
  if (values.length < 2) {
    return `<div class="empty">Not enough data for a trend yet.</div>`;
  }

  const width = 780;
  const height = 180;
  const padX = 36;
  const padY = 22;
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    min -= 1;
    max += 1;
  }

  const x = (index: number): number => padX + (index * (width - padX * 2)) / (values.length - 1);
  const y = (value: number): number =>
    height - padY - ((value - min) / (max - min)) * (height - padY * 2);

  const line = values
    .map((value, index) => `${index === 0 ? "M" : "L"}${x(index).toFixed(1)},${y(value).toFixed(1)}`)
    .join(" ");
  const area = `${line} L${x(values.length - 1).toFixed(1)},${height - padY} L${padX},${height - padY} Z`;
  const dots = values
    .map((value, index) => `<circle cx="${x(index).toFixed(1)}" cy="${y(value).toFixed(1)}" r="3.5" />`)
    .join("");

  return `<svg class="trend-chart ${tone}" viewBox="0 0 ${width} ${height}" role="img">
      <path class="trend-area" d="${area}" />
      <path class="trend-line" d="${line}" />
      ${dots}
    </svg>`;
}

function rpPanel(): string {
  const points = sortedSessions(bundle?.sessions ?? []).filter(
    (session): session is Session & { rank_points: number } =>
      typeof session.rank_points === "number" && session.rank_points > 0,
  );
  if (points.length < 2) {
    return `<div class="panel">
      <div class="panel-head"><h3>Rank points</h3></div>
      <div class="empty">Play another ranked session to see the progression line.</div>
    </div>`;
  }

  const values = points.map((session) => session.rank_points);
  const first = points[0]!;
  const last = points[points.length - 1]!;
  const change = last.rank_points - first.rank_points;

  return `<div class="panel">
    <div class="panel-head">
      <h3>Rank points</h3>
      <span class="delta ${change >= 0 ? "positive" : "negative"}">${change >= 0 ? "+" : ""}${Math.round(change)} RP</span>
    </div>
    ${trendChart(values, "rp")}
    <div class="chart-axis">
      <span>${esc(label(config?.ranks, first.rank))} · ${int(first.rank_points)} RP</span>
      <span>${esc(label(config?.ranks, last.rank))} · ${int(last.rank_points)} RP</span>
    </div>
    <span class="chart-note">${points.length} sessions</span>
  </div>`;
}

function kdPanel(): string {
  const matches = [...filteredMatches()].sort(
    (a, b) => Date.parse(a.ended_at) - Date.parse(b.ended_at),
  );
  const values = matches.map((match) =>
    match.player_summary.deaths > 0
      ? match.player_summary.kills / match.player_summary.deaths
      : match.player_summary.kills,
  );
  if (values.length < 2) {
    return `<div class="panel">
      <div class="panel-head"><h3>K/D by match</h3></div>
      <div class="empty">Play another match to see a K/D trend.</div>
    </div>`;
  }

  const first = matches[0]!;
  const last = matches[matches.length - 1]!;
  const latest = values[values.length - 1]!;
  const average = values.reduce((sum, value) => sum + value, 0) / values.length;

  return `<div class="panel">
    <div class="panel-head">
      <h3>K/D by match</h3>
      <span class="delta ${latest >= average ? "positive" : "negative"}">${num(latest)} latest</span>
    </div>
    ${trendChart(values, "kd")}
    <div class="chart-axis">
      <span>${new Date(first.ended_at).toLocaleDateString()}</span>
      <span>${new Date(last.ended_at).toLocaleDateString()}</span>
    </div>
    <span class="chart-note">${values.length} recent matches · average ${num(average)}</span>
  </div>`;
}

/* ---- Panels ---- */

function lastSessionPanel(): string {
  const groups = groupPlaySessions(filteredMatches());
  const group = groups[groups.length - 1];
  if (!group) {
    return `<div class="panel">
      <div class="panel-head"><h3>Last session</h3></div>
      <div class="empty">No matches recorded this season.</div>
    </div>`;
  }

  const totals = matchTotals(group);
  const deltas = group
    .map(matchDelta)
    .filter((value): value is number => value !== null);
  const delta = deltas.length > 0 ? deltas.reduce((sum, value) => sum + value, 0) : null;
  const maps = [...mapStats(group)].sort((a, b) => b.wr - a.wr);
  const best = maps[0];
  const worst = maps.length > 1 ? maps[maps.length - 1] : undefined;
  const first = group[0]!;
  const last = group[group.length - 1]!;
  const range =
    first === last
      ? new Date(first.ended_at).toLocaleString()
      : `${new Date(first.ended_at).toLocaleDateString()} · ${new Date(first.ended_at).toLocaleTimeString()} – ${new Date(last.ended_at).toLocaleTimeString()}`;

  return `<div class="panel">
    <div class="panel-head"><h3>Last session</h3><span class="muted small">${esc(range)}</span></div>
    <div class="stat-grid compact">
      <div class="stat-card"><span>Record</span><strong>${totals.wins}–${totals.losses}</strong><em>${totals.matches} matches</em></div>
      <div class="stat-card"><span>RP change</span><strong class="delta ${delta !== null && delta > 0 ? "positive" : delta !== null && delta < 0 ? "negative" : ""}">${delta === null ? "—" : `${delta > 0 ? "+" : ""}${Math.round(delta)}`}</strong><em>${delta === null ? "no ranked matches" : "this session"}</em></div>
      <div class="stat-card"><span>K/D</span><strong>${num(totals.kd)}</strong><em>${int(totals.kills)}/${int(totals.deaths)}</em></div>
      <div class="stat-card"><span>Best map</span><strong>${best ? esc(label(config?.maps, best.map)) : "—"}</strong><em>${best ? `${pct(best.wr)} · ${best.matches} matches` : ""}</em></div>
      <div class="stat-card"><span>Worst map</span><strong>${worst ? esc(label(config?.maps, worst.map)) : "—"}</strong><em>${worst ? `${pct(worst.wr)} · ${worst.matches} matches` : ""}</em></div>
      <div class="stat-card"><span>Win rate</span><strong>${pct(totals.wr)}</strong><em>${totals.wins}W ${totals.losses}L</em></div>
    </div>
  </div>`;
}

function operatorMini(operator: Operator): string {
  const stats = operatorNumbers(operator);
  return `<div class="op-mini" style="--op-color: ${operatorColor(operator.operator)}">
    <strong>${esc(label(config?.operators, operator.operator))}</strong>
    <small>${int(stats.rounds)} rounds · ${pct(stats.wr)} WR · ${num(stats.kd)} K/D</small>
  </div>`;
}

function operatorSplit(): string {
  const operators = bundle?.operators ?? [];
  const attack = operators
    .filter((operator) => operatorSide(operator.operator) === "attacker")
    .sort((a, b) => b.rounds_played - a.rounds_played)
    .slice(0, 3);
  const defense = operators
    .filter((operator) => operatorSide(operator.operator) === "defender")
    .sort((a, b) => b.rounds_played - a.rounds_played)
    .slice(0, 3);

  const column = (title: string, list: Operator[]): string => `<div class="op-column">
      <h4>${title}</h4>
      ${list.map(operatorMini).join("") || '<div class="empty small">No rounds recorded.</div>'}
    </div>`;

  return `<div class="op-split">${column("Attackers", attack)}${column("Defenders", defense)}</div>`;
}

function topMapsPanel(limit = 4): string {
  const rows = [...mapStats(filteredMatches())]
    .sort((a, b) => b.matches - a.matches || b.wr - a.wr)
    .slice(0, limit);
  if (rows.length === 0) {
    return `<div class="empty">No matches recorded yet.</div>`;
  }
  return rows
    .map(
      (row) => `<div class="map-row">
        <div class="map-name">${esc(label(config?.maps, row.map))}<small>${row.matches} match${row.matches === 1 ? "" : "es"}</small></div>
        <div class="wr-bar"><span style="width: ${Math.max(0, Math.min(100, row.wr)).toFixed(1)}%"></span></div>
        <div class="map-figures"><strong>${pct(row.wr)}</strong><small>${num(row.kd)} K/D</small></div>
      </div>`,
    )
    .join("");
}

function matchRow(match: Match): string {
  const summary = match.player_summary;
  const delta = matchDelta(match);
  // Show the player's team first, whichever side the API recorded them on.
  const own = summary.team === 1 ? (match.scores[1] ?? 0) : (match.scores[0] ?? 0);
  const other = summary.team === 1 ? (match.scores[0] ?? 0) : (match.scores[1] ?? 0);
  const score = `${own}–${other}`;
  const deltaClass = delta && delta > 0 ? "positive" : delta && delta < 0 ? "negative" : "";
  return `<div class="match-row clickable" data-match-id="${esc(match.id)}">
    <div class="outcome ${esc(summary.outcome)}"></div>
    <div class="match-main">
      <strong>${esc(label(config?.maps, match.map))} · ${esc(label(config?.modes, match.mode))}</strong>
      <small>${esc(label(config?.profile_match_outcomes, summary.outcome))} · ${new Date(match.ended_at).toLocaleString()}</small>
    </div>
    <div class="match-side">
      <strong>${summary.kills} / ${summary.deaths}</strong>
      <span>${score}${delta === null ? "" : ` · <span class="delta ${deltaClass}">${delta > 0 ? "+" : ""}${Math.round(delta)} RP</span>`}</span>
    </div>
  </div>`;
}

function matchList(matches: Match[]): string {
  return matches.length
    ? matches.map(matchRow).join("")
    : `<div class="empty">No matches recorded yet.</div>`;
}

function statCards(): string {
  const mapFiltered = dash.map !== "all";
  let matches = 0;
  let wr = 0;
  let kd = 0;
  let kills = 0;
  let deaths = 0;
  let kpm: number | null = null;
  let note = "";

  if (mapFiltered) {
    const totals = matchTotals(filteredMatches());
    matches = totals.matches;
    wr = totals.wr;
    kd = totals.kd;
    kills = totals.kills;
    deaths = totals.deaths;
    note = `${esc(label(config?.maps, dash.map))} · last ${matches} ranked`;
  } else {
    const record = seasonStats(dash.season, dash.playlist);
    if (record) {
      matches = record.matches;
      wr = record.wr;
      kd = record.kd;
      kills = record.kills ?? Math.round((record.deaths ?? 0) * record.kd);
      deaths = record.deaths ?? 0;
      kpm = record.kpm;
      note = `${esc(seasonLabel(dash.season))} · ${esc(playlistLabel(dash.playlist))}`;
    } else {
      note = "No recorded season stats";
    }
  }

  const previous = mapFiltered ? null : previousSeasonSlug(dash.season, dash.playlist);
  const prev = previous ? seasonStats(previous, dash.playlist) : null;

  const trend = (current: number, last: number | undefined, format: (value: number) => string): string => {
    if (last === undefined) return esc(note);
    const up = current >= last;
    return `<span class="trend ${up ? "up" : "down"}">${up ? "▲" : "▼"}</span> ${format(last)} last season`;
  };

  return `<div class="stat-grid">
    <div class="stat-card big"><span>Matches played</span><strong>${int(matches)}</strong><em>${prev ? trend(matches, prev.matches, int) : esc(note)}</em></div>
    <div class="stat-card big"><span>Win rate</span><strong>${pct(wr)}</strong><em>${prev ? trend(wr, prev.wr, (value) => pct(value)) : esc(note)}</em></div>
    <div class="stat-card big"><span>K/D ratio</span><strong>${num(kd)}</strong><em>${kpm !== null && !prev ? `${num(kpm, 1)} KPM` : prev ? trend(kd, prev.kd, (value) => num(value)) : esc(note)}</em></div>
    <div class="stat-card big"><span>Kills</span><strong>${int(kills)}</strong><em>${int(deaths)} deaths</em></div>
  </div>`;
}

function overviewTab(): string {
  const recent = filteredMatches().slice(0, 5);
  return `${statCards()}
    <div class="chart-grid">${rpPanel()}${kdPanel()}</div>
    ${lastSessionPanel()}
    <div class="split-grid">
      <div class="panel">
        <div class="panel-head"><h3>Most played operators</h3><button class="link-button" data-tab="operators">View all</button></div>
        ${operatorSplit()}
        <span class="chart-note">Career totals · all playlists</span>
      </div>
      <div class="panel">
        <div class="panel-head"><h3>Top maps</h3><button class="link-button" data-tab="maps">View all</button></div>
        <div class="map-list">${topMapsPanel()}</div>
        <span class="chart-note">From your recent matches</span>
      </div>
    </div>
    <div class="panel">
      <div class="panel-head"><h3>Recent matches</h3><button class="link-button" data-tab="matches">View all</button></div>
      ${matchList(recent)}
    </div>`;
}

function matchesTab(): string {
  const matches = filteredMatches();
  const filterNote = dash.map === "all" ? "" : ` · ${esc(label(config?.maps, dash.map))}`;
  return `<div class="panel">
    <div class="panel-head"><h3>Recent matches</h3><span class="muted small">${matches.length} shown${filterNote}</span></div>
    ${matchList(matches)}
  </div>`;
}

function operatorsTab(): string {
  const side = dash.side;
  const operators = (bundle?.operators ?? [])
    .filter((operator) => side === "all" || operatorSide(operator.operator) === side)
    .sort((a, b) => b.rounds_played - a.rounds_played);

  const chips: { value: OperatorSide; label: string }[] = [
    { value: "all", label: "All" },
    { value: "attacker", label: "Attackers" },
    { value: "defender", label: "Defenders" },
  ];

  const rows = operators
    .map((operator) => {
      const stats = operatorNumbers(operator);
      const hs = operator.kills > 0 ? ((operator.headshots ?? 0) / operator.kills) * 100 : null;
      return `<tr>
        <td class="op-name"><span class="op-dot" style="--op-color: ${operatorColor(operator.operator)}"></span>${esc(label(config?.operators, operator.operator))}</td>
        <td>${esc(operatorSide(operator.operator) === "attacker" ? "Attack" : operatorSide(operator.operator) === "defender" ? "Defence" : "—")}</td>
        <td>${int(stats.rounds)}</td>
        <td>${operator.wins}–${operator.losses}</td>
        <td>${pct(stats.wr)}</td>
        <td>${num(stats.kd)}</td>
        <td>${hs === null ? "—" : pct(hs)}</td>
      </tr>`;
    })
    .join("");

  return `<div class="panel">
    <div class="panel-head">
      <h3>Operators</h3>
      <div class="chips">${chips
        .map(
          (chip) =>
            `<button class="chip ${chip.value === side ? "active" : ""}" data-side="${chip.value}">${chip.label}</button>`,
        )
        .join("")}</div>
    </div>
    <p class="muted small">Career totals from stats.cc across all playlists.</p>
    ${
      rows
        ? `<table class="data-table">
            <thead><tr><th>Operator</th><th>Side</th><th>Rounds</th><th>W–L</th><th>WR</th><th>K/D</th><th>HS</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>`
        : `<div class="empty">No operator rounds recorded.</div>`
    }
  </div>`;
}

function mapsTab(): string {
  const rows = [...mapStats(filteredMatches())].sort((a, b) => b.matches - a.matches || b.wr - a.wr);
  return `<div class="panel">
    <div class="panel-head"><h3>Maps</h3><span class="muted small">From your recent matches</span></div>
    <table class="data-table">
      <thead><tr><th>Map</th><th>Matches</th><th>W–L</th><th>Win rate</th><th>K/D</th></tr></thead>
      <tbody>
        ${rows
          .map(
            (row) => `<tr>
              <td class="op-name">${esc(label(config?.maps, row.map))}</td>
              <td>${row.matches}</td>
              <td>${row.wins}–${row.losses}</td>
              <td><div class="wr-bar inline"><span style="width: ${Math.max(0, Math.min(100, row.wr)).toFixed(1)}%"></span></div> ${pct(row.wr)}</td>
              <td>${num(row.kd)}</td>
            </tr>`,
          )
          .join("") || `<tr><td colspan="5"><div class="empty">No matches recorded yet.</div></td></tr>`}
      </tbody>
    </table>
  </div>`;
}

function banBanner(profile: Profile): string {
  const activeBans = (profile.bans ?? []).filter(
    (ban) => !ban.expired_at || Date.parse(ban.expired_at) > Date.now(),
  );
  const thirdParty = profile.external_bans ?? [];
  const flagged = Boolean(
    profile.is_cheating_banned || profile.is_cheating_flagged || activeBans.length || thirdParty.length,
  );
  if (!flagged) return "";
  const text = [
    activeBans.length ? `${activeBans.length} active Ubisoft ban${activeBans.length === 1 ? "" : "s"}` : null,
    thirdParty.length ? `${thirdParty.length} third-party ban${thirdParty.length === 1 ? "" : "s"}` : null,
    profile.is_cheating_banned ? "Ubisoft cheating ban" : null,
    profile.is_cheating_flagged ? "Third-party cheating flag" : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return `<div class="ban-banner flagged">${esc(text)}</div>`;
}

function renderDashboard(): void {
  const container = document.querySelector<HTMLDivElement>("#profile");
  if (!container || !bundle) return;

  const seasons = orderedSeasons();
  if (!seasons.some((row) => row.slug === dash.season)) {
    dash.season = seasons[0]?.slug ?? season();
  }

  const playlists = playlistChoices();
  if (!playlists.some((choice) => choice.value === dash.playlist)) {
    dash.playlist = playlists.find((choice) => choice.value === "ranked")?.value ?? "all";
  }

  const maps = [...new Set((bundle.matches ?? []).map((match) => match.map))].sort((a, b) =>
    label(config?.maps, a).localeCompare(label(config?.maps, b)),
  );
  if (dash.map !== "all" && !maps.includes(dash.map)) dash.map = "all";

  const profile = bundle.profile;
  const rank = rankFor(dash.season, dash.playlist);
  const rankPlaylist = dash.playlist === "all" || dash.playlist === "ranked" || dash.playlist === "ranked-solo";
  const seasonOptions = seasons
    .map(
      (row) =>
        `<option value="${esc(row.slug)}"${row.slug === dash.season ? " selected" : ""}>${esc(row.display)}</option>`,
    )
    .join("");
  const playlistOptions = playlists
    .map(
      (choice) =>
        `<option value="${esc(choice.value)}"${choice.value === dash.playlist ? " selected" : ""}>${esc(choice.label)}</option>`,
    )
    .join("");
  const mapOptions = [
    `<option value="all"${dash.map === "all" ? " selected" : ""}>All maps</option>`,
    ...maps.map(
      (map) =>
        `<option value="${esc(map)}"${map === dash.map ? " selected" : ""}>${esc(label(config?.maps, map))}</option>`,
    ),
  ].join("");

  const tabs: { value: DashTab; label: string }[] = [
    { value: "overview", label: "Overview" },
    { value: "matches", label: "Matches" },
    { value: "operators", label: "Operators" },
    { value: "maps", label: "Maps" },
  ];
  const tabBar = tabs
    .map(
      (tab) =>
        `<button class="tab" role="tab" aria-selected="${tab.value === dash.tab}" data-tab="${tab.value}">${tab.label}</button>`,
    )
    .join("");

  const content =
    dash.tab === "matches"
      ? matchesTab()
      : dash.tab === "operators"
        ? operatorsTab()
        : dash.tab === "maps"
          ? mapsTab()
          : overviewTab();

  container.innerHTML = `
    <div class="profile-head">
      <div class="profile-avatar">${esc(profile.username.slice(0, 1).toUpperCase())}</div>
      <div class="profile-identity">
        <h2>${esc(profile.username)}</h2>
        <div class="sub">${esc(label(config?.platforms, profile.platform))} · Level ${int(profile.level)} · ${pct(profile.hs)} HS${
          profile.last_played_at ? ` · Last played ${new Date(profile.last_played_at).toLocaleDateString()}` : ""
        }</div>
      </div>
      <div class="rank-pill">
        <strong>${rank ? esc(label(config?.ranks, rank.rank)) : rankPlaylist ? "Unranked" : "No rank"}</strong>
        <span>${
          rank
            ? `${int(rank.rank_points)} RP${rank.rank_position ? ` · #${int(rank.rank_position)}` : ""}`
            : rankPlaylist
              ? "No ranked record"
              : "Unranked playlist"
        }</span>
      </div>
      <div class="head-actions">
        <span id="updated-at" class="updated">${esc(updatedLabel())}</span>
        <button id="refresh-btn" class="ghost">Refresh</button>
        <button id="track-btn" class="primary">Track player</button>
      </div>
    </div>

    ${banBanner(profile)}

    <div class="filters">
      <label class="filter"><span>Season</span><select id="dash-season">${seasonOptions}</select></label>
      <label class="filter"><span>Playlist</span><select id="dash-playlist">${playlistOptions}</select></label>
      <label class="filter"><span>Map</span><select id="dash-map">${mapOptions}</select></label>
      <span class="filter-note">Match panels show your 20 most recent matches</span>
    </div>

    <div class="tabs" role="tablist">${tabBar}</div>

    <div class="tab-content">${content}</div>`;
}

function bindDashboardEvents(): void {
  const container = document.querySelector<HTMLDivElement>("#profile");
  if (!container) return;

  container.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    const tabButton = target.closest<HTMLElement>("[data-tab]");
    if (tabButton) {
      dash.tab = (tabButton.dataset.tab ?? "overview") as DashTab;
      renderDashboard();
      return;
    }
    const sideButton = target.closest<HTMLElement>("[data-side]");
    if (sideButton) {
      dash.side = (sideButton.dataset.side ?? "all") as OperatorSide;
      renderDashboard();
      return;
    }
    if (target.closest("#refresh-btn")) {
      void search(bundle?.platform ?? "pc", bundle?.username ?? "", { keep: true });
      return;
    }
    if (target.closest("#track-btn") && bundle) {
      void trackProfile(bundle.profile);
      return;
    }
    const row = target.closest<HTMLElement>(".match-row[data-match-id]");
    if (row) void openMatch(row.dataset.matchId ?? "");
  });

  container.addEventListener("change", (event) => {
    const target = event.target as HTMLSelectElement;
    if (target.id === "dash-season") dash.season = target.value;
    else if (target.id === "dash-playlist") dash.playlist = target.value;
    else if (target.id === "dash-map") dash.map = target.value;
    else return;
    renderDashboard();
  });
}

/* ---- Match detail ---- */

function renderMatch(detail: MatchDetails): string {
  const names = new Map(detail.profiles.map((player) => [player.id, player.username]));
  const nameOf = (id: string): string => names.get(id) ?? id.slice(0, 8);
  const score = `${detail.scores[0] ?? 0}–${detail.scores[1] ?? 0}`;

  const teamBlocks = [0, 1]
    .map((team) => {
      const players = detail.player_summaries.filter((player) => player.team === team);
      const rows = players
        .map(
          (player) => `<tr>
            <td>${esc(player.username)}</td>
            <td>${player.kills}</td>
            <td>${player.deaths}</td>
            <td>${player.assists}</td>
            <td>${player.headshots}</td>
            <td>${player.opening_kills}</td>
          </tr>`,
        )
        .join("");
      return `<div class="team-block">
        <div class="team-title">Team ${team + 1} · ${detail.scores[team] ?? 0} rounds</div>
        <table class="score-table">
          <thead><tr><th>Player</th><th>K</th><th>D</th><th>A</th><th>HS</th><th>OK</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
    })
    .join("");

  const rounds = detail.rounds
    .map((round) => {
      const kills = round.kill_feed.length
        ? round.kill_feed
            .map(
              (kill) =>
                `<span>${esc(nameOf(kill.killer_profile_id))} <b>→</b> ${esc(nameOf(kill.victim_profile_id))}</span>`,
            )
            .join("")
        : `<span class="muted">No kills recorded</span>`;
      return `<div class="round-block">
        <div class="round-head">
          <strong>Round ${round.index + 1}</strong>
          <span>${round.winner_team === null || round.winner_team === undefined ? "No winner" : `Team ${round.winner_team + 1}`} · ${esc(prettify(round.end_reason))}</span>
        </div>
        <div class="kill-feed">${kills}</div>
      </div>`;
    })
    .join("");

  return `
    <div class="match-summary">
      <div><span>Score</span><strong>${score}</strong></div>
      <div><span>Played</span><strong>${new Date(detail.ended_at).toLocaleString()}</strong></div>
      <div><span>Rounds</span><strong>${detail.rounds.length}</strong></div>
      <div><span>Playlist</span><strong>${esc(label(config?.playlists, detail.playlist))}</strong></div>
    </div>
    <div class="scoreboard">${teamBlocks}</div>
    <h3 class="section-title">Rounds</h3>
    <div class="rounds-list">${rounds || '<div class="empty">No round data.</div>'}</div>`;
}

async function openMatch(matchId: string): Promise<void> {
  if (!matchId) return;
  const modal = document.querySelector<HTMLDivElement>("#match-modal")!;
  const body = document.querySelector<HTMLDivElement>("#match-body")!;
  const title = document.querySelector<HTMLHeadingElement>("#match-title")!;
  title.textContent = "Match";
  body.innerHTML = `<p class="status">Loading match…</p>`;
  modal.hidden = false;
  try {
    const detail = await invoke<MatchDetails>("get_match", { matchId });
    title.textContent = `${label(config?.maps, detail.map)} · ${label(config?.modes, detail.mode)}`;
    body.innerHTML = renderMatch(detail);
  } catch (error) {
    body.innerHTML = `<p class="status error">${esc(String(error))}</p>`;
  }
}

/* ---- Search, tracked, leaderboard, compare ---- */

async function search(
  platform: string,
  username: string,
  options: { keep?: boolean } = {},
): Promise<void> {
  const status = document.querySelector<HTMLParagraphElement>("#search-status")!;
  status.classList.remove("error");
  status.textContent = options.keep ? "Refreshing…" : "Loading…";

  try {
    await ensureConfig();
    const profile = await invoke<Profile>("search_profile", { platform, username });
    const [matches, operators, sessions] = await Promise.all([
      invoke<Match[]>("get_matches", { profileId: profile.id, limit: 20 }).catch(() => []),
      invoke<Operator[]>("get_operators", { profileId: profile.id }).catch(() => []),
      invoke<Session[]>("get_sessions", { profileId: profile.id, playlist: "ranked" }).catch(
        () => [],
      ),
    ]);

    bundle = { platform, username, profile, matches, operators, sessions };
    bundleAt = Date.now();

    if (!options.keep) {
      dash = { season: season(), playlist: "ranked", map: "all", tab: "overview", side: "all" };
    }

    renderDashboard();
    rememberSearch(platform, username);
    status.textContent = "";
  } catch (error) {
    status.classList.add("error");
    status.textContent = String(error);
  }
}

async function trackProfile(profile: Profile): Promise<void> {
  try {
    await invoke<Tracked[]>("track_player", {
      platform: profile.platform,
      username: profile.username,
    });
    await refreshTracked();
    toast(`Tracking ${profile.username}.`);
  } catch (error) {
    toast(String(error));
  }
}

async function refreshTracked(): Promise<void> {
  const list = await invoke<Tracked[]>("list_tracked").catch(() => []);
  document.querySelector<HTMLSpanElement>("#tracked-count")!.textContent = String(list.length);

  const container = document.querySelector<HTMLDivElement>("#tracked-list")!;
  if (list.length === 0) {
    container.innerHTML = `<div class="empty">Search for a player and choose “Track player” to get match notifications.</div>`;
    return;
  }

  container.innerHTML = list
    .map(
      (player) => `
        <div class="tracked-card">
          <div class="name">
            <strong>${esc(player.username)}</strong>
            <small>${esc(label(config?.platforms, player.platform))} · ${esc(player.profile_id.slice(0, 8))}</small>
          </div>
          <button class="ghost remove-tracked" data-id="${esc(player.profile_id)}">Remove</button>
        </div>`,
    )
    .join("");

  container.querySelectorAll<HTMLButtonElement>(".remove-tracked").forEach((button) => {
    button.addEventListener("click", async () => {
      await invoke<Tracked[]>("untrack_player", { profileId: button.dataset.id });
      await refreshTracked();
    });
  });
}

async function pollTracked(): Promise<void> {
  try {
    const notices = await invoke<Notice[]>("poll_tracked");
    for (const notice of notices.slice(0, 3)) {
      toast(`${notice.username}: ${notice.map} — ${notice.outcome} (${notice.kills}/${notice.deaths})`);
    }
    if (notices.length > 0) await refreshTracked();
  } catch {
    // Polling is best-effort; a transient API error should stay quiet.
  }
}

async function loadLeaderboard(stat: string, platform: string): Promise<void> {
  const status = document.querySelector<HTMLParagraphElement>("#leaderboard-status")!;
  status.classList.remove("error");
  status.textContent = "Loading…";
  try {
    const board = await invoke<Leaderboard>("get_leaderboard", { stat, platform });
    await ensureConfig();
    const rows = board.entries
      .map((entry) => {
        const record = entry.profile.ranked_season_record;
        const rank = record ? label(config?.ranks, record.rank) : "";
        return `
          <div class="lb-row">
            <div class="lb-pos">#${entry.position}</div>
            <div class="lb-name">${esc(entry.profile.username)}${rank ? `<small>${esc(rank)}</small>` : ""}</div>
            <div class="lb-value">${int(Number(entry.value))}</div>
          </div>`;
      })
      .join("");
    document.querySelector<HTMLDivElement>("#leaderboard-result")!.innerHTML =
      rows || `<div class="empty">No entries on this page.</div>`;
    status.textContent = `${board.entries.length} entries · ${seasonLabel(board.season ?? season())}`;
  } catch (error) {
    status.classList.add("error");
    status.textContent = String(error);
  }
}

function compareColumn(profile: Profile): string {
  const rank = currentRank(profile);
  const mode = currentMode(profile);
  return `
    <div class="compare-card">
      <h3>${esc(profile.username)}</h3>
      <div class="compare-row-line"><span>Rank</span><strong>${rank ? `${esc(label(config?.ranks, rank.rank))} · ${int(rank.rank_points)} RP` : "Unranked"}</strong></div>
      <div class="compare-row-line"><span>Peak</span><strong>${rank ? esc(label(config?.ranks, rank.max_rank)) : "—"}</strong></div>
      <div class="compare-row-line"><span>Level</span><strong>${int(profile.level)}</strong></div>
      <div class="compare-row-line"><span>Matches</span><strong>${mode ? int(mode.matches) : "—"}</strong></div>
      <div class="compare-row-line"><span>Win rate</span><strong>${mode ? pct(mode.wr) : "—"}</strong></div>
      <div class="compare-row-line"><span>K/D</span><strong>${mode ? num(mode.kd) : "—"}</strong></div>
      <div class="compare-row-line"><span>Headshot</span><strong>${pct(profile.hs)}</strong></div>
      <div class="compare-row-line"><span>Season W–L</span><strong>${mode ? `${mode.wins}–${mode.losses}` : "—"}</strong></div>
    </div>`;
}

async function compare(platform: string, a: string, b: string): Promise<void> {
  const status = document.querySelector<HTMLParagraphElement>("#compare-status")!;
  status.classList.remove("error");
  status.textContent = "Loading…";
  try {
    const result = await invoke<{ a: Profile; b: Profile }>("compare_profiles", {
      platform,
      a,
      b,
    });
    await ensureConfig();
    document.querySelector<HTMLDivElement>("#compare-result")!.innerHTML =
      `<div class="compare-grid">${compareColumn(result.a)}${compareColumn(result.b)}</div>`;
    status.textContent = "";
  } catch (error) {
    status.classList.add("error");
    status.textContent = String(error);
  }
}

function switchView(view: string): void {
  document.querySelectorAll<HTMLElement>(".view").forEach((element) => {
    element.classList.toggle("active", element.id === `view-${view}`);
  });
  document.querySelectorAll<HTMLButtonElement>(".nav-item").forEach((button) => {
    button.classList.toggle("active", button.dataset.view === view);
  });
  if (view === "tracked") void refreshTracked();
}

function bindSettings(): void {
  const modal = document.querySelector<HTMLDivElement>("#settings-modal")!;
  const input = document.querySelector<HTMLInputElement>("#proxy-url")!;
  const overlayPlatform = document.querySelector<HTMLSelectElement>("#overlay-platform")!;
  const overlayUsername = document.querySelector<HTMLInputElement>("#overlay-username")!;
  const status = document.querySelector<HTMLParagraphElement>("#settings-status")!;

  document.querySelector<HTMLButtonElement>("#settings-btn")?.addEventListener("click", async () => {
    const [settings, overlay] = await Promise.all([
      invoke<{ proxy_url: string }>("get_settings"),
      invoke<OverlaySettings>("get_overlay_settings").catch(() => ({
        self_platform: "pc",
        self_username: "",
      })),
    ]);
    input.value = settings.proxy_url;
    overlayPlatform.value = overlay.self_platform;
    overlayUsername.value = overlay.self_username;
    status.textContent = "";
    status.classList.remove("error");
    modal.hidden = false;
  });

  document.querySelector<HTMLButtonElement>("#settings-cancel")?.addEventListener("click", () => {
    modal.hidden = true;
  });

  document.querySelector<HTMLButtonElement>("#settings-save")?.addEventListener("click", async () => {
    try {
      await invoke("save_settings", { settings: { proxy_url: input.value.trim() } });
      await invoke("save_overlay_settings", {
        settings: {
          self_platform: overlayPlatform.value,
          self_username: overlayUsername.value.trim(),
        },
      });
      status.classList.remove("error");
      status.textContent = "Saved.";
      modal.hidden = true;
      toast("Settings saved.");
    } catch (error) {
      status.classList.add("error");
      status.textContent = String(error);
    }
  });
}

function bindEvents(): void {
  document.querySelector<HTMLFormElement>("#search-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const platform = document.querySelector<HTMLSelectElement>("#platform")!.value;
    const username = document.querySelector<HTMLInputElement>("#username")!.value.trim();
    if (username) void search(platform, username);
  });

  document.querySelector<HTMLFormElement>("#leaderboard-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const stat = document.querySelector<HTMLSelectElement>("#lb-stat")!.value;
    const platform = document.querySelector<HTMLSelectElement>("#lb-platform")!.value;
    void loadLeaderboard(stat, platform);
  });

  document.querySelector<HTMLFormElement>("#compare-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const platform = document.querySelector<HTMLSelectElement>("#compare-platform")!.value;
    const a = document.querySelector<HTMLInputElement>("#compare-a")!.value.trim();
    const b = document.querySelector<HTMLInputElement>("#compare-b")!.value.trim();
    if (a && b) void compare(platform, a, b);
  });

  document.querySelectorAll<HTMLButtonElement>(".nav-item").forEach((button) => {
    button.addEventListener("click", () => switchView(button.dataset.view ?? "search"));
  });

  document.querySelector<HTMLButtonElement>("#overlay-btn")?.addEventListener("click", () => {
    void invoke("toggle_overlay");
  });

  document.querySelector<HTMLButtonElement>("#attribution")?.addEventListener("click", () => {
    void invoke("open_statscc");
  });

  const matchModal = document.querySelector<HTMLDivElement>("#match-modal")!;
  document.querySelector<HTMLButtonElement>("#match-close")?.addEventListener("click", () => {
    matchModal.hidden = true;
  });
  matchModal.addEventListener("click", (event) => {
    if (event.target === matchModal) matchModal.hidden = true;
  });

  bindDashboardEvents();
  bindSettings();
}

window.addEventListener("DOMContentLoaded", () => {
  bindEvents();
  void ensureConfig().then(() => {
    void refreshTracked();
    const last = restoreSearch();
    if (last) {
      const platformSelect = document.querySelector<HTMLSelectElement>("#platform");
      const usernameInput = document.querySelector<HTMLInputElement>("#username");
      if (platformSelect) platformSelect.value = last.platform;
      if (usernameInput) usernameInput.value = last.username;
      void search(last.platform, last.username);
    }
  });
  window.setInterval(() => void pollTracked(), 60_000);
  window.setInterval(() => {
    const element = document.querySelector<HTMLSpanElement>("#updated-at");
    if (element) element.textContent = updatedLabel();
  }, 30_000);
});
