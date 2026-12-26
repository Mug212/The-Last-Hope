"""Packs the broadleaf trees' and forest plants' pictures into assets/trees/. Run after tools/blender/leafy.py"""
import numpy as np
from PIL import Image, ImageEnhance
from scipy.ndimage import distance_transform_edt
S, W, O = 'assets/source/models/', 'assets/source/work/', 'assets/trees/'
def bleed(rgb, a): i = distance_transform_edt(a < .5, return_distances=False, return_indices=True); return rgb[tuple(i)]
q = np.asarray(Image.open(W + 'spray.png').convert('RGBA')).astype(float); a = q[..., 3] / 255.; Image.fromarray(np.dstack([bleed(q[..., :3], a), q[..., 3]]).astype('u1')).save(O + 'leafy_leaf.webp', quality=86, alpha_quality=90, exact=True)
Image.open(f'{S}tree_small_02/textures/tree_small_02_diff_1k.jpg').convert('RGB').resize((512, 512), Image.LANCZOS).save(O + 'leafy_wood.webp', quality=84)
# Four plants share one picture, a quarter each. Texture space starts at the bottom in Blender
A = np.zeros((1024, 1024, 4), 'u1')
for k, (f, sat) in enumerate((('fern_02', 1.1), ('nettle_plant', 1.), ('shrub_01', 1.05), ('shrub_04', 1.))):
    c = ImageEnhance.Color(Image.open(f'{S}{f}/textures/{f}_diff_1k.jpg').convert('RGB')).enhance(sat).resize((512, 512), Image.LANCZOS); al = np.asarray(Image.open(f'{S}{f}/textures/{f}_alpha_1k.png').convert('L').resize((512, 512), Image.LANCZOS)); x, y = k % 2 * 512, (1 - k // 2) * 512
    A[y:y + 512, x:x + 512] = np.dstack([bleed(np.asarray(c), al / 255.), al])
Image.fromarray(A).save(O + 'plants.webp', quality=86, alpha_quality=88, exact=True)
names = ['walnut', 'poplar', 'apricot']
for mode, name in (('color', 'leafy_far'), ('normal', 'leafy_far_n')):
    A = np.zeros((512 * len(names), 2048, 4), 'u1')
    for r, n in enumerate(names):
        for k in range(8): p = np.asarray(Image.open(f'{W}{n}_{mode}_{k}.png').convert('RGBA')).astype(float); A[r * 512:r * 512 + 512, k * 256:k * 256 + 256] = np.dstack([bleed(p[..., :3], p[..., 3] / 255 * 1.6), p[..., 3]]).astype('u1')
    if mode == 'color': Image.fromarray(A).save(f'{O}{name}.webp', quality=86, alpha_quality=88, exact=True)
    else: Image.fromarray(A[..., :3]).resize((1024, 256 * len(names)), Image.LANCZOS).save(f'{O}{name}.webp', quality=86)
