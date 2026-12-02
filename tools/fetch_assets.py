#!/usr/bin/env python3
"""Download CC0 assets from Poly Haven (https://polyhaven.com) and build the game's
asset folder: tiling PBR textures, foliage card atlases composited from photoscanned
leaf/twig/grass atlases, and raw glTF models (polygon reduction is done afterwards by
tools/process_models.mjs).

Usage:  python3 tools/fetch_assets.py [cache_dir]
All Poly Haven assets are CC0 (public domain)."""
import json, os, sys, math, random, urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageFilter, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets')
CACHE = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, '.asset-cache')
UA = {'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) game-asset-fetch'}
API = 'https://api.polyhaven.com/files/'

# tiling textures: name -> (output name, resolution)
TEXTURES = {
    'sparse_grass': ('ground_grass', '2k'),
    'coast_sand_01': ('ground_sand', '2k'),
    'forest_ground_04': ('ground_dirt', '2k'),
    'rock_wall_02': ('ground_rock', '2k'),
    'pine_bark': ('bark_pine', '1k'),
    'bark_brown_02': ('bark_broadleaf', '1k'),
    'weathered_planks': ('build_wood', '1k'),
    'castle_wall_slates': ('build_stone', '1k'),
    'worn_corrugated_iron': ('build_metal', '1k'),
    'medieval_wood': ('build_door', '1k'),
    'rough_wood': ('build_twig', '1k'),
    'rusty_metal_02': ('rust', '1k'),
    'dirty_concrete': ('concrete', '1k'),
}
# models: name -> resolution of their textures
MODELS = {
    'rock_07': '1k', 'stone_01': '1k', 'rock_moss_set_01': '1k', 'rock_moss_set_02': '1k',
    'fern_02': '1k', 'barrel_03': '1k', 'wooden_crate_01': '1k', 'old_military_crate': '1k',
    'old_tyre': '1k', 'metal_jerrycan': '1k', 'stone_fire_pit': '1k', 'tree_stump_01': '1k', 'dead_tree_trunk': '1k',
    'hatchet': '1k', 'wooden_axe': '1k', 'wooden_hammer_01': '1k',
}


def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=180).read()


def fetch(url, path):
    if os.path.exists(path) and os.path.getsize(path) > 0:
        return path
    os.makedirs(os.path.dirname(path), exist_ok=True)
    data = get(url)
    with open(path + '.part', 'wb') as f:
        f.write(data)
    os.replace(path + '.part', path)
    return path


def files(name):
    p = os.path.join(CACHE, 'api', name + '.json')
    if not os.path.exists(p):
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, 'wb') as f:
            f.write(get(API + name))
    return json.load(open(p))


def save_jpg(img, path, size=None, q=88):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if size and img.size[0] != size:
        img = img.resize((size, size), Image.LANCZOS)
    img.convert('RGB').save(path, quality=q, optimize=True, progressive=True)


# ---------------------------------------------------------------- tiling textures
def do_texture(name):
    out, res = TEXTURES[name]
    f = files(name)
    maps = {'diff': f['Diffuse'][res]['jpg']['url'], 'nor': f['nor_gl'][res]['jpg']['url'], 'arm': f['arm'][res]['jpg']['url']}
    for k, url in maps.items():
        src = fetch(url, os.path.join(CACHE, 'tex', name, f'{k}_{res}.jpg'))
        dst = os.path.join(OUT, 'textures', f'{out}_{k}.jpg')
        if not os.path.exists(dst):
            save_jpg(Image.open(src), dst)
    return out


# ---------------------------------------------------------------- foliage atlases
def model_map(name, key, res='2k', fmt='png'):
    f = files(name)
    url = f[key][res][fmt]['url']
    return Image.open(fetch(url, os.path.join(CACHE, 'foliage', name, f'{key}_{res}.{fmt}')))


def bleed(rgba):
    """Fill transparent pixels with nearby colours so mipmaps don't get dark halos."""
    a = rgba.getchannel('A')
    rgb = rgba.convert('RGB')
    base = Image.new('RGB', rgba.size, (40, 50, 25))
    for r in (64, 24, 8, 2):
        blurred = rgb.copy()
        blurred.putalpha(a)
        small = blurred.resize((max(1, rgba.size[0] // r), max(1, rgba.size[1] // r)), Image.BILINEAR)
        # premultiply via composite over previous base
        up = small.resize(rgba.size, Image.BILINEAR)
        base = Image.alpha_composite(base.convert('RGBA'), up).convert('RGB')
    base.paste(rgb, mask=a.point(lambda v: 255 if v > 8 else 0))
    out = base.convert('RGBA')
    out.putalpha(a)
    return out


def bbox_alpha(alpha, box, thr=100):
    sub = alpha.crop(box).point(lambda v: 255 if v > thr else 0)
    bb = sub.getbbox()
    return (box[0] + bb[0], box[1] + bb[1], box[0] + bb[2], box[1] + bb[3])


def island_mask(alpha, seed=None, thr=60):
    """Mask containing only the opaque island connected to `seed` (default: the largest island)."""
    w, h = alpha.size
    sm = alpha.resize((w // 2, h // 2)).point(lambda v: 1 if v > thr else 0)
    sw, shh = sm.size
    px = sm.load()
    lab = [[0] * sw for _ in range(shh)]
    best, best_n, cur = 0, 0, 0
    seed_label = None
    for y in range(shh):
        for x in range(sw):
            if px[x, y] and not lab[y][x]:
                cur += 1; stack = [(x, y)]; lab[y][x] = cur; n = 0
                while stack:
                    cx, cy = stack.pop(); n += 1
                    for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                        if 0 <= nx < sw and 0 <= ny < shh and px[nx, ny] and not lab[ny][nx]:
                            lab[ny][nx] = cur; stack.append((nx, ny))
                if n > best_n: best_n, best = n, cur
    keep = best
    m = Image.new('L', (sw, shh), 0)
    mp = m.load()
    for y in range(shh):
        for x in range(sw):
            if lab[y][x] == keep: mp[x, y] = 255
    m = m.resize((w, h), Image.BILINEAR).filter(ImageFilter.MaxFilter(5))
    return Image.composite(alpha, Image.new('L', (w, h), 0), m)


def principal_angle(alpha):
    w, h = alpha.size
    px = alpha.load()
    sx = sy = sxx = syy = sxy = n = 0
    for y in range(0, h, 2):
        for x in range(0, w, 2):
            if px[x, y] > 128:
                n += 1; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y
    mx, my = sx / n, sy / n
    cxx, cyy, cxy = sxx / n - mx * mx, syy / n - my * my, sxy / n - mx * my
    return 0.5 * math.degrees(math.atan2(2 * cxy, cxx - cyy))


def pine_atlas():
    diff = model_map('pine_tree_01', 'twig_diff').convert('RGB')
    alpha = model_map('pine_tree_01', 'twig_alpha').convert('L')
    nor = model_map('pine_tree_01', 'twig_nor_gl').convert('RGB')
    W = diff.size[0]
    s = W / 512
    regions = [  # approximate windows (in 512 preview space) around the two twig cards
        (int(320 * s), int(170 * s), int(512 * s), int(265 * s)),
        (int(10 * s), int(15 * s), int(115 * s), int(232 * s)),
    ]
    atlas = Image.new('RGBA', (1024, 1024), (0, 0, 0, 0))
    natlas = Image.new('RGB', (1024, 1024), (128, 128, 255))
    for i, win in enumerate(regions):
        bb = bbox_alpha(alpha, win)
        d, a, nm = diff.crop(bb), alpha.crop(bb), nor.crop(bb)
        a = island_mask(a)
        ang = principal_angle(a)
        # rotate so the twig lies along +x with its stem (thicker end) on the left
        rgba = d.copy(); rgba.putalpha(a)
        rgba = rgba.rotate(ang, expand=True, resample=Image.BICUBIC)
        nm = nm.rotate(ang, expand=True, resample=Image.BICUBIC, fillcolor=(128, 128, 255))
        bb2 = rgba.getchannel('A').point(lambda v: 255 if v > 60 else 0).getbbox()
        rgba, nm = rgba.crop(bb2), nm.crop(bb2)
        # stem side: the column with more opaque pixels near the centre line at the ends
        ac = rgba.getchannel('A')
        w2, h2 = ac.size
        left = sum(ac.getpixel((x, h2 // 2)) > 100 for x in range(0, w2 // 10))
        right = sum(ac.getpixel((x, h2 // 2)) > 100 for x in range(w2 - w2 // 10, w2))
        if right > left:
            rgba = rgba.transpose(Image.FLIP_LEFT_RIGHT); nm = nm.transpose(Image.FLIP_LEFT_RIGHT)
        rgba = rgba.resize((1000, 500), Image.LANCZOS)
        nm = nm.resize((1000, 500), Image.LANCZOS)
        y = i * 512 + 6
        atlas.paste(rgba, (12, y), rgba)
        natlas.paste(nm, (12, y), rgba.getchannel('A'))
    atlas = bleed(atlas)
    os.makedirs(os.path.join(OUT, 'textures'), exist_ok=True)
    atlas.save(os.path.join(OUT, 'textures', 'pine_frond.png'), optimize=True)
    save_jpg(natlas, os.path.join(OUT, 'textures', 'pine_frond_nor.jpg'))


def components(alpha, thr=100, min_px=2000):
    """Bounding boxes of separate opaque islands (simple flood fill on a downscaled mask)."""
    small = alpha.resize((alpha.size[0] // 4, alpha.size[1] // 4)).point(lambda v: 1 if v > thr else 0)
    w, h = small.size
    px = small.load()
    seen = [[False] * w for _ in range(h)]
    out = []
    for y in range(h):
        for x in range(w):
            if px[x, y] and not seen[y][x]:
                stack = [(x, y)]; seen[y][x] = True
                x0 = x1 = x; y0 = y1 = y; n = 0
                while stack:
                    cx, cy = stack.pop(); n += 1
                    x0, x1, y0, y1 = min(x0, cx), max(x1, cx), min(y0, cy), max(y1, cy)
                    for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                        if 0 <= nx < w and 0 <= ny < h and px[nx, ny] and not seen[ny][nx]:
                            seen[ny][nx] = True; stack.append((nx, ny))
                if n * 16 >= min_px:
                    out.append((x0 * 4, y0 * 4, (x1 + 1) * 4, (y1 + 1) * 4, n))
    return out


def leaf_atlas(name, out_name, n_leaves, size_range, seed, twig=True, spread=0.42):
    diff = model_map('island_tree_02', 'leaves_diff').convert('RGB')
    alpha = model_map('island_tree_02', 'leaves_alpha').convert('L')
    leaves = []
    for (x0, y0, x1, y1, n) in components(alpha, min_px=4000):
        bw, bh = x1 - x0, y1 - y0
        fill = n * 16 / max(1, bw * bh)
        crop = diff.crop((x0, y0, x1, y1))
        mean = sum(crop.resize((1, 1)).getpixel((0, 0))) / 3
        if fill > 0.85 or mean > 170 or bh < bw:  # skip blank quads / stray specks
            continue
        rgba = crop; rgba.putalpha(island_mask(alpha.crop((x0, y0, x1, y1))))
        leaves.append(rgba)
    print('  leaves found:', len(leaves))
    rnd = random.Random(seed)
    S = 1024
    atlas = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    draw = ImageDraw.Draw(atlas)
    base = (S * 0.5, S * 0.97)
    tips = []
    if twig:
        for _ in range(6):
            a = rnd.uniform(-2.4, -0.7)
            L = rnd.uniform(0.45, 0.7) * S
            tip = (base[0] + math.cos(a) * L, base[1] + math.sin(a) * L)
            tips.append(tip)
            draw.line([base, tip], fill=(68, 52, 36, 255), width=7)
    for i in range(n_leaves):
        lf = rnd.choice(leaves)
        sc = rnd.uniform(*size_range) * S / max(lf.size)
        lf = lf.resize((max(1, int(lf.size[0] * sc)), max(1, int(lf.size[1] * sc))), Image.LANCZOS)
        # random brightness/hue variation
        k = rnd.uniform(0.75, 1.08)
        r, g, b, a = lf.split()
        r = r.point(lambda v: min(255, v * k * rnd.uniform(0.95, 1.05)))
        g = g.point(lambda v: min(255, v * k))
        b = b.point(lambda v: min(255, v * k * 0.95))
        lf = Image.merge('RGBA', (r, g, b, a))
        if tips and rnd.random() < 0.7:
            t = rnd.choice(tips); f = rnd.uniform(0.35, 1.0)
            cx, cy = base[0] + (t[0] - base[0]) * f, base[1] + (t[1] - base[1]) * f
            ang = math.degrees(math.atan2(t[1] - base[1], t[0] - base[0])) + rnd.uniform(-70, 70)
        else:
            ang_r = rnd.uniform(0, math.tau); rad = math.sqrt(rnd.random()) * S * spread
            cx, cy = S / 2 + math.cos(ang_r) * rad, S * 0.45 + math.sin(ang_r) * rad * 0.85
            ang = math.degrees(ang_r) + rnd.uniform(-50, 50)
        lf = lf.rotate(-ang - 90, expand=True, resample=Image.BICUBIC)
        atlas.alpha_composite(lf, (int(cx - lf.size[0] / 2), int(cy - lf.size[1] / 2)))
    atlas = bleed(atlas)
    atlas.save(os.path.join(OUT, 'textures', out_name + '.png'), optimize=True)


def grass_atlas():
    diff = model_map('grass_medium_01', 'Diffuse').convert('RGB')
    alpha = model_map('grass_medium_01', 'Alpha').convert('L')
    W, H = diff.size
    band = (0, int(H * 0.73), W, H)
    comps = [c for c in components(alpha.crop(band), thr=90, min_px=6000)
             if c[1] > H * 0.01 and (c[2] - c[0]) < W * 0.4 and (c[3] - c[1]) < H * 0.26]
    comps.sort(key=lambda c: -c[4])
    comps = comps[:3]
    print('  grass clumps:', [(c[0], c[1], c[2], c[3]) for c in comps])
    atlas = Image.new('RGBA', (1536, 512), (0, 0, 0, 0))
    for i, (x0, y0, x1, y1, n) in enumerate(comps):
        box = (x0, y0 + band[1], x1, y1 + band[1])
        rgba = diff.crop(box); rgba.putalpha(island_mask(alpha.crop(box), thr=40))
        rgba = rgba.resize((500, 500), Image.LANCZOS)
        atlas.alpha_composite(rgba, (i * 512 + 6, 6))
    atlas = bleed(atlas)
    atlas.save(os.path.join(OUT, 'textures', 'grass_atlas.png'), optimize=True)


# ---------------------------------------------------------------- models
def do_model(name):
    res = MODELS[name]
    f = files(name)['gltf'][res]['gltf']
    d = os.path.join(CACHE, 'models', name)
    fetch(f['url'], os.path.join(d, os.path.basename(f['url'])))
    for rel, info in f.get('include', {}).items():
        fetch(info['url'], os.path.join(d, rel))
    return name


ALPHA_MODELS = ['fern_02']


def alpha_textures(name):
    """The glTF downloads use JPG (no alpha); build an RGBA base colour from the PNG diffuse + alpha maps."""
    f = files(name)
    akey = next(k for k in f if k.lower() == 'alpha')
    dkey = next(k for k in f if k.lower() == 'diffuse')
    res = MODELS[name]
    d = Image.open(fetch(f[dkey][res]['png']['url'], os.path.join(CACHE, 'foliage', name, f'diff_{res}.png'))).convert('RGB')
    a = Image.open(fetch(f[akey][res]['png']['url'], os.path.join(CACHE, 'foliage', name, f'alpha_{res}.png'))).convert('L')
    rgba = d.copy(); rgba.putalpha(a)
    bleed(rgba).save(os.path.join(CACHE, 'models', name, 'diff_rgba.png'))


def main():
    os.makedirs(OUT, exist_ok=True)
    with ThreadPoolExecutor(8) as ex:
        for r in ex.map(do_texture, TEXTURES):
            print('texture', r)
        for r in ex.map(do_model, MODELS):
            print('model (raw)', r)
    for n in ALPHA_MODELS:
        alpha_textures(n); print('alpha', n)
    pine_atlas(); print('atlas pine_frond')
    leaf_atlas('island_tree_02', 'leaf_cluster', 230, (0.07, 0.115), 7, spread=0.36); print('atlas leaf_cluster')
    leaf_atlas('island_tree_02', 'bush_cluster', 200, (0.05, 0.09), 11, twig=False, spread=0.46); print('atlas bush_cluster')
    grass_atlas(); print('atlas grass')
    with open(os.path.join(OUT, 'CREDITS.md'), 'w') as fp:
        fp.write('# Asset credits\n\nAll textures and models in this folder come from [Poly Haven](https://polyhaven.com) and are licensed CC0 (public domain).\n\n')
        fp.write('Textures: ' + ', '.join(f'`{k}`' for k in TEXTURES) + '\n\n')
        fp.write('Models: ' + ', '.join(f'`{k}`' for k in MODELS) + '\n\n')
        fp.write('Foliage atlases were composited from `pine_tree_01`, `island_tree_02` and `grass_medium_01`.\n')


if __name__ == '__main__':
    main()
