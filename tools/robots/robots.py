"""
robots.py — the twelve robots. Makes assets/models/robots/<name>.glb.

  blender -b --factory-startup --python tools/robots/robots.py -- <kind, or all> [folder for quick pictures]

w is the Ivory Order (white ceramic, gold, blue light), b the Obsidian Legion (black
steel, copper, red light). The same kind of piece shares its build on both sides, so
that it is known at a glance; heads, armour and weapons differ.
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from forge import *
from forge import _done as done
import time

def coat(c):
    if c == "w":
        paint("shell", (0.80, 0.79, 0.75), 0.30, 0.0, wear=(0.42, 0.42, 0.42), worn=0.55, seams=1, panel=0.15, dirt=0.75, vary=0.03)
        paint("shell2", (0.33, 0.40, 0.50), 0.34, 0.25, wear=(0.6, 0.6, 0.6), worn=0.6, seams=1, panel=0.13, dirt=0.7)
        paint("trim", (0.83, 0.55, 0.20), 0.27, 1.0, wear=(1.0, 0.82, 0.5), worn=0.7, dirt=0.8, vary=0.05)
        paint("frame", (0.16, 0.17, 0.19), 0.42, 0.85, wear=(0.55, 0.56, 0.58), worn=0.7, dirt=0.8)
        paint("steel", (0.55, 0.56, 0.58), 0.28, 1.0, wear=(0.8, 0.8, 0.8), worn=0.6, dirt=0.8)
        paint("glow", (0.10, 0.52, 1.0), 0.3, 0.0, worn=0, glow=1.0, dirt=0)
        paint("glass", (0.015, 0.03, 0.05), 0.08, 0.2, worn=0, dirt=0.2, vary=0)
        paint("gold", (0.90, 0.58, 0.16), 0.40, 0.55, wear=(1.0, 0.86, 0.56), worn=0.5, seams=0.5, panel=0.13, dirt=0.75, vary=0.05)
        paint("cell", (0.018, 0.055, 0.19), 0.16, 0.6, wear=(0.3, 0.4, 0.6), worn=0.2, dirt=0.3, vary=0.12)
    else:
        paint("shell", (0.030, 0.031, 0.036), 0.36, 0.75, wear=(0.40, 0.38, 0.37), worn=0.85, seams=1, panel=0.15, dirt=0.5, vary=0.05)
        paint("shell2", (0.16, 0.012, 0.012), 0.36, 0.55, wear=(0.5, 0.42, 0.38), worn=0.8, seams=1, panel=0.13, dirt=0.6)
        paint("trim", (0.50, 0.21, 0.09), 0.32, 1.0, wear=(0.95, 0.6, 0.38), worn=0.8, dirt=0.8, vary=0.06)
        paint("frame", (0.085, 0.082, 0.085), 0.45, 0.9, wear=(0.5, 0.48, 0.46), worn=0.8, dirt=0.7)
        paint("steel", (0.30, 0.29, 0.29), 0.3, 1.0, wear=(0.7, 0.68, 0.66), worn=0.7, dirt=0.8)
        paint("gold", (0.66, 0.35, 0.085), 0.36, 0.72, wear=(1.0, 0.72, 0.40), worn=0.6, seams=0.5, panel=0.13, dirt=0.85, vary=0.05)
        paint("glow", (1.0, 0.055, 0.02), 0.3, 0.0, worn=0, glow=1.0, dirt=0)
        paint("glass", (0.03, 0.008, 0.008), 0.08, 0.3, worn=0, dirt=0.2, vary=0)

H = "mixamorig:"

# ---------- parts that several of them share ----------

def eye(bone, at, r, w, deep=.05):
    """a great lens looking forward: bezel, glass, and a lit iris"""
    x, y, z = at
    lathe(bone, "trim", (x, y + deep, z), (x, y - deep * .5, z), [(0, r * 1.10), (.55, r * 1.16), (.9, r * 1.12), (1, r * .98), (.93, r * .93), (.80, r * .90)], 34, bevel=0)
    lathe(bone, "glass", (x, y + deep * .5, z), (x, y - deep * .30, z), [(0, r * .95), (.6, r * .93), (.85, r * .70), (1, r * .30)], 30, bevel=0)
    lathe(bone, "steel", (x, y, z), (x, y - deep * .32, z), [(0, r * .66), (1, r * .64), (1, r * .56), (.7, r * .54)], 30, bevel=0)
    lathe(bone, "glow", (x, y, z), (x, y - deep * .46, z), [(0, r * .50), (.75, r * .48), (.93, r * .32), (1, r * .10)], 26, bevel=0)
    ball(bone, "steel", (x + r * .34, y - deep * .36, z + r * .42), r * .085, 8)

# ---------- pawns: Rover and Zapper ----------
# Small rolling robots with one great eye. A ball of a head on a collar, over a body that
# widens to its foot: the outline of every chess pawn.

def pawn(c):
    w = c == "w"
    B = {"root": (None, (0, 0, 0)), "body": ("root", (0, 0, .30)), "head": ("body", (0, 0, .655))}
    for s, d in ((1, "L"), (-1, "R")): B["arm" + d] = ("body", (.128 * s, 0, .535)); B["gun" + d] = ("arm" + d, (.190 * s, -.055, .500))
    if w: B["wheel"] = ("root", (0, 0, .165))
    else:
        for d, s in (("L", 1), ("R", -1)):
            for i in range(3): B["wh%s%d" % (d, i)] = ("root", (.150 * s, (i - 1) * .112, .078))
    rigged = rig(B)
    if w:                          # one fat wheel, on which it balances
        r = .165; ax = lambda x: (x, 0, .165)
        lathe("wheel", "frame", ax(-.075), ax(.075), [(0, .100), (.06, .128), (.22, .152), (.5, .160), (.78, .152), (.94, .128), (1, .100)], 36, bevel=0)
        for i in range(16):
            a = 2 * math.pi * i / 16
            for q in (-1, 1): box("wheel", "frame", (.062, .024, .016), (q * .030, math.sin(a) * .1575, .165 + math.cos(a) * .1575), (-math.degrees(a), 0, 9 * q), .003, 1)
        def hub(s, d):
            lathe("wheel", "steel", ax(.055 * s), ax(.086 * s), [(0, .104), (.6, .102), (.8, .090), (.55, .082), (.5, .02)], 28, bevel=0)
            for i in range(5):
                a = 2 * math.pi * i / 5; box("wheel", "trim", (.012, .022, .072), (.078 * s, math.sin(a) * .052, .165 + math.cos(a) * .052), (-math.degrees(a), 0, 0), .003, 1)
            lathe("wheel", "glow", ax(.075 * s), ax(.093 * s), [(0, .022), (.8, .021), (1, .012)], 18, bevel=0)
        both(hub)
        # a cowl over it, and the fork that holds it
        plate("body", "shell", (0, 0, .165), (.132, .205, .215), (0, 360), (14, 88), .014, nu=30, nv=9, bevel=0, p=2.3)
        plate("body", "trim", (0, 0, .165), (.1345, .2075, .2175), (0, 360), (13, 19), .019, nu=30, nv=2, bevel=0, p=2.3)
        both(lambda s, d: (slab("body", "shell2", [(-.030, .34), (.030, .34), (.022, .165), (0, .140), (-.022, .165)], .016, (.112 * s, 0, 0), bevel=.004, plane="yz"), disc("body", "trim", (.112 * s, 0, .168), (1, 0, 0), .018, .024, 14)))
        for y in (-.155, .155): box("body", "glow", (.070, .012, .013), (0, y * 1.06, .292), (28 if y < 0 else -28, 0, 0), .003, 1)
    else:                          # two treads
        def tread(s, d):
            x = .150 * s; h, l = .078, .150; pts = []
            for i in range(9): a = math.pi * i / 8 - math.pi / 2; pts.append((l + math.cos(a) * h * .92, .080 + math.sin(a) * h))
            for i in range(9): a = math.pi * i / 8 + math.pi / 2; pts.append((-l + math.cos(a) * h * .92, .080 + math.sin(a) * h))
            slab("root", "frame", pts, .082, (x, 0, 0), bevel=.006, plane="yz")
            for i in range(9):
                y = (i - 4) * .0385
                for z in (.004, .156): box("root", "steel", (.094, .017, .012), (x, y, z + (.002 if z < .1 else 0)), bevel=.003, seg=1)
            for q in (-1, 1):
                for k in range(1, 5):
                    a = math.pi * k / 5; box("root", "steel", (.094, .017, .012), (x, q * (l + math.sin(a) * h * .92), .080 + math.cos(a) * h), (-q * math.degrees(a), 0, 0), .003, 1)
            for i in range(3):
                n = "wh%s%d" % (d[0], i); y = (i - 1) * .112
                lathe(n, "shell2", (x + .036 * s, y, .078), (x + .054 * s, y, .078), [(0, .052), (.8, .050), (1, .044), (.8, .036), (.8, .01)], 20, bevel=0); disc(n, "trim", (x + .050 * s, y, .078), (1, 0, 0), .016, .014, 12, .002)
                for k in range(3):
                    a = 2 * math.pi * k / 3; ball(n, "steel", (x + .052 * s, y + math.sin(a) * .028, .078 + math.cos(a) * .028), .0055, 6)
            slab("root", "shell", [(-.205, .170), (.205, .170), (.175, .192), (-.175, .192)], .108, (x, 0, 0), bevel=.004, plane="yz")
            for q in (-1, 1): box("root", "glow", (.05, .010, .012), (x, q * .196, .183), (q * 40, 0, 0), .002, 1)
        both(tread)
        loft("root", "shell", (0, 0, .085), (0, 0, .285), [(0, .095, .150, 4), (.5, .108, .170, 4), (.85, .105, .150, 4), (1, .085, .110, 4)], 24)
        slab("root", "shell2", [(-.075, .25), (.075, .25), (.055, .125), (-.055, .125)], .03, (0, -.158, 0), (14, 0, 0), .005); 
        for i in range(3): box("root", "frame", (.075 - i * .010, .02, .010), (0, -.172 + i * .005, .215 - i * .026), (14, 0, 0), .002, 1)
    # a body that narrows to its collar
    p = 2.2 if w else 3.6
    lathe("body", "frame", (0, 0, .270), (0, 0, .375), [(0, .082), (.3, .090), (.45, .078), (.6, .090), (.75, .078), (1, .088)], 24, bevel=0)
    loft("body", "shell", (0, 0, .355), (0, 0, .625), [(0, .110, .100, p), (.10, .136, .122, p), (.35, .134, .122, p), (.72, .102, .096, p), (1, .070, .068, p)], 30)
    if w:
        slab("body", "shell2", [(-.066, .560), (.066, .560), (.086, .470), (.060, .392), (-.060, .392), (-.086, .470)], .05, (0, -.104, 0), (-8, 0, 0), .009)
        disc("body", "trim", (0, -.129, .478), (0, 1, -.14), .036, .026, 24); disc("body", "glow", (0, -.135, .479), (0, 1, -.14), .024, .026, 20)
    else:
        slab("body", "shell2", [(-.090, .535), (.090, .535), (.100, .430), (.045, .375), (-.045, .375), (-.100, .430)], .03, (0, -.112, 0), (-7, 0, 0), .007)
        slab("body", "glow", [(.018, .528), (-.032, .452), (-.004, .452), (-.020, .388), (.032, .470), (.004, .470)], .012, (0, -.130, 0), (-7, 0, 0), .001, 1)      # a bolt of lightning
    box("body", "frame", (.12, .05, .15), (0, .118, .465), (8, 0, 0), .010); both(lambda s, d: rod("body", "trim", (.032 * s, .148, .405), (.032 * s, .136, .530), .017, n=14, bevel=.004))
    lathe("body", "trim", (0, 0, .612), (0, 0, .655), [(0, .070), (.15, .108), (.5, .122), (.85, .108), (1, .066)], 32, bevel=0)
    lathe("head", "frame", (0, 0, .640), (0, 0, .690), [(0, .052), (.5, .046), (1, .058)], 20, bevel=0)
    # its head
    z = .800
    if w:
        ball("head", "shell", (0, 0, z), .150, 34); lathe("head", "frame", (0, -.09, z - .004), (0, -.145, z - .004), [(0, .100), (1, .098)], 30, bevel=0); eye("head", (0, -.146, z - .004), .088, w)
        plate("head", "shell2", (0, 0, z), (.160, .172, .160), (-50, 50), (37, 62), .016, nu=16, nv=5)                     # a lid over its eye
        both(lambda s, d: (disc("head", "trim", (.146 * s, .012, z), (1, 0, 0), .046, .026, 24), disc("head", "glow", (.151 * s, .012, z), (1, 0, 0), .018, .026, 16), hose("head", "steel", [(.150 * s, .030, z + .02), (.158 * s, .060, z + .09), (.150 * s, .075, z + .160)], .0045, 6, 4), ball("head", "trim", (.150 * s, .075, z + .164), .0095, 8)))
    else:
        loft("head", "shell", (0, .004, z - .142), (0, .004, z + .142), [(0, .066, .066, 3), (.16, .118, .116, 3), (.42, .150, .146, 3), (.66, .146, .142, 3), (.88, .100, .098, 3), (1, .056, .054, 3)], 30, bevel=.005)
        eye("head", (0, -.128, z - .008), .082, w)
        both(lambda s, d: slab("head", "shell2", [(.004, z + .062), (.128, z + .118), (.122, z + .080), (.004, z + .022)] if s > 0 else [(-.004, z + .022), (-.122, z + .080), (-.128, z + .118), (-.004, z + .062)], .050, (0, -.150, -.012), (-8, 0, 0), .006))       # a scowl
        box("head", "trim", (.022, .22, .024), (0, .008, z + .136), (0, 0, 0), .006)
        both(lambda s, d: (disc("head", "trim", (.146 * s, .012, z), (1, 0, 0), .040, .028, 20), rod("head", "steel", (.150 * s, .020, z + .02), (.176 * s, .060, z + .150), .0065, .004, 8), ball("head", "glow", (.177 * s, .061, z + .155), .0125, 10)))
    # arms: blasters, or prongs with a live coil between them
    def limb(s, d):
        d = d[0]; A, G = "arm" + d, "gun" + d; X = .190 * s; Z = .500
        disc(A, "trim", (.128 * s, 0, .535), (1, 0, 0), .030, .040, 16); ball(A, "frame", (.152 * s, 0, .535), .030, 14); rod(A, "frame", (.155 * s, 0, .535), (X, -.030, Z), .017, n=10)
        plate(A, "shell", (.156 * s, .0, .533), (.050, .052, .050), (0, 360), (0, 90), .009, rot=(0, 30 * s, 0), nu=16, nv=5, bevel=0)
        if w:
            loft(G, "shell", (X, .055, Z), (X, -.120, Z), [(0, .022, .026, 2.8), (.12, .034, .039, 2.8), (.7, .034, .040, 2.8), (1, .026, .029, 2.8)], 18, front=(0, 0, 1))
            box(G, "shell2", (.020, .095, .020), (X, -.030, Z + .042), bevel=.005); box(G, "glow", (.007, .060, .006), (X, -.030, Z + .053), bevel=.001, seg=1)
            lathe(G, "steel", (X, -.105, Z), (X, -.232, Z), [(0, .018), (.55, .018), (.58, .024), (.92, .025), (1, .021), (.97, .014), (.75, .013)], 20, bevel=0)
            for i in range(3): lathe(G, "trim", (X, -.135 - i * .020, Z), (X, -.145 - i * .020, Z), [(0, .019), (.5, .0245), (1, .019)], 16, bevel=0)
            disc(G, "glow", (X, -.214, Z), (0, 1, 0), .0135, .010, 14, 0)
        else:
            loft(G, "shell", (X, .050, Z), (X, -.090, Z), [(0, .024, .026, 3.4), (.15, .036, .038, 3.4), (.8, .036, .038, 3.4), (1, .028, .030, 3.4)], 16, front=(0, 0, 1))
            for i in range(4): lathe(G, "trim" if i % 2 == 0 else "glow", (X, -.088 - i * .016, Z), (X, -.103 - i * .016, Z), [(0, .015), (.5, .026 - i * .002), (1, .015)], 16, bevel=0)
            for q in (-1, 1): hose(G, "steel", [(X, -.080, Z + .024 * q), (X, -.125, Z + .052 * q), (X, -.190, Z + .050 * q), (X, -.240, Z + .024 * q)], .0085, 8, 4); ball(G, "trim", (X, -.242, Z + .023 * q), .0125, 10)
    both(limb)
    return rigged
pawn.fine = 1; pawn.issue = "-2"; pawn.shot = dict(h=.95, back=2.7, mid=.5)

# ---------- knights: Jetsteed and Warhorse ----------

def knight(c):
    w = c == "w"; B = {"root": (None, (0, 0, 0)), "body": ("root", (0, .02, .60)), "neck": ("body", (0, -.20, .70)), "head": ("neck", (0, -.335, 1.01)), "tail": ("body", (0, .29, .69))}
    legs = {}
    for s, d in ((1, "L"), (-1, "R")):
        legs["F" + d] = [(.105 * s, -.175, .56), (.110 * s, -.165, .325), (.110 * s, -.170, .115)]
        legs["B" + d] = [(.110 * s, .200, .58), (.115 * s, .265, .335), (.112 * s, .205, .115)]
        B["wing" + d] = ("body", (.115 * s, .02, .72))
    for n, (a, b, e) in legs.items(): B["up" + n] = ("body", a); B["lo" + n] = ("up" + n, b); B["ft" + n] = ("lo" + n, e)
    rigged = rig(B)
    # the barrel of the body: a dark frame, with armour over chest, back and haunches
    loft("body", "frame", (0, -.21, .625), (0, .27, .625), [(0, .070, .085, 2.4), (.2, .098, .110, 2.4), (.5, .088, .100, 2.4), (.8, .100, .108, 2.4), (1, .060, .072, 2.4)], 20, front=(0, 0, 1))
    loft("body", "shell", (0, -.275, .635), (0, -.045, .645), [(0, .050, .068, 2.6), (.15, .098, .112, 2.6), (.6, .122, .130, 2.5), (.93, .108, .118, 2.5), (1, .100, .110, 2.5)], 24, front=(0, 0, 1))
    loft("body", "shell", (0, .075, .645), (0, .325, .632), [(0, .098, .108, 2.5), (.08, .110, .120, 2.5), (.5, .130, .134, 2.4), (.85, .098, .108, 2.4), (1, .050, .062, 2.4)], 24, front=(0, 0, 1))
    for y in (-.022, .015, .052): loft("body", "steel", (0, y - .011, .63), (0, y + .011, .63), [(0, .094, .106, 2.4), (.5, .100, .112, 2.4), (1, .094, .106, 2.4)], 20, front=(0, 0, 1))
    box("body", "shell2", (.085, .40, .030), (0, .02, .760), bevel=.010, taper=(.6, .92))
    box("body", "trim", (.026, .44, .020), (0, .02, .780), bevel=.006, taper=(.5, .95))
    slab("body", "shell2" if w else "trim", [(-.075, .72), (.075, .72), (.092, .64), (.0, .515), (-.092, .64)], .035, (0, -.272, 0), (-8, 0, 0), .008)
    disc("body", "trim", (0, -.300, .655), (0, 1, .1), .034, .03, 20); disc("body", "glow", (0, -.309, .656), (0, 1, .1), .022, .028, 16)
    both(lambda s, d: (disc("body", "trim", (.131 * s, .20, .65), (1, 0, 0), .040, .02, 18), disc("body", "glow", (.137 * s, .20, .65), (1, 0, 0), .017, .02, 12), hose("body", "frame", [(.06 * s, -.03, .535), (.075 * s, .03, .50), (.06 * s, .10, .53)], .010, 6, 3)))
    # legs: haunch, cannon and hoof, with a piston behind each
    for n, (a, b, e) in legs.items():
        s = 1 if n[1] == "L" else -1; fr = n[0] == "F"; V = Vector; a, b, e = V(a), V(b), V(e); U, L, F = "up" + n, "lo" + n, "ft" + n
        disc(U, "steel", a, (1, 0, 0), .046, .062, 18); disc(U, "trim", a + V((s * .03, 0, 0)), (1, 0, 0), .026, .012, 14)
        rod(U, "frame", a, b, .024)
        k = 1.0 if fr else 1.22
        loft(U, "shell", a + (b - a) * .04, a + (b - a) * .86, [(0, .040, .056 * k, 2.6), (.2, .047, .066 * k, 2.6), (.6, .038, .048 * k, 2.6), (1, .026, .031, 2.6)], 16)
        disc(L, "frame", b, (1, 0, 0), .031, .066, 16); disc(L, "trim", b, (1, 0, 0), .017, .074, 12)
        rod(L, "frame", b, e, .0145)
        loft(L, "shell", b + (e - b) * .14, b + (e - b) * .82, [(0, .023, .026, 2.8), (.15, .029, .033, 2.8), (.6, .024, .027, 2.8), (1, .020, .022, 2.8)], 14)
        rod(L, "steel", b + V((0, .034, -.02)), e + V((0, .026, .03)), .0062, n=7)
        disc(F, "frame", e, (1, 0, 0), .024, .048, 14)
        loft(F, "shell2", e + V((0, -.004, -.018)), (e.x, e.y - .026, .034), [(0, .024, .026, 2.4), (1, .034, .038, 2.3)], 14)
        loft(F, "trim" if w else "steel", (e.x, e.y - .026, .034), (e.x, e.y - .034, .0), [(0, .037, .041, 2.3), (1, .044, .050, 2.3)], 16)
    # neck: rings of frame under a crest of plates
    N0, N1 = Vector((0, -.195, .70)), Vector((0, -.335, 1.02))
    loft("neck", "frame", N0, N1, [(0, .058, .080, 2.3), (.3, .050, .068, 2.3), (.7, .042, .054, 2.3), (1, .036, .046, 2.3)], 16)
    for i in range(5):
        t = .02 + i * .185; q = N0.lerp(N1, t); r = N0.lerp(N1, t + .165); k = 1 - i * .088
        loft("neck", "shell", q, r, [(0, .068 * k, .096 * k, 2.4, 0, -.002), (.75, .064 * k, .089 * k, 2.4), (1, .056 * k, .080 * k, 2.4)], 18)
    fins = 7
    for i in range(fins):                      # the mane
        t = .10 + i * .135; q = N0.lerp(N1, t); L_ = (.105 if w else .125) * (1 - abs(i - 3) * .07)
        by = q.y + .070 * (1 - t * .35); bz = q.z + .035
        slab("neck" if i < 6 else "head", "shell2" if not w else "trim", [(by - .012, bz - .030), (by - .010, bz + .030), (by + L_ * .75, bz + .062 + (.0 if w else .03)), (by + L_, bz + .048 + (.0 if w else .055)), (by + L_ * .55, bz + .006)], .011, bevel=.0025, seg=1, plane="yz")
        box("neck" if i < 6 else "head", "glow", (.0135, L_ * .55, .006), (0, by + L_ * .36, bz + .026 + (0 if w else .013)), (22 if w else 32, 0, 0), .001, 1)
    # head: a long wedge, poll to muzzle
    P0, P1 = Vector((0, -.300, 1.075)), Vector((0, -.560, .905)); q = 2.7 if w else 3.2
    disc("head", "frame", (0, -.335, 1.02), (1, 0, 0), .046, .088, 18)
    loft("head", "shell", P0, P1, [(0, .034, .048, q), (.10, .052, .078, q), (.34, .056, .084, q, 0, .004), (.58, .043, .062, q, 0, .003), (.82, .037, .050, q), (.95, .037, .049, q), (1, .029, .040, q)], 22, front=(0, -.55, .84))
    loft("head", "shell2", P0.lerp(P1, .20) + Vector((0, -.043, .066)), P0.lerp(P1, .90) + Vector((0, -.025, .039)), [(0, .006, .008, 2.6), (.18, .026, .016, 2.6), (.65, .019, .013, 2.6), (1, .007, .007, 2.6)], 14, front=(0, -.55, .84))
    loft("head", "frame", (0, -.375, .945), (0, -.548, .862), [(0, .030, .030, 3), (.3, .034, .028, 3), (1, .025, .018, 3)], 14, front=(0, -.4, .9))
    both(lambda s, d: (disc("head", "frame", (.050 * s, -.398, 1.030), (1, 0, 0), .021, .022, 16), disc("head", "glow", (.0545 * s, -.398, 1.030), (1, 0, 0), .0135, .020, 14),
                       disc("head", "steel", (.044 * s, -.345, .985), (1, 0, 0), .031, .022, 18), disc("head", "frame", (.031 * s, -.545, .922), (1, .5, 0), .009, .014, 10),
                       slab("head", "shell", [(0, 0), (.040, .012), (.038, .070), (.012, .115), (-.006, .060)], .014, (.034 * s, -.325, 1.090), (-8, 14 * s, 0), .003, plane="yz"),
                       slab("head", "trim", [(.006, .012), (.030, .018), (.028, .062), (.012, .088)], .018, (.034 * s, -.325, 1.090), (-8, 14 * s, 0), .002, plane="yz")))
    if not w: loft("head", "steel", (0, -.392, 1.095), (0, -.500, 1.235), [(0, .016, .020, 2), (.5, .010, .012, 2), (1, .0012, .0012, 2)], 12)
    # jets on its shoulders, which open to leap
    def jet(s, d):
        d = d[0]; W = "wing" + d; x = .150 * s
        box(W, "frame", (.06, .07, .035), (.125 * s, .02, .72), (0, -20 * s, 0), .006)
        lathe(W, "shell", (x, -.075, .745), (x, .150, .745), [(0, .012), (.08, .034), (.35, .043), (.75, .038), (.92, .031), (1, .030)], 18)
        lathe(W, "trim", (x, .118, .745), (x, .172, .745), [(0, .036), (.5, .035), (1, .029), (1, .023), (.6, .021)], 18)
        disc(W, "glow", (x, .150, .745), (0, 1, 0), .022, .012, 14, .002)
        disc(W, "frame", (x, -.070, .745), (0, 1, 0), .021, .02, 14)
        slab(W, "shell2" if not w else "shell", [(-.05, 0), (.075, .0), (.215, .060), (.250, .115), (.130, .085), (-.005, .036)], .011, (x + .012 * s, 0, .770), (0, 38 * s, 0), .003, plane="yz")
        slab(W, "glow", [(.030, .030), (.145, .068), (.195, .092), (.120, .072), (.022, .038)], .0135, (x + .012 * s, 0, .770), (0, 38 * s, 0), 0, plane="yz")
    both(jet)
    # tail: a chain of blades
    T = [Vector(v) for v in ((0, .31, .69), (0, .385, .665), (0, .425, .585), (0, .435, .49), (0, .425, .39))]
    for i, (a, b) in enumerate(zip(T, T[1:])):
        k = (1, .95, .85, .65)[i]; rod("tail", "frame", a, b, .012 * k, n=8)
        loft("tail", "shell" if i % 2 == 0 else ("trim" if w else "shell2"), a.lerp(b, .08), a.lerp(b, .95), [(0, .018 * k, .020 * k, 2.4), (.3, .030 * k, .030 * k, 2.4), (1, .016 * k, .018 * k, 2.4)], 12)
    return rigged
knight.fine = 1; knight.shot = dict(h=1.2, back=3.3, mid=.5)

# ---------- bishops: Orbiter and Hornet ----------
# Drones that hang in the air. Each is a mitre, with the slot that every chess bishop wears,
# and one great eye. The Orbiter is a satellite; the Hornet keeps a swarm of its own.

def bishop(c):
    w = c == "w"; B = {"root": (None, (0, 0, 0)), "body": ("root", (0, 0, .80)), "eye": ("body", (0, -.150, .800))}
    for s, d in ((1, "L"), (-1, "R")): B["wing" + d] = ("body", (.180 * s, 0, .80) if w else (.075 * s, .120, .930))
    if not w:
        for i in range(6): B["star%d" % i] = ("root", (0, 0, 0))
    rigged = rig(B); lo, hi = .46, 1.315; at = lambda t: lo + (hi - lo) * t
    shape = [(0, .052), (.07, .098), (.20, .152), (.36, .186), (.50, .188), (.64, .163), (.78, .114), (.90, .052), (.97, .016), (1, .006)]
    if w: pod = loft("body", "shell", (0, 0, lo), (0, 0, hi), [(t, r, r, 2) for t, r in shape], 42)
    else:                          # overlapping plates, dark between them
        lathe("body", "frame", (0, 0, lo + .02), (0, 0, 1.02), [(0, .05), (.3, .135), (.6, .165), (.85, .150), (1, .10)], 28, bevel=0)
        def ringed(t0, t1, grow, m="shell"):
            R = lambda t: next(a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]) for a, b in zip(shape, shape[1:]) if a[0] <= t <= b[0]); n = 5
            return loft("body", m, (0, 0, at(t0)), (0, 0, at(t1)), [(0, R(t0) - .012, R(t0) - .012, 2.5)] + [((i + .15) / (n + .15), (R(t0 + (t1 - t0) * i / n)) * (1 + grow * (1 - i / n)), (R(t0 + (t1 - t0) * i / n)) * (1 + grow * (1 - i / n)), 2.5) for i in range(n + 1)], 34, bevel=.003)
        ringed(.02, .17, 0); ringed(.20, .33, 0, "shell2"); ringed(.36, .60, .02); pod = ringed(.615, 1, .06)
    # the slot, and the light in it
    cut(pod, box("body", "frame", (.42, .50, .040), (.052, 0, 1.130), (0, 42, 0), 0))
    loft("body", "glow", (0, 0, .99), (0, 0, 1.262), [(0, .108, .108, 2), (.35, .086, .086, 2), (.7, .044, .044, 2), (1, .010, .010, 2)], 24, bevel=0)
    ball("body", "trim", (0, 0, 1.325), .023, 16)
    lathe("body", "trim", (0, 0, .985), (0, 0, 1.008), [(0, .146), (.3, .160), (.7, .157), (1, .138)], 40, bevel=0)
    # its engine
    lathe("body", "frame", (0, 0, .490), (0, 0, .405), [(0, .080), (.3, .088), (.6, .070), (1, .084)], 26, bevel=0); lathe("body", "steel", (0, 0, .425), (0, 0, .385), [(0, .080), (.8, .093), (1, .088), (.6, .070)], 26, bevel=0)
    disc("body", "glow", (0, 0, .398), (0, 0, 1), .068, .012, 22, 0)
    # the eye turns in its socket
    lathe("body", "frame", (0, -.100, .800), (0, -.190, .800), [(0, .135), (.7, .128), (1, .112)], 32, bevel=0)
    eye("eye", (0, -.198, .800), .098, w, .06)
    if w:
        lathe("body", "shell2", (0, 0, .655), (0, 0, .690), [(0, .168), (.3, .186), (.7, .192), (1, .184)], 40, bevel=0)
        def wing(s, d):            # panels that drink the sun
            W = "wing" + d[0]; disc("body", "trim", (.182 * s, 0, .80), (1, 0, 0), .046, .030, 24); disc("body", "steel", (.196 * s, 0, .80), (1, 0, 0), .026, .022, 18)
            rod(W, "steel", (.185 * s, 0, .80), (.262 * s, 0, .80), .0125, n=12); box(W, "trim", (.022, .030, .10), (.258 * s, 0, .80), bevel=.004)
            box(W, "shell", (.190, .016, .400), (.360 * s, 0, .80), bevel=.004); box(W, "frame", (.176, .020, .386), (.360 * s, 0, .80), bevel=.002, seg=1)
            for i in range(2):
                for k in range(5): box(W, "cell", (.080, .0245, .070), ((.360 + (i - .5) * .087) * s, 0, .80 + (k - 2) * .0765), bevel=.0015, seg=1)
            for q in (-1, 1): box(W, "trim", (.200, .024, .010), (.360 * s, 0, .80 + .203 * q), bevel=.003, seg=1); ball(W, "glow", (.452 * s, 0, .80 + .206 * q), .010, 10)
        both(wing)
        for i in range(3):         # small thrusters round its foot
            a = math.radians(60 + i * 120); x, y = math.sin(a) * .152, -math.cos(a) * .152
            box("body", "frame", (.026, .026, .05), (x * .82, y * .82, .575), (0, 0, math.degrees(a)), .004); lathe("body", "trim", (x, y, .600), (x, y, .505), [(0, .012), (.15, .024), (.6, .024), (.7, .019), (1, .028)], 18, bevel=0); disc("body", "glow", (x, y, .508), (0, 0, 1), .021, .006, 14, 0)
        for q in (-1, 1): slab("body", "shell2", [(.155, .955), (.196, .900), (.196, .760), (.160, .720)], .014, (.045 * q, 0, 0), bevel=.003, plane="yz")       # cooling fins
        both(lambda s, d: hose("body", "steel", [(.105 * s, .035, 1.055), (.140 * s, .050, 1.13), (.150 * s, .060, 1.235)], .0042, 6, 4))
    else:
        for i in range(6):         # smaller eyes about the great one
            a = math.radians(i * 60 + 30); q = (math.sin(a) * .134, -.150, .800 + math.cos(a) * .134); disc("eye", "trim", q, (0, 1, 0), .021, .034, 14, 0); ball("eye", "glow", (q[0], -.166, q[2]), .0135, 10, (1, .6, 1))
        both(lambda s, d: slab("body", "shell2", [(.02 * s, .945), (.150 * s, 1.010), (.165 * s, .960), (.03 * s, .905)][::s], .05, (0, -.165, 0), (-14, 0, 0), .006))
        def wing(s, d):            # four blades, that hum
            W = "wing" + d[0]; ball(W, "trim", (.085 * s, .135, .930), .030, 14)
            for k, (up, back, long) in enumerate(((34, 20, .37), (2, 34, .29))):
                pts = [(0, -.012), (long * .30, .032), (long * .72, .046), (long, .012), (long * .80, -.022), (long * .35, -.030)]
                slab(W, "shell" if k else "shell2", [(x * s, z) for x, z in pts][::s], .011, (.085 * s, .140, .930), (0, -up * s, back * s), .002, 1, about="origin", edge=.12)
                slab(W, "trim", [(0, -.004), (long * .72, .012), (long * .72, .004), (0, -.012)] if s > 0 else [(0, -.012), (-long * .72, .004), (-long * .72, .012), (0, -.004)], .024, (.085 * s, .140, .930), (0, -up * s, back * s), 0, about="origin")
        both(wing)
        both(lambda s, d: hose("body", "trim", [(.040 * s, -.110, 1.085), (.075 * s, -.190, 1.190), (.085 * s, -.255, 1.205)], .0065, 7, 4)); both(lambda s, d: ball("body", "glow", (.085 * s, -.258, 1.205), .012, 8))
        loft("body", "steel", (0, 0, .385), (0, 0, .270), [(0, .030, .030, 2), (.4, .020, .020, 2), (1, .001, .001, 2)], 14)               # a sting
        for i in range(6):         # its swarm
            st = "star%d" % i; loft(st, "shell", (0, .052, 0), (0, -.040, 0), [(0, .003, .003, 2), (.3, .021, .021, 2.2), (.7, .030, .029, 2.4), (1, .020, .019, 2.2)], 14, front=(0, 0, 1)); lathe(st, "trim", (0, .012, 0), (0, .002, 0), [(0, .024), (.5, .029), (1, .026)], 14, bevel=0)
            disc(st, "frame", (0, -.038, 0), (0, 1, 0), .021, .010, 14, 0); ball(st, "glow", (0, -.042, 0), .0155, 10, (1, .7, 1))
            both(lambda s, d: slab(st, "shell2", [(.012 * s, .000), (.040 * s, .012), (.074 * s, .004), (.040 * s, -.010)][::s], .004, (0, .004, .018), (0, -22 * s, 12 * s), 0, plane="xz", about="origin"))
    return rigged
bishop.fine = 1; bishop.issue = "-2"; bishop.shot = dict(h=1.4, back=3.7, mid=.56)

def petal(bone, mat, az, half, line, thick):
    """a long plate of a bell: line is (radius, height) up it, az the way it faces"""
    bm = bmesh.new(); grid = []; nu = 4; P = lambda rr, a, z: Vector((math.sin(a) * rr, -math.cos(a) * rr, z)); a0 = math.radians(az); h = math.radians(half)
    for k in (0, 1): grid.append([[bm.verts.new(P(rr - k * thick, a0 + h * (2 * i / nu - 1), z)) for i in range(nu + 1)] for rr, z in line])
    A, B = grid; m = len(line) - 1
    for j in range(m):
        for i in range(nu): bm.faces.new((A[j][i], A[j][i + 1], A[j + 1][i + 1], A[j + 1][i])); bm.faces.new((B[j][i], B[j + 1][i], B[j + 1][i + 1], B[j][i + 1]))
        bm.faces.new((A[j][0], A[j + 1][0], B[j + 1][0], B[j][0])); bm.faces.new((A[j][nu], B[j][nu], B[j + 1][nu], A[j + 1][nu]))
    for i in range(nu): bm.faces.new((A[0][i], B[0][i], B[0][i + 1], A[0][i + 1])); bm.faces.new((A[m][i], A[m][i + 1], B[m][i + 1], B[m][i]))
    return done(bm, "petal", mat, bone, .003, 1, 40)

# ---------- rooks: Titan and Juggernaut ----------

def rook(c):
    """a castle on treads: a hull, and a tower that turns on it"""
    w = c == "w"
    B = {"root": (None, (0, 0, 0)), "hull": ("root", (0, 0, .20)), "tower": ("hull", (0, 0, .40)), "crown": ("tower", (0, 0, .92))}
    for s, d in ((1, "L"), (-1, "R")):
        B["tread" + d] = ("root", (.262 * s, 0, .10)); B["gun" + d] = ("tower", (.292 * s, .02, .640)); B["ram" + d] = ("gun" + d, (.318 * s, -.06, .640))
        for i in range(4): B["wh%s%d" % (d, i)] = ("tread" + d, (.262 * s, (i - 1.5) * .132, .092))
    rigged = rig(B)
    def tread(s, d):
        d = d[0]; T = "tread" + d; x = .262 * s; h, l = .092, .200; pts = []
        for i in range(9): a = math.pi * i / 8 - math.pi / 2; pts.append((l + math.cos(a) * h * .95, .100 + math.sin(a) * h))
        for i in range(9): a = math.pi * i / 8 + math.pi / 2; pts.append((-l + math.cos(a) * h * .95, .100 + math.sin(a) * h))
        slab(T, "frame", pts, .118, (x, 0, 0), bevel=.007, plane="yz")
        for i in range(11):
            y = (i - 5) * .040
            for z in (.008, .192): box(T, "steel", (.134, .021, .016), (x, y, z), bevel=.004, seg=1)
        for q in (-1, 1):
            for k in range(1, 6):
                a = math.pi * k / 6; box(T, "steel", (.134, .021, .016), (x, q * (l + math.sin(a) * h * .95), .100 + math.cos(a) * h), (-q * math.degrees(a), 0, 0), .004, 1)
        for i in range(4):
            n = "wh%s%d" % (d, i); y = (i - 1.5) * .132
            lathe(n, "shell2", (x + .050 * s, y, .092), (x + .074 * s, y, .092), [(0, .061), (.8, .059), (1, .052), (.8, .043), (.8, .01)], 22, bevel=0); disc(n, "trim", (x + .070 * s, y, .092), (1, 0, 0), .020, .016, 14, .002)
            for k in range(5): a = 2 * math.pi * k / 5; ball(n, "steel", (x + .071 * s, y + math.sin(a) * .034, .092 + math.cos(a) * .034), .0062, 6)
        # a heavy guard over it, edged with metal
        slab(T, "shell", [(-.300, .176), (-.300, .212), (-.250, .250), (.250, .250), (.300, .212), (.300, .176), (.235, .212), (-.235, .212)], .142, (x, 0, 0), bevel=.006, plane="yz")
        slab(T, "trim", [(-.252, .247), (.252, .247), (.245, .259), (-.245, .259)], .150, (x, 0, 0), bevel=.003, plane="yz")
        for y in (-.150, 0, .150): ball(T, "steel", (x + .072 * s, y, .232), .008, 6)
        box(T, "glow", (.080, .012, .016), (x, -.281, .234), (-38, 0, 0), .002, 1); box(T, "glow", (.050, .012, .012), (x, .281, .234), (38, 0, 0), .002, 1)
    both(tread)
    # the hull between them
    loft("hull", "shell", (0, 0, .055), (0, 0, .215), [(0, .150, .215, 5), (.35, .185, .285, 5), (1, .185, .275, 5)], 28)
    loft("hull", "shell", (0, 0, .235), (0, 0, .375), [(0, .185, .270, 4.5), (.18, .285, .272, 4.5), (.55, .280, .262, 4.5), (1, .228, .222, 4)], 32)
    loft("hull", "trim", (0, 0, .352), (0, 0, .384), [(0, .238, .232, 4), (.4, .240, .234, 4), (1, .220, .214, 4)], 32)
    if w:
        slab("hull", "shell2", [(-.120, .235), (.120, .235), (.150, .130), (.090, .070), (-.090, .070), (-.150, .130)], .035, (0, -.283, 0), (6, 0, 0), .009)
        disc("hull", "trim", (0, -.303, .152), (0, 1, 0), .048, .022, 26); disc("hull", "glow", (0, -.310, .152), (0, 1, 0), .032, .020, 22)
        both(lambda s, d: (disc("hull", "trim", (.112 * s, -.300, .190), (0, 1, 0), .021, .02, 16), disc("hull", "glow", (.112 * s, -.306, .190), (0, 1, 0), .014, .02, 14)))
    else:                          # a plough, with teeth
        slab("hull", "shell2", [(-.205, .250), (.205, .250), (.190, .060), (0, .036), (-.190, .060)], .030, (0, -.318, 0), (-14, 0, 0), .007)
        slab("hull", "trim", [(-.208, .262), (.208, .262), (.208, .244), (-.208, .244)], .042, (0, -.343, 0), (-14, 0, 0), .004)
        for i in range(5): x = (i - 2) * .080; loft("hull", "steel", (x, -.300, .100), (x, -.350, .022), [(0, .026, .016, 3), (.4, .024, .015, 3), (1, .003, .003, 2)], 10)
        both(lambda s, d: rod("hull", "steel", (.10 * s, -.24, .16), (.11 * s, -.315, .150), .017, n=10))
    for i in range(4): box("hull", "frame", (.24, .018, .016), (0, .270, .150 + i * .030), (-20, 0, 0), .003, 1)
    both(lambda s, d: (lathe("hull", "steel", (.150 * s, .262, .300), (.165 * s, .325, .400), [(0, .026), (.65, .026), (.68, .032), (1, .032), (1, .023), (.8, .02)], 16), disc("hull", "glow", (.163 * s, .317, .388), (.015 * s, .063, .100), .021, .008, 12, 0)))
    # the ring it turns on
    lathe("hull", "steel", (0, 0, .378), (0, 0, .402), [(0, .200), (.5, .206), (1, .200)], 34)
    # the tower: spreading foot, narrow waist, wide top, like the piece in every chess set
    q = 2.5 if w else 5.5; k = 1.0 if w else .93
    loft("tower", "trim", (0, 0, .396), (0, 0, .432), [(0, .222 * k, .222 * k, q), (.35, .236 * k, .236 * k, q), (.8, .232 * k, .232 * k, q), (1, .214 * k, .214 * k, q)], 34)
    loft("tower", "shell", (0, 0, .428), (0, 0, .865), [(0, .216 * k, .216 * k, q), (.10, .204 * k, .204 * k, q), (.32, .184 * k, .184 * k, q), (.62, .178 * k, .178 * k, q), (.86, .194 * k, .194 * k, q), (1, .220 * k, .220 * k, q)], 36)
    f = -.183 * k if w else -.176 * k
    loft("tower", "trim", (0, 0, .855), (0, 0, .915), [(0, .216 * k, .216 * k, q), (.25, .250 * k, .250 * k, q), (.8, .252 * k, .252 * k, q), (1, .240 * k, .240 * k, q)], 36)
    # its gate, with the fire of its engine behind the bars
    slab("tower", "trim", [(-.079, .444), (.079, .444), (.079, .575), (.050, .625), (0, .646), (-.050, .625), (-.079, .575)], .050, (0, f - .008, 0), (0, 0, 0), .009)
    slab("tower", "glow", [(-.056, .458), (.056, .458), (.056, .570), (.034, .605), (0, .620), (-.034, .605), (-.056, .570)], .040, (0, f - .018, 0), bevel=.001)
    for i in range(3): box("tower", "steel", (.011, .014, .165), (-.032 + i * .032, f - .041, .536), bevel=.002, seg=1)
    for z in (.500, .560): box("tower", "steel", (.124, .012, .011), (0, f - .043, z), bevel=.002, seg=1)
    # a watchful slit above it
    slab("tower", "frame", [(-.118, .712), (.118, .712), (.128, .800), (-.128, .800)], .060, (0, f, 0), (0, 0, 0), .010)
    slab("tower", "glass", [(-.103, .726), (.103, .726), (.110, .786), (-.110, .786)], .050, (0, f - .010, 0), (0, 0, 0), .004)
    if w:
        box("tower", "glow", (.150, .020, .018), (0, f - .028, .757), bevel=.003, seg=1)
        both(lambda s, d: disc("tower", "trim", (.128 * s, f - .012, .757), (0, 1, 0), .014, .05, 12))
    else:
        both(lambda s, d: (box("tower", "glow", (.066, .020, .019), (.050 * s, f - .028, .752), (0, -15 * s, 0), .003, 1),
            slab("tower", "shell2", [(.004, .790), (.140, .838), (.134, .796), (.004, .756)] if s > 0 else [(-.004, .756), (-.134, .796), (-.140, .838), (-.004, .790)], .050, (0, f - .034, 0), (0, 0, 0), .006)))      # a scowl
    # buttresses up its corners
    for a in (45, 135, 225, 315):
        r_ = math.radians(a); x, y = math.sin(r_), -math.cos(r_); R0 = (.236 if w else .270) * k; R1 = (.188 if w else .226) * k
        rod("tower", "steel" if w else "trim", (x * R0, y * R0, .430), (x * R1, y * R1, .600), .017, n=10); rod("tower", "steel" if w else "trim", (x * R1, y * R1, .600), (x * (R0 - .004), y * (R0 - .004), .860), .015, n=10)
    # and lamps behind arrow slits, at its sides and its back
    for a in (90, 180, 270):
        r_ = math.radians(a); x, y = math.sin(r_), -math.cos(r_); R = (.178 if w else .172) * k
        for z, h in (((.790, .070),) if a != 180 else ((.545, .110), (.760, .090))):
            box("tower", "trim", (.052, .040, h + .036), (x * R, y * R, z), (0, 0, a), .008); box("tower", "frame", (.034, .040, h + .018), (x * (R + .006), y * (R + .006), z), (0, 0, a), .004, 1)
            box("tower", "glow", (.014, .040, h), (x * (R + .010), y * (R + .010), z), (0, 0, a), .002, 1)
    # the battlements
    lathe("crown", "frame", (0, 0, .905), (0, 0, .935), [(0, .205 * k), (1, .200 * k)], 30)
    n = 8
    for i in range(n):
        a = 360 * i / n + (0 if w else 0); r_ = math.radians(a); R0 = .212 if w else (.206 if i % 2 == 0 else .262)
        x, y = math.sin(r_) * R0, -math.cos(r_) * R0
        if w:
            box("crown", "shell", (.106, .052, .128), (x, y, .968), (0, 0, a), .011); box("crown", "trim", (.112, .058, .018), (x, y, 1.034), (0, 0, a), .005)
            box("crown", "glow", (.012, .010, .050), (x * 1.128, y * 1.128, .966), (0, 0, a), .002, 1)
        else:
            box("crown", "shell", (.100 if i % 2 == 0 else .078, .056, .120), (x, y, .966), (0, 0, a), .008); box("crown", "trim", (.106 if i % 2 == 0 else .084, .062, .018), (x, y, 1.028), (0, 0, a), .004)
            if i % 2: loft("crown", "trim", (x, y, 1.030), (x * 1.09, y * 1.09, 1.150), [(0, .024, .024, 2.6), (.3, .020, .020, 2.4), (1, .002, .002, 2)], 10)
    loft("crown", "shell", (0, 0, .925), (0, 0, 1.010), [(0, .150, .150, 2.2), (.35, .146, .146, 2.2), (.75, .105, .105, 2.2), (1, .050, .050, 2)], 28)      # a hatch in the roof
    for i in range(6): a = math.radians(i * 60 + 30); ball("crown", "trim", (math.sin(a) * .134, -math.cos(a) * .134, .966), .010, 8)
    if w: lathe("crown", "trim", (0, 0, 1.000), (0, 0, 1.030), [(0, .046), (.5, .052), (1, .040)], 22); ball("crown", "glow", (0, 0, 1.034), .032, 16, (1, 1, .9))
    else:
        lathe("crown", "steel", (0, 0, 1.000), (0, 0, 1.090), [(0, .052), (.6, .050), (.65, .060), (1, .062), (1, .048), (.8, .044)], 22); disc("crown", "glow", (0, 0, 1.072), (0, 0, 1), .046, .012, 20, 0)
    # what it carries on either side
    def limb(s, d):
        d = d[0]; G, R = "gun" + d, "ram" + d; X = .318 * s; Z = .640
        disc(G, "frame", (.215 * s, .02, Z), (1, 0, 0), .062, .10, 22); disc(G, "trim", (.246 * s, .02, Z), (1, 0, 0), .070, .020, 24)
        if w:                      # a siege cannon
            loft(G, "shell", (X, .165, Z), (X, -.120, Z), [(0, .050, .052, 3), (.10, .078, .080, 3), (.55, .084, .088, 3), (.9, .074, .078, 3), (1, .062, .064, 3)], 22, front=(0, 0, 1))
            loft(G, "trim", (X, -.090, Z), (X, -.126, Z), [(0, .079, .083, 3), (.6, .079, .083, 3), (1, .066, .068, 3)], 22, front=(0, 0, 1))
            box(G, "shell2", (.050, .180, .026), (X, .030, Z + .086), bevel=.007); box(G, "glow", (.012, .120, .008), (X, .030, Z + .101), bevel=.002, seg=1)
            disc(G, "trim", (X + .084 * s, .02, Z), (1, 0, 0), .034, .018, 20); disc(G, "glow", (X + .090 * s, .02, Z), (1, 0, 0), .018, .016, 16)
            lathe(R, "steel", (X, -.06, Z), (X, -.400, Z), [(0, .044), (.55, .042), (.58, .050), (.66, .050), (.69, .042), (.80, .042), (.83, .058), (.97, .060), (1, .053), (1, .036), (.86, .032)], 26, bevel=0)
            for i in range(3): lathe(R, "trim", (X, -.170 - i * .034, Z), (X, -.184 - i * .034, Z), [(0, .043), (.5, .051), (1, .043)], 20, bevel=0)
            disc(R, "glow", (X, -.355, Z), (0, 1, 0), .034, .012, 18, 0)
        else:                      # a fist on a piston
            loft(G, "shell", (X, .235, Z), (X, -.075, Z), [(0, .052, .054, 4), (.08, .078, .080, 4), (.88, .080, .082, 4), (1, .068, .070, 4)], 20, front=(0, 0, 1))
            for y in (.170, .060, -.050): loft(G, "trim", (X, y + .012, Z), (X, y - .012, Z), [(0, .083, .085, 4), (1, .083, .085, 4)], 20, front=(0, 0, 1))
            box(G, "glow", (.010, .080, .030), (X + .082 * s, .115, Z), bevel=.002, seg=1); box(G, "glow", (.010, .070, .030), (X + .082 * s, .005, Z), bevel=.002, seg=1)
            both(lambda t, _: rod(G, "steel", (X + t * .040, .16, Z + .086), (X + t * .040, -.06, Z + .086), .013, n=10))
            rod(R, "steel", (X, .130, Z), (X, -.170, Z), .042, n=18); rod(R, "trim", (X, -.150, Z), (X, -.185, Z), .058, n=20)
            loft(R, "shell", (X, -.175, Z), (X, -.365, Z), [(0, .066, .070, 4), (.18, .094, .098, 4.4), (.75, .096, .100, 4.4), (1, .084, .086, 4)], 24, front=(0, 0, 1))
            for i in range(4): box(R, "shell2", (.036, .050, .100), (X - .063 + i * .042, -.372, Z + .022), bevel=.011); box(R, "trim", (.030, .026, .030), (X - .063 + i * .042, -.396, Z + .026), bevel=.007)
            box(R, "shell2", (.105, .050, .042), (X - .014 * s, -.368, Z - .062), (0, 8 * s, 0), .012)                        # the thumb, folded under
            box(R, "glow", (.070, .100, .010), (X, -.270, Z + .100), bevel=.002, seg=1)
    both(limb)
    return rigged
rook.fine = 1; rook.issue = "-2"; rook.shot = dict(h=1.2, back=3.6, mid=.5)

# ---------- queens: Valkyrie and Hexa, who are part human ----------

def queen(c):
    w = c == "w"; arm_, old = human("maria")
    hips, sp, sp1, sp2, neck, head = (H + n for n in ("Hips", "Spine", "Spine1", "Spine2", "Neck", "Head"))
    face = next(o for o in old if o.name.startswith("Maria_J"))
    for o in old:
        if o is not face: bpy.data.objects.remove(o)
    J = lambda n: arm_.matrix_world @ arm_.data.bones[H + n].head_local
    keep_head(face, arm_, w)
    hz, nz = J("Hips"), J("Neck"); hd = J("Head"); k = hz.z / .956
    both(lambda s, d: slim_leg(s, d, J)); both(lambda s, d: slim_arm(s, d, J, w))
    S0, S1, S2 = J("Spine"), J("Spine1"), J("Spine2")
    cy = lambda z: hz.y + (nz.y - hz.y) * max(0, min(1, (z - hz.z) / (nz.z - hz.z)))
    up = lambda t: hz.z + (nz.z - hz.z) * t                # 0 at the hips, 1 at the neck
    P = lambda t, dy=0: (0, cy(up(t)) + dy, up(t))
    # waist and chest: one smooth breastplate, like a cuirass
    loft(hips, "frame", P(-.16), P(.12), [(0, .070, .070, 2.3), (.4, .118, .092, 2.4), (1, .092, .074, 2.4)], 24)
    for i, t in enumerate((.14, .215, .29)): lathe((sp, sp, sp1)[i], "frame", P(t - .035), P(t + .035), [(0, .068), (.25, .079), (.75, .079), (1, .068)], 22)
    loft(sp1, "shell", P(.31), P(.47), [(0, .078, .066, 2.4), (.15, .087, .074, 2.4), (1, .104, .086, 2.4)], 26)
    loft(sp2, "shell", P(.46), P(.965, .0), [(0, .102, .085, 2.4), (.10, .112, .094, 2.4), (.45, .134, .112, 2.4, 0, -.010), (.72, .134, .100, 2.5), (.92, .088, .070, 2.4), (1, .060, .054, 2.2)], 30)
    yf = cy(up(.70))
    slab(sp2, "shell2", [(-.046, up(.86)), (.046, up(.86)), (.060, up(.70)), (.022, up(.50)), (0, up(.45)), (-.022, up(.50)), (-.060, up(.70))], .020, (0, yf - .112, 0), (0, 0, 0), .006)
    disc(sp2, "trim", (0, yf - .122, up(.70)), (0, 1, 0), .036, .020, 24); disc(sp2, "glow", (0, yf - .127, up(.70)), (0, 1, 0), .024, .020, 20)
    both(lambda s, d: (slab(sp2, "trim", [(.060 * s, up(.68)), (.120 * s, up(.80)), (.126 * s, up(.75)), (.066 * s, up(.61))], .012, (0, yf - .100, 0), (0, 0, 14 * s), .003),
                       hose(sp2, "glow", [(.030 * s, yf - .112, up(.62)), (.070 * s, yf - .096, up(.52)), (.086 * s, yf - .045, up(.42))], .0035, 6, 4)))
    lathe(sp2, "trim", (0, nz.y + .002, nz.z - .030), (0, nz.y - .004, nz.z + .028), [(0, .078), (.35, .066), (.7, .056), (1, .060), (1, .052)], 26)       # a high collar
    # back: a pair of folded thrusters, like wings at rest
    def wing(s, d):
        yb = nz.y + .085; z = up(.78)
        box(sp2, "frame", (.05, .05, .13), (.052 * s, yb, z), bevel=.010)
        lathe(sp2, "shell", (.070 * s, yb + .045, z + .10), (.092 * s, yb + .065, z - .16), [(0, .010), (.12, .030), (.5, .037), (.88, .028), (1, .026)], 18); disc(sp2, "glow", (.0925 * s, yb + .066, z - .163), (.02 * s, .02, -.26), .019, .008, 14, .001)
        for i in range(3):         # three swept blades, folded together
            L_ = (.36, .29, .22)[i]
            slab(sp2, ("shell", "shell2", "trim")[i], [(-.020, 0), (.022, .004), (.050, L_ * .40), (.062, L_ * .80), (.052, L_), (.024, L_ * .78), (-.004, L_ * .40)], .009, (.078 * s, yb + .050 + i * .006, z + .01 - i * .045), (-14 - i * 16, (16 + i * 13) * s, 0), .003, plane="yz", about="origin")
    both(wing)
    # a long skirt of plates, open at the front over armoured legs
    for i in range(9):
        a = -180 + 40 * i + 20; fr = abs(a) < 45
        top, bot = hz.z + .035, hz.z - (.34 if fr else .52) * k
        out = 1.0 if not fr else .92
        petal(hips, "shell2" if i % 2 == (0 if w else 1) else "shell", a, 17.5, [(.232 * out, bot), (.205 * out, bot + (top - bot) * .35), (.158, bot + (top - bot) * .78), (.118, top)], .010) if abs(a) > 25 else None
        if abs(a) > 25: petal(hips, "trim", a, 17.2, [(.2345 * out, bot - .002), (.231 * out, bot + .014)], .014)
    slab(hips, "shell", [(-.050, hz.z + .03), (.050, hz.z + .03), (.044, hz.z - .16), (.0, hz.z - .30), (-.044, hz.z - .16)], .012, (0, hz.y - .132, 0), (7, 0, 0), .004); slab(hips, "trim", [(-.012, hz.z + .0), (.012, hz.z + .0), (.010, hz.z - .16), (0, hz.z - .235), (-.010, hz.z - .16)], .016, (0, hz.y - .134, 0), (7, 0, 0), .003)
    lathe(hips, "trim", (0, hz.y, hz.z + .018), (0, hz.y, hz.z + .060), [(0, .124), (.3, .128), (.7, .118), (1, .102)], 28)
    # the machine half of her face, and a coronet
    c0 = Vector((0, hd.y - .010, hd.z + .095))
    F = lambda *a, **q: plate(head, *a, **q)
    e = hd + Vector((-.0315, -.0875, .0565))                   # where her right eye was
    disc(head, "frame", e + Vector((0, .003, 0)), (-.28, -1, .02), .0185, .010, 20, .002); disc(head, "trim", e + Vector((0, .001, 0)), (-.28, -1, .02), .0165, .010, 20, .001); disc(head, "glow", e + Vector((0, -.002, 0)), (-.28, -1, .02), .0095, .010, 16, .001)
    disc(head, "trim", c0 + Vector((-.082, .012, -.036)), (1, 0, 0), .024, .014, 20); disc(head, "glow", c0 + Vector((-.088, .012, -.036)), (1, 0, 0), .011, .012, 14)
    hose(head, "trim", [hd + Vector(v) for v in ((-.080, -.004, .040), (-.082, -.028, .012), (-.066, -.052, -.020))], .0042, 6, 4)
    disc(head, "trim", c0 + Vector((.083, .012, -.036)), (1, 0, 0), .018, .010, 18)
    for i in range(7):
        a = math.radians((i - 3) * 25); hgt = (.115, .080, .062, .046)[abs(i - 3)]; r = .0985; x, y = math.sin(a) * r * .90, -math.cos(a) * r * 1.02
        slab(head, "trim", [(-.012, 0), (.012, 0), (.0085, hgt * .5), (0, hgt), (-.0085, hgt * .5)], .008, c0 + Vector((x, y + .010, .062)), (10, 0, math.degrees(a)), .002)
        if i in (3,): ball(head, "glow", c0 + Vector((x, y + .002, .092)), .009, 10)
    F("trim", c0 + Vector((0, .010, .060)), (.0905, .1025, .30), (-100, 100), (-3.0, 2.2), .008, p=2.05, nu=20, nv=2)
    return arm_
queen.shot = dict(h=1.95, back=4.6, mid=.5)

def keep_head(face, arm_, w):
    """from the Seraph's model: only her head and hair, painted anew"""
    names = {g.index: g.name for g in face.vertex_groups}; me = face.data
    good = set()
    for v in me.vertices:
        g = max(v.groups, key=lambda g: g.weight, default=None)
        if g and (names[g.group].endswith(":Head") or names[g.group].endswith(":Neck") or "Eye" in names[g.group] or "HeadTop" in names[g.group]): good.add(v.index)
    m = face.matrix_world.copy(); nk = (arm_.matrix_world @ arm_.data.bones[H + "Neck"].head_local)
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.index not in good or (m @ v.co).z < nk.z - .012], context="VERTS"); bm.to_mesh(me); bm.free()
    for md in list(face.modifiers): face.modifiers.remove(md)
    face.parent = None; face.matrix_world = m; bpy.context.view_layer.update()
    me.transform(face.matrix_world); face.matrix_world = Matrix.Identity(4)
    print("HEAD", len(me.polygons), [u.name for u in me.uv_layers])
    me.uv_layers[0].name = "old"
    for g in list(face.vertex_groups):
        if g.name not in (H + "Head", H + "Neck"): face.vertex_groups.remove(g)
    hi = face.vertex_groups[H + "Head"]
    for v in me.vertices:
        if not v.groups: hi.add([v.index], 1, "REPLACE")
    tex = next(n.image for n in me.materials[0].node_tree.nodes if n.type == "TEX_IMAGE" and any(l.to_socket.name == "Base Color" for l in n.outputs[0].links))
    # hair, face and collar are separate pieces: the biggest is her face
    hd = arm_.matrix_world @ arm_.data.bones[H + "Head"].head_local; bm = bmesh.new(); bm.from_mesh(me); seen, hair, gone = set(), set(), []
    for v in bm.verts:
        if v in seen: continue
        st, comp = [v], []; seen.add(v)
        while st:
            u = st.pop(); comp.append(u)
            for ed in u.link_edges:
                o = ed.other_vert(u)
                if o not in seen: seen.add(o); st.append(o)
        lo, hi_ = min(u.co.z for u in comp) - hd.z, max(u.co.z for u in comp) - hd.z
        if len(comp) > 500 or len(comp) == 53 or (len(comp) == 16 and lo > .03): continue         # face, ears, eyes
        if len(comp) < 30 and lo < -.03: gone += comp; continue                                   # the collar
        hair.update(f for u in comp for f in u.link_faces)
    for f in bm.faces: f.material_index = 1 if f in hair else 0
    bmesh.ops.delete(bm, geom=gone, context="VERTS"); bm.to_mesh(me)
    # metal, fitted to the right half of her face
    half = [f for f in bm.faces if f.material_index]; bmesh.ops.delete(bm, geom=half, context="FACES")
    for at, no in (((-.011, 0, 0), (-1, 0, -.10)), ((0, .012, 0), (0, -1, 0)), ((0, 0, -.052), (0, .25, 1)), ((0, 0, .110), (0, 0, -1))):
        n = Vector(no).normalized(); bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-5, plane_co=hd + Vector(at), plane_no=n, clear_inner=True)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.x > hd.x - .008], context="VERTS")
    for v in bm.verts: v.co += v.normal * .0045
    for f in bm.faces: f.material_index = 0
    pm = bpy.data.meshes.new("mask"); bm.to_mesh(pm); bm.free(); mask = bpy.data.objects.new("mask", pm); bpy.context.scene.collection.objects.link(mask); pm.materials.append(mats["steel" if w else "shell2"])
    for p in pm.polygons: p.use_smooth = True
    so = mask.modifiers.new("s", "SOLIDIFY"); so.thickness = .0045; so.offset = -1
    mask.vertex_groups.new(name=H + "Head").add(range(len(pm.vertices)), 1, "REPLACE"); parts.append(mask)
    def dye(node, L, mix, math_, base, pos):                   # platinum for the Order; near-black, with a trace of red, for the Legion
        g = node("RGBToBW"); L.new(base, g.inputs[0]); v = math_("MULTIPLY", math_("POWER", g.outputs[0], 1.6), 1.05 if w else .075)
        return mix(1.0, mix(0.0, v, 0.0), (.90, .94, 1.0) if w else (1.0, .50, .46), "MULTIPLY")
    paint("skin", (.8, .6, .5), .5, 0, worn=0, dirt=.15, vary=0, image=tex); paint("hair", (.8, .6, .5), .42, 0, worn=0, dirt=.5, vary=0, image=tex, tint=dye)
    which = [p.material_index for p in me.polygons]; me.materials.clear(); me.materials.append(mats["skin"]); me.materials.append(mats["hair"])
    for p, i in zip(me.polygons, which): p.use_smooth = True; p.material_index = i
    parts.append(face)

def slim_leg(s, side, J):
    a, b, e, t = (J(side + n) for n in ("UpLeg", "Leg", "Foot", "ToeBase")); U, L, F, T = (H + side + n for n in ("UpLeg", "Leg", "Foot", "ToeBase"))
    ball(U, "frame", a, .056, 16); rod(U, "frame", a, b, .030)
    loft(U, "shell", a.lerp(b, .06), a.lerp(b, .84), [(0, .058, .064, 2.3), (.12, .069, .076, 2.3), (.6, .056, .062, 2.3), (.95, .044, .049, 2.3), (1, .040, .045, 2.3)], 22)
    disc(L, "frame", b, (1, 0, 0), .038, .092, 18); disc(L, "trim", b, (1, 0, 0), .022, .102, 14); plate(L, "trim", b + Vector((0, -.004, .006)), (.050, .060, .075), (-60, 60), (-50, 62), .010, p=2.1, nu=9, nv=6)
    rod(L, "frame", b, e, .024)
    loft(L, "shell", b.lerp(e, .13), b.lerp(e, .90), [(0, .040, .046, 2.3), (.10, .047, .054, 2.3), (.35, .049, .060, 2.3, 0, .010), (.9, .032, .036, 2.3), (1, .029, .033, 2.3)], 22)
    disc(F, "frame", e, (1, 0, 0), .026, .062, 14); rod(F, "frame", e, (e.x, e.y + .012, e.z * .35), .024, .030)
    loft(F, "shell2", (e.x, e.y + .040, e.z * .55), (t.x, t.y + .012, .030), [(0, .026, .030, 2.4), (.2, .036, .046, 2.4), (1, .040, .027, 2.6)], 18, front=(0, 0, 1))
    loft(F, "frame", (e.x, e.y + .042, .0), (e.x, e.y + .036, e.z * .5), [(0, .020, .022, 2.6), (1, .026, .028, 2.4)], 14); box(F, "trim", (.066, abs(t.y - e.y) + .02, .012), ((e.x + t.x) / 2, (e.y + t.y) / 2 + .01, .020), bevel=.003)
    loft(T, "shell2", (t.x, t.y + .008, .029), (t.x, t.y - .082, .016), [(0, .040, .026, 2.6), (.6, .036, .019, 2.4), (1, .016, .009, 2.2)], 18, front=(0, 0, 1)); box(T, "trim", (.070, .070, .010), (t.x, t.y - .030, .006), bevel=.003)

def slim_arm(s, side, J, w):
    a, b, h = (J(side + n) for n in ("Arm", "ForeArm", "Hand")); A, F, D = (H + side + n for n in ("Arm", "ForeArm", "Hand")); V = Vector; X = V((s, 0, 0)); fz = (0, 0, 1)
    ball(A, "frame", a, .040, 16); rod(A, "frame", a, b, .020)
    plate(A, "shell", a + V((.012 * s, 0, .0)), (.072, .076, .070), (0, 360), (-6, 90), .011, rot=(0, 20 * s, 0), nu=24, nv=8); plate(A, "trim", a + V((.012 * s, 0, .0)), (.0735, .0775, .0715), (0, 360), (-6, 5), .012, rot=(0, 20 * s, 0), nu=24, nv=2)
    slab(A, "shell2" if w else "trim", [(-.02, 0), (.05, .012), (.10, .066), (.035, .046), (-.012, .03)], .014, a + V((.012 * s, 0, .058)), (0, 0, 0 if s > 0 else 180), .004)
    loft(A, "shell", a.lerp(b, .30), a.lerp(b, .84), [(0, .032, .034, 2.3), (.2, .037, .039, 2.3), (.8, .033, .035, 2.3), (1, .028, .030, 2.3)], 20, front=fz)
    disc(F, "frame", b, fz, .030, .068, 16); disc(F, "trim", b, fz, .017, .076, 12); rod(F, "frame", b, h, .019)
    if s > 0:
        loft(F, "shell", b.lerp(h, .16), b.lerp(h, .92), [(0, .030, .032, 2.3), (.2, .038, .040, 2.3), (1, .028, .029, 2.3)], 20, front=fz); lathe(F, "trim", b.lerp(h, .88), b.lerp(h, .96), [(0, .030), (.5, .034), (1, .030)], 18)
        for i, t in enumerate((.35, .5, .65)): box(F, "glow", (.014, .012, .004), b.lerp(h, t) + V((0, 0, .0385 - i * .0022)), bevel=0)
        box(D, "frame", (.070, .062, .026), h + X * .045 + V((0, 0, -.002)), bevel=.007); box(D, "shell", (.056, .058, .012), h + X * .045 + V((0, 0, .015)), bevel=.004)
        for i in range(4): rod(D, "frame", h + X * .078 + V((0, -.024 + i * .016, -.002)), h + X * (.150 - abs(i - 1.3) * .010) + V((0, -.028 + i * .0185, -.026)), .0078, .0055, 8)
        rod(D, "frame", h + X * .025 + V((0, -.032, -.006)), h + X * .082 + V((0, -.062, -.024)), .0085, .006, 8)
    else:      # her laser: the forearm is the gun, and the hand folds away beneath it
        loft(F, "shell", b.lerp(h, .10), h + X * .015, [(0, .036, .040, 2.5), (.15, .052, .058, 2.6), (.75, .050, .056, 2.6), (1, .040, .046, 2.6)], 22, front=fz)
        loft(F, "shell2", b.lerp(h, .30) + V((0, 0, .046)), h + X * -.010 + V((0, 0, .040)), [(0, .014, .008, 3), (.2, .024, .017, 3), (.9, .021, .014, 3), (1, .014, .008, 3)], 14, front=fz)
        m = h + X * .015
        lathe(F, "frame", m, m + X * .150, [(0, .036), (.1, .031), (1, .026)], 20)
        for i in range(4): lathe(F, "trim" if i % 2 == 0 else "steel", m + X * (.018 + i * .030), m + X * (.034 + i * .030), [(0, .030), (.3, .040 - i * .0022), (.7, .040 - i * .0022), (1, .030)], 20)
        lathe(F, "steel", m + X * .140, m + X * .200, [(0, .024), (.2, .033), (.8, .030), (1, .024), (1, .015), (.4, .013)], 20); disc(F, "glow", m + X * .176, X, .0145, .012, 14, .001)
        for q in range(3): an = q * 2.094 + .6; rod(F, "steel", m + V((0, math.cos(an) * .037, math.sin(an) * .037)), m + X * .165 + V((0, math.cos(an) * .030, math.sin(an) * .030)), .0052, n=7)
        for q in (-1, 1): hose(F, "glow", [b.lerp(h, .30) + V((0, .050 * q, -.012)), b.lerp(h, .7) + V((0, .054 * q, -.006)), m + X * .03 + V((0, .034 * q, 0))], .0042, 6, 4)

# ---------- kings: the Chrome King and the Overlord ----------

def crown_of_light(z, r, w):
    """it floats over his head: a gold band, and points that are nothing but light"""
    lathe("crown", "gold", (0, 0, z), (0, 0, z + .050), [(0, r * .96), (.12, r * 1.05), (.32, r), (.68, r), (.88, r * 1.06), (1, r * .98), (.9, r * .90), (.1, r * .90)], 34, bevel=0)
    for i in range(8):
        a = math.radians(i * 45); x, y = math.sin(a), -math.cos(a); big = i % 2 == 0; h = (.118 if big else .074) * (1 if w else 1.12)
        shape = [(-.022, 0), (.022, 0), (.013, h * .42), (.018, h * .62), (0, h), (-.018, h * .62), (-.013, h * .42)] if w else [(-.021, 0), (.021, 0), (.011, h * .5), (0, h), (-.011, h * .5)]
        slab("crown", "gold", [(u * 1.25, v * .55) for u, v in shape], .010, (x * r * .985, y * r * .985, z + .040), (0, 0, math.degrees(a)), .003)
        slab("crown", "glow", shape, .015, (x * r, y * r, z + .046), (0, 0, math.degrees(a)), .003); ball("crown", "glow", (x * r * 1.05, y * r * 1.05, z + .025), .0105, 8)
    for i in range(2):
        a = math.radians(45 + i * 90); u, v = math.sin(a), -math.cos(a)
        hose("crown", "gold", [(u * r * k, v * r * k, z + .045 + q) for k, q in ((.95, 0), (.72, .075), (0, .108), (-.72, .075), (-.95, 0))], .0085, 8, 5)
    ball("crown", "gold", (0, 0, z + .156), .019, 14); box("crown", "glow", (.016, .016, .082), (0, 0, z + .210), bevel=.003, seg=1); box("crown", "glow", (.058, .016, .016), (0, 0, z + .219), bevel=.003, seg=1)      # the cross that tops every chess king

def sunburst(bone, at, k, tilt, n):
    x, y, z = at
    for i in range(n):
        a = i * 360 / n; L_ = (.100 if i % 2 == 0 else .074) * k
        slab(bone, "gold", [(-.011 * k, .04 * k), (.011 * k, .04 * k), (0, L_)], .014, (x, y, z), (tilt, a, 0), .002, 1, about="origin")
    disc(bone, "gold", (x, y - .004, z), (0, 1, 0), .056 * k, .032, 30); disc(bone, "steel", (x, y - .014, z), (0, 1, 0), .047 * k, .026, 28); disc(bone, "glow", (x, y - .019, z), (0, 1, 0), .038 * k, .024, 28)

def king(c): return colossus() if c == "w" else throne()

def colossus():
    """the Order's: a great suit of golden armour, with nobody in it"""
    B = {"root": (None, (0, 0, 0)), "hips": ("root", (0, .02, .455)), "torso": ("hips", (0, .02, .555)), "head": ("torso", (0, -.075, 1.010)), "crown": ("head", (0, -.050, 1.245)), "mantle": ("torso", (0, .215, .985))}
    J = {}
    for s, d in ((1, "L"), (-1, "R")):
        J[d] = [Vector((.150 * s, .02, .440)), Vector((.185 * s, -.075, .285)), Vector((.195 * s, .045, .105))]
        B["up" + d] = ("hips", J[d][0]); B["lo" + d] = ("up" + d, J[d][1]); B["ft" + d] = ("lo" + d, J[d][2])
        B["arm" + d] = ("torso", (.275 * s, .01, .930)); B["fore" + d] = ("arm" + d, (.372 * s, .02, .690))
    rigged = rig(B)
    # short thick legs, bent and ready
    loft("hips", "frame", (0, .02, .385), (0, .02, .520), [(0, .090, .085, 3), (.4, .165, .120, 3.2), (1, .140, .115, 3)], 26)
    loft("hips", "gold", (0, .02, .490), (0, .02, .540), [(0, .176, .146, 3), (.3, .190, .158, 3), (.75, .190, .158, 3), (1, .172, .142, 3)], 32)
    for i in range(14): a = math.radians(i * 360 / 14 + 12.9); ball("hips", "glow" if i % 2 else "steel", (math.sin(a) * .184, .02 - math.cos(a) * .154, .515), .012, 8)
    disc("hips", "gold", (0, -.142, .512), (0, 1, 0), .052, .030, 28); disc("hips", "glow", (0, -.154, .512), (0, 1, 0), .032, .024, 22)
    for i, (z, wd) in enumerate(((.430, .078), (.330, .068), (.240, .054))):
        slab("hips", "shell2" if i % 2 == 0 else "gold", [(-wd, z + .064), (wd, z + .064), (wd * .92, z - .036), (0, z - .066), (-wd * .92, z - .036)], .018, (0, -.146 - i * .010, 0), (-4, 0, 0), .005)
        slab("hips", "gold" if i % 2 == 0 else "shell2", [(-.014, z + .04), (.014, z + .04), (.010, z - .024), (0, z - .042), (-.010, z - .024)], .024, (0, -.147 - i * .010, 0), (-4, 0, 0), .003)
    def leg_(s, d):
        d = d[0]; U, L, F = "up" + d, "lo" + d, "ft" + d; a, b, e = J[d]
        disc(U, "frame", a, (1, 0, 0), .070, .12, 22); disc(U, "gold", a + Vector((.062 * s, 0, 0)), (1, 0, 0), .044, .020, 22); disc(U, "glow", a + Vector((.068 * s, 0, 0)), (1, 0, 0), .020, .016, 16)
        rod(U, "frame", a, b, .045); loft(U, "shell", a.lerp(b, .08), a.lerp(b, .90), [(0, .074, .080, 3), (.25, .092, .100, 3), (.8, .084, .092, 3), (1, .068, .076, 3)], 22)
        disc(L, "steel", b, (1, 0, 0), .054, .150, 20); plate(L, "gold", b, (.088, .088, .084), (-72, 72), (-52, 62), .016, p=2.6, nu=12, nv=7)
        rod(L, "frame", b, e, .040); loft(L, "shell", b.lerp(e, .18), b.lerp(e, .94), [(0, .070, .076, 3), (.35, .090, .096, 3), (1, .096, .100, 3)], 22)
        loft(L, "gold", b.lerp(e, .84), b.lerp(e, .97), [(0, .096, .100, 3), (.5, .101, .106, 3), (1, .098, .102, 3)], 22)
        for q in (-1, 1): rod(L, "steel", b + Vector((.038 * q, .070, .0)), e + Vector((.038 * q, .085, .05)), .011, n=8)
        disc(F, "frame", e, (1, 0, 0), .046, .13, 16)
        loft(F, "shell", (e.x, .01, .100), (e.x, 0, .026), [(0, .078, .088, 3), (.45, .104, .128, 3), (1, .114, .150, 3)], 22); loft(F, "frame", (e.x, 0, .028), (e.x, 0, 0), [(0, .118, .154, 3), (1, .118, .154, 3)], 20)
        for q in (-1, 0, 1): box(F, "gold", (.056, .060, .044), (e.x + q * .068, -.142 + abs(q) * .012, .026), (0, 0, -q * 14), .009, taper=(.8, .7))
    both(leg_)
    lathe("torso", "steel", (0, .02, .525), (0, .02, .600), [(0, .118), (.25, .134), (.5, .120), (.75, .134), (1, .118)], 28)
    # a body like a barrel vault, plated with gold
    loft("torso", "shell", (0, .02, .575), (0, .02, 1.055), [(0, .130, .118, 2.7), (.10, .185, .160, 2.7), (.45, .248, .200, 2.7), (.72, .264, .210, 2.8), (.90, .226, .185, 2.8), (1, .170, .145, 2.7)], 36)
    slab("torso", "gold", [(-.205, .985), (-.10, 1.020), (.10, 1.020), (.205, .985), (.222, .850), (.150, .715), (0, .655), (-.150, .715), (-.222, .850)], .050, (0, -.180, 0), (3, 0, 0), .014)
    slab("torso", "shell", [(-.170, .955), (.170, .955), (.182, .855), (.122, .742), (0, .694), (-.122, .742), (-.182, .855)], .030, (0, -.200, 0), (3, 0, 0), .009)
    sunburst("torso", (0, -.212, .850), 1.05, 3, 16)
    both(lambda s, d: (hose("torso", "gold", [(.085 * s, -.215, .94), (.145 * s, -.208, .90), (.150 * s, -.206, .83), (.105 * s, -.208, .765)], .008, 8, 4), rod("torso", "steel", (.120 * s, -.120, .560), (.150 * s, -.150, .690), .015, n=10),
        box("torso", "shell2", (.030, .120, .200), (.252 * s, .03, .800), (0, 9 * s, 0), .009)))
    for i in range(4): box("torso", "frame", (.030, .10, .012), (0, .205, .640 + i * .026), (0, 0, 0), .003, 1)
    both(lambda s, d: (lathe("torso", "gold", (.105 * s, .185, .900), (.135 * s, .245, 1.130), [(0, .034), (.66, .034), (.70, .042), (.95, .042), (1, .036), (.95, .029), (.8, .026)], 20), disc("torso", "glow", (.133 * s, .241, 1.112), (.030 * s, .060, .230), .029, .010, 16, 0)))
    # behind him hang wide lames of armour instead of a cloak
    for i, (z, wd, y) in enumerate(((.925, .190, .232), (.800, .205, .250), (.675, .218, .270), (.550, .228, .292), (.425, .236, .316))):
        slab("mantle", "gold" if i % 2 == 0 else "shell", [(-wd * .96, z + .082), (wd * .96, z + .082), (wd, z - .040), (wd * .5, z - .066), (0, z - .088), (-wd * .5, z - .066), (-wd, z - .040)], .020, (0, y, 0), (9, 0, 0), .006)
        slab("mantle", "shell2" if i % 2 == 0 else "gold", [(-wd, z - .030), (0, z - .076), (wd, z - .030), (wd, z - .045), (0, z - .094), (-wd, z - .045)], .028, (0, y + .001, 0), (9, 0, 0), .003)
        both(lambda s, d: ball("mantle", "steel", (wd * .82 * s, y + .003, z + .050), .010, 8))
    for i in range(10): slab("mantle", "gold", [(-.010, .034), (.010, .034), (0, .092 if i % 2 == 0 else .066)], .012, (0, .270, .805), (9, i * 36, 0), .002, 1, about="origin")
    disc("mantle", "gold", (0, .270, .805), (0, 1, .15), .046, .026, 26); disc("mantle", "glow", (0, .280, .806), (0, 1, .15), .030, .024, 22)
    both(lambda s, d: disc("mantle", "gold", (.150 * s, .226, .985), (0, 1, 0), .036, .030, 20)); rod("mantle", "steel", (-.17, .222, .985), (.17, .222, .985), .013, n=10)
    # his helm, sunk between his shoulders
    lathe("torso", "gold", (0, -.045, 1.020), (0, -.050, 1.072), [(0, .148), (.35, .138), (.8, .122), (1, .112)], 32)
    loft("head", "shell", (0, -.050, 1.045), (0, -.050, 1.232), [(0, .090, .094, 2.4), (.30, .104, .110, 2.4), (.70, .096, .102, 2.4), (.90, .064, .070, 2.3), (1, .030, .034, 2.2)], 30)
    slab("head", "gold", [(-.082, 1.176), (.082, 1.176), (.090, 1.120), (.060, 1.052), (0, 1.030), (-.060, 1.052), (-.090, 1.120)], .040, (0, -.142, 0), (0, 0, 0), .010)
    slab("head", "glass", [(-.066, 1.150), (.066, 1.150), (.068, 1.112), (.014, 1.104), (.012, 1.050), (-.012, 1.050), (-.014, 1.104), (-.068, 1.112)], .034, (0, -.151, 0), bevel=.002)
    box("head", "glow", (.112, .016, .017), (0, -.166, 1.131), bevel=.003, seg=1); box("head", "gold", (.020, .030, .060), (0, -.160, 1.172), (0, 0, 0), .006, taper=(.5, .8))
    for i in range(3): both(lambda s, d: box("head", "gold", (.026, .014, .007), (.036 * s, -.164, 1.090 - i * .015), (0, 18 * s, 0), .002, 1))
    slab("head", "gold", [(-.142, 1.120), (-.120, 1.200), (-.030, 1.252), (.050, 1.225), (.052, 1.196), (-.028, 1.222), (-.102, 1.180)], .026, (0, 0, 0), bevel=.006, plane="yz")
    crown_of_light(1.232, .098, True)
    # arms: pauldrons like shields, and hammers of hands
    def limb(s, d):
        d = d[0]; A, F = "arm" + d, "fore" + d; b = Vector((.372 * s, .02, .690)); x = b.x
        disc(A, "frame", (.262 * s, .01, .930), (1, 0, 0), .070, .10, 22)
        for j, (m, lo, hi) in enumerate((("gold", 30, 90), ("shell", 2, 40), ("gold", -26, 12))):       # each tucked under the one above
            q = .014 * j; plate(A, m, (.300 * s, .01, .935), (.152 - q, .162 - q, .144 - q), (0, 360), (lo, hi), .011, rot=(0, 16 * s, 0), nu=36, nv=8, bevel=.002)
        plate(A, "steel", (.300 * s, .01, .935), (.1545, .1645, .1465), (0, 360), (28, 34), .014, rot=(0, 16 * s, 0), nu=28, nv=2)
        disc(A, "steel", (.376 * s, -.095, 1.000), (.5 * s, -.72, .5), .034, .020, 20); disc(A, "glow", (.379 * s, -.100, 1.004), (.5 * s, -.72, .5), .024, .020, 20)
        rod(A, "frame", (.310 * s, .01, .900), b, .046); loft(A, "shell", (.330 * s, .013, .850), (.365 * s, .018, .730), [(0, .060, .064, 3), (1, .058, .060, 3)], 18)
        disc(F, "steel", b, (1, 0, 0), .058, .125, 20); disc(F, "gold", b, (1, 0, 0), .032, .140, 16)
        loft(F, "shell", (x, .020, .672), (x, -.010, .500), [(0, .066, .072, 3), (.28, .086, .096, 3), (1, .090, .100, 3)], 24)
        loft(F, "gold", (x, -.006, .528), (x, -.012, .488), [(0, .096, .106, 3), (.5, .101, .111, 3), (1, .094, .104, 3)], 24)
        box(F, "shell2", (.060, .030, .110), (x, -.098, .590), (-10, 0, 0), .009); box(F, "glow", (.013, .012, .082), (x, -.116, .590), (-10, 0, 0), .002, 1)
        loft(F, "frame", (x, -.012, .492), (x, -.016, .455), [(0, .060, .070, 3), (1, .060, .070, 3)], 18)
        loft(F, "shell", (x, -.014, .468), (x, -.030, .345), [(0, .070, .080, 3.4), (.2, .090, .102, 3.6), (.8, .088, .100, 3.6), (1, .072, .082, 3.4)], 22)
        for i in range(4): box(F, "gold", (.034, .052, .050), (x - .060 + i * .040, -.108, .392), (12, 0, 0), .010); box(F, "steel", (.028, .040, .044), (x - .060 + i * .040, -.098, .350), (30, 0, 0), .009)
        box(F, "gold", (.040, .080, .040), (x - .088 * s, -.050, .420), (0, 0, 0), .010)
    both(limb)
    return rigged

def throne():
    """the Legion's: a throne that walks, and the king is part of it"""
    B = {"root": (None, (0, 0, 0)), "body": ("root", (0, 0, .47)), "back": ("body", (0, .165, .560)), "torso": ("body", (0, .02, .600)), "head": ("torso", (0, -.030, .955)), "crown": ("head", (0, -.020, 1.170))}
    LEG = {}
    for x, a in ((1, "L"), (-1, "R")):
        B["arm" + a] = ("torso", (.150 * x, .02, .880)); B["fore" + a] = ("arm" + a, (.235 * x, .055, .735))
        for y, f in ((-1, "F"), (1, "B")):
            LEG[f + a] = [Vector((.185 * x, .150 * y, .420)), Vector((.330 * x, .265 * y, .475)), Vector((.292 * x, .290 * y, 0))]
            B["up" + f + a] = ("body", LEG[f + a][0]); B["lo" + f + a] = ("up" + f + a, LEG[f + a][1])
    rigged = rig(B)
    for n, (a, b, e) in LEG.items():
        U, L = "up" + n, "lo" + n; out = Vector((b.x, b.y, 0)).normalized(); side = Vector((-out.y, out.x, 0))
        disc(U, "steel", a, side, .054, .120, 20); disc(U, "gold", a, side, .034, .136, 18)
        rod(U, "frame", a, b, .034); loft(U, "shell", a.lerp(b, .16), a.lerp(b, .92), [(0, .050, .052, 3), (.35, .064, .066, 3), (1, .050, .052, 3)], 18, front=(0, 0, 1))
        loft(U, "gold", a.lerp(b, .30) + Vector((0, 0, .030)), a.lerp(b, .80) + Vector((0, 0, .030)), [(0, .028, .046, 2.6), (.5, .034, .050, 2.6), (1, .024, .042, 2.6)], 14, front=(0, 0, 1))
        disc(L, "steel", b, side, .052, .110, 20); disc(L, "gold", b, side, .036, .124, 18); disc(L, "glow", b, side, .018, .130, 14)
        loft(L, "trim", b + Vector((0, 0, .02)), b + out * .035 + Vector((0, 0, .135)), [(0, .032, .032, 2.4), (.3, .026, .026, 2.4), (1, .002, .002, 2)], 12)        # a spike at the knee
        k = b.lerp(e, .52) + out * .018
        loft(L, "shell", b, k, [(0, .040, .046, 3), (.25, .058, .064, 3), (1, .046, .052, 3)], 18, front=tuple(-out)); loft(L, "shell2", b.lerp(k, .30) + out * .044, b.lerp(k, .96) + out * .038, [(0, .022, .012, 2.6), (.5, .030, .016, 2.6), (1, .020, .010, 2.6)], 12, front=tuple(out))
        loft(L, "steel", k - Vector((0, 0, -.02)), e + Vector((0, 0, .050)), [(0, .036, .040, 3), (1, .026, .030, 3)], 16, front=tuple(-out)); lathe(L, "gold", k + Vector((0, 0, .010)), k - Vector((0, 0, .022)), [(0, .050), (.5, .058), (1, .048)], 20)
        lathe(L, "gold", e + Vector((0, 0, .062)), e + Vector((0, 0, .034)), [(0, .034), (.5, .044), (1, .040)], 18); lathe(L, "frame", e + Vector((0, 0, .040)), e, [(0, .040), (.4, .058), (1, .064)], 20)
        for q in (-1, 0, 1): t = (out + side * q * .9).normalized(); loft(L, "steel", e + t * .040 + Vector((0, 0, .022)), e + t * .095 + Vector((0, 0, .004)), [(0, .017, .014, 3), (1, .004, .004, 2)], 8)
    # the seat
    loft("body", "frame", (0, 0, .345), (0, 0, .420), [(0, .100, .100, 3), (.6, .190, .180, 3.4), (1, .200, .190, 4)], 28)
    lathe("body", "steel", (0, 0, .315), (0, 0, .352), [(0, .060), (.3, .084), (1, .092)], 24); disc("body", "glow", (0, 0, .318), (0, 0, 1), .054, .014, 22, 0)
    loft("body", "shell", (0, 0, .405), (0, 0, .560), [(0, .212, .200, 5), (.15, .240, .226, 5), (.85, .240, .226, 5), (1, .226, .212, 5)], 34)
    loft("body", "gold", (0, 0, .536), (0, 0, .574), [(0, .244, .230, 5), (.35, .254, .240, 5), (.8, .254, .240, 5), (1, .240, .226, 5)], 34); loft("body", "gold", (0, 0, .400), (0, 0, .426), [(0, .222, .210, 5), (.5, .246, .232, 5), (1, .240, .226, 5)], 34)
    slab("body", "shell2", [(-.150, .530), (.150, .530), (.130, .400), (0, .335), (-.130, .400)], .030, (0, -.232, 0), bevel=.008); slab("body", "gold", [(-.156, .538), (.156, .538), (.156, .520), (-.156, .520)], .044, (0, -.234, 0), bevel=.004)
    sunburst("body", (0, -.247, .458), .74, 0, 8)
    both(lambda s, d: (slab("body", "shell2", [(-.110, .520), (.110, .520), (.092, .440), (-.092, .440)], .018, (.240 * s, 0, 0), bevel=.005, plane="yz"), [ball("body", "glow" if j == 0 else "gold", (.250 * s, j * .075, .480), .017 if j == 0 else .012, 12) for j in (-1, 0, 1)]))
    # its high back: a pointed arch, padded in red, edged in gold
    arch = lambda k, lo, hi: [(-.200 * k, lo), (.200 * k, lo), (.216 * k, .880), (.196 * k, 1.060), (.120 * k, 1.060 + (hi - 1.060) * .66), (0, hi), (-.120 * k, 1.060 + (hi - 1.060) * .66), (-.196 * k, 1.060), (-.216 * k, .880)]
    slab("back", "shell", arch(1.0, .545, 1.300), .060, (0, .205, 0), (-4, 0, 0), .012); slab("back", "gold", arch(.90, .580, 1.262), .076, (0, .203, 0), (-4, 0, 0), .010); slab("back", "shell2", arch(.79, .600, 1.222), .092, (0, .201, 0), (-4, 0, 0), .014)
    for i in range(4):
        for j in (-1, 0, 1): z = .720 + i * .115; x = j * .088 if i < 3 else j * .070; ball("back", "gold", (x, .150 + (z - .9) * .07, z), .0125, 8)
    for x, z, h in ((-.212, .960, .22), (.212, .960, .22), (-.160, 1.130, .22), (.160, 1.130, .22)): loft("back", "trim", (x, .212, z), (x * 1.22, .222, z + h), [(0, .026, .026, 2.6), (.3, .022, .022, 2.4), (1, .002, .002, 2)], 12); ball("back", "gold", (x, .212, z + .012), .031, 14)
    loft("back", "trim", (0, .215, 1.285), (0, .222, 1.430), [(0, .026, .024, 2.6), (.3, .021, .021, 2.4), (1, .002, .002, 2)], 12); disc("back", "gold", (0, .160, 1.215), (0, 1, 0), .036, .040, 22); disc("back", "glow", (0, .150, 1.215), (0, 1, 0), .022, .034, 18)
    for i in range(5): box("back", "frame", (.200, .024, .020), (0, .243, .660 + i * .045), (0, 0, 0), .004, 1)
    both(lambda s, d: (lathe("back", "steel", (.110 * s, .245, .880), (.130 * s, .285, 1.060), [(0, .028), (.65, .028), (.70, .035), (1, .035), (1, .025), (.8, .022)], 16), disc("back", "glow", (.1285 * s, .282, 1.046), (.020 * s, .040, .180), .023, .010, 14, 0)))
    # its arms, each ending in an orb held by claws
    def rest_(s, d):
        x = .238 * s
        for y in (-.150, .110): loft("body", "steel", (x, y, .555), (x, y, .670), [(0, .024, .024, 3), (.5, .018, .018, 3), (1, .024, .024, 3)], 12)
        loft("body", "shell", (x, .175, .688), (x, -.205, .688), [(0, .040, .026, 3.4), (.1, .046, .030, 3.4), (.9, .046, .030, 3.4), (1, .038, .024, 3.4)], 18, front=(0, 0, 1)); box("body", "gold", (.060, .300, .012), (x, -.010, .718), bevel=.004)
        ball("body", "glow", (x, -.232, .694), .030, 16); 
        for q in range(4): a = math.radians(45 + q * 90); u, v = math.sin(a), math.cos(a); hose("body", "gold", [(x + u * .030, -.196, .694 + v * .026), (x + u * .040, -.232, .694 + v * .040), (x + u * .018, -.268, .694 + v * .018)], .0075, 6, 4)
    both(rest_)
    # the king: from the waist up, and no further
    lathe("torso", "steel", (0, .02, .560), (0, .02, .640), [(0, .125), (.3, .110), (.6, .118), (1, .104)], 26); lathe("torso", "gold", (0, .02, .566), (0, .02, .592), [(0, .150), (.5, .158), (1, .142)], 30)
    loft("torso", "shell", (0, .020, .620), (0, .005, .935), [(0, .098, .086, 2.9), (.2, .126, .104, 2.9), (.65, .166, .124, 3), (.88, .150, .112, 3), (1, .100, .084, 2.8)], 30)
    slab("torso", "shell2", [(-.118, .895), (.118, .895), (.126, .815), (.062, .700), (0, .668), (-.062, .700), (-.126, .815)], .030, (0, -.108, 0), (2, 0, 0), .009); sunburst("torso", (0, -.122, .800), .82, 2, 8)
    both(lambda s, d: hose("torso", "gold", [(.045 * s, -.118, .905), (.108 * s, -.112, .880), (.138 * s, -.096, .800), (.090 * s, -.100, .690)], .0075, 8, 4))
    lathe("torso", "gold", (0, -.005, .925), (0, -.012, .965), [(0, .108), (.4, .096), (.8, .086), (1, .078)], 28)
    def limb(s, d):
        d = d[0]; A, F = "arm" + d, "fore" + d; b = Vector((.235 * s, .055, .735)); h = Vector((.236 * s, -.130, .748))
        for j in range(2):
            plate(A, ("shell", "gold")[j], (.178 * s + j * .016 * s, .02, .885 - j * .020), (.088 - j * .008, .098 - j * .006, .082 - j * .006), (0, 360), (2, 90), .013, rot=(0, (16 + j * 14) * s, 0), nu=22, nv=7, bevel=.002)
        for q in (-1, 0, 1): loft(A, "trim", (.196 * s, .02 + q * .042, .952 - abs(q) * .010), (.232 * s, .02 + q * .062, 1.045 - abs(q) * .02), [(0, .015, .015, 2.3), (1, .001, .001, 2)], 10)
        rod(A, "frame", (.165 * s, .02, .880), b, .030); loft(A, "shell", (.190 * s, .030, .845), (.226 * s, .050, .762), [(0, .042, .044, 3), (1, .038, .040, 3)], 14)
        disc(F, "gold", b, (1, 0, 0), .038, .080, 18); loft(F, "shell", b.lerp(h, .10), b.lerp(h, .78), [(0, .036, .036, 3), (.3, .046, .046, 3), (1, .040, .040, 3)], 18, front=(0, 0, 1)); loft(F, "gold", b.lerp(h, .74), b.lerp(h, .86), [(0, .044, .044, 3), (1, .044, .044, 3)], 18, front=(0, 0, 1))
        box(F, "frame", (.066, .062, .036), h + Vector((0, -.012, .004)), (-10, 0, 0), .010)
        for i in range(4): box(F, "steel", (.013, .058, .015), h + Vector((-.026 + i * .0175, -.052, -.012)), (38, 0, 0), .004, 1)
    both(limb)
    # his head: a long mask, and a scowl
    loft("head", "frame", (0, -.010, .940), (0, -.018, .985), [(0, .052, .052, 2.4), (1, .046, .046, 2.4)], 18)
    loft("head", "shell", (0, -.020, .965), (0, -.018, 1.160), [(0, .052, .062, 3.2), (.18, .074, .086, 3.2), (.55, .088, .098, 3.2), (.86, .082, .092, 3.2), (1, .060, .070, 3)], 26)
    slab("head", "glass", [(-.066, 1.100), (.066, 1.100), (.060, 1.052), (-.060, 1.052)], .034, (0, -.102, 0), bevel=.004)
    both(lambda s, d: (box("head", "glow", (.042, .018, .015), (.034 * s, -.117, 1.074), (0, -17 * s, 0), .002, 1), slab("head", "gold", [(.003, 1.094), (.090, 1.140), (.088, 1.112), (.003, 1.070)] if s > 0 else [(-.003, 1.070), (-.088, 1.112), (-.090, 1.140), (-.003, 1.094)], .034, (0, -.112, .008), bevel=.004)))
    slab("head", "shell2", [(-.052, 1.046), (.052, 1.046), (.036, .975), (0, .944), (-.036, .975)], .030, (0, -.106, 0), (-4, 0, 0), .006)
    for i in range(3): box("head", "gold", (.056 - i * .012, .010, .008), (0, -.124 + i * .002, 1.026 - i * .020), bevel=.002, seg=1)
    both(lambda s, d: disc("head", "gold", (.088 * s, -.015, 1.070), (1, 0, 0), .030, .020, 20))
    crown_of_light(1.190, .098, False)
    return rigged
king.fine = 1; king.issue = "-2"; king.shot = dict(h=1.5, back=4.0, mid=.52)

KINDS = {"pawn": pawn, "knight": knight, "bishop": bishop, "rook": rook, "queen": queen, "king": king}
NAMES = {"pawn": "p", "knight": "n", "bishop": "b", "rook": "r", "queen": "q", "king": "k"}

if __name__ == "__main__" and "--" in sys.argv:
    args = sys.argv[sys.argv.index("--") + 1:]; want = args[0]; look = args[1] if len(args) > 1 else None
    for kind, make in KINDS.items():
        for c in "wb":
            if want not in ("all", kind, c + NAMES[kind]): continue
            reset(getattr(make, 'fine', 2)); coat(c); a = make(c)
            t = time.time(); finish(c + NAMES[kind] + getattr(make, "issue", ""), a, getattr(make, "size", 1024)); print("TOOK", round(time.time() - t))
            if look: picture(look + "/" + c + NAMES[kind], **getattr(make, "shot", {}))
