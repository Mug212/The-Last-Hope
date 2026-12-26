"""Packs scanned surfaces and the photographed sky for the game. Run after `npm run assets:fetch`: python tools/pack_materials.py"""
import numpy as np, os
from PIL import Image, ImageEnhance
S, O = 'assets/source/textures/', 'assets/materials/'
import sys
MATS = {  # game name: scan, size, saturation, brightness
    'snow': ('snow_02', 1024, .5, 1.0), 'concrete': ('concrete_wall_008', 1024, .45, .95), 'wood': ('weathered_planks', 1024, .9, 1.35), 'metal': ('green_metal_rust', 1024, .7, .9),
    'grating': ('metal_grate_rusty', 512, .55, .7), 'gravel': ('gravel_floor_02', 1024, .8, .8), 'earth': ('brown_mud_rocks_01', 1024, .9, 1.0), 'grass': ('withered_grass', 1024, .9, .85), 'rock': ('rock_face_03', 1024, .3, .75),
    'hessian': ('hessian_230', 512, .8, .9), 'leather': ('brown_leather', 512, .75, .8), 'wool': ('poly_wool_herringbone', 512, 1, 1), 'cloth': ('denim_fabric', 512, .0, .9), 'rust': ('rusty_metal_02', 512, .8, .8),
    'meadow': ('leafy_grass', 1024, .95, 1.0), 'litter': ('brown_mud_leaves_01', 1024, .8, .8), 'stone': ('stone_wall', 1024, .6, .95), 'brick': ('medieval_red_brick', 1024, .75, .9), 'tin': ('corrugated_iron', 1024, .3, 1.15)}
only = [a for a in sys.argv[1:] if a in MATS]   # names after the script pack just those
for k, (src, size, sat, bri) in ({} if 'sky' in sys.argv else {n: MATS[n] for n in only} if only else MATS).items():
    c = Image.open(f'{S}{src}/diff.jpg').convert('RGB'); c = ImageEnhance.Brightness(ImageEnhance.Color(c).enhance(sat)).enhance(bri)
    if k == 'snow':   # keep the crust, lose the twigs that would give the tiling away
        a = np.asarray(c).astype(float); lum = a.mean(2, keepdims=True); m = np.median(lum); a = a * np.where(lum < m - 14, (m - 14 + (lum - m + 14) * .18) / np.maximum(lum, 1), 1); c = Image.fromarray(np.clip(a * 1.22, 0, 255).astype('u1'))
    c.resize((size, size), Image.LANCZOS).save(f'{O}{k}_c.webp', quality=84); Image.open(f'{S}{src}/nor.jpg').convert('RGB').resize((size, size), Image.LANCZOS).save(f'{O}{k}_n.webp', quality=86); Image.open(f'{S}{src}/arm.jpg').convert('RGB').resize((512, 512), Image.LANCZOS).save(f'{O}{k}_r.webp', quality=82)
if only: sys.exit()
# Sky: upper half only, square-root coded so 8 bits are enough. Turned and stretched so its sun stands where the game's sun stands
def read_hdr(p):
    f = open(p, 'rb')
    while f.readline().strip() != b'': pass
    h, w = [int(x) for x in f.readline().split()[1::2]]; d = np.frombuffer(f.read(), np.uint8); o = np.empty((h, w, 4), np.uint8); i = 0
    for y in range(h):
        i += 4
        for c in range(4):
            x = 0
            while x < w:
                n = int(d[i])
                if n > 128: o[y, x:x + n - 128, c] = d[i + 1]; x += n - 128; i += 2
                else: o[y, x:x + n, c] = d[i + 1:i + 1 + n]; x += n; i += n + 1
    return o[..., :3].astype(np.float32) * np.ldexp(1., o[..., 3].astype(int) - 136)[..., None].astype(np.float32)
a = read_hdr('assets/source/hdri/table_mountain_1_puresky/table_mountain_1_puresky.hdr'); h, w, _ = a.shape; L = a.mean(2); sy, sx = np.unravel_index(np.argmax(L), L.shape); sx /= w; had = 90 - 180 * sy / h; SUN_UP = 20.
print('photographed sun at', round(had, 1), 'degrees')
want = (np.arctan2(40, -60) / (2 * np.pi) + .5) % 1   # three.js: u = atan(z, x) / 2pi + 0.5
a = np.roll(a, int(round((want - sx) * w)), axis=1)
el = 90 - 180 * (np.arange(h) + .5) / h; src = np.where(el > SUN_UP, had + (el - SUN_UP) * (90 - had) / (90 - SUN_UP), np.where(el > 0, el * had / SUN_UP, el)); rows = np.clip((90 - src) / 180 * h - .5, 0, h - 1.001); r0 = rows.astype(int); fr = (rows - r0)[:, None, None].astype(np.float32); a = a[r0] * (1 - fr) + a[r0 + 1] * fr
grey = a @ np.array([.25, .6, .15], np.float32); a = grey[..., None] + (a - grey[..., None]) * .62   # winter air: less colour
a *= .34 / np.median(a[int(h * .1):int(h * .45)].mean(2)); top = a[:int(h * .53)]
Image.fromarray((np.sqrt(np.clip(top / 6., 0, 1)) * 255 + .5).astype('u1')).save('assets/landscape/sky.webp', quality=90, method=6)
# Soft light from everywhere: small, sun taken out (the game adds its own), sunlit snow below the horizon
b = np.minimum(a, 3.).reshape(64, h // 64, 128, w // 128, 3).mean((1, 3)); b[33:] = b[:32].mean((0, 1)) * .55 + np.array([.10, .098, .095])
e = np.maximum(b.max(2), 1e-6); m, x = np.frexp(e); q = np.dstack([b * (m / e)[..., None] * 256, x + 128]).clip(0, 255).astype('u1')
with open('assets/landscape/ambient.hdr', 'wb') as f: f.write(b'#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 64 +X 128\n' + q.tobytes())
print('sky sun u', round(want, 4), 'horizon colour', a[int(h * .485)].mean(0).round(3), 'zenith', a[:80].mean((0, 1)).round(3), 'ambient mean', b.mean((0, 1)).round(3))
t = a[:h * 53 // 100] * 1.2; Image.fromarray((np.clip(t / (1 + t * .5), 0, 1) ** (1 / 2.2) * 255).astype('u1')).resize((1600, 424)).save('assets/source/work/sky.png')
