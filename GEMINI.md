# Pete's Pretzels — Project Map (`GEMINI.md`)

**Pete's Pretzels** (`BETA.14`) is a static, no-build, vanilla HTML/CSS/JavaScript incremental/idle browser game and PWA. All scripts run in the global browser scope via `<script defer>` (no bundler, no ES modules, no `package.json`).

External runtime dependencies loaded in `index.html`:
- Google Fonts: `JetBrains Mono` (400, 600, 700) and `Lora` (600)
- Supabase JS UMD client: `https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js`

---

## 1. File Structure

```text
petes-pretzels-main/
├── index.html              # Single-page markup: intro screen, 5 modals, top bar, header, 4 game rows, mobile bar, toast
├── style.css               # All styling, responsive mobile layout (<=768px), animations, and all 14 CSS variable themes
├── manifest.json           # PWA manifest ("Pete's Pretzels" / "Pretzels", standalone, theme #e89f48, bg #181412)
├── ascii.js                # 12 selectable header mascots (AsciiGallery) + 7x5 evolving module ASCII stages (ModuleAsciiStages)
├── supabase.js             # CloudSave singleton: Supabase Auth + player_saves cloud sync & keepalive exit flush
├── state.js                # GameState, DEFAULT_STATE, CONTINENTS (7), RECIPES (10), localStorage & offline simulation
├── news-data.js            # News popup content: NEWS_RANDOM (100), NEWS_MILESTONES (23), NEWS_ACHIEVEMENTS (28), NEWS_CONFIG
├── news.js                 # NewsSystem: non-blocking queued/marquee headline popup inside #console-box
├── achievements.js         # ACHIEVEMENTS_LIST (28), AchievementManager, ASCII spinning globe, Supabase shop_leaderboard
├── main.js                 # Core game loop, economy, 59 R&D Projects, mini-games, SoundSystem, themes, DOM cache & input
├── icon-192.png            # Favicon, apple-touch-icon, PWA icon (192x192), fallback tab icon
├── icon-512.png            # PWA icon (512x512) referenced in manifest.json
├── pretzel.png             # Image asset in root (currently unreferenced by HTML/CSS/JS/JSON)
└── music/                  # 11 MP3 tracks (10 active in MUSIC_TRACKS + 1 legacy file)
    ├── painted_sky.mp3
    ├── luminous_canopy.mp3
    ├── patterns_on_the_pane.mp3
    ├── midnight_pines.mp3
    ├── the_only_creed.mp3
    ├── jazzy.mp3
    ├── minecraft.mp3
    ├── binaural-deep-space.mp3
    ├── chill.mp3
    ├── vibes.mp3
    └── galactic-spacetrip.mp3
```

---

## 2. Scripts & Load Order

Loaded at the bottom of `index.html` in this exact `<script defer>` order (shared global namespace):

1. **`ascii.js`**
   - `AsciiGallery`: 12 multi-line ASCII art options shown in the startup setup picker (`#ascii-picker-grid`) and header (`#ascii-stage`).
   - `ModuleAsciiStages`: 5-stage evolving ASCII art (`0` Base through `4` Tier IV Gold) for 7 modules: `marketing`, `extruder`, `saltMine`, `wheatFarm`, `refinery`, `truck`, `drone`.
2. **`supabase.js`**
   - Defines `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `AUTH_STORAGE_KEY`, `CLOUD_PUSH_MIN_INTERVAL_MS` (20s), and `CloudSave`.
   - Manages Supabase Auth (`signUp`, `signIn`, `signOut`, `getSessionUser`, `refreshActiveSession`) and `player_saves` table reads/upserts, including a throttled `queuePush()` and `fetch(..., { keepalive: true })` in `flushOnExit()`.
3. **`state.js`**
   - Defines `GAME_VERSION` (`"BETA.14"`), `SAVE_KEY`, `HIGH_SCORES_KEY`, `MAX_OFFLINE_SECONDS` (86,400s / 24h), `CONTINENTS` (7 territories), `RECIPES` (10 menu items), `DEFAULT_HIGH_SCORES`, `DEFAULT_STATE`, and `GameState`.
   - Handles continent expansion (`expandToNextContinent`), prestige resets (`prestigeRestartRun`), full resets (`reset`), persistent high-score merging (`syncPersistentHighScores`), save serialization (`getSnapshot`, `save`, `saveOnExit`, `load`), and offline catch-up in `applySaveObject()` (calls `simulateEconomyStep` in up to 720 steps if elapsed > 5s).
4. **`news-data.js`**
   - Pure data globals: `NEWS_RANDOM` (100 entries; later entries gated by `minContinent`), `NEWS_MILESTONES` (23 triggers across `funds`, `pretzels`, `continent`), `NEWS_ACHIEVEMENTS` (28 custom headlines keyed by achievement ID), and `NEWS_CONFIG` (`randomMinMs: 150000`, `randomMaxMs: 300000`, `cooldownMs: 45000`, `displayMs: 6500`, `maxQueue: 4`).
5. **`news.js`**
   - `NewsSystem`: Manages a bounded headline queue, checks `NEWS_MILESTONES` against `GameState`, reacts to `onAchievement(ach)`, ticks random headline timers, and toggles `#console-box.news-active` / `#news-popup` with dynamic CSS marquee overflow scrolling.
6. **`achievements.js`**
   - `ACHIEVEMENTS_LIST` (28 milestones; each grants +1% income) and `AchievementManager` (unlock checks, toast queue `#achievement-toast` + spark particles, dominance % calculation, Trophy Room modal rendering).
   - `GLOBE_MAP` & `renderSpinningGlobe()`: 11x30 ASCII Earth projection colored by conquered (`#`), active (`@`), and rival (`%`) continents.
   - Live leaderboard against Supabase `shop_leaderboard` (`pushLeaderboardRow`, `syncAndFetchLeaderboard`, `renderLeaderboard`) with 3 modes: `pretzels`, `domination`, and `gold`.
7. **`main.js`**
   - Entrypoint (`DOMContentLoaded` -> `init()`) and `requestAnimationFrame(gameLoop)`.
   - Contains `SoundSystem`, theme catalog/switching, 59 `Projects` definitions, economy simulation (`simulateEconomyStep`), module tier math (`10 / 25 / 50 / 100` owned -> `1.5x / 2x / 3x / 5x`), Ballistic Dough Tester & ASCII Plinko mini-games, DOM caching (`domCache`, `lastTextCache`), starfield/shooting-star/click-pop/confetti visual effects, and all UI/keyboard/hold-button bindings.

---

## 3. Audio & Theme Files

### Audio (`music/` + `SoundSystem` in `main.js`)
- **BGM**: Single looping `HTMLAudioElement` (`music/<file>`) routed into Web Audio API (`AudioContext` -> `MediaElementAudioSourceNode` -> `AnalyserNode` -> optional `GainNode` if `audio.volume` is read-only -> `destination`). Pauses automatically on `visibilitychange` when tab is hidden; arms gesture autostart if music is enabled on load.
- **SFX**: Synthesized via Web Audio oscillators (`SoundSystem.playTone` / `playSfx`) for `bake`, `buy`, `tier`, `achievement`, and `prestige` (no external SFX files).
- **Preferences**: Persisted in `localStorage` under `petes_pretzels_audio_v1` (plus `musicAutoShiftOnContinent` and `musicTrack` in `GameState`).

| File (`music/`) | Jukebox Label (`MUSIC_TRACKS`) | Unlock Continent Index | Notes |
| :--- | :--- | :---: | :--- |
| `painted_sky.mp3` | Beneath a Painted Sky | `0` (North America) | Default track |
| `luminous_canopy.mp3` | Under the Luminous Canopy | `1` (South America) | |
| `patterns_on_the_pane.mp3` | Patterns on the Pane | `2` (Europe) | |
| `midnight_pines.mp3` | Midnight Under the Pines | `3` (Africa) | |
| `the_only_creed.mp3` | The Only Creed | `4` (Asia) | |
| `jazzy.mp3` | Jazzy | `5` (Oceania) | |
| `minecraft.mp3` | Minecraft | `6` (Antarctica) | |
| `binaural-deep-space.mp3` | Binaural Deep Space | `7` (Post-Earth) | |
| `chill.mp3` | Chill | `7` (Post-Earth) | |
| `vibes.mp3` | Vybez | `7` (Post-Earth) | |
| `galactic-spacetrip.mp3` | *(Not in `MUSIC_TRACKS`)* | — | Legacy file; `state.js` migrates saves using it to `painted_sky.mp3` |

### Themes (`style.css` + `THEMES_CATALOG` in `main.js`)
There are **no separate theme files**. All 14 themes are defined via CSS custom properties in `style.css` (`:root` for default `espresso`, plus 13 `body.theme-<id>` classes) and managed in `main.js` (`THEMES_CATALOG`, `CONTINENT_THEME_MAP`, `ALL_THEME_CLASSES`, `applyTheme()`). Saved in `localStorage` under `petes_pretzels_theme`.

| Theme ID (`style.css` selector) | Display Name | Unlock Requirement | Special Styling |
| :--- | :--- | :--- | :--- |
| `espresso` (`:root`) | Warm Espresso (Default) | Starter (`minContinent: 0`) | Auto-applied on Continent 0 |
| `computer-green` (`body.theme-computer-green`) | Computer Green | Starter | |
| `light-mode` (`body.theme-light-mode`) | Light Mode | Starter | `colorScheme: "light"`, muted starfield & light CRT scanlines |
| `terminal` (`body.theme-terminal`) | Midnight Terminal | Starter | |
| `copper` (`body.theme-copper`) | Bavarian Copper | Starter | |
| `emerald` (`body.theme-emerald`) | Amazon Emerald | Reach South America (`1`) | Auto-applied on Continent 1 |
| `indigo` (`body.theme-indigo`) | Royal Lye Indigo | Reach Europe (`2`) | Auto-applied on Continent 2 |
| `sahara` (`body.theme-sahara`) | Sahara Gold | Reach Africa (`3`) | Auto-applied on Continent 3 |
| `cyber` (`body.theme-cyber`) | Neon Tokyo Cyber | Reach Asia (`4`) | Auto-applied on Continent 4; bass-reactive CRT `#ascii-stage` |
| `coral` (`body.theme-coral`) | Coral Reef Teal | Reach Oceania (`5`) | Auto-applied on Continent 5 |
| `glacial` (`body.theme-glacial`) | Glacial Cryo Frost | Reach Antarctica (`6`) | Auto-applied on Continent 6 |
| `gold-solid` (`body.theme-gold-solid`) | Solid Gold UI | Conquer Final World (`7` / `goldUiUnlocked`) | Bass-reactive CRT `#ascii-stage` |
| `diamond-sparkly` (`body.theme-diamond-sparkly`) | Diamond Sparkly | Beat full 7-continent run in <= 1 hour | Shimmer/twinkle keyframe animations + sparkle backdrop |
| `rgb-rainbow` (`body.theme-rgb-rainbow`) | Moving RGB Rainbow | Unlock all 28 achievements | Animated `rgbBorderSweep` border sweep |

---

## 4. Architecture

### Runtime & Rendering Flow
- **Bootstrap (`main.js` -> `init`)**: Binds audio & DOM controls, creates starfield backdrop (`#bakery-starfield`), starts timers (60s shooting-star roll, 5s auto-save + leaderboard sync), attaches exit-save hooks (`visibilitychange`, `pagehide`, `beforeunload`), loads local save + runs offline simulation, initializes `CloudSave` (loading cloud save if newer/higher lifetime pretzels), and starts `requestAnimationFrame(gameLoop)`.
- **Frame Tick (`gameLoop`)**: Clamps `dt` to `[0.001, 0.25]`s. When `GameState.started`:
  1. `GameState.recordRunProgress(dt)` — tracks run/continent/total time and periodically syncs high scores every 10s.
  2. `simulateEconomyStep(dt)` — deducts supply chain payroll (pausing supply chain if funds fall short), mines salt/wheat, refines dough (`min(capacity, salt, wheat)`), runs auto-extruders, triggers auto-dough buyer & auto-pricer, updates demand, sells inventory up to `getEffectiveMaxDelivery() * (demand / 100)`, and records cash flow history (1.5s sliding window).
  3. `tickBuffs(dt)` & `flushCashFlow()`.
  4. Mini-games: updates Ballistic Dough Tester crosshair/targets/auto-shooters and steps ASCII Plinko.
  5. UI animations & news: spins ASCII globe (every 0.22s while `#achievements-modal` is open), runs `NewsSystem.tick(dt)`, then calls `render()`.
- **DOM Optimization**: `getEl()` caches DOM elements in `domCache`; `setText()` skips writes using `lastTextCache`; R&D cards (`renderProjects`) only rebuild innerHTML when the unlocked project ID list changes.

### Game Progression & Subsystems
- **UI Rows (`index.html`)**: 4 collapsible `<section class="row-panel">` containers (state persisted in `petes_pretzels_collapsed_sections_v1`):
  1. `#row-production`: Manual Bake (`[B]`), Dough stock/buyer + Auto-Buyer, Emergency Hand-Kneader (30 clicks = +1 lb when out of dough and broke), Pricing + Auto-Pricer, Marketing (`promoLevel`), Auto-Extruders.
  2. `#system-supply-chain` (R&D unlock): Rock Salt Mines, Winter Wheat Fields, Dough Refineries (buy/sell + per-second payroll + global Operations ON/OFF toggle).
  3. `#system-delivery` (R&D unlock): Delivery Trucks (`#panel-trucks`) and Pretzel Drones (`#panel-drones`), buy/sell supported.
  4. `#panel-projects` (R&D): Ballistic Dough Tester (`#panel-minigame`, `[Space]` or click track, 1–5 targets, buy/sell auto-shooters), ASCII Pretzel Plinko (`#panel-plinko`, `[E]`, 50 inventory cost -> Burnt / Dough / 30s 2x Cash Golden Rush), and dynamic cards for 59 `Projects`.
- **Modals & Overlays**: `#title-intro-screen`, `#setup-modal` (shop name + ASCII picker), `#achievements-modal` (Trophy Room, Run Stats, Conquest & Globe, Leaderboard, Achievements), `#restart-modal` (Bakery Options: Cloud Save, Jukebox/Audio, Theme selector, Prestige/Full Wipe), `#confirm-action-modal`, `#ending-modal` (Pete Pretzel letter after Antarctica), `#mobile-bar` (`<=768px`), and `#achievement-toast`.
- **Conquest & Dominance**: Regional dominance (`AchievementManager.getDominancePercent`) is weighted 35% pretzels, 35% cash, 15% available R&D projects completed, 15% supply chain facilities (out of 30). Expanding across the 7 continents (`na` -> `an`, then infinite `Global Franchise +N` loops) scales facility base costs via `costScale`, resets regional state, awards permanent Golden Pretzels (`+25%` cash each), and auto-shifts continent theme/music.

### Persistence & Backend Keys
- **`localStorage` keys**:
  - `petes_pretzels_save_v5` — Current `GameState` JSON snapshot (`state.js`)
  - `petes_pretzels_high_scores_v2` — Persistent cross-run records (`state.js`)
  - `petes_pretzels_theme` — Selected theme ID (`main.js`)
  - `petes_pretzels_collapsed_sections_v1` — Collapse state for main rows + Trophy Room subpanels (`main.js`)
  - `petes_pretzels_audio_v1` — Music toggle, track, auto-shift, volumes, randomized continent track map (`main.js`)
  - `petes_pretzels_cloud_auth_v1` — Supabase auth session (`supabase.js`)
  - `petes_pretzels_leaderboard_auth_v1` — Anonymous Supabase leaderboard client key (`achievements.js`)
  - Legacy keys cleared on init/wipe: `petes_pretzels_supabase_session_v1`, `petes_pretzels_high_scores_v1`, `petes_pretzels_old_shops_v1`
- **Supabase tables**:
  - `player_saves` (`user_id`, `player_name`, `save_data`, `updated_at`) — Cloud save upsert/fetch (`supabase.js`)
  - `shop_leaderboard` (`user_id`, `shop_key`, `shop_name`, `pretzels_all_runs`, `completed_full_run`, `best_win_seconds`, `game_version`, `updated_at`) — Top 10 leaderboard fetch/update (`achievements.js`)
