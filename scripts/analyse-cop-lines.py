"""Engine lines for Calculate or Play feedback and the fork lesson.

1. src/lessons/fork.json: for the fork lesson's boards A and B (teaching report,
   2026-12-25), every legal White move on A with the engine's reply line, and every
   Black move after a pass on A and on B, each with what changes hands, in pieces.
2. scripts/data/cop-lines.json: for each Calculate or Play position, the opponent's
   line after a pass (is it mate? does it win material?) and the most tempting losing
   check or capture with its refutation. scripts/apply-cop-labels.ts copies these into
   src/cop.json.

A line is cut where the position goes quiet: it keeps going while moves are captures,
checks, promotions or replies to check, up to 8 plies.
Usage: python3 scripts/analyse-cop-lines.py [stockfish] [--lesson-only]
"""
import json, os, sys
import chess, chess.engine

SF = next((a for a in sys.argv[1:] if not a.startswith('--')), '/opt/homebrew/bin/stockfish')
VALUE = {chess.PAWN: 1, chess.KNIGHT: 3, chess.BISHOP: 3, chess.ROOK: 5, chess.QUEEN: 9}
NAME = {chess.PAWN: 'pawn', chess.KNIGHT: 'knight', chess.BISHOP: 'bishop', chess.ROOK: 'rook', chess.QUEEN: 'queen'}
A = 'r5k1/1p3rpp/p2b1p2/8/4Pn2/P4N2/1B3PPP/2R2RK1 w - - 0 1'
B = 'r5k1/1p3rpp/p2b1p2/8/4Pn2/P4N2/1B3PPP/R4RK1 w - - 0 1'

eng = chess.engine.SimpleEngine.popen_uci(SF)
eng.configure({'Threads': 1, 'Hash': 32})


def cp(score, pov):
    return score.pov(pov).score(mate_score=10000)


def cut(board, pv, keep_first=1, limit=8):
    """The plies of pv worth showing; board is not changed."""
    b = board.copy(); out = []
    for i, m in enumerate(pv[:limit]):
        if i >= keep_first:
            prev_check = b.is_check()
            if not (b.is_capture(m) or b.gives_check(m) or m.promotion or prev_check):
                break
        out.append(m); b.push(m)
    return out


def swing(board, moves):
    """Pieces each side gives up along moves; colour -> list of piece names."""
    b = board.copy(); lost = {chess.WHITE: [], chess.BLACK: []}
    for m in moves:
        if b.is_capture(m):
            if b.is_en_passant(m):
                lost[not b.turn].append('pawn')
            else:
                lost[not b.turn].append(NAME[b.piece_at(m.to_square).piece_type])
        if m.promotion:
            lost[b.turn].append('pawn')  # the pawn becomes a queen: count as a gain below
        b.push(m)
    return lost, b


def val(names):
    return sum({'pawn': 1, 'knight': 3, 'bishop': 3, 'rook': 5, 'queen': 9}[n] for n in names)


def line_info(board, first, depth):
    """Play first (or nothing), then the engine's line, cut where it goes quiet."""
    b = board.copy()
    pre = []
    if first is not None:
        pre = [first]; b.push(first)
    if b.is_game_over():
        return pre, b.is_checkmate()
    info = eng.analyse(b, chess.engine.Limit(depth=depth))
    pv = info.get('pv', [])
    rest = cut(b, pv, keep_first=1 if first is not None else 1)
    mate = info['score'].pov(b.turn).is_mate()
    return pre + rest, mate


def describe(board, moves, me):
    lost, end = swing(board, moves)
    return {
        'san': chess.Board(board.fen()).variation_san(moves),
        'sans': sans(board, moves),
        'uci': [m.uci() for m in moves],
        'mine': lost[me], 'theirs': lost[not me],
        'net': val(lost[not me]) - val(lost[me]),
        'mate': end.is_checkmate(),
    }


def sans(board, moves):
    b = board.copy(); out = []
    for m in moves:
        out.append(b.san(m)); b.push(m)
    return out


def passed(fen):
    f = fen.split(); f[1] = 'b' if f[1] == 'w' else 'w'; f[3] = '-'
    return ' '.join(f)


def lesson():
    out = {'A': A, 'B': B, 'white': {}, 'passA': {}, 'passB': {}}
    a = chess.Board(A)
    multi = eng.analyse(a, chess.engine.Limit(depth=16), multipv=len(list(a.legal_moves)))
    best = cp(multi[0]['score'], chess.WHITE)
    for i in multi:
        m = i['pv'][0]
        b = a.copy(); b.push(m)
        info = eng.analyse(b, chess.engine.Limit(depth=16))
        reply = cut(b, info.get('pv', []), keep_first=1)
        d = describe(a, [m] + reply, chess.WHITE)
        d['cp'] = cp(i['score'], chess.WHITE)
        if best - d['cp'] > 100 and d['net'] >= 0:
            # A failing try whose loss comes a move later (Nd4 Nd3, Rfe1 Nd3): show
            # one more exchange so the loss is on the board.
            reply = cut(b, info.get('pv', []), keep_first=3)
            d.update(describe(a, [m] + reply, chess.WHITE))
        # "Works": no worse than a pawn below the best move (Kh1, the weakest fix, is
        # about 0.7 below; Nd4, the best failing try, about 2 below).
        d['works'] = best - d['cp'] <= 100
        out['white'][m.uci()] = d
    for key, fen in (('passA', passed(A)), ('passB', passed(B))):
        b0 = chess.Board(fen)
        for m in b0.legal_moves:
            b = b0.copy(); b.push(m)
            info = eng.analyse(b, chess.engine.Limit(depth=14))
            reply = cut(b, info.get('pv', []), keep_first=1)
            d = describe(b0, [m] + reply, chess.BLACK)
            d['cp'] = cp(info['score'], chess.BLACK)
            out[key][m.uci()] = d
    os.makedirs('src/lessons', exist_ok=True)
    json.dump(out, open('src/lessons/fork.json', 'w'), indent=0)
    w = out['white']
    print('works:', sorted(v['sans'][0] for v in w.values() if v['works']))
    for s in ('Nd4', 'Rfe1', 'Rfd1', 'Ne5', 'Rc8+'):
        v = next(v for v in w.values() if v['sans'][0] == s)
        print(s, v['san'], 'lost', v['mine'], 'got', v['theirs'])
    e2 = out['passA']['f4e2']; print('pass A Ne2+:', e2['san'], e2['mine'], e2['theirs'])
    e2 = out['passB']['f4e2']; print('pass B Ne2+:', e2['san'], e2['mine'], e2['theirs'])


def cop_lines():
    OUT = 'scripts/data/cop-lines.json'
    done = json.load(open(OUT)) if os.path.exists(OUT) else {}
    cop = json.load(open('src/cop.json'))
    for n, e in enumerate(cop):
        if e['id'] in done:
            continue
        board = chess.Board(e['startFen'])
        me = board.turn
        r = {}
        if not board.is_check():
            pb = chess.Board(passed(e['startFen']))
            info = eng.analyse(pb, chess.engine.Limit(depth=14))
            pv = cut(pb, info.get('pv', []), keep_first=1)
            if pv:
                d = describe(pb, pv, not me)
                d['scoreMate'] = info['score'].pov(not me).is_mate() and info['score'].pov(not me).mate() > 0
                r['pass'] = d
        # The most tempting losing forcing move: checks and captures that lose more than
        # the close margin, most valuable capture first, then checks.
        scored = {m[0]: m for m in e['moves']}
        bestloss = 6
        cands = []
        for m in board.legal_moves:
            s = scored.get(m.uci())
            if not s or s[3] <= bestloss:
                continue
            if board.is_capture(m) or board.gives_check(m):
                victim = board.piece_at(m.to_square)
                cands.append((VALUE.get(victim.piece_type, 0) if victim else 0, board.gives_check(m), -s[3], m))
        if cands:
            cands.sort(key=lambda c: (c[0], c[1], c[2]), reverse=True)
            m = cands[0][3]
            b = board.copy(); b.push(m)
            info = eng.analyse(b, chess.engine.Limit(depth=14))
            reply = cut(b, info.get('pv', []), keep_first=1)
            r['tempting'] = describe(board, [m] + reply, me)
        r['forcing'] = sum(1 for m in board.legal_moves if board.is_capture(m) or board.gives_check(m))
        done[e['id']] = r
        if n % 10 == 0:
            json.dump(done, open(OUT, 'w')); print(n, len(cop), flush=True)
    json.dump(done, open(OUT, 'w')); print('done', len(done))


if '--cop-only' not in sys.argv:
    lesson()
if '--lesson-only' not in sys.argv:
    cop_lines()
eng.quit()
