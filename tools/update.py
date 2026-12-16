#!/usr/bin/env python3
"""DeckVault - mise a jour quotidienne des donnees Cardmarket.

Telecharge les fichiers publics de Cardmarket (catalogue produits + guide des prix),
les compacte par jeu et met a jour l'historique des prix des cartes suivies.

Usage:
  python3 update.py --out DIR [--tracked tracked.json] [--hist old_hist.json] [--src DIR_LOCAL]

--src : dossier contenant des fichiers deja telecharges (tests hors ligne).
Sortie : DIR/data/g_<jeu>.json, DIR/data/hist.json, DIR/data/meta.json
"""
import time
import argparse, json, os, re, sys, gzip, urllib.request, datetime

BASE = "https://downloads.s3.cardmarket.com/productCatalog"
# Jeux de l'appli -> mots-cles cherches dans categoryName pour detecter l'id Cardmarket
GAMES = {
    "pokemon": {"hint": 6, "kw": ["pok"]},
    "onepiece": {"hint": 18, "kw": ["one piece"]},
    "magic": {"hint": 1, "kw": ["magic"]},
    "yugioh": {"hint": 3, "kw": ["yugioh", "yu-gi-oh", "yu gi oh"]},
    "swu": {"hint": 21, "kw": ["star wars unlimited"]},
    "riftbound": {"hint": 22, "kw": ["riftbound"]},
    "lorcana": {"hint": 19, "kw": ["lorcana"]},
    "cyberpunk": {"hint": 23, "kw": ["cyberpunk"]},
    "gundam": {"hint": 24, "kw": ["gundam"]},
}
MAX_HIST = 120  # jours gardes par carte suivie


def fetch(url, src=None):
    name = url.rstrip("/").rsplit("/", 1)[-1]
    if src:
        p = os.path.join(src, name)
        if not os.path.exists(p):
            return None
        with open(p, "rb") as f:
            raw = f.read()
    else:
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "DeckVault/1.0"})
            with urllib.request.urlopen(req, timeout=120) as r:
                raw = r.read()
        except Exception as e:  # 403/404/reseau
            print("  ! %s : %s" % (name, e), file=sys.stderr)
            return None
    if raw[:2] == b"\x1f\x8b":
        raw = gzip.decompress(raw)
    try:
        return json.loads(raw.decode("utf-8"))
    except Exception as e:
        print("  ! JSON invalide %s : %s" % (name, e), file=sys.stderr)
        return None


def norm(k):
    return re.sub(r"[^a-z0-9]", "", k.lower())


def first_list(obj):
    """Renvoie la premiere liste d'objets trouvee dans le JSON (products / priceGuides...)."""
    if isinstance(obj, list):
        return obj
    if isinstance(obj, dict):
        for k, v in obj.items():
            if isinstance(v, list) and (not v or isinstance(v[0], dict)):
                return v
    return []


def created(obj):
    if isinstance(obj, dict):
        for k, v in obj.items():
            if norm(k) in ("createdat", "date", "created"):
                return str(v)
    return None


def num(v):
    try:
        if v is None or v == "":
            return None
        x = float(v)
        return round(x, 2) if x > 0 else None
    except Exception:
        return None


def prod_fields(p):
    d = {norm(k): v for k, v in p.items()}
    pid = d.get("idproduct") or d.get("id")
    name = (d.get("name") or d.get("enname") or d.get("productname") or "").replace('""', '"')
    exp = d.get("idexpansion") or 0
    expname = d.get("expansionname") or d.get("expansion") or None
    if isinstance(expname, dict):
        expname = expname.get("enName") or expname.get("name")
    cat = d.get("categoryname") or ""
    num_ = d.get("number") or d.get("nr") or d.get("collectornumber") or ""
    rar = d.get("rarity") or ""
    return pid, str(name), exp, expname, str(cat), str(num_), str(rar)


PRICE_KEYS = [  # ordre du tableau compact
    ("trend", ["trend", "trendprice"]),
    ("low", ["low", "lowprice"]),
    ("avg1", ["avg1"]),
    ("avg7", ["avg7"]),
    ("avg30", ["avg30"]),
    ("avg", ["avg", "sellprice", "average"]),
    ("trendf", ["trendfoil", "foiltrend", "trendholo"]),
    ("lowf", ["lowfoil", "foillow", "lowholo"]),
    ("avg30f", ["avg30foil", "foilavg30", "avg30holo"]),
]


GENERIC = set("""booster boosters box boxes display displays pack packs bundle bundles case cases sleeved blister blisters elite trainer
build battle collection collections tin tins premium deck decks starter prerelease kit set sets collector draft play jumpstart gift
bundle set-booster set booster-box half 3-pack 6-pack mini half-booster etb sealed bulk lot lots kit sleeves card cards special
checklane theme english japanese french german chinese korean italian spanish""".split())
SKIP_CAT = ("lot", "ticket", "accessor", "sleeve", "binder", "playmat", "deck box", "dice", "coin", "token")


def _strip_name(nm):
    nm = re.sub(r"\s+", " ", nm).strip()
    tag = ""
    mt = re.search(r"\s*(\([^)]*\))$", nm)
    if mt:
        tag, nm = " " + mt.group(1), nm[:mt.start()]
    words = nm.split(" ")
    while words and (words[-1].lower().strip("():-–") in GENERIC or re.fullmatch(r"[\d()x\-–:]+", words[-1].lower())):
        words.pop()
    return " ".join(words).strip(" -–:"), tag


def exp_names(cards, sealed):
    """Nom d'extension déduit des produits scellés (ex. 'Phantom Forces Booster' -> 'Phantom Forces').
    Les extensions « fourre-tout » de Cardmarket (coffrets premium, promos diverses) reçoivent un nom générique
    plutôt que le nom d'un seul de leurs produits."""
    by = {}
    for r in sealed:
        if any(k in r[3].lower() for k in SKIP_CAT):
            continue
        by.setdefault(r[2], []).append(r)
    codes, coded = {}, {}
    for r in cards:
        m = re.search(r"\(([A-Z]{1,5}\d{0,3}[a-z]?)-\d+[a-z]?\)", r[1])
        if m:
            codes.setdefault(r[2], {}).setdefault(m.group(1), 0)
            codes[r[2]][m.group(1)] += 1
            coded[r[2]] = coded.get(r[2], 0) + 1
    out = {}
    for e in set(list(by) + list(codes)):
        rs = by.get(e, [])
        boosters = [x for x in rs if "booster" in x[3].lower()]
        name, tag = "", ""
        bname, btag = _strip_name(min(boosters, key=lambda x: len(x[1]))[1]) if boosters else ("", "")
        share = sum(1 for x in rs if bname and x[1].lower().startswith(bname.lower())) if bname else 0
        catch_all = len(rs) >= 3 and share * 2 < len(rs)
        if boosters and not catch_all:
            name, tag = bname, btag
        elif len(rs) == 1:
            name, tag = _strip_name(rs[0][1])
        elif rs:
            stems = [_strip_name(x[1]) for x in rs]
            words = [s[0].split(" ") for s in stems]
            common = []
            for col in zip(*words):
                if all(w == col[0] for w in col):
                    common.append(col[0])
                else:
                    break
            tags = {s[1] for s in stems}
            tag = tags.pop() if len(tags) == 1 else ""
            name = " ".join(common).strip(" -–:") if len(common) >= 2 else "Coffrets et produits spéciaux"
        if name and tag:
            name += tag
        code = ""
        if e in codes:
            code, n = max(codes[e].items(), key=lambda kv: kv[1])
            if n < 3 or n < 0.5 * coded.get(e, 0) or catch_all or name.startswith("Coffrets"):
                code = ""
        if name and code and code.lower() not in name.lower():
            out[str(e)] = "%s · %s" % (code, name)
        elif name:
            out[str(e)] = name
        elif code:
            out[str(e)] = code
    return out


def detect_ids(src):
    """Associe chaque jeu a son idGame Cardmarket en lisant categoryName."""
    found = {}
    cache = {}
    order = [g["hint"] for g in GAMES.values()] + [i for i in range(1, 40)]
    seen = set()
    for gid in order:
        if gid in seen or len(found) == len(GAMES):
            continue
        seen.add(gid)
        data = fetch("%s/productList/products_singles_%d.json" % (BASE, gid), src)
        if data is None:
            continue
        lst = first_list(data)
        cats = " ".join({str(prod_fields(p)[4]).lower() for p in lst[:400]})
        for key, g in GAMES.items():
            if key in found:
                continue
            if any(k in cats for k in g["kw"]):
                # "Star Wars Unlimited" ne doit pas capter Star Wars Destiny et inversement
                if key == "swu" and "unlimited" not in cats:
                    continue
                found[key] = gid
                cache[gid] = data
                break
    return found, cache


def build_game(key, gid, singles, src):
    sealed = fetch("%s/productList/products_nonsingles_%d.json" % (BASE, gid), src)
    prices = fetch("%s/priceGuide/price_guide_%d.json" % (BASE, gid), src)
    exps = {}
    cards = []
    for p in first_list(singles):
        pid, name, exp, expname, cat, nr, rar = prod_fields(p)
        if not pid:
            continue
        if expname and exp:
            exps[str(exp)] = expname
        row = [int(pid), name, int(exp or 0)]
        if nr or rar:
            row += [nr, rar]
        cards.append(row)
    # numerotation des versions (V.1, V.2...) quand le meme nom existe plusieurs fois dans une extension
    groups = {}
    for r in cards:
        groups.setdefault((r[1], r[2]), []).append(r)
    for g in groups.values():
        if len(g) > 1:
            g.sort(key=lambda r: r[0])
            for i, r in enumerate(g):
                if not re.search(r"\(V\.?\s*\d+\)", r[1]):
                    r[1] = "%s (V.%d)" % (r[1], i + 1)
    seal = []
    for p in first_list(sealed or {}):
        pid, name, exp, expname, cat, nr, rar = prod_fields(p)
        if pid:
            if expname and exp:
                exps[str(exp)] = expname
            seal.append([int(pid), name, int(exp or 0), cat])
    pr = {}
    for p in first_list(prices or {}):
        d = {norm(k): v for k, v in p.items()}
        pid = d.get("idproduct")
        if not pid:
            continue
        arr = []
        for _, names in PRICE_KEYS:
            v = None
            for n in names:
                if n in d:
                    v = num(d[n])
                    break
            arr.append(v)
        while arr and arr[-1] is None:
            arr.pop()
        if arr:
            pr[str(int(pid))] = arr
    for k, v in exp_names(cards, seal).items():
        exps.setdefault(k, v)
    return {
        "game": key,
        "idGame": gid,
        "date": created(prices) or created(singles) or datetime.date.today().isoformat(),
        "exps": exps,
        "cards": cards,
        "sealed": seal,
        "prices": pr,
        "priceKeys": [k for k, _ in PRICE_KEYS],
    }


def op_traits(src):
    """Types officiels One Piece (equipages) par code de carte, depuis optcgapi.com (facultatif)."""
    out = {}
    for ep in ("allSetCards", "allSTCards", "allPromoCards"):
        data = None
        for attempt in range(3):  # optcgapi est parfois lent ou indisponible quelques minutes
            data = fetch("https://optcgapi.com/api/%s/" % ep, src)
            if data or src or ep == "allPromoCards":
                break
            time.sleep(20)
        for c in (data if isinstance(data, list) else first_list(data or {})):
            if not isinstance(c, dict):
                continue
            d = {norm(k): v for k, v in c.items()}
            code = d.get("cardsetid") or d.get("code") or d.get("id")
            typ = d.get("subtypes") or d.get("types") or d.get("family") or d.get("type")
            if isinstance(typ, list):
                typ = "/".join(map(str, typ))
            if code and typ and isinstance(typ, str):
                out[str(code).upper()] = typ.strip()
            if code:  # leaders et cartes « autant d'exemplaires que voulu »
                kind = ""
                if norm(str(d.get("cardtype") or "")) == "leader":
                    kind = "L"
                elif re.search(r"any number of (this card|cards)", str(d.get("cardtext") or ""), re.I):
                    kind = "U"
                if kind:
                    KINDS[str(code).upper()] = kind
                if kind == "L" and d.get("cardcolor"):
                    LCOL[str(code).upper()] = str(d.get("cardcolor"))
                if d.get("cardcolor"):  # couleur et type de toutes les cartes (rangement par couleur / par leader)
                    OCOL[str(code).upper()] = str(d.get("cardcolor"))
                rr = str(d.get("rarity") or "").strip()  # rareté (C, UC, R, SR, SEC, L, SP CARD, TR, P…)
                if rr:
                    img = str(d.get("cardimageid") or code).upper()
                    ORARP[img] = rr
                    if "_P" not in img:
                        ORAR[str(code).upper()] = rr
                    else:
                        ORAR.setdefault(str(code).upper(), rr)
                ct = norm(str(d.get("cardtype") or ""))
                if ct:
                    OTYPE[str(code).upper()] = {"leader": "L", "character": "C", "event": "E", "stage": "S"}.get(ct, ct[:1].upper())
    return out


KINDS, LCOL, OCOL, OTYPE, ORAR, ORARP = {}, {}, {}, {}, {}, {}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--tracked")
    ap.add_argument("--hist")
    ap.add_argument("--src")
    a = ap.parse_args()
    os.makedirs(os.path.join(a.out, "data"), exist_ok=True)
    ids, cache = detect_ids(a.src)
    print("Jeux detectes:", ids)
    if not ids:
        print("ERREUR: aucun fichier Cardmarket accessible", file=sys.stderr)
        sys.exit(2)
    today = datetime.date.today().isoformat()
    meta = {"updated": today, "games": {}}
    allprices = {}
    for key, gid in ids.items():
        g = build_game(key, gid, cache[gid], a.src)
        if key == "onepiece":
            g["traits"] = op_traits(a.src)
            g["kinds"], g["lcol"], g["ocol"], g["otype"] = KINDS, LCOL, OCOL, OTYPE
            g["orar"], g["orarp"] = ORAR, ORARP
            if not KINDS:  # optcgapi injoignable : on garde les données de la publication précédente
                prev = None
                base = os.environ.get("SITE_URL", "").rstrip("/")
                if base:
                    try:
                        with urllib.request.urlopen(base + "/data/g_onepiece.json", timeout=120) as r:
                            prev = json.loads(r.read().decode("utf-8"))
                    except Exception as e:
                        print("  ! reprise des données optcgapi : %s" % e)
                if prev:
                    for k in ("traits", "kinds", "lcol", "ocol", "otype", "orar", "orarp"):
                        if not g.get(k) and prev.get(k):
                            g[k] = prev[k]
                    print("  onepiece: optcgapi injoignable, données précédentes reprises (%d leaders)" % sum(1 for v in g.get("kinds", {}).values() if v == "L"))
            print("  onepiece: %d types d'equipage" % len(g["traits"]))
        allprices[key] = g["prices"]
        path = os.path.join(a.out, "data", "g_%s.json" % key)
        with open(path, "w", encoding="utf-8") as f:
            json.dump(g, f, ensure_ascii=False, separators=(",", ":"))
        meta["games"][key] = {"cards": len(g["cards"]), "sealed": len(g["sealed"]),
                              "prices": len(g["prices"]), "date": g["date"],
                              "bytes": os.path.getsize(path)}
        print("  %s (id %d): %d cartes, %d scelles, %d prix, %.1f Mo" % (
            key, gid, len(g["cards"]), len(g["sealed"]), len(g["prices"]), os.path.getsize(path) / 1e6))
    # historique des cartes suivies (cartes presentes dans au moins une collection / wishlist)
    hist = {}
    if a.hist and os.path.exists(a.hist):
        try:
            hist = json.load(open(a.hist, encoding="utf-8")).get("h", {})
        except Exception:
            hist = {}
    tracked = {}
    if a.tracked and os.path.exists(a.tracked):
        tracked = json.load(open(a.tracked, encoding="utf-8"))
    for key, plist in tracked.items():
        pr = allprices.get(key, {})
        h = hist.setdefault(key, {})
        for pid in set(str(x) for x in plist):
            arr = pr.get(pid)
            if not arr:
                continue
            v = arr[0] or arr[5] if len(arr) > 5 else arr[0]
            if v is None:
                continue
            series = h.setdefault(pid, [])
            if series and series[-1][0] == today:
                series[-1][1] = v
            else:
                series.append([today, v])
            del series[:-MAX_HIST]
    with open(os.path.join(a.out, "data", "hist.json"), "w", encoding="utf-8") as f:
        json.dump({"updated": today, "h": hist}, f, separators=(",", ":"))
    with open(os.path.join(a.out, "data", "meta.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, separators=(",", ":"))
    print("OK", today)


if __name__ == "__main__":
    main()
