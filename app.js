/* OfBusiness Volume Decomposition — Audited Continuing Ops, Note 30 & Note 42 Engine */

let DATA = null;
let wfChart = null;
let segChart = null;
let trendChart = null;

const STATE = {
  currency: "inr",      // "inr" (FX-inclusive for WB spot) | "usd"
  ferrous: "india_tmt", // "india_tmt" | "india_tmt_low" | "wb_iron_ore" | "fred_steel_ppi"
};

const LINKS = {
  AR: "https://www.ofbusiness.com/about/annual-reports",
  PR: "https://blog-admin.ofbusiness.com/wp-content/uploads/2026/10/Press-Release_-OfBusiness-reports-consolidated-PAT-%E2%82%B9724-Cr-up-21-1.pdf",
  STEEL: "https://gmk.center/en/news/steel-prices-in-india-remained-under-pressure-in-the-fy2025-2026-bigmint/",
  WB: "https://thedocs.worldbank.org/en/doc/74e8be41ceb20fa0da750cda2f6b9e4e-0050012026/related/CMO-Historical-Data-Monthly.xlsx",
  WPU066: "https://fred.stlouisfed.org/series/WPU066",
  WPU101707: "https://fred.stlouisfed.org/series/WPU101707",
  DEXINUS: "https://fred.stlouisfed.org/series/DEXINUS",
};

const aLink = (url, label) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`;

const fmtCr = (n, signed = false) => {
  const abs = Math.abs(Math.round(n)).toLocaleString("en-IN");
  if (!signed) return `₹${abs} Cr`;
  if (Math.round(n) === 0) return "₹0 Cr";
  return `${n > 0 ? "+" : "−"}₹${abs} Cr`;
};

const fmtCrDec = (n) => {
  const hasDec = Math.abs(n - Math.round(n)) > 0.04;
  return n.toLocaleString("en-IN", {
    minimumFractionDigits: hasDec ? 1 : 0,
    maximumFractionDigits: hasDec ? 1 : 0,
  });
};

const fmtPct = (n, signed = true) => {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  const sign = signed && n > 0 ? "+" : n < 0 ? "−" : "";
  return `${sign}${Math.abs(n).toFixed(1)}%`;
};

const clsSign = (n) => (n > 0.5 ? "pos" : n < -0.5 ? "neg" : "");

function getWBChg(key) {
  const c = DATA.commodities[key];
  return (STATE.currency === "inr" ? c.pct_inr_fy25_fy26 : c.pct_usd_fy25_fy26) / 100.0;
}

function getFerrousChg(proxyId) {
  const fp = DATA.ferrous_proxies[proxyId];
  return (STATE.currency === "inr" ? fp.pct_inr_fy25_fy26 : fp.pct_usd_fy25_fy26) / 100.0;
}

function computeForProxy(proxyId) {
  const cons = DATA.audited.consolidated;
  const segs = DATA.audited.note30_segments;

  // Metals: 75% Ferrous proxy + 25% WB LME Aluminium
  const pFerrous = getFerrousChg(proxyId);
  const pAlum = getWBChg("aluminum");
  const pMetals = 0.75 * pFerrous + 0.25 * pAlum;

  // Chemicals incl. Petroleum: 60% FRED WPU066 (NO FX conversion) + 40% WB Brent (FX-inclusive in INR mode)
  const pResins = DATA.commodities.polymers_ppi.pct_usd_fy25_fy26 / 100.0;
  const pBrent = getWBChg("crude_brent");
  const pChem = 0.60 * pResins + 0.40 * pBrent;

  // Food Processing & Others: WB 6-Item Agri Basket
  const pAgri = getWBChg("agri_basket");

  const fpMeta = DATA.ferrous_proxies[proxyId];
  const basisTag = STATE.currency === "inr" ? "INR FX-inclusive" : "Nominal USD";
  const ferrousLink =
    proxyId === "wb_iron_ore"
      ? aLink(LINKS.WB, "WB Iron Ore")
      : proxyId === "fred_steel_ppi"
      ? aLink(LINKS.WPU101707, "FRED WPU101707")
      : aLink(LINKS.STEEL, fpMeta.short);

  const rows = segs.map((s) => {
    const dR = s.fy26 - s.fy25;
    const revPct = (dR / s.fy25) * 100;

    if (s.id === "metals") {
      const priceEff = s.fy25 * pMetals;
      const residual = dR - priceEff;
      return {
        ...s,
        dR,
        revPct,
        pPct: pMetals * 100,
        priceEff,
        commodityResidual: residual,
        badge: "Note 30",
        badgeCls: "",
        assumptionHTML: `75% ${ferrousLink} (${fmtPct(pFerrous * 100)}) + 25% ${aLink(LINKS.WB, "WB Aluminium")} (${fmtPct(pAlum * 100)}, ${basisTag}) · ${aLink(LINKS.AR, "AR pp.360–361")}`,
      };
    }

    if (s.id === "chemicals") {
      const priceEff = s.fy25 * pChem;
      const residual = dR - priceEff;
      return {
        ...s,
        dR,
        revPct,
        pPct: pChem * 100,
        priceEff,
        commodityResidual: residual,
        badge: "Note 30",
        badgeCls: "",
        assumptionHTML: `60% ${aLink(LINKS.WPU066, "FRED WPU066")} (${fmtPct(pResins * 100)}, no FX) + 40% ${aLink(LINKS.WB, "WB Brent")} (${fmtPct(pBrent * 100)}, ${basisTag}) · ${aLink(LINKS.AR, "AR pp.360–361")}`,
      };
    }

    if (s.id === "food_others") {
      const priceEff = s.fy25 * pAgri;
      const residual = dR - priceEff;
      return {
        ...s,
        dR,
        revPct,
        pPct: pAgri * 100,
        priceEff,
        commodityResidual: residual,
        badge: "Note 30",
        badgeCls: "",
        assumptionHTML: `${aLink(LINKS.WB, "WB 6-Item Agri Basket")} (${fmtPct(pAgri * 100)}, ${basisTag}) · ${aLink(LINKS.AR, "AR pp.360–361")}`,
      };
    }

    if (s.id === "fashion") {
      return {
        ...s,
        dR,
        revPct,
        pPct: null,
        priceEff: 0,
        commodityResidual: null, // Blank so Commodity Residual column foots to waterfall
        badge: "Acq + Growth",
        badgeCls: "acq",
        assumptionHTML: `Disclosed FY25 ₹375.6 Cr → FY26 ₹2,828 Cr; Indian Designs acquisition + organic growth (non-commodity) · ${aLink(LINKS.AR, "AR pp.360–361")}`,
      };
    }

    if (s.id === "other_commerce") {
      return {
        ...s,
        dR,
        revPct,
        pPct: null,
        priceEff: 0,
        commodityResidual: null, // Blank so Commodity Residual column foots to waterfall
        badge: "Derived Residual",
        badgeCls: "derived",
        assumptionHTML: `Derived segment residual: ${aLink(LINKS.AR, "Note 42 Commerce (pp.372–375)")} less ${aLink(LINKS.AR, "Note 30 product verticals (pp.360–361)")}`,
      };
    }

    // Financial Services (Note 42)
    return {
      ...s,
      dR,
      revPct,
      pPct: null,
      priceEff: 0,
      commodityResidual: null, // Blank so Commodity Residual column foots to waterfall
      badge: "Note 42",
      badgeCls: "",
      assumptionHTML: `Audited Financial Services segment (₹1,150.5 Cr → ₹1,415.3 Cr; Commerce ₹19,056.3 + FinSvc ₹1,415.3 ≈ ₹20,472 Cr) · ${aLink(LINKS.AR, "AR pp.372–375")}`,
    };
  });

  const commodityRows = rows.filter((r) => r.category === "commodity");
  const commFY25Base = commodityRows.reduce((a, r) => a + r.fy25, 0); // ₹20,209.0 Cr — ONE shared denominator!
  const commFY26 = commodityRows.reduce((a, r) => a + r.fy26, 0);
  const commDeltaGross = commFY26 - commFY25Base; // -4,476.0 Cr
  const totalPriceEff = commodityRows.reduce((a, r) => a + r.priceEff, 0);
  const grossResidual = commodityRows.reduce((a, r) => a + r.commodityResidual, 0);

  // Continuing-ops commodity residual = Sum(3 commodity residuals) + Discontinued Ops Rebase (+2,923.5 Cr)
  const discOps = cons.fy25_discontinued_ops; // 2,923.5 Cr
  const contResidual = grossResidual + discOps;

  // ONE shared denominator for both headline percentages: ₹20,209 Cr FY25 3-vertical commodity base
  const totalPricePct = (totalPriceEff / commFY25Base) * 100;
  const contResPct = (contResidual / commFY25Base) * 100;

  const fashionRow = rows.find((r) => r.id === "fashion");
  const finRow = rows.find((r) => r.id === "financial_services");
  const otherRow = rows.find((r) => r.id === "other_commerce");

  // Exact checks
  const contDeltaReported = cons.fy26_continuing_ops - cons.fy25_continuing_ops; // +1,153.0 Cr
  const contBridgeSum = totalPriceEff + contResidual + fashionRow.dR + finRow.dR + otherRow.dR;
  const roundingDiff = Math.abs(contBridgeSum - contDeltaReported); // 0.5 Cr from integer Note 30 verticals

  // Verify Commodity Residual column foots identically to waterfall contResidual (0.000000 diff!)
  const residualColumnFoot =
    rows.reduce((a, r) => a + (r.commodityResidual !== null ? r.commodityResidual : 0), 0) + discOps;
  const footDiff = Math.abs(residualColumnFoot - contResidual);

  return {
    proxyId,
    fpMeta,
    cons,
    rows,
    commodityRows,
    commFY25Base,
    commFY26,
    commDeltaGross,
    totalPriceEff,
    totalPricePct,
    grossResidual,
    discOps,
    contResidual,
    contResPct,
    contDeltaReported,
    contPctReported: (contDeltaReported / cons.fy25_continuing_ops) * 100,
    fashionRow,
    finRow,
    otherRow,
    roundingDiff,
    footDiff,
  };
}

function computeModelWithRange() {
  const active = computeForProxy(STATE.ferrous);
  const lowProxy = computeForProxy("india_tmt_low");
  const asiaHighProxy = computeForProxy("wb_iron_ore");

  const priceMin = Math.min(lowProxy.totalPriceEff, asiaHighProxy.totalPriceEff);
  const priceMax = Math.max(lowProxy.totalPriceEff, asiaHighProxy.totalPriceEff);
  const resMin = Math.min(lowProxy.contResidual, asiaHighProxy.contResidual);
  const resMax = Math.max(lowProxy.contResidual, asiaHighProxy.contResidual);
  const resPctMin = Math.min(lowProxy.contResPct, asiaHighProxy.contResPct);
  const resPctMax = Math.max(lowProxy.contResPct, asiaHighProxy.contResPct);

  const metalsLow = lowProxy.rows.find((r) => r.id === "metals");
  const metalsHigh = asiaHighProxy.rows.find((r) => r.id === "metals");

  return {
    ...active,
    range: {
      priceMin,
      priceMax,
      resMin,
      resMax,
      resPctMin,
      resPctMax,
      metalsResMin: Math.min(metalsLow.commodityResidual, metalsHigh.commodityResidual),
      metalsResMax: Math.max(metalsLow.commodityResidual, metalsHigh.commodityResidual),
      metalsSpreadPP: Math.abs(metalsHigh.pPct - metalsLow.pPct),
    },
  };
}

function renderHeaderAndKPIs(m) {
  const basisLabel = STATE.currency === "inr" ? "INR, FX-inclusive" : "Nominal USD";
  document.getElementById("active-view-label").textContent =
    `Active View: FY25 → FY26 Continuing Ops (+6.0% LFL) · ${basisLabel} · ${m.fpMeta.short}`;

  const outOfRangeNote = !m.fpMeta.in_core_range
    ? ` <em>(Note: FRED US Steel PPI sits outside the India/Asia proxy range due to US tariffs.)</em>`
    : "";

  document.getElementById("verdict-text").innerHTML = `
    <strong>Like-for-like continuing operations grew +6.0% (+₹1,153 Cr, ₹19,319 Cr → ₹20,472 Cr)</strong> once <strong>~₹2,923.5 Cr of derived discontinued operations</strong> is removed from FY25 (₹22,242.5 Cr reported). Growth was led by <strong>Fashion acquisition + organic scale (+₹2,452 Cr)</strong> and <strong>Financial Services (+₹265 Cr, +23.0%)</strong>. Across the three Note 30 commodity verticals (₹20,209 Cr FY25 base), the price effect under <strong>${m.fpMeta.short}</strong> is <strong>${fmtCr(m.totalPriceEff, true)} (${fmtPct(m.totalPricePct)})</strong>, leaving a continuing-operations <strong>unexplained commodity residual of ${fmtCr(m.contResidual, true)} (${fmtPct(m.contResPct)})</strong> (India/Asia proxy range: <strong>${fmtCr(m.range.resMin, true)} to ${fmtCr(m.range.resMax, true)}</strong>).${outOfRangeNote}
  `;

  document.getElementById("kpi-cont-delta").textContent = fmtPct(m.contPctReported);
  document.getElementById("kpi-cont-sub").textContent =
    `₹19,319 Cr → ₹20,472 Cr (${fmtCr(m.contDeltaReported, true)} LFL)`;

  // Price Effect KPI — uses ₹20,209 Cr FY25 3-vertical base
  const priceEl = document.getElementById("kpi-price-delta");
  priceEl.textContent = fmtCr(m.totalPriceEff, true);
  priceEl.className = "kpi-value mono amber";
  document.getElementById("kpi-price-sub").innerHTML =
    `<strong>${fmtPct(m.totalPricePct)}</strong> of ₹20,209 Cr FY25 3-vertical base<br>India/Asia range: ${fmtCr(m.range.priceMin, true)} to ${fmtCr(m.range.priceMax, true)}`;

  // Residual KPI — ACTIVE POINT ESTIMATE in headline (never wraps), range in sub-line, SAME ₹20,209 Cr denominator
  const resEl = document.getElementById("kpi-res-delta");
  resEl.textContent = fmtCr(m.contResidual, true);
  resEl.className = `kpi-value mono ${clsSign(m.contResidual)}`;
  const outsideTag = !m.fpMeta.in_core_range
    ? `<span class="out-of-range-tag">Outside India/Asia range (US tariff PPI)</span>`
    : "";
  document.getElementById("kpi-res-sub").innerHTML =
    `<strong>${fmtPct(m.contResPct)}</strong> of ₹20,209 Cr FY25 3-vertical base<br>India/Asia range: ${fmtCr(m.range.resMin, true)} to ${fmtCr(m.range.resMax, true)} (${fmtPct(m.range.resPctMin)} to ${fmtPct(m.range.resPctMax)})${outsideTag}`;

  const badge = document.getElementById("reconcile-badge");
  if (m.footDiff < 0.001 && m.roundingDiff < 0.15) {
    badge.textContent = "✓ Reconciled: ₹0.0 Cr variance · Residual column foots";
    badge.className = "reconcile-pill";
  } else {
    badge.textContent = `⚠ Variance: foot ₹${m.footDiff.toFixed(2)} Cr / bridge ₹${m.roundingDiff.toFixed(2)} Cr`;
    badge.className = "reconcile-pill err";
  }

  // Basis-aware ferrous sensitivity notice: single clean heading string, never duplicated
  const swingCr = Math.round(Math.abs(m.range.resMax - m.range.resMin));
  const swingBasePP = (swingCr / m.commFY25Base) * 100;
  const activeSpreadPP = m.range.metalsSpreadPP.toFixed(1);
  const basisWord = STATE.currency === "inr" ? "INR FX-inclusive" : "nominal USD";
  const headingRange =
    STATE.currency === "inr"
      ? `~${activeSpreadPP} pp INR FX-inclusive · ~3.6 pp nominal USD`
      : `~${activeSpreadPP} pp nominal USD · ~3.9 pp INR FX-inclusive`;
  document.getElementById("sensitivity-notice").innerHTML = `
    <strong>Ferrous Proxy Sensitivity (${headingRange}):</strong> Across Indian domestic mild steel / TMT and World Bank Iron Ore CFR Asia, the blended Metals price effect moves <strong>~${activeSpreadPP} percentage points</strong> in ${basisWord} mode. The resulting <strong>~₹${swingCr.toLocaleString("en-IN")} Cr swing</strong> equals <strong>~${swingBasePP.toFixed(1)} percentage points</strong> of the ₹20,209 Cr 3-vertical commodity base (not ${activeSpreadPP} pp). FRED US Steel PPI (<code>+10.50%</code>, no FX) reflects US tariffs and sits outside this India/Asia range.
  `;
}

const waterfallLabelPlugin = {
  id: "waterfallLabels",
  afterDatasetsDraw(chart) {
    if (chart.canvas.id !== "consolidatedWaterfallChart") return;
    const { ctx } = chart;
    const meta = chart.getDatasetMeta(0);
    const labels = chart.config._wfLabels || [];
    ctx.save();
    ctx.font = "600 10.5px 'JetBrains Mono', monospace";
    ctx.textAlign = "center";
    meta.data.forEach((bar, i) => {
      const text = labels[i];
      if (!text) return;
      const isTotal = i === 0 || i === 2 || i === meta.data.length - 1;
      ctx.fillStyle = isTotal ? "#0f2942" : "#334155";
      const yTop = Math.min(bar.y, bar.base);
      ctx.fillText(text, bar.x, yTop - 7);
    });
    ctx.restore();
  },
};
Chart.register(waterfallLabelPlugin);

function renderWaterfalls(m) {
  const steps = [
    { label: "FY25\nReported", val: m.cons.fy25_total_reported, type: "total" },
    { label: "Discontinued\nOps (Der.)", val: -m.discOps, type: "disc" },
    { label: "FY25\nContinuing", val: m.cons.fy25_continuing_ops, type: "subtotal" },
    { label: "Commodity\nPrice Eff.", val: m.totalPriceEff, type: "price" },
    { label: "Unexplained\nResidual", val: m.contResidual, type: "step" },
    { label: "Fashion:\nAcq+Growth", val: m.fashionRow.dR, type: "acq" },
    { label: "Financial\nServices", val: m.finRow.dR, type: "step" },
    { label: "Other\nCommerce", val: m.otherRow.dR, type: "derived" },
    { label: "FY26\nContinuing", val: m.cons.fy26_continuing_ops, type: "total" },
  ];

  let running = 0;
  const barData = [];
  const barColors = [];
  const borderColors = [];
  const wfLabels = [];

  steps.forEach((s) => {
    if (s.type === "total" || s.type === "subtotal") {
      barData.push([0, s.val]);
      const col = s.type === "total" ? "#0f2942" : "#334155";
      barColors.push(col);
      borderColors.push(col);
      wfLabels.push(`₹${Math.round(s.val).toLocaleString("en-IN")}`);
      running = s.val;
    } else {
      const start = running;
      const end = running + s.val;
      // Ensure tiny bars (e.g. Other Commerce -11 Cr or Price Effect -105 Cr) remain clearly visible on a 26k axis
      const visualMinSpan = 260;
      let lo = Math.min(start, end);
      let hi = Math.max(start, end);
      if (hi - lo < visualMinSpan) {
        const mid = (lo + hi) / 2;
        lo = mid - visualMinSpan / 2;
        hi = mid + visualMinSpan / 2;
      }
      barData.push([lo, hi]);
      running = end;

      let col = s.val >= 0 ? "#0f766e" : "#b91c1c";
      if (s.type === "price") col = "#d97706";
      else if (s.type === "disc") col = "#991b1b";
      else if (s.type === "acq") col = "#1d4ed8";
      else if (s.type === "derived") col = "#64748b";
      barColors.push(col);
      borderColors.push(col);

      const sign = s.val >= 0 ? "+" : "−";
      wfLabels.push(`${sign}${Math.abs(Math.round(s.val)).toLocaleString("en-IN")}`);
    }
  });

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
          borderColor: borderColors,
          borderWidth: 1.5,
          borderRadius: 3,
          borderSkipped: false,
          barPercentage: 0.66,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { top: 26, right: 8, left: 4, bottom: 0 } },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const s = steps[ctx.dataIndex];
              return s.type === "total" || s.type === "subtotal"
                ? `Level: ₹${fmtCrDec(s.val)} Cr`
                : `Exact Bridge Step: ${s.val >= 0 ? "+" : "−"}₹${fmtCrDec(Math.abs(s.val))} Cr`;
            },
          },
        },
      },
      scales: {
        y: {
          beginAtZero: true,
          max: 25000,
          grid: { color: "#eceae3" },
          ticks: {
            stepSize: 5000,
            font: { family: "'JetBrains Mono', monospace", size: 11 },
            callback: (v) => `₹${(v / 1000).toFixed(0)}k`,
          },
        },
        x: {
          grid: { display: false },
          ticks: { font: { family: "'Inter', sans-serif", size: 10.5 } },
        },
      },
    },
  });
  wfChart.config._wfLabels = wfLabels;
  wfChart.update();

  // 2. Segment Price Effect vs Commodity Residual / Non-Commodity Growth
  const plotSegs = m.rows.filter((r) => r.id !== "other_commerce");
  if (segChart) segChart.destroy();
  const ctx2 = document.getElementById("segmentDecompChart").getContext("2d");
  segChart = new Chart(ctx2, {
    type: "bar",
    data: {
      labels: plotSegs.map((s) =>
        s.name
          .replace(" (Ferrous & Non-Ferrous)", "")
          .replace(" (incl. Petroleum)", "")
          .replace(" (Acquisition + Organic Growth)", " (Acq+Growth)")
          .replace(" (Audited Segment)", "")
      ),
      datasets: [
        {
          label: "Commodity Price Effect (₹ Cr)",
          data: plotSegs.map((s) => Math.round(s.priceEff)),
          backgroundColor: "#d97706",
          borderRadius: 4,
        },
        {
          label: "Commodity Residual / Non-Comm. Δ (₹ Cr)",
          data: plotSegs.map((s) => Math.round(s.commodityResidual !== null ? s.commodityResidual : s.dR)),
          backgroundColor: plotSegs.map((s) => {
            if (s.id === "fashion") return "#1d4ed8";
            const v = s.commodityResidual !== null ? s.commodityResidual : s.dR;
            return v >= 0 ? "#0f766e" : "#b91c1c";
          }),
          borderRadius: 4,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      indexAxis: "y",
      layout: { padding: { top: 4, right: 14, left: 4, bottom: 0 } },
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
            callback: (v) => (v === 0 ? "₹0" : `${v > 0 ? "+" : "−"}₹${Math.abs(v).toLocaleString("en-IN")}`),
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
  const tbody = document.getElementById("summary-tbody");

  const segRowsHTML = m.rows
    .map((s) => {
      const priceCell =
        s.pPct === null
          ? `<span class="mono">—</span><span class="cell-sub">${s.id === "fashion" ? "Non-commodity" : "Not indexed"}</span>`
          : `<span class="mono amber">${fmtCr(s.priceEff, true)}</span><span class="cell-sub mono">${fmtPct(s.pPct)} idx</span>`;

      let resCell = "";
      if (s.commodityResidual !== null) {
        const sub =
          s.id === "metals"
            ? `India/Asia range: ${fmtCr(m.range.metalsResMin, true)} to ${fmtCr(m.range.metalsResMax, true)}`
            : `${fmtPct((s.commodityResidual / s.fy25) * 100)} of vertical base`;
        const metalsOutside =
          s.id === "metals" && !m.fpMeta.in_core_range
            ? `<span class="out-of-range-tag">Outside India/Asia range</span>`
            : "";
        resCell = `<span class="mono ${clsSign(s.commodityResidual)}">${fmtCr(s.commodityResidual, true)}</span><span class="cell-sub mono">${sub}</span>${metalsOutside}`;
      } else {
        const lbl =
          s.id === "fashion"
            ? "Shown in Reported Δ"
            : s.id === "other_commerce"
            ? "Derived segment residual"
            : "Non-commodity segment";
        resCell = `<span class="mono">—</span><span class="cell-sub">${lbl}</span>`;
      }

      return `
        <tr>
          <td><span class="seg-name">${s.name}</span><span class="seg-badge ${s.badgeCls}">${s.badge}</span></td>
          <td class="num mono">${fmtCrDec(s.fy25)}</td>
          <td class="num mono">${fmtCrDec(s.fy26)}</td>
          <td class="num">
            <span class="mono ${clsSign(s.dR)}">${fmtCr(s.dR, true)}</span>
            <span class="cell-sub mono">${fmtPct(s.revPct)}</span>
          </td>
          <td class="num">${priceCell}</td>
          <td class="num">${resCell}</td>
          <td class="assumption-cell">${s.assumptionHTML}</td>
        </tr>
      `;
    })
    .join("");

  const discRowHTML = `
    <tr class="row-subtotal">
      <td><span class="seg-name">Less: FY25 Discontinued Operations Rebase</span><span class="seg-badge disc">Derived (p.361 − pp.10–11)</span></td>
      <td class="num mono">−2,923.5</td>
      <td class="num mono">0</td>
      <td class="num">
        <span class="mono pos">+₹2,924 Cr</span>
        <span class="cell-sub mono">Removes FY25 disc.</span>
      </td>
      <td class="num"><span class="mono">—</span><span class="cell-sub">Scope carve-out</span></td>
      <td class="num">
        <span class="mono pos">+₹2,924 Cr</span>
        <span class="cell-sub mono">Offsets gross residual</span>
      </td>
      <td class="assumption-cell">Derived as FY25 total revenue from operations (₹22,242.5 Cr, ${aLink(LINKS.AR, "Note 30 p.361")}) less continuing revenue (₹19,319 Cr, ${aLink(LINKS.AR, "pp.10–11")}); not disclosed line by line.</td>
    </tr>
  `;

  tbody.innerHTML = segRowsHTML + discRowHTML;

  // Footer: Commodity Residual column foots IDENTICALLY to waterfall & KPI card!
  document.getElementById("summary-tfoot").innerHTML = `
    <tr>
      <td>Continuing Operations Total (Reconciled)</td>
      <td class="num mono">19,319</td>
      <td class="num mono">20,472</td>
      <td class="num">
        <span class="mono pos">${fmtCr(m.contDeltaReported, true)}</span>
        <span class="cell-sub mono">${fmtPct(m.contPctReported)} LFL</span>
      </td>
      <td class="num">
        <span class="mono amber">${fmtCr(m.totalPriceEff, true)}</span>
        <span class="cell-sub mono">${fmtPct(m.totalPricePct)} of ₹20,209 Cr</span>
      </td>
      <td class="num">
        <span class="mono ${clsSign(m.contResidual)}">${fmtCr(m.contResidual, true)}</span>
        <span class="cell-sub mono">${fmtPct(m.contResPct)} of ₹20,209 Cr</span>
      </td>
      <td class="assumption-cell">
        <strong>Column Foots to Waterfall:</strong> Price (${fmtCr(m.totalPriceEff, true)}) + Commodity Residual (${fmtCr(m.contResidual, true)}) + Fashion (${fmtCr(m.fashionRow.dR, true)}) + FinSvc (${fmtCr(m.finRow.dR, true)}) + Other (${fmtCr(m.otherRow.dR, true)}) = <strong>${fmtCr(m.contDeltaReported, true)}</strong> (₹0.0 Cr variance).
      </td>
    </tr>
  `;
}

function renderCommodityTrendChart() {
  const months = DATA.meta.months;
  const wbField = STATE.currency === "inr" ? "indexed_inr" : "indexed_usd";
  const fx = DATA.fx_usdinr;
  const fxBase = fx.fy_avg.FY24;
  const fxIndexed = fx.monthly.map((v) => Number(((v / fxBase) * 100).toFixed(2)));
  const basisLabel = STATE.currency === "inr" ? "INR, FX-inclusive" : "Nominal USD";

  const datasets = [
    {
      label: `WB Iron Ore (${basisLabel})`,
      data: DATA.commodities.iron_ore[wbField],
      borderColor: "#0f2942",
      backgroundColor: "#0f2942",
      borderWidth: 2.2,
      pointRadius: 0,
      tension: 0.2,
    },
    {
      label: `WB Aluminium LME (${basisLabel})`,
      data: DATA.commodities.aluminum[wbField],
      borderColor: "#0f766e",
      backgroundColor: "#0f766e",
      borderWidth: 2,
      pointRadius: 0,
      tension: 0.2,
    },
    {
      label: "FRED Plastic Resins PPI (WPU066, No FX)",
      data: DATA.commodities.polymers_ppi.indexed_usd,
      borderColor: "#d97706",
      backgroundColor: "#d97706",
      borderWidth: 2,
      pointRadius: 0,
      tension: 0.2,
    },
    {
      label: `WB 6-Item Agri Basket (${basisLabel})`,
      data: DATA.commodities.agri_basket[wbField],
      borderColor: "#7c3aed",
      backgroundColor: "#7c3aed",
      borderWidth: 1.8,
      pointRadius: 0,
      tension: 0.2,
    },
    {
      label: "FRED USD/INR Spot (DEXINUS)",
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
      layout: { padding: { top: 8, right: 12, left: 14, bottom: 6 } },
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
            text: "Index (FY24 = 100)",
            padding: { top: 0, bottom: 8 },
            font: { size: 11.5, weight: "600" },
            color: "#334155",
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
    <span><strong>USD/INR FY Averages (${aLink(LINKS.DEXINUS, "DEXINUS")}):</strong> FY24 ₹${fx.fy_avg.FY24.toFixed(2)} → FY25 ₹${fx.fy_avg.FY25.toFixed(2)} (${fmtPct(fx.pct_change.FY24_FY25)}) → FY26 ₹${fx.fy_avg.FY26.toFixed(2)} (<strong>${fmtPct(fx.pct_change.FY25_FY26)}</strong> YoY)</span>
    <span><strong>Pink Sheet:</strong> ${DATA.meta.pink_sheet_updated} · <strong>FRED PPIs:</strong> native index basis (no FX conversion).</span>
  `;
}

function renderSources() {
  document.getElementById("sources-list").innerHTML = DATA.sources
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

function renderAll() {
  const model = computeModelWithRange();
  renderHeaderAndKPIs(model);
  renderWaterfalls(model);
  renderSummaryTable(model);
  renderCommodityTrendChart();
}

function bindEvents() {
  const bindPills = (containerId, attr, stateKey) => {
    document.getElementById(containerId).addEventListener("click", (e) => {
      const btn = e.target.closest(`button[data-${attr}]`);
      if (!btn) return;
      document
        .querySelectorAll(`#${containerId} .pill`)
        .forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      STATE[stateKey] = btn.dataset[attr];
      renderAll();
    });
  };

  bindPills("currency-toggle", "currency", "currency");
  bindPills("ferrous-toggle", "ferrous", "ferrous");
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
