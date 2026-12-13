#!/usr/bin/env python3
"""Associe chaque produit Cardmarket Pokémon (idProduct) à son image TCGdex.

TCGdex (projet libre, github.com/tcgdex/cards-database) indique pour chaque carte et
chaque variante le numéro de produit Cardmarket. On en tire : {idProduct: "serie/set/numero"}.
L'appli construit ensuite l'adresse https://assets.tcgdex.net/<langue>/<serie>/<set>/<numero>/low.webp

Usage : python3 pokemon_images.py <dossier data de cards-database> <fichier de sortie>
"""
import json, os, re, sys

ID_RE = re.compile(r"""^\s*id:\s*["']([^"']+)["']""", re.M)
CM_RE = re.compile(r"cardmarket\s*:\s*(\d+)")
ILL_RE = re.compile(r"""illustrator\s*:\s*["']([^"']+)["']""")


def read(p):
    try:
        with open(p, encoding="utf-8") as f:
            return f.read()
    except Exception:
        return ""


def main(root, out):
    mapping, art = {}, {}
    for serie in sorted(os.listdir(root)):
        sdir = os.path.join(root, serie)
        if not os.path.isdir(sdir):
            continue
        m = ID_RE.search(read(sdir + ".ts"))
        if not m:
            continue
        serie_id = m.group(1)
        for st in sorted(os.listdir(sdir)):
            tdir = os.path.join(sdir, st)
            if not os.path.isdir(tdir):
                continue
            ms = ID_RE.search(read(tdir + ".ts"))
            if not ms:
                continue
            set_id = ms.group(1)
            for fn in os.listdir(tdir):
                if not fn.endswith(".ts"):
                    continue
                local = fn[:-3]
                txt = read(os.path.join(tdir, fn))
                # seuls les numéros de produits Cardmarket présents dans la fiche de la carte
                il = ILL_RE.search(txt)
                for cm in CM_RE.findall(txt):
                    mapping.setdefault(cm, "%s/%s/%s" % (serie_id, set_id, local))
                    if il:
                        art.setdefault(cm, il.group(1).strip())
    with open(out, "w", encoding="utf-8") as f:
        json.dump(mapping, f, separators=(",", ":"), ensure_ascii=False)
    with open(os.path.join(os.path.dirname(out), "pk_art.json"), "w", encoding="utf-8") as f:
        json.dump(art, f, separators=(",", ":"), ensure_ascii=False)
    print("Images Pokémon : %d produits Cardmarket associés, %d illustrateurs" % (len(mapping), len(art)))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
