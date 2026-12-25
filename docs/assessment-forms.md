# Assessment forms A1 and B1: isolation and difficulty matching

January 2027 beta study. Generated from `src/assessment.json` and `src/exercises.json`; checked on every `npm test` by `scripts/test-assessment.ts`.

## How the forms were built

`scripts/build-assessment.py` (deterministic: rerunning gives the same forms):

1. Take every Follow exercise (and separately every Branches exercise) that has exactly 3 questions, sorted by rating.
2. Pick 24 Follow and 12 Branches exercises spread evenly across the rating range (the middle of each equal slice).
3. Walk through them in neighbouring pairs and give one of each pair to each form, alternating which form gets the harder one. So the forms match item by item, not just on average.

Each form: 12 Follow + 6 Branches, 54 questions. The exercise ratings come from the trainer's own difficulty model (moves to visualize, Lichess puzzle rating), not from study data.

## Isolation from training

- `src/pools.ts` removes all 36 assessment exercises from every training pool when the app loads (Follow, Branches, the daily challenge's offline fallback). Rebuild the position uses different exercises and is unaffected.
- `npm test` checks that no assessment exercise is in any training pool and that exactly 36 are removed.
- Browser check (2026-12-24): 300 training exercise starts in Follow and Branches, 136 distinct exercises, 0 assessment items.
- Assessment conditions: no per-question feedback, no peeking, no retries, unrated, score shown only at the end of the form.

## Difficulty

| Form | Items | Mean | Median | Min | Max | SD |
|---|---|---|---|---|---|---|
| A1 all | 18 | 1490 | 1428.5 | 1002 | 2185 | 314 |
| B1 all | 18 | 1489 | 1421.5 | 1054 | 2100 | 307 |
| A1 Follow | 12 | 1327 | 1292.0 | 1002 | 1836 | 220 |
| B1 Follow | 12 | 1322 | 1287.5 | 1054 | 1727 | 202 |
| A1 Branches | 6 | 1815 | 1777.5 | 1551 | 2185 | 199 |
| B1 Branches | 6 | 1823 | 1778.0 | 1597 | 2100 | 182 |

Rank-matched pairs (the k-th easiest item of each form):

| k | A1 item | type | rating | B1 item | type | rating | gap |
|---|---|---|---|---|---|---|---|
| 1 | 00CpR | follow | 1002 | 01Ie5 | follow | 1054 | 52 |
| 2 | 00ZN7 | follow | 1121 | 00NAM | follow | 1071 | 50 |
| 3 | 015RS | follow | 1138 | 00aBq | follow | 1169 | 31 |
| 4 | 009IO | follow | 1199 | 00eNe | follow | 1183 | 16 |
| 5 | 00Yy4 | follow | 1224 | 00J1Y | follow | 1233 | 9 |
| 6 | 01IFU | follow | 1278 | 01LGs | follow | 1257 | 21 |
| 7 | 01FU2 | follow | 1306 | 00Zit | follow | 1318 | 12 |
| 8 | 01J3q | follow | 1360 | 00zNz | follow | 1347 | 13 |
| 9 | 00tgU | follow | 1371 | 00TJN | follow | 1408 | 37 |
| 10 | 00ueM | follow | 1486 | 00Ueq | follow | 1435 | 51 |
| 11 | 0fhSB | branch | 1551 | 0qPVA | branch | 1597 | 46 |
| 12 | 01Gjl | follow | 1608 | 010WS | follow | 1660 | 52 |
| 13 | 0kqp4 | branch | 1690 | 085bc | branch | 1661 | 29 |
| 14 | 0BPyW | branch | 1732 | 00nsa | follow | 1727 | 5 |
| 15 | 0CBr6 | branch | 1823 | 0iwz5 | branch | 1765 | 58 |
| 16 | 010MJ | follow | 1836 | 0Cadi | branch | 1791 | 45 |
| 17 | 0gB60 | branch | 1910 | 0fOoN | branch | 2023 | 113 |
| 18 | 0t1aW | branch | 2185 | 0Vmkj | branch | 2100 | 85 |

## Remaining risk

Matching is on the trainer's rating model, which is not yet validated against real performance. Counterbalancing (half the participants take A first, half B first) is what protects the result if the forms still differ: a form effect shows up as a difference between the AB and BA groups, which the dashboard reports separately. If the baseline data show the forms differ, note it in the analysis rather than changing the forms mid-study (a changed form is a new version).
