#!/usr/bin/env python3
"""Extract compact group + subgroup (2 <= n <= 6) data from vbulatov2011/colorsym-catalog."""
import base64
from concurrent.futures import ThreadPoolExecutor
import json
import os
import re
import subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
OUT = os.path.join(ROOT, "src", "catalog-data.json")
FAMILIES = ["hyperbolic", "wp", "polyhedral", "frieze", "rosette"]
REPO = "vbulatov2011/colorsym-catalog"


def gh_json(path):
    raw = subprocess.check_output(
        ["gh", "api", f"repos/{REPO}/contents/{path}", "--jq", ".content"],
        text=True,
    )
    return json.loads(base64.b64decode(raw))


def compact_iso(iso):
    if not iso or "type" not in iso:
        return None
    t = iso["type"]
    if t == "translation":
        return {"t": "T", "v": [round(x, 12) for x in iso["translation"]]}
    if t == "reflection":
        return {
            "t": "M",
            "p": [round(x, 12) for x in iso["axis"]["point"]],
            "d": [round(x, 12) for x in iso["axis"]["dir"]],
        }
    if t == "glide":
        return {
            "t": "G",
            "p": [round(x, 12) for x in iso["axis"]["point"]],
            "d": [round(x, 12) for x in iso["axis"]["dir"]],
            "v": [round(x, 12) for x in iso["translation"]],
        }
    if t == "rotation":
        return {
            "t": "R",
            "a": round(iso["angle"], 12),
            "c": [round(x, 12) for x in iso["center"]],
        }
    if t == "identity":
        return {"t": "I"}
    raise ValueError(f"Unknown isometry type: {t}")


def extract_group(fam, g_entry, hm_map):
    m = gh_json(f"data/{fam}/{g_entry['file']}")
    grp = m["group"]
    gens = grp["gens"].split()
    hgens = {}
    if fam in ("wp", "frieze", "rosette") and m["subgroups"]:
        for h in m["subgroups"][0].get("hGenerators", []):
            iso = compact_iso(h.get("isometry"))
            if iso and h.get("word") in gens:
                hgens[h["word"]] = iso

    subs = []
    for s in m["subgroups"]:
        n = int(s["index"])
        if 2 <= n <= 6:
            rec = {
                "name": s["name"],
                "n": n,
                "type": s["type"],
                "normal": bool(s["normal"]),
                "k": int(s["placements"]),
                "cosets": s["cosets"],
            }
            aff = s.get("affineClass")
            if aff and aff != s["name"]:
                rec["aff"] = aff
            if "latticeIndex" in s:
                rec["li"] = int(s["latticeIndex"])
            if "pointIndex" in s:
                rec["pi"] = int(s["pointIndex"])
            if s.get("orbitReps"):
                rec["f"] = [x["word"] for x in s["orbitReps"]]
            if s.get("transversal"):
                rec["g"] = [x["word"] for x in s["transversal"]]
            subs.append(rec)

    out = {
        "fam": fam,
        "name": grp["name"],
        "stem": grp["stem"],
        "gens": gens,
        "rels": grp["relators"],
        "subs": subs,
    }
    if grp["name"] in hm_map:
        out["hm"] = hm_map[grp["name"]]
    if hgens:
        out["hGens"] = hgens
    return out


def main():
    fam_meta = {}
    tasks = []
    hm_map = {}

    for fam in FAMILIES:
        idx = gh_json(f"data/{fam}/index.json")
        fjson = gh_json(f"data/{fam}/family.json")
        fam_meta[fam] = {
            "id": fam,
            "title": fjson.get("shortTitle") or fjson.get("title") or fam,
            "fullTitle": fjson.get("title") or fam,
            "altLabel": fjson.get("altNamesLabel"),
        }
        if fam == "wp":
            hm_map = fjson.get("altNames", {})
        for g in idx["groups"]:
            tasks.append((fam, g))

    results = [None] * len(tasks)
    with ThreadPoolExecutor(max_workers=12) as pool:
        futs = {
            pool.submit(extract_group, fam, g, hm_map if fam == "wp" else {}): i
            for i, (fam, g) in enumerate(tasks)
        }
        for fut, i in futs.items():
            results[i] = fut.result()

    payload = {
        "source": f"https://github.com/{REPO}",
        "catalogUrl": "https://colorsym-catalog.mathornament.workers.dev/",
        "families": [fam_meta[f] for f in FAMILIES],
        "groups": results,
    }
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(payload, f, separators=(",", ":"), ensure_ascii=False)
    size_kb = os.path.getsize(OUT) / 1024.0
    total_subs = sum(len(g["subs"]) for g in results)
    print(f"Wrote {OUT}: {len(results)} groups, {total_subs} subgroups (2<=n<=6), {size_kb:.1f} KB")


if __name__ == "__main__":
    main()
