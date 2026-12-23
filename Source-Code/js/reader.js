/* Guided reading engine: Own Pace, Paced Highlight, and RSVP Focus Flash */
(function () {
  function createReader(callbacks) {
    let passage = null;
    let tokens = [];
    let wordEls = [];
    let mode = "own-pace";
    let paceWpm = 260;
    let chunkSize = 1;
    let currentIndex = 0;

    let isRunning = false;
    let elapsedMs = 0;
    let lastTickTs = null;
    let timerId = null;
    let pacerId = null;

    const elText = document.getElementById("reader-text");
    const elRsvpStage = document.getElementById("rsvp-stage");
    const elRsvpWord = document.getElementById("rsvp-word");
    const elTimer = document.getElementById("reader-timer");
    const elTimerDot = document.getElementById("timer-dot");
    const elProgressText = document.getElementById("reader-progress-text");
    const elProgressBar = document.getElementById("reader-progress-bar");
    const elPlayBtn = document.getElementById("reader-play-btn");
    const elDockPace = document.getElementById("dock-pace-controls");
    const elTip = document.getElementById("reader-tip");

    const tips = {
      "own-pace": "Read comfortably at your natural speed. Press Start to begin the timer, then click Finish & Quiz when you reach the end.",
      "paced": "Follow the glowing highlight without backtracking. Click any word to jump there, or adjust pace live.",
      "rsvp": "Keep your eyes softly anchored on the amber focal letter. Pause anytime if a phrase needs a moment to sink in."
    };

    function formatOrp(word) {
      const clean = String(word || "");
      if (clean.length <= 1) return `<span class="rsvp-orp">${escapeHtml(clean)}</span>`;
      const idx = clean.length <= 5 ? 1 : clean.length <= 9 ? 2 : 3;
      const before = escapeHtml(clean.slice(0, idx));
      const focal = escapeHtml(clean[idx]);
      const after = escapeHtml(clean.slice(idx + 1));
      return `${before}<span class="rsvp-orp">${focal}</span>${after}`;
    }

    function escapeHtml(str) {
      return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }

    function loadPassage(nextPassage, options) {
      stopAll();
      passage = nextPassage;
      elapsedMs = 0;
      currentIndex = 0;
      lastTickTs = null;

      if (options) {
        if (options.mode) mode = options.mode;
        if (options.paceWpm) paceWpm = options.paceWpm;
        if (options.chunkSize) chunkSize = options.chunkSize;
      }

      document.getElementById("reader-topic").textContent = passage.topic;
      document.getElementById("reader-difficulty").textContent = passage.difficulty;
      document.getElementById("reader-title").textContent = passage.title;

      // Tokenize paragraphs preserving paragraph breaks
      const paragraphs = passage.text
        .trim()
        .split(/\n\s*\n/)
        .map((p) => p.trim())
        .filter(Boolean);

      tokens = [];
      let html = "";
      let idx = 0;
      paragraphs.forEach((p) => {
        const words = p.split(/\s+/).filter(Boolean);
        html += "<p>";
        words.forEach((w) => {
          tokens.push(w);
          html += `<span class="word-token" data-idx="${idx}">${escapeHtml(w)}</span> `;
          idx += 1;
        });
        html += "</p>";
      });

      elText.innerHTML = html;
      wordEls = Array.from(elText.querySelectorAll(".word-token"));
      wordEls.forEach((el) => {
        el.addEventListener("click", () => {
          const clicked = Number(el.dataset.idx);
          if (!Number.isNaN(clicked)) {
            currentIndex = clicked;
            updateVisuals();
          }
        });
      });

      document.getElementById("reader-word-meta").textContent = `${tokens.length} words`;
      applyModeUI();
      updateTimerDisplay();
      updateVisuals();
    }

    function applyModeUI() {
      document.querySelectorAll(".mode-tab").forEach((btn) => {
        const active = btn.dataset.mode === mode;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-selected", active ? "true" : "false");
      });

      elTip.textContent = tips[mode] || tips["own-pace"];
      elText.classList.toggle("is-paced", mode === "paced");
      elText.hidden = mode === "rsvp";
      elRsvpStage.hidden = mode !== "rsvp";
      elDockPace.hidden = mode === "own-pace";
      updatePlayLabel();
      updateVisuals();
    }

    function setMode(nextMode) {
      if (!["own-pace", "paced", "rsvp"].includes(nextMode)) return;
      const wasRunning = isRunning;
      pause();
      mode = nextMode;
      applyModeUI();
      if (callbacks && callbacks.onModeChange) callbacks.onModeChange(mode);
      if (wasRunning && nextMode !== "own-pace") {
        // Keep paused on mode switch so user stays oriented
      }
    }

    function setPace(wpm) {
      paceWpm = Math.max(100, Math.min(700, Math.round(wpm)));
      if (isRunning && mode !== "own-pace") {
        clearPacer();
        scheduleNextStep();
      }
    }

    function setChunkSize(size) {
      chunkSize = Math.max(1, Math.min(3, Number(size) || 1));
      updateVisuals();
    }

    function clearTimer() {
      if (timerId) {
        clearInterval(timerId);
        timerId = null;
      }
    }

    function clearPacer() {
      if (pacerId) {
        clearTimeout(pacerId);
        pacerId = null;
      }
    }

    function stopAll() {
      isRunning = false;
      clearTimer();
      clearPacer();
      lastTickTs = null;
      elTimerDot.classList.remove("is-running");
      updatePlayLabel();
    }

    function updateTimerDisplay() {
      elTimer.textContent = window.SpeedReadStats.formatDuration(elapsedMs / 1000);
    }

    function updatePlayLabel() {
      if (isRunning) {
        elPlayBtn.textContent = "Pause";
      } else if (elapsedMs > 0) {
        elPlayBtn.textContent = "Resume reading";
      } else {
        elPlayBtn.textContent = "Start reading";
      }
    }

    function updateVisuals() {
      const total = tokens.length;
      const shownCount = mode === "own-pace"
        ? (isRunning || elapsedMs > 0 ? total : 0)
        : Math.min(total, currentIndex + chunkSize);

      elProgressText.textContent = `${shownCount} / ${total} words`;
      const pct = total ? (mode === "own-pace" ? (elapsedMs > 0 ? 100 : 0) : (shownCount / total) * 100) : 0;
      elProgressBar.style.width = `${Math.min(100, pct)}%`;

      if (mode === "paced") {
        wordEls.forEach((el, idx) => {
          const isActive = idx >= currentIndex && idx < currentIndex + chunkSize;
          const isPast = idx < currentIndex;
          el.classList.toggle("is-active", isActive);
          el.classList.toggle("is-past", isPast);
        });
        const activeEl = wordEls[currentIndex];
        if (activeEl && isRunning) {
          const rect = activeEl.getBoundingClientRect();
          if (rect.top < 110 || rect.bottom > window.innerHeight - 190) {
            activeEl.scrollIntoView({ block: "center", behavior: "smooth" });
          }
        }
      } else if (mode === "rsvp") {
        if (currentIndex >= total) {
          elRsvpWord.textContent = "Done!";
        } else {
          const slice = tokens.slice(currentIndex, currentIndex + chunkSize);
          elRsvpWord.innerHTML = slice.length === 1
            ? formatOrp(slice[0])
            : slice.map(formatOrp).join(" ");
        }
      } else {
        wordEls.forEach((el) => el.classList.remove("is-active", "is-past"));
      }
    }

    function scheduleNextStep() {
      if (!isRunning || mode === "own-pace") return;
      const wordsInChunk = Math.min(chunkSize, Math.max(1, tokens.length - currentIndex));
      const baseMs = (60000 / paceWpm) * wordsInChunk;
      // Add gentle natural pause after sentence-ending punctuation
      const lastWord = tokens[Math.min(tokens.length - 1, currentIndex + wordsInChunk - 1)] || "";
      let delay = baseMs;
      if (/[.!?]["'”’]?$/.test(lastWord)) delay *= 1.45;
      else if (/[,;:]["'”’]?$/.test(lastWord)) delay *= 1.18;

      pacerId = setTimeout(() => {
        if (!isRunning) return;
        currentIndex += chunkSize;
        if (currentIndex >= tokens.length) {
          currentIndex = tokens.length;
          updateVisuals();
          pause();
          if (callbacks && callbacks.onComplete) callbacks.onComplete();
          return;
        }
        updateVisuals();
        scheduleNextStep();
      }, delay);
    }

    function start() {
      if (!passage || isRunning) return;
      if (currentIndex >= tokens.length) currentIndex = 0;
      isRunning = true;
      lastTickTs = performance.now();
      elTimerDot.classList.add("is-running");
      updatePlayLabel();

      timerId = setInterval(() => {
        const now = performance.now();
        elapsedMs += now - (lastTickTs || now);
        lastTickTs = now;
        updateTimerDisplay();
      }, 200);

      updateVisuals();
      if (mode !== "own-pace") {
        scheduleNextStep();
      }
    }

    function pause() {
      if (!isRunning) return;
      const now = performance.now();
      elapsedMs += now - (lastTickTs || now);
      stopAll();
      updateTimerDisplay();
    }

    function toggle() {
      if (isRunning) pause();
      else start();
    }

    function restart() {
      stopAll();
      elapsedMs = 0;
      currentIndex = 0;
      updateTimerDisplay();
      updateVisuals();
    }

    function step(delta) {
      if (!tokens.length) return;
      currentIndex = Math.max(0, Math.min(tokens.length - 1, currentIndex + delta * chunkSize));
      updateVisuals();
    }

    function finishSession() {
      if (!passage) return null;
      if (isRunning) pause();
      const seconds = Math.max(3, elapsedMs / 1000);
      const wordCount = tokens.length;
      const wpm = window.SpeedReadStats.computeWpm(wordCount, seconds);
      return {
        passage,
        mode,
        wordCount,
        elapsedSeconds: Math.round(seconds),
        wpm
      };
    }

    return {
      loadPassage,
      setMode,
      setPace,
      setChunkSize,
      start,
      pause,
      toggle,
      restart,
      step,
      finishSession,
      getMode: () => mode,
      getPassage: () => passage,
      isRunning: () => isRunning
    };
  }

  window.SpeedReadReader = { createReader };
})();
