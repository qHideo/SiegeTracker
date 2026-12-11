use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;

use serde::{de::DeserializeOwned, Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, State, WebviewWindow};
use tauri_plugin_global_shortcut::{
  Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState,
};
use tauri_plugin_notification::NotificationExt;

const DEFAULT_PROXY: &str = "http://172.255.203.137:19325";

#[derive(Serialize, Deserialize, Clone)]
struct Settings {
    proxy_url: String,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            proxy_url: DEFAULT_PROXY.to_string(),
        }
    }
}

#[derive(Serialize, Deserialize, Clone)]
struct OverlaySettings {
  self_platform: String,
  self_username: String,
}

impl Default for OverlaySettings {
  fn default() -> Self {
    Self {
      self_platform: "pc".to_string(),
      self_username: String::new(),
    }
  }
}

#[derive(Serialize, Deserialize, Clone)]
struct Tracked {
    profile_id: String,
    platform: String,
    username: String,
    last_match_id: Option<String>,
}

#[derive(Serialize, Deserialize, Default)]
struct TrackedFile {
    players: Vec<Tracked>,
}

#[derive(Serialize)]
struct MatchNotice {
    profile_id: String,
    username: String,
    match_id: String,
    map: String,
    mode: String,
    outcome: String,
    kills: i64,
    deaths: i64,
    scores: Vec<i64>,
    ended_at: String,
}

struct AppState {
    client: reqwest::Client,
    settings: Mutex<Settings>,
    overlay: Mutex<OverlaySettings>,
    tracked: Mutex<Vec<Tracked>>,
    data_dir: PathBuf,
}

fn read_json<T: DeserializeOwned>(path: &Path) -> Option<T> {
    let text = fs::read_to_string(path).ok()?;
    serde_json::from_str(&text).ok()
}

fn write_json<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
    let text = serde_json::to_string_pretty(value).map_err(|error| error.to_string())?;
    fs::write(path, text).map_err(|error| error.to_string())
}

async fn proxy_get(state: &AppState, path: &str) -> Result<Value, String> {
    let base = state
        .settings
        .lock()
        .map_err(|_| "settings lock poisoned".to_string())?
        .proxy_url
        .trim_end_matches('/')
        .to_string();
    let url = format!("{base}{path}");

    let response = state
        .client
        .get(&url)
        .send()
        .await
        .map_err(|error| format!("Could not reach the tracker API: {error}"))?;

    let status = response.status();
    let text = response
        .text()
        .await
        .map_err(|error| format!("Could not read the response: {error}"))?;

    if !status.is_success() {
        let detail = serde_json::from_str::<Value>(&text)
            .ok()
            .and_then(|body| {
                body.get("message")
                    .and_then(Value::as_str)
                    .map(str::to_string)
            })
            .unwrap_or_else(|| text.chars().take(200).collect());
        return Err(format!("stats.cc: {detail}"));
    }

    serde_json::from_str(&text).map_err(|error| format!("Invalid JSON from the API: {error}"))
}

#[tauri::command]
fn get_settings(state: State<'_, AppState>) -> Result<Settings, String> {
    Ok(state
        .settings
        .lock()
        .map_err(|_| "settings lock poisoned".to_string())?
        .clone())
}

#[tauri::command]
fn save_settings(state: State<'_, AppState>, settings: Settings) -> Result<(), String> {
    let url = settings.proxy_url.trim();
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return Err("The proxy URL must start with http:// or https://".to_string());
    }
    let normalized = Settings {
        proxy_url: url.trim_end_matches('/').to_string(),
    };
    write_json(&state.data_dir.join("settings.json"), &normalized)?;
    *state
        .settings
        .lock()
        .map_err(|_| "settings lock poisoned".to_string())? = normalized;
    Ok(())
}

/* ---- Overlay ---- */

static OVERLAY_VISIBLE: AtomicBool = AtomicBool::new(false);

#[tauri::command]
fn get_overlay_settings(state: State<'_, AppState>) -> Result<OverlaySettings, String> {
    Ok(state
        .overlay
        .lock()
        .map_err(|_| "overlay settings lock poisoned".to_string())?
        .clone())
}

#[tauri::command]
fn save_overlay_settings(
    state: State<'_, AppState>,
    settings: OverlaySettings,
) -> Result<(), String> {
    let platform = settings.self_platform.trim().to_lowercase();
    if !matches!(platform.as_str(), "pc" | "playstation" | "xbox") {
        return Err("The platform must be pc, playstation or xbox".to_string());
    }
    let normalized = OverlaySettings {
        self_platform: platform,
        self_username: settings.self_username.trim().to_string(),
    };
    write_json(&state.data_dir.join("overlay.json"), &normalized)?;
    *state
        .overlay
        .lock()
        .map_err(|_| "overlay settings lock poisoned".to_string())? = normalized;
    Ok(())
}

fn position_overlay(window: &WebviewWindow) {
    let Ok(Some(monitor)) = window.current_monitor() else {
        return;
    };
    let Ok(size) = window.outer_size() else {
        return;
    };
    let origin = monitor.position();
    let extent = monitor.size();
    let margin = 24i32;
    let x = origin.x + extent.width as i32 - size.width as i32 - margin;
    let y = origin.y + margin;
    let _ = window.set_position(PhysicalPosition::new(x, y));
}

fn apply_overlay_visibility(window: &WebviewWindow, visible: bool) {
    let _ = if visible { window.show() } else { window.hide() };
}

fn set_overlay_visible(app: &AppHandle, visible: bool) {
    let Some(window) = app.get_webview_window("overlay") else {
        return;
    };
    if visible {
        position_overlay(&window);
        let _ = window.set_ignore_cursor_events(true);
    }
    apply_overlay_visibility(&window, visible);
    OVERLAY_VISIBLE.store(visible, Ordering::Relaxed);
    if visible {
        let _ = app.emit("overlay-shown", ());
    }
}

fn toggle_overlay_window(app: &AppHandle) {
    let visible = OVERLAY_VISIBLE.load(Ordering::Relaxed);
    set_overlay_visible(app, !visible);
}

#[tauri::command]
fn toggle_overlay(app: AppHandle) {
    toggle_overlay_window(&app);
}

#[tauri::command]
fn overlay_is_visible() -> bool {
    OVERLAY_VISIBLE.load(Ordering::Relaxed)
}

async fn search_profile_inner(
    state: &AppState,
    platform: &str,
    username: &str,
) -> Result<Value, String> {
    let path = format!(
        "/api/profile/{}/{}",
        urlencoding::encode(platform),
        urlencoding::encode(username)
    );
    proxy_get(state, &path).await
}

#[tauri::command]
async fn search_profile(
    state: State<'_, AppState>,
    platform: String,
    username: String,
) -> Result<Value, String> {
    search_profile_inner(&state, &platform, &username).await
}

async fn get_matches_inner(
    state: &AppState,
    profile_id: &str,
    limit: u8,
) -> Result<Value, String> {
    let path = format!(
        "/api/profile/{}/matches?limit={}",
        urlencoding::encode(profile_id),
        limit.clamp(1, 20)
    );
    proxy_get(state, &path).await
}

#[tauri::command]
async fn get_profile(state: State<'_, AppState>, profile_id: String) -> Result<Value, String> {
    let path = format!(
        "/api/profile/{}",
        urlencoding::encode(&profile_id)
    );
    proxy_get(&state, &path).await
}

#[tauri::command]
async fn get_matches(
    state: State<'_, AppState>,
    profile_id: String,
    limit: u8,
) -> Result<Value, String> {
    get_matches_inner(&state, &profile_id, limit).await
}

#[tauri::command]
async fn get_operators(state: State<'_, AppState>, profile_id: String) -> Result<Value, String> {
    let path = format!(
        "/api/profile/{}/operators",
        urlencoding::encode(&profile_id)
    );
    proxy_get(&state, &path).await
}

#[tauri::command]
async fn get_sessions(
    state: State<'_, AppState>,
    profile_id: String,
    playlist: String,
) -> Result<Value, String> {
    let path = format!(
        "/api/profile/{}/sessions?playlist={}",
        urlencoding::encode(&profile_id),
        urlencoding::encode(&playlist)
    );
    proxy_get(&state, &path).await
}

#[tauri::command]
async fn get_summary(
    state: State<'_, AppState>,
    profile_id: String,
    start_date: String,
    end_date: String,
    playlist: String,
) -> Result<Value, String> {
    let path = format!(
        "/api/profile/{}/summary?playlist={}&start_date={}&end_date={}",
        urlencoding::encode(&profile_id),
        urlencoding::encode(&playlist),
        urlencoding::encode(&start_date),
        urlencoding::encode(&end_date)
    );
    proxy_get(&state, &path).await
}

#[tauri::command]
async fn get_match(state: State<'_, AppState>, match_id: String) -> Result<Value, String> {
    let path = format!("/api/match/{}", urlencoding::encode(&match_id));
    proxy_get(&state, &path).await
}

#[tauri::command]
async fn compare_profiles(
    state: State<'_, AppState>,
    platform: String,
    a: String,
    b: String,
) -> Result<Value, String> {
    let path = format!(
        "/api/compare?platform={}&a={}&b={}",
        urlencoding::encode(&platform),
        urlencoding::encode(&a),
        urlencoding::encode(&b)
    );
    proxy_get(&state, &path).await
}

#[tauri::command]
async fn get_leaderboard(
    state: State<'_, AppState>,
    stat: String,
    platform: String,
) -> Result<Value, String> {
    let path = format!(
        "/api/leaderboard?stat={}&platform={}",
        urlencoding::encode(&stat),
        urlencoding::encode(&platform)
    );
    proxy_get(&state, &path).await
}

#[tauri::command]
async fn get_config(state: State<'_, AppState>) -> Result<Value, String> {
    proxy_get(&state, "/api/config").await
}

fn list_tracked_inner(state: &AppState) -> Result<Vec<Tracked>, String> {
    Ok(state
        .tracked
        .lock()
        .map_err(|_| "tracked lock poisoned".to_string())?
        .clone())
}

#[tauri::command]
fn list_tracked(state: State<'_, AppState>) -> Result<Vec<Tracked>, String> {
    list_tracked_inner(&state)
}

fn persist_tracked(state: &AppState, tracked: &[Tracked]) -> Result<(), String> {
    write_json(
        &state.data_dir.join("tracked.json"),
        &TrackedFile {
            players: tracked.to_vec(),
        },
    )
}

#[tauri::command]
async fn track_player(
    state: State<'_, AppState>,
    platform: String,
    username: String,
) -> Result<Vec<Tracked>, String> {
    let profile = search_profile_inner(&state, &platform, &username).await?;
    let profile_id = profile
        .get("id")
        .and_then(Value::as_str)
        .ok_or_else(|| "The profile response had no id".to_string())?
        .to_string();
    let name = profile
        .get("username")
        .and_then(Value::as_str)
        .unwrap_or(&username)
        .to_string();

    let already_tracked = state
        .tracked
        .lock()
        .map_err(|_| "tracked lock poisoned".to_string())?
        .iter()
        .any(|player| player.profile_id == profile_id);

    if !already_tracked {
        let last_match_id = get_matches_inner(&state, &profile_id, 1)
            .await
            .ok()
            .and_then(|matches| {
                matches
                    .as_array()
                    .and_then(|items| items.first())
                    .and_then(|item| item.get("id"))
                    .and_then(Value::as_str)
                    .map(str::to_string)
            });

        let mut tracked = state
            .tracked
            .lock()
            .map_err(|_| "tracked lock poisoned".to_string())?;
        tracked.push(Tracked {
            profile_id,
            platform,
            username: name,
            last_match_id,
        });
        persist_tracked(&state, &tracked)?;
    }

    list_tracked_inner(&state)
}

#[tauri::command]
fn untrack_player(state: State<'_, AppState>, profile_id: String) -> Result<Vec<Tracked>, String> {
    let mut tracked = state
        .tracked
        .lock()
        .map_err(|_| "tracked lock poisoned".to_string())?;
    tracked.retain(|player| player.profile_id != profile_id);
    persist_tracked(&state, &tracked)?;
    Ok(tracked.clone())
}

#[tauri::command]
async fn poll_tracked(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Vec<MatchNotice>, String> {
    let snapshot = state
        .tracked
        .lock()
        .map_err(|_| "tracked lock poisoned".to_string())?
        .clone();

    let mut notices = Vec::new();

    for player in snapshot {
        let Ok(matches) = get_matches_inner(&state, &player.profile_id, 1).await else {
            continue;
        };
        let Some(match_item) = matches.as_array().and_then(|items| items.first()) else {
            continue;
        };
        let Some(match_id) = match_item.get("id").and_then(Value::as_str) else {
            continue;
        };
        if player.last_match_id.as_deref() == Some(match_id) {
            continue;
        }

        let summary = match_item.get("player_summary");
        let map = match_item
            .get("map")
            .and_then(Value::as_str)
            .unwrap_or("unknown map")
            .to_string();
        let mode = match_item
            .get("mode")
            .and_then(Value::as_str)
            .unwrap_or("unknown mode")
            .to_string();
        let outcome = summary
            .and_then(|value| value.get("outcome"))
            .and_then(Value::as_str)
            .unwrap_or("played")
            .to_string();
        let kills = summary
            .and_then(|value| value.get("kills"))
            .and_then(Value::as_i64)
            .unwrap_or(0);
        let deaths = summary
            .and_then(|value| value.get("deaths"))
            .and_then(Value::as_i64)
            .unwrap_or(0);
        let scores = match_item
            .get("scores")
            .and_then(Value::as_array)
            .map(|values| values.iter().filter_map(Value::as_i64).collect())
            .unwrap_or_default();
        let ended_at = match_item
            .get("ended_at")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_string();

        // Only notify when there is a previous match to compare against; the
        // first poll after tracking seeds the id.
        if player.last_match_id.is_some() {
            let body = format!(
                "{} — {} ({}, {}/{})",
                map, outcome, mode, kills, deaths
            );
            let _ = app
                .notification()
                .builder()
                .title(format!("{} finished a match", player.username))
                .body(body)
                .show();

            notices.push(MatchNotice {
                profile_id: player.profile_id.clone(),
                username: player.username.clone(),
                match_id: match_id.to_string(),
                map,
                mode,
                outcome,
                kills,
                deaths,
                scores,
                ended_at,
            });
        }

        let mut tracked = state
            .tracked
            .lock()
            .map_err(|_| "tracked lock poisoned".to_string())?;
        if let Some(entry) = tracked
            .iter_mut()
            .find(|entry| entry.profile_id == player.profile_id)
        {
            entry.last_match_id = Some(match_id.to_string());
        }
        persist_tracked(&state, &tracked)?;
    }

    Ok(notices)
}

#[tauri::command]
fn open_statscc(app: AppHandle) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    app.opener()
        .open_url("https://stats.cc", None::<&str>)
        .map_err(|error| error.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state == ShortcutState::Pressed {
                        toggle_overlay_window(app);
                    }
                })
                .build(),
        )
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            fs::create_dir_all(&data_dir)?;

            let settings = read_json::<Settings>(&data_dir.join("settings.json"))
                .unwrap_or_default();
            let overlay = read_json::<OverlaySettings>(&data_dir.join("overlay.json"))
                .unwrap_or_default();
            let tracked = read_json::<TrackedFile>(&data_dir.join("tracked.json"))
                .map(|file| file.players)
                .unwrap_or_default();

            let client = reqwest::Client::builder()
                .timeout(Duration::from_secs(25))
                .user_agent("SiegeTracker/0.1")
                .build()?;

            app.manage(AppState {
                client,
                settings: Mutex::new(settings),
                overlay: Mutex::new(overlay),
                tracked: Mutex::new(tracked),
                data_dir,
            });

            let shortcut =
                Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::KeyS);
            if let Err(error) = app.global_shortcut().register(shortcut) {
                eprintln!("Could not register the overlay shortcut: {error}");
            }

            if let Some(window) = app.get_webview_window("overlay") {
                let _ = window.set_ignore_cursor_events(true);
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_settings,
            save_settings,
            get_overlay_settings,
            save_overlay_settings,
            toggle_overlay,
            overlay_is_visible,
            search_profile,
            get_profile,
            get_matches,
            get_operators,
            get_sessions,
            get_summary,
            get_match,
            compare_profiles,
            get_leaderboard,
            get_config,
            list_tracked,
            track_player,
            untrack_player,
            poll_tracked,
            open_statscc
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
