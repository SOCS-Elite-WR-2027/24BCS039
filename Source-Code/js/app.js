/* Main controller for SpeedRead Trainer */
(function () {
  const Storage = window.SpeedReadStorage;
  const Stats = window.SpeedReadStats;
  const Charts = window.SpeedReadCharts;

  let state = Storage.loadState();
  let activeView = "library";
  let pendingSession = null;
  let activeQuestions = [];

  const reader = window.SpeedReadReader.createReader({
    onModeChange: (nextMode) => {
      state.settings.mode = nextMode;
      Storage.saveState(state);
    },
    onComplete: () => {
      toast("Finished passage! Take the comprehension quiz to record your session.", "success");
    }
  });

  /* ------------------------------------------------------------------------
     Helpers
     ------------------------------------------------------------------------ */
  function allPassages() {
    const builtIn = (window.SPEEDREAD_PASSAGES || []).map((p) => ({
      ...p,
      wordCount: Stats.countWords(p.text),
      isCustom: false
    }));
    const custom = (state.customPassages || []).map((p) => ({
      ...p,
      wordCount: Stats.countWords(p.text),
      isCustom: true
    }));
    return [...custom, ...builtIn];
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function toast(message, type) {
    const region = document.getElementById("toast-region");
    if (!region) return;
    const el = document.createElement("div");
    el.className = `toast ${type === "success" ? "toast-success" : ""}`;
    el.textContent = message;
    region.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 3400);
  }

  function celebrate() {
    if (state.settings.reduceMotion) return;
    const layer = document.getElementById("confetti-layer");
    if (!layer) return;
    const colors = ["#0f766e", "#f59e0b", "#10b981", "#38bdf8", "#f472b6"];
    for (let i = 0; i < 28; i++) {
      const piece = document.createElement("div");
      piece.className = "confetti-piece";
      piece.style.left = `${Math.random() * 100}%`;
      piece.style.background = colors[i % colors.length];
      piece.style.animationDelay = `${Math.random() * 0.25}s`;
      piece.style.transform = `rotate(${Math.random() * 360}deg)`;
      layer.appendChild(piece);
      setTimeout(() => piece.remove(), 2100);
    }
  }

  function applySettingsToDom() {
    const s = state.settings;
    document.documentElement.setAttribute("data-theme", s.theme || "paper");
    document.documentElement.setAttribute("data-reduce-motion", s.reduceMotion ? "true" : "false");
    document.documentElement.style.setProperty("--reader-size", `${s.fontSize}px`);
    document.documentElement.style.setProperty("--reader-line-height", String(s.lineHeight));
    document.documentElement.style.setProperty(
      "--reader-font",
      s.useSerif ? "var(--font-read-serif)" : "var(--font-read-sans)"
    );

    // Sync controls
    document.getElementById("setting-font-size").value = s.fontSize;
    document.getElementById("setting-font-size-val").textContent = `${s.fontSize}px`;
    document.getElementById("setting-line-height").value = s.lineHeight;
    document.getElementById("setting-line-height-val").textContent = `${Number(s.lineHeight).toFixed(2)}×`;
    document.getElementById("setting-wpm").value = s.defaultWpm;
    document.getElementById("setting-wpm-val").textContent = `${s.defaultWpm} WPM`;
    document.getElementById("setting-font-family").checked = Boolean(s.useSerif);
    document.getElementById("setting-reduce-motion").checked = Boolean(s.reduceMotion);

    document.getElementById("reader-wpm-slider").value = s.defaultWpm;
    document.getElementById("reader-wpm-label").textContent = `${s.defaultWpm} WPM`;
    document.getElementById("reader-chunk-select").value = String(s.chunkSize || 1);

    document.querySelectorAll(".theme-option").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.themeChoice === s.theme);
    });
  }

  /* ------------------------------------------------------------------------
     Navigation
     ------------------------------------------------------------------------ */
  function navigate(viewId) {
    if (activeView === "reader" && viewId !== "reader" && reader.isRunning()) {
      reader.pause();
    }
    activeView = viewId;

    document.querySelectorAll(".view").forEach((v) => {
      v.classList.toggle("is-active", v.id === `view-${viewId}`);
    });
    document.querySelectorAll(".nav-item, .bottom-nav-item").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.view === viewId);
    });

    if (viewId === "library") renderLibrary();
    if (viewId === "progress") renderProgress();
    if (viewId === "goals") renderGoals();
    if (viewId === "reader" && !reader.getPassage()) {
      const first = allPassages()[0];
      if (first) openPassage(first, state.settings.mode);
    }

    updateChromeStats();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function updateChromeStats() {
    const summary = Stats.summarize(state.sessions, state.goals);
    const goal = state.goals.dailySessions || 2;
    const pct = Math.min(100, Math.round((summary.todaySessions / goal) * 100));

    document.getElementById("sidebar-streak-days").textContent = summary.streaks.current;
    document.getElementById("mobile-streak-days").textContent = summary.streaks.current;
    document.getElementById("sidebar-daily-bar").style.width = `${pct}%`;

    const rem = Math.max(0, goal - summary.todaySessions);
    document.getElementById("sidebar-daily-note").textContent = rem === 0
      ? "Daily goal reached — nice work!"
      : `${rem} more balanced session${rem === 1 ? "" : "s"} today`;
  }

  /* ------------------------------------------------------------------------
     Library View
     ------------------------------------------------------------------------ */
  function populateTopics() {
    const select = document.getElementById("filter-topic");
    const current = select.value;
    const topics = Array.from(new Set(allPassages().map((p) => p.topic))).sort();
    select.innerHTML = `<option value="all">All topics</option>` +
      topics.map((t) => `<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`).join("");
    if (topics.includes(current)) select.value = current;
  }

  function renderLibrary() {
    populateTopics();
    const summary = Stats.summarize(state.sessions, state.goals);
    document.getElementById("lib-today-sessions").textContent = `${summary.todaySessions} / ${state.goals.dailySessions}`;
    document.getElementById("lib-avg-wpm").textContent = summary.totalSessions ? `${summary.avgWpm} WPM` : "—";
    document.getElementById("lib-avg-comp").textContent = summary.totalSessions ? `${summary.avgComp}%` : "—";
    document.getElementById("lib-effective-wpm").textContent = summary.totalSessions ? `${summary.avgEffective} WPM` : "—";

    const q = document.getElementById("search-input").value.trim().toLowerCase();
    const topic = document.getElementById("filter-topic").value;
    const len = document.getElementById("filter-length").value;
    const diff = document.getElementById("filter-difficulty").value;

    const list = allPassages().filter((p) => {
      if (topic !== "all" && p.topic !== topic) return false;
      if (diff !== "all" && p.difficulty !== diff) return false;
      if (len !== "all" && Stats.getLengthBucket(p.wordCount) !== len) return false;
      if (q) {
        const hay = `${p.title} ${p.topic} ${p.text}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const grid = document.getElementById("passage-grid");
    if (!list.length) {
      grid.innerHTML = `<div class="card" style="grid-column:1/-1;text-align:center;padding:32px">
        <h3>No passages match those filters</h3>
        <p class="muted">Try clearing a filter or paste your own text above.</p>
      </div>`;
      return;
    }

    grid.innerHTML = list.map((p) => {
      const estMin = Math.max(1, Math.round(p.wordCount / (state.settings.defaultWpm || 250)));
      const excerpt = escapeHtml(p.text.split(/\n/)[0].slice(0, 155)) + "…";
      return `
        <article class="passage-card">
          <div>
            <div class="passage-card-badges">
              <span class="badge badge-topic">${escapeHtml(p.topic)}</span>
              <span class="badge">${escapeHtml(p.difficulty)}</span>
              ${p.isCustom ? `<span class="badge badge-custom">Custom</span>` : ""}
            </div>
            <h3>${escapeHtml(p.title)}</h3>
            <p class="passage-excerpt">${excerpt}</p>
          </div>
          <div>
            <div class="passage-meta-row">
              <span>${p.wordCount} words · ~${estMin} min</span>
              <span>${p.questions ? p.questions.length : 2} quiz Qs</span>
            </div>
            <div class="passage-card-actions">
              <button class="btn btn-primary btn-sm" data-start-id="${escapeHtml(p.id)}" type="button">Read now</button>
              <button class="btn btn-secondary btn-sm" data-paced-id="${escapeHtml(p.id)}" type="button" title="Open in Paced Highlight mode">Paced</button>
              ${p.isCustom ? `<button class="btn btn-ghost btn-sm" data-delete-id="${escapeHtml(p.id)}" type="button" aria-label="Delete custom passage">✕</button>` : ""}
            </div>
          </div>
        </article>
      `;
    }).join("");

    grid.querySelectorAll("[data-start-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const found = allPassages().find((x) => x.id === btn.dataset.startId);
        if (found) openPassage(found, state.settings.mode || "own-pace");
      });
    });
    grid.querySelectorAll("[data-paced-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const found = allPassages().find((x) => x.id === btn.dataset.pacedId);
        if (found) openPassage(found, "paced");
      });
    });
    grid.querySelectorAll("[data-delete-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.customPassages = state.customPassages.filter((x) => x.id !== btn.dataset.deleteId);
        Storage.saveState(state);
        renderLibrary();
        toast("Removed custom passage.");
      });
    });
  }

  function openPassage(passage, mode) {
    reader.loadPassage(passage, {
      mode: mode || state.settings.mode || "own-pace",
      paceWpm: state.settings.defaultWpm || 260,
      chunkSize: state.settings.chunkSize || 1
    });
    navigate("reader");
  }

  /* ------------------------------------------------------------------------
     Quiz & Post-Session Review
     ------------------------------------------------------------------------ */
  function startQuiz(sessionData) {
    pendingSession = sessionData;
    const p = sessionData.passage;
    activeQuestions = Array.isArray(p.questions) && p.questions.length
      ? p.questions
      : Stats.generateCustomQuestions(p.text);

    document.getElementById("quiz-hero-eyebrow").textContent = "Session Complete";
    document.getElementById("quiz-heading").textContent = `Quick quiz: ${p.title}`;
    document.getElementById("quiz-wpm").textContent = `${sessionData.wpm} WPM`;
    document.getElementById("quiz-time").textContent = Stats.formatDuration(sessionData.elapsedSeconds);
    document.getElementById("quiz-words").textContent = `${sessionData.wordCount}`;
    document.getElementById("quiz-intro-copy").textContent = p.isCustom
      ? "Because this is your own text, we generated a quick recall & self-check."
      : "Answer these short questions to measure comprehension and calculate your effective speed.";

    const form = document.getElementById("quiz-form");
    const review = document.getElementById("quiz-review");
    review.hidden = true;
    form.hidden = false;

    form.innerHTML = activeQuestions.map((q, qi) => `
      <fieldset class="quiz-q-card">
        <legend class="quiz-q-title">${qi + 1}. ${escapeHtml(q.question)}</legend>
        <div class="quiz-options">
          ${q.options.map((opt, oi) => `
            <label class="quiz-option">
              <input type="radio" name="q-${qi}" value="${oi}" required />
              <span>${escapeHtml(opt)}</span>
            </label>
          `).join("")}
        </div>
      </fieldset>
    `).join("") + `
      <div class="btn-row" style="justify-content:flex-end">
        <button class="btn btn-secondary" type="button" id="quiz-back-reader-btn">Re-read passage</button>
        <button class="btn btn-primary btn-lg" type="submit">Check answers &amp; save</button>
      </div>
    `;

    document.getElementById("quiz-back-reader-btn").addEventListener("click", () => {
      navigate("reader");
    });

    navigate("quiz");
  }

  function submitQuiz(e) {
    e.preventDefault();
    if (!pendingSession) return;
    const form = document.getElementById("quiz-form");
    const fd = new FormData(form);

    let totalScore = 0;
    const results = activeQuestions.map((q, qi) => {
      const picked = Number(fd.get(`q-${qi}`));
      if (q.isSelfCheck && Array.isArray(q.selfScores)) {
        const s = q.selfScores[picked] ?? 75;
        totalScore += s;
        return { q, picked, correct: s >= 75 };
      }
      const correct = picked === q.answer;
      totalScore += correct ? 100 : 0;
      return { q, picked, correct };
    });

    const comprehension = Math.round(totalScore / Math.max(1, activeQuestions.length));
    const effectiveWpm = Stats.computeEffectiveWpm(pendingSession.wpm, comprehension);

    const record = {
      id: `s-${Date.now()}`,
      passageId: pendingSession.passage.id,
      title: pendingSession.passage.title,
      topic: pendingSession.passage.topic,
      mode: pendingSession.mode,
      words: pendingSession.wordCount,
      elapsedSeconds: pendingSession.elapsedSeconds,
      wpm: pendingSession.wpm,
      comprehension,
      effectiveWpm,
      completedAt: new Date().toISOString()
    };

    state.sessions.push(record);

    // Check newly unlocked milestones
    const summary = Stats.summarize(state.sessions, state.goals);
    const milestones = Stats.evaluateMilestones(summary, state.sessions);
    const prevSet = new Set(state.unlockedMilestones || []);
    const newlyUnlocked = milestones.filter((m) => m.unlocked && !prevSet.has(m.id));
    state.unlockedMilestones = milestones.filter((m) => m.unlocked).map((m) => m.id);
    Storage.saveState(state);

    // Render review
    form.hidden = true;
    const review = document.getElementById("quiz-review");
    review.hidden = false;

    const balanced = comprehension >= (state.goals.targetComp || 80);
    const headline = balanced
      ? `Balanced win! ${comprehension}% comprehension at ${record.wpm} WPM`
      : `Good practice! ${comprehension}% comprehension at ${record.wpm} WPM`;
    const sub = balanced
      ? `Effective reading speed: ${effectiveWpm} WPM. Your steady pace is paying off.`
      : `Effective speed: ${effectiveWpm} WPM. Try dialing your pace down 10–15% next session to boost recall — no rush!`;

    review.innerHTML = `
      <div class="review-banner ${balanced ? "" : "is-warn"}">
        <h2 style="margin:0 0 4px">${escapeHtml(headline)}</h2>
        <p style="margin:0;font-size:0.92rem">${escapeHtml(sub)}</p>
        ${newlyUnlocked.length ? `<p style="margin:10px 0 0;font-weight:700">🎉 Unlocked: ${newlyUnlocked.map((m) => `${m.icon} ${m.title}`).join(", ")}</p>` : ""}
      </div>
      ${results.map((r, i) => `
        <div class="review-item ${r.correct ? "is-correct" : "is-wrong"}">
          <strong>${i + 1}. ${escapeHtml(r.q.question)}</strong>
          <div style="font-size:0.86rem;margin-top:4px">
            Your answer: <strong>${escapeHtml(r.q.options[r.picked] || "—")}</strong>
            ${!r.q.isSelfCheck && !r.correct ? ` · Correct: <strong>${escapeHtml(r.q.options[r.q.answer])}</strong>` : ""}
          </div>
          <p class="review-exp">${escapeHtml(r.q.explanation)}</p>
        </div>
      `).join("")}
      <div class="btn-row" style="margin-top:16px;justify-content:flex-end">
        <button class="btn btn-secondary" type="button" id="rev-progress-btn">View progress</button>
        <button class="btn btn-primary" type="button" id="rev-library-btn">Choose next passage</button>
      </div>
    `;

    document.getElementById("rev-progress-btn").addEventListener("click", () => navigate("progress"));
    document.getElementById("rev-library-btn").addEventListener("click", () => navigate("library"));

    updateChromeStats();
    if (balanced || newlyUnlocked.length) celebrate();
    if (newlyUnlocked.length) {
      toast(`Milestone unlocked: ${newlyUnlocked[0].title}!`, "success");
    }
    pendingSession = null;
  }

  /* ------------------------------------------------------------------------
     Progress Dashboard
     ------------------------------------------------------------------------ */
  function renderProgress() {
    const summary = Stats.summarize(state.sessions, state.goals);
    document.getElementById("prog-avg-wpm").textContent = summary.totalSessions ? `${summary.avgWpm}` : "—";
    document.getElementById("prog-avg-comp").textContent = summary.totalSessions ? `${summary.avgComp}%` : "—";
    document.getElementById("prog-effective-wpm").textContent = summary.totalSessions ? `${summary.avgEffective}` : "—";
    document.getElementById("prog-streak").textContent = `${summary.streaks.current} day${summary.streaks.current === 1 ? "" : "s"}`;
    document.getElementById("prog-best-streak").textContent = `Best: ${summary.streaks.best} day${summary.streaks.best === 1 ? "" : "s"}`;

    document.getElementById("prog-wpm-delta").textContent = summary.wpmDelta === null
      ? "Complete 4+ sessions for trend delta"
      : `${summary.wpmDelta >= 0 ? "+" : ""}${summary.wpmDelta} WPM vs earlier sessions`;
    document.getElementById("prog-comp-delta").textContent = summary.totalSessions
      ? `${summary.balancedSessions} / ${summary.totalSessions} sessions hit ${state.goals.targetComp}%+`
      : `Target: ${state.goals.targetComp}%+`;

    Charts.renderTrendChart(document.getElementById("trend-chart"), state.sessions, state.goals.targetWpm);
    Charts.renderWeeklyChart(document.getElementById("weekly-chart"), summary.weekly, state.goals.dailySessions);
    Charts.renderBalanceRing(document.getElementById("balance-chart"), summary.avgComp, state.goals.targetComp);

    renderHistoryTable();
  }

  function renderHistoryTable() {
    const wrap = document.getElementById("history-table-wrap");
    const modeFilter = document.getElementById("history-mode-filter").value;
    const rows = state.sessions
      .slice()
      .reverse()
      .filter((s) => modeFilter === "all" || s.mode === modeFilter);

    if (!rows.length) {
      wrap.innerHTML = `<p class="muted" style="padding:18px 0">No sessions recorded yet. Start a reading session from the Library!</p>`;
      return;
    }

    const modeNames = {
      "own-pace": "Own Pace",
      "paced": "Paced Highlight",
      "rsvp": "Focus Flash"
    };

    wrap.innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Date</th>
            <th>Passage</th>
            <th>Mode</th>
            <th>WPM</th>
            <th>Comprehension</th>
            <th>Effective</th>
            <th>Time</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map((r) => {
            const d = new Date(r.completedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" });
            return `
              <tr>
                <td>${escapeHtml(d)}</td>
                <td><strong>${escapeHtml(r.title)}</strong></td>
                <td><span class="badge">${escapeHtml(modeNames[r.mode] || r.mode)}</span></td>
                <td><strong>${r.wpm}</strong></td>
                <td>${r.comprehension}%</td>
                <td>${r.effectiveWpm} WPM</td>
                <td>${Stats.formatDuration(r.elapsedSeconds)}</td>
              </tr>
            `;
          }).join("")}
        </tbody>
      </table>
    `;
  }

  /* ------------------------------------------------------------------------
     Goals & Milestones
     ------------------------------------------------------------------------ */
  function renderGoals() {
    const summary = Stats.summarize(state.sessions, state.goals);
    document.getElementById("input-daily-goal").value = state.goals.dailySessions;
    document.getElementById("input-target-wpm").value = state.goals.targetWpm;
    document.getElementById("input-target-comp").value = state.goals.targetComp;

    const dailyPct = Math.min(100, Math.round((summary.todaySessions / state.goals.dailySessions) * 100));
    const wpmPct = Math.min(100, Math.round((summary.avgEffective / state.goals.targetWpm) * 100));
    const compPct = Math.min(100, Math.round((summary.avgComp / state.goals.targetComp) * 100));

    document.getElementById("goal-daily-text").textContent = `${summary.todaySessions} / ${state.goals.dailySessions}`;
    document.getElementById("goal-daily-bar").style.width = `${dailyPct}%`;
    document.getElementById("goal-wpm-text").textContent = `${summary.avgEffective} / ${state.goals.targetWpm} WPM`;
    document.getElementById("goal-wpm-bar").style.width = `${wpmPct}%`;
    document.getElementById("goal-comp-text").textContent = `${summary.avgComp}% / ${state.goals.targetComp}%`;
    document.getElementById("goal-comp-bar").style.width = `${compPct}%`;

    const milestones = Stats.evaluateMilestones(summary, state.sessions);
    const unlockedCount = milestones.filter((m) => m.unlocked).length;
    document.getElementById("milestones-count").textContent = `${unlockedCount} / ${milestones.length} unlocked`;

    document.getElementById("milestones-grid").innerHTML = milestones.map((m) => `
      <div class="milestone-tile ${m.unlocked ? "is-unlocked" : ""}">
        <div class="milestone-icon" aria-hidden="true">${m.icon}</div>
        <h3 class="milestone-title">${escapeHtml(m.title)}</h3>
        <p class="milestone-desc">${escapeHtml(m.desc)}</p>
      </div>
    `).join("");
  }

  /* ------------------------------------------------------------------------
     Export & Sample Data
     ------------------------------------------------------------------------ */
  function downloadFile(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function exportCsv() {
    if (!state.sessions.length) {
      toast("No sessions to export yet.");
      return;
    }
    const header = "Date,Title,Topic,Mode,Words,Seconds,WPM,Comprehension,EffectiveWPM\n";
    const body = state.sessions.map((s) =>
      `"${s.completedAt}","${String(s.title).replace(/"/g, '""')}","${s.topic}","${s.mode}",${s.words},${s.elapsedSeconds},${s.wpm},${s.comprehension},${s.effectiveWpm}`
    ).join("\n");
    downloadFile("speedread-history.csv", header + body, "text/csv;charset=utf-8");
    toast("Exported speedread-history.csv", "success");
  }

  function loadSampleData() {
    const now = Date.now();
    const day = 86400000;
    const sample = [
      { title: "Why Your Eyes Jump Instead of Slide", topic: "Psychology", mode: "own-pace", words: 122, wpm: 195, comp: 75, daysAgo: 4 },
      { title: "Living Lanterns of the Midnight Zone", topic: "Science", mode: "paced", words: 138, wpm: 225, comp: 85, daysAgo: 3 },
      { title: "Small Boundaries That Beat Procrastination", topic: "Productivity", mode: "paced", words: 118, wpm: 245, comp: 90, daysAgo: 2 },
      { title: "How Early Coffeehouses Sparked Modern Ideas", topic: "History", mode: "rsvp", words: 214, wpm: 270, comp: 80, daysAgo: 1 },
      { title: "The Hidden Economy Beneath Forest Floors", topic: "Nature", mode: "paced", words: 228, wpm: 288, comp: 92, daysAgo: 0 }
    ];

    state.sessions = sample.map((s, idx) => ({
      id: `demo-${idx}-${now}`,
      passageId: `demo-${idx}`,
      title: s.title,
      topic: s.topic,
      mode: s.mode,
      words: s.words,
      elapsedSeconds: Math.round((s.words / s.wpm) * 60),
      wpm: s.wpm,
      comprehension: s.comp,
      effectiveWpm: Stats.computeEffectiveWpm(s.wpm, s.comp),
      completedAt: new Date(now - s.daysAgo * day).toISOString()
    }));

    const summary = Stats.summarize(state.sessions, state.goals);
    state.unlockedMilestones = Stats.evaluateMilestones(summary, state.sessions)
      .filter((m) => m.unlocked)
      .map((m) => m.id);
    Storage.saveState(state);
    renderProgress();
    updateChromeStats();
    toast("Loaded 5 sample reading sessions!", "success");
  }

  /* ------------------------------------------------------------------------
     Event Wiring
     ------------------------------------------------------------------------ */
  function bindEvents() {
    // Nav clicks
    document.querySelectorAll("[data-view]").forEach((btn) => {
      btn.addEventListener("click", () => navigate(btn.dataset.view));
    });

    // Quick theme toggle in mobile header
    const themes = ["paper", "sepia", "midnight", "contrast"];
    document.getElementById("quick-theme-btn").addEventListener("click", () => {
      const idx = themes.indexOf(state.settings.theme);
      state.settings.theme = themes[(idx + 1) % themes.length];
      Storage.saveState(state);
      applySettingsToDom();
      toast(`Theme: ${state.settings.theme}`);
    });

    // Library filters
    ["search-input", "filter-topic", "filter-length", "filter-difficulty"].forEach((id) => {
      document.getElementById(id).addEventListener("input", renderLibrary);
      document.getElementById(id).addEventListener("change", renderLibrary);
    });

    // Custom text studio
    const customPanel = document.getElementById("custom-panel");
    const customTextEl = document.getElementById("custom-text");
    document.getElementById("open-custom-btn").addEventListener("click", () => {
      customPanel.hidden = false;
      customTextEl.focus();
    });
    document.getElementById("close-custom-btn").addEventListener("click", () => {
      customPanel.hidden = true;
    });
    customTextEl.addEventListener("input", () => {
      const count = Stats.countWords(customTextEl.value);
      document.getElementById("custom-word-count").textContent = `(${count} words)`;
    });
    document.getElementById("start-custom-btn").addEventListener("click", () => {
      const text = customTextEl.value.trim();
      const words = Stats.countWords(text);
      if (words < 20) {
        toast("Please paste at least 20 words to start a session.");
        return;
      }
      const p = {
        id: `custom-${Date.now()}`,
        title: document.getElementById("custom-title").value.trim() || "Custom Reading Passage",
        topic: document.getElementById("custom-topic").value.trim() || "Custom",
        difficulty: words < 180 ? "Beginner" : words <= 320 ? "Intermediate" : "Advanced",
        text,
        isCustom: true
      };
      if (document.getElementById("custom-save-check").checked) {
        state.customPassages.unshift(p);
        Storage.saveState(state);
      }
      customPanel.hidden = true;
      customTextEl.value = "";
      document.getElementById("custom-title").value = "";
      document.getElementById("custom-word-count").textContent = "(0 words)";
      openPassage(p, state.settings.mode || "own-pace");
    });

    // Reader controls
    document.getElementById("reader-back-btn").addEventListener("click", () => navigate("library"));
    document.getElementById("reader-play-btn").addEventListener("click", () => reader.toggle());
    document.getElementById("reader-restart-btn").addEventListener("click", () => reader.restart());
    document.getElementById("reader-finish-btn").addEventListener("click", () => {
      const result = reader.finishSession();
      if (result) startQuiz(result);
    });

    document.querySelectorAll(".mode-tab").forEach((tab) => {
      tab.addEventListener("click", () => reader.setMode(tab.dataset.mode));
    });

    const wpmSlider = document.getElementById("reader-wpm-slider");
    const updateReaderWpm = (val) => {
      const clamped = Math.max(100, Math.min(700, Number(val) || 260));
      wpmSlider.value = clamped;
      document.getElementById("reader-wpm-label").textContent = `${clamped} WPM`;
      reader.setPace(clamped);
      state.settings.defaultWpm = clamped;
      Storage.saveState(state);
    };
    wpmSlider.addEventListener("input", (e) => updateReaderWpm(e.target.value));
    document.getElementById("wpm-minus-btn").addEventListener("click", () => updateReaderWpm(Number(wpmSlider.value) - 20));
    document.getElementById("wpm-plus-btn").addEventListener("click", () => updateReaderWpm(Number(wpmSlider.value) + 20));
    document.getElementById("reader-chunk-select").addEventListener("change", (e) => {
      const size = Number(e.target.value);
      state.settings.chunkSize = size;
      Storage.saveState(state);
      reader.setChunkSize(size);
    });

    // Keyboard shortcuts in Reader view
    document.addEventListener("keydown", (e) => {
      if (activeView !== "reader") return;
      if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
      if (e.code === "Space") {
        e.preventDefault();
        reader.toggle();
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        reader.step(1);
      } else if (e.code === "ArrowLeft") {
        e.preventDefault();
        reader.step(-1);
      } else if (e.code === "ArrowUp") {
        e.preventDefault();
        updateReaderWpm(Number(wpmSlider.value) + 20);
      } else if (e.code === "ArrowDown") {
        e.preventDefault();
        updateReaderWpm(Number(wpmSlider.value) - 20);
      } else if (e.code === "Escape") {
        reader.pause();
      }
    });

    // Quiz submit
    document.getElementById("quiz-form").addEventListener("submit", submitQuiz);

    // Progress actions
    document.getElementById("history-mode-filter").addEventListener("change", renderHistoryTable);
    document.getElementById("export-csv-btn").addEventListener("click", exportCsv);
    document.getElementById("seed-demo-btn").addEventListener("click", loadSampleData);

    // Goals form
    document.getElementById("goals-form").addEventListener("submit", (e) => {
      e.preventDefault();
      state.goals.dailySessions = Math.max(1, Math.min(10, Number(document.getElementById("input-daily-goal").value) || 2));
      state.goals.targetWpm = Math.max(120, Math.min(700, Number(document.getElementById("input-target-wpm").value) || 280));
      state.goals.targetComp = Math.max(50, Math.min(100, Number(document.getElementById("input-target-comp").value) || 80));
      Storage.saveState(state);
      renderGoals();
      updateChromeStats();
      toast("Personal goals saved!", "success");
    });

    // Settings
    document.querySelectorAll(".theme-option").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.settings.theme = btn.dataset.themeChoice;
        Storage.saveState(state);
        applySettingsToDom();
      });
    });

    document.getElementById("setting-font-size").addEventListener("input", (e) => {
      state.settings.fontSize = Number(e.target.value);
      Storage.saveState(state);
      applySettingsToDom();
    });
    document.getElementById("setting-line-height").addEventListener("input", (e) => {
      state.settings.lineHeight = Number(e.target.value);
      Storage.saveState(state);
      applySettingsToDom();
    });
    document.getElementById("setting-wpm").addEventListener("input", (e) => {
      state.settings.defaultWpm = Number(e.target.value);
      reader.setPace(state.settings.defaultWpm);
      Storage.saveState(state);
      applySettingsToDom();
    });
    document.getElementById("setting-font-family").addEventListener("change", (e) => {
      state.settings.useSerif = e.target.checked;
      Storage.saveState(state);
      applySettingsToDom();
    });
    document.getElementById("setting-reduce-motion").addEventListener("change", (e) => {
      state.settings.reduceMotion = e.target.checked;
      Storage.saveState(state);
      applySettingsToDom();
    });

    document.getElementById("export-json-btn").addEventListener("click", () => {
      downloadFile("speedread-backup.json", JSON.stringify(state, null, 2), "application/json");
      toast("Downloaded backup JSON.", "success");
    });

    document.getElementById("reset-data-btn").addEventListener("click", () => {
      if (!confirm("Reset all SpeedRead Trainer sessions, custom passages, and settings?")) return;
      state = Storage.resetState();
      applySettingsToDom();
      renderLibrary();
      updateChromeStats();
      toast("All local data has been reset.");
    });
  }

  /* ------------------------------------------------------------------------
     Boot
     ------------------------------------------------------------------------ */
  applySettingsToDom();
  bindEvents();
  renderLibrary();
  updateChromeStats();
})();
