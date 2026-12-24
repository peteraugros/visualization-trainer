// Turns verified CVC exercises (from import-cvc.ts) into the app's course format.
// Usage: npx tsx scripts/prepare-cvc.ts <verified.json> <out.json>
// The output is licensed book content: keep it in content-private/ (git-ignored).
import { readFileSync, writeFileSync } from 'node:fs';

const [, , inPath, outPath] = process.argv;
const verified: any[] = JSON.parse(readFileSync(inPath, 'utf8'));

const sections = [
  'Series of Exchanges on a Single Square', 'Before and After', 'Two Sectors of the Board',
  'Queens Under Attack', 'Rabid Pieces and Pawns', 'Three Sectors of the Board',
];
// [title, section index, number of exercises] in book order (from the book's ply table).
const chapters: [string, number, number][] = [
  ['Even Exchanges', 0, 20], ['Exchanges Involving an Extra Attacker', 0, 20], ['Exchanges Involving Pieces of Different Value', 0, 28],
  ['Exchanges After Penetration', 0, 20], ['Exchanges Involving a Passed Pawn', 0, 32],
  ['Preparatory Build-Up', 1, 36], ['After Effects', 1, 36], ['Exchanging to a Won Ending', 1, 36], ['Before and After', 1, 24],
  ['Two Sectors of the Board (White To Play)', 2, 36], ['Two Sectors of the Board (Black To Play)', 2, 36], ['Multiple Imbalances', 2, 36], ['Expanding the Position', 2, 32],
  ['First Player To Attack the Queen', 3, 32], ['Second Player To Attack the Queen', 3, 28], ['Desperado Queens', 3, 28], ['Double Desperados', 3, 20], ['Pins to the Queen', 3, 28],
  ['Rabid Knights', 4, 36], ['Rabid Bishops', 4, 32], ['Rabid Pawns', 4, 28], ['Rabid Passed Pawns', 4, 36],
  ['Three Sectors of the Board (White To Play)', 5, 36], ['Three Sectors of the Board (Black To Play)', 5, 28], ['Seeing Farther', 5, 32], ['Longer Variations', 5, 44],
];
const chapterOf: number[] = [];
let n = 1;
chapters.forEach(([, , count], i) => { for (let k = 0; k < count; k++) chapterOf[n++] = i + 1; });
if (n !== 801) throw new Error(`chapter counts add up to ${n - 1}, not 800`);

// Footnote markers stuck to ordinary words ("count1" -> "count"). Words of 4+ lower-case letters only,
// so squares and moves (exd8, Rxc8) are never touched.
const dropMarkers = (s: string) => s.replace(/\b([A-Za-z]*[a-z]{4,})\d{1,2}\b/g, '$1');
// Words broken across lines in the PDF: "re- signed" -> "resigned", "Blackburn- Walden" -> "Blackburn-Walden".
const unbreak = (s: string) => s.replace(/([a-z])- ([a-z])/g, '$1$2').replace(/([A-Za-z0-9])- ([A-Z0-9])/g, '$1-$2');

const exercises = verified.filter(v => v.ok).map(v => ({
  n: v.num,
  ch: chapterOf[v.num],
  ply: v.ply ?? v.line.san.length,
  eco: v.eco,
  startFen: v.startFen,
  turn: v.turn,
  firstMoveNo: v.firstMoveNo,
  prompt: unbreak(dropMarkers(v.prompt)),
  notes: unbreak(v.notes),
  answer: unbreak(v.answer.replace(/\s+/g, ' ').trim()),
  line: { san: v.line.san, uci: v.line.uci },
  solution: v.solution?.san?.length ? { san: v.solution.san, uci: v.solution.uci } : null,
  material: /material bal/i.test(v.prompt),
}));

writeFileSync(outPath, JSON.stringify({
  title: 'Chess Visualization Course, Book 1: General Tactics',
  credit: '© Gelvert Publishing LLC. Used with permission.',
  sections, chapters: chapters.map(([title, s, count], i) => ({ n: i + 1, title, section: s, count })),
  exercises,
}));
console.log(`${exercises.length} exercises in ${chapters.length} chapters`);
