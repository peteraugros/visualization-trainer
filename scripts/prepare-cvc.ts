// Turns verified CVC exercises (from import-cvc.ts) into the app's course format.
// Usage: npx tsx scripts/prepare-cvc.ts <1|2> <verified.json> <out.json>
// The output is licensed book content: keep it in content-private/ (git-ignored).
import { readFileSync, writeFileSync } from 'node:fs';

const [, , bookArg, inPath, outPath] = process.argv;
const bookNo = Number(bookArg);
if (bookNo !== 1 && bookNo !== 2) throw new Error('first argument: book number, 1 or 2');
const verified: any[] = JSON.parse(readFileSync(inPath, 'utf8'));

// Section and chapter titles, exercises per chapter, title and copyright notice for each
// book, from its contents page and ply table. Book material, so it lives with the rest of
// the extracted content in content-private/cvc/structure.json (git-ignored), not here.
type Structure = { title: string; copyright: string; total: number; sections: string[]; chapters: [string, number, number][] };
const BOOKS: Record<string, Structure> = JSON.parse(readFileSync(new URL('../content-private/cvc/structure.json', import.meta.url), 'utf8'));
const { title, copyright, total, sections, chapters } = BOOKS[bookNo];
const chapterOf: number[] = [];
let n = 1;
chapters.forEach(([, , count], i) => { for (let k = 0; k < count; k++) chapterOf[n++] = i + 1; });
if (n !== total + 1) throw new Error(`chapter counts add up to ${n - 1}, not ${total}`);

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
  book: bookNo, title,
  // Credit asked for in the author's permission (2026-12-25): the author, under his pen
  // name only, the publisher, and the original copyright notice.
  credit: `By Ian Anderson. ${copyright}. All rights reserved. Used with permission.`,
  sections, chapters: chapters.map(([title, s, count], i) => ({ n: i + 1, title, section: s, count })),
  exercises,
}));
console.log(`${exercises.length} exercises in ${chapters.length} chapters`);
