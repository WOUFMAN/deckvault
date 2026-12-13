#!/usr/bin/env python3
"""DeckVault - correspondance exacte produits Cardmarket One Piece -> images Limitless TCG.

Chaque page carte de Limitless (onepiece.limitlesstcg.com/cards/<code>) liste toutes les
impressions d'une carte (?v=N, image <code>_pN_EN.webp) avec le lien de la fiche Cardmarket
correspondante (<extension>/<Nom>-<code>[-Vn]). On relie ainsi chaque fiche Cardmarket à
la bonne image, y compris les cartes de coffrets spéciaux.

Les pages déjà lues sont gardées d'une nuit sur l'autre (op_pages.json) : on ne lit que
les cartes nouvelles, en priorité celles des collections, avec un budget de temps.

Usage : onepiece_images.py <g_onepiece.json> <op_pages.json ancien ou absent> <dossier data> [tracked.json]
"""
import html as H, json, os, re, sys, time, urllib.request
from collections import Counter, defaultdict

BASE = "https://onepiece.limitlesstcg.com/cards/"
UA = "DeckVault/1.0 (appli de collection entre amis; une page par carte, cache local)"
CODE_RE = re.compile(r"\(([A-Z]{1,4}\d{0,3}-\d{2,4})\)")
V_NAME = re.compile(r"\(V\.\s*(\d+)\)")
BUDGET = float(os.environ.get("OP_IMG_BUDGET", "1200"))  # secondes par nuit
DELAY = 0.5
REFRESH = 14 * 86400  # relit une carte dont une fiche n'a pas trouvé d'image


def parse(page):
    """-> (dossier image, [[v, slug extension, Vn], ...])"""
    m = re.search(r"one-piece/([A-Za-z0-9]+)/[A-Za-z0-9-]+?(?:_[pr]\d+)?_EN\.webp", page)
    folder = m.group(1) if m else ""
    t = re.search(r'<table class="card-prints-versions">(.*?)</table>', page, re.S)
    out = []
    if not t:
        return folder, out
    for row in re.findall(r"<tr[^>]*>(.*?)</tr>", t.group(1), re.S):
        if "<th" in row:
            continue
        vm = re.search(r'href="/cards/[^"?]*\?v=(\d+)', row)
        v = int(vm.group(1)) if vm else 0
        cm = re.search(r'href="https://www\.cardmarket\.com/[a-z]{2}/OnePiece/Products/Singles/([^/"?]+)/([^"?]+)', H.unescape(row))
        if not cm:
            continue
        vv = re.search(r"-V(\d+)$", cm.group(2))
        out.append([v, cm.group(1), int(vv.group(1)) if vv else 0])
    return folder, out


def fetch(code):
    req = urllib.request.Request(BASE + code, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8", "replace")


def match(products, pages):
    """products: {pid: (code, exp, V)} ; pages: {code: {"f":..., "v":[[v, slug, V]]}} -> {pid: path}"""
    by_code = defaultdict(list)
    for pid, (code, exp, V) in products.items():
        by_code[code].append((pid, exp, V))
    votes = defaultdict(Counter)
    for code, ours in by_code.items():
        pg = pages.get(code)
        if not pg:
            continue
        for V in {o[2] for o in ours}:
            a = [o for o in ours if o[2] == V]
            b = [x for x in pg["v"] if x[2] == V]
            if len(a) == 1 and len(b) == 1:
                votes[a[0][1]][b[0][1]] += 1
    exp2slug = {e: c.most_common(1)[0][0] for e, c in votes.items()}
    out = {}
    for code, ours in by_code.items():
        pg = pages.get(code)
        if not pg:
            continue
        folder = pg.get("f") or code.split("-")[0]
        for pid, exp, V in ours:
            cand = [x for x in pg["v"] if x[2] == V]
            if exp in exp2slug:
                same = [x for x in cand if x[1] == exp2slug[exp]]
                if same:
                    cand = same
                elif len([o for o in ours if o[2] == V]) > 1:
                    cand = []  # plusieurs fiches pour une seule impression connue : on ne devine pas
            if len({x[0] for x in cand}) == 1:
                v = cand[0][0]
                out[pid] = "%s/%s%s" % (folder, code, "_p%d" % v if v else "")
            else:
                out[pid] = ""
    return out, exp2slug


def main():
    gfile, pfile, outdir = sys.argv[1:4]
    tracked = set(json.load(open(sys.argv[4])).get("onepiece", [])) if len(sys.argv) > 4 and os.path.exists(sys.argv[4]) else set()
    g = json.load(open(gfile))
    products = {}
    for r in g["cards"]:
        m = CODE_RE.search(r[1])
        if m:
            v = V_NAME.search(r[1])
            products[str(r[0])] = (m.group(1), r[2], int(v.group(1)) if v else 0)
    pages = {}
    if os.path.exists(pfile):
        try:
            pages = json.load(open(pfile)).get("pages", {})
        except Exception:
            pages = {}
    prev, _ = match(products, pages)
    now = int(time.time())
    codes = {c for c, _, _ in products.values()}
    tr_codes = {products[p][0] for p in tracked if p in products}
    unmatched = {products[p][0] for p, u in prev.items() if not u}
    todo = sorted(c for c in codes if c not in pages)
    todo.sort(key=lambda c: c not in tr_codes)
    todo += sorted((c for c in unmatched if c in pages and now - pages[c].get("t", 0) > REFRESH),
                   key=lambda c: (c not in tr_codes, pages[c].get("t", 0)))
    start, n, errs = time.time(), 0, 0
    for code in todo:
        if time.time() - start > BUDGET or errs >= 15:
            break
        try:
            f, v = parse(fetch(code))
            pages[code] = {"t": now, "f": f, "v": v}
            n += 1
        except urllib.error.HTTPError as e:
            if e.code == 404:
                pages[code] = {"t": now, "f": "", "v": []}
            else:
                errs += 1
                print("  ! %s : HTTP %s" % (code, e.code))
        except Exception as e:
            errs += 1
            print("  ! %s : %s" % (code, e))
        time.sleep(DELAY)
    m, exp2slug = match(products, pages)
    ok = sum(1 for u in m.values() if u)
    print("Images One Piece : %d pages lues cette nuit (%d restantes), %d/%d fiches avec image"
          % (n, max(0, len(todo) - n), ok, len(products)))
    json.dump({"pages": pages}, open(os.path.join(outdir, "op_pages.json"), "w"), separators=(",", ":"))
    names = {e: s.replace("-", " ") for e, s in exp2slug.items()}
    json.dump({"m": {k: u for k, u in m.items()}, "x": names},
              open(os.path.join(outdir, "op_img.json"), "w"), separators=(",", ":"))


if __name__ == "__main__":
    main()
