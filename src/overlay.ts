import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

interface SlugEntry {
  display?: string;
  slug?: string;
}

interface Config {
  constants: { slugs: { current_season: string; ranked_bomb_mode: string } };
  ranks: Record<string, SlugEntry>;
  maps: Record<string, SlugEntry>;
  platforms: Record<string, SlugEntry>;
}

interface ModeRecord {
  matches: number;
  wins: number;
  losses: number;
  wr: number;
  kd: number;
}

interface RankRecord {
  rank: string;
  rank_points: number;
}

interface Profile {
  id: string;
  username: string;
  platform: string;
  level: number;
  hs: number;
  ranked_season_records?: Record<string, RankRecord>;
  season_mode_records?: Record<string, Record<string, ModeRecord>>;
}

interface MatchSummary {
  kills: number;
  deaths: number;
  outcome: string;
  team?: number;
}

interface Match {
  id: string;
  map: string;
  mode: string;
  ended_at: string;
  scores: number[];
  player_summary: MatchSummary;
}

interface Tracked {
  profile_id: string;
  platform: string;
  username: string;
}

interface OverlaySettings {
  self_platform: string;
  self_username: string;
}

interface SquadEntry {
  tracked: Tracked;
  profile: Profile | null;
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

function seasonKey(profile?: Profile): string {
  const configured = config?.constants.slugs.current_season;
  if (configured) return configured;
  return Object.keys(profile?.ranked_season_records ?? {})[0] ?? "";
}

function rankLabel(profile: Profile): string {
  const rank = profile.ranked_season_records?.[seasonKey(profile)];
  return rank ? label(config?.ranks, rank.rank) : "Unranked";
}

function rankPoints(profile: Profile): string {
  const rank = profile.ranked_season_records?.[seasonKey(profile)];
  return rank ? `${Math.round(rank.rank_points).toLocaleString("en-GB")} RP` : "No ranked record";
}

function modeRecord(profile: Profile): ModeRecord | undefined {
  const records = profile.season_mode_records?.[seasonKey(profile)];
  if (!records) return undefined;
  return records[config?.constants.slugs.ranked_bomb_mode ?? "ranked-bomb"];
}

function num(value: number | undefined, digits = 2): string {
  return typeof value === "number" && Number.isFinite(value) ? value.toFixed(digits) : "—";
}

function pct(value: number | undefined): string {
  return typeof value === "number" && Number.isFinite(value) ? `${value.toFixed(1)}%` : "—";
}

function fmtInt(value: number | undefined): string {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.round(value).toLocaleString("en-GB")
    : "—";
}

function matchTeamScore(match: Match): { own: number; other: number } {
  const own = match.player_summary.team === 1 ? (match.scores[1] ?? 0) : (match.scores[0] ?? 0);
  const other = match.player_summary.team === 1 ? (match.scores[0] ?? 0) : (match.scores[1] ?? 0);
  return { own, other };
}

function lastMatchLine(matches: Match[]): string {
  const match = matches[0];
  if (!match) return "";
  const summary = match.player_summary;
  const score = matchTeamScore(match);
  const outcome =
    summary.outcome === "win" ? "Win" : summary.outcome === "loss" ? "Loss" : "Abandon";
  const cls = summary.outcome === "win" ? "win" : summary.outcome === "loss" ? "loss" : "";
  return `<div class="ov-last">Last: <b>${esc(label(config?.maps, match.map))}</b> · <span class="${cls}">${outcome} ${score.own}–${score.other}</span> · ${summary.kills}/${summary.deaths}</div>`;
}

function renderSelf(profile: Profile | null, matches: Match[]): void {
  const element = document.querySelector<HTMLDivElement>("#ov-self")!;
  if (!profile) {
    element.innerHTML = `<div class="ov-empty">Set your platform and username in the main window's Settings to show your own rank here.</div>`;
    return;
  }

  const record = modeRecord(profile);
  const platform = label(config?.platforms, profile.platform);

  element.innerHTML = `
    <div class="ov-player-name">
      <strong>${esc(profile.username)}</strong>
      <span>${esc(platform)} · Lv ${fmtInt(profile.level)}</span>
    </div>
    <div class="ov-rank-line">
      <strong>${esc(rankLabel(profile))}</strong>
      <span>${esc(rankPoints(profile))}</span>
    </div>
    <div class="ov-stats">
      <span><b>${record ? fmtInt(record.matches) : "—"}</b>Matches</span>
      <span><b>${record ? pct(record.wr) : "—"}</b>Win rate</span>
      <span><b>${record ? num(record.kd) : "—"}</b>K/D</span>
    </div>
    ${lastMatchLine(matches)}`;
}

function squadRow(entry: SquadEntry): string {
  const { profile, tracked } = entry;
  if (!profile) {
    return `<div class="ov-row">
      <div class="ov-row-name"><strong>${esc(tracked.username)}</strong><small>${esc(tracked.platform)}</small></div>
      <div class="ov-row-rank">Not found</div>
      <div class="ov-row-figure">—<small>WR</small></div>
      <div class="ov-row-figure">—<small>K/D</small></div>
    </div>`;
  }
  const record = modeRecord(profile);
  return `<div class="ov-row">
    <div class="ov-row-name"><strong>${esc(profile.username)}</strong><small>${esc(label(config?.platforms, profile.platform))}</small></div>
    <div class="ov-row-rank">${esc(rankLabel(profile))}</div>
    <div class="ov-row-figure">${record ? pct(record.wr) : "—"}<small>WR</small></div>
    <div class="ov-row-figure">${record ? num(record.kd) : "—"}<small>K/D</small></div>
  </div>`;
}

function renderSquad(entries: SquadEntry[]): void {
  const element = document.querySelector<HTMLDivElement>("#ov-squad")!;
  const rows = entries.map(squadRow).join("");
  element.innerHTML = `
    <div class="ov-section-title">Squad <span>${entries.length} tracked</span></div>
    ${
      rows ||
      `<div class="ov-empty">Track players in the main window to fill the squad list. They refresh when this panel is shown.</div>`
    }`;
}

function setFooter(text: string, error = false): void {
  const element = document.querySelector<HTMLSpanElement>("#ov-updated")!;
  element.textContent = text;
  element.classList.toggle("error", error);
}

async function load(): Promise<void> {
  setFooter("Loading…");

  try {
    const [cfg, overlay, tracked] = await Promise.all([
      invoke<Config>("get_config").catch(() => null),
      invoke<OverlaySettings>("get_overlay_settings").catch(() => null),
      invoke<Tracked[]>("list_tracked").catch(() => []),
    ]);
    config = cfg;

    let self: Profile | null = null;
    let matches: Match[] = [];
    if (overlay?.self_username) {
      self = await invoke<Profile>("search_profile", {
        platform: overlay.self_platform,
        username: overlay.self_username,
      }).catch(() => null);
      if (self) {
        matches = await invoke<Match[]>("get_matches", {
          profileId: self.id,
          limit: 10,
        }).catch(() => []);
      }
    }

    const squad = tracked.filter((player) => player.profile_id !== self?.id).slice(0, 5);
    const squadProfiles = await Promise.all(
      squad.map((player) =>
        invoke<Profile>("get_profile", { profileId: player.profile_id }).catch(() => null),
      ),
    );

    renderSelf(self, matches);
    renderSquad(squad.map((trackedPlayer, index) => ({ tracked: trackedPlayer, profile: squadProfiles[index] ?? null })));
    setFooter(`Updated ${new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`);
  } catch (error) {
    setFooter(String(error), true);
  }
}

window.addEventListener("DOMContentLoaded", () => {
  void listen("overlay-shown", () => {
    void load();
  });

  void invoke<boolean>("overlay_is_visible")
    .then((visible) => {
      if (visible) void load();
    })
    .catch(() => {
      // The window is created after the app state is ready; leave the panel blank.
    });
});
