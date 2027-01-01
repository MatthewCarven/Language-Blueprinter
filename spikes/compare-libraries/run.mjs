// Scores ways of labelling words on tests/sentences.json and tests/sentences-fresh.json, with the same grouping rules
// (group.mjs) on top of each.
//
//   node run.mjs <folder holding node_modules> [--misses] [--fresh-misses]
//   node run.mjs <folder holding node_modules> --alice
//
// --fresh-misses prints what failed in the fresh set. Once you've looked, it isn't fresh any more: don't tune on it.

import { createRequire } from 'node:module';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { group } from './group.mjs';

const [libs, ...flags] = process.argv.slice(2);
const require = createRequire(libs + '/package.json');
const tests = name => JSON.parse(fs.readFileSync(fileURLToPath(new URL('../../tests/' + name, import.meta.url)), 'utf8'));
const own = tests('sentences.json').sentences;
const fresh = tests('sentences-fresh.json').sentences;
const right = tests('word-labels.json').words;

const clean = s => s.toLowerCase().replace(/[^a-z0-9']/g, '');
const split = text => text.split(' ').map(raw => ({ t: raw.replace(/[.,?!]+$/, ''), comma: raw.endsWith(',') }));
const POSSESSIVE = new Set(['my', 'your', 'his', 'her', 'its', 'our', 'their']);

// The same small corrections for every library: words whose label depends on the scheme, not on judgement.
function tidy(words) {
  words.forEach((w, i) => {
    const k = clean(w.t);
    if (['where', 'when', 'why', 'how'].includes(k)) w.l = 'R';
    if (k === 'her' && w.l === 'D' && !'NJ'.includes(words[i + 1]?.l ?? '-')) w.l = 'O';
  });
  return words;
}

const nlp = require('compromise');
function compromise(text) {
  const parts = nlp(text).json({ terms: true }).flatMap(s => s.terms).filter(t => t.text);
  const words = split(text);
  // It splits at hyphens, so "guinea-pig" takes the label of its last part.
  let at = 0;
  const terms = words.map(w => {
    let term;
    for (let got = ''; got.length < clean(w.t).length; at++) {
      if (at >= parts.length) throw new Error(`compromise lost its place in "${text}"`);
      term = parts[at];
      got += clean(term.text);
    }
    return term;
  });
  const label = ({ tags }) => {
    const has = t => tags.includes(t);
    if (has('Expression')) return 'I';
    if (has('Possessive') || has('Determiner') || has('Value')) return 'D';
    if (has('Pronoun') || has('There') || has('QuestionWord')) return 'O';
    if (has('Adverb') || has('Negative')) return 'R';
    if (has('Particle') || has('Preposition')) return 'P';
    if (has('Conjunction')) return 'P';
    if (has('Verb')) return 'V';
    if (has('Adjective')) return 'J';
    return 'N';
  };
  return tidy(words.map((w, i) => ({ ...w, l: ['and', 'or', 'but'].includes(clean(w.t)) ? 'C' : label(terms[i]) })));
}

const wink = require('wink-nlp')(require('wink-eng-lite-web-model'));
const WINK = { DET: 'D', NUM: 'D', PRON: 'O', PROPN: 'N', NOUN: 'N', VERB: 'V', AUX: 'V', ADJ: 'J', ADV: 'R', ADP: 'P', SCONJ: 'P',
  PART: 'P', CCONJ: 'C', INTJ: 'I' };
function winkNlp(text) {
  const tokens = [];
  wink.readDoc(text).tokens().each(t => tokens.push([t.out(), t.out(wink.its.pos)]));
  let at = 0;
  return tidy(text.split(' ').map((raw, i) => {
    let label = null;
    for (let got = ''; got.length < raw.length; at++) {
      if (at >= tokens.length) throw new Error(`wink-nlp lost its place in "${text}"`);
      label ??= tokens[at][1];
      got += tokens[at][0];
    }
    const w = split(text)[i];
    const k = clean(w.t);
    return { ...w, l: POSSESSIVE.has(k) ? 'D' : k === 'not' ? 'R' : WINK[label] ?? 'I' };
  }));
}

const key = s => s.split(' ').map(clean).filter(Boolean).sort().join(' ');
const percent = (a, b) => `${a}/${b} (${Math.round((100 * a) / b)}%)`;

if (flags.includes('--alice')) {
  const { sentences } = tests('sentences-alice.json');
  const results = {};
  for (const [name, label] of [['compromise', compromise], ['wink-nlp', winkNlp]]) {
    results[name] = sentences.map(s => {
      const labelled = label(s.text);
      const got = group(labelled);
      const ok = b => s[b].some(a => key(a) === key(got[b] ?? ''));
      return { who: ok('who'), action: ok('action'), got, labels: labelled.map(w => `${w.t}:${w.l}`).join(' ') };
    });
    const count = f => percent(results[name].filter(f).length, sentences.length);
    console.log(`${name.padEnd(11)} who ${count(r => r.who)}  action ${count(r => r.action)}  both ${count(r => r.who && r.action)}`);
  }
  sentences.forEach((s, i) => {
    const bad = Object.entries(results).filter(([, r]) => !(r[i].who && r[i].action));
    if (!bad.length) return;
    console.log(`\n#${s.id} ${s.text}`);
    for (const [name, r] of bad) console.log(`   ${name.padEnd(11)} who=[${r[i].got.who ?? ''}] action=[${r[i].got.action ?? ''}]\n      ${r[i].labels}`);
  });
  process.exit();
}

const byId = new Map([...own, ...fresh].map(s => [s.text, s.id]));
const byHand = text => split(text).map((w, i) => ({ ...w, l: right[byId.get(text)].split(' ')[i].split('/')[0] }));
// The floor: a labeller that knows nothing and calls every word a noun.
const allNouns = text => split(text).map(w => ({ ...w, l: 'N' }));

const same = (a, b) => a !== undefined && b !== undefined && key(a) === key(b);
function score(got, want) {
  const names = Object.keys(want);
  const hits = names.filter(b => same(got[b], want[b])).length;
  const extra = Object.keys(got).filter(b => !(b in want)).length;
  return { hits, total: names.length, whole: hits === names.length && extra === 0 };
}

const show = b => Object.entries(b).map(([k, v]) => `${k}=[${v}]`).join(' ');

for (const [setName, sentences, missFlag] of [['first set', own, '--misses'], ['fresh set', fresh, '--fresh-misses']]) {
  console.log(`\n=== ${setName}: ${sentences.length} sentences`);
  for (const [name, label] of [['all nouns', allNouns], ['compromise', compromise], ['wink-nlp', winkNlp], ['by hand', byHand]]) {
    let words = 0, wordHits = 0, hits = 0, total = 0;
    const whole = {}, count = {}, misses = [];
    for (const s of sentences) {
      const labelled = label(s.text);
      const wanted = right[s.id].split(' ');
      const wrong = labelled.filter((w, i) => !wanted[i].split('/').includes(w.l)).map(w => `${w.t}:${w.l}`);
      words += wanted.length;
      wordHits += wanted.length - wrong.length;
      const got = group(labelled);
      const best = [s.blocks, ...(s.also ?? [])].map(b => score(got, b)).sort((a, b) => b.whole - a.whole || b.hits - a.hits)[0];
      hits += best.hits;
      total += best.total;
      count[s.group] = (count[s.group] ?? 0) + 1;
      whole[s.group] = (whole[s.group] ?? 0) + best.whole;
      if (!best.whole) misses.push(`   #${s.id} ${s.text}\n      got    ${show(got)}\n      wanted ${show(s.blocks)}${wrong.length ? '\n      labels ' + wrong.join(' ') : ''}`);
    }
    const all = Object.values(whole).reduce((a, b) => a + b, 0);
    console.log(`${name.padEnd(11)} words ${percent(wordHits, words).padEnd(15)} blocks ${percent(hits, total).padEnd(14)} `
      + `whole sentences ${percent(all, sentences.length).padEnd(12)} ` + Object.keys(count).map(g => `${g} ${whole[g]}/${count[g]}`).join(', '));
    if (flags.includes(missFlag) && name !== 'all nouns') console.log(misses.join('\n'));
  }
}
