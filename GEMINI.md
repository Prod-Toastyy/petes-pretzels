# Pete's Pretzels — Project Map (`GEMINI.md`)

**Pete's Pretzels** is a static, no-build, vanilla HTML/CSS/JavaScript incremental/idle browser game and PWA, a `toastyy.art` game (`pretzels.toastyy.art`). All scripts run in the global browser scope via `<script defer>` (no bundler, no ES modules, no `package.json`). Current `GAME_VERSION` in `state.js`: **`BETA.14`**.

> **Doc status:** Verified against the codebase.

External runtime dependencies (`index.html`):
- Google Fonts: `JetBrains Mono` (400, 600, 700) and `Lora` (600)
- Supabase JS UMD client: `https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.js`

**Supabase:** project `Pete's Pretzels` (ref **`eefwqgonvdcvtghnaacr`**). **Shared with Fly Fishing** (`fly-fishing-main/supabase.js` points to the same project), so one auth account works across both games! This makes cross-game account unlocks directly buildable on the same `auth.users` IDs.

---

## 1. File Structure

```text
petes-pretzels-main/
├── index.html          # Intro screen, modals, unified top menu bar, header, 4 game rows, mobile bar, toast, "a toastyy.art game" footer/intro branding
├── style.css           # All styling, mobile layout (<=768px), animations, all 14 CSS-variable themes
├── manifest.json       # PWA manifest
├── toastyy-fx.js       # Shared (identical across all 3 repos): top menu bar, 27-theme engine, FX canvas/CRT, shared theme plumbing
├── music-deck.js       # Shared self-contained music deck: Ambient + Toastyy Beats modes via one `#toast-audio`
├── ascii.js            # 12 header mascots (AsciiGallery) + 7x5 evolving module ASCII stages
├── supabase.js         # CloudSave: Supabase Auth + `player_saves` cloud sync, keepalive exit flush
├── state.js            # GameState, DEFAULT_STATE, CONTINENTS (7), RECIPES (10), localStorage, offline simulation (`GAME_VERSION = "BETA.14"`)
├── news-data.js        # NEWS_RANDOM (100), NEWS_MILESTONES (23), NEWS_ACHIEVEMENTS (28), NEWS_CONFIG
├── news.js             # NewsSystem headline popup inside `#console-box`
├── achievements.js     # ACHIEVEMENTS_LIST (28), AchievementManager, ASCII globe, Supabase `shop_leaderboard`
├── main.js             # Game loop, economy, 59 R&D Projects, mini-games, SoundSystem (SFX + deck hooks), themes, DOM cache, input
├── icon-192.png, icon-512.png, pretzel.png (unreferenced)
└── music/              # 29 MP3s (11 ambient incl. legacy `galactic-spacetrip.mp3` + 17 Toastyy Beats + extras)
```

---

## 2. Scripts & Load Order (`index.html`)

`<head>`: Supabase UMD (`@supabase/supabase-js@2.45.4`).
`<body>`: `toastyy-fx.js` → `music-deck.js` → `ascii.js` → `supabase.js` → `state.js` → `news-data.js` → `news.js` → `achievements.js` → `main.js`.

Key facts:
- `state.js`: `GAME_VERSION = "BETA.14"`, `SAVE_KEY = "petes_pretzels_save_v5"`, `MAX_OFFLINE_SECONDS` 86,400 (24h), `CONTINENTS` (7), `RECIPES` (10); offline catch-up in `applySaveObject()` (up to 720 `simulateEconomyStep` calls if elapsed > 5s).
- `supabase.js`: `CloudSave` with throttled `queuePush()` (20s) and `keepalive` `flushOnExit()`.
- `main.js`: entrypoint `DOMContentLoaded` → `init()` → `requestAnimationFrame(gameLoop)`; module tier math `10/25/50/100` owned → `1.5x/2x/3x/5x`; Ballistic Dough Tester and ASCII Plinko mini-games.

---

## 3. Audio & Themes

### Audio
- **Unified top menu bar player (`music-deck.js`):** **Ambient** mode + **Toastyy Beats** mode through one `#toast-audio`. Continent auto-shift of ambient track and bass-reactive ASCII stage are preserved. iOS GainNode / `audio.muted` fix included.
- **Bakery Options audio section:** simplified (music controls live in the top bar).
- **SFX:** synthesized with Web Audio oscillators (`bake`, `buy`, `tier`, `achievement`, `prestige`); no SFX files.
- Ambient tracks by continent unlock: `painted_sky` (0), `luminous_canopy` (1), `patterns_on_the_pane` (2), `midnight_pines` (3), `the_only_creed` (4), `jazzy` (5), `minecraft` (6), `binaural-deep-space`/`chill`/`vibes` (7). `galactic-spacetrip.mp3` is legacy (saves migrate to `painted_sky.mp3`).
- Planned (TODO): all ambient tracks unlocked from the start; remove the auto-change checkbox; auto-switch to the area's signature track on expansion; manual switching always allowed.

### Themes (14, all in `style.css` + `THEMES_CATALOG` in `main.js`; saved in `petes_pretzels_theme`)
`espresso` (default), `computer-green`, `light-mode`, `terminal`, `copper` (starters); `emerald` (S. America), `indigo` (Europe), `sahara` (Africa), `cyber` (Asia, bass-reactive CRT), `coral` (Oceania), `glacial` (Antarctica); `gold-solid` (conquer final world, bass-reactive), `diamond-sparkly` (full run in ≤ 1h), `rgb-rainbow` (all 28 achievements).

---

## 4. Architecture Notes

- **Game loop:** `dt` clamped to `[0.001, 0.25]`; `recordRunProgress` → `simulateEconomyStep` → `tickBuffs`/`flushCashFlow` → mini-games → globe/news → `render()`.
- **DOM optimization:** `getEl()` cache (`domCache`), `setText()` via `lastTextCache`, R&D cards rebuild only on unlocked-ID change.
- **UI rows:** Production, Supply Chain (R&D unlock), Delivery (R&D unlock), R&D/Projects (incl. Dough Tester and Plinko). Collapse state in `petes_pretzels_collapsed_sections_v1`.
- **Conquest:** dominance = 35% pretzels, 35% cash, 15% R&D, 15% supply chain; expansion resets regional state, grants Golden Pretzels (+25% cash each), auto-shifts theme/music.

### Persistence
- `localStorage`: `petes_pretzels_save_v5`, `petes_pretzels_high_scores_v2`, `petes_pretzels_theme`, `petes_pretzels_collapsed_sections_v1`, `toastyy_music_deck_v2`, `petes_pretzels_cloud_auth_v1`, `petes_pretzels_leaderboard_auth_v1`.
- **Supabase tables (project `eefwqgonvdcvtghnaacr`):** `player_saves` (`user_id`, `player_name`, `save_data`, `updated_at`); `shop_leaderboard` (`user_id`, `shop_key`, `shop_name`, `pretzels_all_runs`, `completed_full_run`, `best_win_seconds`, `game_version`, `updated_at`). Leaderboard stays shared across versions.

## 5. Open TODOs touching this repo
- Universal unlockable themes shared across all 3 sites; port shooting-star / PS3-wave FX.
- Cross-game unlock plumbing (shares Supabase project `eefwqgonvdcvtghnaacr` with Fly Fishing).
- Mobile audit + performance (music FX lag on phones); collapse top-bar player into a dropdown on mobile.
- More aggressive bass-peak reactivity; add a Bitcrush FX to the rack.
