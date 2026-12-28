"""slim.py file.glb ... : stores directions, picture coordinates and weights in small whole numbers, which is a third of the size"""
import json, struct, sys
import numpy as np
T = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}; W = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
for path in sys.argv[1:]:
    d = open(path, "rb").read(); n = struct.unpack("<I", d[12:16])[0]; g = json.loads(d[20:20 + n]); blob = d[28 + n:]; out = bytearray(); views = []
    if "KHR_mesh_quantization" in g.get("extensionsUsed", []): continue
    def put(b, **kw):
        while len(out) % 4: out.append(0)
        views.append(dict(buffer=0, byteOffset=len(out), byteLength=len(b), **kw)); out.extend(b); return len(views) - 1
    def get(i):
        a = g["accessors"][i]; v = g["bufferViews"][a["bufferView"]]; k = W[a["type"]]
        return np.frombuffer(blob, T[a["componentType"]], a["count"] * k, v.get("byteOffset", 0) + a.get("byteOffset", 0)).reshape(-1, k)
    kind = {}
    for m in g["meshes"]:
        for p in m["primitives"]:
            for k, i in p["attributes"].items(): kind[i] = k
            kind[p["indices"]] = "INDEX"
    for i, a in enumerate(g["accessors"]):
        x = get(i); k = kind.get(i, ""); a.pop("byteOffset", None)
        if k == "NORMAL":
            q = np.zeros((len(x), 4), np.int8); q[:, :3] = np.round(x * 127); a.update(componentType=5120, normalized=True); a["bufferView"] = put(q.tobytes(), byteStride=4, target=34962)
        elif k.startswith("TEXCOORD") and x.min() >= -1e-4 and x.max() <= 1.0001:
            a.update(componentType=5123, normalized=True); a["bufferView"] = put(np.round(np.clip(x, 0, 1) * 65535).astype(np.uint16).tobytes(), byteStride=4, target=34962)
        elif k.startswith("WEIGHTS"):
            q = np.round(x * 255).astype(int); q[np.arange(len(q)), q.argmax(1)] += 255 - q.sum(1); a.update(componentType=5121, normalized=True); a["bufferView"] = put(q.astype(np.uint8).tobytes(), byteStride=4, target=34962)
        else: a["bufferView"] = put(x.tobytes(), **({"target": 34963} if k == "INDEX" else {"byteStride": x.itemsize * x.shape[1], "target": 34962} if k else {}))
        if k in ("NORMAL",) or k.startswith(("TEXCOORD", "WEIGHTS")): a.pop("min", None); a.pop("max", None)
    for im in g["images"]: v = g["bufferViews"][im["bufferView"]]; o = v.get("byteOffset", 0); im["bufferView"] = put(blob[o:o + v["byteLength"]])
    while len(out) % 4: out.append(0)
    g["bufferViews"] = views; g["buffers"] = [{"byteLength": len(out)}]
    for k in ("extensionsUsed", "extensionsRequired"): g[k] = sorted({*g.get(k, []), "KHR_mesh_quantization"})
    j = json.dumps(g, separators=(",", ":")).encode(); j += b" " * (-len(j) % 4)
    open(path, "wb").write(struct.pack("<4sII", b"glTF", 2, 28 + len(j) + len(out)) + struct.pack("<I4s", len(j), b"JSON") + j + struct.pack("<I4s", len(out), b"BIN\0") + out)
    print(path.split("/")[-1], len(d) // 1024, "->", (28 + len(j) + len(out)) // 1024, "KB")
