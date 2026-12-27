#!/usr/bin/env python3
"""Vyšije web/vzor.svg (pás krížikovej výšivky), malé stehy web/steh-*.svg a app/ikona.svg. Vlastný vzor, kreslený na mriežke.

Každý riadok je polovica motívu od stredu doprava, druhá polovica je zrkadlová.
"""
import os
os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

STROM = [  # strom rodu: peň, konáre a na nich ľudia
    "x......",
    "xx.....",
    "x...x..",
    "x..xxx.",
    "xx..x..",
    "x.x.x..",
    "x..x...",
    "xx....x",
    "x.x..xx",
    "x..xx.x",
    "x......",
    "xx.....",
    "xxx....",
]
RUZA = [  # kosoštvorec so stredom
    ".......",
    ".......",
    "x......",
    "xx.....",
    "x.x....",
    ".x.x...",
    "x.x.x..",
    ".x.x...",
    "x.x....",
    "xx.....",
    "x......",
    ".......",
    ".......",
]


def cely(polovica):
    return [r[:0:-1] + r for r in polovica]


def krizik(x, y, a=1.0, r=0.36):
    x, y = x + .5, y + .5
    return f"M{(x-r)*a:g} {(y-r)*a:g}L{(x+r)*a:g} {(y+r)*a:g}M{(x+r)*a:g} {(y-r)*a:g}L{(x-r)*a:g} {(y+r)*a:g}"


def body(motiv, dx=0, dy=0):
    return [(x + dx, y + dy) for y, r in enumerate(motiv) for x, c in enumerate(r) if c == "x"]


# pás: strom, ruža, hore a dole lem
strom, ruza = cely(STROM), cely(RUZA)
W, H = 26, 17
miesta = body(strom, 0, 2) + body(ruza, 13, 2)
miesta += [(x, y) for y in (0, H - 1) for x in range(W) if x % 2 == 0]
A = 4
d = "".join(krizik(x, y, A) for x, y in sorted(set(miesta)))
with open("web/vzor.svg", "w") as f:
    f.write(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W*A}" height="{H*A}" viewBox="0 0 {W*A} {H*A}">'
            f'<path d="{d}" fill="none" stroke="#000" stroke-width="1.5" stroke-linecap="round"/></svg>\n')

# stehy: jeden krížik na čiary, štvorec pre mužov, kosoštvorec pre ženy
for meno, kto, n in (("x", [(0, 0)], 1), ("muz", [(x, y) for x in range(3) for y in range(3)], 3),
                     ("zena", [(1, 0), (0, 1), (1, 1), (2, 1), (1, 2)], 3)):
    with open(f"web/steh-{meno}.svg", "w") as f:
        f.write(f'<svg xmlns="http://www.w3.org/2000/svg" width="{n*8}" height="{n*8}" viewBox="0 0 {n*8} {n*8}">'
                f'<path d="{"".join(krizik(x, y, 8) for x, y in kto)}" fill="none" stroke="#000" stroke-width="2.6" stroke-linecap="round"/></svg>\n')

# ikona: strom na plátne, hlavy ľudí čierne, zvyšok červený
a = 40
ox, oy = (1024 - 13 * a) / 2, (1024 - 13 * a) / 2
ludia = {(x, y) for x, y in body(strom) if abs(x - 6) >= 3 and y in (2, 3, 4)}
vsetko = set(body(strom))
kres = lambda s: "".join(krizik(x, y, a, .38) for x, y in sorted(s))
with open("app/ikona.svg", "w") as f:
    f.write('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><rect width="1024" height="1024" fill="#f3f0ee"/>'
            f'<g transform="translate({ox} {oy})" fill="none" stroke-width="15" stroke-linecap="round">'
            f'<path stroke="#a31d33" d="{kres(vsetko - ludia)}"/><path stroke="#211a1d" d="{kres(ludia)}"/></g></svg>\n')
