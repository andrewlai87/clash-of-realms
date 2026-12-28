"""
forge.py — the workshop the robot armies are made in (see robots.py for the robots).

Every robot is built from hard metal parts, each fixed to one bone, so that it moves
like a machine. The parts are lofted, bevelled and joined; then the paint, the worn
edges, the seams and the grime are painted by Cycles into one set of pictures, so a
finished robot is a single mesh with a single material.

Blender's axes: x to the robot's left, -y the way it faces, z up. Metres.
"""
import bpy, bmesh, math, os
from mathutils import Vector, Matrix

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
MX = ROOT + "/assets/models/mx/"

parts = []           # every mesh made so far
mats = {}
FINE = 1             # 1: small robots, of which there are many. 2: the great ones, with rounder edges

# ---------- shapes ----------

def _done(bm, name, mat, bone, bevel=0.004, seg=2, angle=32, smooth=True, m=None):
    if m is not None: bm.transform(m)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    me.materials.append(mats[mat])
    for p in me.polygons: p.use_smooth = smooth
    if bevel:
        b = o.modifiers.new("b", "BEVEL"); b.width = bevel; b.segments = min(seg, FINE); b.limit_method = "ANGLE"; b.angle_limit = math.radians(angle); b.use_clamp_overlap = True; b.harden_normals = False
    w = o.modifiers.new("w", "WEIGHTED_NORMAL"); w.keep_sharp = True; w.weight = 80
    g = o.vertex_groups.new(name=bone); g.add(range(len(me.vertices)), 1.0, "REPLACE")
    parts.append(o)
    return o

def turn(rx=0, ry=0, rz=0):
    r = math.radians
    return (Matrix.Rotation(r(rz), 4, "Z") @ Matrix.Rotation(r(ry), 4, "Y") @ Matrix.Rotation(r(rx), 4, "X"))

def box(bone, mat, size, at, rot=(0, 0, 0), bevel=0.006, seg=2, taper=(1, 1), shear=(0, 0)):
    """a block; taper narrows its top (x, y), shear slides it"""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        up = v.co.z > 0
        x, y, z = v.co.x * size[0], v.co.y * size[1], v.co.z * size[2]
        if up: x = x * taper[0] + shear[0]; y = y * taper[1] + shear[1]
        v.co = (x, y, z)
    return _done(bm, "box", mat, bone, bevel, seg, m=Matrix.Translation(at) @ turn(*rot))

def frame(a, b, front=(0, -1, 0)):
    """axes for something running from a to b: z along it, y away from its front"""
    a, b = Vector(a), Vector(b); z = (b - a).normalized(); f = Vector(front)
    y = -(f - z * f.dot(z))
    y = y.normalized() if y.length > 1e-4 else z.orthogonal().normalized()
    x = y.cross(z).normalized()
    m = Matrix((x, y, z)).transposed().to_4x4(); m.translation = a
    return m, (b - a).length

def ring(rx, ry, p, n, z, ox=0, oy=0, phase=0.0):
    out = []
    for i in range(n):
        t = 2 * math.pi * (i + phase) / n; c, s = math.cos(t), math.sin(t)
        out.append(Vector((ox + rx * math.copysign(abs(c) ** (2 / p), c), oy + ry * math.copysign(abs(s) ** (2 / p), s), z)))
    return out

def loft(bone, mat, a, b, secs, n=20, front=(0, -1, 0), bevel=0.004, seg=2, caps=True, angle=32):
    if FINE == 1: n = max(6, n * 2 // 3)
    """a skin over cross sections. secs: (how far from a to b, half width, half depth, squareness=2, shift x, shift y)"""
    m, long = frame(a, b, front); bm = bmesh.new(); rings = []
    for s in secs:
        t, rx, ry = s[:3]; p = s[3] if len(s) > 3 else 2; ox = s[4] if len(s) > 4 else 0; oy = s[5] if len(s) > 5 else 0
        rings.append([bm.verts.new(v) for v in ring(rx, ry, p, n, t * long, ox, oy, 0.5)])
    for r, q in zip(rings, rings[1:]):
        for i in range(n): bm.faces.new((r[i], r[(i + 1) % n], q[(i + 1) % n], q[i]))
    if caps: bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
    return _done(bm, "loft", mat, bone, bevel, seg, angle, m=m)

def rod(bone, mat, a, b, r, r2=None, n=14, bevel=0.003, seg=1):
    return loft(bone, mat, a, b, [(0, r, r), (1, r if r2 is None else r2, r if r2 is None else r2)], n, bevel=bevel, seg=seg)

def lathe(bone, mat, a, b, prof, n=24, bevel=0.0025, seg=1, angle=30):
    """prof: (distance along, radius)"""
    return loft(bone, mat, a, b, [(t, max(r, 0.0004), max(r, 0.0004)) for t, r in prof], n, bevel=bevel, seg=seg, angle=angle)

def disc(bone, mat, at, axis, r, h, n=20, bevel=0.004, dish=0.0):
    """a joint: a short drum across `at`"""
    at, ax = Vector(at), Vector(axis).normalized()
    a, b = at - ax * h / 2, at + ax * h / 2
    if dish: return lathe(bone, mat, a, b, [(0, r * .6), (0, r * .72), (.12, r * .76), (.0, r), (1, r), (.88, r * .76), (1, r * .72), (1, r * .6)], n, bevel)
    return rod(bone, mat, a, b, r, n=n, bevel=bevel, seg=2)

def ball(bone, mat, at, r, n=16, squash=(1, 1, 1)):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=n, v_segments=max(6, n * 2 // 3), radius=r)
    return _done(bm, "ball", mat, bone, 0, m=Matrix.Translation(at) @ Matrix.Diagonal((*squash, 1)))

def plate(bone, mat, at, radii, az, el, thick=0.012, rot=(0, 0, 0), nu=10, nv=7, p=2.0, bevel=0.003, flare=0.0):
    if FINE == 1: nu, nv, bevel = max(3, nu * 2 // 3), max(2, nv * 2 // 3), 0
    """a piece of curved armour cut from an egg. az, el: from-to in degrees; az 0 faces front, 90 its left"""
    bm = bmesh.new(); grid = []
    for k in (0, 1):
        g = []
        for j in range(nv + 1):
            row = []; e = math.radians(el[0] + (el[1] - el[0]) * j / nv)
            for i in range(nu + 1):
                a = math.radians(az[0] + (az[1] - az[0]) * i / nu); ce, se = math.cos(e), math.sin(e)
                pw = lambda v: math.copysign(abs(v) ** (2 / p), v)
                grow = 1 + flare * (1 - j / nv) ** 2
                v = Vector((radii[0] * pw(ce) * pw(math.sin(a)) * grow, -radii[1] * pw(ce) * pw(math.cos(a)) * grow, radii[2] * pw(se)))
                if k: v -= Vector((v.x / radii[0] ** 2, v.y / radii[1] ** 2, v.z / radii[2] ** 2)).normalized() * thick
                row.append(bm.verts.new(v))
            g.append(row)
        grid.append(g)
    A, B = grid
    for j in range(nv):
        for i in range(nu):
            bm.faces.new((A[j][i], A[j][i + 1], A[j + 1][i + 1], A[j + 1][i]))
            bm.faces.new((B[j][i], B[j + 1][i], B[j + 1][i + 1], B[j][i + 1]))
    for i in range(nu):
        bm.faces.new((A[0][i], B[0][i], B[0][i + 1], A[0][i + 1])); bm.faces.new((A[nv][i], A[nv][i + 1], B[nv][i + 1], B[nv][i]))
    for j in range(nv):
        bm.faces.new((A[j][0], A[j + 1][0], B[j + 1][0], B[j][0])); bm.faces.new((A[j][nu], B[j][nu], B[j + 1][nu], A[j + 1][nu]))
    return _done(bm, "plate", mat, bone, bevel, 1, 45, m=Matrix.Translation(at) @ turn(*rot))

def slab(bone, mat, pts, thick, at=(0, 0, 0), rot=(0, 0, 0), bevel=0.004, seg=2, plane="xz", edge=0.0, about="middle"):
    """a flat outline given thickness; it turns about its middle, or about="origin". plane xz faces front, yz faces the side. edge > 0 thins its rim, like a blade"""
    bm = bmesh.new()
    c = Vector((sum(p[0] for p in pts) / len(pts), sum(p[1] for p in pts) / len(pts)))
    def put(p, d, k=1.0):
        u, v = c.x + (p[0] - c.x) * k, c.y + (p[1] - c.y) * k
        return bm.verts.new((u, d, v) if plane == "xz" else (d, u, v) if plane == "yz" else (u, v, d))
    if edge:
        mid = [put(p, 0) for p in pts]; A = [put(p, thick / 2, 1 - edge) for p in pts]; B = [put(p, -thick / 2, 1 - edge) for p in pts]
        n = len(pts)
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((mid[i], mid[j], A[j], A[i])); bm.faces.new((mid[j], mid[i], B[i], B[j]))
        bm.faces.new(A); bm.faces.new(B[::-1])
    else:
        A = [put(p, thick / 2) for p in pts]; B = [put(p, -thick / 2) for p in pts]; n = len(pts)
        for i in range(n):
            j = (i + 1) % n; bm.faces.new((A[i], A[j], B[j], B[i]))
        bm.faces.new(A[::-1]); bm.faces.new(B)
    mid = Vector((c.x, 0, c.y) if plane == "xz" else (0, c.x, c.y) if plane == "yz" else (c.x, c.y, 0)) if about == "middle" else Vector()
    return _done(bm, "slab", mat, bone, bevel, seg, 28, m=Matrix.Translation(Vector(at) + mid) @ turn(*rot) @ Matrix.Translation(-mid))

def hose(bone, mat, pts, r, n=8, steps=5, ribs=False):
    """a cable through points"""
    P = [Vector(p) for p in pts]; P = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]; line = []
    for i in range(1, len(P) - 2):
        for s in range(steps):
            t = s / steps; a, b, c, d = P[i - 1:i + 3]
            line.append(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    line.append(P[-2]); bm = bmesh.new(); prev = None; rings = []
    up = (line[1] - line[0]).orthogonal().normalized()
    for i, q in enumerate(line):
        d = (line[min(i + 1, len(line) - 1)] - line[max(i - 1, 0)]).normalized()
        up = (up - d * up.dot(d)).normalized(); sd = d.cross(up); k = r * (1.18 if ribs and i % 2 else 1)
        rings.append([bm.verts.new(q + (up * math.cos(2 * math.pi * j / n) + sd * math.sin(2 * math.pi * j / n)) * k) for j in range(n)])
    for a, b in zip(rings, rings[1:]):
        for j in range(n): bm.faces.new((a[j], a[(j + 1) % n], b[(j + 1) % n], b[j]))
    bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
    return _done(bm, "hose", mat, bone, 0)

def cut(o, tool):
    """take one part away from another"""
    bpy.context.view_layer.objects.active = o
    b = o.modifiers.new("cut", "BOOLEAN"); b.object = tool; b.operation = "DIFFERENCE"; b.solver = "EXACT"
    bpy.ops.object.modifier_move_to_index({"object": o}, modifier="cut", index=0) if bpy.app.version < (4,) else o.modifiers.move(len(o.modifiers) - 1, 0)
    _apply(o, "cut"); parts.remove(tool); bpy.data.objects.remove(tool)
    g = o.vertex_groups[0]; g.add(range(len(o.data.vertices)), 1.0, "REPLACE")

def both(fn):
    """run fn for its left (s = 1) and right (s = -1) side"""
    for s, side in ((1, "Left"), (-1, "Right")): fn(s, side)

# ---------- skeletons ----------

def human(model="paladin"):
    """the skeleton our people walk on, so that the robots can use their walks and blows"""
    bpy.ops.import_scene.gltf(filepath=MX + model + ".glb")
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    keep = []
    for o in list(bpy.data.objects):
        if o.type == "MESH":
            keep.append(o)
    for a in list(bpy.data.actions): bpy.data.actions.remove(a)
    arm.animation_data_clear()
    arm.data.pose_position = "REST"
    return arm, keep

def rig(bones):
    """our own skeleton. bones: name -> (parent, joint). Every bone stands upright, so its axes are the world's."""
    d = bpy.data.armatures.new("rig"); arm = bpy.data.objects.new("rig", d); bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm; bpy.ops.object.mode_set(mode="EDIT")
    for name, (parent, at) in bones.items():
        b = d.edit_bones.new(name); b.head = at; b.tail = Vector(at) + Vector((0, 0, 0.08)); b.roll = 0
        if parent: b.parent = d.edit_bones[parent]
    bpy.ops.object.mode_set(mode="OBJECT")
    return arm

# ---------- paint ----------

SKIN = {}            # material name -> its sockets, for the painting

def paint(name, color, rough=0.4, metal=0.0, wear=(0.55, 0.56, 0.58), worn=0.5, seams=0.0, panel=0.11, glow=0.0, dirt=0.6, image=None, vary=0.08, tint=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); N, L = t.nodes, t.links
    out = N.new("ShaderNodeOutputMaterial"); em = N.new("ShaderNodeEmission"); L.new(em.outputs[0], out.inputs[0])
    def node(kind, **kw):
        n = N.new("ShaderNode" + kind)
        for k, v in kw.items():
            if k[0] == "i" and k[1:].isdigit(): n.inputs[int(k[1:])].default_value = v
            else: setattr(n, k, v)
        return n
    def math_(op, a, b=0.0, clamp=False):
        n = node("Math", operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b)):
            if isinstance(v, (int, float)): n.inputs[i].default_value = v
            else: L.new(v, n.inputs[i])
        return n.outputs[0]
    def mix(f, a, b, kind="MIX"):
        n = node("MixRGB", blend_type=kind)
        for i, v in enumerate((f, a, b)):
            if isinstance(v, (int, float)): n.inputs[i].default_value = v if i == 0 else (v, v, v, 1)
            elif isinstance(v, tuple): n.inputs[i].default_value = (*v, 1)[:4]
            else: L.new(v, n.inputs[i])
        return n.outputs[0]
    geo = node("NewGeometry"); pos = geo.outputs["Position"]
    big = node("TexNoise"); L.new(pos, big.inputs["Vector"]); big.inputs["Scale"].default_value = 7; big.inputs["Detail"].default_value = 6
    fine = node("TexNoise"); L.new(pos, fine.inputs["Vector"]); fine.inputs["Scale"].default_value = 55; fine.inputs["Detail"].default_value = 5
    # worn edges: where a rounded normal would differ from the real one
    bev = node("Bevel", samples=6); bev.inputs["Radius"].default_value = 0.007
    dot = node("VectorMath", operation="DOT_PRODUCT"); L.new(bev.outputs[0], dot.inputs[0]); L.new(geo.outputs["True Normal"], dot.inputs[1])
    edge = math_("MULTIPLY", math_("SUBTRACT", 1.0, dot.outputs["Value"]), 9.0, True)
    ao = node("AmbientOcclusion", samples=8); ao.inputs["Distance"].default_value = 0.06
    open_ = math_("POWER", ao.outputs["AO"], 1.0)
    chips = math_("MULTIPLY", math_("SUBTRACT", fine.outputs["Fac"], 0.43), 9.0, True)
    wearing = math_("MULTIPLY", math_("MULTIPLY", math_("MULTIPLY", edge, chips), worn), math_("GREATER_THAN", open_, 0.45), True)
    # seams between plates: a grid of bricks laid on whichever way each face looks
    line = None
    if seams:
        ab = node("VectorMath", operation="ABSOLUTE"); L.new(geo.outputs["True Normal"], ab.inputs[0]); s = node("SeparateXYZ"); L.new(ab.outputs[0], s.inputs[0]); p = node("SeparateXYZ"); L.new(pos, p.inputs[0])
        def bricks(u, v):
            c = node("CombineXYZ"); L.new(p.outputs[u], c.inputs[0]); L.new(p.outputs[v], c.inputs[1])
            b = node("TexBrick"); L.new(c.outputs[0], b.inputs["Vector"]); b.inputs["Scale"].default_value = 1; b.inputs["Mortar Size"].default_value = 0.0013; b.inputs["Mortar Smooth"].default_value = 0.35
            b.inputs["Brick Width"].default_value = panel * 1.7; b.inputs["Row Height"].default_value = panel; b.offset = 0.37; b.offset_frequency = 3; b.squash = 0.6; b.squash_frequency = 2
            some = node("TexNoise"); some.inputs["Scale"].default_value = 9; some.inputs["Detail"].default_value = 0; L.new(c.outputs[0], some.inputs["Vector"])
            return math_("MULTIPLY", b.outputs["Fac"], math_("GREATER_THAN", some.outputs["Fac"], 0.47))
        isx = math_("MULTIPLY", math_("GREATER_THAN", s.outputs[0], s.outputs[1]), math_("GREATER_THAN", s.outputs[0], s.outputs[2]))
        isz = math_("MULTIPLY", math_("GREATER_THAN", s.outputs[2], s.outputs[1]), math_("SUBTRACT", 1.0, isx))
        a = mix(isx, bricks("X", "Z"), bricks("Y", "Z")); line = math_("MULTIPLY", mix(isz, a, bricks("X", "Y")), seams)
    if image:
        tex = node("TexImage", image=image, interpolation="Cubic"); uv = node("UVMap", uv_map="old"); L.new(uv.outputs[0], tex.inputs[0]); base = tex.outputs[0]
        if tint: base = tint(node, L, mix, math_, base, pos)
    else: base = color
    c = mix(math_("MULTIPLY", math_("SUBTRACT", big.outputs["Fac"], 0.5), vary * 6), base, tuple(v * 0.55 for v in color[:3]) if not image else base)
    if line: c = mix(math_("MULTIPLY", line, 0.85), c, tuple(v * 0.12 for v in color[:3]))
    c = mix(math_("MULTIPLY", math_("SUBTRACT", 1.0, open_), dirt), c, mix(1.0, c, (0.22, 0.19, 0.17), "MULTIPLY"))
    c = mix(wearing, c, wear)
    r = math_("ADD", rough, math_("MULTIPLY", math_("SUBTRACT", fine.outputs["Fac"], 0.5), 0.35)); r = math_("ADD", r, math_("MULTIPLY", math_("SUBTRACT", 1.0, open_), 0.25)); r = mix(wearing, r, 0.34)
    me = mix(wearing, metal, 0.95 if metal > 0.1 or worn > 0 else metal)
    bump = node("Bump"); bump.inputs["Distance"].default_value = 0.0025; bump.inputs["Strength"].default_value = 1.0
    h = math_("MULTIPLY", fine.outputs["Fac"], 0.05)
    if line: h = math_("SUBTRACT", h, line)
    L.new(h, bump.inputs["Height"])
    dif = node("BsdfDiffuse"); L.new(bump.outputs[0], dif.inputs["Normal"])
    e = mix(0.0, tuple(v * glow for v in color[:3]), 0.0)
    open3 = mix(0.0, open_, 0.0)
    SKIN[name] = dict(out=out, em=em, dif=dif, color=c, rough=r, metal=me, emit=e, ao=open3)
    mats[name] = m
    return m

def finish(name, arm, size=1024, extra=(), quality=86):
    """join, unwrap, paint, and save"""
    sc = bpy.context.scene; dg = bpy.context.evaluated_depsgraph_get()
    lost = {g.name for o in parts for g in o.vertex_groups} - {b.name for b in arm.data.bones}
    if lost: raise SystemExit("line 0: parts tied to bones that aren't there: " + ", ".join(sorted(lost)))
    for o in parts:
        bpy.context.view_layer.objects.active = o
        for m in list(o.modifiers): bpy.ops.object.modifier_apply({"object": o}, modifier=m.name) if bpy.app.version < (4,) else _apply(o, m.name)
    bpy.ops.object.select_all(action="DESELECT")
    for o in [*parts, *extra]: o.select_set(True)
    body = parts[0]; bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    body.name = body.data.name = "robot"
    me = body.data
    if "old" not in me.uv_layers: me.uv_layers.new(name="old")
    uv = me.uv_layers.new(name="bake"); me.uv_layers.active = uv; uv.active_render = True
    bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(58), island_margin=0.0025, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    sc.render.engine = "CYCLES"; sc.cycles.samples = 12; sc.cycles.use_denoising = False
    try:
        pf = bpy.context.preferences.addons["cycles"].preferences; pf.compute_device_type = "METAL"; pf.get_devices()
        for d in pf.devices: d.use = d.type == "METAL"
        sc.cycles.device = "GPU"
    except Exception as e: print("no GPU:", e)
    sc.render.bake.margin = 6
    used = {m.name for m in me.materials}
    def bake(kind, srgb):
        im = bpy.data.images.new(name + "_" + kind, size, size, alpha=False, float_buffer=False); im.colorspace_settings.name = "sRGB" if srgb else "Non-Color"
        if kind == "normal": im.generated_color = (0.5, 0.5, 1, 1)
        for mn in used:
            t = mats[mn].node_tree; s = SKIN[mn]
            n = t.nodes.get("target") or t.nodes.new("ShaderNodeTexImage"); n.name = "target"; n.image = im; t.nodes.active = n
            if kind == "normal": t.links.new(s["dif"].outputs[0], s["out"].inputs[0])
            else: t.links.new(s["em"].outputs[0], s["out"].inputs[0]); t.links.new(s[kind], s["em"].inputs[0])
        bpy.ops.object.bake(type="NORMAL" if kind == "normal" else "EMIT", margin=6, use_clear=kind != "normal")
        return im
    ims = {k: bake(k, k in ("color", "emit")) for k in ("color", "rough", "metal", "ao", "emit", "normal")}
    # the shine, the metal and the shade travel as one picture
    import numpy as np
    px = lambda im: np.array(im.pixels[:], dtype=np.float32).reshape(-1, 4)
    orm = bpy.data.images.new(name + "_orm", size, size, alpha=False); orm.colorspace_settings.name = "Non-Color"
    a = np.ones((size * size, 4), dtype=np.float32); a[:, 0] = px(ims["ao"])[:, 0]; a[:, 1] = px(ims["rough"])[:, 0]; a[:, 2] = px(ims["metal"])[:, 0]
    orm.pixels = a.ravel()
    m = bpy.data.materials.new("Robot"); m.use_nodes = True; t = m.node_tree; b = t.nodes["Principled BSDF"]
    def img(im):
        n = t.nodes.new("ShaderNodeTexImage"); n.image = im; im.pack(); return n
    t.links.new(img(ims["color"]).outputs[0], b.inputs["Base Color"])
    sep = t.nodes.new("ShaderNodeSeparateColor"); t.links.new(img(orm).outputs[0], sep.inputs[0]); t.links.new(sep.outputs[1], b.inputs["Roughness"]); t.links.new(sep.outputs[2], b.inputs["Metallic"])
    nm = t.nodes.new("ShaderNodeNormalMap"); t.links.new(img(ims["normal"]).outputs[0], nm.inputs["Color"]); t.links.new(nm.outputs[0], b.inputs["Normal"])
    t.links.new(img(ims["emit"]).outputs[0], b.inputs["Emission Color"]); b.inputs["Emission Strength"].default_value = 1.0
    me.materials.clear(); me.materials.append(m)
    for p in me.polygons: p.material_index = 0
    me.uv_layers.remove(me.uv_layers["old"])
    body.parent = arm; body.matrix_parent_inverse = arm.matrix_world.inverted()
    mod = body.modifiers.new("arm", "ARMATURE"); mod.object = arm
    bpy.ops.object.select_all(action="DESELECT"); body.select_set(True); arm.select_set(True)
    me.calc_loop_triangles()
    print("MADE", name, len(me.loop_triangles), "triangles")
    dst = ROOT + "/assets/models/robots/" + name + ".glb"
    want = dict(filepath=dst, export_format="GLB", use_selection=True, export_yup=True, export_animations=False, export_skins=True, export_image_format="WEBP", export_image_quality=quality,
                export_morph=False, export_cameras=False, export_lights=False, export_tangents=False, export_vertex_color="NONE", export_all_influences=False, export_def_bones=False)
    have = set(bpy.ops.export_scene.gltf.get_rna_type().properties.keys())
    bpy.ops.export_scene.gltf(**{k: v for k, v in want.items() if k in have})
    print("SAVED", dst, os.path.getsize(dst) // 1024, "KB")
    return body

def _apply(o, name):
    with bpy.context.temp_override(object=o, active_object=o, selected_objects=[o]): bpy.ops.object.modifier_apply(modifier=name)

def picture(path, h=1.9, w=700, yaws=(25, 205), back=4.6, mid=0.5):
    """a quick look, front and back, side by side"""
    sc = bpy.context.scene; sc.render.engine = "BLENDER_EEVEE"; sc.render.resolution_x = w; sc.render.resolution_y = w
    wd = bpy.data.worlds.new("w"); sc.world = wd; wd.use_nodes = True; bg = wd.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (.45, .45, .5, 1); bg.inputs[1].default_value = 0.8
    for v, e in (((-3, -4, 5), 330), ((4, -2, 2), 90), ((1, 4, 4), 160)):
        l = bpy.data.lights.new("l", "AREA"); l.energy = e; l.size = 2; lo = bpy.data.objects.new("l", l); sc.collection.objects.link(lo); lo.location = v; lo.rotation_euler = (Vector((0, 0, h / 2)) - Vector(v)).to_track_quat("-Z", "Y").to_euler()
    sc.view_settings.view_transform = "AgX"
    for i, yaw in enumerate(yaws):
        c = bpy.data.objects.new("c", bpy.data.cameras.new("c")); sc.collection.objects.link(c); sc.camera = c; c.data.lens = 70
        a = math.radians(yaw); p = Vector((math.sin(a) * back, -math.cos(a) * back, h * 0.62)); c.location = p; c.rotation_euler = (Vector((0, 0, h * mid)) - p).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = path + "-%d.png" % i; bpy.ops.render.render(write_still=True)

def reset(fine=1):
    global FINE
    FINE = fine
    bpy.ops.wm.read_factory_settings(use_empty=True); parts.clear(); mats.clear(); SKIN.clear()
