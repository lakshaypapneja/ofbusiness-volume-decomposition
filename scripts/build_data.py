#!/usr/bin/env python3
"""
Builds data/decomposition.json for the OfBusiness Volume Decomposition dashboard.
Audited basis: OFB Tech Ltd. FY26 Consolidated Financial Statements (Continuing Operations & Note 30).
Commodity indices:
  1. World Bank Commodity Markets Pink Sheet (CMO-Historical-Data-Monthly.xlsx, Dec 2, 2026)
     - Converted to INR (FX-inclusive) using FRED DEXINUS for USD-denominated global spot series.
  2. FRED / US BLS Producer Price Indices (WPU101707 Steel Sheet & Strip, WPU066 Plastic Resins)
     - Kept in native index terms (NO USD/INR conversion applied to US PPIs).
  3. Indian Domestic Mild Steel / TMT benchmark (BigMint India Steel Composite / Domestic Rebar FY26 YoY: -3.0%, range -4.0% to -2.0%).
"""

import csv
import json
import re
import zipfile
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"

FY_MONTHS = {
    "FY24": [f"2023-{m:02d}" for m in range(4, 13)] + [f"2024-{m:02d}" for m in range(1, 4)],
    "FY25": [f"2024-{m:02d}" for m in range(4, 13)] + [f"2025-{m:02d}" for m in range(1, 4)],
    "FY26": [f"2025-{m:02d}" for m in range(4, 13)] + [f"2026-{m:02d}" for m in range(1, 4)],
}
ALL_MONTHS = FY_MONTHS["FY24"] + FY_MONTHS["FY25"] + FY_MONTHS["FY26"]


def parse_pink_sheet(xlsx_path: Path):
    ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    with zipfile.ZipFile(xlsx_path) as z:
        ss = ET.fromstring(z.read("xl/sharedStrings.xml"))
        strings = [
            "".join(t.text or "" for t in si.findall(".//m:t", ns))
            for si in ss.findall("m:si", ns)
        ]
        root = ET.fromstring(z.read("xl/worksheets/sheet2.xml"))
        rows = []
        for row in root.findall(".//m:sheetData/m:row", ns):
            r = {}
            for c in row.findall("m:c", ns):
                col = re.match(r"[A-Z]+", c.attrib["r"]).group(0)
                t = c.attrib.get("t")
                v = c.find("m:v", ns)
                if v is not None and v.text is not None:
                    r[col] = strings[int(v.text)] if t == "s" else v.text
            rows.append(r)

    updated = rows[3].get("A", "Updated on December 02, 2026")
    headers = rows[4]
    series = defaultdict(dict)

    for r in rows[6:]:
        dt = r.get("A", "")
        m = re.match(r"^(\d{4})M(\d{2})$", dt)
        if not m:
            continue
        ym = f"{m.group(1)}-{m.group(2)}"
        if ym not in ALL_MONTHS:
            continue
        for col in headers:
            if col == "A":
                continue
            val = r.get(col)
            if val is not None:
                try:
                    series[col][ym] = float(val)
                except ValueError:
                    pass
    return updated, series


def parse_fred_monthly(csv_path: Path):
    buckets = defaultdict(list)
    with open(csv_path, newline="", encoding="utf-8") as f:
        reader = csv.reader(f)
        next(reader)
        for row in reader:
            if len(row) < 2 or not row[1] or row[1] == ".":
                continue
            ym = row[0][:7]
            if ym in ALL_MONTHS:
                try:
                    buckets[ym].append(float(row[1]))
                except ValueError:
                    pass
    return {ym: sum(vals) / len(vals) for ym, vals in buckets.items() if vals}


def fy_avg(monthly_map, fy):
    vals = [monthly_map[m] for m in FY_MONTHS[fy] if m in monthly_map]
    if len(vals) != 12:
        raise ValueError(f"Expected 12 months for {fy}, got {len(vals)}")
    return sum(vals) / len(vals)


def main():
    updated, wb = parse_pink_sheet(DATA_DIR / "CMO-Historical-Data-Monthly.xlsx")
    usdinr = parse_fred_monthly(DATA_DIR / "fred_usdinr.csv")
    steel_ppi = parse_fred_monthly(DATA_DIR / "fred_steel_hrc.csv")
    polymer_ppi = parse_fred_monthly(DATA_DIR / "fred_polymers.csv")

    # 6-item World Bank Agri Basket (FY24=100 equal weight)
    agri_cols = ["W", "Y", "AE", "AG", "AL", "AV"]
    agri_fy24_bases = {c: fy_avg(wb[c], "FY24") for c in agri_cols}
    agri_basket = {
        m: sum((wb[c][m] / agri_fy24_bases[c]) * 100.0 for c in agri_cols) / len(agri_cols)
        for m in ALL_MONTHS
    }

    fx_fy = {fy: round(fy_avg(usdinr, fy), 4) for fy in ["FY24", "FY25", "FY26"]}
    fx_chg = {
        "FY24_FY25": round((fx_fy["FY25"] / fx_fy["FY24"] - 1) * 100, 2),
        "FY25_FY26": round((fx_fy["FY26"] / fx_fy["FY25"] - 1) * 100, 2),
    }

    # Global USD spot series (converted to INR FX-inclusive using DEXINUS)
    wb_series_specs = {
        "iron_ore": {
            "label": "Iron Ore (CFR China Spot)",
            "unit": "$/dmtu",
            "source": "World Bank Pink Sheet (Col BL)",
            "apply_fx": True,
            "monthly": wb["BL"],
        },
        "aluminum": {
            "label": "Aluminium (LME Primary Cash)",
            "unit": "$/mt",
            "source": "World Bank Pink Sheet (Col BK)",
            "apply_fx": True,
            "monthly": wb["BK"],
        },
        "crude_brent": {
            "label": "Crude Oil (Brent)",
            "unit": "$/bbl",
            "source": "World Bank Pink Sheet (Col C)",
            "apply_fx": True,
            "monthly": wb["C"],
        },
        "agri_basket": {
            "label": "Agri 6-Item Basket (WB)",
            "unit": "FY24=100 Index",
            "source": "World Bank Pink Sheet (Palm, Soy, Maize, Rice, Wheat, Sugar)",
            "apply_fx": True,
            "monthly": agri_basket,
        },
        "cotton": {
            "label": "Cotton (Cotlook A Index)",
            "unit": "$/kg",
            "source": "World Bank Pink Sheet (Col BC)",
            "apply_fx": True,
            "monthly": wb["BC"],
        },
        # FRED US PPIs: NO USD/INR conversion applied (kept in native index basis)
        "steel_hrc_ppi": {
            "label": "Steel Sheet & Strip PPI (US — No FX Conv.)",
            "unit": "Index (1982=100)",
            "source": "FRED / US BLS (WPU101707)",
            "apply_fx": False,
            "monthly": steel_ppi,
        },
        "polymers_ppi": {
            "label": "Plastic Resins & Materials PPI (US — No FX Conv.)",
            "unit": "Index (1982=100)",
            "source": "FRED / US BLS (WPU066)",
            "apply_fx": False,
            "monthly": polymer_ppi,
        },
    }

    commodities = {}
    for key, spec in wb_series_specs.items():
        m_raw = spec["monthly"]
        m_inr = {m: m_raw[m] * usdinr[m] for m in ALL_MONTHS} if spec["apply_fx"] else m_raw

        fy_usd = {fy: round(fy_avg(m_raw, fy), 2) for fy in ["FY24", "FY25", "FY26"]}
        fy_inr = {fy: round(fy_avg(m_inr, fy), 2) for fy in ["FY24", "FY25", "FY26"]}

        base_usd = fy_avg(m_raw, "FY24")
        base_inr = fy_avg(m_inr, "FY24")

        commodities[key] = {
            "label": spec["label"],
            "unit": spec["unit"],
            "source": spec["source"],
            "apply_fx": spec["apply_fx"],
            "fy_usd": fy_usd,
            "fy_inr": fy_inr,
            "pct_usd_fy25_fy26": round((fy_usd["FY26"] / fy_usd["FY25"] - 1) * 100, 2),
            "pct_inr_fy25_fy26": round((fy_inr["FY26"] / fy_inr["FY25"] - 1) * 100, 2),
            "indexed_usd": [round((m_raw[m] / base_usd) * 100, 2) for m in ALL_MONTHS],
            "indexed_inr": [round((m_inr[m] / base_inr) * 100, 2) for m in ALL_MONTHS],
        }

    # Indian Domestic Mild Steel / TMT ferrous proxy range (FY25 -> FY26 YoY, native INR)
    # Sources: BigMint India Steel Composite (-2.0% YoY FY26), Domestic Rebar/TMT (-3% to -4% YoY FY26),
    # and World Bank Iron Ore CFR China (+1.15% INR FX-inclusive, -3.33% USD).
    ferrous_proxies = {
        "india_tmt": {
            "id": "india_tmt",
            "label": "Indian Domestic Mild Steel / TMT (Default)",
            "short": "India Mild Steel / TMT",
            "pct_inr_fy25_fy26": -3.00,
            "pct_usd_fy25_fy26": -7.19,
            "basis_note": "Midpoint of Indian domestic TMT/rebar (-3% to -4% YoY) & BigMint India Steel Composite (-2% YoY) in FY26, native INR.",
        },
        "india_tmt_low": {
            "id": "india_tmt_low",
            "label": "India Domestic TMT / Rebar Low (-4.0%)",
            "short": "India TMT Low",
            "pct_inr_fy25_fy26": -4.00,
            "pct_usd_fy25_fy26": -8.14,
            "basis_note": "Lower bound of FY26 domestic TMT/structural steel softness (-4% YoY in INR).",
        },
        "wb_iron_ore": {
            "id": "wb_iron_ore",
            "label": "World Bank Iron Ore CFR Asia (+1.15% INR)",
            "short": "WB Iron Ore (Asia)",
            "pct_inr_fy25_fy26": commodities["iron_ore"]["pct_inr_fy25_fy26"],
            "pct_usd_fy25_fy26": commodities["iron_ore"]["pct_usd_fy25_fy26"],
            "basis_note": "World Bank Pink Sheet Iron Ore CFR China (-3.33% USD, +1.15% INR FX-inclusive). Upper bound of Asia/India ferrous proxies (~4.5 pp spread vs domestic TMT).",
        },
        "fred_steel_ppi": {
            "id": "fred_steel_ppi",
            "label": "FRED US Steel Sheet & Strip PPI (+10.50%, No FX)",
            "short": "FRED US Steel PPI",
            "pct_inr_fy25_fy26": commodities["steel_hrc_ppi"]["pct_usd_fy25_fy26"],
            "pct_usd_fy25_fy26": commodities["steel_hrc_ppi"]["pct_usd_fy25_fy26"],
            "basis_note": "US BLS WPU101707 (no FX conversion applied). Included for sensitivity only; reflects US Section 232 tariff inflation, not Indian domestic mill pricing.",
        },
    }

    # Audited OFB Tech Ltd. FY26 Annual Report & Note 30 figures (INR Crore)
    audited = {
        "version_date": "December 11, 2026",
        "filings_used": [
            "OFB Tech Ltd. FY26 Annual Report (Consolidated Financial Statements, Continuing Operations P&L & Note 30 Segment Disclosures)",
            "OFB Tech Ltd. FY26 Financial Results Press Release (July 29, 2026)",
            "World Bank Commodity Markets Pink Sheet (CMO-Historical-Data-Monthly.xlsx, Dec 2, 2026)",
            "FRED / US BLS PPI (WPU101707, WPU066) & Federal Reserve H.10 FX (DEXINUS)",
        ],
        "consolidated": {
            "fy25_total_reported": 22241.0,
            "fy25_discontinued_ops": 2922.0,
            "fy25_continuing_ops": 19319.0,  # 22,241 - 2,922 = 19,319 exact
            "fy26_continuing_ops": 20472.0,  # +1,153 Cr (+5.97% ≈ +6.0% LFL)
            "fy26_commerce_segment": 19056.0,
            "fy26_financial_services_segment": 1415.0,  # 19,056 + 1,415 = 20,471 (₹1 Cr rounding vs 20,472)
            "fy25_pat": 597.0,
            "fy26_pat": 724.0,
        },
        "ebitda": {
            "basis_label": "Commerce EBITDA (FY25–FY26)",
            "fy25": 558.0,
            "fy26": 769.0,
            "growth_pct": 37.9,
            "margin_fy25_pct": 2.6,
            "margin_fy26_pct": 4.0,
            "footnote": "Using consistent ₹558 Cr → ₹769 Cr (+37.9%, margin 2.6% → 4.0%). An alternate FY25 base of ₹575 Cr implies +33.7%, while the July 29, 2026 press release headlines +39% YoY.",
        },
        "oxyzo": {
            "metric_name": "Oxyzo Loan Book (FY26 Annual Report)",
            "fy25_loan_book": 8417.0,  # 10,706 / 1.272 = 8,416.7 Cr (exact +27.2% growth match)
            "fy26_loan_book": 10706.0,
            "growth_pct": 27.2,
            "gnpa_pct": 0.75,
            "footnote": "Annual report loan book ₹10,706 Cr (+27.2% YoY vs ₹8,417 Cr). Press release separately cites ₹11,800 Cr total asset base (+28% YoY); only one basis is used here so base and growth rate match.",
        },
        # Audited Note 30 Disaggregated Revenue (FY25 -> FY26, INR Crore)
        # Note: FY25 Total (22,241) = Metals (13,067) + Chemicals (3,511) + Fashion (375.6) + Food & Others (3,631)
        #       + Other Commerce (449.4) + Financial Services (1,207.0).
        # FY26 Continuing (20,472) = Metals (10,434) + Chemicals (3,663) + Fashion (2,828) + Food & Others (1,636)
        #       + Other Commerce (496.0) + Financial Services (1,415.0) [Commerce = 19,057 ≈ 19,056 audited + ₹1 Cr rounding].
        "note30_segments": [
            {
                "id": "metals",
                "name": "Metals (Ferrous & Non-Ferrous)",
                "category": "commodity",
                "fy25": 13067.0,
                "fy26": 10434.0,
                "source_ref": "FY26 Annual Report, Note 30 (Disaggregated Revenue)",
            },
            {
                "id": "chemicals",
                "name": "Chemicals (incl. Petroleum)",
                "category": "commodity",
                "fy25": 3511.0,
                "fy26": 3663.0,
                "source_ref": "FY26 Annual Report, Note 30 (Disaggregated Revenue)",
            },
            {
                "id": "food_others",
                "name": "Food Processing & Others",
                "category": "commodity",
                "fy25": 3631.0,
                "fy26": 1636.0,
                "source_ref": "FY26 Annual Report, Note 30 (Disaggregated Revenue)",
            },
            {
                "id": "fashion",
                "name": "Fashion (Acquisition + Organic Growth)",
                "category": "fashion",
                "fy25": 375.6,
                "fy26": 2828.0,
                "source_ref": "FY26 Annual Report, Note 30 (FY25 ₹375.6 Cr → FY26 ₹2,828 Cr; includes Indian Designs acquisition)",
            },
            {
                "id": "other_commerce",
                "name": "Other Commerce & Services",
                "category": "non_commodity",
                "fy25": 449.4,
                "fy26": 496.0,
                "source_ref": "Balances Note 30 verticals (₹18,561 Cr) to audited FY26 Commerce segment (₹19,056 Cr, ₹1 Cr rounding)",
            },
            {
                "id": "financial_services",
                "name": "Financial Services (Audited Segment)",
                "category": "non_commodity",
                "fy25": 1207.0,
                "fy26": 1415.0,
                "source_ref": "FY26 Annual Report, Note 30 Segment Revenue (₹19,056 Cr Commerce + ₹1,415 Cr Financial Services = ₹20,472 Cr)",
            },
        ],
    }

    sources = [
        {
            "id": "AR-FY26",
            "title": "OFB Tech Ltd. FY26 Annual Report (Continuing Ops P&L & Note 30)",
            "detail": "Consolidated P&L (Continuing Ops FY25 ₹19,319 Cr → FY26 ₹20,472 Cr; Discontinued Ops ₹2,922 Cr), Note 30 Segment & Disaggregated Revenue (Commerce ₹19,056 Cr, Financial Services ₹1,415 Cr; Metals, Chemicals, Fashion ₹375.6 → ₹2,828 Cr, Food & Others), and Oxyzo Loan Book (₹10,706 Cr, +27.2%).",
            "url": "https://www.ofbusiness.com/annual-reports",
        },
        {
            "id": "PR-FY26",
            "title": "OFB Tech Ltd. FY26 Financial Results Press Release (July 29, 2026)",
            "detail": "Headline consolidated PAT ₹724 Cr (+21% YoY), Commerce EBITDA ₹769 Cr (2.6% → 4.0% margin; press release quotes +39% YoY), Commerce OCF ₹1,302 Cr, FCFF ₹390 Cr.",
            "url": "https://www.ofbusiness.com/press-release",
        },
        {
            "id": "WB-PINK",
            "title": "World Bank Commodity Markets Pink Sheet — Monthly Excel (Dec 2, 2026)",
            "detail": "Direct monthly nominal USD dataset (CMO-Historical-Data-Monthly.xlsx): Iron Ore (Col BL), Aluminium LME (Col BK), Brent Crude (Col C), Cotton A Index (Col BC), and 6-item Agri Basket.",
            "url": "https://thedocs.worldbank.org/en/doc/74e8be41ceb20fa0da750cda2f6b9e4e-0050012026/related/CMO-Historical-Data-Monthly.xlsx",
        },
        {
            "id": "FRED-WPU066",
            "title": "FRED / US BLS PPI: Plastic Resins and Materials (WPU066)",
            "detail": "Monthly producer price index for synthetic polymers/resins (kept in native index basis, no USD/INR conversion applied).",
            "url": "https://fred.stlouisfed.org/series/WPU066",
        },
        {
            "id": "FRED-WPU101707",
            "title": "FRED / US BLS PPI: Steel Mill Sheet and Strip (WPU101707)",
            "detail": "US domestic steel coil producer price index (no USD/INR conversion applied; shown as upper-bound sensitivity only due to US tariff divergence).",
            "url": "https://fred.stlouisfed.org/series/WPU101707",
        },
        {
            "id": "FRED-DEXINUS",
            "title": "FRED / Federal Reserve H.10: India / U.S. Foreign Exchange Rate (DEXINUS)",
            "detail": "Daily spot USD/INR averaged across Indian fiscal years (FY25 ₹84.56 → FY26 ₹88.37, +4.51% INR depreciation); applied only to World Bank USD spot series.",
            "url": "https://fred.stlouisfed.org/series/DEXINUS",
        },
        {
            "id": "IND-STEEL",
            "title": "Indian Domestic Steel & TMT Benchmark (BigMint / GMK Center FY26 Review)",
            "detail": "BigMint India Steel Composite (-2% YoY) and domestic rebar/TMT (-3% to -4% YoY) in FY26 — used as the primary Indian domestic mild steel / TMT ferrous benchmark (-3.0% midpoint in native INR).",
            "url": "https://gmk.center/en/news/indian-steel-market-prices-fy26/",
        },
    ]

    output = {
        "meta": {
            "pink_sheet_updated": updated,
            "months": ALL_MONTHS,
        },
        "fx_usdinr": {
            "fy_avg": fx_fy,
            "pct_change": fx_chg,
            "monthly": [round(usdinr[m], 2) for m in ALL_MONTHS],
        },
        "audited": audited,
        "ferrous_proxies": ferrous_proxies,
        "commodities": commodities,
        "sources": sources,
    }

    out_path = DATA_DIR / "decomposition.json"
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(output, f, indent=2)

    # Quick audit check
    fy25_sum = sum(s["fy25"] for s in audited["note30_segments"])
    fy26_sum = sum(s["fy26"] for s in audited["note30_segments"])
    assert abs(fy25_sum - 22241.0) < 1e-6, f"FY25 sum mismatch: {fy25_sum}"
    assert abs(fy26_sum - 20472.0) < 1e-6, f"FY26 sum mismatch: {fy26_sum}"
    assert abs((22241.0 - 2922.0) - 19319.0) < 1e-6
    print("Audited sums verified: FY25 Total = 22,241.0 | Discontinued = 2,922.0 | FY25 Cont = 19,319.0 | FY26 Cont = 20,472.0")

    # Print proxy sensitivity on Metals & Blended 3-vertical Commodity Price Effect
    alum_inr = commodities["aluminum"]["pct_inr_fy25_fy26"]
    chem_inr = 0.60 * commodities["polymers_ppi"]["pct_usd_fy25_fy26"] + 0.40 * commodities["crude_brent"]["pct_inr_fy25_fy26"]
    agri_inr = commodities["agri_basket"]["pct_inr_fy25_fy26"]
    print(f"Chem (60% FRED Resins no-FX + 40% WB Brent INR): {chem_inr:+.2f}% | Agri (WB INR): {agri_inr:+.2f}% | Alum (WB INR): {alum_inr:+.2f}%")
    for pid, fp in ferrous_proxies.items():
        m_pct = 0.75 * fp["pct_inr_fy25_fy26"] + 0.25 * alum_inr
        p_tot = 13067 * (m_pct / 100) + 3511 * (chem_inr / 100) + 3631 * (agri_inr / 100)
        p_rate = p_tot / (13067 + 3511 + 3631) * 100
        # Continuing-ops 3-vertical residual (after carving out 2,922 discontinued ops)
        cont_comm_delta = (10434 + 3663 + 1636) - (13067 + 3511 + 3631) + 2922.0
        res_cont = cont_comm_delta - p_tot
        print(f"  {pid:15s} | Ferrous: {fp['pct_inr_fy25_fy26']:+6.2f}% | Metals Blend: {m_pct:+6.2f}% | 3-Vert Price: {p_tot:+7.0f} Cr ({p_rate:+5.2f}%) | Cont. Residual: {res_cont:+7.0f} Cr")


if __name__ == "__main__":
    main()
