/* Offline-first localStorage persistence layer for SpeedRead Trainer */
(function () {
  const STORAGE_KEY = "speedread_trainer_v1";

  const DEFAULT_STATE = {
    sessions: [],
    customPassages: [],
    goals: {
      dailySessions: 2,
      targetWpm: 280,
      targetComp: 80
    },
    settings: {
      theme: "paper",
      fontSize: 20,
      lineHeight: 1.75,
      defaultWpm: 260,
      chunkSize: 1,
      mode: "own-pace",
      useSerif: false,
      reduceMotion: false
    },
    unlockedMilestones: []
  };

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return deepClone(DEFAULT_STATE);
      const parsed = JSON.parse(raw);
      return {
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
        customPassages: Array.isArray(parsed.customPassages) ? parsed.customPassages : [],
        goals: Object.assign({}, DEFAULT_STATE.goals, parsed.goals || {}),
        settings: Object.assign({}, DEFAULT_STATE.settings, parsed.settings || {}),
        unlockedMilestones: Array.isArray(parsed.unlockedMilestones) ? parsed.unlockedMilestones : []
      };
    } catch (_err) {
      return deepClone(DEFAULT_STATE);
    }
  }

  function saveState(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (_err) {
      return false;
    }
  }

  function resetState() {
    const fresh = deepClone(DEFAULT_STATE);
    saveState(fresh);
    return fresh;
  }

  window.SpeedReadStorage = {
    STORAGE_KEY,
    DEFAULT_STATE,
    loadState,
    saveState,
    resetState
  };
})();
