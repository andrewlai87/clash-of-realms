"""Repack the pictures in a .glb (or loose .jpg files) as high-quality WebP, at full size.

    Blender -b --factory-startup --python webp.py -- in.glb out.glb [in.jpg out.webp ...]

Blender's Python is used because it comes with OpenImageIO. A picture that would drift
visibly from the original (under GOOD dB) is packed as a full-colour JPEG or, failing
that, exactly, pixel for pixel. See-through pictures are left as they are, and so is any
that would not get at least a tenth smaller. Prints how far each one is from the original.
"""
import json, math, os, struct, sys, tempfile
import numpy as np
import OpenImageIO as oiio

GOOD = 37
COLOUR, NORMAL, JPEG = 90, 94, 95        # quality; normal maps show errors sooner


def pixels(path):
    f = oiio.ImageInput.open(path)
    s = f.spec()
    a = f.read_image(oiio.UINT8).reshape(s.height, s.width, s.nchannels)
    f.close()
    return a


def save(p, path, how):
    spec = oiio.ImageSpec(p.shape[1], p.shape[0], p.shape[2], oiio.UINT8)
    for k, v in how.items():
        spec.attribute(k, v)
    o = oiio.ImageOutput.create(path)
    if not o.open(path, spec) or not o.write_image(p):
        raise RuntimeError(o.geterror())
    o.close()
    e = ((p.astype(float) - pixels(path)[:, :, :3]) ** 2).mean()
    return open(path, "rb").read(), 10 * math.log10(65025 / max(e, 1e-6))


def pack(src, normal):
    """bytes of any picture -> (new bytes, their type, PSNR in dB, shape)"""
    with tempfile.TemporaryDirectory() as d:
        a = os.path.join(d, "a.png" if src[:4] == b"\x89PNG" else "a.jpg")
        open(a, "wb").write(src)
        p = pixels(a)
        shape = p.shape
        if shape[2] == 4 and p[:, :, 3].min() == 255:
            p = p[:, :, :3]
        if p.shape[2] in (2, 4):          # really see-through: its hidden edges matter, so hands off
            return src, None, 99, shape
        if p.shape[2] == 1:
            p = np.repeat(p, 3, 2)
        p = np.ascontiguousarray(p)
        w, db = save(p, d + "/b.webp", {"compression": "webp:%d" % (NORMAL if normal else COLOUR), "webp:method": 6})
        if db >= GOOD:
            return w, "webp", db, shape
        # WebP stores colour at half size, which blurs busy pictures; a full-colour JPEG doesn't
        w, db = save(p, d + "/c.jpg", {"compression": "jpeg:%d" % JPEG, "jpeg:subsampling": "4:4:4"})
        if db >= GOOD:
            return w, "jpeg", db, shape
        return save(p, d + "/d.webp", {"compression": "lossless:100"})[0], "webp", 99, shape


def glb(src, dst):
    b = open(src, "rb").read()
    n = struct.unpack("<I", b[12:16])[0]
    g, blob = json.loads(b[20:20 + n]), b[28 + n:]
    normals = {g["textures"][m["normalTexture"]["index"]]["source"] for m in g.get("materials", []) if "normalTexture" in m}
    views, new = g["bufferViews"], {}
    for i, im in enumerate(g.get("images", [])):
        v = views[im["bufferView"]]
        at = v.get("byteOffset", 0)
        old = blob[at:at + v["byteLength"]]
        w, kind, db, shape = pack(old, i in normals)
        better = kind and len(w) < 0.9 * len(old)
        print("  %-10s %4dx%-4d %d channels %6.0f KB -> %5.0f KB %s %.1f dB%s" % (
            "normal map" if i in normals else "colour", shape[1], shape[0], shape[2],
            len(old) / 1024, len(w) / 1024, kind, db, "" if better else "  (left alone)"))
        if better:
            new[im["bufferView"]] = w
            im["mimeType"] = "image/" + kind
            for t in g["textures"]:
                if kind == "webp" and t.get("source") == i:
                    del t["source"]
                    t.setdefault("extensions", {})["EXT_texture_webp"] = {"source": i}
    if any("extensions" in t for t in g["textures"]):
        for k in ("extensionsUsed", "extensionsRequired"):
            g[k] = sorted(set(g.get(k, [])) | {"EXT_texture_webp"})
    out = bytearray()
    for i, v in enumerate(views):
        at = v.get("byteOffset", 0)
        d = new.get(i) or blob[at:at + v["byteLength"]]
        while len(out) % 4:
            out.append(0)
        v["byteOffset"], v["byteLength"] = len(out), len(d)
        out += d
    while len(out) % 4:
        out.append(0)
    g["buffers"][0]["byteLength"] = len(out)
    j = json.dumps(g, separators=(",", ":")).encode()
    j += b" " * (-len(j) % 4)
    with open(dst, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 28 + len(j) + len(out)))
        f.write(struct.pack("<I4s", len(j), b"JSON") + j)
        f.write(struct.pack("<I4s", len(out), b"BIN\0") + out)


args = sys.argv[sys.argv.index("--") + 1:]
for src, dst in zip(args[::2], args[1::2]):
    if src.endswith(".glb"):
        glb(src, dst)
    else:
        w, kind, db, _ = pack(open(src, "rb").read(), "_nor" in src)
        open(dst, "wb").write(w)
        print("  %s %.1f dB" % (kind, db))
    print("%-24s %6.0f KB -> %6.0f KB" % (os.path.basename(src), os.path.getsize(src) / 1024, os.path.getsize(dst) / 1024))
