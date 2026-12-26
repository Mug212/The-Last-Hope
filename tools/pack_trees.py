"""Packs tree textures and far pictures into assets/trees/. Run after tools/blender/trees.py"""
import numpy as np, os
from PIL import Image
from scipy.ndimage import distance_transform_edt
S, W, O = 'assets/source/models/', 'assets/source/work/', 'assets/trees/'
def bleed(rgb, a):   # spread colour under the transparent part, so edges do not go dark
    i = distance_transform_edt(a < .5, return_distances=False, return_indices=True); return rgb[tuple(i)]
for kind, f, t, w in (('young', 'fir_sapling_medium', 'twigs', 'branches'), ('tall', 'fir_tree_01', 'twig', 'bark')):
    o = lambda n: np.asarray(Image.open(f'{S}{f}/textures/{f}_{n}_1k.png').convert('RGB'))
    a = o(f'{t}_alpha')[..., 0] / 255.; Image.fromarray(np.dstack([bleed(o(f'{t}_diff'), a), (a * 255).astype('u1')])).save(f'{O}{kind}_leaf.webp', quality=88, alpha_quality=90, exact=True)
    Image.fromarray(o(f'{t}_nor_gl')).resize((512, 512), Image.LANCZOS).save(f'{O}{kind}_leaf_n.webp', quality=86)
    Image.fromarray(o(f'{w}_diff')).save(f'{O}{kind}_wood.webp', quality=84); Image.fromarray(o(f'{w}_nor_gl')).resize((512, 512), Image.LANCZOS).save(f'{O}{kind}_wood_n.webp', quality=86)
if os.path.exists(f'{W}young_a_color_0.png'):
    names = ['young_a', 'young_b', 'young_c', 'tall_a', 'tall_b', 'tall_c']; sheet = {}
    for mode in ('color', 'normal'):
        A = np.zeros((512 * 6, 256 * 8, 4), np.uint8)
        for r, n in enumerate(names):
            for k in range(8):
                q = np.asarray(Image.open(f'{W}{n}_{mode}_{k}.png').convert('RGBA')).astype(float); al = q[..., 3] / 255.
                A[r * 512:r * 512 + 512, k * 256:k * 256 + 256] = np.dstack([bleed(q[..., :3], al * 1.6), q[..., 3]]).astype('u1')
        sheet[mode] = A
    Image.fromarray(sheet['color']).save(f'{O}far.webp', quality=86, alpha_quality=88, exact=True); Image.fromarray(sheet['normal'][..., :3]).resize((1024, 1536), Image.LANCZOS).save(f'{O}far_n.webp', quality=86)
