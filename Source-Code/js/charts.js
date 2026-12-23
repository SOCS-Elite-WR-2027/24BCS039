/* Crisp, responsive inline SVG charts for SpeedRead Trainer */
(function () {
  function renderTrendChart(container, sessions, targetWpm) {
    if (!container) return;
    if (!sessions.length) {
      container.innerHTML = `<div class="chart-empty">Complete your first reading session to see WPM &amp; comprehension trends over time.</div>`;
      return;
    }

    const recent = sessions.slice(-14);
    const w = 680;
    const h = 230;
    const padL = 44;
    const padR = 44;
    const padT = 20;
    const padB = 34;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    const maxWpm = Math.max(targetWpm || 280, ...recent.map((s) => s.wpm), 200) + 40;
    const minWpm = Math.max(0, Math.min(...recent.map((s) => s.wpm), 120) - 30);

    const xFor = (i) => recent.length === 1 ? padL + plotW / 2 : padL + (i / (recent.length - 1)) * plotW;
    const yWpm = (v) => padT + plotH - ((v - minWpm) / (maxWpm - minWpm)) * plotH;
    const yComp = (v) => padT + plotH - (v / 100) * plotH;

    const wpmPoints = recent.map((s, i) => `${xFor(i).toFixed(1)},${yWpm(s.wpm).toFixed(1)}`).join(" ");
    const compPoints = recent.map((s, i) => `${xFor(i).toFixed(1)},${yComp(s.comprehension).toFixed(1)}`).join(" ");

    const areaPath = recent.length > 1
      ? `M ${xFor(0)},${padT + plotH} L ${recent.map((s, i) => `${xFor(i)},${yWpm(s.wpm)}`).join(" L ")} L ${xFor(recent.length - 1)},${padT + plotH} Z`
      : "";

    const targetY = yWpm(targetWpm || 280);
    const gridLines = [0, 0.25, 0.5, 0.75, 1].map((t) => {
      const y = padT + t * plotH;
      const wLabel = Math.round(maxWpm - t * (maxWpm - minWpm));
      const cLabel = Math.round(100 - t * 100);
      return `
        <line x1="${padL}" y1="${y}" x2="${w - padR}" y2="${y}" stroke="var(--border)" stroke-dasharray="3 4" />
        <text x="${padL - 8}" y="${y + 4}" text-anchor="end" fill="var(--text-muted)" font-size="11">${wLabel}</text>
        <text x="${w - padR + 8}" y="${y + 4}" text-anchor="start" fill="var(--text-muted)" font-size="11">${cLabel}%</text>
      `;
    }).join("");

    const dotsWpm = recent.map((s, i) => `
      <circle cx="${xFor(i)}" cy="${yWpm(s.wpm)}" r="4.5" fill="var(--accent)" stroke="var(--surface)" stroke-width="2">
        <title>${s.title}: ${s.wpm} WPM</title>
      </circle>
    `).join("");

    const dotsComp = recent.map((s, i) => `
      <circle cx="${xFor(i)}" cy="${yComp(s.comprehension)}" r="4" fill="var(--amber)" stroke="var(--surface)" stroke-width="2">
        <title>${s.title}: ${s.comprehension}% comprehension</title>
      </circle>
    `).join("");

    const xLabels = recent.map((s, i) => {
      if (recent.length > 8 && i % 2 === 1 && i !== recent.length - 1) return "";
      const d = new Date(s.completedAt);
      const lbl = `${d.getMonth() + 1}/${d.getDate()}`;
      return `<text x="${xFor(i)}" y="${h - 10}" text-anchor="middle" fill="var(--text-muted)" font-size="11">${lbl}</text>`;
    }).join("");

    container.innerHTML = `
      <svg class="chart-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Reading speed and comprehension trend chart">
        ${gridLines}
        <line x1="${padL}" y1="${targetY}" x2="${w - padR}" y2="${targetY}" stroke="var(--emerald)" stroke-width="1.5" stroke-dasharray="6 4" opacity="0.8" />
        <text x="${padL + 6}" y="${Math.max(14, targetY - 6)}" fill="var(--emerald)" font-size="10.5" font-weight="700">Goal ${targetWpm} WPM</text>
        ${areaPath ? `<path d="${areaPath}" fill="var(--accent)" opacity="0.1" />` : ""}
        ${recent.length > 1 ? `<polyline fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="${wpmPoints}" />` : ""}
        ${recent.length > 1 ? `<polyline fill="none" stroke="var(--amber)" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" stroke-dasharray="5 3" points="${compPoints}" />` : ""}
        ${dotsWpm}
        ${dotsComp}
        ${xLabels}
      </svg>
    `;
  }

  function renderWeeklyChart(container, weekly, dailyGoal) {
    if (!container) return;
    const w = 360;
    const h = 210;
    const padL = 22;
    const padR = 16;
    const padT = 22;
    const padB = 34;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const maxVal = Math.max(dailyGoal || 2, ...weekly.map((d) => d.count), 2);
    const slotW = plotW / weekly.length;
    const barW = Math.min(30, slotW * 0.56);

    const goalY = padT + plotH - ((dailyGoal || 2) / maxVal) * plotH;

    const bars = weekly.map((d, i) => {
      const barH = Math.max(4, (d.count / maxVal) * plotH);
      const x = padL + i * slotW + (slotW - barW) / 2;
      const y = padT + plotH - barH;
      const fill = d.count >= dailyGoal ? "var(--emerald)" : d.count > 0 ? "var(--accent)" : "var(--surface-alt)";
      return `
        <rect x="${x}" y="${y}" width="${barW}" height="${barH}" rx="6" fill="${fill}">
          <title>${d.label}: ${d.count} session(s)</title>
        </rect>
        <text x="${x + barW / 2}" y="${h - 12}" text-anchor="middle" fill="var(--text-muted)" font-size="11">${d.label}</text>
        ${d.count > 0 ? `<text x="${x + barW / 2}" y="${y - 6}" text-anchor="middle" fill="var(--text)" font-size="11" font-weight="700">${d.count}</text>` : ""}
      `;
    }).join("");

    container.innerHTML = `
      <svg class="chart-svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="Last 7 days practice sessions bar chart">
        <line x1="${padL}" y1="${goalY}" x2="${w - padR}" y2="${goalY}" stroke="var(--emerald)" stroke-dasharray="4 4" opacity="0.7" />
        ${bars}
      </svg>
    `;
  }

  function renderBalanceRing(container, avgComp, targetComp) {
    if (!container) return;
    const pct = Math.max(0, Math.min(100, avgComp || 0));
    const r = 68;
    const circ = 2 * Math.PI * r;
    const dash = (pct / 100) * circ;
    const color = pct >= targetComp ? "var(--emerald)" : pct >= 65 ? "var(--amber)" : "var(--accent)";
    const msg = !avgComp
      ? "Take a quiz to begin"
      : pct >= targetComp
      ? "Healthy comprehension balance!"
      : "Ease pace slightly to lift recall";

    container.innerHTML = `
      <svg class="chart-svg" viewBox="0 0 220 190" style="max-width:240px" role="img" aria-label="Comprehension balance gauge showing ${pct}%">
        <circle cx="110" cy="90" r="${r}" fill="none" stroke="var(--surface-alt)" stroke-width="16" />
        <circle cx="110" cy="90" r="${r}" fill="none" stroke="${color}" stroke-width="16"
          stroke-linecap="round" stroke-dasharray="${dash} ${circ}" transform="rotate(-90 110 90)" />
        <text x="110" y="88" text-anchor="middle" fill="var(--text)" font-size="30" font-weight="800">${avgComp ? pct + "%" : "—"}</text>
        <text x="110" y="109" text-anchor="middle" fill="var(--text-muted)" font-size="11.5">Avg comprehension</text>
        <text x="110" y="176" text-anchor="middle" fill="var(--text-muted)" font-size="11.5" font-weight="600">${msg}</text>
      </svg>
    `;
  }

  window.SpeedReadCharts = {
    renderTrendChart,
    renderWeeklyChart,
    renderBalanceRing
  };
})();
