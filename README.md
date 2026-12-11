# OfBusiness Volume & Margin Decomposition (Pre-IPO Street View)

A single-page, zero-login public-data dashboard decomposing **OfBusiness (OFB Tech Ltd.)** FY24–FY26 reported revenue changes into **commodity price effects (INR-adjusted)**, **Apparel vertical growth**, **Oxyzo financing**, and **implied Ex-Apparel core volume / SKU exits**.

## Data & Reproducibility

- **World Bank Commodity Markets Pink Sheet** (`data/CMO-Historical-Data-Monthly.xlsx`, Dec 2026 release) — Iron Ore, Aluminium (LME), Brent Crude, Cotton (A Index), and a 6-item Agri Basket.
- **FRED / US BLS Producer Price Indices** — `WPU101707` (Steel Sheet & Strip) and `WPU066` (Plastic Resins & Materials) to cover gaps in the Pink Sheet.
- **FRED / Federal Reserve H.10** — `DEXINUS` (USD/INR Spot) to convert USD commodity benchmarks into INR-equivalent Indian fiscal year averages (Apr–Mar).
- **OfBusiness & Oxyzo Public Disclosures (FY24–FY26)** — Consolidated revenue (`₹19,296 → ₹22,241 → ₹20,645 Cr`), Oxyzo standalone (`₹903 → ₹1,207 → ₹1,494 Cr`), Commerce (`₹19,174 Cr` FY26; EBITDA `₹575 → ₹769 Cr`, `2.6% → 4.0%`), and Apparel (`₹843 Cr` FY24 → `₹3,002 Cr` FY26).

## Run Locally

```bash
python3 -m http.server 8080
# Open http://localhost:8080
```

## Rebuild Data Snapshot

```bash
python3 scripts/build_data.py
```

---
*Built independently by Lakshay Papneja (`lakshaypapneja.me`) from public data. Not affiliated with OFB Tech Ltd. or Oxyzo Financial Services.*
