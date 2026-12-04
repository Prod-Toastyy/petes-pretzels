const SUPABASE_URL = "https://eefwqgonvdcvtghnaacr.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVlZndxZ29udmRjdnRnaG5hYWNyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUzMTkyNzAsImV4cCI6MjExMDg5NTI3MH0.xgaJykpiB8oeGUi1Gg1Bs_qaIn_zVurfm_Yr5ycjYps";
const SUPABASE_JS_SRC = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js";
const AUTH_STORAGE_KEY = "toastyy_auth_v1";
const LEGACY_AUTH_KEYS = [
  "petes_pretzels_cloud_auth_v1",
  "toastyy_home_auth_v1",
  "sb-eefwqgonvdcvtghnaacr-auth-token"
];
const LEGACY_SESSION_KEY = "petes_pretzels_supabase_session_v1";
const PROFILE_CACHE_KEY = "toastyy_profile_v1";
const USERNAME_PROMPT_DISMISSED_KEY = "toastyy_username_prompt_dismissed_v1";
const USERNAME_REGEX = /^[A-Za-z0-9][A-Za-z0-9_]{2,19}$/;
const RESERVED_USERNAMES = new Set([
  "admin", "administrator", "mod", "moderator", "staff", "system",
  "support", "root", "owner", "official", "guest", "anonymous",
  "null", "undefined", "unknown", "nobody", "everyone", "all"
]);
const CLOUD_PUSH_MIN_INTERVAL_MS = 20000;

function validateToastyyUsername(raw) {
  const clean = String(raw || "").trim();
  if (!clean) return { ok: false, clean: "", error: "Pick a username (3–20 characters)." };
  if (clean.length < 3 || clean.length > 20) {
    return { ok: false, clean, error: "Username must be 3–20 characters." };
  }
  if (!USERNAME_REGEX.test(clean)) {
    return { ok: false, clean, error: "Letters, numbers, and underscores only (start with a letter or number)." };
  }
  if (RESERVED_USERNAMES.has(clean.toLowerCase())) {
    return { ok: false, clean, error: "That username is reserved. Please pick another." };
  }
  return { ok: true, clean, error: "" };
}

function isMissingProfilesSchemaError(err) {
  if (!err) return false;
  const code = String(err.code || "");
  const status = Number(err.status) || 0;
  const msg = String(err.message || err.details || err.hint || "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    code === "PGRST202" ||
    code === "42883" ||
    status === 404 ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table") ||
    msg.includes("could not find the function") ||
    msg.includes("schema cache")
  );
}

function isDuplicateUsernameError(err) {
  if (!err) return false;
  const code = String(err.code || "");
  const status = Number(err.status) || 0;
  const msg = String(err.message || err.details || "").toLowerCase();
  return code === "23505" || status === 409 || msg.includes("duplicate key") || msg.includes("unique");
}

function migrateSharedPretzelsAuthStorage() {
  try {
    const existing = localStorage.getItem(AUTH_STORAGE_KEY);
    if (existing && existing.length > 20) return;
    for (const k of LEGACY_AUTH_KEYS) {
      const v = localStorage.getItem(k);
      if (v && v.length > 20) {
        localStorage.setItem(AUTH_STORAGE_KEY, v);
        break;
      }
    }
  } catch (_) {}
}

function clearSharedPretzelsAuthStorage() {
  try {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    for (const k of LEGACY_AUTH_KEYS) localStorage.removeItem(k);
  } catch (_) {}
}

function notifyShellAuthChange(reason) {
  try {
    if (window.parent && window.parent !== window && window.parent.ToastyyShell && typeof window.parent.ToastyyShell.notifyAuthChange === "function") {
      window.parent.ToastyyShell.notifyAuthChange(reason);
    }
  } catch (_) {}
}

const CloudSave = {
  client: null,
  user: null,
  session: null,
  username: null,
  profileLoaded: false,
  profilesAvailable: true,
  isConfigured: false,
  syncInFlight: false,
  _lastPushAt: 0,
  _pendingSnapshot: null,
  _pushTimer: null,
  _scriptPromise: null,
  _profilePromise: null,

  validateUsername: validateToastyyUsername,

  get needsUsername() {
    return Boolean(this.user && this.profileLoaded && this.profilesAvailable && !this.username);
  },

  getDisplayName() {
    if (this.username) return `@${this.username}`;
    if (this.user && this.user.email) return this.user.email;
    return "Signed In";
  },

  isUsernamePromptDismissed() {
    if (!this.user) return false;
    try {
      return sessionStorage.getItem(USERNAME_PROMPT_DISMISSED_KEY) === this.user.id;
    } catch (_) {
      return false;
    }
  },

  dismissUsernamePrompt() {
    if (!this.user) return;
    try {
      sessionStorage.setItem(USERNAME_PROMPT_DISMISSED_KEY, this.user.id);
    } catch (_) {}
  },

  _loadCachedProfile(userId) {
    try {
      const raw = localStorage.getItem(PROFILE_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.username) return null;
      if (userId && parsed.userId !== userId) return null;
      this.username = String(parsed.username);
      return this.username;
    } catch (_) {
      return null;
    }
  },

  _saveCachedProfile(userId, username) {
    try {
      if (userId && username) {
        localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify({ userId, username, at: Date.now() }));
      } else {
        localStorage.removeItem(PROFILE_CACHE_KEY);
      }
    } catch (_) {}
  },

  _clearProfile() {
    this.username = null;
    this.profileLoaded = false;
    try {
      localStorage.removeItem(PROFILE_CACHE_KEY);
      sessionStorage.removeItem(USERNAME_PROMPT_DISMISSED_KEY);
    } catch (_) {}
  },

  syncUsernameFromCache(username) {
    if (username) {
      this.username = String(username);
      this.profileLoaded = true;
    } else if (this.user) {
      this._loadCachedProfile(this.user.id);
    }
    if (typeof refreshCloudMenuUI === "function") refreshCloudMenuUI();
  },

  loadScript() {
    if (window.supabase && typeof window.supabase.createClient === "function") {
      return Promise.resolve(true);
    }
    if (this._scriptPromise) return this._scriptPromise;
    this._scriptPromise = new Promise((resolve) => {
      const existing = document.querySelector(`script[src*="@supabase/supabase-js"]`);
      if (existing && !existing.dataset.loadFailed) {
        let settled = false;
        const finish = (ok) => {
          if (settled) return;
          settled = true;
          resolve(ok && Boolean(window.supabase && typeof window.supabase.createClient === "function"));
        };
        existing.addEventListener("load", () => finish(true), { once: true });
        existing.addEventListener("error", () => {
          existing.dataset.loadFailed = "1";
          finish(false);
        }, { once: true });
        setTimeout(() => finish(Boolean(window.supabase && typeof window.supabase.createClient === "function")), 3000);
        return;
      }
      const s = document.createElement("script");
      s.src = SUPABASE_JS_SRC;
      s.onload = () => resolve(Boolean(window.supabase && typeof window.supabase.createClient === "function"));
      s.onerror = () => resolve(false);
      document.head.appendChild(s);
    }).finally(() => {
      if (!(window.supabase && typeof window.supabase.createClient === "function")) {
        this._scriptPromise = null;
      }
    });
    return this._scriptPromise;
  },

  async ensureReadyAsync() {
    if (this.isConfigured && this.client) return true;
    if (!(window.supabase && typeof window.supabase.createClient === "function")) {
      await this.loadScript();
    }
    return this.init();
  },

  hasValidCredentials() {
    return Boolean(
      SUPABASE_URL &&
      !SUPABASE_URL.includes("YOUR_PROJECT_ID") &&
      SUPABASE_ANON_KEY &&
      !SUPABASE_ANON_KEY.includes("YOUR_SUPABASE_ANON_KEY")
    );
  },

  setStatus(text, stateClass = "") {
    const el = document.getElementById("cloud-status-pill");
    if (!el) return;
    el.textContent = text;
    el.classList.remove("cloud-online", "cloud-offline", "cloud-syncing");
    if (stateClass) el.classList.add(`cloud-${stateClass}`);
  },

  init() {
    if (this.isConfigured && this.client) return true;

    if (!this.hasValidCredentials()) {
      this.isConfigured = false;
      this.setStatus("Cloud: Keys Not Set", "offline");
      return false;
    }

    if (!(window.supabase && typeof window.supabase.createClient === "function")) {
      this.isConfigured = false;
      this.setStatus("Cloud: Unavailable", "offline");
      return false;
    }

    try { localStorage.removeItem(LEGACY_SESSION_KEY); } catch (e) { /* ignore */ }
    migrateSharedPretzelsAuthStorage();

    this.client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storageKey: AUTH_STORAGE_KEY
      }
    });

    this.client.auth.onAuthStateChange((event, session) => {
      const prevId = this.user ? this.user.id : null;
      this.session = session || null;
      this.user = session && session.user ? session.user : null;
      if (event === "SIGNED_OUT") {
        this._clearProfile();
        this.setStatus("Cloud: Signed Out", "offline");
      } else if (event === "SIGNED_IN" || event === "INITIAL_SESSION" || event === "TOKEN_REFRESHED") {
        this.setStatus(this.user ? "Cloud: Synced" : "Cloud: Ready", "online");
        if (this.user && this.user.id !== prevId) {
          this._loadCachedProfile(this.user.id);
          this.profileLoaded = false;
          this.fetchProfile().then(() => {
            if (typeof refreshCloudMenuUI === "function") refreshCloudMenuUI();
            if (typeof maybePromptLegacyUsername === "function") maybePromptLegacyUsername();
          });
        }
      }
      if (typeof refreshCloudMenuUI === "function") refreshCloudMenuUI();
      if (typeof isLeaderboardVisible === "function" && isLeaderboardVisible() && typeof syncAndFetchLeaderboard === "function") {
        syncAndFetchLeaderboard(true);
      }
    });

    this.isConfigured = true;
    this.setStatus("Cloud: Ready", "online");
    return true;
  },

  ensureReady() {
    if (this.isConfigured && this.client) return true;
    return this.init();
  },

  async getSessionUser() {
    if (!(await this.ensureReadyAsync())) return null;
    try {
      const { data, error } = await this.client.auth.getSession();
      if (!error && data && data.session) {
        this.session = data.session;
        this.user = data.session.user || null;
        this.setStatus("Cloud: Synced", "online");
        return this.user;
      }
    } catch (e) {
      console.warn("Session check failed:", e);
    }
    return this.user;
  },

  async refreshActiveSession() {
    if (!this.ensureReady()) return null;
    try {
      const { data } = await this.client.auth.getSession();
      if (data && data.session) {
        this.session = data.session;
        this.user = data.session.user || null;
        return data.session;
      }
    } catch (e) {
      console.warn("Session refresh failed:", e);
    }
    return null;
  },

  async checkUsernameAvailable(raw) {
    const v = validateToastyyUsername(raw);
    if (!v.ok) return { ok: false, available: false, unavailable: false, reason: v.error };
    if (!(await this.ensureReadyAsync())) {
      return { ok: false, available: false, unavailable: true, reason: "Cloud save is unavailable." };
    }
    try {
      const { data, error } = await this.client.rpc("is_username_available", { candidate: v.clean });
      if (!error) {
        this.profilesAvailable = true;
        const avail = Boolean(data);
        return { ok: true, available: avail, clean: v.clean, reason: avail ? "Available" : "Already taken" };
      }
      if (!isMissingProfilesSchemaError(error)) {
        return { ok: false, available: false, unavailable: true, reason: error.message || "Could not check username." };
      }
      const res = await this.client.from("profiles").select("user_id").ilike("username", v.clean).limit(1);
      if (res.error) {
        if (isMissingProfilesSchemaError(res.error)) {
          this.profilesAvailable = false;
          return { ok: true, available: true, skipped: true, clean: v.clean, reason: "" };
        }
        return { ok: false, available: false, unavailable: true, reason: res.error.message || "Could not check username." };
      }
      this.profilesAvailable = true;
      const avail = !Array.isArray(res.data) || res.data.length === 0;
      return { ok: true, available: avail, clean: v.clean, reason: avail ? "Available" : "Already taken" };
    } catch (err) {
      return { ok: false, available: false, unavailable: true, reason: err && err.message ? err.message : "Could not check username." };
    }
  },

  async fetchProfile() {
    if (!(await this.ensureReadyAsync()) || !this.user) {
      this.username = null;
      this.profileLoaded = false;
      return null;
    }
    if (this._profilePromise) return this._profilePromise;
    const uid = this.user.id;
    this._profilePromise = (async () => {
      try {
        const { data, error } = await this.client
          .from("profiles")
          .select("username")
          .eq("user_id", uid)
          .maybeSingle();
        if (error) {
          if (isMissingProfilesSchemaError(error)) {
            this.profilesAvailable = false;
            this.profileLoaded = true;
            return null;
          }
          console.warn("Profile fetch skipped:", error.message || error);
          return this.username;
        }
        this.profilesAvailable = true;
        this.profileLoaded = true;
        const uname = data && data.username ? String(data.username) : null;
        this.username = uname;
        if (uname) this._saveCachedProfile(uid, uname);
        else this._saveCachedProfile(null, null);
        if (typeof refreshCloudMenuUI === "function") refreshCloudMenuUI();
        return uname;
      } catch (e) {
        console.warn("Profile fetch error:", e);
        return this.username;
      } finally {
        this._profilePromise = null;
      }
    })();
    return this._profilePromise;
  },

  async claimUsername(raw) {
    const v = validateToastyyUsername(raw);
    if (!v.ok) throw new Error(v.error);
    if (!(await this.ensureReadyAsync()) || !this.user) throw new Error("Sign in first to set a username.");
    const uid = this.user.id;
    const { data, error } = await this.client
      .from("profiles")
      .upsert({ user_id: uid, username: v.clean }, { onConflict: "user_id" })
      .select("username")
      .single();
    if (error) {
      if (isMissingProfilesSchemaError(error)) {
        this.profilesAvailable = false;
        throw new Error("Usernames are not enabled on the server yet.");
      }
      if (isDuplicateUsernameError(error)) {
        throw new Error("That username is already taken. Please pick another.");
      }
      throw new Error(error.message || "Could not save username.");
    }
    const saved = (data && data.username) ? String(data.username) : v.clean;
    this.profilesAvailable = true;
    this.profileLoaded = true;
    this.username = saved;
    this._saveCachedProfile(uid, saved);
    try { sessionStorage.removeItem(USERNAME_PROMPT_DISMISSED_KEY); } catch (_) {}
    if (typeof refreshCloudMenuUI === "function") refreshCloudMenuUI();
    notifyShellAuthChange("username_set");
    return saved;
  },

  async signUp(email, password, username) {
    if (!(await this.ensureReadyAsync())) throw new Error("Cloud save is not configured.");
    let cleanUsername = "";
    if (typeof username === "string" && username.trim()) {
      const v = validateToastyyUsername(username);
      if (!v.ok) throw new Error(v.error);
      const avail = await this.checkUsernameAvailable(v.clean);
      if (avail.ok && !avail.skipped && !avail.available) {
        throw new Error("That username is already taken. Please choose another.");
      }
      cleanUsername = v.clean;
    } else if (this.profilesAvailable) {
      throw new Error("Pick a unique username (3–20 characters) to sign up.");
    }
    const payload = cleanUsername
      ? { email, password, options: { data: { username: cleanUsername } } }
      : { email, password };
    const { data, error } = await this.client.auth.signUp(payload);
    if (error) throw error;
    this.user = data.user || null;
    this.session = data.session || null;
    this.profileLoaded = false;
    if (this.session && this.user && cleanUsername) {
      try {
        await this.claimUsername(cleanUsername);
      } catch (profileErr) {
        console.warn("Post-signup profile claim:", profileErr && profileErr.message ? profileErr.message : profileErr);
      }
      await this.fetchProfile();
    }
    notifyShellAuthChange("signed_up");
    return data;
  },

  async signIn(email, password) {
    if (!(await this.ensureReadyAsync())) throw new Error("Cloud save is not configured.");
    const { data, error } = await this.client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    this.user = data.user || null;
    this.session = data.session || null;
    this.profileLoaded = false;
    if (this.user) {
      this._loadCachedProfile(this.user.id);
      await this.fetchProfile();
    }
    notifyShellAuthChange("signed_in");
    return data;
  },

  async signOut() {
    if (this._pushTimer) { clearTimeout(this._pushTimer); this._pushTimer = null; }
    this._pendingSnapshot = null;
    if (this.client) {
      try {
        await this.client.auth.signOut();
      } catch (e) {
        console.error("Cloud sign out error:", e);
      }
    }
    clearSharedPretzelsAuthStorage();
    this._clearProfile();
    this.user = null;
    this.session = null;
    this.setStatus("Cloud: Signed Out", "offline");
    notifyShellAuthChange("signed_out");
  },

  async loadFromCloud() {
    if (!this.ensureReady() || !this.user) return null;
    this.setStatus("Cloud: Loading...", "syncing");
    try {
      const { data, error } = await this.client
        .from("player_saves")
        .select("save_data,updated_at")
        .eq("user_id", this.user.id)
        .maybeSingle();
      if (error) throw error;
      this.setStatus("Cloud: Synced", "online");
      return data ? data.save_data : null;
    } catch (error) {
      console.error("Cloud load error:", error);
      this.setStatus("Cloud: Load Error", "offline");
      return null;
    }
  },

  async loadFishingSave() {
    if (!this.ensureReady() || !this.user) return { ok: false, data: null };
    try {
      const { data, error } = await this.client
        .from("fishing_saves")
        .select("save_data,updated_at")
        .eq("user_id", this.user.id)
        .maybeSingle();
      if (error) throw error;
      return { ok: true, data: data ? data.save_data : null };
    } catch (error) {
      console.warn("Cross-game Fly Fishing save fetch skipped:", error);
      return { ok: false, data: null };
    }
  },

  queuePush(snapshotObj) {
    if (!this.user || !snapshotObj) return;
    this._pendingSnapshot = snapshotObj;
    const wait = Math.max(0, CLOUD_PUSH_MIN_INTERVAL_MS - (Date.now() - this._lastPushAt));
    if (wait === 0 && !this.syncInFlight) {
      this._flushPending();
      return;
    }
    if (!this._pushTimer) {
      this._pushTimer = setTimeout(() => {
        this._pushTimer = null;
        this._flushPending();
      }, Math.max(wait, 500));
    }
  },

  _flushPending() {
    const snap = this._pendingSnapshot;
    this._pendingSnapshot = null;
    if (snap) this.pushToCloud(snap);
  },

  async _upsertSave(rowPayload) {
    return this.client
      .from("player_saves")
      .upsert(rowPayload, { onConflict: "user_id" });
  },

  async pushToCloud(snapshotObj) {
    if (!this.ensureReady() || !this.user || !snapshotObj) return;
    if (this.syncInFlight) {
      this._pendingSnapshot = snapshotObj;
      return;
    }
    this.syncInFlight = true;
    this._lastPushAt = Date.now();
    this.setStatus("Cloud: Saving...", "syncing");

    try {
      const rowPayload = {
        user_id: this.user.id,
        player_name: snapshotObj.playerName || "Baker",
        save_data: snapshotObj,
        updated_at: new Date().toISOString()
      };

      let { error } = await this._upsertSave(rowPayload);

      if (error && (error.status === 401 || /jwt/i.test(error.message || ""))) {
        const { data: refreshed } = await this.client.auth.refreshSession();
        if (refreshed && refreshed.session) {
          this.session = refreshed.session;
          this.user = refreshed.session.user || this.user;
          rowPayload.user_id = this.user.id;
          ({ error } = await this._upsertSave(rowPayload));
        }
      }

      if (error) throw error;
      this.setStatus("Cloud: Synced", "online");
    } catch (error) {
      console.error("Cloud save error:", error);
      this.setStatus("Cloud: Sync Error", "offline");
    } finally {
      this.syncInFlight = false;
      this._lastPushAt = Date.now();
      if (this._pendingSnapshot) this.queuePush(this._pendingSnapshot);
    }
  },

  flushOnExit(snapshotObj) {
    try {
      if (!this.user || !this.session || !this.session.access_token || !snapshotObj) return;
      const body = JSON.stringify({
        user_id: this.user.id,
        player_name: snapshotObj.playerName || "Baker",
        save_data: snapshotObj,
        updated_at: new Date().toISOString()
      });
      if (body.length > 60000) return;
      fetch(`${SUPABASE_URL}/rest/v1/player_saves?on_conflict=user_id`, {
        method: "POST",
        keepalive: true,
        headers: {
          "Content-Type": "application/json",
          "apikey": SUPABASE_ANON_KEY,
          "Authorization": `Bearer ${this.session.access_token}`,
          "Prefer": "resolution=merge-duplicates,return=minimal"
        },
        body
      }).catch(() => {});
    } catch (e) { /* ignore */ }
  }
};