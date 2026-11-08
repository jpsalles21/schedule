#!/usr/bin/env python3
"""Original background landscape: fractal terrain, a lake and a dusk sky.

No photo goes in here: everything comes from the seed below, so the result is ours.
Usage: python3 wallpaper.py <output.png|webp> [width]
"""
import sys

import numpy as np
from PIL import Image

OUT = sys.argv[1] if len(sys.argv) > 1 else "wallpaper.webp"
W = int(sys.argv[2]) if len(sys.argv) > 2 else 2000
H = W * 5 // 8

N = 2048  # terrain texture
CELL = 30.0  # meters per texel
SEED = 11
FOV = 52.0
HORIZON = 0.66  # height of the horizon in the image, from the top
CAM = np.array([0.0, 42.0, -1500.0])
PEAK = 3700.0

rng = np.random.default_rng(SEED)


def normalize(v):
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a + (b - a) * t


def color(value):
    """sRGB hex to linear."""
    c = np.array([int(value[i : i + 2], 16) for i in (1, 3, 5)]) / 255
    return np.where(c < 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


SUN = normalize(np.array([-0.78, 0.13, 0.44]))
SUN_FLAT = normalize(np.array([SUN[0], 0.0, SUN[2]]))
SUNLIGHT = color("#ffa86e") * 2.6
SKYLIGHT = color("#7083ee") * 0.62


# Noise -------------------------------------------------------------------------

FX = np.fft.fftfreq(N)[:, None] * N
FY = np.fft.rfftfreq(N)[None, :] * N
FREQ = np.hypot(FX, FY)


def band(freq, width=0.5):
    """Periodic noise concentrated around `freq` cycles per map."""
    env = np.exp(-0.5 * (np.log(FREQ + 1e-6) - np.log(freq)) ** 2 / width**2)
    env[0, 0] = 0
    n = np.fft.irfft2(env * np.fft.rfft2(rng.standard_normal((N, N))), s=(N, N))
    return n / n.std()


def blur(tex, sigma):
    env = np.exp(-2 * (np.pi * FREQ * sigma / N) ** 2)
    return np.fft.irfft2(env * np.fft.rfft2(tex), s=(N, N))


def fbm(freq, octaves):
    n = sum(band(freq * 2**i) * 0.55**i for i in range(octaves))
    return n / n.std()


def ridged(freq, octaves):
    height, weight, amp = np.zeros((N, N)), np.ones((N, N)), 1.0
    for i in range(octaves):
        ridge = 1 - np.clip(np.abs(band(freq * 2**i)) / 1.7, 0, 1)
        signal = ridge * ridge * weight
        height += signal * amp
        weight = np.clip(signal * 2.1, 0, 1)
        amp *= 0.52
    return height / height.max()


# Terrain -----------------------------------------------------------------------

print("terrain")
XS = (np.arange(N) - N / 2) * CELL
ZS = (np.arange(N) - N / 2) * CELL
GX, GZ = np.meshgrid(XS, ZS)

shore = fbm(14, 5)
detail = fbm(90, 4)
mass = 0.62 + 0.38 * smooth(-1.4, 1.2, band(3.5))
terrain = ridged(4.5, 8) ** 1.05 * mass

# A lake in the middle of a valley: walls near the sides and the range at the back.
side = smooth(1000, 5600, np.abs(GX) + shore * 420)
far = smooth(3400, 11000, GZ + shore * 700)
behind = smooth(-1000, -6000, GZ)
wall = np.maximum.reduce([side, far, behind])
foot = smooth(0.0, 0.16, wall)
height = wall**1.15 * terrain * PEAK + foot * (70 + 45 * detail) - (1 - foot) * 40
height = mix(height, blur(height, 2.5), 1 - smooth(300, 1400, height))

dhdx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / (2 * CELL)
dhdz = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / (2 * CELL)
NORMALS = normalize(np.dstack([-dhdx, np.ones_like(height), -dhdz]))
TOP = float(height.max())

print("shadows")
occluder = np.full_like(height, -1e9)
tangent = SUN[1] / np.hypot(SUN[0], SUN[2])
for k in range(2, 900, 3):
    dist = k * CELL
    dx = int(round(SUN_FLAT[0] * k))
    dz = int(round(SUN_FLAT[2] * k))
    occluder = np.maximum(occluder, np.roll(height, (-dz, -dx), (0, 1)) - dist * tangent)
SHADOW = smooth(-70, 70, height - occluder)
OCCLUSION = 1 - 0.75 * smooth(0, 900, blur(height, 26) - height)

WAVE_A, WAVE_B = band(800, 0.6), band(800, 0.6)
CLOUD = fbm(5, 6)
ALBEDO_NOISE = fbm(60, 4)


def sample(tex, x, z, cell=CELL):
    u = (x / cell + N / 2) % N
    v = (z / cell + N / 2) % N
    i0, j0 = u.astype(np.int32), v.astype(np.int32)
    fu, fv = u - i0, v - j0
    i1, j1 = (i0 + 1) % N, (j0 + 1) % N
    if tex.ndim == 3:
        fu, fv = fu[:, None], fv[:, None]
    top = tex[j0, i0] * (1 - fu) + tex[j0, i1] * fu
    bottom = tex[j1, i0] * (1 - fu) + tex[j1, i1] * fu
    return top * (1 - fv) + bottom * fv


# Sky ---------------------------------------------------------------------------

STOPS = [
    (0.00, "#ffd5a0"),
    (0.035, "#ffb48f"),
    (0.10, "#f58ba0"),
    (0.20, "#a877c6"),
    (0.34, "#5868c0"),
    (0.60, "#2b3f92"),
    (1.00, "#172a6b"),
]
COOL_STOPS = [
    (0.00, "#cfa9c8"),
    (0.035, "#b796cd"),
    (0.10, "#8c86d2"),
    (0.20, "#6474c8"),
    (0.34, "#4560b6"),
    (0.60, "#27398a"),
    (1.00, "#152567"),
]


def ramp(stops, x):
    return np.stack(
        [
            np.interp(x, [s[0] for s in stops], [color(s[1])[c] for s in stops])
            for c in range(3)
        ],
        axis=-1,
    )


def sky(rd):
    up = np.clip(rd[:, 1], 0, 1)
    flat = normalize(rd * np.array([1, 0, 1]) + np.array([0, 1e-6, 0]))
    toward = np.clip(flat @ SUN_FLAT * 0.5 + 0.5, 0, 1)[:, None]
    warm = smooth(0.25, 0.95, toward)
    base = mix(ramp(COOL_STOPS, up), ramp(STOPS, up), warm)

    glow = np.clip(normalize(rd) @ SUN, 0, 1)[:, None]
    base = base + color("#ff9a5c") * (glow**24 * 0.9 + glow**180 * 1.6)

    # Thin clouds on a high plane, lit from below by the sun.
    high = rd[:, 1] > 0.004
    if high.any():
        scale = 7000 / np.maximum(rd[high, 1], 0.012)
        density = sample(CLOUD, rd[high, 0] * scale * 0.34, rd[high, 2] * scale, 120.0)
        cover = smooth(0.25, 1.5, density) * smooth(0.012, 0.09, rd[high, 1])
        cover = (cover * 0.82)[:, None]
        lit = mix(color("#8f79c4"), color("#ffb69a"), warm[high])
        base[high] = mix(base[high], lit, cover)
    return base


# Ray marching ------------------------------------------------------------------


def march(origin, rd, limit):
    """Distance to the terrain for each ray, `inf` when it misses."""
    count = rd.shape[0]
    hit = np.full(count, np.inf)
    t = np.full(count, 12.0)
    active = np.arange(count)
    while active.size:
        step = np.maximum(4.0, t[active] * 0.0045)
        t[active] += step
        p = origin[active] + rd[active] * t[active, None]
        ground = sample(height, p[:, 0], p[:, 2])
        inside = p[:, 1] <= ground
        if inside.any():
            ids = active[inside]
            lo, hi = t[ids] - step[inside], t[ids]
            for _ in range(6):
                mid = (lo + hi) / 2
                q = origin[ids] + rd[ids] * mid[:, None]
                below = q[:, 1] <= sample(height, q[:, 0], q[:, 2])
                hi = np.where(below, mid, hi)
                lo = np.where(below, lo, mid)
            hit[ids] = hi
        done = inside | (t[active] > limit[active]) | ((rd[active, 1] > 0) & (p[:, 1] > TOP))
        active = active[~done]
    return hit


def shade(origin, rd, t):
    p = origin + rd * t[:, None]
    x, z = p[:, 0], p[:, 2]
    n = normalize(sample(NORMALS, x, z))
    alt = p[:, 1]
    flat = n[:, 1]
    grain = sample(ALBEDO_NOISE, x, z)

    albedo = np.tile(color("#5c6078"), (t.size, 1))
    albedo = mix(albedo, color("#7c7486"), smooth(-0.6, 0.8, grain)[:, None])
    trees = smooth(1250, 800, alt + grain * 180) * smooth(0.5, 0.78, flat)
    albedo = mix(albedo, color("#1a3844"), trees[:, None])
    snow = smooth(1050, 1750, alt + grain * 380) * smooth(0.3, 0.56, flat)
    albedo = mix(albedo, color("#f5f7ff"), snow[:, None])

    direct = np.clip(n @ SUN, 0, 1) * sample(SHADOW, x, z)
    ambient = (0.45 + 0.55 * flat) * sample(OCCLUSION, x, z)
    lit = albedo * (SUNLIGHT * direct[:, None] + SKYLIGHT * ambient[:, None])

    fog_dir = normalize(rd * np.array([1, 0.15, 1]) + np.array([0, 0.012, 0]))
    fog = 1 - np.exp(-((t / 42000) ** 1.25))
    return mix(lit, sky(fog_dir), fog[:, None])


# Image ------------------------------------------------------------------------

print("rays", W, H)
focal = W / 2 / np.tan(np.radians(FOV / 2))
px, py = np.meshgrid(np.arange(W) + 0.5, np.arange(H) + 0.5)
rays = normalize(
    np.dstack([(px - W / 2) / focal, (H * HORIZON - py) / focal, np.ones_like(px)])
).reshape(-1, 3)

origin = np.tile(CAM, (rays.shape[0], 1))
down = rays[:, 1] < 0
water_t = np.full(rays.shape[0], np.inf)
water_t[down] = CAM[1] / -rays[down, 1]
limit = np.minimum(water_t, 60000.0)

hit = march(origin, rays, limit)
image = np.zeros_like(rays)

ground = np.isfinite(hit)
image[ground] = shade(origin[ground], rays[ground], hit[ground])

water = ~ground & down
air = ~ground & ~down
image[air] = sky(rays[air])

print("reflection")
ids = np.flatnonzero(water)
point = CAM + rays[ids] * water_t[ids, None]
reach = np.clip(1600 / np.maximum(water_t[ids], 1), 0.1, 1)
ripple_x = sample(WAVE_A, point[:, 0] * 0.3, point[:, 2], 1.5)
ripple_z = sample(WAVE_B, point[:, 0] * 0.3, point[:, 2], 1.5)
normal = normalize(
    np.stack([ripple_x * 0.0025 * reach, np.ones_like(reach), ripple_z * 0.006 * reach], axis=-1)
)
bounce = rays[ids] - 2 * (rays[ids] * normal).sum(axis=1, keepdims=True) * normal
bounce[:, 1] = np.maximum(bounce[:, 1], 0.0015)
bounce = normalize(bounce)
start = point + np.array([0, 0.5, 0])
back = march(start, bounce, np.full(ids.size, 60000.0))
mirror = sky(bounce)
found = np.isfinite(back)
mirror[found] = shade(start[found], bounce[found], back[found])
cosine = np.clip(-rays[ids, 1], 0, 1)
fresnel = np.clip(0.09 + 0.91 * (1 - cosine) ** 4.2, 0, 1)[:, None]
image[ids] = mix(color("#10264f") * 0.8, mirror, fresnel)

# Development ---------------------------------------------------------------------

print("development")
pixels = image.reshape(H, W, 3)
pixels = pixels * 0.9
pixels = (pixels * (2.51 * pixels + 0.03)) / (pixels * (2.43 * pixels + 0.59) + 0.14)
pixels = np.clip(pixels, 0, 1)
pixels = np.where(pixels < 0.0031308, pixels * 12.92, 1.055 * pixels ** (1 / 2.4) - 0.055)

luma = pixels[..., 0] * 0.2126 + pixels[..., 1] * 0.7152 + pixels[..., 2] * 0.0722
pixels = np.clip(luma[..., None] + (pixels - luma[..., None]) * 1.12, 0, 1)

cx, cy = (px / W - 0.5) * 2, (py / H - 0.5) * 2
pixels = pixels * (1 - 0.14 * (cx**2 + cy**2)[..., None] ** 1.4)

picture = Image.fromarray((np.clip(pixels, 0, 1) * 255 + 0.5).astype(np.uint8))
if OUT.endswith(".webp"):
    picture.save(OUT, quality=84, method=6)
else:
    picture.save(OUT)
print("done", OUT)
