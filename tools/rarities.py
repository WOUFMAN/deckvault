#!/usr/bin/env python3
"""Raretés des cartes pour les jeux dont le catalogue Cardmarket ne les donne pas.

Écrit data/rar_<jeu>.json = {"t": horodatage, "r": {idProduct: "Rare", ...}}, relu une fois par semaine.
  - Magic : Scryfall (identifiant Cardmarket exact)
  - Yu-Gi-Oh! : YGOPRODeck, Lorcana : Lorcast, Star Wars Unlimited : SWU-DB, Riftbound : Riftcodex
    (même extension + même nom ; plusieurs versions d'une carte : la moins chère prend la rareté la plus basse)

Usage : python3 rarities.py <dossier data du site>
"""
import json, os, re, sys, time, unicodedata, urllib.request, urllib.parse

UA = {"User-Agent": "DeckVault (collection entre amis)", "Accept": "application/json"}
WEEK = 7 * 86400


def get(url, timeout=120):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def getj(url, timeout=120):
    return json.loads(get(url, timeout).decode("utf-8"))


def norm(s):
    s = unicodedata.normalize("NFKD", str(s or "")).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"\([^)]*\)", " ", s)
    return re.sub(r"[^a-z0-9]+", "", s)


def nice(r):
    r = str(r or "").replace("_", " ").strip()
    return " ".join(w if w.isupper() and len(w) <= 4 else w.capitalize() for w in r.split()) if r else ""


KW = [("quarter century", 9.6), ("starlight", 9.5), ("ghost", 9.4), ("platinum", 9.2), ("collector", 9), ("prismatic", 8.8),
      ("enchanted", 9), ("iconic", 9.3), ("epic", 8.5), ("overnumbered", 9), ("signature", 9.5), ("showcase", 9), ("hyperspace", 6.5),
      ("secret", 8), ("gold", 7.8), ("ultimate", 7.6), ("ghost", 9.4), ("ultra", 7), ("mythic", 7), ("legendary", 7), ("special", 6.8),
      ("super", 5), ("bonus", 6.8), ("rare", 4), ("uncommon", 2), ("common", 1), ("promo", 3.5)]


def rank(r):
    n = str(r or "").lower()
    for k, v in KW:
        if k in n:
            return v
    return 3


def assign(prods, idx, by_name, price):
    """prods : [(id, nom, extension)] ; idx[(ext, nom)] / by_name[nom] -> liste de raretés (une par version)."""
    groups = {}
    for pid, name, ename in prods:
        groups.setdefault((norm(ename), norm(name)), []).append(pid)
    out = {}
    per = {}
    for (e2, n2), v in idx.items():
        per.setdefault(n2, []).append((e2, v))
    for (e, n), ids in groups.items():
        rs = idx.get((e, n))
        if not rs:
            # extension au nom différent : on cherche l'extension dont le nom contient l'autre
            rs = next((v for e2, v in per.get(n, []) if e2 and e and (e2 in e or e in e2)), None)
        if not rs:
            rs = by_name.get(n)
        if not rs:
            continue
        rs = sorted(rs, key=rank)
        ids.sort(key=lambda i: (price.get(str(i)) or 0, i))
        for i, pid in enumerate(ids):
            out[str(pid)] = rs[0] if len(ids) == 1 else rs[min(i, len(rs) - 1)]
    return out


def add(idx, by_name, ename, name, rar):
    if not rar:
        return
    k = (norm(ename), norm(name))
    idx.setdefault(k, []).append(rar)
    l = by_name.setdefault(norm(name), [])
    if rar not in l:
        l.append(rar)


def src_magic(prods):
    bulk = getj("https://api.scryfall.com/bulk-data")
    d = next(x for x in bulk["data"] if x["type"] == "default_cards")
    url = d.get("jsonl_download_uri") or d.get("download_uri")
    tmp = "/tmp/scryfall_default"
    req = urllib.request.Request(url, headers={**UA, "Accept": "*/*"})
    with urllib.request.urlopen(req, timeout=900) as r, open(tmp, "wb") as f:
        while True:
            b = r.read(1 << 20)
            if not b:
                break
            f.write(b)
    import gzip
    with open(tmp, "rb") as f:
        gz = f.read(2) == b"\x1f\x8b"
    out = {}

    def take(c):
        cm, r = c.get("cardmarket_id"), c.get("rarity")
        if cm and r:
            out[str(cm)] = nice(r)
    with (gzip.open(tmp, "rb") if gz else open(tmp, "rb")) as f:
        first = f.read(1)
        f.seek(0)
        if first == b"[":  # ancien format : un grand tableau JSON
            for c in json.load(f):
                take(c)
        else:  # JSON Lines : une carte par ligne
            for line in f:
                line = line.strip().rstrip(b",")
                if line and line[:1] == b"{":
                    take(json.loads(line))
    os.remove(tmp)
    return out


def src_yugioh(prods, price):
    d = getj("https://db.ygoprodeck.com/api/v7/cardinfo.php", timeout=600)
    idx, by_name = {}, {}
    for c in d.get("data", []):
        for s in c.get("card_sets") or []:
            add(idx, by_name, s.get("set_name"), c.get("name"), nice(s.get("set_rarity")))
    return assign(prods, idx, by_name, price)


def src_lorcana(prods, price):
    idx, by_name = {}, {}
    for s in getj("https://api.lorcast.com/v0/sets").get("results", []):
        try:
            cards = getj("https://api.lorcast.com/v0/sets/%s/cards" % urllib.parse.quote(s.get("code") or s["id"]))
        except Exception:
            continue
        for c in cards:
            name = c.get("name", "") + (" - " + c["version"] if c.get("version") else "")
            add(idx, by_name, s.get("name"), name, nice(c.get("rarity")))
        time.sleep(0.1)
    return assign(prods, idx, by_name, price)


def src_swu(prods, price):
    idx, by_name = {}, {}
    codes = ["sor", "shd", "twi", "jtl", "lof", "sec", "ibh", "law", "ash", "tst", "j24", "j25", "p25", "g25"]
    for code in codes:
        try:
            d = getj("https://api.swu-db.com/cards/%s?format=json" % code)
        except Exception:
            continue
        for c in d.get("data", d if isinstance(d, list) else []):
            vt = str(c.get("VariantType") or "")
            if "foil" in vt.lower():
                continue  # chez Cardmarket la brillance n'est pas une fiche à part
            name = c.get("Name", "") + (", " + c["Subtitle"] if c.get("Subtitle") else "")
            r = nice(c.get("Rarity"))
            if "showcase" in vt.lower():
                r = "Showcase"
            elif "hyperspace" in vt.lower():
                r = r + " Hyperspace"
            add(idx, by_name, "", name, r)  # extensions : noms trop différents, on se fie au nom de la carte
        time.sleep(0.2)
    return assign([(i, n, "") for i, n, _ in prods], idx, by_name, price)


def src_riftbound(prods, price):
    idx, by_name = {}, {}
    page, pages = 1, 1
    while page <= pages and page <= 200:
        d = getj("https://api.riftcodex.com/cards?page=%d&size=100" % page)
        pages = d.get("pages") or 1
        for c in d.get("items", []):
            md = c.get("metadata") or {}
            r = nice((c.get("classification") or {}).get("rarity"))
            if md.get("signature"):
                r = "Signature"
            elif md.get("overnumbered"):
                r = "Overnumbered"
            elif md.get("alternate_art"):
                r = (r + " Alt Art").strip()
            add(idx, by_name, (c.get("set") or {}).get("label"), c.get("name"), r)
        page += 1
        time.sleep(0.1)
    return assign(prods, idx, by_name, price)


SOURCES = {"magic": src_magic, "yugioh": src_yugioh, "lorcana": src_lorcana, "swu": src_swu, "riftbound": src_riftbound}


def main(data):
    prev = (os.environ.get("SITE_URL") or "").rstrip("/")
    for g, fn in SOURCES.items():
        gf = os.path.join(data, "g_%s.json" % g)
        dest = os.path.join(data, "rar_%s.json" % g)
        if not os.path.exists(gf):
            continue
        old = None
        if prev:
            try:
                old = json.loads(get(prev + "/data/rar_%s.json" % g, 60).decode("utf-8"))
            except Exception:
                old = None
        if old and time.time() - old.get("t", 0) < WEEK and not os.environ.get("RAR_FORCE"):
            json.dump(old, open(dest, "w", encoding="utf-8"), separators=(",", ":"), ensure_ascii=False)
            print("Raretés %s : reprises (%d cartes)" % (g, len(old.get("r", {}))))
            continue
        try:
            gj = json.load(open(gf, encoding="utf-8"))
            exps = gj.get("exps") or {}
            prods = [(c[0], c[1], exps.get(str(c[2]), "")) for c in gj.get("cards", [])]
            ks = gj.get("priceKeys") or ["trend"]
            ti = ks.index("trend") if "trend" in ks else 0
            price = {k: (a[ti] if a and len(a) > ti else None) for k, a in (gj.get("prices") or {}).items()}
            r = fn(prods) if g == "magic" else fn(prods, price)
            if old and len(r) < 0.5 * len(old.get("r", {})):
                raise RuntimeError("trop peu de raretés (%d), on garde les anciennes" % len(r))
            json.dump({"t": int(time.time()), "r": r}, open(dest, "w", encoding="utf-8"), separators=(",", ":"), ensure_ascii=False)
            print("Raretés %s : %d / %d cartes" % (g, len(r), len(prods)))
        except Exception as e:
            print("! raretés %s :" % g, e)
            if old:
                json.dump(old, open(dest, "w", encoding="utf-8"), separators=(",", ":"), ensure_ascii=False)


if __name__ == "__main__":
    main(sys.argv[1])
