"""Build the separate ODbL French product shortlist from the official OFF export.

Download https://static.openfoodfacts.org/data/fr.openfoodfacts.org.products.csv.gz
with curl -R and pass the local file name as the only argument. Standard Python 3.
"""
import base64
import csv
import gzip
import heapq
import json
import re
import sys
import unicodedata
import zlib
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import quote

SOURCE = Path(sys.argv[1])
OUTPUT = Path(__file__).resolve().parents[1] / 'src/data/off-fr.json'
COUNT = 30_000
csv.field_size_limit(2**25)


def clean(text):
    return ' '.join(text.replace('|', ' ').split())


def normalize(text):
    plain = unicodedata.normalize('NFD', text.lower().replace('œ', 'oe').replace('æ', 'ae'))
    return re.sub('[^0-9a-z]+', ' ', ''.join(c for c in plain if not unicodedata.combining(c))).strip()


def records():
    with gzip.open(SOURCE, 'rt', encoding='utf8', newline='') as f:
        rows = csv.reader(f, delimiter='\t', quoting=csv.QUOTE_NONE)
        fields = next(rows)
        positions = [fields.index(k) for k in (
            'code', 'product_name', 'brands', 'countries_tags', 'unique_scans_n',
            'data_quality_errors_tags', 'quantity', 'serving_size', 'allergens',
            'energy-kcal_100g', 'proteins_100g', 'carbohydrates_100g', 'fat_100g',
            'fiber_100g', 'sugars_100g', 'saturated-fat_100g', 'salt_100g'
        )]
        for row in rows:
            if len(row) != len(fields):
                continue
            code, name, brand, countries, scans, errors, qty, portion, allergens, *values = (row[i] for i in positions)
            if errors or 'en:france' not in countries.split(',') or not scans.isdigit():
                continue
            if len(code) not in (8, 12, 13, 14) or not code.isdigit() or sum(int(c) * (1 if i % 2 == 0 else 3) for i, c in enumerate(reversed(code))) % 10:
                continue
            name = clean(name)
            brand = clean(brand)
            if not (2 <= len(name) <= 120 and 1 <= len(brand) <= 120):
                continue
            if not all(values[:4]) or not normalize(name) or not normalize(brand):
                continue
            try:
                numbers = [float(v) if v else None for v in values]
            except ValueError:
                continue
            kcal, p, c, fat = numbers[:4]
            if not (0 <= kcal <= 930 and p + c + fat <= 105 and all(v is None or 0 <= v <= 100 for v in numbers[1:])):
                continue
            estimate = 4 * (p + c) + 9 * fat
            fiber = numbers[4] or 0
            candidates = [estimate, estimate + 2 * fiber]
            if fiber <= c:
                candidates.append(estimate - 2 * fiber)
            if not any(max(kcal, e) < 20 or abs(kcal - e) <= .25 * max(kcal, e) for e in candidates):
                continue
            if (numbers[5] or 0) > c + 1 or (numbers[6] or 0) > fat + 1:
                continue
            ml = bool(re.search(r'\d\s*(?:[cmd]?l|litres?)\b', (qty + ' ' + portion).lower()))
            # Prepend the barcode directly to the compact row so the normalized
            # search index can be built lazily at runtime without shipping a duplicate copy.
            raw = '|'.join([code, name, brand, 'ml' if ml else 'g', clean(allergens), *('' if n is None else format(n, '.5g') for n in numbers)])
            payload = re.sub(r'[^\x00-\x7f]+|%', lambda m: quote(m[0]), raw)
            yield int(scans), code, normalize(name), normalize(brand), payload


def main():
    # Keep one popular pack size per product name and brand.
    rows, seen = [], set()
    for _, code, name, brand, payload in heapq.nlargest(COUNT * 3, records()):
        if (name, brand) not in seen:
            rows.append(payload)
            seen.add((name, brand))
        if len(rows) == COUNT:
            break
    if len(rows) < COUNT:
        raise RuntimeError('Unexpectedly small product set')
    export = dict(source='Open Food Facts contributors · ODbL 1.0',
                  date=datetime.fromtimestamp(SOURCE.stat().st_mtime, timezone.utc).date().isoformat(),
                  count=len(rows), rowsAscii='\n'.join(rows))
    compact = json.dumps(export, ensure_ascii=False, separators=(',', ':')).encode('utf8')
    compressor = zlib.compressobj(level=9, wbits=-15)
    deflated = base64.b64encode(compressor.compress(compact) + compressor.flush()).decode('ascii')
    envelope = json.dumps({'v': 2, 'd': deflated}, separators=(',', ':')) + '\n'
    OUTPUT.write_bytes(envelope.encode('utf8'))
    print(OUTPUT, len(rows), OUTPUT.stat().st_size, 'bytes')


if __name__ == '__main__':
    main()
