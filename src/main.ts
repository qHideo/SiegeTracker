import { invoke } from "@tauri-apps/api/core";

interface SlugEntry {
  display?: string;
  slug?: string;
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
}

interface ModeRecord {
  matches: number;
  wins: number;
  losses: number;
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
}

interface Match {
  id: string;
  map: string;
  mode: string;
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

interface Summary {
  matches: number;
  wins: number;
  losses: number;
  draws: number;
  abandons: number;
  kills: number;
  deaths: number;
  streak: number;
  rank_points_delta: number;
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

let config: Config | null = null;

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

function rpChart(sessions: Session[]): string {
  const points = sortedSessions(sessions).filter(
    (session): session is Session & { rank_points: number } =>
      typeof session.rank_points === "number",
  );
  if (points.length < 2) {
    return `<div class="empty">Play another ranked session to see the progression line.</div>`;
  }

  const width = 780;
  const height = 190;
  const padX = 38;
  const padY = 24;
  const values = points.map((session) => session.rank_points);
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (min === max) {
    min -= 50;
    max += 50;
  }

  const x = (index: number): number => padX + (index * (width - padX * 2)) / (points.length - 1);
  const y = (value: number): number =>
    height - padY - ((value - min) / (max - min)) * (height - padY * 2);

  const line = values
    .map((value, index) => `${index === 0 ? "M" : "L"}${x(index).toFixed(1)},${y(value).toFixed(1)}`)
    .join(" ");
  const area = `${line} L${x(points.length - 1).toFixed(1)},${height - padY} L${padX},${height - padY} Z`;
  const dots = values
    .map((value, index) => `<circle cx="${x(index).toFixed(1)}" cy="${y(value).toFixed(1)}" r="3.5" />`)
    .join("");

  const first = points[0]!;
  const last = points[points.length - 1]!;
  const change = last.rank_points - first.rank_points;

  return `
    <div class="chart-head">
      <span>${points.length} sessions</span>
      <span class="delta ${change >= 0 ? "positive" : "negative"}">${change >= 0 ? "+" : ""}${Math.round(change)} RP</span>
    </div>
    <svg class="rp-chart" viewBox="0 0 ${width} ${height}" role="img" aria-label="Rank points over the season">
      <path class="rp-area" d="${area}" />
      <path class="rp-line" d="${line}" />
      ${dots}
    </svg>
    <div class="chart-axis">
      <span>${esc(label(config?.ranks, first.rank))} · ${int(first.rank_points)} RP</span>
      <span>${esc(label(config?.ranks, last.rank))} · ${int(last.rank_points)} RP</span>
    </div>`;
}

interface MapRow {
  map: string;
  matches: number;
  wr: number;
}

function mapBreakdown(matches: Match[], since: number): { best?: MapRow; worst?: MapRow } {
  const stats = new Map<string, { wins: number; losses: number }>();
  for (const match of matches) {
    if (Date.parse(match.ended_at) < since) continue;
    const outcome = match.player_summary.outcome;
    if (outcome !== "win" && outcome !== "loss") continue;
    const row = stats.get(match.map) ?? { wins: 0, losses: 0 };
    if (outcome === "win") row.wins += 1;
    else row.losses += 1;
    stats.set(match.map, row);
  }

  const rows: MapRow[] = [...stats.entries()].map(([map, row]) => ({
    map,
    matches: row.wins + row.losses,
    wr: (row.wins / (row.wins + row.losses)) * 100,
  }));
  if (rows.length === 0) return {};
  rows.sort((a, b) => b.wr - a.wr);
  return { best: rows[0], worst: rows.length > 1 ? rows[rows.length - 1] : undefined };
}

function sessionRecap(
  sessions: Session[],
  summary: Summary | null,
  matches: Match[],
): string {
  const sorted = sortedSessions(sessions);
  const latest = sorted[sorted.length - 1];
  if (!latest) {
    return `<div class="panel"><h3>Last session</h3><div class="empty">No ranked sessions recorded this season.</div></div>`;
  }

  const maps = mapBreakdown(matches, Date.parse(latest.created_at));
  const kd =
    summary && summary.deaths > 0
      ? summary.kills / summary.deaths
      : summary
        ? summary.kills
        : null;
  const delta = latest.rank_points_delta ?? summary?.rank_points_delta ?? null;

  return `
    <div class="panel">
      <h3>Last session · ${new Date(latest.created_at).toLocaleString()}</h3>
      <div class="grid">
        <div class="stat-card"><span>Record</span><strong>${latest.wins}–${latest.losses}</strong><em>${latest.abandons} abandoned</em></div>
        <div class="stat-card"><span>RP change</span><strong class="delta ${delta && delta > 0 ? "positive" : delta && delta < 0 ? "negative" : ""}">${delta === null ? "—" : `${delta > 0 ? "+" : ""}${Math.round(delta)}`}</strong></div>
        <div class="stat-card"><span>Matches</span><strong>${summary ? int(summary.matches) : latest.wins + latest.losses}</strong><em>${summary ? `streak ${summary.streak}` : ""}</em></div>
        <div class="stat-card"><span>K/D</span><strong>${kd === null ? "—" : num(kd)}</strong><em>${summary ? `${int(summary.kills)}/${int(summary.deaths)}` : ""}</em></div>
        <div class="stat-card"><span>Best map</span><strong>${maps.best ? esc(label(config?.maps, maps.best.map)) : "—"}</strong><em>${maps.best ? `${pct(maps.best.wr)} · ${maps.best.matches} matches` : ""}</em></div>
        <div class="stat-card"><span>Worst map</span><strong>${maps.worst ? esc(label(config?.maps, maps.worst.map)) : "—"}</strong><em>${maps.worst ? `${pct(maps.worst.wr)} · ${maps.worst.matches} matches` : ""}</em></div>
      </div>
    </div>`;
}

function renderProfile(
  profile: Profile,
  matches: Match[],
  operators: Operator[],
  sessions: Session[],
  summary: Summary | null,
): void {
  const container = document.querySelector<HTMLDivElement>("#profile")!;
  const recent = matches.slice(0, 8);
  const rank = currentRank(profile);
  const mode = currentMode(profile);
  const activeBans = (profile.bans ?? []).filter(
    (ban) => !ban.expired_at || Date.parse(ban.expired_at) > Date.now(),
  );
  const thirdParty = profile.external_bans ?? [];
  const flagged = Boolean(
    profile.is_cheating_banned || profile.is_cheating_flagged || activeBans.length || thirdParty.length,
  );

  const banText = flagged
    ? [
        activeBans.length ? `${activeBans.length} active Ubisoft ban${activeBans.length === 1 ? "" : "s"}` : null,
        thirdParty.length ? `${thirdParty.length} third-party ban${thirdParty.length === 1 ? "" : "s"}` : null,
        profile.is_cheating_banned ? "Ubisoft cheating ban" : null,
        profile.is_cheating_flagged ? "Third-party cheating flag" : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "No active bans on record.";

  const matchRows = recent.length
    ? recent
        .map((match) => {
          const summary = match.player_summary;
          const delta =
            match.ranked_session?.rank_points_delta ??
            match.ranked_solo_session?.rank_points_delta ??
            null;
          const score = `${match.scores[0] ?? 0}–${match.scores[1] ?? 0}`;
          const deltaClass = delta && delta > 0 ? "positive" : delta && delta < 0 ? "negative" : "";
          return `
            <div class="match-row clickable" data-match-id="${esc(match.id)}">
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
        })
        .join("")
    : `<div class="empty">No ranked matches recorded yet.</div>`;

  const operatorRows = operators.length
    ? [...operators]
        .sort((a, b) => b.rounds_played - a.rounds_played)
        .slice(0, 8)
        .map((operator) => {
          const rounds = operator.wins + operator.losses;
          const winRate = rounds > 0 ? (operator.wins / rounds) * 100 : null;
          const kd = operator.deaths === 0 ? operator.kills : operator.kills / operator.deaths;
          return `
            <div class="operator">
              <strong>${esc(label(config?.operators, operator.operator))}</strong>
              <small>${int(operator.rounds_played)} rounds · K/D ${num(kd)} · WR ${pct(winRate)}</small>
            </div>`;
        })
        .join("")
    : `<div class="empty">No operator stats this season.</div>`;

  container.innerHTML = `
    <div class="profile-head">
      <div class="profile-avatar">${esc(profile.username.slice(0, 1).toUpperCase())}</div>
      <div class="profile-identity">
        <h2>${esc(profile.username)}</h2>
        <div class="sub">${esc(label(config?.platforms, profile.platform))} · Level ${int(profile.level)} · ${pct(profile.hs)} HS</div>
      </div>
      <div class="rank-pill">
        <strong>${rank ? esc(label(config?.ranks, rank.rank)) : "Unranked"}</strong>
        <span>${rank ? `${int(rank.rank_points)} RP` : "No ranked record"}</span>
      </div>
    </div>

    <div class="actions">
      <button class="primary" id="track-btn">Track player</button>
    </div>

    <div class="grid">
      <div class="stat-card"><span>Peak rank</span><strong>${rank ? esc(label(config?.ranks, rank.max_rank)) : "—"}</strong><em>${rank ? `${int(rank.max_rank_points)} RP` : ""}</em></div>
      <div class="stat-card"><span>Matches</span><strong>${mode ? int(mode.matches) : "—"}</strong></div>
      <div class="stat-card"><span>Win rate</span><strong>${mode ? pct(mode.wr) : "—"}</strong></div>
      <div class="stat-card"><span>K/D</span><strong>${mode ? num(mode.kd) : "—"}</strong><em>${mode ? `${num(mode.kpm)} KPM` : ""}</em></div>
      <div class="stat-card"><span>Season</span><strong>${esc(seasonLabel(season()))}</strong></div>
      <div class="stat-card"><span>Last played</span><strong>${profile.last_played_at ? new Date(profile.last_played_at).toLocaleDateString() : "—"}</strong></div>
    </div>

    <div class="ban-banner ${flagged ? "flagged" : ""}">${esc(banText)}</div>

    <div class="panel">
      <h3>RP progression</h3>
      ${rpChart(sessions)}
    </div>

    ${sessionRecap(sessions, summary, matches)}

    <div class="panel">
      <h3>Recent ranked matches</h3>
      ${matchRows}
    </div>

    <div class="panel">
      <h3>Top operators</h3>
      <div class="operator-grid">${operatorRows}</div>
    </div>
  `;

  container.querySelectorAll<HTMLElement>(".match-row[data-match-id]").forEach((row) => {
    row.addEventListener("click", () => void openMatch(row.dataset.matchId ?? ""));
  });

  document.querySelector<HTMLButtonElement>("#track-btn")?.addEventListener("click", () => {
    void trackProfile(profile);
  });
}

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

async function search(platform: string, username: string): Promise<void> {
  const status = document.querySelector<HTMLParagraphElement>("#search-status")!;
  status.classList.remove("error");
  status.textContent = "Loading…";

  try {
    const profile = await invoke<Profile>("search_profile", { platform, username });
    const [matches, operators, sessions] = await Promise.all([
      invoke<Match[]>("get_matches", { profileId: profile.id, limit: 20 }).catch(() => []),
      invoke<Operator[]>("get_operators", { profileId: profile.id }).catch(() => []),
      invoke<Session[]>("get_sessions", { profileId: profile.id, playlist: "ranked" }).catch(
        () => [],
      ),
    ]);

    let summary: Summary | null = null;
    const sorted = sortedSessions(sessions);
    const latest = sorted[sorted.length - 1];
    if (latest) {
      try {
        summary = await invoke<Summary>("get_summary", {
          profileId: profile.id,
          startDate: latest.created_at,
          endDate: new Date().toISOString(),
          playlist: "ranked",
        });
      } catch {
        summary = null;
      }
    }

    await ensureConfig();
    renderProfile(profile, matches, operators, sessions, summary);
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
  const status = document.querySelector<HTMLParagraphElement>("#settings-status")!;

  document.querySelector<HTMLButtonElement>("#settings-btn")?.addEventListener("click", async () => {
    const settings = await invoke<{ proxy_url: string }>("get_settings");
    input.value = settings.proxy_url;
    status.textContent = "";
    modal.hidden = false;
  });

  document.querySelector<HTMLButtonElement>("#settings-cancel")?.addEventListener("click", () => {
    modal.hidden = true;
  });

  document.querySelector<HTMLButtonElement>("#settings-save")?.addEventListener("click", async () => {
    try {
      await invoke("save_settings", { settings: { proxy_url: input.value.trim() } });
      status.classList.remove("error");
      status.textContent = "Saved.";
      modal.hidden = true;
      toast("Proxy URL saved.");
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

  bindSettings();
}

window.addEventListener("DOMContentLoaded", () => {
  bindEvents();
  void ensureConfig().then(() => refreshTracked());
  window.setInterval(() => void pollTracked(), 60_000);
});
