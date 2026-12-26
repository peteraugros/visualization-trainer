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
| 2026-12-25 | Teaching spec Phase 2 for Follow, Branches and Rebuild (BUILT for Calculate or Play 2026-12-25, see below): help panel after every mistake (Try again, three-level Hint, Show me why, Show the answer, One like this); engine numbers behind "More detail" | teaching spec (Desktop/visualization-trainer-teaching-spec.md) | For the production version. Audience: scholastic first, must scale to titled players (lessons and hints optional) |
| 2026-12-25 | Teaching spec Phase 3 leftovers (the rest BUILT 2026-12-25, see below): Calm versus Critical taught fully (Show, Together, Try, Mix, Test), the four-question checklist, 10 twin pairs approved by Peter, "What did you notice?", feedback reordered (bars after the move), four named outcomes | teaching spec | Needs Peter-approved lesson text and twin positions |
| 2026-12-25 | Teaching spec Phase 4: the five steps for Follow (one move, two, three; fading pieces; checkpoints), Rebuild (4 to 14 pieces, kings-pawns-attacks method, mistake types, fix my board) and Branches (home base, tree diagram) | teaching spec | See also the Branches-that-scale entry above |
| 2026-12-25 | Teaching spec Phase 5: placement check, five-minute Daily session, review schedule (1, 3, 7 days), progress by skill, coach view, export and import | teaching spec | Coach view depends on accounts (standalone or Elements of Chess) |
| 2026-12-25 | Follow: lines that end without mate (from non-mate puzzles), so not every line is a mating attack; "how many king moves" answers lean to "4 or more" (38%) | Phase 1 | Today 52 of 160 lines stop before the mate and there are no status questions, so "Checkmate" is never a guess |
| 2026-12-25 | Calculate or Play: seed a larger pool of genuinely calm positions (and good puzzles generally) from the Lichess puzzle data once the structure is settled | Peter | The strict Calm rule leaves roughly 1 in 10 current positions calm; fine for the prototype |
| 2026-12-25 | Study server: add a 'learn' event kind (routes/vt.js enum) so learning-path calls, hints and "What did you notice?" answers are recorded; the client already builds them (learnCtx.track in main.ts is a no-op until then) | Phases 2-3 build | Approved research instrumentation if Peter wants it for the January study |
| 2026-12-25 | Calculate or Play: twin pairs (two near-identical positions, one calm and one not) for Peter to approve into src/twins.json; Try shows one every fourth position once any exist | Phases 2-3 build | Candidates need engine checking; the -before/-puzzle pairs in cop.json differ in side to move, so they are not true twins |
| 2026-12-25 | Calculate or Play: 29 of 82 sharp positions show none of the four checklist signs (sharp only because most moves lose); decide whether to keep them in the teaching steps or move them to Test only | Phases 2-3 build | The feedback says so plainly for now |

## Built ahead of the freeze

- **2026-12-25, Peter: "build phase 2 and 3 for calculate or play now".** Calculate or Play only:
  the five-step path (Show, Together, Try, Mix, Test, src/learn.ts), the four-question
  checklist answered from the board (src/signs.ts), the help panel (Try again, three hints,
  Show me why, Show the answer, One like this), "What did you notice?", moving up at 4 of 5
  and back after two misses. General teaching sentences are drafts for Peter to approve
  (marked DRAFT in src/learn.ts). Follow, Branches and Rebuild are unchanged.
- **2026-12-25, teaching report (Downloads/calculate-or-play-teaching-report.md), Peter: "go".**
  The fork lesson (src/lesson-fork.ts, "Lesson: the fork" button, or ?lesson=fork), outside
  the five steps; engine lines in src/lessons/fork.json (scripts/analyse-cop-lines.py). The
  eight Part 4 feedback bugs fixed. Stopped there: Peter tries the lesson with a student
  before anything else is rebuilt.

## Waiting on the student trial of the fork lesson

| Added | Idea | Source | Notes |
|---|---|---|---|
| 2026-12-25 | A critical lesson in the same flow, where exactly one move stops the threat | teaching report Part 7 | Only if the trial goes well |
| 2026-12-25 | A "winning shot" lesson where the student has the tactic, kept apart from danger | teaching report Part 7 | |
| 2026-12-25 | More matched pairs, engine-checked: the calm board has no threat and no winning shot for either side | teaching report Part 7 | Same as the twins entry above |
| 2026-12-25 | Rebuild Together, Try and Mix around "Pass. What is their worst move? Do I have a winning shot?", then count what works; one checklist everywhere; the student moves pieces in every step | teaching report Parts 1, 2, 7 | |
| 2026-12-25 | The per-position ideas in the report's Part 5 table (e.g. Show 3 is an opportunity, not a danger; Mix 1 Qxh7+ first; the Test position's e4 that does not win the knight) | teaching report Part 5 | Part of the rebuild above |

## Course library (added 2026-12-25)

Peter asked for both CVC books in the prototype (built behind a login; see README). Not yet in it:
- Book 2's **preparatory positions** (about 1,870 diagrams, the counts in brackets in its ply table) and both books' **introductions and chapter introductions**. The grant covers them; they need extracting.
- The 10 Book 1 and 9 Book 2 exercises whose moves didn't replay cleanly (`ok: false` in `content-private/cvc/book*-verified.json`), and the errata lists for Denis.

