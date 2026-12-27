#!/usr/bin/env python3
"""Pripraví knižnicu a písma na tvorbu PDF do web/pdf. Argument: priečinok s rozbalenými balíkmi npm
jspdf, @expo-google-fonts/alegreya-sans a @expo-google-fonts/brygada-1918 (`npm pack`)."""
import glob, shutil, sys
from fontTools import subset
from fontTools.ttLib import TTFont

odkial, kam = sys.argv[1], "web/pdf"
shutil.copy(glob.glob(f"{odkial}/x-jspdf*/package/dist/jspdf.umd.min.js")[0], f"{kam}/jspdf.umd.min.js")
shutil.copy(glob.glob(f"{odkial}/x-jspdf*/package/LICENSE")[0], f"{kam}/LICENSE-jsPDF.txt")
for vzor, meno in (("AlegreyaSans_400Regular", "data"), ("AlegreyaSans_700Bold", "data-tucne"), ("Brygada1918_600SemiBold", "mena")):
    cesta = glob.glob(f"{odkial}/**/{vzor}.ttf", recursive=True)[0]
    f = TTFont(cesta)
    # číslice rovnako vysoké, ako ich má aplikácia: prehodiť priamo v tabuľke znakov
    gsub = f["GSUB"].table
    for r in gsub.FeatureList.FeatureRecord:
        if r.FeatureTag == "lnum":
            for i in r.Feature.LookupListIndex:
                for st in gsub.LookupList.Lookup[i].SubTable:
                    m = getattr(getattr(st, "ExtSubTable", st), "mapping", {})
                    for t in f["cmap"].tables:
                        if t.isUnicode():
                            for z in range(0x30, 0x3A):
                                if t.cmap.get(z) in m:
                                    t.cmap[z] = m[t.cmap[z]]
    v = subset.Options()
    v.layout_features, v.hinting, v.drop_tables = [], False, ["GPOS", "GSUB", "GDEF", "DSIG", "STAT"]
    v.name_IDs = ["*"]
    s = subset.Subsetter(v)
    s.populate(unicodes=[*range(0x20, 0x250), *range(0x400, 0x460), *range(0x490, 0x494), *range(0x1E00, 0x1F00), *range(0x2010, 0x2045), 0x20AC, 0x2116])
    s.subset(f)
    f.save(f"{kam}/{meno}.ttf")
    mapa = f.getBestCmap()
    print(meno, len(mapa), "znakov, azbuka:", 0x416 in mapa, "kríž:", 0x2020 in mapa)
