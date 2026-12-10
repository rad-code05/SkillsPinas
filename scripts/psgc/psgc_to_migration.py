"""Turn a PSA PSGC publication (.xlsx) into a Supabase data migration for one province.

Usage (repo root, Python 3.10+, standard library only):
    python -I scripts/psgc/psgc_to_migration.py <PSGC datafile.xlsx> <10-digit province code> <out.sql>

Example (Surigao del Norte):
    python -I scripts/psgc/psgc_to_migration.py \
        scripts/psgc/source/PSGC-3Q-2026-Publication-Datafile.xlsx 1606700000 \
        supabase/migrations/<timestamp>_places_surigao_del_norte.sql

Writes the province's region, the province, every city/municipality and barangay
as upserts keyed by psgc_code, with the source file name, SHA-256, publication date
and row counts in the header. It prints the same facts for docs/data/places.md.
Names are kept exactly as published, except leading/trailing spaces (a spreadsheet
artifact) are trimmed. Anything unexpected stops the script instead of guessing.

An .xlsx is a zip of XML files, so no third-party package is needed.
"""

from __future__ import annotations

import hashlib
import re
import sys
import unicodedata
import zipfile
import xml.etree.ElementTree as ET
from dataclasses import dataclass
from pathlib import Path

NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
RELS = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
PSGC_SHEET = "PSGC"
METADATA_SHEET = "Metadata"
# PSGC sheet columns (header row 1), checked before use.
EXPECTED_HEADERS = {"B": "10-digit PSGC", "C": "Name", "E": "Geographic Level"}
LEVEL_KIND = {"City": "city", "Mun": "municipality"}


class PsgcError(Exception):
    pass


@dataclass(frozen=True)
class Place:
    code: str
    name: str
    level: str


def read_workbook(path: Path) -> dict[str, list[dict[str, str]]]:
    """Return {sheet name: rows}, each row a {column letter: text} dict."""
    with zipfile.ZipFile(path) as z:
        strings = [
            "".join(t.text or "" for t in si.iter(f"{NS}t"))
            for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall(f"{NS}si")
        ]
        workbook = ET.fromstring(z.read("xl/workbook.xml"))
        rels = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
        targets = {r.get("Id"): r.get("Target") for r in rels}
        sheets: dict[str, list[dict[str, str]]] = {}
        for sheet in workbook.iter(f"{NS}sheet"):
            name = sheet.get("name")
            if name not in (PSGC_SHEET, METADATA_SHEET):
                continue
            target = targets[sheet.get(f"{RELS}id")].lstrip("/")
            target = target if target.startswith("xl/") else f"xl/{target}"
            sheets[name] = list(read_rows(ET.fromstring(z.read(target)), strings))
    for needed in (PSGC_SHEET, METADATA_SHEET):
        if needed not in sheets:
            raise PsgcError(f"sheet {needed!r} not found; has the PSA file layout changed?")
    return sheets


def read_rows(root: ET.Element, strings: list[str]):
    for row in root.iter(f"{NS}row"):
        cells: dict[str, str] = {}
        for c in row.findall(f"{NS}c"):
            ref = re.match(r"[A-Z]+", c.get("r", ""))
            if ref is None:
                raise PsgcError("a cell without a column reference; has the file layout changed?")
            col = ref.group()
            kind = c.get("t")
            if kind == "inlineStr":
                cells[col] = "".join(t.text or "" for t in c.iter(f"{NS}t"))
                continue
            v = c.find(f"{NS}v")
            if v is None or v.text is None:
                continue
            cells[col] = strings[int(v.text)] if kind == "s" else v.text
        yield cells


def publication_date(metadata: list[dict[str, str]]) -> str:
    for row in metadata:
        if row.get("A", "").strip().lower() == "publication date:":
            return row.get("B", "").strip()
    raise PsgcError("publication date not found in the Metadata sheet")


def clean_name(raw: str, code: str) -> str:
    name = unicodedata.normalize("NFC", raw).strip()
    if not name or any(unicodedata.category(ch)[0] == "C" for ch in name):
        raise PsgcError(f"{code}: empty name or control character in {raw!r}")
    # The database search rule (lower + translate) doesn't fold inner spaces; the
    # app's toSearchName does. Stop rather than let the two disagree.
    if re.search(r"\s{2}|[^\S ]", name):
        raise PsgcError(f"{code}: double or unusual space inside {raw!r}")
    return name


def province_places(rows: list[dict[str, str]], province: str) -> list[Place]:
    header = rows[0]
    for col, title in EXPECTED_HEADERS.items():
        if header.get(col, "").strip() != title:
            raise PsgcError(f"column {col} should be {title!r}, found {header.get(col)!r}")
    region = province[:2] + "0" * 8
    places: list[Place] = []
    for row in rows[1:]:
        code = row.get("B", "").strip()
        level = row.get("E", "").strip()
        if not level:
            # Blank rows and footnotes under the table. A code of this province with
            # no level is something new: stop.
            if code[:5] == province[:5]:
                raise PsgcError(f"{code}: no geographic level")
            continue
        if not re.fullmatch(r"\d{10}", code):
            raise PsgcError(f"bad PSGC code {code!r}")
        if code == region or code[:5] == province[:5]:
            places.append(Place(code, clean_name(row.get("C", ""), code), level))
    return places


def check_tree(places: list[Place], province: str) -> None:
    by_code = {p.code: p for p in places}
    if len(by_code) != len(places):
        raise PsgcError("duplicate PSGC codes")
    region = province[:2] + "0" * 8
    if by_code.get(region, Place("", "", "")).level != "Reg":
        raise PsgcError(f"region {region} missing")
    if by_code.get(province, Place("", "", "")).level != "Prov":
        raise PsgcError(f"province {province} missing (is the code a province?)")
    for p in places:
        if p.level in LEVEL_KIND:
            if p.code[7:] != "000":
                raise PsgcError(f"{p.code}: city/municipality code should end in 000")
        elif p.level == "Bgy":
            parent = by_code.get(p.code[:7] + "000")
            if parent is None or parent.level not in LEVEL_KIND:
                raise PsgcError(f"{p.code}: barangay without its city/municipality")
        elif p.code not in (region, province):
            # Districts and sub-municipalities (e.g. Manila) need a decision first.
            raise PsgcError(f"{p.code}: level {p.level!r} is not handled yet")


def chunks(items: list[Place], size: int) -> list[list[Place]]:
    return [items[i:i + size] for i in range(0, len(items), size)]


def sql_text(value: str) -> str:
    return "'" + value.replace("'", "''") + "'"


def build_migration(places: list[Place], province: str, source: Path, sha256: str, published: str) -> tuple[str, dict[str, int]]:
    region = province[:2] + "0" * 8
    cities = [p for p in places if p.level in LEVEL_KIND]
    barangays = [p for p in places if p.level == "Bgy"]
    counts = {
        "regions": 1,
        "provinces": 1,
        "cities": sum(p.level == "City" for p in cities),
        "municipalities": sum(p.level == "Mun" for p in cities),
        "barangays": len(barangays),
    }
    by_code = {p.code: p for p in places}
    out = [
        f"-- Generated by scripts/psgc/psgc_to_migration.py. Do not edit by hand: re-run the script.",
        f"-- Places of {by_code[province].name} (PSGC {province}) and its region.",
        f"-- Source: Philippine Statistics Authority (PSA), Philippine Standard Geographic Code.",
        f"--   File: {source.name}",
        f"--   SHA-256: {sha256}",
        f"--   Publication date: {published}",
        f"--   Rows: {counts['regions']} region, {counts['provinces']} province, {counts['cities']} city, "
        f"{counts['municipalities']} municipalities, {counts['barangays']} barangays.",
        f"-- Use constraint (PSA): acknowledge the PSA as the source. See docs/data/places.md.",
        f"-- Upserts by psgc_code, so a later publication can rename places in place.",
        "",
        "insert into public.regions (psgc_code, name) values",
        f"  ({sql_text(region)}, {sql_text(by_code[region].name)})",
        "on conflict (psgc_code) do update set name = excluded.name;",
        "",
        "insert into public.provinces (psgc_code, name, region_id)",
        f"select {sql_text(province)}, {sql_text(by_code[province].name)}, r.id",
        f"from public.regions r where r.psgc_code = {sql_text(region)}",
        "on conflict (psgc_code) do update set name = excluded.name, region_id = excluded.region_id;",
        "",
        "insert into public.cities (psgc_code, name, kind, province_id)",
        "select v.psgc_code, v.name, v.kind::public.city_kind, p.id",
        "from (values",
        ",\n".join(f"  ({sql_text(c.code)}, {sql_text(c.name)}, {sql_text(LEVEL_KIND[c.level])})" for c in cities),
        ") as v (psgc_code, name, kind)",
        f"join public.provinces p on p.psgc_code = {sql_text(province)}",
        "on conflict (psgc_code) do update",
        "  set name = excluded.name, kind = excluded.kind, province_id = excluded.province_id;",
        "",
        "insert into public.barangays (psgc_code, name, city_id)",
        "select v.psgc_code, v.name, c.id",
        "from (values",
        ",\n".join(f"  ({sql_text(b.code)}, {sql_text(b.name)}, {sql_text(b.code[:7] + '000')})" for b in barangays),
        ") as v (psgc_code, name, city_code)",
        "join public.cities c on c.psgc_code = v.city_code",
        "on conflict (psgc_code) do update set name = excluded.name, city_id = excluded.city_id;",
        "",
        "-- Stop if the database has places of this province that this publication no",
        "-- longer lists (re-coded, merged or removed): handle them by hand first,",
        "-- checking who references them (docs/data/places.md, \"Refreshing\").",
        "do $$",
        "declare",
        "  stale text;",
        "begin",
        "  select string_agg(psgc_code, ', ' order by psgc_code) into stale from (",
        f"    select psgc_code from public.provinces where psgc_code like {sql_text(province[:5] + '%')}",
        f"    union all select psgc_code from public.cities where psgc_code like {sql_text(province[:5] + '%')}",
        f"    union all select psgc_code from public.barangays where psgc_code like {sql_text(province[:5] + '%')}",
        "  ) existing",
        "  where psgc_code <> all (array[",
        ",\n".join("    " + ", ".join(sql_text(p.code) for p in chunk) for chunk in chunks([p for p in places if p.code != region], 8)),
        "  ]::char(10)[]);",
        "  if stale is not null then",
        "    raise exception 'Places not in this PSGC publication: %. Handle them by hand first (docs/data/places.md).', stale;",
        "  end if;",
        "end",
        "$$;",
        "",
    ]
    return "\n".join(out), counts


def main(argv: list[str]) -> int:
    if len(argv) != 4:
        print(__doc__, file=sys.stderr)
        return 2
    source, province, target = Path(argv[1]), argv[2], Path(argv[3])
    if not re.fullmatch(r"\d{5}00000", province):
        print("The province code is the 10-digit PSGC ending in 00000, e.g. 1606700000.", file=sys.stderr)
        return 2
    try:
        sha256 = hashlib.sha256(source.read_bytes()).hexdigest()
        sheets = read_workbook(source)
        published = publication_date(sheets[METADATA_SHEET])
        places = province_places(sheets[PSGC_SHEET], province)
        check_tree(places, province)
        sql, counts = build_migration(places, province, source, sha256, published)
    except (PsgcError, OSError, zipfile.BadZipFile, KeyError, ET.ParseError) as error:
        print(f"Stopped: {error}", file=sys.stderr)
        return 1
    target.write_text(sql, encoding="utf-8", newline="\n")
    print(f"Wrote {target}")
    print(f"File: {source.name}\nSHA-256: {sha256}\nPublication date: {published}")
    print("Rows: " + ", ".join(f"{k} {v}" for k, v in counts.items()))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
