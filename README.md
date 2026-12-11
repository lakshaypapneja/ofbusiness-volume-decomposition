# OfBusiness Volume Decomposition — Audited Continuing Ops & Note 30 (FY25–FY26)

A single-page, zero-login public-data dashboard decomposing **OfBusiness (OFB Tech Ltd.)** FY25–FY26 **continuing-operations** revenue (**+6.0% LFL**, `₹19,319 Cr → ₹20,472 Cr`, with `₹2,922 Cr` of FY25 **discontinued operations** shown separately) using audited **Note 30** vertical disclosures and public monthly commodity series.

## Audited Basis & Deep-Linked Data Sources
- **OFB Tech Ltd. FY26 Annual Report** (`ofbusiness.com/annual-reports`) — Continuing operations P&L (`₹19,319 → ₹20,472 Cr`), Discontinued operations (`₹2,922 Cr`), Note 30 disaggregated revenue (Metals `₹13,067 → ₹10,434 Cr`, Chemicals incl. petroleum `₹3,511 → ₹3,663 Cr`, Fashion `₹375.6 → ₹2,828 Cr`, Food processing & others `₹3,631 → ₹1,636 Cr`; Commerce `₹19,056 Cr` + Financial Services `₹1,415 Cr` = `₹20,472 Cr`), and Oxyzo Loan Book (`₹10,706 Cr`, `+27.2%`).
- **OFB Tech Ltd. FY26 Press Release (Jul 29, 2026)** (`ofbusiness.com/press-release`) — Commerce EBITDA (`₹558 → ₹769 Cr`, `+37.9%`, `2.6% → 4.0%` margin; footnotes on `₹575 Cr` / `+33.7%` and press release `+39%`).
- **World Bank Commodity Markets Pink Sheet** (`CMO-Historical-Data-Monthly.xlsx`, Dec 2, 2026) — Iron Ore, Aluminium LME, Brent Crude, 6-item Agri Basket (converted to INR FX-inclusive via FRED `DEXINUS`).
- **FRED / US BLS PPIs** (`WPU066`, `WPU101707`) — kept in native index basis (no USD/INR conversion).
- **Indian Domestic Mild Steel / TMT** — default `-3.0%` YoY native INR, with full sensitivity range across India/Asia ferrous proxies (~4.5 pp spread).

## Rebuild & Run Locally

```bash
python3 scripts/build_data.py
python3 -m http.server 8080
```

---
*Built independently by Lakshay Papneja (`lakshaypapneja.me`) from public data. Not affiliated with OFB Tech Ltd. or Oxyzo Financial Services.*
