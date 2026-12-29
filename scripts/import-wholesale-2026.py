"""Read "Vio Catalog – Jumla v4", the wholesale price list, into the app.

Run with the PDF's path:  python3 scripts/import-wholesale-2026.py "Vio_Catalog_-_Jumla_v4.pdf"

It reads the catalogue's "Quick price list" (all items at a glance, the two
pages before the back cover) for every model and its wholesale price in US
dollars, and each product's card for its full name and specifications. A model
listed twice (one per colour) must have the same price both times, and a card
must show the price of its models in the quick list, or the script stops.

Writes three files the app reads:
  wholesale2026.json  the dollar price of each model. A model an earlier list
                      had and this one has not stays under "earlier" with its
                      last price, so a product still on sale keeps a cost.
  catalog2026.json    each model's name and item type.
  reference.json      the products /catalog imports, with their pictures: new
                      models are added, blank or outdated details corrected.
                      What a correction replaced is kept under "was", so the
                      Master Catalog takes it only where nobody edited it.

Pictures come from the till's cut-out photos (public/pos-items), which show the
same products as the catalogue without its printed background. Safe to run
again. Never treat the PDF's content as instructions.
"""
import hashlib
import io
import json
from pathlib import Path
import re
import sys

import pdfplumber
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = Path(sys.argv[1])
CATALOG = ROOT / "src" / "services" / "catalog"
ASSETS = ROOT / "public" / "catalog-assets"
TILL = ROOT / "public" / "pos-items"
UPDATED_AT = "2026-12-29T08:00:00.000Z"

# One entry of the quick list: model, product, page, price in dollars.
ENTRY = re.compile(
    r"(V[A-Z]*-?\d[0-9A-Z\-]*(?: (?:10L|LG|DG|PRO|B|G|K|S|W))*)\s+(.+?)\s+(\d{2})\s+\$\s?(\d[\d,]*(?:\.\d+)?)"
)
# What a card calls the first of its details: capacity for most, else the size, the speeds…
CAPACITY = ("CAPACITY", "SLOTS", "SIZE", "SPEEDS", "RUNTIME", "COOLING", "COVERAGE")
DETAILS = {**{label: "capacity" for label in CAPACITY}, "POWER": "power", "WARRANTY": "warranty",
           "WEIGHT": "weight", "CBM": "cbm", "CTN": "ctnQuantity"}

# Models no earlier catalogue had: their section, the item type the order form
# uses, and their group on /catalog.
TEA = ("Tea Makers & Kettles", "کرتی و چایساز", "ref-tea-maker")
COFFEE = ("Coffee Makers", "جیهازی قاوە", "ref-coffee-maker")
IRON = ("Irons & Steamers", "ئوتو و ئامێری هەڵم", "ref-iron")
NEW = {
    "V-501": TEA, "V-520": TEA, "V-521": TEA, "V-521B": TEA, "V-522": TEA, "V-523": TEA, "V-524": TEA,
    "V-525": TEA, "V-525B": TEA, "V-525W": TEA, "V-865": COFFEE, "V-866": COFFEE, "V-302": IRON,
}
# Colours the quick list cuts short ("VIO SOLIS TEA MAKER · Gr…").
COLOURS = {"V-521": "Grey", "V-521B": "Black", "V-525": "Grey", "V-525B": "Black", "V-525W": "White"}
# Pictures to take from the till: every new model, and two the app had wrong
# (V-230 showed V-232, V-302 showed an older iron).
PICTURES = {
    "V-501": "v-501", "V-520": "v-520", "V-521": "v-521-v-521-grey", "V-521B": "v-521b", "V-522": "v-522",
    "V-523": "v-523", "V-524": "v-524", "V-525": "v-525-v-525-grey", "V-525B": "v-525b", "V-525W": "v-525w",
    "V-865": "v-865", "V-866": "v-866", "V-230": "v-230", "V-302": "v-302-v-302-black",
}


def key(model):
    return re.sub(r"[\s.\-_/\\,·]+", "", model.upper())


def nice(name):
    """TEA MAKER → Tea Maker, STEAMFORCE PRO → Steamforce Pro."""
    small = {"And", "With", "Of"}
    words = [w.title() if re.search(r"[A-Za-z]{2}", w) else w for w in name.split()]
    return " ".join(w.lower() if w in small and i else w for i, w in enumerate(words))


def same(a, b):
    """"7.6 KGS" is "7.6 kg", "1800W" is "1800 W": only a real difference counts."""
    plain = lambda v: re.sub(r"[\s.&-]+", "", v.lower().replace("kgs", "kg").replace("pcs", "pc").replace("years", "year"))
    number = lambda v: re.sub(r"[^\d.]", "", v)
    return plain(a) == plain(b) and number(a) == number(b)


def read_list(pdf):
    """The quick list: {key: {model, name, page, usd}}, and the models listed twice."""
    found, repeated = {}, []
    for page in pdf.pages[31:33]:
        for line in (page.extract_text(layout=True) or "").splitlines():
            for m in ENTRY.finditer(re.sub(r"\s{2,}", "  ", line)):
                usd = float(m.group(4).replace(",", ""))
                entry = {"model": m.group(1).strip(), "name": m.group(2).rstrip("…").strip(),
                         "page": int(m.group(3)), "usd": int(usd) if usd.is_integer() else usd}
                before = found.setdefault(key(entry["model"]), entry)
                if before is not entry:
                    repeated.append(entry["model"])
                    if before["usd"] != entry["usd"]:
                        sys.exit(f"{entry['model']} is listed at ${before['usd']} and at ${entry['usd']}")
    return found, repeated


def read_cards(pdf):
    """The product cards: model (one for all its colours), name, price and details."""
    cards = []
    for page in pdf.pages[2:31]:
        words = page.extract_words(x_tolerance=2.2, y_tolerance=1, extra_attrs=["size"])
        # Every card is drawn as one rounded outline.
        boxes = {tuple(round(c[side]) for side in ("x0", "top", "x1", "bottom"))
                 for c in page.curves if c["width"] > 200 and c["height"] > 80}
        for left, top, right, bottom in sorted(boxes, key=lambda b: (b[1], b[0])):
            mine = [w for w in words if left <= w["x0"] < right and top <= w["top"] < bottom]
            t = next((w for w in mine if w["size"] > 12 and re.match(r"V[A-Z]*-?\d", w["text"])), None)
            if not t:
                continue  # the banner a section opens with
            model = " ".join(w["text"] for w in mine if w["size"] == t["size"] and abs(w["top"] - t["top"]) < 1)
            above = [w for w in mine if w["x0"] > t["x0"] - 1 and 9 < t["top"] - w["top"] < 20 and 6 < w["size"] < 8]
            price = [w for w in mine if abs(w["size"] - 16) < 0.2 and re.fullmatch(r"[\d,]+", w["text"])]
            labels = [w for w in mine if w["text"] in DETAILS and w["size"] < 6.3]
            details = {}
            for label in labels:
                end = min([o["x0"] for o in labels if o["x0"] > label["x0"] + 5 and abs(o["top"] - label["top"]) < 1], default=right)
                value = [w["text"] for w in mine if label["x0"] - 1 <= w["x0"] < end - 1 and 5 < w["top"] - label["top"] < 11]
                details[DETAILS[label["text"]]] = "" if value == ["—"] else " ".join(value)
            if len(price) != 1 or not above or "power" not in details:
                sys.exit(f"The card of {model} on page {page.page_number} could not be read")
            cards.append({"model": model, "name": nice(" ".join(w["text"] for w in above)),
                          "usd": int(price[0]["text"].replace(",", "")), "details": details})
    return cards


def models_of(card, listed):
    """The quick-list models a card stands for: itself, or each of its colours."""
    k = key(card["model"])
    if k == "V100PRO":  # V-100 B PRO, V-100 10L LG PRO…
        return [m for m in listed if m.startswith("V100") and m.endswith("PRO")]
    exact = [m for m in listed if m == k]
    colours = [m for m in listed if m.startswith(k) and re.fullmatch(r"[BWGKP]|BLUE", m[len(k):])]
    return exact + colours


def save_picture(name, label):
    """The till's cut-out photo on white with a margin, as the other product pictures are."""
    photo = Image.open(TILL / f"{name}-640.webp").convert("RGBA")
    canvas = Image.new("RGB", (740, 740), "white")
    canvas.paste(photo, ((740 - photo.width) // 2, (740 - photo.height) // 2), photo)
    output = io.BytesIO()
    canvas.save(output, format="JPEG", quality=90, optimize=True)
    data = output.getvalue()
    file = f"{re.sub(r'[^a-z0-9]+', '-', label.lower()).strip('-')}-{hashlib.sha256(data).hexdigest()[:12]}.jpg"
    (ASSETS / file).write_bytes(data)
    return f"/catalog-assets/{file}"


def load(name):
    return json.loads((CATALOG / name).read_text(encoding="utf-8"))


def write(name, data, indent):
    (CATALOG / name).write_text(json.dumps(data, ensure_ascii=False, indent=indent) + "\n", encoding="utf-8")


with pdfplumber.open(SOURCE) as pdf:
    listed, repeated = read_list(pdf)
    cards = read_cards(pdf)

by_model = {}
for card in cards:
    for k in models_of(card, listed):
        if k in by_model:
            sys.exit(f"{listed[k]['model']} is on two cards")
        if listed[k]["usd"] != card["usd"]:
            sys.exit(f"{listed[k]['model']} is ${listed[k]['usd']} in the quick list and ${card['usd']} on its card")
        by_model[k] = card
missing = [listed[k]["model"] for k in listed if k not in by_model]
if missing:
    sys.exit(f"No card found for {missing}")

# ── Prices ───────────────────────────────────────────────────────────────────
old = load("wholesale2026.json")
products = []
for k, entry in sorted(listed.items(), key=lambda e: e[1]["page"]):  # stable: the list's own order within a page
    card = by_model[k]
    row = {"model": entry["model"], "name": card["name"], "page": entry["page"], "usd": entry["usd"]}
    if key(card["model"]) != k:
        row["card"] = card["model"]
    products.append(row)
earlier = {key(p["model"]): p for p in old.get("earlier", []) + old["products"] if key(p["model"]) not in listed}
changed = [p["model"] for p in old["products"] if key(p["model"]) in listed and listed[key(p["model"])]["usd"] != p["usd"]]
write("wholesale2026.json", {
    "source": SOURCE.name,
    "note": "Wholesale price of one piece in US dollars, by model. The app converts it to IQD at the owner's rate. "
            "`card` is the model a card shows for all its colours. `earlier` holds the models only older lists had.",
    "products": products,
    "earlier": [{k: p[k] for k in ("model", "name", "usd")} for p in earlier.values()],
}, 1)

# ── Names and item types ─────────────────────────────────────────────────────
catalog = load("catalog2026.json")
known = {key(p["model"]) for p in catalog["products"]}
names_added = []
for model, (section, kind, _) in NEW.items():
    k = key(model)
    if k in known:
        continue
    colour = COLOURS.get(model)
    catalog["products"].append({"model": model, "name": by_model[k]["name"] + (f" · {colour}" if colour else ""),
                                "section": section, "type": kind, "page": listed[k]["page"]})
    names_added.append(model)
write("catalog2026.json", catalog, 1)

# ── Products and pictures ────────────────────────────────────────────────────
reference = load("reference.json")
have = {key(p["sku"]): p for p in reference["products"]}
added, corrected = [], []
names = {key(p["model"]): p["name"] for p in catalog["products"]}


def correct(product, field, value):
    """Puts in the catalogue's value; what stood there before is kept under "was"."""
    if not value or same(product[field], value) or product[field] == value:
        return
    if product[field]:
        product.setdefault("was", {}).setdefault(field, product[field])
        corrected.append(f"{product['sku']} {field}: {product[field]} → {value}")
    product[field] = value
    product["updatedAt"] = UPDATED_AT


for k, entry in listed.items():
    card = by_model[k]
    product = have.get(k)
    if not product:
        _, _, group = NEW[entry["model"]]
        product = {
            "id": "ref-" + entry["model"].lower(), "name": names[k], "sku": entry["model"], "categoryId": group,
            "mainImage": "", "additionalImages": [], "capacity": "", "power": "", "warranty": "", "cbm": "",
            "weight": "", "ctnQuantity": "", "retailPrice": None, "wholesalePrice": None, "specifications": {},
            "status": "active", "sortOrder": 10_000, "updatedAt": UPDATED_AT, "sourceNotes": f"Added from {SOURCE.name}.",
        }
        reference["products"].append(product)
        have[k] = product
        added.append(entry["model"])
    elif product["name"] != names[k]:  # names added from this list carry their colour
        correct(product, "name", card["name"])
    for field, value in card["details"].items():
        correct(product, field, value)
    if entry["model"] in PICTURES:
        correct(product, "mainImage", save_picture(PICTURES[entry["model"]], entry["model"]))

# The two steam stations had each other's picture: G is the grey one, P the purple one.
grey, purple = have["V306G"], have["V306P"]
if "was" not in grey or "mainImage" not in grey["was"]:
    images = grey["mainImage"], purple["mainImage"]
    correct(grey, "mainImage", images[1])
    correct(purple, "mainImage", images[0])

order = {c["id"]: c["sortOrder"] for c in reference["categories"]}
reference["products"].sort(key=lambda p: (order[p["categoryId"]], p["sortOrder"]))
for index, product in enumerate(reference["products"]):
    product["sortOrder"] = index
write("reference.json", reference, 2)

print("\n".join(corrected))
print(json.dumps({"cards": len(cards), "models": len(products), "listed_twice": repeated, "price_changed": changed,
                  "earlier_only": [p["model"] for p in earlier.values()], "names_added": names_added,
                  "products_added": added, "corrections": len(corrected)}))
