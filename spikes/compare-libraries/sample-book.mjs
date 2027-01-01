// Prints the same random sentences from a plain-text book every time: 5 to 20 words, no speech marks, brackets or
// dashes, so they're easier than the book as a whole.
//
//   node sample-book.mjs <book.txt> [how many] [seed]

import fs from 'node:fs';
const [book, many = '25', seed = '1'] = process.argv.slice(2);
let text = fs.readFileSync(book, 'utf8').replace(/\r/g, '');
const start = text.search(/\*\*\* ?START OF/), end = text.search(/\*\*\* ?END OF/);
text = text.slice(start < 0 ? 0 : text.indexOf('\n', start), end < 0 ? undefined : end);

const sentences = text.split(/\n\s*\n/)
  .map(p => p.replace(/\s+/g, ' ').trim())
  .flatMap(p => p.split(/(?<=[.!?])\s+(?=[A-Z])/))
  .filter(s => /^[A-Z][^“”"()\[\]—_*]*[.!?]$/.test(s))
  .filter(s => { const n = s.split(' ').length; return n >= 5 && n <= 20; });

let state = Number(seed) >>> 0;
const random = () => { // mulberry32
  state = (state + 0x6d2b79f5) >>> 0;
  let t = state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};
for (let i = sentences.length - 1; i > 0; i--) {
  const j = Math.floor(random() * (i + 1));
  [sentences[i], sentences[j]] = [sentences[j], sentences[i]];
}
console.error(`${sentences.length} usable sentences`);
console.log(sentences.slice(0, Number(many)).join('\n'));
