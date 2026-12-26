"""Shrinks the textures inside the game's models so they fit in memory on an 8 GB laptop. Run after the Blender scripts: python tools/slim_glb.py [file.glb ...]
Identical pictures are stored once, normal and roughness maps get smaller than colour, and scenery drops its roughness maps (the game sets one value)."""
import glob, hashlib, io, json, struct, sys
from PIL import Image
def slim(path):
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); base = 28 + n; gun = 'props' not in path; V = j['bufferViews']
    role = {}
    for m in j.get('materials', []):
        p = m.get('pbrMetallicRoughness', {})
        if not gun: p.pop('metallicRoughnessTexture', None); m.pop('occlusionTexture', None); p['metallicFactor'] = 0; p['roughnessFactor'] = .92
        for k, t in (('c', p.get('baseColorTexture')), ('n', m.get('normalTexture')), ('r', p.get('metallicRoughnessTexture') or m.get('occlusionTexture'))):
            if t: role.setdefault(j['textures'][t['index']].get('source', j['textures'][t['index']].get('extensions', {}).get('EXT_texture_webp', {}).get('source')), k)
    chunks, views, seen, images, imap = [], [], {}, [], {}
    def put(d, old=None):
        off = sum(len(c) for c in chunks); chunks.append(d + b'\0' * (-len(d) % 4)); v = {k: x for k, x in (old or {}).items() if k not in ('byteOffset', 'byteLength', 'buffer')}; views.append({**v, 'buffer': 0, 'byteOffset': off, 'byteLength': len(d)}); return len(views) - 1
    data = lambda i: b[base + V[i].get('byteOffset', 0):][:V[i]['byteLength']]; vmap = {}
    for a in j['accessors']:
        i = a.get('bufferView')
        if i is not None: vmap.setdefault(i, None); vmap[i] = vmap[i] if vmap[i] is not None else put(data(i), V[i]); a['bufferView'] = vmap[i]
        s = a.get('sparse')
        for part in ((s['indices'], s['values']) if s else ()): k = part['bufferView']; vmap.setdefault(k, None); vmap[k] = vmap[k] if vmap[k] is not None else put(data(k), V[k]); part['bufferView'] = vmap[k]
    for i, im in enumerate(j.get('images', [])):
        if i not in role: continue
        d = data(im['bufferView']); h = hashlib.md5(d).hexdigest()
        if h not in seen:
            p = Image.open(io.BytesIO(d)); cap = {'c': 2048, 'n': 1024, 'r': 256}[role[i]] if 'soldier' in path else {'c': 1024, 'n': 1024, 'r': 256}[role[i]] if gun else {'c': 1024, 'n': 512, 'r': 512}[role[i]]
            if p.width > cap: p = p.resize((cap, cap * p.height // p.width), Image.LANCZOS); o = io.BytesIO(); p.save(o, 'WEBP', quality=88, method=5); d = o.getvalue(); im['mimeType'] = 'image/webp'
            im['bufferView'] = put(d); seen[h] = len(images); images.append(im)
        imap[i] = seen[h]
    # One texture entry per picture, so the loader uploads it once
    tmap, tex = {}, []
    for i, t in enumerate(j.get('textures', [])):
        s = t.get('source', t.get('extensions', {}).get('EXT_texture_webp', {}).get('source'))
        if s not in imap: continue
        k = imap[s]; hit = next((x for x, y in enumerate(tex) if y['_'] == k), None)
        if hit is None: hit = len(tex); tex.append({'_': k, 'sampler': t.get('sampler', 0), 'extensions': {'EXT_texture_webp': {'source': k}}} if images[k]['mimeType'] == 'image/webp' else {'_': k, 'sampler': t.get('sampler', 0), 'source': k})
        tmap[i] = hit
    for t in tex: t.pop('_')
    for m in j.get('materials', []):
        p = m.get('pbrMetallicRoughness', {})
        for t in (p.get('baseColorTexture'), p.get('metallicRoughnessTexture'), m.get('normalTexture'), m.get('occlusionTexture')):
            if t: t['index'] = tmap[t['index']]
    if images: j['images'], j['textures'] = images, tex
    blob = b''.join(chunks); j['bufferViews'] = views; j['buffers'] = [{'byteLength': len(blob)}]; s = json.dumps(j, separators=(',', ':')).encode(); s += b' ' * (-len(s) % 4)
    out = struct.pack('<III', 0x46546C67, 2, 28 + len(s) + len(blob)) + struct.pack('<II', len(s), 0x4E4F534A) + s + struct.pack('<II', len(blob), 0x004E4942) + blob
    open(path, 'wb').write(out); print(f'{path}: {len(b) / 1e6:.1f} -> {len(out) / 1e6:.1f} MB, {len(images)} pictures')
for f in sys.argv[1:] or glob.glob('assets/guns/*.glb') + glob.glob('assets/people/*.glb') + ['assets/props/nature.glb']: slim(f)
