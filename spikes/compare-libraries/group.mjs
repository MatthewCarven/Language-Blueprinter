// Turns labelled words into blocks. Spike code: simple rules, shared by every library under test, so that
// any difference in score comes from the word labels.
//
// A word is { t: 'dog', l: 'N', comma: false }. Labels are explained in tests/word-labels.json.

const set = s => new Set(s.split(' '));
const FILLER_START = set('um uh er like so ok okay well honestly basically anyway yeah hey oh');
const FILLER_END = ['and stuff', 'or something', 'and things', 'or whatever', 'lol', 'haha'];
const AUX = set(`can could will would shall should may might must do does did is are was were am have has had cant can't
  wont won't dont don't doesnt doesn't didnt didn't isnt isn't arent aren't wasnt wasn't werent weren't couldnt couldn't
  wouldnt wouldn't shouldnt shouldn't havent haven't hasnt hasn't hadnt hadn't`.replace(/\s+/g, ' '));
const BE = set('is are was were am be been being isnt isn\'t arent aren\'t wasnt wasn\'t werent weren\'t');
const NEGATIVE = set('not never');
const RELATIVE = set('who that which');
const PARTICLE_ALWAYS = set('up out away back');
const PARTICLE = set('up out away back off down on over in');
const TIME_ALONE = set('yesterday today tomorrow tonight');
const TIME_HEAD = set(`yesterday today tomorrow tonight morning afternoon evening night day week month year hour minute
  weekend summer winter spring autumn noon midnight monday tuesday wednesday thursday friday saturday sunday january
  february march april may june july august september october november december`.replace(/\s+/g, ' '));
const TIME_ADVERB = set('early late later soon now then yet already again always often sometimes recently');
const PLACE_ADVERB = set('home here there anywhere everywhere somewhere nowhere outside inside upstairs downstairs away');
const TIME_PREP = set('before after during until till since');
const CLAUSE_TIME = set('before after until till while when once');
const HELP_LIKE = set('help helps helped ask asks asked tell tells told let lets');
const WH = { where: 'where', when: 'when', why: 'why', how: 'how', what: 'what' };

export function group(input) {
  const blocks = {};
  const add = (block, words) => {
    if (words.length) blocks[block] = [blocks[block], words.map(w => w.t).join(' ')].filter(Boolean).join(' ');
  };
  let ws = input.map(w => ({ ...w, k: w.t.toLowerCase() }));

  // Filler at either end.
  const aside = [];
  while (ws.length > 2 && FILLER_START.has(ws[0].k)) aside.push(ws.shift());
  const tail = [];
  for (let again = true; again;) {
    again = false;
    for (const f of FILLER_END) {
      const parts = f.split(' ');
      if (ws.length > parts.length + 1 && parts.every((p, i) => ws[ws.length - parts.length + i].k === p)) {
        tail.unshift(...ws.splice(-parts.length));
        again = true;
      }
    }
  }
  add('aside', [...aside, ...tail]);

  const n = () => ws.length;
  const is = (i, labels) => i < n() && labels.includes(ws[i].l);

  // Reads one noun phrase (or a lone describing word) from i, and returns where it ends.
  const phraseEnd = i => {
    let j = i;
    if (is(j, 'O') || (j < n() && TIME_ALONE.has(ws[j].k))) return j + 1;
    let noun = false;
    while (j < n()) {
      const w = ws[j];
      if (j > i && (ws[j - 1].comma || TIME_ALONE.has(w.k))) break;
      if (w.l === 'N') noun = true;
      else if (w.l === 'D' || w.l === 'J') { if (noun) break; }
      else if (w.l === 'R' && is(j + 1, 'J') && !noun) { /* "very cold" */ }
      else break;
      j++;
    }
    return j;
  };
  const isTime = words => words.length > 0 && TIME_HEAD.has(words.at(-1).k);
  const adverb = w => add(TIME_ADVERB.has(w.k) || TIME_ALONE.has(w.k) ? 'when' : PLACE_ADVERB.has(w.k) ? 'where' : 'how', [w]);

  let i = 0;
  let subject = [];
  const action = [];

  // "Where did you..."
  if (WH[ws[0]?.k] && AUX.has(ws[1]?.k)) { add(WH[ws[0].k], [ws[0]]); i = 1; }

  if (AUX.has(ws[i]?.k) && is(i + 1, 'DNOJ')) {
    // A question with the helper first: "Can you move..."
    action.push(ws[i]);
    const end = phraseEnd(i + 1);
    subject = ws.slice(i + 1, end);
    i = end;
  } else {
    // "After dinner, ..." and "Yesterday ..."
    if (is(i, 'P')) {
      const end = phraseEnd(i + 1);
      const words = ws.slice(i, end);
      add(isTime(words) || TIME_PREP.has(ws[i].k) ? 'when' : 'where', words);
      i = end;
    } else if (TIME_ALONE.has(ws[i]?.k) && !is(i + 1, 'V')) add('when', [ws[i++]]);

    // Everything up to the main verb, stepping over "that bit me" and "who lives next door".
    const from = i;
    while (i < n() && ws[i].l !== 'V') {
      if (RELATIVE.has(ws[i].k) && i > from && ws[i - 1].l === 'N') {
        while (i < n() && ws[i].l !== 'V') i++;
        while (is(i, 'V')) i++;
      } else i++;
    }
    subject = ws.slice(from, i);
    while (subject.length > 1 && subject.at(-1).l === 'R') {
      const w = subject.pop();
      if (NEGATIVE.has(w.k)) action.push(w); else adverb(w);
    }
  }

  // The verb group.
  while (i < n()) {
    if (is(i, 'V')) action.push(ws[i++]);
    else if (NEGATIVE.has(ws[i].k)) action.push(ws[i++]);
    else if (is(i, 'R') && is(i + 1, 'V')) adverb(ws[i++]);
    else break;
  }
  const startsPhrase = j => is(j, 'DNOJ');
  if (i < n() && action.length && PARTICLE.has(ws[i].k) && (PARTICLE_ALWAYS.has(ws[i].k) || !startsPhrase(i + 1)))
    action.push(ws[i++]);

  const verbs = action.filter(w => w.l === 'V');
  const main = verbs.at(-1);
  const passive = verbs.length > 1 && BE.has(verbs.at(-2).k) && !main.k.endsWith('ing');
  const existential = subject.length === 1 && subject[0].k === 'there';

  // Whatever follows the verb.
  const phrases = [];
  const objects = () => phrases.filter(p => p.type === 'object');
  while (i < n()) {
    const w = ws[i];
    if (w.k === 'because') { add('why', ws.slice(i)); break; }
    if (CLAUSE_TIME.has(w.k) && ws.slice(i + 1).some(x => x.l === 'V')) { add('when', ws.slice(i)); break; }
    if (w.k === 'at' && ws[i + 1]?.k === 'all') { add('how', ws.slice(i, i + 2)); i += 2; continue; }

    // "need my resume fixed", "need someone to take...", "want to eat..."
    if (w.l === 'V' || (w.k === 'to' && is(i + 1, 'V'))) {
      const last = phrases.at(-1);
      if (last?.type === 'object' && !HELP_LIKE.has(main?.k)) last.words.push(...ws.slice(i));
      else {
        if (last?.type === 'object') last.type = 'helped';
        phrases.push({ type: 'object', words: ws.slice(i) });
      }
      break;
    }
    if (PARTICLE.has(w.k) && objects().length && !startsPhrase(i + 1)) { action.push(w); i++; continue; }
    if (w.l === 'P') {
      const end = Math.max(phraseEnd(i + 1), i + 1);
      const words = ws.slice(i, end);
      if (w.k === 'of' && phrases.length) phrases.at(-1).words.push(...words);
      else phrases.push({ type: 'prep', words });
      i = end;
      continue;
    }
    if (w.l === 'C' && objects().length && startsPhrase(i + 1)) {
      const end = phraseEnd(i + 1);
      objects().at(-1).words.push(...ws.slice(i, end));
      i = end;
      continue;
    }
    if (w.l === 'R' && !is(i + 1, 'J')) { adverb(w); i++; continue; }
    const end = Math.max(phraseEnd(i), i + 1);
    const words = ws.slice(i, end);
    if (isTime(words)) phrases.push({ type: 'time', words });
    else if (words.length === 1 && PLACE_ADVERB.has(words[0].k)) phrases.push({ type: 'place', words });
    else phrases.push({ type: 'object', words });
    i = end;
  }

  const things = objects();
  for (const p of phrases) {
    const k = p.words[0].k;
    if (p.type === 'time') add('when', p.words);
    else if (p.type === 'place') add('where', p.words);
    else if (p.type === 'helped') add('toWhom', p.words);
    else if (p.type === 'prep') {
      if (isTime(p.words) || TIME_PREP.has(k)) add('when', p.words);
      else if (k === 'by' && passive) add('who', p.words);
      else if (k === 'with' || k === 'like' || k === 'without') add('how', p.words);
      else if ((k === 'to' && things.length) || k === 'for') add('toWhom', p.words);
      else add('where', p.words);
    } else if (existential && p === things[0]) add('who', p.words);
    else if (things.length === 2 && p === things[0]) add('toWhom', p.words);
    else add('what', p.words);
  }
  if (!existential) add(passive ? 'what' : 'who', subject);
  add('action', action);
  return blocks;
}
