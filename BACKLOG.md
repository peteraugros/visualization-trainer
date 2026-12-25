# Backlog

Feature freeze until **2027-02-01** (approved 2026-12-24). Allowed before then: security,
reliability, licensing compliance, confirmed defects, author onboarding blockers and approved
research instrumentation. Everything else is recorded here, not built.

Review this list in February against the January study results.

| Added | Idea | Source | Notes |
|---|---|---|---|
| 2026-12-24 | Per-exercise "Report a problem" for non-participants | beta build | Today it is participants only, so reports can be followed up through the study |
| 2026-12-24 | Second assessment form pair (A2/B2) for a follow-up study | beta build | Needs new held-out items and a new version so results are never pooled |
| 2026-12-24 | Branches and Rebuild variants of the assessment | beta build | Forms are Follow + Branches only, to keep them to about 15 minutes |
| 2026-12-24 | Board accessibility: keyboard square entry for the answer board | review | |
| 2026-12-24 | dayknight: rewrite the 7 stale email-login tests for username login | test baseline | Test-only change; see dayknight md/test-baseline.md |
| 2026-12-24 | dayknight: unique join codes per test worker, so Jest can run in parallel again | test baseline | Serial run is the baseline for now |
| 2026-12-24 | dayknight CI: add a dummy RESEND_API_KEY and build the test DB with migrate.js, so GitHub Actions runs the suite (red for 30+ runs) | test baseline | Reliability fix; allowed under the freeze if Peter wants it before February |
| 2026-12-24 | Branches that scale with rating: more side lines (2 to 3) and side lines that branch again (nodes and sub-nodes, as in the CVC books) at higher ratings | Peter | Today every Branches exercise has exactly 1 side line; difficulty only comes from line length (3 or 5 plies). Needs new multi-branch exercises from the puzzle data, a data format for a branch tree, and a rating scale for depth and branch count. Also extend ratings below 1532 so beginners (start 1200) get more than the same easiest dozen. For the production version, not the prototype |
| 2026-12-25 | Teaching spec Phase 2: help panel after every mistake (Try again, three-level Hint, Show me why, Show the answer, One like this); engine numbers behind "More detail" | teaching spec (Desktop/visualization-trainer-teaching-spec.md) | For the production version. Audience: scholastic first, must scale to titled players (lessons and hints optional) |
| 2026-12-25 | Teaching spec Phase 3: Calm versus Critical taught fully (Show, Together, Try, Mix, Test), the four-question checklist, 10 twin pairs approved by Peter, "What did you notice?", feedback reordered (bars after the move), four named outcomes | teaching spec | Needs Peter-approved lesson text and twin positions |
| 2026-12-25 | Teaching spec Phase 4: the five steps for Follow (one move, two, three; fading pieces; checkpoints), Rebuild (4 to 14 pieces, kings-pawns-attacks method, mistake types, fix my board) and Branches (home base, tree diagram) | teaching spec | See also the Branches-that-scale entry above |
| 2026-12-25 | Teaching spec Phase 5: placement check, five-minute Daily session, review schedule (1, 3, 7 days), progress by skill, coach view, export and import | teaching spec | Coach view depends on accounts (standalone or Elements of Chess) |
| 2026-12-25 | Calculate or Play: a Sharp level (positions labelled sharp are already stored in cop.json, unused) | Phase 1 | Teach Calm versus Critical first |
| 2026-12-25 | Follow: lines that end without mate (from non-mate puzzles), so not every line is a mating attack; "how many king moves" answers lean to "4 or more" (38%) | Phase 1 | Today 52 of 160 lines stop before the mate and there are no status questions, so "Checkmate" is never a guess |
| 2026-12-25 | Calculate or Play: seed a larger pool of genuinely calm positions (and good puzzles generally) from the Lichess puzzle data once the structure is settled | Peter | The strict Calm rule leaves roughly 1 in 10 current positions calm; fine for the prototype |
