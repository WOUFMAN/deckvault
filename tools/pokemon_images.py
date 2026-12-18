#!/usr/bin/env python3
"""Associe chaque produit Cardmarket Pokémon (idProduct) à son image TCGdex.

TCGdex (projet libre, github.com/tcgdex/cards-database) indique pour beaucoup de cartes le
numéro de produit Cardmarket. Ces numéros sont parfois faux ou absents : quand la liste des
produits Cardmarket est fournie, on recoupe aussi par extension + nom + attaques, car
Cardmarket écrit ses fiches « Nom [Attaque 1 | Attaque 2] ».

Sortie : {idProduct: "serie/set/numero"} pour les images anglaises,
         {idProduct: "@ja/serie/set/numero"} pour les éditions asiatiques (langue en tête).
L'appli construit l'adresse https://assets.tcgdex.net/<langue>/<serie>/<set>/<numero>/low.webp

Usage : python3 pokemon_images.py <dossier data> <fichier de sortie> [products_singles_6.json] [dossier data-asia]
"""
import json, os, re, sys, unicodedata

ID_RE = re.compile(r"""^\s*id:\s*["']([^"']+)["']""", re.M)
CM_RE = re.compile(r"cardmarket\s*:\s*(\d+)")
ILL_RE = re.compile(r"""illustrator\s*:\s*["']([^"']+)["']""")
RAR_RE = re.compile(r"""rarity\s*:\s*["']([^"']+)["']""")
EN_RE = re.compile(r"""name\s*:\s*\{[^{}]*?\ben\s*:\s*["']((?:[^"'\\]|\\.)+)["']""", re.S)
LANG_RE = re.compile(r"""name\s*:\s*\{([^{}]*)\}""", re.S)
V_RE = re.compile(r"\(V\.(\d+)\)")


def read(p):
    try:
        with open(p, encoding="utf-8") as f:
            return f.read()
    except Exception:
        return ""


def norm(s):
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    s = s.replace("&", " and ")
    s = re.sub(r"\bgold star\b|\bstar\b", " star ", s)
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return " ".join(s.split())


def norm_name(s):
    s = (s or "").replace("☆", " star ").replace("★", " star ").replace("δ", " delta ")
    s = re.sub(r"\bdelta species\b", " delta ", s, flags=re.I)
    return norm(s)


def num_key(local):
    m = re.match(r"(\D*)(\d+)(.*)", local)
    return (m.group(1), int(m.group(2)), m.group(3)) if m else (local, 0, "")


SNAME = {}  # (dossier série, dossier extension) -> noms de l'extension {en, fr, ja}
ABBR = {}  # (dossier série, dossier extension) -> sigle officiel (« OBF ») ou identifiant asiatique (« SV4a »)


def walk(root, asia):
    """Renvoie la liste des fiches : (chemin image, extension Cardmarket, nom, attaques, ids Cardmarket, illustrateur, numéro)"""
    out = []
    if not root or not os.path.isdir(root):
        return out
    for serie in sorted(os.listdir(root)):
        sdir = os.path.join(root, serie)
        if not os.path.isdir(sdir):
            continue
        m = ID_RE.search(read(sdir + ".ts"))
        if not m:
            continue
        serie_id = serie if asia else m.group(1)  # en asie, « id: » est aussi la clé de la langue indonésienne
        for st in sorted(os.listdir(sdir)):
            tdir = os.path.join(sdir, st)
            if not os.path.isdir(tdir):
                continue
            stxt = read(tdir + ".ts")
            ms = ID_RE.search(stxt)
            if not ms:
                continue
            set_id = st if asia else ms.group(1)
            ln0 = LANG_RE.search(stxt)
            snames = set(norm(x) for x in re.findall(r""":\s*["']([^"']+)["']""", ln0.group(1))) if ln0 else set()
            ab = re.search(r"""abbreviations\s*:\s*\{[^{}]*?official\s*:\s*["']([^"']+)["']""", stxt)
            ABBR[(serie, st)] = ab.group(1) if ab else (set_id if asia else None)
            nb = re.search(r"name\s*:\s*\{([^{}]*)\}", stxt)
            nd = dict(re.findall(r"""['"]?([a-z]{2}(?:-[a-z]{2})?)['"]?\s*:\s*["']((?:[^"'\\]|\\.)+)["']""", nb.group(1))) if nb else {}
            SNAME[(serie, st)] = {k: nd[k] for k in ("en", "fr", "ja") if nd.get(k)}
            scm = CM_RE.search(stxt)
            scm = int(scm.group(1)) if scm else None
            lang = "en"
            if asia:
                ln = LANG_RE.search(stxt)
                langs = re.findall(r"""['"]?([a-z]{2}(?:-[a-z]{2})?)['"]?\s*:""", ln.group(1)) if ln else []
                lang = next((l for l in ("ja", "zh-tw", "zh-cn", "ko", "th", "id") if l in langs), "ja")
            for fn in os.listdir(tdir):
                if not fn.endswith(".ts"):
                    continue
                local = fn[:-3]
                txt = read(os.path.join(tdir, fn))
                names = EN_RE.findall(txt) if not asia else []
                frm = re.search(r"""name\s*:\s*\{[^{}]*?\bfr\s*:\s*["']((?:[^"'\\]|\\.)+)["']""", txt) if not asia else None
                il = ILL_RE.search(txt)
                ra = RAR_RE.search(txt)
                path = "%s/%s/%s" % (serie_id, set_id, local)
                if asia:
                    path = "@%s/%s" % (lang, path)
                dx = re.search(r"dexId\s*:\s*\[\s*(\d+)", txt)
                out.append({"ss": (serie, st), "abbr": ABBR.get((serie, st)), "path": path, "e": scm, "sid": set_id.lower(), "sn": snames, "dex": int(dx.group(1)) if dx else None, "n": norm_name(names[0]) if names else "",
                            "atk": frozenset(norm(x) for x in names[1:]), "cm": CM_RE.findall(txt),
                            "il": il.group(1).strip() if il else None, "num": num_key(local), "ra": ra.group(1).strip() if ra else None, "en": names[0] if names else None, "fr": frm.group(1) if frm else None})
    return out


def image_index(paths):
    """Chemins (serie/set/num ou @lang/serie/set/num) dont TCGdex a vraiment l'image ; None si l'API est injoignable."""
    import urllib.request
    from concurrent.futures import ThreadPoolExecutor
    sets = {}
    for v in paths:
        parts = v.split("/")
        lang = parts[0][1:] if v[0] == "@" else "en"
        base = "/".join(parts[:-1])
        sets.setdefault((lang, parts[-2]), set()).add(base)

    def one(key):
        lang, sid = key
        try:
            req = urllib.request.Request("https://api.tcgdex.net/v2/%s/sets/%s" % (lang, urllib.request.quote(sid)), headers={"User-Agent": "DeckVault"})
            with urllib.request.urlopen(req, timeout=40) as r:
                d = json.loads(r.read().decode("utf-8"))
            return key, {c["localId"] for c in d.get("cards", []) if c.get("image")}
        except Exception:
            return key, None
    ok, fails = set(), 0
    with ThreadPoolExecutor(8) as ex:
        for (lang, sid), ids in ex.map(one, list(sets)):
            if ids is None:
                fails += 1
                ok.update(b + "/" + "*" for b in sets[(lang, sid)])  # inconnu : on garde tel quel
                continue
            for b in sets[(lang, sid)]:
                ok.update(b + "/" + i for i in ids)
    if fails > len(sets) / 2:
        return None
    class V(set):
        def __contains__(self, v):
            return set.__contains__(self, v) or set.__contains__(self, v.rsplit("/", 1)[0] + "/*")
    return V(ok)


def split_cm(name):
    v = V_RE.search(name)
    base = V_RE.sub("", name).strip()
    atk = frozenset()
    m = re.search(r"\[(.*)\]", base)
    if m:
        atk = frozenset(norm(x) for x in m.group(1).split("|") if x.strip())
        base = base[:m.start()].strip()
    base = re.sub(r"\s+Lv\.?\s*[\dX]+\b", "", base)
    return norm_name(base), atk, int(v.group(1)) if v else 0


def dex_of(n, dex):
    w = n.split()
    for i in range(len(w)):
        for j in range(len(w), i, -1):
            k = "".join(w[i:j])
            if k in dex:
                return dex[k]
    return None



FIX = {
    "907945": "ecard/ecard2/149",
    "279080": "hgss/hgss1/108",  # Aligatueur Prime (TCGdex le relie à la mauvaise fiche)
    "278992": "hgss/hgss1/20",
    "449108": "P:smp/SM241",
    "276824": "ex/ex11/61",  # Métamorph (Salamèche), EX Espèces Delta
    "276801": "ex/ex11/38",  # Métamorph (M. Mime), EX Espèces Delta
    "554338": "U:https://images.scrydex.com/pokemon/vs1_ja-18/medium",  # Whitney's Furret, Pokémon Card VS
    "884460": "U:https://www.serebii.net/card/gemvol.5/7.jpg",
    "884461": "U:https://www.serebii.net/card/gemvol.5/7.jpg",
    "884462": "U:https://www.serebii.net/card/gemvol.5/7.jpg",
    "884463": "U:https://www.serebii.net/card/gemvol.5/7.jpg",
    "884464": "U:https://www.serebii.net/card/gemvol.5/7.jpg",
    "884465": "U:https://www.serebii.net/card/gemvol.5/7.jpg",
    "884466": "U:https://www.serebii.net/card/gemvol.5/7.jpg",
  # Noctali & Darkrai GX promo SM241 : illustration propre, absente de TCGdex
    "576794": "L:tpci/CEL/CEL_CC24_R_EN_SM.png",  # M-Rayquaza EX, Célébrations Collection Classique  # Lugia Crystal Type (30th Classic Collection = illustration d’Aquapolis)
}

# images justes pour la carte mais pas pour cette version précise
FIX_APX = {str(i) for i in range(884460, 884466)}

LIM = "https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/"


def lim_path(r):
    ab = (r.get("abbr") or "").split(":")[0]
    num = r["path"].rsplit("/", 1)[-1]
    if not ab or not re.fullmatch(r"[A-Za-z0-9]+", ab):
        return None
    if r["path"][0] == "@":
        if not r["path"].startswith("@ja/") or not num.isdigit():
            return None
        return "tpc/%s/%s_%s_R_JP_SM.png" % (ab, ab, num.zfill(3))
    m = re.fullmatch(r"([A-Za-z]+)(\d+)", num)
    if num.isdigit():
        n = num.zfill(3)
    elif m and m.group(1).upper() in ("TG", "GG", "RC", "SV", "CC"):
        n = m.group(1).upper() + str(int(m.group(2)))
    else:
        return None
    return "tpci/%s/%s_%s_R_EN_SM.png" % (ab.upper(), ab.upper(), n)


def limitless_fill(by_cm, mapping, apx, out):
    """Pour chaque fiche sans image exacte, essaie l'image Limitless de la même impression (vérifiée une fois, mémorisée)."""
    import urllib.request, time
    from concurrent.futures import ThreadPoolExecutor
    prev = {}
    site = (os.environ.get("SITE_URL") or "").rstrip("/")
    if site:
        try:
            with urllib.request.urlopen(site + "/data/pk_lim.json", timeout=60) as rr:
                prev = json.loads(rr.read().decode("utf-8"))
        except Exception:
            prev = {}
    want = {}
    for cm, r in by_cm.items():
        k = str(cm)
        if k in mapping and k not in apx:
            continue
        lp = lim_path(r)
        if lp:
            want[k] = lp
    print('Limitless: %d candidates, apx %d, by_cm %d, mapping %d' % (len(want), len(apx), len(by_cm), len(mapping)))
    todo = sorted({lp for lp in want.values() if lp not in prev})
    t0 = time.time()

    def head(lp):
        if time.time() - t0 > 300:
            return lp, None
        for _ in range(2):
            try:
                req = urllib.request.Request(LIM + lp, method="HEAD", headers={"User-Agent": "DeckVault"})
                with urllib.request.urlopen(req, timeout=20) as rr:
                    return lp, rr.status == 200
            except urllib.error.HTTPError as e:
                if e.code in (403, 404):
                    return lp, False
            except Exception:
                pass
        return lp, None
    with ThreadPoolExecutor(32) as ex:
        for lp, ok in ex.map(head, todo):
            if ok is not None:
                prev[lp] = 1 if ok else 0
    n = 0
    for k, lp in want.items():
        if prev.get(lp) == 1:
            mapping[k] = "L:" + lp
            apx.discard(k)
            n += 1
    with open(os.path.join(os.path.dirname(out), "pk_lim.json"), "w", encoding="utf-8") as f:
        json.dump(prev, f, separators=(",", ":"))
    return n


def main(root, out, products=None, asia_root=None, gfile=None, dexfile=None):
    recs = walk(root, False)
    arecs = walk(asia_root, True)
    # rattache les extensions Cardmarket sans numéro chez TCGdex : code en tête du nom (« CSV9C: … ») ou nom identique
    exps = {}
    if gfile and os.path.exists(gfile):
        exps = json.load(open(gfile, encoding="utf-8")).get("exps", {})
    known = {}
    for r in recs + arecs:
        if r["e"]:
            known.setdefault((r["sid"], r["path"][0] == "@"), r["e"])
    by_sid, by_sn = {}, {}
    for r in recs + arecs:
        by_sid.setdefault(r["sid"], set()).add(r["path"].rsplit("/", 1)[0])
        for nm in r["sn"]:
            by_sn.setdefault(nm, set()).add(r["path"].rsplit("/", 1)[0])
    link = {}
    for eid, en in exps.items():
        m = re.match(r"^([A-Za-z0-9.]{2,10})\s*[:·]\s*(.*)$", en or "")
        hit = None
        if m and m.group(1).lower() in by_sid and len(by_sid[m.group(1).lower()]) == 1:
            hit = next(iter(by_sid[m.group(1).lower()]))
        else:
            nm = norm(m.group(2) if m else en)
            if nm in by_sn and len(by_sn[nm]) == 1:
                hit = next(iter(by_sn[nm]))
        if hit:
            link[hit] = int(eid)
    for r in recs + arecs:
        if not r["e"]:
            r["e"] = link.get(r["path"].rsplit("/", 1)[0])
    dex = {}
    if dexfile and os.path.exists(dexfile):
        dex = {k.replace(" ", ""): v[0] for k, v in json.load(open(dexfile, encoding="utf-8")).get("n", {}).items()}
    mapping, art = {}, {}
    by_cm = {}
    for r in recs + arecs:  # numéros Cardmarket donnés par TCGdex
        for cm in r["cm"]:
            by_cm.setdefault(cm, r)
    prods = []
    if products and os.path.exists(products):
        prods = json.load(open(products, encoding="utf-8")).get("products", [])
    pinfo = {str(p["idProduct"]): (p, split_cm(p.get("name", ""))) for p in prods}
    dropped = 0
    for cm, r in by_cm.items():
        if cm in pinfo and r["atk"]:  # vérifie que l'attaque correspond : TCGdex se trompe parfois de fiche
            _, (n, atk, _) = pinfo[cm]
            if atk and not (atk & r["atk"]):
                dropped += 1
                continue
        mapping[cm] = r["path"]
        if r["il"]:
            art[cm] = r["il"]
    # recoupement extension + nom + attaques pour les produits sans image
    idx = {}
    for r in recs:
        if r["e"] and r["n"]:
            idx.setdefault((r["e"], r["n"]), []).append(r)
    used = set(mapping.values())
    added = 0
    groups = {}
    for cm, (p, (n, atk, v)) in pinfo.items():
        if cm in mapping:
            continue
        cands = idx.get((p.get("idExpansion"), n), [])
        if atk:
            exact = [r for r in cands if r["atk"] == atk] or [r for r in cands if r["atk"] and atk <= r["atk"]]
            cands = exact
        if not cands:
            continue
        groups.setdefault((p.get("idExpansion"), n, atk), []).append((v, cm, cands))
    for key, items in groups.items():
        cands = sorted(items[0][2], key=lambda r: r["num"])
        free = [r for r in cands if r["path"] not in used] or cands
        items.sort()
        for i, (v, cm, _) in enumerate(items):
            # versions (V.1, V.2…) dans l'ordre des numéros ; s'il manque des fiches, on garde la dernière
            r = free[min(i, len(free) - 1)] if len(items) > 1 else (free[0] if len(free) == 1 else cands[0])
            mapping[cm] = r["path"]
            if r["il"]:
                art.setdefault(cm, r["il"])
            added += 1
    # éditions asiatiques (noms japonais/chinois) : même extension + même numéro de Pokédex, dans l'ordre des numéros
    aidx = {}
    for r in arecs + recs:
        if r["e"] and r["dex"]:
            aidx.setdefault((r["e"], r["dex"]), []).append(r)
    pend = {}
    for cm, (p, (n, atk, v)) in pinfo.items():
        if cm in mapping:
            continue
        d = dex_of(n, dex)
        if d and (p.get("idExpansion"), d) in aidx:
            pend.setdefault((p.get("idExpansion"), d), []).append(int(cm))
    for k, ids in pend.items():
        cands = sorted(aidx[k], key=lambda r: r["num"])
        ids.sort()
        if len(cands) == 1 or len(cands) == len(ids):
            for i, cm in enumerate(ids):
                r = cands[min(i, len(cands) - 1)]
                mapping[str(cm)] = r["path"]
                added += 1
    # même carte ailleurs (idMetacard de Cardmarket : même nom, mêmes attaques) : les extensions japonaises,
    # chinoises ou les coffrets reprennent en général l'illustration de l'extension anglaise correspondante
    apx = set()
    if prods:
        price = {}
        if gfile and os.path.exists(gfile):
            gj = json.load(open(gfile, encoding="utf-8"))
            ks = gj.get("priceKeys") or ["trend"]
            ti = ks.index("trend") if "trend" in ks else 0
            price = {k: (a[ti] if a and len(a) > ti else None) for k, a in (gj.get("prices") or {}).items()}
        meta, by_exp = {}, {}
        for x in prods:
            meta.setdefault(x.get("idMetacard"), []).append(x)
            by_exp.setdefault(x.get("idExpansion"), []).append(x)
        pr = lambda x: price.get(str(x["idProduct"])) or 0
        before = len(mapping)
        for e, xs in by_exp.items():
            miss = [x for x in xs if str(x["idProduct"]) not in mapping and x.get("idMetacard")]
            if not miss:
                continue
            votes = {}
            for mc in {x["idMetacard"] for x in miss}:
                for y in meta.get(mc, []):
                    if y["idExpansion"] != e and str(y["idProduct"]) in mapping:
                        votes.setdefault(y["idExpansion"], set()).add(mc)
            best = max(votes.items(), key=lambda kv: len(kv[1]), default=(None, set()))
            nmc = len({x["idMetacard"] for x in miss})
            twin = best[0] if len(best[1]) >= max(3, 0.3 * nmc) else None
            groups = {}
            for x in miss:
                groups.setdefault(x["idMetacard"], []).append(x)
            for mc, js in groups.items():
                src = [y for y in meta.get(mc, []) if y["idExpansion"] == twin and str(y["idProduct"]) in mapping] if twin else []
                exact = bool(src)
                if not src:  # pas d'extension jumelle : une autre impression de la même carte (illustration approchée)
                    src = [y for y in meta.get(mc, []) if str(y["idProduct"]) in mapping and y["idExpansion"] != e]
                if not src:
                    continue
                js.sort(key=lambda x: (pr(x), x["idProduct"]))
                src.sort(key=lambda y: (pr(y), y["idProduct"]))
                for i, x in enumerate(js):
                    y = src[min(i, len(src) - 1)] if exact else min(src, key=lambda y: abs(pr(y) - pr(x)))
                    mapping[str(x["idProduct"])] = mapping[str(y["idProduct"])]
                    if not exact or len(src) != len(js):
                        apx.add(str(x["idProduct"]))
        print("Images Pokémon : %d fiches de plus par la même carte dans une autre extension (%d approchées)" % (len(mapping) - before, len(apx)))
    # TCGdex n'a pas l'image de toutes ses cartes : on demande à son API, extension par extension, lesquelles existent,
    # et une fiche sans image prend celle de la même carte ailleurs (ou rien, plutôt qu'une image cassée)
    valid = image_index({v for v in mapping.values()})
    if valid is not None and prods:
        gone = 0
        # l'API oublie souvent des images qui existent (surtout en japonais) : on vérifie directement le fichier
        doubt = sorted({v for v in mapping.values() if v not in valid})
        if doubt:
            import urllib.request, time
            from concurrent.futures import ThreadPoolExecutor
            t0 = time.time()
            def head(v):
                if time.time() - t0 > 600:
                    return v, True  # plus le temps : on garde (l'image de secours prend le relais)
                u = "https://assets.tcgdex.net/" + (v[1:] if v[0] == "@" else "en/" + v) + "/low.webp"
                for _ in range(2):
                    try:
                        with urllib.request.urlopen(urllib.request.Request(u, method="HEAD", headers={"User-Agent": "DeckVault"}), timeout=20) as r:
                            return v, r.status == 200
                    except urllib.error.HTTPError as e:
                        if e.code == 404:
                            return v, False
                    except Exception:
                        pass
                return v, True
            with ThreadPoolExecutor(24) as ex:
                back = [v for v, ok in ex.map(head, doubt) if ok]
            for v in back:
                valid.add(v)
            print("Images Pokémon : %d images douteuses vérifiées une à une, %d existent bien" % (len(doubt), len(back)))
        okp = lambda v: v in valid
        for x in prods:
            k = str(x["idProduct"]); v = mapping.get(k)
            if not v or okp(v):
                continue
            sib = [mapping[str(y["idProduct"])] for y in meta.get(x.get("idMetacard"), []) if mapping.get(str(y["idProduct"])) and okp(mapping[str(y["idProduct"])])]
            if sib:
                mapping[k] = sib[0]; apx.add(k)
            else:
                del mapping[k]; gone += 1
        print("Images Pokémon : %d fiches sans image chez TCGdex retirées (les autres prennent la même carte ailleurs)" % gone)
    # TCGdex n'a pas les images de toutes les éditions asiatiques : image de secours en anglais (même carte)
    alt = {}
    if prods:
        for x in prods:
            v = mapping.get(str(x["idProduct"]))
            if not v or v[0] != "@" or v in alt:
                continue
            sib = [mapping[str(y["idProduct"])] for y in meta.get(x.get("idMetacard"), []) if mapping.get(str(y["idProduct"]), "@")[0] != "@"]
            if sib:
                alt[v] = sib[0]
    with open(os.path.join(os.path.dirname(out), "pk_alt.json"), "w", encoding="utf-8") as f:
        json.dump(alt, f, separators=(",", ":"), ensure_ascii=False)
    # Zarbi : toutes les lettres ont le même nom et les mêmes attaques, on se fie à la lettre du nom Cardmarket
    for pid, lst in pinfo.items():
        mz = re.match(r"Unown \[([A-Z])\]", lst[0].get("name", ""))
        v = mapping.get(pid)
        if mz and (lst[0].get("idExpansion") == 1548 or (v and re.match(r"ex/exu/[A-Z!?]", v))):
            mapping[pid] = "P:ex10/" + mz.group(1)  # TCGdex n'a pas ces images : celles de pokemontcg.io
            apx.discard(pid)
    # corrections vérifiées à la main (TCGdex n'a pas l'identifiant Cardmarket de ces impressions)
    for pid, v in FIX.items():
        mapping[pid] = v
        apx.discard(pid)
    apx.update(FIX_APX)
    # Limitless : images exactes des cartes que TCGdex n'illustre pas (Trainer Gallery, promos, japonaises…)
    try:
        lim = limitless_fill(by_cm, mapping, apx, out)
        print("Images Pokémon : %d images exactes ajoutées depuis Limitless" % lim)
    except Exception as ex:
        print("! Limitless :", ex)
    # vrai numéro de la carte (quand l'image vient d'une autre extension), pour chercher « (S8b 252) »
    num = {}
    for cm, r in by_cm.items():
        v = mapping.get(cm)
        loc = r["path"].rsplit("/", 1)[-1]
        if v and v.rsplit("/", 1)[-1] != loc:
            num[cm] = loc
    with open(os.path.join(os.path.dirname(out), "pk_num.json"), "w", encoding="utf-8") as f:
        json.dump(num, f, separators=(",", ":"))
    with open(os.path.join(os.path.dirname(out), "pk_apx.json"), "w", encoding="utf-8") as f:
        json.dump(sorted(apx), f, separators=(",", ":"))
    with open(out, "w", encoding="utf-8") as f:
        json.dump(mapping, f, separators=(",", ":"), ensure_ascii=False)
    # noms français -> anglais, pour chercher « Dracaufeu » et trouver Charizard
    cnt = {}
    for r in recs:
        if r.get("en") and r.get("fr"):
            d = cnt.setdefault(r["en"], {}); d[r["fr"]] = d.get(r["fr"], 0) + 1
    fr = {}
    for en, d in cnt.items():
        best = max(d.items(), key=lambda kv: kv[1])[0]  # la traduction la plus courante (« Pikachu », pas « Pikachu Niv. 12 »)
        if best != en:
            fr[en] = best
    with open(os.path.join(os.path.dirname(out), "pk_fr.json"), "w", encoding="utf-8") as f:
        json.dump(fr, f, separators=(",", ":"), ensure_ascii=False)
    # sigles d'extension façon Cardmarket (« Charizard ex (OBF 125) ») : idExpansion -> sigle
    sig, votes = {}, {}
    for r in recs + arecs:  # extension sans numéro Cardmarket : celle de ses cartes (au moins 3)
        if r.get("abbr"):
            for cm in r["cm"]:
                if cm in pinfo:
                    k = (r["abbr"], pinfo[cm][0].get("idExpansion"))
                    votes[k] = votes.get(k, 0) + 1
    byab = {}
    for (a, e), n in votes.items():
        if n >= 3:
            byab.setdefault(a, set()).add(e)
    for r in recs + arecs:
        if not r.get("abbr"):
            continue
        es = {r["e"]} if r["e"] else set()
        es |= byab.get(r["abbr"], set())
        for e in es:
            if e:
                cur = sig.setdefault(str(e), [])
                if r["abbr"] not in cur:
                    cur.append(r["abbr"])
    sig = {k: " ".join(v) for k, v in sig.items()}
    # extensions asiatiques (Cardmarket ne le dit pas toujours dans le nom, ex. « VMAX Climax ») : langue de leurs cartes
    reg = {}
    for r in recs + arecs:
        lg = r["path"][1:].split("/")[0] if r["path"][0] == "@" else "en"
        for cm in r["cm"]:
            if cm in pinfo:
                d = reg.setdefault(str(pinfo[cm][0].get("idExpansion")), {})
                d[lg] = d.get(lg, 0) + 1
    region = {}
    for e, d in reg.items():
        best = max(d.items(), key=lambda kv: kv[1])
        if best[0] != "en" and best[1] >= 2 * d.get("en", 0):
            region[e] = best[0]
    # vrai nom de chaque extension Cardmarket (ses noms déduits des produits scellés sont parfois faux : « Coffrets… »)
    sv = {}
    for r in recs + arecs:
        for cm in r["cm"]:
            if cm in pinfo:
                d = sv.setdefault(str(pinfo[cm][0].get("idExpansion")), {})
                d[r["ss"]] = d.get(r["ss"], 0) + 1
    expn = {}
    for e, d in sv.items():
        ss, n = max(d.items(), key=lambda kv: kv[1])
        if n >= 3 and n >= 0.6 * sum(d.values()) and SNAME.get(ss):
            expn[e] = SNAME[ss]
    with open(os.path.join(os.path.dirname(out), "pk_expn.json"), "w", encoding="utf-8") as f:
        json.dump(expn, f, separators=(",", ":"), ensure_ascii=False)
    with open(os.path.join(os.path.dirname(out), "pk_reg.json"), "w", encoding="utf-8") as f:
        json.dump(region, f, separators=(",", ":"))
    with open(os.path.join(os.path.dirname(out), "pk_sets.json"), "w", encoding="utf-8") as f:
        json.dump(sig, f, separators=(",", ":"), ensure_ascii=False)
    rar = {}
    by_path = {r["path"]: r["ra"] for r in recs + arecs if r["ra"]}
    for cm, path in mapping.items():
        if path in by_path:
            rar[cm] = by_path[path]
    with open(os.path.join(os.path.dirname(out), "pk_rar.json"), "w", encoding="utf-8") as f:
        json.dump(rar, f, separators=(",", ":"), ensure_ascii=False)
    with open(os.path.join(os.path.dirname(out), "pk_art.json"), "w", encoding="utf-8") as f:
        json.dump(art, f, separators=(",", ":"), ensure_ascii=False)
    tot = len([1 for p, _ in pinfo.values()]) or 1
    print("Images Pokémon : %d produits Cardmarket associés (%d par nom et attaques, %d numéros TCGdex écartés), %d illustrateurs%s"
          % (len(mapping), added, dropped, len(art), " — %.0f %% des fiches" % (100.0 * sum(1 for c in pinfo if c in mapping) / tot) if pinfo else ""))


if __name__ == "__main__":
    a = sys.argv[1:]
    main(*(a + [None] * (6 - len(a)))[:6])
