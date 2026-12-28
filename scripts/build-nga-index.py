"""Builds src/search/catalogs/nga.json.gz from the National Gallery of Art's CC0 catalog files.
Usage: python3 scripts/build-nga-index.py <folder with objects.csv, published_images.csv, objects_terms.csv> <nga.json.gz>
Files: https://github.com/NationalGalleryOfArt/opendata/tree/main/data
"""
import collections, csv, gzip, json, sys

folder, target = sys.argv[1:]
csv.field_size_limit(10**9)


def rows(name):
    with open(f"{folder}/{name}.csv", encoding="utf-8", newline="") as f:
        yield from csv.DictReader(f)


images = {r["depictstmsobjectid"]: (r["uuid"], r["width"], r["height"]) for r in rows("published_images") if r["openaccess"] == "1" and r["viewtype"] == "primary"}
terms = collections.defaultdict(set)
for r in rows("objects_terms"):
    if r["objectid"] in images and r["termtype"] in ("Theme", "Style", "School", "Keyword", "Technique"):
        terms[r["objectid"]].add(r["term"])
works = [
    [int(r["objectid"]), r["title"], r["attribution"], r["displaydate"], r["medium"][:60], r["classification"], " ".join(sorted(terms[r["objectid"]])), *images[r["objectid"]]]
    for r in rows("objects")
    if r["objectid"] in images and r["isvirtual"] != "1"
]
with gzip.open(target, "wt", encoding="utf-8") as f:
    json.dump(works, f, ensure_ascii=False, separators=(",", ":"))
print(len(works), "works")
