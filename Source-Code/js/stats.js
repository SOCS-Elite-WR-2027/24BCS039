/* Pure analytics, streak, goal, and balanced-milestone calculations */
(function () {
  function countWords(text) {
    const trimmed = String(text || "").trim();
    if (!trimmed) return 0;
    return trimmed.split(/\s+/).filter(Boolean).length;
  }

  function formatDuration(seconds) {
    const s = Math.max(0, Math.round(seconds || 0));
    const mins = Math.floor(s / 60);
    const rem = s % 60;
    return String(mins).padStart(2, "0") + ":" + String(rem).padStart(2, "0");
  }

  function dateKey(isoOrDate) {
    const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function getLengthBucket(wordCount) {
    if (wordCount < 130) return "short";
    if (wordCount <= 175) return "medium";
    return "long";
  }

  function computeWpm(words, elapsedSeconds) {
    if (!words || !elapsedSeconds || elapsedSeconds < 1) return 0;
    return Math.round((words / elapsedSeconds) * 60);
  }

  function computeEffectiveWpm(wpm, comprehensionPct) {
    return Math.round((wpm * comprehensionPct) / 100);
  }

  function calculateStreaks(sessions) {
    if (!sessions.length) return { current: 0, best: 0 };
    const uniqueDays = Array.from(new Set(sessions.map((s) => dateKey(s.completedAt)))).sort();

    // Best streak across history
    let best = 1;
    let run = 1;
    for (let i = 1; i < uniqueDays.length; i++) {
      const prev = new Date(uniqueDays[i - 1] + "T12:00:00");
      const curr = new Date(uniqueDays[i] + "T12:00:00");
      const diffDays = Math.round((curr - prev) / 86400000);
      if (diffDays === 1) {
        run += 1;
        if (run > best) best = run;
      } else {
        run = 1;
      }
    }

    // Current streak ending today or yesterday
    const today = new Date();
    const todayStr = dateKey(today);
    const yest = new Date(today.getTime() - 86400000);
    const yestStr = dateKey(yest);
    const daySet = new Set(uniqueDays);

    let current = 0;
    let cursor = daySet.has(todayStr) ? today : daySet.has(yestStr) ? yest : null;
    while (cursor && daySet.has(dateKey(cursor))) {
      current += 1;
      cursor = new Date(cursor.getTime() - 86400000);
    }

    return { current, best };
  }

  function summarize(sessions, goals) {
    const todayStr = dateKey(new Date());
    const todaySessions = sessions.filter((s) => dateKey(s.completedAt) === todayStr);
    const count = sessions.length;

    const avgWpm = count
      ? Math.round(sessions.reduce((acc, s) => acc + s.wpm, 0) / count)
      : 0;
    const avgComp = count
      ? Math.round(sessions.reduce((acc, s) => acc + s.comprehension, 0) / count)
      : 0;
    const avgEffective = count
      ? Math.round(sessions.reduce((acc, s) => acc + s.effectiveWpm, 0) / count)
      : 0;

    // Delta comparing recent 3 vs earlier sessions
    let wpmDelta = null;
    if (count >= 4) {
      const recent = sessions.slice(-3);
      const older = sessions.slice(0, -3);
      const rAvg = recent.reduce((a, s) => a + s.wpm, 0) / recent.length;
      const oAvg = older.reduce((a, s) => a + s.wpm, 0) / older.length;
      wpmDelta = Math.round(rAvg - oAvg);
    }

    const streaks = calculateStreaks(sessions);
    const balancedSessions = sessions.filter((s) => s.comprehension >= (goals.targetComp || 80)).length;

    // Last 7 days array
    const weekly = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const key = dateKey(d);
      const label = d.toLocaleDateString(undefined, { weekday: "short" });
      const daySessions = sessions.filter((s) => dateKey(s.completedAt) === key);
      weekly.push({
        key,
        label,
        count: daySessions.length,
        avgComp: daySessions.length
          ? Math.round(daySessions.reduce((a, s) => a + s.comprehension, 0) / daySessions.length)
          : 0
      });
    }

    return {
      totalSessions: count,
      todaySessions: todaySessions.length,
      avgWpm,
      avgComp,
      avgEffective,
      wpmDelta,
      balancedSessions,
      streaks,
      weekly
    };
  }

  const MILESTONES = [
    {
      id: "first-session",
      icon: "🌱",
      title: "First Step",
      desc: "Complete your very first timed reading session.",
      check: (s) => s.totalSessions >= 1
    },
    {
      id: "comprehension-ace",
      icon: "🎯",
      title: "Sharp Recall",
      desc: "Score 100% comprehension on a session quiz.",
      check: (_s, list) => list.some((x) => x.comprehension === 100)
    },
    {
      id: "balanced-3",
      icon: "⚖️",
      title: "Balanced Reader",
      desc: "Finish 3 sessions at or above your comprehension goal.",
      check: (s) => s.balancedSessions >= 3
    },
    {
      id: "streak-3",
      icon: "🔥",
      title: "3-Day Rhythm",
      desc: "Practice 3 days in a row without skipping comprehension.",
      check: (s) => s.streaks.best >= 3
    },
    {
      id: "streak-7",
      icon: "🏅",
      title: "Steady Week",
      desc: "Reach a 7-day reading streak.",
      check: (s) => s.streaks.best >= 7
    },
    {
      id: "effective-250",
      icon: "🚀",
      title: "Clear Momentum",
      desc: "Hit 250+ effective WPM with 80%+ comprehension.",
      check: (_s, list) => list.some((x) => x.effectiveWpm >= 250 && x.comprehension >= 80)
    },
    {
      id: "mode-explorer",
      icon: "🧭",
      title: "Mode Explorer",
      desc: "Try Own Pace, Paced Highlight, and Focus Flash.",
      check: (_s, list) => new Set(list.map((x) => x.mode)).size >= 3
    },
    {
      id: "ten-sessions",
      icon: "📚",
      title: "Dedicated Learner",
      desc: "Complete 10 total reading sessions.",
      check: (s) => s.totalSessions >= 10
    }
  ];

  function evaluateMilestones(summary, sessions) {
    return MILESTONES.map((m) => ({
      id: m.id,
      icon: m.icon,
      title: m.title,
      desc: m.desc,
      unlocked: Boolean(m.check(summary, sessions))
    }));
  }

  /* Builds smart self-check + vocabulary cloze questions for custom user texts */
  function generateCustomQuestions(text) {
    const sentences = text
      .replace(/\s+/g, " ")
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.split(/\s+/).length >= 6);

    const stop = new Set([
      "about","after","again","before","being","below","between","could","every","first",
      "found","great","having","large","other","shall","should","since","still","their",
      "there","these","thing","think","those","through","under","using","where","which","while","would"
    ]);

    const wordsPool = Array.from(
      new Set(
        text
          .toLowerCase()
          .replace(/[^a-z\s]/g, "")
          .split(/\s+/)
          .filter((w) => w.length >= 6 && !stop.has(w))
      )
    );

    const questions = [];

    if (sentences.length >= 1 && wordsPool.length >= 4) {
      const targetSentence = sentences[Math.min(1, sentences.length - 1)];
      const matchWord = wordsPool.find((w) =>
        new RegExp("\\b" + w + "\\b", "i").test(targetSentence)
      );
      if (matchWord) {
        const blanked = targetSentence.replace(
          new RegExp("\\b" + matchWord + "\\b", "i"),
          "________"
        );
        const distractors = wordsPool.filter((w) => w !== matchWord).slice(0, 3);
        const options = [matchWord, ...distractors];
        options.sort();
        questions.push({
          question: `Which word completes this idea from your passage? "${blanked}"`,
          options,
          answer: options.indexOf(matchWord),
          explanation: `In your custom passage, the sentence used "${matchWord}".`
        });
      }
    }

    questions.push({
      question: "How clearly can you summarize the main idea of this custom passage in one sentence?",
      options: [
        "Very clearly — I can recall the main point and key details",
        "Mostly — I grasped the main idea but missed minor details",
        "Partially — I should re-read at a slightly calmer pace"
      ],
      answer: 0,
      isSelfCheck: true,
      selfScores: [100, 75, 45],
      explanation: "Self-checking after custom reading helps reinforce comprehension without pressuring speed."
    });

    return questions;
  }

  window.SpeedReadStats = {
    countWords,
    formatDuration,
    dateKey,
    getLengthBucket,
    computeWpm,
    computeEffectiveWpm,
    calculateStreaks,
    summarize,
    evaluateMilestones,
    generateCustomQuestions
  };
})();
