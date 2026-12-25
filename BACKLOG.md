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
