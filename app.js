/* OfBusiness Volume Decomposition — Audited Continuing Ops & Note 30 Engine */

let DATA = null;
let wfChart = null;
let segChart = null;
let trendChart = null;

const STATE = {
  currency: "inr",          // "inr" (FX-inclusive for WB spot) | "usd"
  ferrous: "india_tmt",     // "india_tmt" | "india_tmt_low" | "wb_iron_ore" | "fred_steel_ppi"
};

const fmtCr = (n, signed = false) => {
  const abs = Math.abs(Math.round(n)).toLocaleString("en-IN");
  if (!signed) return `₹${abs} Cr`;
  if (Math.round(n) === 0) return "₹0 Cr";
  return `${n > 0 ? "+" : "−"}₹${abs} Cr`;
};

const fmtCrExact = (n) => {
  const isHalf = Math.abs(n - Math.round(n)) > 0.05;
  return n.toLocaleString("en-IN", {
    minimumFractionDigits: isHalf ? 1 : 0,
    maximumFractionDigits: isHalf ? 1 : 0,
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

  // Chemicals incl. Petroleum: 60% FRED WPU066 (NO FX conversion!) + 40% WB Brent (FX-inclusive in INR mode)
  const pResins = DATA.commodities.polymers_ppi.pct_usd_fy25_fy26 / 100.0;
  const pBrent = getWBChg("crude_brent");
  const pChem = 0.60 * pResins + 0.40 * pBrent;

  // Food Processing & Others: WB 6-item Agri Basket
  const pAgri = getWBChg("agri_basket");

  const fpMeta = DATA.ferrous_proxies[proxyId];
  const basisTag = STATE.currency === "inr" ? "INR (FX-inclusive)" : "Nominal USD";

  const rows = segs.map((s) => {
    const dR = s.fy26 - s.fy25;
    const revPct = (dR / s.fy25) * 100;

    if (s.id === "metals") {
      const priceEff = s.fy25 * pMetals;
      const residual = dR - priceEff;
      const pureResPct = ((1 + dR / s.fy25) / (1 + pMetals) - 1) * 100;
      return {
        ...s,
        dR,
        revPct,
        pPct: pMetals * 100,
        priceEff,
        residual,
        pureResPct,
        badge: "Note 30",
        badgeCls: "",
        assumption: `75% ${fpMeta.short} (${fmtPct(pFerrous * 100)}) + 25% WB Aluminium (${fmtPct(pAlum * 100)}, ${basisTag}) [AR-FY26, IND-STEEL, WB-PINK]`,
      };
    }

    if (s.id === "chemicals") {
      const priceEff = s.fy25 * pChem;
      const residual = dR - priceEff;
      const pureResPct = ((1 + dR / s.fy25) / (1 + pChem) - 1) * 100;
      return {
        ...s,
        dR,
        revPct,
        pPct: pChem * 100,
        priceEff,
        residual,
        pureResPct,
        badge: "Note 30",
        badgeCls: "",
        assumption: `60% FRED WPU066 (${fmtPct(pResins * 100)}, no FX conv.) + 40% WB Brent (${fmtPct(pBrent * 100)}, ${basisTag}) [AR-FY26, FRED-WPU066, WB-PINK]`,
      };
    }

    if (s.id === "food_others") {
      const priceEff = s.fy25 * pAgri;
      const residual = dR - priceEff;
      const pureResPct = ((1 + dR / s.fy25) / (1 + pAgri) - 1) * 100;
      return {
        ...s,
        dR,
        revPct,
        pPct: pAgri * 100,
        priceEff,
        residual,
        pureResPct,
        badge: "Note 30",
        badgeCls: "",
        assumption: `WB 6-Item Agri Basket (${fmtPct(pAgri * 100)}, ${basisTag}) [AR-FY26, WB-PINK]`,
      };
    }

    if (s.id === "fashion") {
      return {
        ...s,
        dR,
        revPct,
        pPct: null,
        priceEff: 0,
        residual: dR,
        pureResPct: null,
        badge: "Acq + Growth",
        badgeCls: "acq",
        assumption: `Disclosed FY25 ₹375.6 Cr → FY26 ₹2,828 Cr; Indian Designs acquisition + organic growth (excluded from commodity volume) [AR-FY26]`,
      };
    }

    if (s.id === "financial_services") {
      return {
        ...s,
        dR,
        revPct,
        pPct: null,
        priceEff: 0,
        residual: dR,
        pureResPct: null,
        badge: "Note 30 Segment",
        badgeCls: "",
        assumption: `Audited Financial Services segment (₹1,415 Cr + ₹19,056 Cr Commerce = ₹20,472 Cr; zero eliminations plug) [AR-FY26]`,
      };
    }

    return {
      ...s,
      dR,
      revPct,
      pPct: null,
      priceEff: 0,
      residual: dR,
      pureResPct: null,
      badge: "Commerce Other",
      badgeCls: "",
      assumption: s.source_ref + " [AR-FY26]",
    };
  });

  const commodityRows = rows.filter((r) => r.category === "commodity");
  const commFY25 = commodityRows.reduce((a, r) => a + r.fy25, 0);
  const commFY26 = commodityRows.reduce((a, r) => a + r.fy26, 0);
  const commDeltaGross = commFY26 - commFY25;
  const totalPriceEff = commodityRows.reduce((a, r) => a + r.priceEff, 0);
  const grossResidual = commDeltaGross - totalPriceEff;

  // Continuing-operations unexplained residual (after carving out ₹2,922 Cr discontinued ops from FY25 base)
  const discOps = cons.fy25_discontinued_ops;
  const contResidual = grossResidual + discOps;
  const contCommodityBase = commFY25 - discOps; // FY25 continuing commodity base proxy
  const totalPricePct = (totalPriceEff / commFY25) * 100;
  const contResPct = (contResidual / contCommodityBase) * 100;

  const fashionRow = rows.find((r) => r.id === "fashion");
  const finRow = rows.find((r) => r.id === "financial_services");
  const otherRow = rows.find((r) => r.id === "other_commerce");

  // Exact Reconciliation Check on BOTH bases
  const contDeltaReported = cons.fy26_continuing_ops - cons.fy25_continuing_ops; // +1,153
  const contBridgeSum = totalPriceEff + contResidual + fashionRow.dR + finRow.dR + otherRow.dR;
  const totalReportedDelta = cons.fy26_continuing_ops - cons.fy25_total_reported; // -1,769
  const totalBridgeSum = -discOps + contBridgeSum;
  const rowSumDelta = rows.reduce((a, r) => a + r.dR, 0);

  const variance = Math.max(
    Math.abs(contBridgeSum - contDeltaReported),
    Math.abs(totalBridgeSum - totalReportedDelta),
    Math.abs(rowSumDelta - totalReportedDelta)
  );

  return {
    proxyId,
    fpMeta,
    cons,
    rows,
    commodityRows,
    commFY25,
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
    variance,
  };
}

function computeModelWithRange() {
  const active = computeForProxy(STATE.ferrous);
  // India/Asia range across domestic TMT Low (-4%) and WB Iron Ore Asia (+1.15% INR)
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
      metalsResMin: Math.min(metalsLow.residual, metalsHigh.residual),
      metalsResMax: Math.max(metalsLow.residual, metalsHigh.residual),
      metalsPriceSpreadPP: Math.abs(metalsHigh.pPct - metalsLow.pPct),
    },
  };
}

function renderHeaderAndKPIs(m) {
  const basisLabel = STATE.currency === "inr" ? "INR (FX-inclusive)" : "Nominal USD";
  document.getElementById("active-view-label").textContent =
    `Active View: FY25 → FY26 Continuing Operations (+6.0% LFL) · ${basisLabel} · ${m.fpMeta.short}`;

  document.getElementById("verdict-text").innerHTML = `
    <strong>Like-for-like continuing operations grew +6.0% (+₹1,153 Cr, ₹19,319 Cr → ₹20,472 Cr)</strong> once <strong>₹2,922 Cr of discontinued operations</strong> is carved out of FY25. Growth was carried by <strong>Fashion acquisition + organic scale (+₹2,452 Cr)</strong> and <strong>Financial Services (+₹208 Cr)</strong>. Across the three commodity verticals (Metals, Chemicals, Food &amp; Others), the public price effect under <strong>${m.fpMeta.short}</strong> is <strong>${fmtCr(m.totalPriceEff, true)} (${fmtPct(m.totalPricePct)})</strong>, leaving a continuing-operations <strong>unexplained residual of ${fmtCr(m.contResidual, true)}</strong> (India/Asia proxy range: <strong>${fmtCr(m.range.resMin, true)} to ${fmtCr(m.range.resMax, true)}</strong>, or <strong>${fmtPct(m.range.resPctMin)} to ${fmtPct(m.range.resPctMax)}</strong>) — capturing volume, mix, exits, manufacturing shift, and price-basis error.
  `;

  document.getElementById("kpi-cont-delta").textContent = fmtPct(m.contPctReported);
  document.getElementById("kpi-cont-sub").textContent =
    `₹19,319 Cr → ₹20,472 Cr (${fmtCr(m.contDeltaReported, true)} LFL)`;

  const priceEl = document.getElementById("kpi-price-delta");
  priceEl.textContent = fmtCr(m.totalPriceEff, true);
  priceEl.className = "kpi-value mono amber";
  document.getElementById("kpi-price-sub").textContent =
    `${fmtPct(m.totalPricePct)} blended · India/Asia range: ${fmtCr(m.range.priceMin, true)} to ${fmtCr(m.range.priceMax, true)}`;

  const resEl = document.getElementById("kpi-res-delta");
  resEl.textContent = `${fmtCr(m.range.resMin, true)} to ${fmtCr(m.range.resMax, true)}`;
  resEl.className = `kpi-value mono ${clsSign(m.contResidual)}`;
  document.getElementById("kpi-res-sub").textContent =
    `Active (${m.fpMeta.short}): ${fmtCr(m.contResidual, true)} (${fmtPct(m.contResPct)}) · Vol, mix, exits, mfg & basis error`;

  const badge = document.getElementById("reconcile-badge");
  if (m.variance < 0.01) {
    badge.textContent = "✓ Reconciled: ₹0 variance (all segments & totals)";
    badge.className = "reconcile-pill";
  } else {
    badge.textContent = `⚠ Variance: ₹${m.variance.toFixed(2)} Cr`;
    badge.className = "reconcile-pill err";
  }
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
      ctx.fillText(text, bar.x, yTop - 6);
    });
    ctx.restore();
  },
};
Chart.register(waterfallLabelPlugin);

function renderWaterfalls(m) {
  // 1. Consolidated Bridge: FY25 Reported (22,241) -> Discontinued Ops (-2,922) -> FY25 Continuing (19,319)
  //    -> Commodity Price Effect -> Unexplained Residual (Continuing Ops) -> Fashion: Acq + Growth (+2,452)
  //    -> Financial Services (+208) -> Other Commerce (+47) -> FY26 Continuing (20,472)
  const steps = [
    { label: "FY25\nReported", val: m.cons.fy25_total_reported, type: "total" },
    { label: "Discontinued\nOperations", val: -m.discOps, type: "disc" },
    { label: "FY25\nContinuing", val: m.cons.fy25_continuing_ops, type: "subtotal" },
    { label: "Commodity\nPrice Eff.", val: m.totalPriceEff, type: "price" },
    { label: "Unexplained\nResidual", val: m.contResidual, type: "step" },
    { label: "Fashion:\nAcq+Growth", val: m.fashionRow.dR, type: "acq" },
    { label: "Financial\nServices", val: m.finRow.dR, type: "step" },
    { label: "Other\nCommerce", val: m.otherRow.dR, type: "step" },
    { label: "FY26\nContinuing", val: m.cons.fy26_continuing_ops, type: "total" },
  ];

  let running = 0;
  const barData = [];
  const barColors = [];
  const wfLabels = [];

  steps.forEach((s, idx) => {
    if (s.type === "total" || s.type === "subtotal") {
      barData.push([0, s.val]);
      barColors.push(s.type === "total" ? "#0f2942" : "#334155");
      wfLabels.push(`₹${Math.round(s.val).toLocaleString("en-IN")}`);
      running = s.val;
    } else {
      const start = running;
      const end = running + s.val;
      barData.push([Math.min(start, end), Math.max(start, end)]);
      running = end;
      if (s.type === "price") barColors.push("#d97706");
      else if (s.type === "disc") barColors.push("#991b1b");
      else if (s.type === "acq") barColors.push("#1d4ed8");
      else barColors.push(s.val >= 0 ? "#0f766e" : "#b91c1c");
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
          borderRadius: 4,
          borderSkipped: false,
          barPercentage: 0.66,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      layout: { padding: { top: 20, right: 8, left: 4, bottom: 0 } },
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const s = steps[ctx.dataIndex];
              return s.type === "total" || s.type === "subtotal"
                ? `Level: ${fmtCr(s.val)}`
                : `Bridge Step: ${fmtCr(s.val, true)}`;
            },
          },
        },
      },
      scales: {
        y: {
          beginAtZero: true,
          max: 25500,
          grid: { color: "#eceae3" },
          ticks: {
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

  // 2. Segment Price vs Unexplained Residual (Audited Note 30 Verticals)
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
          label: "Unexplained Residual / Growth (₹ Cr)",
          data: plotSegs.map((s) => Math.round(s.residual)),
          backgroundColor: plotSegs.map((s) => {
            if (s.id === "fashion") return "#1d4ed8";
            return s.residual >= 0 ? "#0f766e" : "#b91c1c";
          }),
          borderRadius: 4,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      indexAxis: "y",
      layout: { padding: { top: 4, right: 12, left: 4, bottom: 0 } },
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
  const tbody = document.getElementById("summary-tbody");

  const segRowsHTML = m.rows
    .map((s) => {
      const priceCell =
        s.pPct === null
          ? `<span class="mono">₹0 Cr</span><span class="cell-sub">${s.id === "fashion" ? "Excluded (Acq+Growth)" : "Non-commodity"}</span>`
          : `<span class="mono amber">${fmtCr(s.priceEff, true)}</span><span class="cell-sub mono">${fmtPct(s.pPct)} idx</span>`;

      let resSub = "";
      if (s.id === "metals") {
        resSub = `Range: ${fmtCr(m.range.metalsResMin, true)} to ${fmtCr(m.range.metalsResMax, true)}`;
      } else if (s.pureResPct !== null) {
        resSub = `${fmtPct(s.pureResPct)} residual rate`;
      } else if (s.id === "fashion") {
        resSub = `Acquisition + organic`;
      } else {
        resSub = `Reported growth`;
      }

      const resColor = s.id === "fashion" ? "pos" : clsSign(s.residual);

      return `
        <tr>
          <td><span class="seg-name">${s.name}</span><span class="seg-badge ${s.badgeCls}">${s.badge}</span></td>
          <td class="num mono">${fmtCrExact(s.fy25)}</td>
          <td class="num mono">${fmtCrExact(s.fy26)}</td>
          <td class="num">
            <span class="mono ${clsSign(s.dR)}">${fmtCr(s.dR, true)}</span>
            <span class="cell-sub mono">${fmtPct(s.revPct)}</span>
          </td>
          <td class="num">${priceCell}</td>
          <td class="num">
            <span class="mono ${resColor}">${fmtCr(s.residual, true)}</span>
            <span class="cell-sub mono">${resSub}</span>
          </td>
          <td class="assumption-cell">${s.assumption}</td>
        </tr>
      `;
    })
    .join("");

  // Explicit Discontinued Operations rebase row so table matches Consolidated Waterfall & KPIs identically
  const discRowHTML = `
    <tr class="row-subtotal">
      <td><span class="seg-name">Less: FY25 Discontinued Operations Rebase</span><span class="seg-badge disc">Audited Rebase</span></td>
      <td class="num mono">−2,922</td>
      <td class="num mono">0</td>
      <td class="num">
        <span class="mono pos">+₹2,922 Cr</span>
        <span class="cell-sub mono">Removes FY25 disc.</span>
      </td>
      <td class="num"><span class="mono">₹0 Cr</span><span class="cell-sub">Scope carve-out</span></td>
      <td class="num">
        <span class="mono pos">+₹2,922 Cr</span>
        <span class="cell-sub mono">Offsets gross residual</span>
      </td>
      <td class="assumption-cell">Rebases FY25 reported ₹22,241 Cr to audited FY25 continuing operations ₹19,319 Cr [AR-FY26].</td>
    </tr>
  `;

  tbody.innerHTML = segRowsHTML + discRowHTML;

  // Footer: Continuing Operations Total (Exact match to KPIs and Waterfall!)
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
        <span class="cell-sub mono">3-vert commodity price</span>
      </td>
      <td class="num">
        <span class="mono ${clsSign(m.contResidual)}">${fmtCr(m.contResidual, true)}</span>
        <span class="cell-sub mono">Range: ${fmtCr(m.range.resMin, true)} to ${fmtCr(m.range.resMax, true)}</span>
      </td>
      <td class="assumption-cell">
        <strong>One Total:</strong> Price (${fmtCr(m.totalPriceEff, true)}) + Continuing Residual (${fmtCr(m.contResidual, true)}) + Fashion (${fmtCr(m.fashionRow.dR, true)}) + FinSvc (${fmtCr(m.finRow.dR, true)}) + Other (${fmtCr(m.otherRow.dR, true)}) = <strong>${fmtCr(m.contDeltaReported, true)}</strong> (₹0 variance).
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
  const basisLabel = STATE.currency === "inr" ? "INR (FX-inclusive)" : "Nominal USD";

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
      label: "FRED Plastic Resins PPI (No FX)",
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
      layout: { padding: { top: 6, right: 12, left: 10, bottom: 4 } },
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
            text: `Index (FY24 Avg = 100)`,
            padding: { bottom: 6 },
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
    <span><strong>USD/INR FY Averages (DEXINUS):</strong> FY24 ₹${fx.fy_avg.FY24.toFixed(2)} → FY25 ₹${fx.fy_avg.FY25.toFixed(2)} (${fmtPct(fx.pct_change.FY24_FY25)}) → FY26 ₹${fx.fy_avg.FY26.toFixed(2)} (<strong>${fmtPct(fx.pct_change.FY25_FY26)}</strong> YoY)</span>
    <span><strong>Pink Sheet Release:</strong> ${DATA.meta.pink_sheet_updated} · <strong>Note:</strong> FRED PPIs are kept in native index terms (no FX conversion).</span>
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
