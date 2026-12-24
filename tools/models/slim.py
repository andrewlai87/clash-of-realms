#!/usr/bin/env python3
"""Make a .glb smaller without changing how it looks.

    slim.py in.glb out.glb [clip name ...]

Drops animation clips other than those named (all are kept if none is), texture
coordinates no material reads, and anything left unreferenced; stores identical
data once; and reduces an animation track that never changes to a single key.
Pictures and the data that remains are copied byte for byte.
"""
import json, struct, sys

SIZE = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}
WIDTH = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def read(path):
    b = open(path, "rb").read()
    n = struct.unpack("<I", b[12:16])[0]
    return json.loads(b[20:20 + n]), b[28 + n:]


def slim(src, dst, clips):
    g, blob = read(src)
    acc, views = g["accessors"], g["bufferViews"]

    def data(i):
        a = acc[i]
        v = views[a["bufferView"]]
        w = SIZE[a["componentType"]] * WIDTH[a["type"]]
        at = v.get("byteOffset", 0) + a.get("byteOffset", 0)
        step = v.get("byteStride", w)
        if step == w:
            return blob[at:at + a["count"] * w]
        return b"".join(blob[at + k * step:at + k * step + w] for k in range(a["count"]))

    out, seen, new_views, new_acc = bytearray(), {}, [], []

    def view(b, target=None):
        key = (b, target)
        if key not in seen:
            while len(out) % 4:
                out.append(0)
            v = {"buffer": 0, "byteOffset": len(out), "byteLength": len(b)}
            if target:
                v["target"] = target
            out.extend(b)
            new_views.append(v)
            seen[key] = len(new_views) - 1
        return seen[key]

    made = {}

    def put(a, b, target=None):
        a = {k: v for k, v in a.items() if k not in ("bufferView", "byteOffset", "name")}
        a["bufferView"] = view(b, target)
        key = json.dumps(a, sort_keys=True)
        if key not in made:
            new_acc.append(a)
            made[key] = len(new_acc) - 1
        return made[key]

    keep = lambda i, target=None: put(acc[i], data(i), target)

    # which texture coordinate sets does each material read?
    def sets(m):
        found = {0}
        def walk(o, name=""):
            if isinstance(o, dict):
                if "index" in o and name.lower().endswith("texture"):
                    found.add(o.get("texCoord", 0))
                    if name == "occlusionTexture":
                        found.add(1)                    # three.js reads the second set for this one
                for k, v in o.items():
                    walk(v, k)
        walk(m)
        return found

    for mesh in g["meshes"]:
        for p in mesh["primitives"]:
            used = sets(g["materials"][p["material"]]) if "material" in p else {0}
            p["attributes"] = {k: keep(i, 34962) for k, i in p["attributes"].items()
                               if not k.startswith("TEXCOORD_") or int(k[9:]) in used}
            if "indices" in p:
                p["indices"] = keep(p["indices"], 34963)
            for t in p.get("targets", []):
                for k in t:
                    t[k] = keep(t[k], 34962)
    for s in g.get("skins", []):
        if "inverseBindMatrices" in s:
            s["inverseBindMatrices"] = keep(s["inverseBindMatrices"])

    if clips:
        g["animations"] = [a for a in g.get("animations", []) if a["name"] in clips]
        assert len(g["animations"]) == len(clips), "a clip is missing"
    for a in g.get("animations", []):
        ends = [acc[s["input"]]["max"][0] for s in a["samplers"]]
        long = ends.index(max(ends))                    # one full track must survive: it sets the clip's length
        done = {}
        for n, s in enumerate(a["samplers"]):
            i, o = s["input"], s["output"]
            values, count = data(o), acc[o]["count"]
            w = len(values) // count
            still = n != long and s.get("interpolation", "LINEAR") != "CUBICSPLINE" and values == values[:w] * count
            if still and count > 1:
                t = data(i)[:4]
                first = struct.unpack("<f", t)[0]
                s["input"] = put({**acc[i], "count": 1, "min": [first], "max": [first]}, t)
                s["output"] = put({k: v for k, v in {**acc[o], "count": 1}.items() if k not in ("min", "max")}, values[:w])
            else:
                s["input"], s["output"] = keep(i), keep(o)
        slot, order = {}, []
        for c in a["channels"]:                          # samplers that became identical
            key = json.dumps(a["samplers"][c["sampler"]], sort_keys=True)
            if key not in slot:
                slot[key] = len(order)
                order.append(a["samplers"][c["sampler"]])
            c["sampler"] = slot[key]
        a["samplers"] = order

    # pictures: only those a material reaches
    live = set()
    def tex(o, name=""):
        if isinstance(o, dict):
            if "index" in o and name.lower().endswith("texture"):
                live.add(o["index"])
            for k, v in o.items():
                tex(v, k)
    for m in g.get("materials", []):
        tex(m)
    wanted = {g["textures"][t]["source"] for t in live}
    images, place = [], {}
    for i, im in enumerate(g.get("images", [])):
        if i not in wanted:
            continue
        v = views[im["bufferView"]]
        at = v.get("byteOffset", 0)
        im = {**im, "bufferView": view(blob[at:at + v["byteLength"]])}
        place[i] = len(images)
        images.append(im)
    for i, t in enumerate(g.get("textures", [])):
        t["source"] = place.get(t["source"], 0)
    if images:
        g["images"] = images

    g["accessors"], g["bufferViews"] = new_acc, new_views
    while len(out) % 4:
        out.append(0)
    g["buffers"] = [{"byteLength": len(out)}]
    j = json.dumps(g, separators=(",", ":")).encode()
    j += b" " * (-len(j) % 4)
    open(dst, "wb").write(struct.pack("<4sII", b"glTF", 2, 28 + len(j) + len(out)) +
                          struct.pack("<I4s", len(j), b"JSON") + j + struct.pack("<I4s", len(out), b"BIN\0") + bytes(out))


if __name__ == "__main__":
    slim(sys.argv[1], sys.argv[2], set(sys.argv[3:]))
