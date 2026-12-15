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
import html as H, json, os, re, sys, time, urllib.request, urllib.parse
from collections import Counter, defaultdict

BASE = "https://onepiece.limitlesstcg.com/cards/"
UA = "DeckVault/1.0 (appli de collection entre amis; une page par carte, cache local)"
CODE_RE = re.compile(r"\(\s*([A-Z]{1,4}\d{0,3}-\d{2,4})\s*\)")
V_NAME = re.compile(r"\(V\.\s*(\d+)\)")
BUDGET = float(os.environ.get("OP_IMG_BUDGET", "1500"))
ART_BUDGET = float(os.environ.get("OP_ART_BUDGET", "900"))  # secondes par nuit
DELAY = 0.5
REFRESH = 14 * 86400  # relit une carte dont une fiche n'a pas trouvé d'image


def parse(page):
    """-> (dossier image, [[v, slug extension, Vn], ...])"""
    m = re.search(r"one-piece/([A-Za-z0-9]+)/[A-Za-z0-9-]+?(?:_[pr]\d+)?_EN\.webp", page)
    folder = m.group(1) if m else ""
    am = re.search(r'card-text-artist">\s*Illustrated by\s*(?:<a[^>]*>)?\s*([^<]+?)\s*<', page)
    artist = H.unescape(am.group(1)).strip() if am else ""
    t = re.search(r'<table class="card-prints-versions">(.*?)</table>', page, re.S)
    out = []
    parse.artist = artist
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
        lm = re.search(r"<td[^>]*>\s*<a[^>]*>(.*?)</a>", row, re.S)
        label = re.sub(r"<span[^>]*>.*?</span>", "", lm.group(1), flags=re.S) if lm else ""
        label = re.sub(r"\s+", " ", H.unescape(re.sub(r"<[^>]+>", "", label))).strip()
        pm = re.search(r'class="card-price eur"[^>]*>\s*([\d.,]+)\s*€', row)
        price = float(pm.group(1).replace(",", "")) if pm else None
        out.append([v, cm.group(1), int(vv.group(1)) if vv else 0, label, price])
    return folder, out


def fetch(code):
    req = urllib.request.Request(BASE + code, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8", "replace")


PC_SEARCH = "https://www.pricecharting.com/search-products?type=prices&q="


def parse_pc(page, code):
    """Résultats PriceCharting pour un numéro de carte -> [[variante, set, image], ...] (pas de prix)."""
    out = []
    for m in re.finditer(r'<tr id="product-\d+"[^>]*>(.*?)</tr>', page, re.S):
        row = m.group(1)
        t = re.search(r'<td class="title"[^>]*>.*?<a[^>]*>(.*?)</a>', row, re.S)
        c = re.search(r'<td class="console[^"]*"[^>]*>.*?<a[^>]*>(.*?)</a>', row, re.S)
        i = re.search(r'images\.pricecharting\.com/([A-Za-z0-9]+)/\d+\.jpg', row)
        if not (t and i):
            continue
        title = H.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", t.group(1)))).strip()
        if (code and code not in title) or (c and not re.sub(r"<[^>]+>", "", c.group(1)).strip().lower().startswith("one piece")):
            continue  # même numéro dans un autre jeu (Digimon, Gundam...)
        lab = re.search(r"\[([^\]]+)\]", title)
        out.append([lab.group(1) if lab else "", H.unescape(re.sub(r"<[^>]+>", "", c.group(1))).strip() if c else "", i.group(1)])
    if not out:  # un seul résultat : PriceCharting ouvre directement la fiche
        t = re.search(r"<title>(.*?) Prices \| (.*?) \|", page, re.S)
        i = re.search(r'images\.pricecharting\.com/([A-Za-z0-9]+)/\d+\.jpg', page)
        if t and i and (not code or code in t.group(1)) and t.group(2).strip().lower().startswith("one piece"):
            lab = re.search(r"\[([^\]]+)\]", t.group(1))
            out.append([lab.group(1) if lab else "", H.unescape(t.group(2)).strip(), i.group(1)])
    return out


def match(products, pages, prices=None):
    """products: {pid: (code, exp, V)} ; prices: {pid: tendance} ; pages: {code: {"f":..., "v":[[v, slug, V]]}} -> {pid: path}"""
    by_code = defaultdict(list)
    for pid, (code, exp, V) in products.items():
        by_code[code].append((pid, exp, V))
    votes = defaultdict(Counter)  # extension Cardmarket <-> nom d'extension dans les liens Limitless (votes pondérés)
    for code, ours in by_code.items():
        pg = pages.get(code)
        if not pg:
            continue
        for V in {o[2] for o in ours}:
            a = [o for o in ours if o[2] == V]
            b = [x for x in pg["v"] if x[2] == V]
            for o in a:
                for x in b:
                    votes[o[1]][x[1]] += 1.0 / (len(a) * len(b))
    exp2slug = {e: c.most_common(1)[0][0] for e, c in votes.items()}
    match.votes = votes
    out, labels, realv, slugs = {}, {}, {}, {}
    used = {}  # impressions déjà attribuées, par carte
    match.slugs = slugs
    prices = prices or {}
    for code, ours in by_code.items():
        pg = pages.get(code)
        if not pg:
            continue
        folder = pg.get("f") or code.split("-")[0]
        # Les numéros (V.1, V.2...) des fichiers Cardmarket ne suivent pas toujours ceux du site :
        # dans une même extension, on associe les versions par leur prix (Limitless affiche le prix Cardmarket de chacune).
        done = set()
        for exp in {o[1] for o in ours}:
            slug = exp2slug.get(exp)
            a = [o for o in ours if o[1] == exp]
            b = [x for x in pg["v"] if x[1] == slug] if slug else []
            if len(a) < 2 or not b:
                continue
            full = not any(len(x) < 5 or x[4] is None for x in b) and not any(prices.get(o[0]) is None for o in a)
            # versions sans prix d'un côté ou de l'autre : on apparie quand même celles qui en ont un, au plus proche
            b = [x for x in b if len(x) >= 5 and x[4] is not None]
            a_p = [o for o in a if prices.get(o[0]) is not None]
            if not b or not a_p:
                continue
            pairs = []
            if full and len(a) == len(b):
                pairs = list(zip(sorted(a, key=lambda o: prices[o[0]]), sorted(b, key=lambda x: x[4])))
            else:
                import math
                free = list(b)
                for o in sorted(a_p, key=lambda o: -prices[o[0]]):
                    if not free:
                        break
                    x = min(free, key=lambda x: abs(math.log((prices[o[0]] + .05) / (x[4] + .05))))
                    if abs(math.log((prices[o[0]] + .05) / (x[4] + .05))) < 0.9:
                        pairs.append((o, x)); free.remove(x)
            for o, x in pairs:
                out[o[0]] = "%s/%s%s" % (folder, code, "_p%d" % x[0] if x[0] else ""); slugs[o[0]] = x[1]
                if x[3]:
                    labels[o[0]] = x[3]
                if x[2]:
                    realv[o[0]] = x[2]
                done.add(o[0])
            for o in a:
                if o[0] not in done and full:
                    out[o[0]] = ""; done.add(o[0])
        for pid, exp, V in ours:
            if pid in done:
                continue
            cand = [x for x in pg["v"] if x[2] == V]
            if exp in exp2slug:
                cand = [x for x in cand if x[1] == exp2slug[exp]]  # sinon impression inconnue de Limitless : pas d'image plutôt qu'une fausse
            if len({x[0] for x in cand}) == 1:
                v = cand[0][0]
                out[pid] = "%s/%s%s" % (folder, code, "_p%d" % v if v else ""); slugs[pid] = cand[0][1]
                if exp in exp2slug and len(cand[0]) > 3 and cand[0][3]:
                    labels[pid] = cand[0][3]
            else:
                # numéro de version absent ou différent (deux extensions Cardmarket fusionnées sous le même nom…) :
                # on prend l'impression de la même extension Limitless dont le prix est le plus proche
                alt = [x for x in pg["v"] if exp in exp2slug and x[1] == exp2slug[exp] and len(x) >= 5 and x[4] is not None and x[0] not in used.get(code, set())]
                if alt and prices.get(pid) is not None:
                    import math
                    x = min(alt, key=lambda x: abs(math.log((prices[pid] + .05) / (x[4] + .05))))
                    if abs(math.log((prices[pid] + .05) / (x[4] + .05))) < 0.5:
                        out[pid] = "%s/%s%s" % (folder, code, "_p%d" % x[0] if x[0] else ""); slugs[pid] = x[1]
                        if x[3]:
                            labels[pid] = x[3]
                        if x[2]:
                            realv[pid] = x[2]
                        used.setdefault(code, set()).add(x[0])
                        continue
                out[pid] = ""
    return out, exp2slug, labels, realv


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
    ti = (g.get("priceKeys") or ["trend"]).index("trend") if "trend" in (g.get("priceKeys") or ["trend"]) else 0
    prices = {}
    for k, arr in (g.get("prices") or {}).items():
        try:
            if arr and arr[ti] is not None:
                prices[str(k)] = float(arr[ti])
        except Exception:
            pass
    pages, pc = {}, {}
    if os.path.exists(pfile):
        try:
            old = json.load(open(pfile))
            pages, pc = old.get("pages", {}), old.get("pc", {})
        except Exception:
            pages, pc = {}, {}
    prev, _, _, _ = match(products, pages, prices)
    now = int(time.time())
    codes = {c for c, _, _ in products.values()}
    tr_codes = {products[p][0] for p in tracked if p in products}
    # fiches chères sans image (promos de tournoi…) : traitées comme celles des collections
    tr_codes |= {products[p][0] for p, u in prev.items() if not u and (prices.get(p) or 0) >= 30}
    unmatched = {products[p][0] for p, u in prev.items() if not u}
    old_fmt = {c for c in codes if c in pages and any(len(x) < 5 for x in pages[c]["v"])}
    todo = sorted(c for c in codes if c not in pages or c in old_fmt)
    todo.sort(key=lambda c: c not in tr_codes)
    # cartes des collections sans image : relues tous les 2 jours (une nouvelle version promo apparaît vite sur Limitless)
    todo += sorted((c for c in unmatched if c in pages and now - pages[c].get("t", 0) > (2 * 86400 if c in tr_codes else REFRESH)),
                   key=lambda c: (c not in tr_codes, pages[c].get("t", 0)))
    start, n, errs = time.time(), 0, 0
    for code in todo:
        if time.time() - start > BUDGET or errs >= 15:
            break
        try:
            f, v = parse(fetch(code))
            oa = dict((pages.get(code) or {}).get("a") or {})  # garde les illustrateurs déjà lus
            if parse.artist:
                oa["0"] = parse.artist
            pages[code] = {"t": now, "f": f, "v": v, "a": oa}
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
    # illustrateurs des variantes (une page par impression), en priorité pour les cartes des collections
    art_todo = []
    for code in sorted(pages, key=lambda c: c not in tr_codes):
        if code not in codes:
            continue
        a = pages[code].setdefault("a", {})
        for x in pages[code]["v"]:
            if str(x[0]) not in a:
                art_todo.append((code, x[0]))
    an = 0
    for code, v in art_todo:
        if time.time() - start > BUDGET + ART_BUDGET or errs >= 15:
            break
        try:
            pg = fetch(code + ("?v=%d" % v if v else ""))
            parse(pg)
            pages[code]["a"][str(v)] = parse.artist
            an += 1
        except Exception as e:
            errs += 1
            print("  ! %s v%d : %s" % (code, v, e))
        time.sleep(DELAY)
    print("Illustrateurs : %d pages lues (%d restantes)" % (an, max(0, len(art_todo) - an)))
    m, exp2slug, labels, realv = match(products, pages, prices)
    # cartes des collections sans image Limitless (promos, coffrets...) : variantes et images PriceCharting
    # toutes les fiches sans image exacte, celles des collections d'abord, puis le reste du catalogue au fil des nuits
    tr_pc = {products[p][0] for p in tracked if p in products and not m.get(p)}
    pc_codes = sorted({products[p][0] for p in products if not m.get(p)}, key=lambda c: (c not in tr_pc, c))
    # fiches sans numéro (DON!!, promos sans code) : recherche par nom, clé « #nom »
    nocode = {}
    for r in g["cards"]:
        if CODE_RE.search(r[1]):
            continue
        nm = re.sub(r"\s*\(V\.\s*\d+\)", "", r[1]).strip()
        dm = re.match(r"(?i)don!!\s*\((.*)\)$", nm)
        q = ("DON!! " + dm.group(1)) if dm else nm
        nocode.setdefault("#" + nm.lower(), (q, str(r[0])))
    tracked_nc = {k for k, (q, pid) in nocode.items() if pid in tracked}
    pc_codes = sorted(set(pc_codes) | set(nocode), key=lambda k: (k not in tr_pc and k not in tracked_nc, k))
    pc_ok = pc_err = 0
    pc_start = time.time(); PC_BUDGET = float(os.environ.get("OP_PC_BUDGET", "900"))
    for code in pc_codes:
        if code in pc and now - pc[code].get("t", 0) < (REFRESH if pc[code].get("i") else 3 * REFRESH):
            continue
        if pc_err >= 5 or (code not in tr_pc and code not in tracked_nc and time.time() - pc_start > PC_BUDGET):
            break
        try:
            q = nocode[code][0] if code.startswith("#") else code
            req = urllib.request.Request(PC_SEARCH + urllib.parse.quote(q), headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=30) as r:
                pc[code] = {"t": now, "i": parse_pc(r.read().decode("utf-8", "replace"), None if code.startswith("#") else code)[:40]}
            pc_ok += 1
        except Exception as e:
            pc_err += 1
            print("  ! PriceCharting %s : %s" % (code, e))
        time.sleep(1.5)
    print("PriceCharting : %d cartes lues, %d erreurs" % (pc_ok, pc_err))
    ok = sum(1 for u in m.values() if u)
    print("Images One Piece : %d pages lues cette nuit (%d restantes), %d/%d fiches avec image"
          % (n, max(0, len(todo) - n), ok, len(products)))
    json.dump({"pages": pages, "pc": pc}, open(os.path.join(outdir, "op_pages.json"), "w"), separators=(",", ":"))
    pcs = {c: [v for v in pc[c]["i"] if v[1].lower().startswith("one piece")] for c in pc if pc[c].get("i")}
    json.dump({"m": m, "pc": pcs, "st": {"pages": len(pages), "pc": len(pcs), "pc_ok": pc_ok, "pc_err": pc_err, "t": now}},
              open(os.path.join(outdir, "op_img.json"), "w"), separators=(",", ":"))
    # noms précis : extension (starter, booster...) et, pour les extensions fourre-tout, coffret d'origine de chaque carte
    # nom des extensions : le vrai nom Cardmarket (lu dans les liens de Limitless), quand l'association est sûre
    exps = g.setdefault("exps", {})
    labs_by_exp = defaultdict(Counter)
    for pid, lab in labels.items():
        labs_by_exp[products[pid][1]][lab] += 1
    nexp = Counter(p[1] for p in products.values())
    by_e = defaultdict(Counter)
    for pid, sl in getattr(match, "slugs", {}).items():
        by_e[products[pid][1]][sl] += 1
    orig_exps = dict(exps)
    for e, cnt in by_e.items():
        slug, w = cnt.most_common(1)[0]; tot = sum(cnt.values())
        if w < 3 or w / tot < 0.9:
            continue
        nice = slug.replace("-", " ")
        for lab, _ in labs_by_exp[e].most_common():  # même nom avec la ponctuation de Limitless
            if re.sub(r"[^a-z0-9]", "", lab.lower()) == re.sub(r"[^a-z0-9]", "", slug.lower()):
                nice = lab; break
        cur = exps.get(str(e), "")
        pre = re.match(r"^([A-Z]{2,4}\d{1,3})(?: · | )", cur)
        suf = re.search(r"\s*\((Non-English|Asia[^)]*|English Version|Japanese|Chinese)\)$", cur)
        exps[str(e)] = (pre.group(0) if pre and pre.group(1) not in nice else "") + nice + (suf.group(0) if suf else "")
    art = {}
    for pid, path in m.items():
        if not path:
            continue
        code = products[pid][0]; vm = re.search(r"_p(\d+)$", path)
        a = pages.get(code, {}).get("a", {}).get(vm.group(1) if vm else "0")
        if a:
            art[pid] = a
    g["art"] = art
    # vrais numéros de version Cardmarket dans les noms
    nfix = 0
    for r in g["cards"]:
        rv = realv.get(str(r[0]))
        if rv and V_NAME.search(r[1]) and not r[1].endswith("(V.%d)" % rv):
            r[1] = V_NAME.sub("(V.%d)" % rv, r[1]); nfix += 1
    print("Numéros de version corrigés : %d" % nfix)
    g["src"] = {pid: lab for pid, lab in labels.items() if lab != re.sub(r"\s*\([^)]*\)$", "", re.sub(r"^[A-Z]{2,4}\d{1,3}(?: · | )", "", exps.get(str(products[pid][1]), "")))}
    # cartes de coffrets : Cardmarket ajoute les cartes d'un coffret juste avant (ou après) le coffret lui-même.
    # Pour les fiches sans provenance connue, on prend le nom du produit scellé voisin (ex. « Base Shop Limited Card Collection Vol.1 »).
    seal = sorted((int(r[0]), r[1]) for r in g.get("sealed", []))
    sids = [x[0] for x in seal]
    import bisect
    def box_name(n):
        return re.sub(r"\s*\((English|Japanese|Asia|Non-English)[^)]*\)\s*$", "", re.sub(r"(?i)^one piece( card game)?\s+", "", n)).strip()
    by_exp_ids = defaultdict(set)
    for r in g["cards"]:
        by_exp_ids[r[2]].add(int(r[0]))
    nbox = 0
    for r in g["cards"]:
        pid = int(r[0])
        if str(pid) in g["src"] or str(pid) in labels:
            continue
        en = orig_exps.get(str(r[2]), "")
        if not re.search(r"(?i)coffrets|premium|misc", en) or re.search(r"(?i)promo", en):
            continue  # seulement les extensions « fourre-tout » de coffrets (pas les promos, ajoutées au fil du temps)
        # le coffret qui suit la série de cartes consécutives
        x = pid; sset = by_exp_ids[r[2]]  # cartes consécutives de la même extension
        while any(x + k in sset for k in (1, 2, 3)):
            x = next(x + k for k in (1, 2, 3) if x + k in sset)
            if x - pid > 40:
                break
        i = bisect.bisect_right(sids, x)
        if i < len(sids) and 0 < sids[i] - x <= 4 and sids[i] - pid <= 40:
            bn = box_name(seal[i][1])
            if bool(re.search(r"(?i)\bdon!!", bn)) != bool(re.match(r"(?i)don!!", r[1])):
                continue  # un pack de DON!! ne contient que des DON!! (et inversement)
            if re.search(r"(?i)playmat|sleeve|binder|deck case|storage|card case", bn) and not re.search(r"(?i)card", bn.replace("Card Case", "")):
                continue  # accessoires
            g["src"][str(pid)] = bn; nbox += 1
    print("Cartes rattachées à leur coffret : %d" % nbox)
    json.dump(g, open(gfile, "w"), ensure_ascii=False, separators=(",", ":"))
    print("Noms précis : %d extensions renommées, %d cartes avec leur coffret d'origine" % (
        len(by_e), len(g["src"])))


if __name__ == "__main__":
    main()
