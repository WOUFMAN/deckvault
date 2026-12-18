#!/usr/bin/env python3
"""Images One Piece introuvables ailleurs (Treasure Rare françaises, SP réimprimées…) : listes officielles Bandai.

Les sites officiels (fr., en. et www. pour le Japon) publient, extension par extension, chaque carte avec son
image et sa rareté. Une réimpression rangée par Cardmarket dans une autre extension (ex. Sabo OP10-049 en
Treasure Rare de l'édition française d'OP-12) y figure sous un identifiant à part (OP10-049_p1).
Ces sites refusent l'affichage direct de leurs images depuis un autre site : on copie donc les quelques
images utiles dans data/offimg/ du site publié (uniquement les fiches suivies ou chères sans autre image).

Usage : python3 official_images.py <g_onepiece.json> <op_img.json> <dossier data> [tracked.json]
"""
import html as H, json, os, re, sys, time, urllib.request

UA = "Mozilla/5.0 (DeckVault; usage personnel)"
SITES = {"fr": "https://fr.onepiece-cardgame.com", "en": "https://en.onepiece-cardgame.com", "jp": "https://www.onepiece-cardgame.com"}
CODE_RE = re.compile(r"\(\s*([A-Z]{1,4}\d{0,3}-\d{2,4})\s*\)")
SET_RE = re.compile(r"^(OP|EB|PRB|ST)(\d{2})\b")
DELAY = 1.0
EXTRA = {  # fiche Cardmarket -> (site, image, libellé)
    "894431": ("fr", "/images/prize/P-104_official-shop-paris.png", "Official Shop Paris (tampon, édition française)"),
}


def get(url, referer=None, binary=False):
    req = urllib.request.Request(url, headers={"User-Agent": UA, **({"Referer": referer} if referer else {})})
    with urllib.request.urlopen(req, timeout=40) as r:
        data = r.read()
    return data if binary else data.decode("utf-8", "replace")


def series(site):
    page = get(SITES[site] + "/cardlist/")
    out = []
    for m in re.finditer(r'<option[^>]*value="(\d+)"[^>]*>(.*?)</option>', page, re.S):
        out.append((m.group(1), H.unescape(re.sub(r"<[^>]+>", " ", m.group(2))).strip()))
    return out


def parse_series(page):
    """-> [(id, code, rareté, chemin image relatif)]"""
    out = []
    for m in re.finditer(r'<dl class="modalCol" id="([^"]+)">(.*?)</dl>', page, re.S):
        cid, body = m.group(1), m.group(2)
        info = re.search(r'<div class="infoCol">\s*<span>([^<]+)</span>\s*\|\s*<span>([^<]+)</span>', body)
        img = re.search(r'data-src="(?:\.\./)?(images/cardlist/card/[^"?]+)', body)
        if info and img:
            out.append((cid, info.group(1).strip(), info.group(2).strip(), img.group(1)))
    return out


def set_key(txt):
    """« BOOSTER -L'HÉRITAGE DU MAÎTRE- [OP-12] » -> OP12"""
    m = re.search(r"\b(OP|EB|PRB|ST)-?(\d{2})\b", txt)
    return (m.group(1) + m.group(2)) if m else None


def names_fr(outdir):
    """Noms français des cartes (site officiel français) : {code: nom}, relu une fois par semaine."""
    dest = os.path.join(outdir, "op_fr.json")
    prev = (os.environ.get("SITE_URL") or "").rstrip("/")
    old = None
    if prev:
        try:
            old = json.loads(get(prev + "/data/op_fr.json"))
        except Exception:
            old = None
    if old and time.time() - old.get("t", 0) < 7 * 86400:
        json.dump(old, open(dest, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
        return
    names = dict((old or {}).get("n", {}))
    try:
        for val, txt in series("fr"):
            try:
                page = get(SITES["fr"] + "/cardlist/?series=" + val)
            except Exception:
                continue
            for m in re.finditer(r'<dl class="modalCol" id="[^"]+">(.*?)</dl>', page, re.S):
                code = re.search(r'<div class="infoCol">\s*<span>([^<]+)</span>', m.group(1))
                nm = re.search(r'<div class="cardName">([^<]+)</div>', m.group(1))
                if code and nm:
                    names[code.group(1).strip()] = H.unescape(nm.group(1).strip())
            time.sleep(DELAY)
    except Exception as e:
        print("  ! noms français : %s" % e)
    json.dump({"t": time.time(), "n": names}, open(dest, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print("Noms français One Piece : %d cartes" % len(names))


def main(gfile, opfile, outdir, trfile=None):
    names_fr(outdir)
    g = json.load(open(gfile, encoding="utf-8"))
    op = json.load(open(opfile, encoding="utf-8"))
    tracked = set()
    if trfile and os.path.exists(trfile):
        tracked = set(str(x) for x in json.load(open(trfile)).get("onepiece", []))
    keys = g.get("priceKeys") or ["trend"]
    ti = keys.index("trend") if "trend" in keys else 0
    price = {k: (a[ti] if a and len(a) > ti else None) for k, a in (g.get("prices") or {}).items()}
    exps = g.get("exps", {})
    m = op.get("m", {})
    need = {}  # pid -> (code, jeu de cartes OPxx, japonais ?)
    for pid, name, e in g["cards"]:
        pid = str(pid)
        if m.get(pid):
            continue
        cm = CODE_RE.search(name)
        en = exps.get(str(e), "") or ""
        sm = SET_RE.match(en)
        if not cm or not sm:
            continue
        code, sk = cm.group(1), sm.group(1) + sm.group(2)
        if code.startswith(sk + "-"):
            continue  # carte de sa propre extension : Limitless s'en charge
        if pid not in tracked and (price.get(pid) or 0) < 15:
            continue
        need[pid] = (code, sk, "non-english" in en.lower())
    print("Listes officielles : %d fiches à chercher" % len(need))
    want = {}  # site -> jeux à lire
    for code, sk, jp in need.values():
        for s in (["jp"] if jp else ["fr", "en"]):
            want.setdefault(s, set()).add(sk)
    cards = {}  # (site, jeu) -> [(id, code, rareté, image)]
    for site, sets in want.items():
        try:
            ser = series(site)
        except Exception as e:
            print("  ! %s : %s" % (site, e)); continue
        for val, txt in ser:
            sk = set_key(txt)
            if sk not in sets:
                continue
            try:
                cards.setdefault((site, sk), []).extend(parse_series(get(SITES[site] + "/cardlist/?series=" + val)))
            except Exception as e:
                print("  ! %s %s : %s" % (site, txt, e))
            time.sleep(DELAY)
    os.makedirs(os.path.join(outdir, "offimg"), exist_ok=True)
    prev = (os.environ.get("SITE_URL") or "").rstrip("/")
    off, got = {}, 0
    for pid, (code, sk, jp) in need.items():
        cands = []
        for site in (["jp"] if jp else ["fr", "en"]):
            for cid, ccode, rar, img in cards.get((site, sk), []):
                if ccode == code and cid != code:
                    cands.append((site, cid, rar, img))
        ids = {c[1] for c in cands}
        if len(ids) != 1:
            continue
        en_first = sorted(cands, key=lambda c: c[0] != "en")[0]  # même identifiant en anglais et en français : même illustration
        site, cid, rar, img = en_first
        ext = os.path.splitext(img)[1] or ".png"
        fn = "%s_%s%s" % (site, cid, ext)
        dest = os.path.join(outdir, "offimg", fn)
        if not os.path.exists(dest):
            data = None
            if prev:
                try:
                    data = get(prev + "/data/offimg/" + fn, binary=True)
                except Exception:
                    data = None
            if not data:
                try:
                    data = get(SITES[site] + "/" + img, referer=SITES[site] + "/cardlist/", binary=True)
                    time.sleep(DELAY)
                except Exception as e:
                    print("  ! image %s : %s" % (fn, e)); continue
            open(dest, "wb").write(data)
            got += 1
        lab = {"fr": "édition française", "en": "édition anglaise", "jp": "édition japonaise"}[site]
        off[pid] = {"p": "data/offimg/" + fn, "l": "%s %s" % (rar, lab), "s": sk}
    # exclusivités vues seulement sur les pages d'événement officielles (ex. cartes tamponnées de l'Official Shop Paris)
    for pid, (site, img, lab) in EXTRA.items():
        fn = "%s_%s" % (site, os.path.basename(img))
        dest = os.path.join(outdir, "offimg", fn)
        if not os.path.exists(dest):
            data = None
            if prev:
                try:
                    data = get(prev + "/data/offimg/" + fn, binary=True)
                except Exception:
                    data = None
            if not data:
                try:
                    data = get(SITES[site] + img, referer=SITES[site] + "/events/", binary=True)
                except Exception as e:
                    print("  ! image %s : %s" % (fn, e)); continue
            open(dest, "wb").write(data)
            got += 1
        off[pid] = {"p": "data/offimg/" + fn, "l": lab, "s": "P"}
    op["off"] = off
    json.dump(op, open(opfile, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    print("Listes officielles : %d fiches reliées (%d images copiées)" % (len(off), got))


if __name__ == "__main__":
    a = sys.argv[1:]
    main(*(a + [None] * (4 - len(a)))[:4])
