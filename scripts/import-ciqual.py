"""Rebuild Orbit's offline extract from Anses Ciqual 2025, v1 (Etalab 2.0).

Run python scripts/import-ciqual.py [path-to-downloaded.xlsx] with Python 3.10+.
See FOOD_DATA_LICENSING.md for provenance and extraction choices.
"""

import hashlib
import io
import json
import re
import subprocess
import sys
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path


URL = "https://entrepot.recherche.data.gouv.fr/api/access/datafile/666260"
SHA256 = "5555c572fa3735991298d832d0427788fa69a11b4fd20a5d580d58942369fbb0"
OUTPUT = Path(__file__).resolve().parents[1] / "src/data/ciqual2025.json"

# Columns in the pinned French workbook, in Orbit's canonical units per 100 g.
# EU 1169/2011 energy and protein N x 6.25, not the Jones-factor columns.
COLUMNS = {
    "K": "energy_kcal",
    "J": "energy_kj",
    "P": "protein",
    "Q": "carbohydrates",
    "R": "fat",
    "AA": "fiber",
    "S": "sugars",
    "AF": "saturated_fat",
    "AG": "monounsaturated_fat",
    "AH": "polyunsaturated_fat",
    "AB": "sugar_alcohols",
    "AW": "cholesterol",
    "AX": "salt",
    "BI": "sodium",
    "BG": "potassium",
    "AY": "calcium",
    "BB": "iron",
    "BD": "magnesium",
    "BJ": "zinc",
    "BF": "phosphorus",
    "BK": "vitamin_a",
    "BV": "vitamin_b1",
    "BW": "vitamin_b2",
    "BX": "vitamin_b3",
    "BY": "vitamin_b5",
    "BZ": "vitamin_b6",
    "CB": "vitamin_b9",
    "CE": "vitamin_b12",
    "BU": "vitamin_c",
    "BN": "vitamin_d",
    "BR": "vitamin_e",
}


def read_sheet(content: bytes):
    # Use only the standard library. The file hash pins both the schema and data.
    if hashlib.sha256(content).hexdigest() != SHA256:
        raise ValueError("Not the published Ciqual 2025 v1 French workbook")
    with zipfile.ZipFile(io.BytesIO(content)) as archive:
        strings = [
            " ".join("".join(item.itertext()).split())
            for item in ET.fromstring(archive.read("xl/sharedStrings.xml"))
        ]
        with archive.open("xl/worksheets/sheet1.xml") as sheet:
            for _, row in ET.iterparse(sheet):
                if not row.tag.endswith("}row") or row.get("r") == "1":
                    continue
                cells = {}
                for cell in row:
                    col = cell.attrib["r"].rstrip("0123456789")
                    value = cell.findtext("{*}v", "")
                    cells[col] = strings[int(value)] if cell.get("t") == "s" else value
                yield cells
                row.clear()


def numeric(value: str) -> str:
    # Empty fields preserve unknowns, traces and upper bounds. Keep explicit 0.
    if value in ("", "-", "traces") or value.startswith("<"):
        return ""
    if not re.fullmatch(r"[0-9]+([,.][0-9]+)?", value):
        raise ValueError(f"Unexpected nutrient value {value!r}")
    return value.replace(",", ".")


def extract(content: bytes):
    categories = []
    foods = {}
    for row in read_sheet(content):
        if not numeric(row["K"]):
            continue
        code = row["G"]
        name = row["H"]
        category = row["E"] or row["D"]
        if not code.isdigit() or code in foods or "|" in name or not name:
            raise ValueError(f"Invalid record {code!r} {name!r}")
        if category not in categories:
            categories.append(category)
        # One string per item, so lookup and search need not allocate all
        # nutrient objects, serving options and quality assessments at startup.
        amounts = ",".join(numeric(row[col]) for col in COLUMNS)
        foods[code] = f"{name}|{categories.index(category)}|{amounts}"
    if len(foods) != 3339:
        raise ValueError(f"Unexpected number of records ({len(foods)})")
    return {"nutrients": list(COLUMNS.values()), "categories": categories, "foods": foods}


if __name__ == "__main__":
    if len(sys.argv) > 1:
        workbook = Path(sys.argv[1]).read_bytes()
    else:
        workbook = subprocess.check_output(
            ["curl", "--fail", "--silent", "--show-error", "--location", URL],
            timeout=60,
        )
    catalog = extract(workbook)
    OUTPUT.write_text(
        json.dumps(catalog, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
        newline="\n",
    )
    print(f"Wrote {len(catalog['foods'])} Ciqual records to {OUTPUT}")
