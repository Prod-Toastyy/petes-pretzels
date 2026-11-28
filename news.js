// news.js
// Non-blocking news headline popup inside the top console bar.
// Uses NEWS_RANDOM, NEWS_MILESTONES, NEWS_ACHIEVEMENTS, NEWS_CONFIG from news-data.js.

const NewsSystem = {
  queue: [],
  active: null,
  activeTimer: 0,
  randomTimer: 0,
  cooldownTimer: 0,

  init() {
    this.randomTimer = this.nextRandomDelay();
    this.hidePopup();
  },

  nextRandomDelay() {
    const cfg = typeof NEWS_CONFIG !== "undefined" ? NEWS_CONFIG : {};
    const minMs = cfg.randomMinMs || 150000;
    const maxMs = Math.max(minMs, cfg.randomMaxMs || 300000);
    return (minMs + Math.random() * (maxMs - minMs)) / 1000;
  },

  getCooldownSec() {
    const cfg = typeof NEWS_CONFIG !== "undefined" ? NEWS_CONFIG : {};
    return (cfg.cooldownMs || 45000) / 1000;
  },

  getDisplaySec() {
    const cfg = typeof NEWS_CONFIG !== "undefined" ? NEWS_CONFIG : {};
    return (cfg.displayMs || 6500) / 1000;
  },

  getMaxQueue() {
    const cfg = typeof NEWS_CONFIG !== "undefined" ? NEWS_CONFIG : {};
    return cfg.maxQueue || 4;
  },

  enqueue(kicker, text, { isRandom = false } = {}) {
    if (!text) return;
    const maxQ = this.getMaxQueue();
    if (isRandom && this.queue.length >= maxQ) return;
    if (!isRandom && this.queue.length >= maxQ) {
      const idx = this.queue.findIndex(item => item.isRandom);
      if (idx !== -1) this.queue.splice(idx, 1);
      else this.queue.shift();
    }
    this.queue.push({ kicker: kicker || "BREAKING NEWS", text });
    if (!this.active) {
      this.showNext();
    }
  },

  showNext() {
    if (this.queue.length === 0) {
      this.hidePopup();
      return;
    }
    const item = this.queue.shift();
    this.active = item;
    this.activeTimer = this.getDisplaySec();
    this.cooldownTimer = this.getCooldownSec();

    const box = document.getElementById("console-box");
    const popup = document.getElementById("news-popup");
    const kickerEl = document.getElementById("news-popup-kicker");
    const textEl = document.getElementById("news-popup-text");

    if (kickerEl) kickerEl.textContent = item.kicker;
    if (textEl) {
      textEl.classList.remove("marquee");
      textEl.style.removeProperty("--marquee-dist");
      textEl.style.removeProperty("--marquee-time");
      textEl.textContent = item.text;
    }
    if (popup) {
      popup.classList.remove("hidden");
      void popup.offsetWidth;
      popup.classList.add("show");
    }
    if (box) box.classList.add("news-active");

    if (textEl && popup) {
      requestAnimationFrame(() => {
        const viewport = popup.querySelector(".news-popup-viewport") || box;
        if (!viewport) return;
        const overflow = textEl.scrollWidth - viewport.clientWidth;
        if (overflow > 2) {
          const secs = Math.max(5, overflow / 28 + 2);
          textEl.style.setProperty("--marquee-dist", `-${Math.ceil(overflow + 4)}px`);
          textEl.style.setProperty("--marquee-time", `${secs.toFixed(1)}s`);
          void textEl.offsetWidth;
          textEl.classList.add("marquee");
        }
      });
    }
  },

  hidePopup() {
    this.active = null;
    this.activeTimer = 0;
    const box = document.getElementById("console-box");
    const popup = document.getElementById("news-popup");
    const textEl = document.getElementById("news-popup-text");
    if (box) box.classList.remove("news-active");
    if (popup) {
      popup.classList.remove("show");
      popup.classList.add("hidden");
    }
    if (textEl) {
      textEl.classList.remove("marquee");
      textEl.textContent = "";
    }
  },

  pickRandomHeadline() {
    if (typeof NEWS_RANDOM === "undefined" || !Array.isArray(NEWS_RANDOM) || NEWS_RANDOM.length === 0) {
      return null;
    }
    const contIdx = typeof GameState !== "undefined" ? Math.max(0, GameState.continentIndex || 0) : 0;
    const eligible = NEWS_RANDOM.filter(entry => {
      if (typeof entry === "string") return true;
      if (entry && typeof entry.text === "string") {
        const minC = Number(entry.minContinent || 0);
        return contIdx >= minC;
      }
      return false;
    }).map(entry => (typeof entry === "string" ? entry : entry.text));

    if (eligible.length === 0) return null;
    return eligible[Math.floor(Math.random() * eligible.length)];
  },

  checkMilestones(state) {
    if (!state || !state.started || typeof NEWS_MILESTONES === "undefined" || !Array.isArray(NEWS_MILESTONES)) {
      return;
    }
    if (!state.newsSeen || typeof state.newsSeen !== "object" || Array.isArray(state.newsSeen)) {
      state.newsSeen = {};
    }

    const totalPretzels = typeof state.getTotalLifetimePretzelsAllRuns === "function"
      ? state.getTotalLifetimePretzelsAllRuns()
      : ((state.lifetimePretzelsAllRuns || 0) + (state.pretzels || 0));
    const currentFunds = Number(state.funds || 0);
    const contIdx = Math.max(0, Number(state.continentIndex || 0));

    for (const m of NEWS_MILESTONES) {
      if (!m || !m.id || state.newsSeen[m.id]) continue;
      let hit = false;
      if (m.type === "funds" && currentFunds >= m.at) hit = true;
      else if (m.type === "pretzels" && totalPretzels >= m.at) hit = true;
      else if (m.type === "continent" && contIdx >= m.at) hit = true;

      if (hit) {
        state.newsSeen[m.id] = true;
        this.enqueue("MILESTONE", m.text, { isRandom: false });
      }
    }
  },

  onAchievement(ach) {
    if (!ach) return;
    const custom = (typeof NEWS_ACHIEVEMENTS !== "undefined" && NEWS_ACHIEVEMENTS && NEWS_ACHIEVEMENTS[ach.id])
      ? NEWS_ACHIEVEMENTS[ach.id]
      : `${ach.title} unlocked!`;
    this.enqueue("ACHIEVEMENT", custom, { isRandom: false });
  },

  tick(dt) {
    if (typeof GameState === "undefined" || !GameState.started) return;

    this.checkMilestones(GameState);

    if (this.active) {
      this.activeTimer -= dt;
      if (this.activeTimer <= 0) {
        this.hidePopup();
        if (this.queue.length > 0) {
          this.showNext();
        }
      }
    } else if (this.queue.length > 0) {
      this.showNext();
    }

    if (this.cooldownTimer > 0) {
      this.cooldownTimer = Math.max(0, this.cooldownTimer - dt);
    }

    this.randomTimer -= dt;
    if (this.randomTimer <= 0) {
      this.randomTimer = this.nextRandomDelay();
      if (this.cooldownTimer <= 0 && !this.active) {
        const headline = this.pickRandomHeadline();
        if (headline) {
          this.enqueue("BREAKING NEWS", headline, { isRandom: true });
        }
      }
    }
  }
};

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => NewsSystem.init());
} else {
  NewsSystem.init();
}