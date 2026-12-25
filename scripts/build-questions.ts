// Rewrites the Follow and Branches questions in src/exercises.json with questions that
// need the board (src/questions.ts). Ids, lines and ratings are kept. Deterministic.
//   npx tsx scripts/build-questions.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { followQuestions, branchQuestions } from '../src/questions';

const path = 'src/exercises.json';
const db = JSON.parse(readFileSync(path, 'utf8'));
let cut = 0, short = 0;
for (const e of db.follow) {
  const r = followQuestions(e.id, e.startFen, e.line);
  e.questions = r.questions;
  if (r.cut !== undefined) { e.cut = r.cut; cut++; } else delete e.cut;
  if (e.questions.length < 3) short++;
}
for (const e of db.branch) {
  e.questions = branchQuestions(e.id, e.startFen, e.main, e.side);
  if (e.questions.length < 3) short++;
}
writeFileSync(path, JSON.stringify(db));
console.log(`follow ${db.follow.length} (${cut} stop before mate), branch ${db.branch.length}, with fewer than 3 questions: ${short}`);
