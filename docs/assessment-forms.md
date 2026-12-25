# Assessment forms A2 and B2: isolation and difficulty matching

January 2027 beta study. A2/B2 (scoring s2) replaced A1/B1 on 2026-12-25, before anyone took an assessment: the old questions could be answered by reading the notation (teaching spec 2.1). The new questions need the board (`src/questions.ts`), the moves are hidden while questions are asked, and some Follow lines stop before the mate. Generated from `src/assessment.json` and `src/exercises.json`; checked on every `npm test` by `scripts/test-assessment.ts`.

## How the forms were built

`scripts/build-assessment.py` (deterministic: rerunning gives the same forms):

1. Take every Follow exercise (and separately every Branches exercise) that has exactly 3 questions, sorted by rating.
2. Pick 24 Follow and 12 Branches exercises spread evenly across the rating range (the middle of each equal slice).
3. Walk through them in neighbouring pairs and give one of each pair to each form, alternating which form gets the harder one. So the forms match item by item, not just on average.

Each form: 12 Follow + 6 Branches, 54 questions. The exercise ratings come from the trainer's own difficulty model (moves to visualize, Lichess puzzle rating), not from study data.

## Isolation from training

- `src/pools.ts` removes all 36 assessment exercises from every training pool when the app loads (Follow, Branches, the daily challenge's offline fallback). Rebuild the position uses different exercises and is unaffected.
- `npm test` checks that no assessment exercise is in any training pool and that exactly 36 are removed.
- Browser check (2026-12-24, on the A1/B1 forms): 300 training exercise starts in Follow and Branches, 136 distinct exercises, 0 assessment items. The isolation code is unchanged; the unit test covers A2/B2.
- Assessment conditions: no per-question feedback, no peeking, no retries, unrated, score shown only at the end of the form.

## Difficulty

| Form | Items | Mean | Median | Min | Max | SD |
|---|---|---|---|---|---|---|
| A2 all | 18 | 1496 | 1446.0 | 1006 | 2185 | 306 |
| B2 all | 18 | 1498 | 1434.0 | 1058 | 2100 | 298 |
| A2 Follow | 12 | 1337 | 1308.0 | 1006 | 1836 | 212 |
| B2 Follow | 12 | 1335 | 1312.5 | 1058 | 1727 | 194 |
| A2 Branches | 6 | 1815 | 1777.5 | 1551 | 2185 | 199 |
| B2 Branches | 6 | 1823 | 1778.0 | 1597 | 2100 | 182 |

Rank-matched pairs (the k-th easiest item of each form):

| k | A2 item | type | rating | B2 item | type | rating | gap |
|---|---|---|---|---|---|---|---|
| 1 | 00yHW | follow | 1006 | 015fL | follow | 1058 | 52 |
| 2 | 01IFr | follow | 1135 | 00cJo | follow | 1106 | 29 |
| 3 | 00HEh | follow | 1167 | 01LlS | follow | 1178 | 11 |
| 4 | 00VSe | follow | 1224 | 009IO | follow | 1199 | 25 |
| 5 | 00J1Y | follow | 1233 | 01LGs | follow | 1257 | 24 |
| 6 | 00WDP | follow | 1298 | 01IFU | follow | 1278 | 20 |
| 7 | 00Zit | follow | 1318 | 00zNz | follow | 1347 | 29 |
| 8 | 00ZEc | follow | 1368 | 00aDl | follow | 1360 | 8 |
| 9 | 01G4i | follow | 1390 | 00Ycz | follow | 1412 | 22 |
| 10 | 00GuD | follow | 1502 | 001wR | follow | 1456 | 46 |
| 11 | 0fhSB | branch | 1551 | 0qPVA | branch | 1597 | 46 |
| 12 | 00dt1 | follow | 1566 | 01LaG | follow | 1641 | 75 |
| 13 | 0kqp4 | branch | 1690 | 085bc | branch | 1661 | 29 |
| 14 | 0BPyW | branch | 1732 | 00nsa | follow | 1727 | 5 |
| 15 | 0CBr6 | branch | 1823 | 0iwz5 | branch | 1765 | 58 |
| 16 | 010MJ | follow | 1836 | 0Cadi | branch | 1791 | 45 |
| 17 | 0gB60 | branch | 1910 | 0fOoN | branch | 2023 | 113 |
| 18 | 0t1aW | branch | 2185 | 0Vmkj | branch | 2100 | 85 |

## Remaining risk

Matching is on the trainer's rating model, which is not yet validated against real performance. Counterbalancing (half the participants take A first, half B first) is what protects the result if the forms still differ: a form effect shows up as a difference between the AB and BA groups, which the dashboard reports separately. If the baseline data show the forms differ, note it in the analysis rather than changing the forms mid-study (a changed form is a new version).
