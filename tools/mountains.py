"""Mountain ring around a valley: ridged noise carved by simulated water. Writes assets/landscape/. Run: python tools/mountains.py"""
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates, zoom
rng = np.random.default_rng(41)
N, SIZE = 1024, 6000.0          # grid, metres
CELL = SIZE / N
SUN = np.array([-60, 26.2, 40.]); SUN /= np.linalg.norm(SUN)   # same as the game's sun

def noise(freq):
    g = rng.random((freq + 3, freq + 3)); c = np.linspace(0, freq, N, endpoint=False) + 1
    return map_coordinates(g, np.meshgrid(c, c, indexing='ij'), order=3)
yy, xx = np.mgrid[0:N, 0:N]; X = (xx + .5) * CELL - SIZE / 2; Z = (yy + .5) * CELL - SIZE / 2
wx, wz = (noise(5) - .5) * 700, (noise(5) - .5) * 700
def warped(f): return map_coordinates(noise(f), [(yy + wz / CELL) % (N - 1), (xx + wx / CELL) % (N - 1)], order=1)
h, amp, prev = np.zeros((N, N)), 1.0, 1.0
for f in (5, 10, 21, 43, 87, 170):
    r = (1 - np.abs(warped(f) * 2 - 1)) ** 2; h += r * amp * prev; prev = np.clip(r * 1.6, 0, 1); amp *= .5
h = (h - h.min()) / (h.max() - h.min())
R = np.hypot(X, Z * .92); ang = np.arctan2(X, -Z)
ring = np.clip((R - 430) / 1250, 0, 1); ring = ring * ring * (3 - 2 * ring)
gap = np.maximum(np.exp(-((ang - .12) / .2) ** 2) * .55, np.exp(-((ang + 2.16) / .34) ** 2) * .72)   # the valley runs on past the range, and lies open to the low sun
h = ring * (110 + 720 * h ** 1.35) * (1 - gap)

# Hydraulic erosion, many drops at once
def sample(a, x, y):
    i, j = x.astype(int), y.astype(int); u, v = x - i, y - j
    return (a[j, i] * (1 - u) + a[j, i + 1] * u) * (1 - v) + (a[j + 1, i] * (1 - u) + a[j + 1, i + 1] * u) * v
for batch in range(36):
    n = 14000; x, y = rng.random(n) * (N - 3) + 1, rng.random(n) * (N - 3) + 1
    dx = dy = np.zeros(n); sp, water, sed = np.ones(n), np.ones(n), np.zeros(n); live = np.ones(n, bool)
    for _ in range(48):
        i, j = x.astype(int), y.astype(int); u, v = x - i, y - j
        a, b, c, d = h[j, i], h[j, i + 1], h[j + 1, i], h[j + 1, i + 1]
        gx, gy = (b - a) * (1 - v) + (d - c) * v, (c - a) * (1 - u) + (d - b) * u
        dx, dy = dx * .1 - gx * .9, dy * .1 - gy * .9; L = np.hypot(dx, dy) + 1e-9; dx, dy = dx / L, dy / L
        h0 = sample(h, x, y); nx, ny = x + dx, y + dy
        live &= (nx > 1) & (nx < N - 3) & (ny > 1) & (ny < N - 3); nx, ny = np.where(live, nx, x), np.where(live, ny, y)
        dh = sample(h, nx, ny) - h0; cap = np.maximum(-dh, .05) * sp * water * 2.2
        dep = np.where(dh > 0, np.minimum(dh, sed), np.where(sed > cap, (sed - cap) * .3, -np.minimum((cap - sed) * .32, np.maximum(-dh, 0)))) * live
        for oj, oi, w in ((0, 0, (1 - u) * (1 - v)), (0, 1, u * (1 - v)), (1, 0, (1 - u) * v), (1, 1, u * v)): np.add.at(h, (j + oj, i + oi), dep * w)
        sed -= dep; sp = np.sqrt(np.maximum(sp * sp - dh * .35, .05)); sp = np.minimum(sp, 6); water *= .98; x, y = nx, ny
h = h * .35 + gaussian_filter(h, 1.0) * .65

# Two-times detail for the normal map only
M = N * 2; H = zoom(h, 2, order=3, grid_mode=True, mode='nearest'); c2 = CELL / 2
steep = np.clip(np.hypot(*np.gradient(H, c2)) - .35, 0, 1)
d1 = zoom(noise(341 if N > 341 else 200), 2, order=1); d2 = rng.random((M, M)); d2 = gaussian_filter(d2, 1.1); d2 = (d2 - d2.mean()) / d2.std()
H += steep * ((1 - np.abs(d1 * 2 - 1)) * 7 + d2 * .5)
gz, gx = np.gradient(H, c2); nrm = np.dstack([-gx, np.ones_like(gx), -gz]); nrm /= np.linalg.norm(nrm, axis=2, keepdims=True)
slope = np.degrees(np.arccos(nrm[..., 1]))
# Sun shadow by marching towards the light, softened
S = np.ones((M, M)); step = 3.0; k = np.arange(1, 210) * step; ys, xs = np.mgrid[0:M, 0:M].astype(np.float32)
hs = H.astype(np.float32); horiz = np.hypot(SUN[0], SUN[2]); ux, uz, t = SUN[0] / horiz, SUN[2] / horiz, SUN[1] / horiz
low = np.full((M // 2, M // 2), 9e3, np.float32); hh = hs[::2, ::2]; ys2, xs2 = np.mgrid[0:M // 2, 0:M // 2].astype(np.float32)
for q in k:
    o = map_coordinates(hh, [ys2 + uz * q / 2, xs2 + ux * q / 2], order=1, mode='nearest'); low = np.minimum(low, (hh + t * q * c2 - o) / (q * c2) * 34)
S = zoom(np.clip(low + .5, 0, 1), 2, order=1)
ao = np.clip(1 - np.maximum(gaussian_filter(H, 14) - H, 0) / 42, .45, 1) * np.clip(1 - np.maximum(gaussian_filter(H, 3) - H, 0) / 9, .6, 1)
patch = zoom(noise(60), 2, order=1); streak = np.clip(d1, 0, 1)
snow = 1 / (1 + np.exp((slope - (47 + (patch - .5) * 16 + (streak - .5) * 14 + np.clip(H / 70, 0, 9))) / 2.6))
forest = np.clip((330 + (patch - .5) * 260 - H) / 70, 0, 1) * np.clip((44 - slope) / 8, 0, 1) * np.clip((streak * .6 + patch * .8 - .34) * 5, 0, 1)
u8 = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)
Image.fromarray(np.dstack([u8(nrm[..., 0] * .5 + .5), u8(nrm[..., 2] * .5 + .5), u8(ao)])).save('assets/landscape/mountain_normal.webp', quality=88, method=6)
Image.fromarray(np.dstack([u8(snow), u8(forest), u8(S)])).save('assets/landscape/mountain_mask.webp', quality=86, method=6)
# Polar mesh heights: 640 directions by 72 rings, denser near the valley
A, Q = 640, 72; r = 400 + (2950 - 400) * (np.linspace(0, 1, Q) ** 1.35); a = np.arange(A) / A * 2 * np.pi
px, pz = np.sin(a)[:, None] * r, -np.cos(a)[:, None] * r
P = map_coordinates(gaussian_filter(h, .6), [(pz + SIZE / 2) / CELL - .5, (px + SIZE / 2) / CELL - .5], order=1, mode='nearest')
np.clip(P * 32, 0, 65535).astype('<u2').tofile('assets/landscape/mountains.bin')
print('height max', h.max().round(), 'mean ring', P[:, 40].mean().round())
# Preview: shaded relief
sh = np.clip((nrm @ SUN), 0, 1) * S * .8 + .25 * ao; al = snow[..., None] * np.array([.93, .95, 1]) + (1 - snow[..., None]) * np.array([.3, .3, .32]); al = al * (1 - forest[..., None] * .8)
Image.fromarray(u8(al * sh[..., None])).resize((900, 900)).save('assets/source/mountain_preview.png')
