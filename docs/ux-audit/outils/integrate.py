#!/usr/bin/env python3
"""Intègre les pages des groupes a, b, c : images webp, tailles, mesures avant/après, textes -> report/new/all.json."""
import json, os, sys
from PIL import Image
D = os.path.dirname(os.path.abspath(__file__))
S = json.load(open(f'{D}/report/sizes.json')); C = json.load(open(f'{D}/audit/compare.json'))
def webp(name, src):
    im = Image.open(src).convert('RGB'); im.save(f'{D}/report/img/{name}.webp', 'WEBP', quality=80, method=6); S[name] = list(im.size)
def m(v):
    return {'ovf': len(v['overflow']) + (1 if v.get('docOverflowX', 0) > 0 else 0), 'coll': 0, 'small': len(v['small']), 'pills': len(v['pills']),
            'stripes': len(v['stripes']), 'uneq': len(v['unequal']), 'wrap': len(v['wrapped']), 'contrast': len(v['lowContrast']),
            'sp': v.get('spacingValues'), 'fonts': v.get('fontStyles')}
ALL, problems = [], []
for g in sys.argv[1:] or 'abc':
    p = f'{D}/report/new/{g}.json'
    if not os.path.exists(p): problems.append(f'{g}: pas de textes'); continue
    B = json.load(open(f'{D}/audit/before-{g}.json')); A = json.load(open(f'{D}/audit/after-{g}.json'))
    for f in json.load(open(p)):
        for vp in ('tablet', 'mobile'):
            webp(f'avant-{vp}-{f["before"]}', f'{D}/audit/annot/{vp}-{f["before"]}.png')
            webp(f'apres-{vp}-{f["after"]}', f'{D}/audit/after/{vp}-{f["after"]}.png')
            C[f'{vp}/{f["before"]}'] = {'before': m(B[f'{vp}/{f["before"]}']), 'after': m(A[f'{vp}/{f["after"]}'])}
        if f.get('extra_before'): webp(f'avant-mobile-{f["extra_before"]}', f'{D}/audit/annot/mobile-{f["extra_before"]}.png')
        if f.get('extra_after'): webp(f'apres-mobile-{f["extra_after"]}', f'{D}/audit/after/mobile-{f["extra_after"]}.png')
        f.pop('data', None); ALL.append(f)
        print(g, f['id'], {k: (C[f'tablet/{f["before"]}']['after'][k], C[f'mobile/{f["before"]}']['after'][k]) for k in ('ovf', 'small', 'pills', 'stripes', 'uneq', 'wrap', 'contrast')})
json.dump(S, open(f'{D}/report/sizes.json', 'w'), indent=0); json.dump(C, open(f'{D}/audit/compare.json', 'w'), indent=1)
json.dump(ALL, open(f'{D}/report/new/all.json', 'w'), ensure_ascii=False, indent=1)
print(len(ALL), 'fiches', problems)
