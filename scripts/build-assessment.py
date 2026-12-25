# Builds src/assessment.json: two difficulty-matched assessment forms (A and B) for the
# January 2027 beta study. Items are held out of all training (main.ts removes them
# from every pool). Deterministic: rerunning gives the same forms.
#   python3 scripts/build-assessment.py
# Per form: 12 Follow + 6 Branches exercises, all with 3 questions. Items are spread
# evenly over the rating range; neighbouring pairs are split between A and B,
# alternating which form gets the harder one, so the forms match in difficulty.
import json, statistics
d = json.load(open('src/exercises.json'))
def forms(pool, n):
    pool = sorted([e for e in pool if len(e['questions']) == 3], key=lambda e: (e['rating'], e['id']))
    step = len(pool) / (2 * n)
    chosen = [pool[int((i + 0.5) * step)] for i in range(2 * n)]
    A, B = [], []
    for k in range(n):
        lo, hi = chosen[2 * k], chosen[2 * k + 1]
        (A if k % 2 == 0 else B).append(lo); (B if k % 2 == 0 else A).append(hi)
    return A, B
fa, fb = forms(d['follow'], 12)
ba, bb = forms(d['branch'], 6)
out = {
    'study': 'vt-beta-2027-01',
    'scoring': 's2',
    'scoring_rule': 's2: each question is right or wrong; form score = questions right / questions asked (54 per form). Questions need the board, never the notation (src/questions.ts; the moves are hidden during questions). No hints, no peeking, no retries, no feedback until the form is finished. Time is total seconds from first exercise to last answer, reported separately from accuracy. s1 (A1/B1, notation-readable questions) was retired on 2026-12-25 before anyone took it.',
    'forms': {
        'A': {'version': 'A2', 'items': [e['id'] for e in fa + ba]},
        'B': {'version': 'B2', 'items': [e['id'] for e in fb + bb]},
    },
}
json.dump(out, open('src/assessment.json', 'w'), indent=1)
for name, f, b in (('A', fa, ba), ('B', fb, bb)):
    r = [e['rating'] for e in f + b]
    print(name, 'items', len(r), 'mean rating', round(statistics.mean(r)), 'median', statistics.median(r), 'min', min(r), 'max', max(r))
