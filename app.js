/* OfBusiness Volume & Margin Decomposition — Interactive Public-Data Engine */

let DATA = null;
let wfChart = null;
let segChart = null;
let trendChart = null;

const STATE = {
  period: "FY25_FY26", // FY25_FY26 | FY24_FY26 | FY24_FY25
  currency: "inr",     // inr | usd
  steelProxy: "iron_ore", // iron_ore | steel_hrc
  weights: {
    metals: 55,
    polymers: 25,
    agri: 20,
  },
  apparelFY25: 1600,
};

const fmtCr = (n, signed = false) => {
  const abs = Math.abs(Math.round(n)).toLocaleString("en-IN");
  if (!signed) return `₹${abs} Cr`;
  if (Math.round(n) === 0) return "₹0 Cr";
  return `${n > 0 ? "+" : "−"}₹${abs} Cr`;
};

const fmtPct = (n, signed = true) => {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  const sign = signed && n > 0 ? "+" : n < 0 ? "−" : "";
  return `${sign}${Math.abs(n).toFixed(1)}%`;
};

const clsSign = (n) => (n > 0.05 ? "pos" : n < -0.05 ? "neg" : "");

function getPeriodKeys(period) {
  const [startFY, endFY] = period.split("_");
  return { startFY, endFY };
}

function getPricePct(commodityKey) {
  const bucket = STATE.currency === "inr" ? "pct_inr" : "pct_usd";
  return DATA.commodities[commodityKey][bucket][STATE.period] / 100.0;
}

function computeModel() {
  const { startFY, endFY } = getPeriodKeys(STATE.period);
  const fin = DATA.financials;

  const consStart = fin.consolidated_revenue[startFY];
  const consEnd = fin.consolidated_revenue[endFY];
  const consDelta = consEnd - consStart;

  const oxyStart = fin.oxyzo_revenue[startFY];
  const oxyEnd = fin.oxyzo_revenue[endFY];
  const oxyDelta = oxyEnd - oxyStart;

  const commStart = fin.commerce_revenue[startFY];
  const commEnd = fin.commerce_revenue[endFY];

  const elimStart = consStart - (commStart + oxyStart);
  const elimEnd = consEnd - (commEnd + oxyEnd);
  const elimDelta = elimEnd - elimStart;

  const appMap = {
    FY24: fin.apparel_revenue.FY24,
    FY25: STATE.apparelFY25,
    FY26: fin.apparel_revenue.FY26,
  };
  const appStart = appMap[startFY];
  const appEnd = appMap[endFY];
  const appDelta = appEnd - appStart;

  const exAppStart = commStart - appStart;
  const exAppEnd = commEnd - appEnd;
  const exAppDelta = exAppEnd - exAppStart;

  // Segment price index changes (decimal)
  const pFerrous = getPricePct(STATE.steelProxy);
  const pAlum = getPricePct("aluminum");
  const pMetals = 0.75 * pFerrous + 0.25 * pAlum;

  const pResins = getPricePct("polymers");
  const pBrent = getPricePct("crude_brent");
  const pPolymers = 0.60 * pResins + 0.40 * pBrent;

  const pAgri = getPricePct("agri_basket");
  const pCotton = getPricePct("cotton");

  const wM = STATE.weights.metals / 100;
  const wP = STATE.weights.polymers / 100;
  const wA = STATE.weights.agri / 100;

  // Weighted price change across Ex-Apparel Core Commodities
  const pExAppWeighted = wM * pMetals + wP * pPolymers + wA * pAgri;

  // Category-level allocation (holding shares constant at start/end for baseline decomposition)
  // Using exact start/end revenue per category so sum(categories) === exAppStart / exAppEnd identically
  const buildCommoditySeg = (id, name, weight, pChg, indexDesc, sourceTag) => {
    const r0 = exAppStart * weight;
    const r1 = exAppEnd * weight;
    const dR = r1 - r0;
    const priceEff = r0 * pChg;
    const volEff = dR - priceEff; // Exact residual so priceEff + volEff === dR
    const revPct = (dR / r0) * 100;
    const pureVolPct = ((1 + dR / r0) / (1 + pChg) - 1) * 100;
    return {
      id,
      name,
      badge: "Modeled Split",
      badgeCls: "modeled",
      r0,
      r1,
      dR,
      revPct,
      pChgPct: pChg * 100,
      priceEff,
      volEff,
      pureVolPct,
      assumption: `${Math.round(weight * 100)}% of Ex-Apparel Commerce · ${indexDesc} [${sourceTag}]`,
    };
  };

  const segMetals = buildCommoditySeg(
    "metals",
    "Metals (Ferrous & Aluminium)",
    wM,
    pMetals,
    `75% ${STATE.steelProxy === "iron_ore" ? "WB Iron Ore" : "FRED Steel HRC PPI"} + 25% LME Aluminium`,
    STATE.steelProxy === "iron_ore" ? "S5, S6" : "S5, S6"
  );

  const segPolymers = buildCommoditySeg(
    "polymers",
    "Polymers & Chemicals",
    wP,
    pPolymers,
    "60% FRED Plastic Resins PPI + 40% WB Brent Crude",
    "S5, S6"
  );

  const segAgri = buildCommoditySeg(
    "agri",
    "Agri & Food Processing",
    wA,
    pAgri,
    "6-item WB Agri Basket (Palm, Soy, Maize, Rice, Wheat, Sugar)",
    "S5"
  );

  // Apparel (disclosed FY24=843, FY26=3002; cotton benchmark shown for context, full delta treated as volume/M&A expansion)
  const appPriceEff = appStart * pCotton;
  const appVolEff = appDelta - appPriceEff;
  const segApparel = {
    id: "apparel",
    name: "Apparel & Textiles",
    badge: STATE.period === "FY24_FY26" ? "Disclosed Exact" : "FY25 Est.",
    badgeCls: STATE.period === "FY24_FY26" ? "disclosed" : "modeled",
    r0: appStart,
    r1: appEnd,
    dR: appDelta,
    revPct: (appDelta / appStart) * 100,
    pChgPct: pCotton * 100,
    priceEff: appPriceEff,
    volEff: appVolEff,
    pureVolPct: ((1 + appDelta / appStart) / (1 + pCotton) - 1) * 100,
    assumption:
      STATE.period === "FY24_FY26"
        ? "Exact disclosed FY24 (₹843 Cr) → FY26 (₹3,002 Cr); Cotton A Index used for price strip [S2, S5]"
        : `FY25 estimated at ₹${STATE.apparelFY25.toLocaleString("en-IN")} Cr (exact FY24=₹843, FY26=₹3,002); Cotton A Index [S2, S5]`,
  };

  // Oxyzo (Financing — not commodity indexed)
  const segOxyzo = {
    id: "oxyzo",
    name: "Oxyzo Financial Services",
    badge: "Disclosed Exact",
    badgeCls: "disclosed",
    r0: oxyStart,
    r1: oxyEnd,
    dR: oxyDelta,
    revPct: (oxyDelta / oxyStart) * 100,
    pChgPct: null,
    priceEff: 0,
    volEff: oxyDelta,
    pureVolPct: (oxyDelta / oxyStart) * 100,
    assumption: "Standalone NBFC operating revenue (AUM ₹11,822 Cr in FY26); non-commodity credit income [S3]",
  };

  // Intercompany eliminations (exact plug so sum === consolidated)
  const segElim = {
    id: "elim",
    name: "Intercompany Eliminations",
    badge: "Reconciling Line",
    badgeCls: "",
    r0: elimStart,
    r1: elimEnd,
    dR: elimDelta,
    revPct: null,
    pChgPct: null,
    priceEff: 0,
    volEff: elimDelta,
    pureVolPct: null,
    assumption: "FY26 Commerce (₹19,174) + Oxyzo (₹1,494) − Consolidated (₹20,645) = −₹23 Cr [S1, S3]",
  };

  const exAppPriceEff = segMetals.priceEff + segPolymers.priceEff + segAgri.priceEff;
  const exAppVolEff = exAppDelta - exAppPriceEff;
  const exAppRevPct = (exAppDelta / exAppStart) * 100;
  const exAppPureVolPct = ((1 + exAppDelta / exAppStart) / (1 + pExAppWeighted) - 1) * 100;

  const segments = [segMetals, segPolymers, segAgri, segApparel, segOxyzo];
  if (Math.abs(elimStart) > 0 || Math.abs(elimEnd) > 0) {
    segments.push(segElim);
  }

  // Exact Reconciliation Check
  const sumDelta = segments.reduce((acc, s) => acc + s.dR, 0);
  const sumPriceAndVol = segments.reduce((acc, s) => acc + s.priceEff + s.volEff, 0);
  const consBridgeSum = oxyDelta + appDelta + exAppPriceEff + exAppVolEff + elimDelta;
  const variance = Math.max(
    Math.abs(sumDelta - consDelta),
    Math.abs(sumPriceAndVol - consDelta),
    Math.abs(consBridgeSum - consDelta)
  );

  return {
    startFY,
    endFY,
    consStart,
    consEnd,
    consDelta,
    consPct: (consDelta / consStart) * 100,
    oxyStart,
    oxyEnd,
    oxyDelta,
    appStart,
    appEnd,
    appDelta,
    exAppStart,
    exAppEnd,
    exAppDelta,
    exAppRevPct,
    pExAppWeightedPct: pExAppWeighted * 100,
    exAppPriceEff,
    exAppVolEff,
    exAppPureVolPct,
    elimDelta,
    segments,
    variance,
  };
}

function renderVerdictAndKPIs(m) {
  const basisLabel = STATE.currency === "inr" ? "INR-adjusted" : "nominal USD";
  const steelLabel = STATE.steelProxy === "iron_ore" ? "WB Iron Ore" : "FRED Steel HRC PPI";

  let verdictHTML = "";
  if (STATE.period === "FY25_FY26") {
    const priceDir = m.pExAppWeightedPct >= 0 ? "tailwind" : "headwind";
    verdictHTML = `
      <strong>${m.startFY} → ${m.endFY} Street Read:</strong> Consolidated revenue fell <strong>${fmtPct(m.consPct)} (${fmtCr(m.consDelta, true)})</strong>, but Oxyzo grew <strong>${fmtCr(m.oxyDelta, true)}</strong> and Apparel expanded <strong>${fmtCr(m.appDelta, true)}</strong> — meaning <strong>Ex-Apparel Core Commerce fell ${fmtPct(m.exAppRevPct)} (${fmtCr(m.exAppDelta, true)})</strong>. Because ${basisLabel} commodity prices (${steelLabel}) were a <strong>${fmtPct(m.pExAppWeightedPct)} ${priceDir} (${fmtCr(m.exAppPriceEff, true)})</strong>, implied core volume &amp; SKU exits dropped <strong>${fmtPct(m.exAppPureVolPct)} (${fmtCr(m.exAppVolEff, true)})</strong> — validating management's low-margin exit narrative while raising the #1 IPO roadshow question: <em>how much is one-time pruning vs. core demand?</em>
    `;
  } else if (STATE.period === "FY24_FY26") {
    verdictHTML = `
      <strong>${m.startFY} → ${m.endFY} (2-Yr Exact Disclosed — Zero Apparel Estimate):</strong> Consolidated revenue grew <strong>${fmtPct(m.consPct)} (${fmtCr(m.consDelta, true)})</strong>, driven entirely by Apparel (<strong>₹843 Cr → ₹3,002 Cr, +256%</strong>) and Oxyzo (<strong>₹903 Cr → ₹1,494 Cr, +65%</strong>). Meanwhile, <strong>Ex-Apparel Core Commodities shrank ${fmtPct(m.exAppRevPct)} (${fmtCr(m.exAppDelta, true)})</strong> against a <strong>${fmtPct(m.pExAppWeightedPct)}</strong> ${basisLabel} price move — implying <strong>${fmtPct(m.exAppPureVolPct)}</strong> cumulative core volume/exit contraction over 2 years alongside +140 bps EBITDA expansion.
    `;
  } else {
    verdictHTML = `
      <strong>${m.startFY} → ${m.endFY} Expansion Year:</strong> Consolidated revenue grew <strong>${fmtPct(m.consPct)} (${fmtCr(m.consDelta, true)})</strong> even while ${basisLabel} commodity prices fell <strong>${fmtPct(m.pExAppWeightedPct)} (${fmtCr(m.exAppPriceEff, true)})</strong>. That implies core Ex-Apparel volume expanded <strong>${fmtPct(m.exAppPureVolPct)} (${fmtCr(m.exAppVolEff, true)})</strong> — setting the high base that management then pruned for margin in FY26.
    `;
  }
  document.getElementById("verdict-text").innerHTML = verdictHTML;

  // KPIs
  const setKpi = (valId, subId, valText, subText, cls) => {
    const el = document.getElementById(valId);
    el.textContent = valText;
    el.className = `kpi-value mono ${cls || ""}`;
    document.getElementById(subId).textContent = subText;
  };

  setKpi(
    "kpi-cons-delta",
    "kpi-cons-sub",
    `${fmtPct(m.consPct)}`,
    `${fmtCr(m.consStart)} → ${fmtCr(m.consEnd)} (${fmtCr(m.consDelta, true)})`,
    clsSign(m.consDelta)
  );

  setKpi(
    "kpi-exapp-delta",
    "kpi-exapp-sub",
    `${fmtPct(m.exAppRevPct)}`,
    `${fmtCr(m.exAppStart)} → ${fmtCr(m.exAppEnd)} (${fmtCr(m.exAppDelta, true)})`,
    clsSign(m.exAppDelta)
  );

  setKpi(
    "kpi-price-delta",
    "kpi-price-sub",
    `${fmtPct(m.pExAppWeightedPct)}`,
    `${fmtCr(m.exAppPriceEff, true)} blended (${STATE.currency.toUpperCase()} · ${steelLabel})`,
    "amber"
  );

  setKpi(
    "kpi-vol-delta",
    "kpi-vol-sub",
    `${fmtPct(m.exAppPureVolPct)}`,
    `${fmtCr(m.exAppVolEff, true)} residual (volume + SKU exits)`,
    clsSign(m.exAppVolEff)
  );

  // Reconciliation badge
  const badge = document.getElementById("reconcile-badge");
  if (m.variance < 0.01) {
    badge.textContent = "✓ Reconciled: ₹0 variance";
    badge.className = "reconcile-pill";
  } else {
    badge.textContent = `⚠ Variance: ₹${m.variance.toFixed(2)} Cr`;
    badge.className = "reconcile-pill err";
  }
}

// Custom Chart.js plugin to draw value labels cleanly on waterfall bars
const waterfallLabelPlugin = {
  id: "waterfallLabels",
  afterDatasetsDraw(chart) {
    if (chart.canvas.id !== "consolidatedWaterfallChart") return;
    const { ctx } = chart;
    const meta = chart.getDatasetMeta(0);
    const labels = chart.config._wfLabels || [];
    ctx.save();
    ctx.font = "600 11px 'JetBrains Mono', monospace";
    ctx.textAlign = "center";
    meta.data.forEach((bar, i) => {
      const text = labels[i];
      if (!text) return;
      const isTotal = i === 0 || i === meta.data.length - 1;
      ctx.fillStyle = isTotal ? "#0f2942" : "#334155";
      const yTop = Math.min(bar.y, bar.base);
      ctx.fillText(text, bar.x, yTop - 6);
    });
    ctx.restore();
  },
};
Chart.register(waterfallLabelPlugin);

function renderWaterfalls(m) {
  document.getElementById("wf-cons-title").textContent = `Consolidated Revenue Bridge: ${m.startFY} → ${m.endFY} (₹ Cr)`;
  document.getElementById("wf-seg-title").textContent = `Segment Price vs. Implied Volume: ${m.startFY} → ${m.endFY} (₹ Cr)`;

  // 1. Consolidated Floating-Bar Waterfall
  const steps = [
    { label: `${m.startFY}\nReported`, val: m.consStart, type: "total" },
    { label: "Oxyzo\nFinancing", val: m.oxyDelta, type: "step" },
    { label: "Apparel\nVertical", val: m.appDelta, type: "step" },
    { label: "Ex-Apparel\nPrice Eff.", val: m.exAppPriceEff, type: "price" },
    { label: "Implied Vol\n& SKU Exits", val: m.exAppVolEff, type: "step" },
  ];
  if (Math.abs(m.elimDelta) >= 1) {
    steps.push({ label: "Interco\nElim.", val: m.elimDelta, type: "step" });
  }
  steps.push({ label: `${m.endFY}\nReported`, val: m.consEnd, type: "total" });

  let running = 0;
  const barData = [];
  const barColors = [];
  const wfLabels = [];

  steps.forEach((s, idx) => {
    if (s.type === "total") {
      barData.push([0, s.val]);
      barColors.push("#0f2942");
      wfLabels.push(`₹${Math.round(s.val).toLocaleString("en-IN")}`);
      if (idx === 0) running = s.val;
    } else {
      const start = running;
      const end = running + s.val;
      barData.push([Math.min(start, end), Math.max(start, end)]);
      running = end;
      if (s.type === "price") {
        barColors.push("#d97706");
      } else {
        barColors.push(s.val >= 0 ? "#0f766e" : "#b91c1c");
      }
      const sign = s.val >= 0 ? "+" : "−";
      wfLabels.push(`${sign}${Math.abs(Math.round(s.val)).toLocaleString("en-IN")}`);
    }
  });

  const maxVal = Math.max(...barData.map((b) => b[1])) * 1.12;

  if (wfChart) wfChart.destroy();
  const ctx1 = document.getElementById("consolidatedWaterfallChart").getContext("2d");
  wfChart = new Chart(ctx1, {
    type: "bar",
    data: {
      labels: steps.map((s) => s.label.split("\n")),
      datasets: [
        {
          data: barData,
          backgroundColor: barColors,
          borderRadius: 4,
          borderSkipped: false,
          barPercentage: 0.62,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const s = steps[ctx.dataIndex];
              return s.type === "total"
                ? `Reported: ${fmtCr(s.val)}`
                : `Impact: ${fmtCr(s.val, true)}`;
            },
          },
        },
      },
      scales: {
        y: {
          beginAtZero: true,
          max: Math.ceil(maxVal / 2000) * 2000,
          grid: { color: "#eceae3" },
          ticks: {
            font: { family: "'JetBrains Mono', monospace", size: 11 },
            callback: (v) => `₹${(v / 1000).toFixed(0)}k`,
          },
        },
        x: {
          grid: { display: false },
          ticks: { font: { family: "'Inter', sans-serif", size: 11 } },
        },
      },
    },
  });
  wfChart.config._wfLabels = wfLabels;
  wfChart.update();

  // 2. Segment Price vs Implied Volume Split
  const plotSegs = m.segments.filter((s) => s.id !== "elim");
  if (segChart) segChart.destroy();
  const ctx2 = document.getElementById("segmentDecompChart").getContext("2d");
  segChart = new Chart(ctx2, {
    type: "bar",
    data: {
      labels: plotSegs.map((s) => s.name.replace(" (Ferrous & Aluminium)", "").replace(" Financial Services", "")),
      datasets: [
        {
          label: "Price Effect (₹ Cr)",
          data: plotSegs.map((s) => Math.round(s.priceEff)),
          backgroundColor: "#d97706",
          borderRadius: 4,
        },
        {
          label: "Implied Volume / Mix (₹ Cr)",
          data: plotSegs.map((s) => Math.round(s.volEff)),
          backgroundColor: plotSegs.map((s) => (s.volEff >= 0 ? "#0f766e" : "#b91c1c")),
          borderRadius: 4,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      indexAxis: "y",
      plugins: {
        legend: {
          position: "top",
          labels: { boxWidth: 12, font: { size: 11.5 } },
        },
        tooltip: {
          callbacks: {
            label: (ctx) => `${ctx.dataset.label}: ${fmtCr(ctx.raw, true)}`,
          },
        },
      },
      scales: {
        x: {
          grid: { color: "#eceae3" },
          ticks: {
            font: { family: "'JetBrains Mono', monospace", size: 11 },
            callback: (v) => `${v >= 0 ? "+" : "−"}₹${Math.abs(v).toLocaleString("en-IN")}`,
          },
        },
        y: {
          grid: { display: false },
          ticks: { font: { family: "'Inter', sans-serif", size: 11.5, weight: "500" } },
        },
      },
    },
  });
}

function renderSummaryTable(m) {
  document.getElementById("th-start").textContent = `${m.startFY} (₹ Cr)`;
  document.getElementById("th-end").textContent = `${m.endFY} (₹ Cr)`;

  const tbody = document.getElementById("summary-tbody");
  tbody.innerHTML = m.segments
    .map((s) => {
      const badgeHTML = s.badge ? `<span class="seg-badge ${s.badgeCls}">${s.badge}</span>` : "";
      const priceCell =
        s.pChgPct === null
          ? `<span class="mono">₹0 Cr</span><span class="cell-sub">Non-commodity</span>`
          : `<span class="mono amber">${fmtCr(s.priceEff, true)}</span><span class="cell-sub mono">${fmtPct(s.pChgPct)} idx</span>`;
      const volCell =
        s.pureVolPct === null
          ? `<span class="mono">${fmtCr(s.volEff, true)}</span><span class="cell-sub">Accounting plug</span>`
          : `<span class="mono ${clsSign(s.volEff)}">${fmtCr(s.volEff, true)}</span><span class="cell-sub mono">${fmtPct(s.pureVolPct)} pure vol</span>`;

      return `
        <tr>
          <td><span class="seg-name">${s.name}</span>${badgeHTML}</td>
          <td class="num mono">${Math.round(s.r0).toLocaleString("en-IN")}</td>
          <td class="num mono">${Math.round(s.r1).toLocaleString("en-IN")}</td>
          <td class="num">
            <span class="mono ${clsSign(s.dR)}">${fmtCr(s.dR, true)}</span>
            <span class="cell-sub mono">${fmtPct(s.revPct)}</span>
          </td>
          <td class="num">${priceCell}</td>
          <td class="num">${volCell}</td>
          <td class="assumption-cell">${s.assumption}</td>
        </tr>
      `;
    })
    .join("");

  const totalPrice = m.segments.reduce((a, s) => a + s.priceEff, 0);
  const totalVol = m.segments.reduce((a, s) => a + s.volEff, 0);

  document.getElementById("summary-tfoot").innerHTML = `
    <tr>
      <td>Consolidated Total (Reconciled)</td>
      <td class="num mono">${Math.round(m.consStart).toLocaleString("en-IN")}</td>
      <td class="num mono">${Math.round(m.consEnd).toLocaleString("en-IN")}</td>
      <td class="num">
        <span class="mono ${clsSign(m.consDelta)}">${fmtCr(m.consDelta, true)}</span>
        <span class="cell-sub mono">${fmtPct(m.consPct)}</span>
      </td>
      <td class="num">
        <span class="mono amber">${fmtCr(totalPrice, true)}</span>
        <span class="cell-sub mono">${fmtPct((totalPrice / m.consStart) * 100)} of cons.</span>
      </td>
      <td class="num">
        <span class="mono ${clsSign(totalVol)}">${fmtCr(totalVol, true)}</span>
        <span class="cell-sub mono">${fmtPct((totalVol / m.consStart) * 100)} of cons.</span>
      </td>
      <td class="assumption-cell">Sum of Price + Implied Volume = <strong>${fmtCr(totalPrice + totalVol, true)}</strong> (exact match to Reported Δ).</td>
    </tr>
  `;
}

function renderCommodityTrendChart() {
  const months = DATA.meta.months;
  const field = STATE.currency === "inr" ? "indexed_inr" : "indexed_usd";
  const fx = DATA.fx_usdinr;
  const fxBase = fx.fy_avg.FY24;
  const fxIndexed = fx.monthly.map((v) => Number(((v / fxBase) * 100).toFixed(2)));

  const datasets = [
    {
      label: STATE.steelProxy === "iron_ore" ? "Iron Ore (WB)" : "Steel HRC PPI (FRED)",
      data: DATA.commodities[STATE.steelProxy][field],
      borderColor: "#0f2942",
      backgroundColor: "#0f2942",
      borderWidth: 2.2,
      pointRadius: 0,
      tension: 0.2,
    },
    {
      label: "Aluminium (WB LME)",
      data: DATA.commodities.aluminum[field],
      borderColor: "#0f766e",
      backgroundColor: "#0f766e",
      borderWidth: 2,
      pointRadius: 0,
      tension: 0.2,
    },
    {
      label: "Polymers PPI (FRED)",
      data: DATA.commodities.polymers[field],
      borderColor: "#d97706",
      backgroundColor: "#d97706",
      borderWidth: 2,
      pointRadius: 0,
      tension: 0.2,
    },
    {
      label: "Agri 6-Item Basket (WB)",
      data: DATA.commodities.agri_basket[field],
      borderColor: "#7c3aed",
      backgroundColor: "#7c3aed",
      borderWidth: 1.8,
      pointRadius: 0,
      tension: 0.2,
    },
    {
      label: "USD/INR Spot (FRED)",
      data: fxIndexed,
      borderColor: "#b91c1c",
      backgroundColor: "#b91c1c",
      borderWidth: 1.8,
      borderDash: [5, 4],
      pointRadius: 0,
      tension: 0.2,
    },
  ];

  if (trendChart) trendChart.destroy();
  const ctx = document.getElementById("commodityTrendChart").getContext("2d");
  trendChart = new Chart(ctx, {
    type: "line",
    data: { labels: months, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: {
          position: "top",
          labels: { boxWidth: 14, font: { size: 11.5 } },
        },
        tooltip: {
          callbacks: {
            label: (c) => `${c.dataset.label}: ${c.raw.toFixed(1)}`,
          },
        },
      },
      scales: {
        y: {
          grid: { color: "#eceae3" },
          ticks: { font: { family: "'JetBrains Mono', monospace", size: 11 } },
          title: {
            display: true,
            text: `Index (FY24 Avg = 100 · ${STATE.currency.toUpperCase()})`,
            font: { size: 11 },
          },
        },
        x: {
          grid: { display: false },
          ticks: {
            maxTicksLimit: 12,
            font: { family: "'JetBrains Mono', monospace", size: 10.5 },
          },
        },
      },
    },
  });

  document.getElementById("fx-strip").innerHTML = `
    <span><strong>USD/INR FY Averages:</strong> FY24 ₹${fx.fy_avg.FY24.toFixed(2)} → FY25 ₹${fx.fy_avg.FY25.toFixed(2)} (${fmtPct(fx.pct_change.FY24_FY25)}) → FY26 ₹${fx.fy_avg.FY26.toFixed(2)} (<strong>${fmtPct(fx.pct_change.FY25_FY26)}</strong> YoY)</span>
    <span><strong>Pink Sheet Release:</strong> ${DATA.meta.pink_sheet_updated}</span>
  `;
}

function renderSources() {
  const el = document.getElementById("sources-list");
  el.innerHTML = DATA.sources
    .map(
      (s) => `
      <div class="source-item">
        <div class="source-top">
          <span class="source-id mono">${s.id}</span>
          <a href="${s.url}" target="_blank" rel="noopener noreferrer">${s.title} ↗</a>
        </div>
        <p>${s.detail}</p>
      </div>
    `
    )
    .join("");
}

function updateSliderUI() {
  document.getElementById("val-metals").textContent = `${STATE.weights.metals}%`;
  document.getElementById("val-polymers").textContent = `${STATE.weights.polymers}%`;
  document.getElementById("val-agri").textContent = `${STATE.weights.agri}%`;
  document.getElementById("agri-bar-fill").style.width = `${STATE.weights.agri}%`;
  document.getElementById("val-apparel25").textContent = `₹${STATE.apparelFY25.toLocaleString("en-IN")} Cr`;

  const appBox = document.getElementById("apparel-slider-box");
  if (STATE.period === "FY24_FY26") {
    appBox.classList.add("disabled");
    document.getElementById("note-apparel25").textContent =
      "Disabled in 2-Yr Exact mode: both FY24 (₹843 Cr) and FY26 (₹3,002 Cr) are publicly disclosed.";
  } else {
    appBox.classList.remove("disabled");
    document.getElementById("note-apparel25").textContent =
      "FY24 (₹843 Cr) & FY26 (₹3,002 Cr) are exact; switch to 2-Yr Exact to remove this estimate.";
  }

  document.getElementById("note-metals").textContent = `Indexed to 75% ${
    STATE.steelProxy === "iron_ore" ? "WB Iron Ore" : "FRED Steel HRC PPI"
  } + 25% LME Aluminium`;
}

function renderAll() {
  updateSliderUI();
  const model = computeModel();
  renderVerdictAndKPIs(model);
  renderWaterfalls(model);
  renderSummaryTable(model);
  renderCommodityTrendChart();
}

function bindEvents() {
  const bindPills = (containerId, attr, stateKey) => {
    document.getElementById(containerId).addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-" + attr + "]");
      if (!btn) return;
      document
        .querySelectorAll(`#${containerId} .pill`)
        .forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      STATE[stateKey] = btn.dataset[attr];
      renderAll();
    });
  };

  bindPills("period-toggle", "period", "period");
  bindPills("currency-toggle", "currency", "currency");
  bindPills("steel-toggle", "steel", "steelProxy");

  const sMetals = document.getElementById("slider-metals");
  const sPolymers = document.getElementById("slider-polymers");
  const sApparel = document.getElementById("slider-apparel25");

  sMetals.addEventListener("input", () => {
    let m = parseInt(sMetals.value, 10);
    let p = STATE.weights.polymers;
    if (m + p > 95) {
      p = 95 - m;
      sPolymers.value = p;
    }
    STATE.weights = { metals: m, polymers: p, agri: 100 - m - p };
    renderAll();
  });

  sPolymers.addEventListener("input", () => {
    let p = parseInt(sPolymers.value, 10);
    let m = STATE.weights.metals;
    if (m + p > 95) {
      m = 95 - p;
      sMetals.value = m;
    }
    STATE.weights = { metals: m, polymers: p, agri: 100 - m - p };
    renderAll();
  });

  sApparel.addEventListener("input", () => {
    STATE.apparelFY25 = parseInt(sApparel.value, 10);
    renderAll();
  });

  document.getElementById("btn-reset-weights").addEventListener("click", () => {
    STATE.weights = { metals: 55, polymers: 25, agri: 20 };
    STATE.apparelFY25 = 1600;
    sMetals.value = 55;
    sPolymers.value = 25;
    sApparel.value = 1600;
    renderAll();
  });
}

async function init() {
  const res = await fetch("data/decomposition.json");
  DATA = await res.json();
  renderSources();
  bindEvents();
  renderAll();
}

init().catch((err) => {
  console.error(err);
  document.getElementById("verdict-text").textContent =
    "Failed to load data/decomposition.json. Serve over HTTP (e.g. python3 -m http.server 8080).";
});
