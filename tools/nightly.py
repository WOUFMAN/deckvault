#!/usr/bin/env python3
"""DeckVault - construction nocturne du site (lancée par GitHub Actions).

1. copie l'appli dans le dossier du site et écrit config.js ;
2. récupère la liste des cartes à suivre dans Supabase et l'historique déjà publié ;
3. télécharge les prix Cardmarket du jour (update.py) ;
4. envoie les notifications push des alertes de prix déclenchées.

Variables d'environnement : SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY,
VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_CONTACT, SITE_URL.
"""
import json, os, shutil, subprocess, sys, urllib.request, urllib.parse, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENV = os.environ.get
APP_FILES = ["index.html", "sw.js", "manifest.webmanifest", "css", "js", "vendor", "fonts", "icons"]


def http(url, method="GET", body=None, headers=None, timeout=60):
    req = urllib.request.Request(url, method=method, data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Content-Type": "application/json", **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        raw = r.read()
        return json.loads(raw) if raw else None


def sb_headers():
    k = ENV("SUPABASE_SECRET_KEY") or ENV("SUPABASE_SERVICE_KEY", "")
    return {"apikey": k, "Authorization": "Bearer " + k}


def sb_select(filters):
    """Lit des documents Supabase avec la clé de service (pagination par 1000)."""
    base = ENV("SUPABASE_URL", "").rstrip("/")
    out, start = [], 0
    while True:
        url = base + "/rest/v1/docs?select=path,coll,id,data&" + filters
        rows = http(url, headers={**sb_headers(), "Range-Unit": "items", "Range": "%d-%d" % (start, start + 999)})
        out += rows or []
        if not rows or len(rows) < 1000:
            return out
        start += 1000


def b64u(b):
    import base64
    return base64.urlsafe_b64encode(b).decode().rstrip("=")


def vapid_keys():
    """Clés des notifications push : variables GitHub si présentes, sinon gardées dans Supabase
    (table app_secrets, lisible uniquement avec la clé secrète), créées automatiquement au premier passage."""
    if ENV("VAPID_PUBLIC_KEY") and ENV("VAPID_PRIVATE_KEY"):
        return ENV("VAPID_PUBLIC_KEY"), ENV("VAPID_PRIVATE_KEY")
    base = ENV("SUPABASE_URL", "").rstrip("/")
    if not (base and (ENV("SUPABASE_SECRET_KEY") or ENV("SUPABASE_SERVICE_KEY"))):
        return "", ""
    try:
        rows = http(base + "/rest/v1/app_secrets?id=eq.vapid&select=data", headers=sb_headers())
        if rows:
            return rows[0]["data"]["public"], rows[0]["data"]["private"]
        from cryptography.hazmat.primitives.asymmetric import ec
        from cryptography.hazmat.primitives import serialization
        k = ec.generate_private_key(ec.SECP256R1())
        priv = b64u(k.private_numbers().private_value.to_bytes(32, "big"))
        pub = b64u(k.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint))
        http(base + "/rest/v1/app_secrets", "POST", {"id": "vapid", "data": {"public": pub, "private": priv}},
             {**sb_headers(), "Prefer": "return=minimal"})
        print("Clés de notifications créées et rangées dans Supabase")
        return pub, priv
    except Exception as e:
        print("! clés de notifications indisponibles :", e)
        return "", ""


def build_site(site):
    if os.path.exists(site):
        shutil.rmtree(site)
    os.makedirs(site)
    for f in APP_FILES:
        src = os.path.join(ROOT, f)
        dst = os.path.join(site, f)
        (shutil.copytree if os.path.isdir(src) else shutil.copy2)(src, dst)
    os.makedirs(os.path.join(site, "data"), exist_ok=True)
    shutil.copy2(os.path.join(ROOT, "data", "pokedex.json"), os.path.join(site, "data", "pokedex.json"))
    cfg = {"url": ENV("SUPABASE_URL", ""), "key": ENV("SUPABASE_PUBLISHABLE_KEY") or ENV("SUPABASE_ANON_KEY", ""), "vapid": VAPID[0]}
    with open(os.path.join(site, "config.js"), "w") as f:
        f.write("window.DV_CONFIG = %s;\n" % json.dumps(cfg))
    # nouvelle version du cache hors ligne à chaque build
    sw = os.path.join(site, "sw.js")
    stamp = datetime.datetime.utcnow().strftime("%Y%m%d%H%M")
    s = open(sw).read().replace("const V = 'dv-v1';", "const V = 'dv-%s';" % stamp)
    open(sw, "w").write(s)
    print("Site copié, config écrite (Supabase %s)" % ("configuré" if cfg["url"] else "NON configuré"))


def tracked_ids():
    if not (ENV("SUPABASE_URL") and (ENV("SUPABASE_SECRET_KEY") or ENV("SUPABASE_SERVICE_KEY"))):
        return {}
    ids = {}
    try:
        for r in sb_select("or=(coll.like.u/*/coll,coll.like.u/*/wish)"):
            d = r["data"] or {}
            g = d.get("g")
            for it in (d.get("items") or {}).values():
                if g and it.get("p"):
                    ids.setdefault(g, set()).add(str(it["p"]))
        for r in sb_select("coll=like.u/*/meta&id=eq.alerts"):
            for a in ((r["data"] or {}).get("items") or {}).values():
                if a.get("g") and a.get("p"):
                    ids.setdefault(a["g"], set()).add(str(a["p"]))
    except Exception as e:
        print("! lecture Supabase impossible :", e)
    return {g: sorted(v) for g, v in ids.items()}


def fetch_previous(site, name):
    base = ENV("SITE_URL", "").rstrip("/")
    if not base:
        return False
    try:
        with urllib.request.urlopen(base + "/data/" + name, timeout=120) as r:
            open(os.path.join(site, "data", name), "wb").write(r.read())
        return True
    except Exception as e:
        print("  (pas de %s publié : %s)" % (name, e))
        return False


def price_of(arr, keys):
    if not arr:
        return None
    p = dict(zip(keys, arr + [None] * (len(keys) - len(arr))))
    for k in ("trend", "avg30", "avg7", "avg", "low"):
        if p.get(k):
            return p[k]
    return None


def push_alerts(site):
    if not (ENV("SUPABASE_URL") and (ENV("SUPABASE_SECRET_KEY") or ENV("SUPABASE_SERVICE_KEY")) and VAPID[1]):
        print("Notifications push : non configurées, étape ignorée.")
        return
    try:
        from pywebpush import webpush, WebPushException
    except ImportError:
        print("pywebpush absent, étape ignorée.")
        return
    games = {}
    for g in ("pokemon", "onepiece", "magic", "yugioh", "swu", "riftbound", "lorcana", "cyberpunk", "gundam"):
        p = os.path.join(site, "data", "g_%s.json" % g)
        if os.path.exists(p):
            d = json.load(open(p))
            games[g] = (d["prices"], d["priceKeys"])
    metas = sb_select("coll=like.u/*/meta&or=(id.eq.alerts,id.eq.push)")
    by_user = {}
    for r in metas:
        uid = r["coll"].split("/")[1]
        by_user.setdefault(uid, {})[r["id"]] = r
    today = datetime.date.today().isoformat()
    sent = 0
    for uid, docs in by_user.items():
        subs = ((docs.get("push") or {}).get("data") or {}).get("subs") or []
        al = docs.get("alerts")
        if not subs or not al:
            continue
        items = (al["data"] or {}).get("items") or {}
        changed, msgs = False, []
        for aid, a in items.items():
            pr, keys = games.get(a.get("g"), ({}, []))
            p = price_of(pr.get(str(a.get("p"))), keys)
            if p is None:
                continue
            hit = p >= a["price"] if a.get("dir") == "above" else p <= a["price"]
            if hit and not a.get("pushed"):
                msgs.append("%s : %.2f € (%s %.2f €)" % (a.get("n"), p, "au-dessus de" if a.get("dir") == "above" else "sous", a["price"]))
                a["pushed"], a["hit"], a["last"], changed = today, a.get("hit") or today, p, True
            elif not hit and a.get("pushed"):
                a.pop("pushed", None)
                changed = True
        if msgs:
            payload = json.dumps({"title": "Alerte de prix DeckVault" if len(msgs) == 1 else "%d alertes de prix" % len(msgs),
                                  "body": "\n".join(msgs[:4]), "url": "./#collection"})
            keep = []
            for s in subs:
                try:
                    webpush(subscription_info=s, data=payload, vapid_private_key=VAPID[1],
                            vapid_claims={"sub": ("mailto:" + ENV("VAPID_CONTACT")) if ENV("VAPID_CONTACT") else (ENV("SITE_URL") or "https://github.com")})
                    keep.append(s)
                    sent += 1
                except WebPushException as e:
                    code = getattr(getattr(e, "response", None), "status_code", 0)
                    if code not in (404, 410):
                        keep.append(s)
                    print("  push refusé (%s)" % code)
                except Exception as e:
                    keep.append(s)
                    print("  push impossible :", e)
            if len(keep) != len(subs):
                http(ENV("SUPABASE_URL").rstrip("/") + "/rest/v1/docs?path=eq." + urllib.parse.quote(docs["push"]["path"]), "PATCH",
                     {"data": {"subs": keep}}, {**sb_headers(), "Prefer": "return=minimal"})
        if changed:
            http(ENV("SUPABASE_URL").rstrip("/") + "/rest/v1/docs?path=eq." + urllib.parse.quote(al["path"]), "PATCH",
                 {"data": {"items": items}}, {**sb_headers(), "Prefer": "return=minimal"})
    print("Notifications envoyées :", sent)


def card_url(g, pid, op, pk):
    """Adresse de l'image d'une carte (mêmes sources que l'appli)."""
    if g == "onepiece" and op:
        path = (op.get("m") or {}).get(pid)
        if path:
            return "https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/one-piece/%s_EN.webp" % path
        return None
    if g == "pokemon" and pk and pk.get(pid):
        v = pk[pid]
        if v.startswith("U:"):
            return v[2:]
        if v.startswith("P:"):
            return "https://images.pokemontcg.io/%s.png" % v[2:]
        if v.startswith("L:"):
            return "https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/" + v[2:]
        return "https://assets.tcgdex.net/%s/low.webp" % (v[1:] if v[0] == "@" else "en/" + v)
    if g == "magic":
        try:
            d = http("https://api.scryfall.com/cards/cardmarket/" + pid, headers={"User-Agent": "DeckVault/1.0"})
            iu = d.get("image_uris") or ((d.get("card_faces") or [{}])[0].get("image_uris")) or {}
            return iu.get("small") or iu.get("normal")
        except Exception:
            return None
    return None


def dominant(img):
    """Teinte dominante de l'illustration : [teinte 0-359 ou -1 si gris, saturation %, luminosité %]."""
    import colorsys
    im = img.convert("RGB").resize((40, 56))
    im = im.crop((4, 6, 36, 34))  # zone de l'illustration, sans les bords ni le texte
    bins, tot_l, n = [0.0] * 24, 0.0, 0
    for r, g, b in im.getdata():
        h, l, s = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
        tot_l += l; n += 1
        if s > 0.25 and 0.15 < l < 0.85:
            bins[int(h * 24) % 24] += s
    if sum(bins) < n * 0.08:
        return [-1, 0, round(100 * tot_l / max(n, 1))]
    i = max(range(24), key=lambda k: bins[k - 1] + 2 * bins[k] + bins[(k + 1) % 24])
    return [i * 15 + 7, round(100 * sum(bins) / n), round(100 * tot_l / max(n, 1))]


def card_hues(site, tracked):
    """Couleur dominante des cartes des collections (pour ranger un classeur par couleur)."""
    try:
        from PIL import Image
    except ImportError:
        subprocess.run([sys.executable, "-m", "pip", "install", "-q", "pillow"], check=True, timeout=300)
        from PIL import Image
    import io, time
    data = os.path.join(site, "data")
    fetch_previous(site, "hue.json")
    try:
        hue = json.load(open(os.path.join(data, "hue.json")))
    except Exception:
        hue = {}
    ld = lambda f: json.load(open(os.path.join(data, f))) if os.path.exists(os.path.join(data, f)) else None
    op, pk = ld("op_img.json"), ld("pk_img.json")
    done, t0 = 0, time.time()
    for g, ids in tracked.items():
        hg = hue.setdefault(g, {})
        for pid in ids:
            if pid in hg or time.time() - t0 > 600:
                continue
            u = card_url(g, pid, op, pk)
            if not u:
                continue
            try:
                req = urllib.request.Request(u, headers={"User-Agent": "DeckVault/1.0"})
                with urllib.request.urlopen(req, timeout=20) as r:
                    hg[pid] = dominant(Image.open(io.BytesIO(r.read())))
                done += 1
            except Exception as e:
                print("  ! couleur %s/%s : %s" % (g, pid, e))
            time.sleep(0.15)
    json.dump(hue, open(os.path.join(data, "hue.json"), "w"), separators=(",", ":"))
    print("Couleurs des cartes : %d nouvelles" % done)


VAPID = ("", "")


def main():
    global VAPID
    VAPID = vapid_keys()
    site = sys.argv[sys.argv.index("--site") + 1] if "--site" in sys.argv else "_site"
    build_site(site)
    tr = tracked_ids()
    print("Cartes suivies :", {g: len(v) for g, v in tr.items()})
    json.dump(tr, open("tracked.json", "w"))
    fetch_previous(site, "hist.json")
    shutil.copy2(os.path.join(site, "data", "hist.json"), "old_hist.json") if os.path.exists(os.path.join(site, "data", "hist.json")) else None
    r = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "update.py"), "--out", site, "--tracked", "tracked.json", "--hist", "old_hist.json"])
    if r.returncode != 0:
        print("! Cardmarket indisponible : on garde les données publiées la veille")
        ok = fetch_previous(site, "meta.json")
        if ok:
            meta = json.load(open(os.path.join(site, "data", "meta.json")))
            for g in meta.get("games", {}):
                fetch_previous(site, "g_%s.json" % g)
        else:  # tout premier déploiement sans accès Cardmarket : données de démonstration
            for f in os.listdir(os.path.join(ROOT, "data")):
                shutil.copy2(os.path.join(ROOT, "data", f), os.path.join(site, "data", f))
    # images Pokémon : correspondance produits Cardmarket -> images TCGdex
    try:
        tmp = "tcgdex"
        if not os.path.exists(tmp):
            subprocess.run(["git", "clone", "--depth", "1", "--filter=blob:none", "--sparse", "-q",
                            "https://github.com/tcgdex/cards-database.git", tmp], check=True, timeout=600)
            subprocess.run(["git", "-C", tmp, "sparse-checkout", "set", "data", "data-asia"], check=True, timeout=600)
        prods = "pk_products.json"  # liste publique Cardmarket : sert à recouper nom + attaques quand TCGdex n'a pas le numéro
        try:
            if not os.path.exists(prods):
                urllib.request.urlretrieve("https://downloads.s3.cardmarket.com/productCatalog/productList/products_singles_6.json", prods)
        except Exception as e:
            print("! liste Cardmarket Pokémon :", e)
        subprocess.run([sys.executable, os.path.join(ROOT, "tools", "pokemon_images.py"), os.path.join(tmp, "data"),
                        os.path.join(site, "data", "pk_img.json"), prods, os.path.join(tmp, "data-asia"),
                        os.path.join(site, "data", "g_pokemon.json"), os.path.join(ROOT, "data", "pokedex.json")], check=True, timeout=900)
    except Exception as e:
        print("! images Pokémon :", e)
        fetch_previous(site, "pk_img.json")
        fetch_previous(site, "pk_art.json")
    # images One Piece : correspondance exacte fiches Cardmarket -> impressions Limitless TCG
    try:
        fetch_previous(site, "op_pages.json")
        gop = os.path.join(site, "data", "g_onepiece.json")
        if os.path.exists(gop):
            quick = ENV("GITHUB_EVENT_NAME") == "push"  # mise à jour de l'appli : publication rapide, le gros du travail se fait la nuit
            env = {**os.environ, **({"OP_IMG_BUDGET": "240", "OP_ART_BUDGET": "60", "OP_PC_BUDGET": "60"} if quick else {})}
            subprocess.run([sys.executable, os.path.join(ROOT, "tools", "onepiece_images.py"), gop,
                            os.path.join(site, "data", "op_pages.json"), os.path.join(site, "data"), "tracked.json"],
                           check=True, timeout=3000, env=env)
    except Exception as e:
        print("! images One Piece :", e)
        fetch_previous(site, "op_img.json")
    # réimpressions absentes de Limitless (Treasure Rare françaises, SP…) : listes officielles Bandai
    try:
        gop = os.path.join(site, "data", "g_onepiece.json")
        if os.path.exists(gop) and os.path.exists(os.path.join(site, "data", "op_img.json")):
            subprocess.run([sys.executable, os.path.join(ROOT, "tools", "official_images.py"), gop,
                            os.path.join(site, "data", "op_img.json"), os.path.join(site, "data"), "tracked.json"],
                           check=True, timeout=900)
    except Exception as e:
        print("! listes officielles One Piece :", e)
    # raretés des autres jeux (Magic, Yu-Gi-Oh!, Lorcana, Star Wars Unlimited, Riftbound), relues chaque semaine
    try:
        subprocess.run([sys.executable, os.path.join(ROOT, "tools", "rarities.py"), os.path.join(site, "data")], check=True, timeout=2400)
    except Exception as e:
        print("! raretés :", e)
        for g in ("magic", "yugioh", "lorcana", "swu", "riftbound"):
            if not os.path.exists(os.path.join(site, "data", "rar_%s.json" % g)):
                fetch_previous(site, "rar_%s.json" % g)
    try:
        card_hues(site, tr)
    except Exception as e:
        print("! couleurs des cartes :", e)
        fetch_previous(site, "hue.json")
    try:
        push_alerts(site)
    except Exception as e:
        print("! notifications :", e)


if __name__ == "__main__":
    main()
