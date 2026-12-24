"""Blend four 360-degree Poly Haven photos into the land around the board.

    Blender -b --python landscape.py -- <folder with the photos> <landscape.jpg> <grass.jpg>

The middle of the picture is behind the Ivory Order: snowy peaks and pine forest
(lago_disola) under a blue sky, rising from a green meadow (alps_field). Its two
ends are behind the Obsidian Legion: bare hills (kiara_1_dawn) out of the sun,
under storm cloud (fouriesburg_mountain_cloudy) lit red from below. In between,
each land's hills run down into the ground, so the two meet in a low valley and
nothing shows through anything else. Only the band from 12 degrees below the
horizon to 65 above is kept: nothing outside it is ever seen.

The grass is a patch of the same meadow seen from straight above, made to repeat.
"""
import bpy, sys, numpy as np

folder, out_land, out_grass = sys.argv[sys.argv.index("--") + 1:]
W, LOW, HIGH = 6144, -12.0, 65.0
H = int(W * (HIGH - LOW) / 360)


def load(name):                                  # rows from the top, linear light
    im = bpy.data.images.load("%s/%s.jpg" % (folder, name))
    w, h = im.size
    a = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(a)
    bpy.data.images.remove(im)
    a = a.reshape(h, w, 4)[::-1, :, :3]
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4).astype(np.float32)


def save(a, path, quality):
    h, w, _ = a.shape
    s = np.clip(a, 0, 1)
    px = np.ones((h, w, 4), np.float32)
    px[..., :3] = np.where(s <= 0.0031308, s * 12.92, 1.055 * s ** (1 / 2.4) - 0.055)
    im = bpy.data.images.new("out", w, h)
    im.pixels.foreach_set(px[::-1].ravel())
    im.filepath_raw, im.file_format = path, "JPEG"
    im.save(quality=quality)


def sample(a, u, el):                            # u in turns, el in degrees, same shape
    h, w, _ = a.shape
    x = (u % 1.0) * w - 0.5
    y = np.clip((90 - el) / 180 * h - 0.5, 0, h - 1.001)
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = (x - x0)[..., None].astype(np.float32), (y - y0)[..., None].astype(np.float32)
    x1, x0, y1 = (x0 + 1) % w, x0 % w, y0 + 1
    return (a[y0, x0] * (1 - fx) + a[y0, x1] * fx) * (1 - fy) + (a[y1, x0] * (1 - fx) + a[y1, x1] * fx) * fy


def cover(a, x0, y0, x1, y1, dx):
    """Hide something that doesn't belong under a copy of what is dx beside it."""
    gx, gy = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1))
    soft = np.clip(np.minimum(np.minimum(gx - x0, x1 - 1 - gx), np.minimum(gy - y0, y1 - 1 - gy)) / 6.0, 0, 1)[..., None]
    a[y0:y1, x0:x1] = a[y0:y1, x0:x1] * (1 - soft) + a[y0:y1, x0 + dx:x1 + dx] * soft


ramp = lambda lo, hi, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - lo) / (hi - lo), 0, 1))
lum = lambda c: c @ np.array([0.2126, 0.7152, 0.0722], np.float32)
mix = lambda a, b, t: a * (1 - t) + b * t
rgb = lambda *c: np.array(c, np.float32)

col = (np.arange(W) + 0.5) / W
rows = HIGH - (np.arange(H) + 0.5) / H * (HIGH - LOW)
u, el = np.tile(col, (H, 1)), np.tile(rows[:, None], (1, W))
away = np.abs(col - 0.5)                         # 0 behind Ivory, 0.5 behind Obsidian


def ridge(view, top, drop):
    """Elevation, per column, at which the sky of a view gives way to land."""
    L = np.log(lum(view) + 1e-4)
    at = lambda deg: int((HIGH - deg) / (HIGH - LOW) * H)
    a, b = at(top), at(-2)
    step = L[a - 6:b - 6] - L[a:b] > drop
    e = np.where(step.any(0), step.argmax(0), b - a) + a + 2
    e = np.array([np.median(np.take(e, range(i - 9, i + 10), mode="wrap")) for i in range(W)])
    return rows[np.clip(e.astype(int), 0, H - 1)]


def sunk(photo, turn, top, drop, sink, floor=-90):
    """A land, lowered by `sink` degrees per column: its colour, and where it is."""
    edge = ridge(sample(photo, u + turn, el), top, drop)
    down = np.tile(sink, (H, 1))
    where = np.clip((edge[None, :] - down - el) / 0.13 + 0.5, 0, 1)[..., None]
    return sample(photo, u + turn, np.maximum(el, floor) + down), where, edge


alps, meadow = load("lago_disola"), load("alps_field")
hills, storm = load("kiara_1_dawn"), load("fouriesburg_mountain_cloudy")

cover(meadow, 1850, 2030, 1935, 2190, 95)         # a signpost

# --- the two skies
TURN = 0.205                                     # the snowy peaks straight behind Ivory
wide = sample(alps, u + TURN, el)
bright, bright_at, bright_edge = sunk(alps, TURN, 50, 0.42, 30 * np.clip((away - 0.12) / 0.15, 0, None) ** 1.25, 0.5)
bright_at = bright_at * (away < 0.235)[None, :, None]
bluish = ramp(1.25, 1.6, bright[..., 2] / (bright[..., 0] + 0.01)) * ramp(0.05, 0.14, lum(bright)) * (away > 0.14)
bright_at = bright_at * (1 - bluish)[..., None]  # no old sky left between the trees
clear = (el > bright_edge[None, :] + 3) & (away < 0.3)[None, :]
open_sky = np.stack([np.nanmedian(np.where(clear, wide[..., c], np.nan), axis=1) for c in range(3)], -1)
known = ~np.isnan(open_sky[:, 0])
for c in range(3):                               # down to the ground, where hills always hide it
    open_sky[:, c] = np.interp(-rows, -rows[known], open_sky[known, c])
over = ramp(1.0, 7.0, el - bright_edge[None, :])[..., None]
blue = mix(open_sky[:, None, :], wide, over)
blue = blue * rgb(0.68, 0.92, 1.16)

facing = np.cos(2 * np.pi * (u - 0.5))           # 1 behind Ivory, -1 behind Obsidian
cloud = lum(sample(storm, u + 0.30, 6 + el * 0.92))
lo, hi = np.percentile(cloud[rows > 4], [3, 99])
cloud = np.clip((cloud - lo) / (hi - lo), 0, 1.2) ** 1.7
under = np.exp(-np.maximum(el, 0) / 6.5) * np.clip(-facing, 0, 1) ** 1.5
heavy = cloud[..., None] * rgb(0.36, 0.28, 0.46) + 0.010
heavy = heavy * (1 - 0.55 * ramp(20, 65, el))[..., None]
heavy += (under * (0.10 + 1.15 * cloud))[..., None] * rgb(0.85, 0.11, 0.05)
# the storm's edge follows its own clouds rather than a straight line
day = ramp(-0.42, 0.50, facing + (0.5 - np.clip(cloud, 0, 1)) * 0.55)[..., None]
sky = mix(heavy, blue, day)

# --- the two lands, running down to meet each other
dark, dark_at, _ = sunk(hills, 0.0393, 16, 0.42, 12 * ramp(0.27, 0.17, away))
lit = ramp(0.33, 0.24, away)[None, :, None]
dark = dark * mix(rgb(0.34, 0.24, 0.27), rgb(0.62, 0.60, 0.50), lit)
bright = bright * mix(rgb(1.12, 1.16, 1.12), rgb(0.62, 0.60, 0.62), ramp(0.13, 0.25, away)[None, :, None])
view = mix(sky, dark, dark_at)
view = mix(view, bright, bright_at)

# --- the ground: meadow on one side, dark mist on the other
field = sample(meadow, u + 0.02, np.minimum(el - 1.6, -0.5)) * rgb(0.95, 1.04, 0.9)
field = mix(field, rgb(0.30, 0.42, 0.42), 0.30 * ramp(-4, 0.5, el)[..., None])
gloom = np.broadcast_to(rgb(0.022, 0.012, 0.022), field.shape)
ground = mix(gloom, field, ramp(0.33, 0.17, away)[None, :, None])
roll = 0.45 * np.sin(19 * u) + 0.25 * np.sin(47 * u + 2) + 0.3          # the meadow is not quite flat
grassy = ramp(0.33, 0.255, away)[None, :]
low = mix(1 - ramp(-5.5, 0.5, el), 1 - ramp(-0.3, 0.7, el - roll), grassy)[..., None]
land = mix(view, ground, low)
cover(land, 2796, 1040, 2826, 1112, 34)          # ski-run markers
cover(land, 3308, 1018, 3338, 1046, 34)
save(land, out_land, 82)

# --- the grass, from above
N, SIZE, FAR, TALL = 1024, 2.3, 2.0, 1.6          # pixels, metres across, metres away, camera height
M = N + 200
gx, gy = np.meshgrid(((np.arange(M) + 0.5) / N - 0.5) * SIZE, FAR + (0.5 - (np.arange(M) + 0.5) / N) * SIZE)
patch = sample(meadow, 0.53 + np.arctan2(gx, gy) / (2 * np.pi), -np.degrees(np.arctan2(TALL, np.hypot(gx, gy))))
smooth = patch.copy()                            # take out broad light and dark, so repeats don't show
for axis in (0, 1):
    k = 161
    pad = np.concatenate([np.repeat(smooth.take([0], axis), k // 2, axis), smooth, np.repeat(smooth.take([-1], axis), k // 2, axis)], axis)
    c = np.cumsum(np.concatenate([np.zeros_like(pad.take([0], axis)), pad], axis), axis, dtype=np.float64)
    n = smooth.shape[axis]
    smooth = ((c.take(range(k, k + n), axis) - c.take(range(n), axis)) / k).astype(np.float32)
patch = patch / (smooth + 1e-3) * mix(smooth, patch.mean((0, 1)), 0.8)
for axis in (0, 1):                              # fold the spare edge back over the start
    t = ramp(0, 1, np.arange(200) / 199.0).reshape((-1, 1, 1) if axis == 0 else (1, -1, 1))
    head, tail = patch.take(range(200), axis), patch.take(range(N, N + 200), axis)
    body = patch.take(range(200, N), axis)
    patch = np.concatenate([mix(tail, head, t), body], axis)
print("grass colour", patch.mean((0, 1)))
save(patch, out_grass, 78)
