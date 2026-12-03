#!/usr/bin/env python3
"""Écrans principaux : images « après » webp et mesures après depuis audit/after-m.json."""
import json, os, re, sys
from PIL import Image
D = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, D)
S = json.load(open(f'{D}/report/sizes.json')); C = json.load(open(f'{D}/audit/compare.json')); A = json.load(open(f'{D}/audit/after-m.json'))
src = open(f'{D}/report/build.py').read()
FI = src[src.index('FICHES = ['):src.index('\nPRIOS')]
items = re.findall(r"dict\(id='([^']+)', nav='[^']+', before='([^']+)', after='([^']+)'(?:, extra_before='([^']+)')?(?:, extra_after='([^']+)')?", FI)
def webp(name, p):
    im = Image.open(p).convert('RGB'); im.save(f'{D}/report/img/{name}.webp', 'WEBP', quality=80, method=6); S[name] = list(im.size)
def m(v):
    return {'ovf': len(v['overflow']) + (1 if v.get('docOverflowX', 0) > 0 else 0), 'coll': 0, 'small': len(v['small']), 'pills': len(v['pills']),
            'stripes': len(v['stripes']), 'uneq': len([u for u in v['unequal'] if not u['group'].startswith('div.tags')]), 'wrap': len(v['wrapped']), 'contrast': len(v['lowContrast']),
            'sp': v['spacingValues'], 'fonts': v['fontStyles']}
for fid, before, after, eb, ea in items:
    for vp in ('tablet', 'mobile'):
        webp(f'apres-{vp}-{after}', f'{D}/audit/after/{vp}-{after}.png')
        if f'{vp}/{after}' in A: C[f'{vp}/{before}']['after'] = m(A[f'{vp}/{after}'])
        else: print('pas de mesure', vp, after)
    if ea: webp(f'apres-mobile-{ea}', f'{D}/audit/after/mobile-{ea}.png')
    print(fid, before, after, eb, ea, {k: (C[f'tablet/{before}']['after'][k], C[f'mobile/{before}']['after'][k]) for k in ('ovf','small','pills','stripes','uneq','wrap','contrast')})
webp('hero-apres', f'{D}/audit/after/tablet-journee.png')
json.dump(S, open(f'{D}/report/sizes.json', 'w'), indent=0); json.dump(C, open(f'{D}/audit/compare.json', 'w'), indent=1)
