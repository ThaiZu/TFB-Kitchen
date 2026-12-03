import os
from PIL import Image, ImageDraw, ImageFont
D = os.path.dirname(os.path.abspath(__file__))
F = lambda s, b=False: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans%s.ttf' % ('-Bold' if b else ''), s)
BOARDS = [
 ('01-ouvrir', 'Ouvrir la journée', ['pd-open'], [['jp-ouvrir']]),
 ('02-nuit', 'Production de nuit', ['pd-night'], [['jp-nuit']]),
 ('03-manques', 'Manques à l’ouverture : jeter ou rétablir', ['pd-shortages', 'pd-shortages-low'], [['jp-manques']]),
 ('04-stock', 'Stock actuel de la journée ouverte', ['pd-stock'], [['jp-stock']]),
 ('05-rajouter', 'Rajouter : un produit ou de la production', ['pd-add-2', 'pd-add-3'], [['jp-ajout-choix'], ['jp-ajout']]),
 ('06-retirer', 'Retirer : enregistrer une perte', ['pd-waste', 'pd-waste-low'], [['jp-perte']]),
 ('07-compter', 'Compter le stock', ['pd-count-walk', 'pd-count'], [['jp-comptage'], ['jp-compter']]),
 ('08-demain', 'Préparer le lendemain', ['pd-prepare', 'pd-batch'], [['jp-demain'], ['jp-demain-lot']]),
 ('09-cloture', 'Clôture : à jeter ou pour demain', ['pd-closing', 'pd-closing-walk'], [['jp-cloture']]),
 ('10-dechets', 'Clôture : confirmer les déchets', ['pd-closing-confirm', 'pd-closing-final'], [['jp-dechets']]),
 ('11-cloturee', 'Journée clôturée', ['pd-closed'], [['jp-close']]),
 ('12-retard', 'Clôture en retard', ['pd-late'], [['jp-retard']]),
 ('13-erreur', 'Enregistrement non confirmé', ['pd-retry'], [['jp-stock-erreur']]),
 ('14-pilote-ouverture', 'Mode pilote : ouverture sans contrôle des manques', ['pd-pilot-open', 'pd-pilot-review'], [['jp-ouvrir']]),
 ('15-pilote-cloture', 'Mode pilote : la clôture sans mouvement de stock', ['pd-pilot-start', 'pd-pilot-ssl', 'pd-pilot-keep'], [['jp-pilote'], ['jp-pilote-compter']]),
 ('16-pilote-fin', 'Mode pilote : résumé du rebut et journée clôturée', ['pd-pilot-total', 'pd-pilot-closed'], [['jp-pilote-resume'], ['jp-pilote-close']]),
]
def load(p):
    if not os.path.exists(p): return None
    im = Image.open(p).convert('RGB'); return im.resize((im.width // 2, im.height // 2), Image.LANCZOS)
GAP, PAD = 24, 32
for key, title, befores, afters in BOARDS:
    rows = []
    # Aujourd'hui : tablette du premier état + mobiles de tous les états
    t = load(f'{D}/audit/annot/tablet-{befores[0]}.png')
    ms = [load(f'{D}/audit/annot/mobile-{b}.png') for b in befores]
    rows.append(('Aujourd’hui', [x for x in [t] + ms if x]))
    for i, grp in enumerate(afters):
        a = grp[0]
        rows.append(('Proposition' if i == 0 else 'Proposition, suite', [x for x in [load(f'{D}/audit/after/tablet-{a}.png'), load(f'{D}/audit/after/mobile-{a}.png')] if x]))
    W = max(sum(i.width for i in ims) + GAP * (len(ims) - 1) for _, ims in rows) + 2 * PAD
    H = 90 + sum(56 + max(i.height for i in ims) + 40 for _, ims in rows) + PAD
    c = Image.new('RGB', (W, H), '#f4efe9'); d = ImageDraw.Draw(c)
    d.text((PAD, 28), title, fill='#2b2420', font=F(40, True))
    y = 90
    for lab, ims in rows:
        d.text((PAD, y + 10), lab, fill='#97182c' if lab.startswith('Prop') else '#675e56', font=F(28, True)); y += 56
        x = PAD
        for im in ims:
            c.paste(im, (x, y)); d.rectangle([x - 1, y - 1, x + im.width, y + im.height], outline='#d9d0c7'); x += im.width + GAP
        y += max(i.height for i in ims) + 40
    c.save(f'{D}/prod/{key}.png', optimize=True)
    print(key, c.size)
