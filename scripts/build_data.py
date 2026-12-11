#!/usr/bin/env python3
"""
Builds data/decomposition.json for the OfBusiness Volume Decomposition dashboard.
Audited basis: OFB Tech Ltd. FY26 Annual Report (Highlights pp.10-11, Note 30 pp.360-361, Note 42 pp.372-375).
Commodity indices:
  1. World Bank Commodity Markets Pink Sheet (CMO-Historical-Data-Monthly.xlsx, Dec 2, 2026)
     - Converted to INR (FX-inclusive) using FRED DEXINUS for USD-denominated global spot series.
  2. FRED / US BLS Producer Price Indices (WPU101707 Steel Sheet & Strip, WPU066 Plastic Resins)
     - Kept in native index terms (NO USD/INR conversion applied to US PPIs).
  3. Indian Domestic Mild Steel / TMT benchmark (BigMint / GMK Center FY25-26: -3.0% midpoint, range -4.0% to -2.0%, native INR).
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

    series_specs = {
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
        # FRED US PPIs: NO USD/INR conversion applied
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
    for key, spec in series_specs.items():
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

    # Ferrous proxy set (~3.9 pp Metals blend sensitivity across India TMT Low to WB Iron Ore Asia)
    ferrous_proxies = {
        "india_tmt": {
            "id": "india_tmt",
            "label": "Indian Domestic Mild Steel / TMT (Default)",
            "short": "India Mild Steel / TMT",
            "in_core_range": True,
            "pct_inr_fy25_fy26": -3.00,
            "pct_usd_fy25_fy26": -7.19,
            "basis_note": "Midpoint of Indian domestic TMT/rebar (-3% to -4% YoY) & BigMint India Steel Composite (-2% YoY) in FY26, native INR.",
        },
        "india_tmt_low": {
            "id": "india_tmt_low",
            "label": "India Domestic TMT / Rebar Low (-4.0%)",
            "short": "India TMT Low",
            "in_core_range": True,
            "pct_inr_fy25_fy26": -4.00,
            "pct_usd_fy25_fy26": -8.14,
            "basis_note": "Lower bound of FY26 domestic TMT/structural steel softness (-4% YoY in native INR).",
        },
        "wb_iron_ore": {
            "id": "wb_iron_ore",
            "label": "World Bank Iron Ore CFR Asia (+1.15% INR)",
            "short": "WB Iron Ore (Asia)",
            "in_core_range": True,
            "pct_inr_fy25_fy26": commodities["iron_ore"]["pct_inr_fy25_fy26"],
            "pct_usd_fy25_fy26": commodities["iron_ore"]["pct_usd_fy25_fy26"],
            "basis_note": "World Bank Pink Sheet Iron Ore CFR China (-3.33% USD, +1.15% INR FX-inclusive). Upper bound of Asia/India ferrous proxies (~3.9 pp Metals blend spread vs India TMT Low).",
        },
        "fred_steel_ppi": {
            "id": "fred_steel_ppi",
            "label": "FRED US Steel Sheet & Strip PPI (+10.50%, No FX)",
            "short": "FRED US Steel PPI",
            "in_core_range": False,
            "pct_inr_fy25_fy26": commodities["steel_hrc_ppi"]["pct_usd_fy25_fy26"],
            "pct_usd_fy25_fy26": commodities["steel_hrc_ppi"]["pct_usd_fy25_fy26"],
            "basis_note": "US BLS WPU101707 (no FX conversion applied). Outside the India/Asia range; reflects US Section 232 tariff inflation, not Indian domestic mill pricing.",
        },
    }

    # Audited OFB Tech Ltd. FY26 Annual Report figures (INR Crore)
    audited = {
        "version_date": "December 11, 2026",
        "consolidated": {
            "fy25_total_reported": 22242.5,  # Note 30 p.361 (FY25 total revenue from operations)
            "fy25_discontinued_ops": 2923.5,  # Derived: Note 30 p.361 (22,242.5) less Highlights pp.10-11 continuing (19,319.0)
            "fy25_continuing_ops": 19319.0,
            "fy26_continuing_ops": 20472.0,
            "fy26_commerce_segment": 19056.3,  # Note 42 pp.372-375 (19,056.3 + 1,415.3 = 20,471.6; ~0.4 Cr rounding vs 20,472.0)
            "fy26_financial_services_segment": 1415.3,
            "fy25_pat": 597.0,
            "fy26_pat": 724.0,
        },
        "ebitda": {
            "fy25": 585.0,
            "fy26": 769.0,
            "growth_pct": 31.5,  # 769 / 585 - 1 = +31.45%
            "margin_fy25_cont_pct": 3.2,  # 585 / 18,168.5 continuing commerce
            "margin_fy26_cont_pct": 4.0,  # 769 / 19,056.3 continuing commerce
            "footnote": "Audited FY25 Commerce EBITDA ₹585 Cr → ₹769 Cr is +31.5% (margin 3.2% → 4.0% on continuing Commerce revenue; 2.6% → 4.0% on total reported revenue). The annual report prints +37.9% and the press release prints +39% — neither is reproducible from its own printed base (769/585 = 31.5%, 769/575 = 33.7%), and the annual report's printed growth rate implies a restated FY25 base that the report does not itself print.",
        },
        "oxyzo": {
            "metric_name": "Oxyzo AUM (loan book) (Annual Report, pp.10–11)",
            "fy25_loan_book": 8416.0,  # 10,706 / 8,416 - 1 = +27.21%
            "fy26_loan_book": 10706.0,
            "growth_pct": 27.2,
            "gnpa_pct": 0.74,
            "footnote": "Annual report AUM (loan book) ₹8,416 Cr → ₹10,706 Cr (+27.2% YoY; GNPA 0.74% per annual report). Press release separately cites ₹11,800 Cr total asset base (+28% YoY) and 0.75% GNPA; this page uses the annual report throughout.",
        },
        # Audited Note 30 (pp.360-361) & Note 42 (pp.372-375)
        "note30_segments": [
            {
                "id": "metals",
                "name": "Metals (Ferrous & Non-Ferrous)",
                "category": "commodity",
                "fy25": 13067.0,
                "fy26": 10433.5,
                "source_ref": "FY26 Annual Report, Note 30 (pp.360–361)",
            },
            {
                "id": "chemicals",
                "name": "Chemicals (incl. Petroleum)",
                "category": "commodity",
                "fy25": 3511.0,
                "fy26": 3663.0,
                "source_ref": "FY26 Annual Report, Note 30 (pp.360–361)",
            },
            {
                "id": "food_others",
                "name": "Food Processing & Others",
                "category": "commodity",
                "fy25": 3631.0,
                "fy26": 1636.0,
                "source_ref": "FY26 Annual Report, Note 30 (pp.360–361)",
            },
            {
                "id": "fashion",
                "name": "Fashion (Acquisition + Organic Growth)",
                "category": "fashion",
                "fy25": 375.6,
                "fy26": 2828.0,
                "source_ref": "FY26 Annual Report, Note 30 (pp.360–361); includes Indian Designs acquisition",
            },
            {
                "id": "other_commerce",
                "name": "Other Commerce (Derived Segment Residual)",
                "category": "non_commodity",
                "fy25": 507.5,
                "fy26": 496.3,
                "source_ref": "Derived segment residual: Note 42 Commerce (pp.372–375) less Note 30 product verticals (pp.360–361)",
            },
            {
                "id": "financial_services",
                "name": "Financial Services (Audited Segment)",
                "category": "non_commodity",
                "fy25": 1150.5,
                "fy26": 1415.3,
                "source_ref": "FY26 Annual Report, Note 42 Segment Revenue (pp.372–375)",
            },
        ],
    }

    sources = [
        {
            "id": "AR-FY26",
            "title": "OFB Tech Ltd. FY26 Annual Report (Highlights pp.10–11, Note 30 pp.360–361, Note 42 pp.372–375)",
            "detail": "Primary filing used throughout: Continuing operations FY25 ₹19,319 Cr → FY26 ₹20,472 Cr (pp.10–11); FY25 total revenue from operations ₹22,242.5 Cr and four product verticals (Note 30, pp.360–361; derived discontinued ~₹2,923.5 Cr); Commerce ₹19,056.3 Cr & Financial Services ₹1,415.3 Cr (Note 42, pp.372–375); Commerce EBITDA ₹585 → ₹769 Cr; Oxyzo AUM (loan book) ₹8,416 → ₹10,706 Cr (GNPA 0.74%).",
            "url": "https://www.ofbusiness.com/about/annual-reports",
        },
        {
            "id": "PR-FY26",
            "title": "OFB Tech Ltd. FY26 Financial Results Press Release PDF (PAT ₹724 Cr, +21%)",
            "detail": "Direct PDF release citing headline PAT ₹724 Cr (+21%), Commerce EBITDA ₹769 Cr (+39% printed headline), OCF ₹1,302 Cr, FCFF ₹390 Cr, ₹11,800 Cr Oxyzo asset base, and 0.75% GNPA. Referenced for discrepancy footnotes only; annual report figures govern this page.",
            "url": "https://blog-admin.ofbusiness.com/wp-content/uploads/2026/10/Press-Release_-OfBusiness-reports-consolidated-PAT-%E2%82%B9724-Cr-up-21-1.pdf",
        },
        {
            "id": "IND-STEEL",
            "title": "GMK Center / BigMint: Steel Prices in India Remained Under Pressure in FY2025–2026",
            "detail": "BigMint India Steel Composite (-2% YoY) and Indian domestic TMT/rebar (-3% to -4% YoY) across FY26 — primary native-INR ferrous benchmark (-3.0% midpoint, -4.0% low).",
            "url": "https://gmk.center/en/news/steel-prices-in-india-remained-under-pressure-in-the-fy2025-2026-bigmint/",
        },
        {
            "id": "WB-PINK",
            "title": "World Bank Commodity Markets Pink Sheet — Monthly Excel (Dec 2, 2026)",
            "detail": "Direct CMO-Historical-Data-Monthly.xlsx file: Iron Ore CFR China (Col BL), Aluminium LME (Col BK), Brent Crude (Col C), Cotton A Index (Col BC), and 6-item Agri Basket.",
            "url": "https://thedocs.worldbank.org/en/doc/74e8be41ceb20fa0da750cda2f6b9e4e-0050012026/related/CMO-Historical-Data-Monthly.xlsx",
        },
        {
            "id": "FRED-WPU066",
            "title": "FRED / US BLS PPI: Plastic Resins and Materials (WPU066)",
            "detail": "Monthly producer price index for polymers/resins (-2.34% FY25→FY26; kept in native index basis, no USD/INR conversion applied).",
            "url": "https://fred.stlouisfed.org/series/WPU066",
        },
        {
            "id": "FRED-WPU101707",
            "title": "FRED / US BLS PPI: Steel Mill Sheet and Strip (WPU101707)",
            "detail": "US domestic steel coil producer price index (+10.50% FY25→FY26; no FX conversion; outside India/Asia ferrous range due to US tariffs).",
            "url": "https://fred.stlouisfed.org/series/WPU101707",
        },
        {
            "id": "FRED-DEXINUS",
            "title": "FRED / Federal Reserve H.10: India / U.S. Foreign Exchange Rate (DEXINUS)",
            "detail": "Daily spot USD/INR averaged across Indian fiscal years (FY25 ₹84.56 → FY26 ₹88.37, +4.51% INR depreciation); applied only to World Bank USD spot series.",
            "url": "https://fred.stlouisfed.org/series/DEXINUS",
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

    # Audit checks
    fy25_sum = sum(s["fy25"] for s in audited["note30_segments"])
    fy26_sum = sum(s["fy26"] for s in audited["note30_segments"])
    print(f"Note 30+42 row sums: FY25 = {fy25_sum:.1f} (Reported 22,242.5) | FY26 = {fy26_sum:.1f} (Reported 20,472.0)")
    alum_inr = commodities["aluminum"]["pct_inr_fy25_fy26"]
    m_low = 0.75 * ferrous_proxies["india_tmt_low"]["pct_inr_fy25_fy26"] + 0.25 * alum_inr
    m_high = 0.75 * ferrous_proxies["wb_iron_ore"]["pct_inr_fy25_fy26"] + 0.25 * alum_inr
    print(f"Metals blend spread (India TMT Low to WB Iron Ore Asia): {m_low:+.2f}% to {m_high:+.2f}% = {m_high - m_low:.2f} pp (~3.9 pp)")


if __name__ == "__main__":
    main()
