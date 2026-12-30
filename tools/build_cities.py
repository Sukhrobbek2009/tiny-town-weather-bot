"""Makes docs/cities.json and docs/land.json. You need it only to change the city list.

Download these files into one folder and give the folder as the argument:
  https://download.geonames.org/export/dump/cities15000.zip  (unzip it)
  https://download.geonames.org/export/dump/countryInfo.txt
  https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_land.geojson
  (save it as land.geojson)
"""

import base64
import json
import sys
from collections import Counter, defaultdict
from pathlib import Path
from zoneinfo import available_timezones

DOCS = Path(__file__).parent.parent / "docs"
PER_COUNTRY = 5      # At least this many cities, if the country has them.
BIG = 1_000_000      # Every city above this is added, up to MOST for one country.
MOST = 30
MORE = {"UZ": 25, "US": 90, "RU": 40, "TR": 30, "CA": 20, "GB": 20, "DE": 20, "FR": 15, "IT": 15, "ES": 15, "AU": 12, "KZ": 15, "JP": 20, "KR": 12}
# People already chose these names, so they never change.
FIXED = [
    ["Tashkent", "UZ", 41.30, 69.24, "Asia/Tashkent"],
    ["Samarkand", "UZ", 39.65, 66.96, "Asia/Samarkand"],
    ["Nukus", "UZ", 42.46, 59.60, "Asia/Samarkand"],
    ["Istanbul", "TR", 41.01, 28.98, "Europe/Istanbul"],
    ["London", "GB", 51.51, -0.13, "Europe/London"],
    ["Tokyo", "JP", 35.68, 139.69, "Asia/Tokyo"],
]


def build_cities(folder):
    countries = {}
    for line in (folder / "countryInfo.txt").read_text(encoding="utf-8").splitlines():
        if line and not line.startswith("#"):
            parts = line.split("\t")
            countries[parts[0]] = parts[4]

    zones = available_timezones()
    by_country = defaultdict(list)
    for line in (folder / "cities15000.txt").read_text(encoding="utf-8").splitlines():
        p = line.split("\t")
        name, lat, lon, kind, country, people, zone = p[1], p[4], p[5], p[7], p[8], int(p[14]), p[17]
        # PPLX is a part of a city. The other two no longer exist. A number means a district, like "Paris 15".
        if kind in ("PPLX", "PPLH", "PPLQ") or zone not in zones or country not in countries \
                or any(letter.isdigit() for letter in name):
            continue
        by_country[country].append((kind == "PPLC", people, name, float(lat), float(lon), zone))

    chosen = []
    fixed = {(name, country) for name, country, *_ in FIXED}
    for country, places in by_country.items():
        places.sort(key=lambda place: (not place[0], -place[1]))  # capital first
        few = MORE.get(country, PER_COUNTRY)
        for number, (capital, people, name, lat, lon, zone) in enumerate(places[:max(MOST, few)]):
            if (number < few or people >= BIG) and (name, country) not in fixed:
                chosen.append((people, [name, country, round(lat, 2), round(lon, 2), zone]))
    chosen.sort(key=lambda item: -item[0])
    cities = FIXED + [city for _, city in chosen]

    # The name is what the bot saves, so it must be unique.
    count = Counter(city[0] for city in cities)
    seen, result = set(), []
    for name, country, lat, lon, zone in cities:
        key = name
        if count[name] > 1 and [name, country, lat, lon, zone] not in FIXED:
            key = f"{name}, {countries[country]}"
        if key in seen:
            continue
        seen.add(key)
        result.append([key, country, lat, lon, zone])
    used = {city[1] for city in result}
    return {"countries": {c: n for c, n in sorted(countries.items()) if c in used}, "cities": result}


def build_land(folder, columns=360, rows=180):
    """One bit for each square degree: 1 is land. Row 0 is the north."""
    data = json.loads((folder / "land.geojson").read_text(encoding="utf-8"))
    rings = [ring for f in data["features"] for ring in f["geometry"]["coordinates"]]
    bits = bytearray(columns * rows // 8)
    for row in range(rows):
        lat = 90 - (row + 0.5) * 180 / rows
        crossings = []
        for ring in rings:
            for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
                if (y1 > lat) != (y2 > lat):
                    crossings.append(x1 + (lat - y1) * (x2 - x1) / (y2 - y1))
        crossings.sort()
        for left, right in zip(crossings[::2], crossings[1::2]):
            for column in range(columns):
                if left <= -180 + (column + 0.5) * 360 / columns < right:
                    place = row * columns + column
                    bits[place // 8] |= 128 >> (place % 8)
    return {"columns": columns, "rows": rows, "bits": base64.b64encode(bits).decode()}


if __name__ == "__main__":
    source = Path(sys.argv[1])
    world = build_cities(source)
    lines = ",\n".join(json.dumps(city, ensure_ascii=False, separators=(",", ":")) for city in world["cities"])
    countries = json.dumps(world["countries"], ensure_ascii=False)
    (DOCS / "cities.json").write_text(f'{{"countries":{countries},\n"cities":[\n{lines}\n]}}\n', encoding="utf-8")
    (DOCS / "land.json").write_text(json.dumps(build_land(source)), encoding="utf-8")
    print(len(world["cities"]), "cities in", len(world["countries"]), "countries")
