#!/usr/bin/env python3
"""
Builds data/decomposition.json for the OfBusiness Volume & Margin Decomposition dashboard.
Uses 100% real monthly series from:
  1. World Bank Commodity Markets Pink Sheet (CMO-Historical-Data-Monthly.xlsx, Dec 2026 release)
  2. FRED / US BLS Producer Price Indices (WPU101707 Steel Sheet & Strip, WPU066 Plastic Resins)
  3. FRED / Federal Reserve H.10 USD/INR Spot Exchange Rate (DEXINUS)
And verified OfBusiness / Oxyzo FY24-FY26 public financial disclosures.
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

    updated = rows[3].get("A", "World Bank Pink Sheet")
    headers = rows[4]
    units = rows[5]
    series = defaultdict(dict)

    for r in rows[6:]:
        dt = r.get("A", "")
        m = re.match(r"^(\d{4})M(\d{2})$", dt)
        if not m:
            continue
        ym = f"{m.group(1)}-{m.group(2)}"
        if ym not in ALL_MONTHS:
            continue
        for col, name in headers.items():
            if col == "A":
                continue
            val = r.get(col)
            if val is not None:
                try:
                    series[col][ym] = float(val)
                except ValueError:
                    pass
    return updated, headers, units, series


def parse_fred_monthly(csv_path: Path, agg_daily: bool = False):
    buckets = defaultdict(list)
    with open(csv_path, newline="", encoding="utf-8") as f:
        reader = csv.reader(f)
        next(reader)  # header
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
    updated, headers, units, wb = parse_pink_sheet(DATA_DIR / "CMO-Historical-Data-Monthly.xlsx")
    usdinr = parse_fred_monthly(DATA_DIR / "fred_usdinr.csv", agg_daily=True)
    steel_ppi = parse_fred_monthly(DATA_DIR / "fred_steel_hrc.csv")
    polymer_ppi = parse_fred_monthly(DATA_DIR / "fred_polymers.csv")

    # Build a clean Agri Basket (equal-weighted index of Wheat HRW, Rice Thai 5%, Soybeans, Palm Oil, Maize, Sugar)
    agri_cols = ["W", "Y", "AE", "AG", "AL", "AV"]
    agri_fy24_bases = {c: fy_avg(wb[c], "FY24") for c in agri_cols}
    agri_basket = {}
    for m in ALL_MONTHS:
        agri_basket[m] = sum((wb[c][m] / agri_fy24_bases[c]) * 100.0 for c in agri_cols) / len(agri_cols)

    # Raw monthly series definitions (in USD / USD-index)
    raw_commodities = {
        "steel_hrc": {
            "label": "Steel Sheet & Strip (HRC Proxy)",
            "short": "Steel (HRC)",
            "unit": "Index (1982=100)",
            "source": "FRED / US BLS PPI (WPU101707)",
            "source_url": "https://fred.stlouisfed.org/series/WPU101707",
            "note": "World Bank Pink Sheet discontinued its steel index; BLS Steel Mill Sheet & Strip PPI is used alongside World Bank Iron Ore.",
            "monthly_usd": steel_ppi,
        },
        "iron_ore": {
            "label": "Iron Ore (CFR China Spot)",
            "short": "Iron Ore",
            "unit": "$/dmtu",
            "source": "World Bank Pink Sheet (BL)",
            "source_url": "https://www.worldbank.org/en/research/commodity-markets",
            "note": "Primary global ferrous feedstock benchmark.",
            "monthly_usd": wb["BL"],
        },
        "aluminum": {
            "label": "Aluminium (LME Primary)",
            "short": "Aluminium",
            "unit": "$/mt",
            "source": "World Bank Pink Sheet (BK)",
            "source_url": "https://www.worldbank.org/en/research/commodity-markets",
            "note": "LME cash primary aluminium (99.5% purity).",
            "monthly_usd": wb["BK"],
        },
        "polymers": {
            "label": "Polymers / Plastic Resins",
            "short": "Polymers",
            "unit": "Index (1982=100)",
            "source": "FRED / US BLS PPI (WPU066)",
            "source_url": "https://fred.stlouisfed.org/series/WPU066",
            "note": "World Bank Pink Sheet excludes synthetic polymers; BLS Plastic Resins & Materials PPI tracks HDPE/PP/PVC resin pricing.",
            "monthly_usd": polymer_ppi,
        },
        "crude_brent": {
            "label": "Crude Oil (Brent — Chem/Bitumen)",
            "short": "Brent Crude",
            "unit": "$/bbl",
            "source": "World Bank Pink Sheet (C)",
            "source_url": "https://www.worldbank.org/en/research/commodity-markets",
            "note": "Feedstock proxy for bitumen, industrial chemicals & petrochemicals.",
            "monthly_usd": wb["C"],
        },
        "agri_basket": {
            "label": "Agri & Food Processing Basket",
            "short": "Agri Basket",
            "unit": "FY24=100 Index",
            "source": "World Bank Pink Sheet (6-item equal weight)",
            "source_url": "https://www.worldbank.org/en/research/commodity-markets",
            "note": "Equal-weighted index of Palm Oil, Soybeans, Maize, Rice (Thai 5%), Wheat (HRW), and World Sugar.",
            "monthly_usd": agri_basket,
        },
        "cotton": {
            "label": "Cotton (Cotlook A Index — Apparel)",
            "short": "Cotton",
            "unit": "$/kg",
            "source": "World Bank Pink Sheet (BC)",
            "source_url": "https://www.worldbank.org/en/research/commodity-markets",
            "note": "Global textile/apparel raw material benchmark.",
            "monthly_usd": wb["BC"],
        },
    }

    fx_fy = {fy: round(fy_avg(usdinr, fy), 4) for fy in ["FY24", "FY25", "FY26"]}
    fx_chg = {
        "FY24_FY25": round((fx_fy["FY25"] / fx_fy["FY24"] - 1) * 100, 2),
        "FY25_FY26": round((fx_fy["FY26"] / fx_fy["FY25"] - 1) * 100, 2),
        "FY24_FY26": round((fx_fy["FY26"] / fx_fy["FY24"] - 1) * 100, 2),
    }

    commodities_out = {}
    for key, meta in raw_commodities.items():
        m_usd = meta["monthly_usd"]
        m_inr = {m: m_usd[m] * usdinr[m] for m in ALL_MONTHS}

        fy_usd = {fy: round(fy_avg(m_usd, fy), 2) for fy in ["FY24", "FY25", "FY26"]}
        fy_inr = {fy: round(fy_avg(m_inr, fy), 2) for fy in ["FY24", "FY25", "FY26"]}

        base_usd = fy_avg(m_usd, "FY24")
        base_inr = fy_avg(m_inr, "FY24")

        commodities_out[key] = {
            "label": meta["label"],
            "short": meta["short"],
            "unit": meta["unit"],
            "source": meta["source"],
            "source_url": meta["source_url"],
            "note": meta["note"],
            "fy_usd": fy_usd,
            "fy_inr": fy_inr,
            "pct_usd": {
                "FY24_FY25": round((fy_usd["FY25"] / fy_usd["FY24"] - 1) * 100, 2),
                "FY25_FY26": round((fy_usd["FY26"] / fy_usd["FY25"] - 1) * 100, 2),
                "FY24_FY26": round((fy_usd["FY26"] / fy_usd["FY24"] - 1) * 100, 2),
            },
            "pct_inr": {
                "FY24_FY25": round((fy_inr["FY25"] / fy_inr["FY24"] - 1) * 100, 2),
                "FY25_FY26": round((fy_inr["FY26"] / fy_inr["FY25"] - 1) * 100, 2),
                "FY24_FY26": round((fy_inr["FY26"] / fy_inr["FY24"] - 1) * 100, 2),
            },
            "indexed_usd": [round((m_usd[m] / base_usd) * 100, 2) for m in ALL_MONTHS],
            "indexed_inr": [round((m_inr[m] / base_inr) * 100, 2) for m in ALL_MONTHS],
        }

    # Verified OfBusiness / OFB Tech Ltd & Oxyzo Financial Services public financials (INR Crore)
    financials = {
        "consolidated_revenue": {"FY24": 19296, "FY25": 22241, "FY26": 20645},
        "consolidated_pat": {"FY24": 603, "FY25": 597, "FY26": 724},
        "oxyzo_revenue": {"FY24": 903, "FY25": 1207, "FY26": 1494},
        "oxyzo_pat": {"FY24": 291, "FY25": 339, "FY26": 375},
        "oxyzo_aum": {"FY24": 6500, "FY25": 8427, "FY26": 11822},
        "commerce_revenue": {
            "FY24": 18393,  # Implied: 19,296 - 903 (Apparel 843 / 4.6% implies ~18,326)
            "FY25": 21034,  # Implied: 22,241 - 1,207
            "FY26": 19174,  # Explicitly reported in FY26 press release (intercompany elim ~ -23 Cr)
        },
        "commerce_ebitda": {"FY25": 575, "FY26": 769},
        "commerce_ebitda_margin_pct": {"FY25": 2.6, "FY26": 4.0},
        "commerce_ocf": {"FY25": 715, "FY26": 1302},
        "commerce_fcff": {"FY26": 390},
        "apparel_revenue": {
            "FY24": 843,   # Explicitly reported (4.6% of Commerce)
            "FY25": 1600,  # Midpoint estimate (not disclosed; FY24=843, FY26=3,002)
            "FY26": 3002,  # Explicitly reported (15.7% of Commerce)
            "FY25_is_estimated": True,
        },
        "ex_apparel_commerce": {
            "FY24": 17550,  # 18,393 - 843
            "FY25": 19434,  # 21,034 - 1,600 (sensitive to FY25 apparel est.)
            "FY26": 16172,  # 19,174 - 3,002 (exact disclosed difference!)
        },
    }

    output = {
        "meta": {
            "pink_sheet_updated": updated,
            "months": ALL_MONTHS,
            "generated_note": "All monthly commodity series pulled directly from World Bank Pink Sheet (Dec 2026) and FRED/BLS.",
        },
        "fx_usdinr": {
            "fy_avg": fx_fy,
            "pct_change": fx_chg,
            "monthly": [round(usdinr[m], 2) for m in ALL_MONTHS],
            "source": "FRED / Federal Reserve H.10 (DEXINUS)",
            "source_url": "https://fred.stlouisfed.org/series/DEXINUS",
        },
        "financials": financials,
        "commodities": commodities_out,
        "sources": [
            {
                "id": "S1",
                "title": "OfBusiness FY26 Press Release / Economic Times & Entrackr",
                "detail": "FY26 Consolidated Revenue ₹20,645 Cr (-7% YoY vs ₹22,241 Cr), PAT ₹724 Cr (+21%), Commerce Revenue ₹19,174 Cr, Commerce EBITDA ₹769 Cr (4.0% vs 2.6% / ₹575 Cr), OCF ₹1,302 Cr, FCFF ₹390 Cr.",
                "url": "https://www.ofbusiness.com/",
            },
            {
                "id": "S2",
                "title": "OfBusiness Apparel Vertical Disclosure (Apparel Resources / ET)",
                "detail": "Apparel revenue grew >3.5x from ₹843 Cr (4.6% of Commerce) in FY24 to ₹3,002 Cr (15.7% of Commerce) in FY26, bolstered by Indian Designs acquisition.",
                "url": "https://apparelresources.com/",
            },
            {
                "id": "S3",
                "title": "Oxyzo Financial Services FY24-FY26 Results (Entrackr / CRISIL)",
                "detail": "Standalone operating revenue: ₹903 Cr (FY24) → ₹1,207 Cr (FY25) → ₹1,494 Cr (FY26); PAT: ₹291 Cr → ₹339 Cr → ₹375 Cr; AUM ₹11,822 Cr (GNPA 0.75%).",
                "url": "https://www.oxyzo.in/",
            },
            {
                "id": "S4",
                "title": "OfBusiness FY24 Statutory Filings (Entrackr / ET / ICRA)",
                "detail": "FY24 Consolidated Revenue ₹19,296 Cr, PAT ₹603 Cr; ICRA credit rating notes manufacturing share scaling toward ~35% by FY25.",
                "url": "https://www.icra.in/",
            },
            {
                "id": "S5",
                "title": "World Bank Commodity Markets Pink Sheet (Updated Dec 2, 2026)",
                "detail": "Monthly nominal USD series for Iron Ore, Aluminium (LME), Brent Crude, Cotton (A Index), and 6-item Agri Basket (Apr 2023 – Mar 2026).",
                "url": "https://www.worldbank.org/en/research/commodity-markets",
            },
            {
                "id": "S6",
                "title": "FRED / US BLS Producer Price Indices & Federal Reserve H.10 FX",
                "detail": "WPU101707 (Steel Sheet & Strip), WPU066 (Plastic Resins & Materials), and DEXINUS (USD/INR Spot) used to fill Pink Sheet gaps and convert USD prices to INR.",
                "url": "https://fred.stlouisfed.org/",
            },
        ],
    }

    out_path = DATA_DIR / "decomposition.json"
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(output, f, indent=2)

    print("=== FX USD/INR FY Averages ===")
    print(fx_fy, fx_chg)
    print("\n=== Commodity FY Changes (USD vs INR) ===")
    for k, c in commodities_out.items():
        print(
            f"{c['short']:14s} | "
            f"FY24->25 USD: {c['pct_usd']['FY24_FY25']:+6.2f}% (INR: {c['pct_inr']['FY24_FY25']:+6.2f}%) | "
            f"FY25->26 USD: {c['pct_usd']['FY25_FY26']:+6.2f}% (INR: {c['pct_inr']['FY25_FY26']:+6.2f}%) | "
            f"FY24->26 INR: {c['pct_inr']['FY24_FY26']:+6.2f}%"
        )
    print(f"\nWrote {out_path}")


if __name__ == "__main__":
    main()
