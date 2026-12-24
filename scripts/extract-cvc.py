# Extract Chess Visualization Course exercises from the PDF: diagrams (Chess Alpha font),
# exercise text and the answer key. Output JSON for validation with chessops.
# Usage: python3 -I extract.py <book.pdf> <out.json>
import sys, re, json
import fitz

import os
# Chess Alpha letters: case only gives the square colour, so fold to lower case.
# The meaning of each letter comes from CVC_MAP (letters in the order white P N B R Q K, black p n b r q k).
MAP = os.environ.get('CVC_MAP', 'phbrqkojntwl')  # this book's font: h=N, b=B, j=n, n=b (found by testing all 24 mappings against the moves)
PIECES = {}
for c, p in zip(MAP, 'PNBRQKpnbrqk'):
    PIECES[c] = p; PIECES[c.upper()] = p
RAW = os.environ.get('CVC_RAW') == '1'
if RAW:
    PIECES = {c: c for c in 'abcdefghijklmnopqrstuvwxyz'}
    PIECES.update({c.upper(): c for c in 'abcdefghijklmnopqrstuvwxyz'})

def is_chess_font(font):
    # Book 1 embeds Chess Alpha under a Word subset name; Book 2 under its own name.
    return 'WRD_EMBED_SUB' in font or 'ChessAlpha' in font

def page_items(page):
    """Return chess glyphs [(ch, x0, y0, x1, y1)] and text lines [(text, x0, y0, x1, y1)]."""
    glyphs, lines = [], []
    d = page.get_text('rawdict')
    for b in d['blocks']:
        for l in b.get('lines', []):
            txt, box = [], None
            for s in l['spans']:
                chess = is_chess_font(s['font'])
                for ch in s['chars']:
                    c = ch['c']
                    x0, y0, x1, y1 = ch['bbox']
                    if chess or ord(c) >= 0xF000:
                        o = ord(c) - 0xF000 if ord(c) >= 0xF000 else ord(c)
                        glyphs.append((chr(o) if o >= 0 else c, x0, y0, x1, y1))
                    else:
                        txt.append(c)
                        box = [x0, y0, x1, y1] if box is None else [min(box[0], x0), min(box[1], y0), max(box[2], x1), max(box[3], y1)]
            t = ''.join(txt)
            if t.strip() and box:
                lines.append((t, *box))
    return glyphs, lines

def diagrams(glyphs):
    """Find 8x8 boards from their top border (chr 0x31, then 0x32 x8, then 0x33).
    Each of the 8 rows below starts with a left border: 0x34, or a rank label 0xC0..0xC7."""
    out = []
    tops = [g for g in glyphs if g[0] == '1']
    for t in tops:
        x0, ytop = t[1], t[4]
        w = t[3] - t[1]
        lefts = sorted([g for g in glyphs if abs(g[1] - x0) < 4 and g[2] >= ytop - 1 and g[2] - ytop < 14 * w
                        and (g[0] == '4' or 0xC0 <= ord(g[0]) <= 0xC7)], key=lambda g: g[2])
        # de-duplicate rows by y
        rows = []
        for g in lefts:
            if not rows or g[2] - rows[-1][2] > w * 0.5:
                rows.append(g)
        if len(rows) < 8:
            continue
        rows = rows[:8]
        placement = {}
        for idx, lab in enumerate(rows):
            r = 8 - idx
            yc = (lab[2] + lab[4]) / 2
            for g in glyphs:
                if g[0] in PIECES and g[1] >= lab[3] - 0.5 and abs((g[2] + g[4]) / 2 - yc) < w * 0.35:
                    f = round((g[1] - lab[3]) / w)
                    if 0 <= f < 8:
                        placement['abcdefgh'[f] + str(r)] = PIECES[g[0]]
        x0 = rows[0][1]  # align on the rank labels, not the top border
        out.append({'x0': x0, 'x1': x0 + 10 * w, 'y0': t[2], 'y1': rows[-1][4], 'placement': placement})
    return out

def fen_board(pl):
    rows = []
    for r in range(8, 0, -1):
        s, e = '', 0
        for f in 'abcdefgh':
            p = pl.get(f + str(r))
            if p:
                if e: s += str(e); e = 0
                s += p
            else:
                e += 1
        if e: s += str(e)
        rows.append(s)
    return '/'.join(rows)

def column_text(lines, x0, x1, y0, y1):
    sel = [l for l in lines if l[1] >= x0 - 6 and l[1] < x1 and l[2] >= y0 - 1 and l[2] < y1]
    sel.sort(key=lambda l: (round(l[2]), l[1]))
    return sel

def main(path, out):
    doc = fitz.open(path)
    key_start = next(i for i in range(200, len(doc)) if 'ANSWER KEY' in doc[i].get_text())
    exercises, answers = {}, {}
    for i in range(len(doc)):
        page = doc[i]
        glyphs, lines = page_items(page)
        diags = diagrams(glyphs)
        if not diags:
            continue
        pw = page.rect.width
        in_key = i >= key_start
        # Item starts: lines beginning with "N." (exercise / answer number).
        starts = []
        for l in lines:
            m = re.match(r'^\s*(\d{1,3})\.\s', l[0])
            if m:
                starts.append((int(m.group(1)), l))
        for num, l in starts:
            # Column bounds: the diagram whose horizontal span contains this line's x.
            cands = [d for d in diags if d['x0'] - 25 <= l[1] <= d['x1'] + 10]
            if in_key:
                below = [d for d in cands if d['y0'] > l[2] and d['y0'] - l[2] < 140]
                if not below: continue
                d = min(below, key=lambda d: d['y0'] - l[2])
                col = [s for s in starts if abs(s[1][1] - l[1]) < 40 and s[1][2] > l[2]]
                y_end = min([s[1][2] for s in col] + [page.rect.height])
                txt = column_text(lines, l[1], l[1] + 40, l[2], y_end)
                answers[num] = {'page': i + 1, 'board': fen_board(d['placement']),
                                'text': ' '.join(t[0].strip() for t in txt)}
            else:
                above = [d for d in cands if d['y1'] <= l[2] + 2 and l[2] - d['y1'] < 60]
                if not above: continue
                d = min(above, key=lambda d: l[2] - d['y1'])
                col = [s for s in starts if abs(s[1][1] - l[1]) < 40 and s[1][2] > l[2]]
                nxt = [dd['y0'] for dd in diags if abs(dd['x0'] - d['x0']) < 20 and dd['y0'] > l[2]]
                y_end = min([s[1][2] for s in col] + nxt + [page.rect.height - 30])
                txt = column_text(lines, l[1], l[1] + 40, l[2], y_end)
                # ply and ECO labels sit beside the diagram
                near = [t[0].strip() for t in lines if t[2] >= d['y0'] - 14 and t[2] <= d['y1'] + 2 and d['x0'] - 25 <= t[1] <= d['x1'] + 60]
                ply = next((re.match(r'(\d+) ply', s).group(1) for s in near if re.match(r'\d+ ply', s)), None)
                eco = next((s for s in near if re.fullmatch(r'[A-E]\d\d', s)), None)
                exercises[num] = {'page': i + 1, 'board': fen_board(d['placement']), 'ply': ply and int(ply), 'eco': eco,
                                  'text': '\n'.join(t[0].rstrip() for t in txt)}
    # Answer key, second pass in reading order (page, column, y), so an answer whose
    # diagram or text runs into the next column or page is still joined up.
    events = []
    for i in range(key_start, len(doc)):
        page = doc[i]
        glyphs, lines = page_items(page)
        dg = diagrams(glyphs)
        starts_x = []
        for x in sorted(d['x0'] for d in dg):
            if not starts_x or x - starts_x[-1] > 40:
                starts_x.append(x)
        if not starts_x:
            starts_x = [0]
        def col(x, sx=starts_x):
            c = 0
            for j, s0 in enumerate(sx):
                if x >= s0 - 12:
                    c = j
            return c
        for d in dg:
            events.append(((i, col(d['x0'] + 5), d['y0']), 'diagram', d))
        for l in lines:
            if re.match(r'^\s*\d+\s*\|\|', l[0]) or '||' in l[0]:
                continue  # running header
            m = re.match(r'^\s*(\d{1,3})\.\s', l[0])
            events.append(((i, col(l[1]), l[2]), 'start' if m else 'text', (int(m.group(1)) if m else None, l)))
    events.sort(key=lambda e: e[0])
    answers = {}
    cur = None
    # The highest exercise number in the book (800 in Book 1, 880 in Book 2).
    max_ex = max((e['num'] for e in exercises), default=800) if isinstance(exercises, list) else max((int(k) for k in exercises), default=800)
    for _, kind, v in events:
        if kind == 'start':
            num, l = v
            if num <= max_ex and (cur is None or num == cur['num'] + 1 or num not in answers):
                cur = {'num': num, 'board': None, 'text': [l[0].strip()], 'page': _[0] + 1}
                answers[num] = cur
                continue
        if cur is None:
            continue
        if kind == 'diagram':
            if cur['board'] is None:
                cur['board'] = fen_board(v['placement'])
        else:
            cur['text'].append(v[1][0].strip())
    answers = {k: {'page': a['page'], 'board': a['board'], 'text': ' '.join(a['text'])} for k, a in answers.items()}
    json.dump({'exercises': exercises, 'answers': answers}, open(out, 'w'), indent=1)
    print('exercises', len(exercises), 'answers', len(answers))

main(sys.argv[1], sys.argv[2])
