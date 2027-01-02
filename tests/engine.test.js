'use strict';
// Run with: npm test

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const B = require('../src/blueprinter.js');

const load = name => JSON.parse(fs.readFileSync(path.join(__dirname, name), 'utf8')).sentences;
// The blocks we want back were written with "didn't". They come back as "did not".
const key = s => s.toLowerCase().replace(/[^a-z0-9' ]/g, '').replace(/(did|have|ca|do|could)(n't|nt)\b/g, (_, verb) =>
  `${verb === 'ca' ? 'can' : verb} not`).split(' ').filter(Boolean).sort().join(' ');

// ---------------------------------------------------------------------------------------------------- nothing is lost

test('reading then writing gives back exactly what was typed', () => {
  const awkward = [
    '', ' ', 'Hello', '...', '?!', 'Dogs sleep.  Cats  don\'t.\n\nBirds do!\n', '  leading space and no full stop',
    'Mr. Smith ran. He fell! "Help," he said.', '“Curly,” she said—it’s ‘fine’.', 'I love it 😀 a lot', 'Costs $5 & 10% more…',
    'well-known guinea-pig don’t', 'tab\tseparated\r\nwindows line', 'a', 'café naïve Zoë sleeps.', '- a\n- list\n- here', '1. First thing. 2. Second.',
    'What?? No way!!! Really...', 'e.g. this, i.e. that', "'Tis the dogs' dinner.", 'https://example.com/a?b=c is a link.',
  ];
  const all = [...awkward, ...['sentences.json', 'sentences-fresh.json', 'sentences-alice.json'].flatMap(load).map(s => s.text)];
  for (const text of all) assert.equal(B.write(B.read(text)), text);
  assert.equal(B.write(B.read(all.join('\n'))), all.join('\n'));
});

// ---------------------------------------------------------------------------------------------------- reading blocks

function score(name) {
  let right = 0;
  for (const s of load(name)) {
    const doc = B.read(s.text);
    assert.equal(doc.sentences.length, 1, s.text);
    const got = B.blocksOf(doc.sentences[0]);
    const matches = want => Object.keys({ ...want, ...got }).every(b => key(want[b] ?? '') === key(got[b] ?? ''));
    if ([s.blocks, ...(s.also ?? [])].some(matches)) right++;
  }
  return right;
}

test('it reads as well as it did in the experiment', () => {
  assert.ok(score('sentences.json') >= 29);
  assert.ok(score('sentences-fresh.json') >= 25);
  let right = 0;
  for (const s of load('sentences-alice.json')) {
    const got = B.read(s.text).sentences.map(B.blocksOf);
    if (got.some(g => ['who', 'action'].every(b => s[b].some(a => key(a) === key(g[b] ?? ''))))) right++;
  }
  assert.ok(right >= 17, `Alice: ${right}`);
});

test('short present-tense sentences have the right action', () => {
  const lists = JSON.parse(fs.readFileSync(path.join(__dirname, 'short-present.json'), 'utf8'));
  for (const [name, least] of [['first', 115], ['second', 113]]) {
    const misses = [];
    let count = 0;
    for (const [one, many, verbOne, verbMany, object] of lists[name]) {
      const end = object ? ' ' + object : '';
      const cases = [[`The ${one} ${verbOne}${end}.`, verbOne], [`The old ${one} ${verbOne}${end} at night.`, verbOne]];
      if (many !== '-') {
        cases.push([`The ${many} ${verbMany}${end}.`, verbMany]);
        cases.push([`${many[0].toUpperCase()}${many.slice(1)} ${verbMany}${end} in the morning.`, verbMany]);
      }
      for (const [text, verb] of cases) {
        count++;
        if (B.blocksOf(B.read(text).sentences[0]).action !== verb) misses.push(text);
      }
    }
    assert.ok(count - misses.length >= least, `${name}: ${count - misses.length} of ${count}\n${misses.join('\n')}`);
  }
});

test('joined words are read as the two they stand for', () => {
  const lists = JSON.parse(fs.readFileSync(path.join(__dirname, 'joined-words.json'), 'utf8'));
  for (const [text, want] of [...lists.cases, ...lists.fresh]) {
    const doc = B.read(text);
    const full = doc.sentences.flatMap(s => s.words).map(w => (w.joined ? ' ' : w.before) + w.pre + (w.full || w.text) + w.post).join('');
    assert.equal(full, want);
    assert.equal(B.write(doc), text);
    // So it means the same as the sentence written in full.
    assert.deepEqual(doc.sentences.map(B.blocksOf), B.read(want).sentences.map(B.blocksOf), text);
    assert.deepEqual(doc.sentences.map(B.partsOf), B.read(want).sentences.map(B.partsOf), text);
  }
  for (const [text, want] of [
    ["I'm tired.", { who: 'I', action: 'am', what: 'tired' }],
    ["Didn't he go?", { who: 'he', action: 'Did not go' }],
    ["Don't touch the oven.", { action: 'Do not touch', what: 'the oven' }],
    ["The dog that doesn't bite is mine.", { who: 'The dog that does not bite', action: 'is', what: 'mine' }],
    ["The dog that hasn't been barking is mine.", { who: 'The dog that has not been barking', action: 'is', what: 'mine' }],
  ]) assert.deepEqual(B.blocksOf(B.read(text).sentences[0]), want, text);
});

// 'link | who | action' for each clause, the way two-actions.json writes them.
const clausesIn = text => B.read(text).sentences.flatMap(s => B.clausesOf(s).map((c, n) => ({
  join: [s.clauses[n].sub ? c.as || '-' : null, c.blocks.link || ''], who: c.blocks.who || '', action: c.blocks.action || '' })));
const fits = (got, want) => got.length === want.length && want.every((w, n) => {
  const [join, who, action] = w.split('|').map(x => x.trim());
  const [, as, link] = join.match(/^(?:([^:]*):)?(.*)$/);
  const any = (list, text) => list.split('/').some(x => key(x) === key(text));
  return (as === undefined ? got[n].join[0] === null : as.split('/').includes(got[n].join[0])) && any(link, got[n].join[1])
    && any(who === '=' ? '' : who, got[n].who) && any(action, got[n].action);
});

test('each action in a sentence gets its own blocks', () => {
  const lists = JSON.parse(fs.readFileSync(path.join(__dirname, 'two-actions.json'), 'utf8'));
  for (const [name, least] of [['cases', 36], ['fresh', 30], ['book', 22]]) {
    const misses = lists[name].filter(([text, ...want]) => !fits(clausesIn(text), want)).map(([text]) => text);
    assert.ok(lists[name].length - misses.length >= least, `${name}: ${lists[name].length - misses.length}\n${misses.join('\n')}`);
  }
});

const CLAUSES = [
  ['He left, and when she came, he hid.', '| He | left', 'when:and when | she | came', '| he | hid'],
  ['As soon as he left, she smiled.', 'when:As soon as | he | left', '| she | smiled'],
  ["Even if it rains, we'll go.", 'if:Even if | it | rains', '| we | will go'],
  ['He whispered so that nobody heard.', '| He | whispered', 'why:so that | nobody | heard'],
  ['I wonder if it rained.', '| I | wonder', 'what:if | it | rained'],
  ['After eating, he slept.', 'when:After | | eating', '| he | slept'],
  ['When he left.', 'When | he | left'],
  ['I need my bike repaired and painted.', '| I | need'],
  ['I bought bread and butter knives.', '| I | bought'],
  ['I saw Tom and Ben run.', '| I | saw'],
  ['Because of the rain we stayed home.', '| we | stayed'],
  ['The man who sings slept.', '| The man who sings | slept'],
  ['The man who sings and dances slept.', '| The man who sings and dances | slept'],
  ['When he saw the dog the cat ran.', 'when:When | he | saw', '| the cat | ran'],
  ['When I saw you leave I cried.', 'when:When | I | saw', '| I | cried'],
  ['If he calls, tell me.', 'if:If | he | calls', '| | tell'],
  ['He cried when she came and left.', '| He | cried', 'when:when | she | came', 'when:and | = | left'],
  ['I like the cat and the dog my brother has.', '| I | like'],
  ['I know Tom and Ben are here.', '| I | know'],
  ['He slept but the three were awake.', '| He | slept', 'but | the three | were'],
  ['Anna jumps and skips.', '| Anna | jumps', 'and | = | skips'],
  ['After dinner Grandad dozed.', '| | dozed'],
  ['When did she leave?', '| she | did leave'],
  ['He ran so fast that he fell.', '| He | ran'],
  ['Suddenly it rained.', '| it | rained'],
  ['Even Tom left.', '| Even Tom | left'],
];
for (const [text, ...want] of CLAUSES)
  test(`clauses: ${text}`, () => assert.ok(fits(clausesIn(text), want), JSON.stringify(clausesIn(text))));

test('a clause that leans on another is also a block of it', () => {
  const [s] = B.read("She's late because it's raining, and he's asleep.").sentences;
  assert.deepEqual(B.blocksOf(s), { who: 'She', action: 'is', what: 'late', why: 'because it is raining' });
  assert.deepEqual(B.clausesOf(s), [
    { as: null, of: null, shares: null, blocks: { who: 'She', action: 'is', what: 'late' } },
    { as: 'why', of: 0, shares: null, blocks: { link: 'because', who: 'it', action: 'is raining' } },
    { as: null, of: null, shares: null, blocks: { link: 'and', who: 'he', action: 'is', what: 'asleep' } },
  ]);
  const shares = text => B.clausesOf(B.read(text).sentences[0]).map(c => c.shares);
  assert.deepEqual(shares('He ran, jumped and fell.'), [null, 0, 0]);
  assert.deepEqual(shares('When she came, he ran and hid.'), [null, null, 1]);
  assert.deepEqual(shares('Close the door and sit down.'), [null, null]);
  assert.equal(B.read('When she left, he cried.').sentences[0].clauses[0].of, 1);
  // This because belongs to him leaving.
  assert.deepEqual(B.blocksOf(B.read('She slept, and he left because it rained.').sentences[0]), { who: 'She', action: 'slept' });
  // Two actions side by side are still two blocks.
  assert.deepEqual(B.runsOf(B.read('He ran, jumped and fell.').sentences[0]).map(r => r.block), ['who', 'action', 'action', 'link', 'action']);
  assert.equal(B.blocksOf(B.read('He ran out of the house.').sentences[0]).where, 'out of the house');
});

test('a phrase with no action is not given one', () => {
  for (const text of ['The kitchen table', 'the old dog', 'A cup of tea', 'hello there my friend', 'Good morning', 'Tom Smith'])
    assert.equal(B.blocksOf(B.read(text).sentences[0]).action, undefined, text);
});

// ---------------------------------------------------------------------------------------- what a block is made of

const LETTER = { selector: 's', variation: 'v', name: 'n', action: 'a', modifier: 'm', link: 'l', filler: 'f' };
const partsIn = text => B.read(text).sentences.flatMap(s => B.partsOf(s)).map(p => LETTER[p]).join(' ');

test('words get the right label', () => {
  const marked = JSON.parse(fs.readFileSync(path.join(__dirname, 'word-parts.json'), 'utf8'));
  const book = name => load(name).map(s => [s.text, marked[name][s.id]]);
  // The fewest words that may be right, and how many there are.
  for (const [name, list, least, all] of [
    ['cases', marked.cases, 116, 117], ['first', book('sentences.json'), 191, 194], ['second', book('sentences-fresh.json'), 171, 171],
    ['fresh', marked.fresh, 171, 172], ['alice', book('sentences-alice.json'), 263, 267],
  ]) {
    let count = 0;
    const misses = [];
    for (const [text, marks] of list) {
      const got = partsIn(text).split(' ');
      const want = marks.split(' ');
      assert.equal(got.length, want.length, text);
      count += want.length;
      want.forEach((w, i) => { if (!w.split('/').includes(got[i])) misses.push(`${text} [${i + 1}: ${got[i]}, not ${w}]`); });
    }
    assert.equal(count, all, name);
    assert.ok(count - misses.length >= least, `${name}: ${count - misses.length} of ${count}\n${misses.join('\n')}`);
  }
});

const PARTS = [
  ['All the dogs sleep.', 's s n a'],
  ['Most of the dogs sleep.', 'n l s n a'],
  ['More dogs sleep.', 's n a'],
  ['No two dogs sleep.', 's s n a'],
  ['No one came.', 's n a'],
  ['No! Dogs sleep.', 'f n a'],
  ['He no longer sleeps.', 'n m m a'],
  ['How many dogs sleep?', 's s n a'],
  ['He jumped over.', 'n a m'],
  ['He jumped over the fence.', 'n a l s n'],
  ['I left it there.', 'n a n m'],
  ['I came from there.', 'n a l n'],
  ['It was a brutally honest answer.', 'n a s v v n'],
  ['Tom’s dog sleeps.', 's n a'],
  ['The extraordinarily complicated machine stopped.', 's v v n a'],
  ['The broken old chair fell.', 's v v n a'],
  ['Where did he go?', 'm a n a'],
  ['He knows where she went.', 'n a l n a'],
];
for (const [text, want] of PARTS) test(`labels: ${text}`, () => assert.equal(partsIn(text), want));

test('"no" counts things, so it stays in their block', () => {
  assert.deepEqual(B.blocksOf(B.read('The cat has no milk.').sentences[0]), { who: 'The cat', action: 'has', what: 'no milk' });
  assert.deepEqual(B.blocksOf(B.read('There are no dogs here.').sentences[0]), { who: 'no dogs', action: 'are', where: 'here' });
});

test('neighbours with the same label are one run', () => {
  const [s] = B.read('The quick brown fox jumps.').sentences;
  assert.deepEqual(B.partRunsOf(s, 1, 4), [{ part: 'variation', inverts: false, from: 1, to: 3 },
    { part: 'name', inverts: false, from: 3, to: 4 }]);
  // "Never" and "really" are both verb modifiers, but only one of them turns the meaning around.
  const [never] = B.read('He never really slept.').sentences;
  assert.deepEqual(B.partRunsOf(never, 1, 3).map(r => [r.part, r.inverts]), [['modifier', true], ['modifier', false]]);
});

const INVERTS = [
  ['I like cheese.', ''],
  ["I don't like cheese.", 'not'],
  ['i dont like cheese', 'not'],
  ["He can't go.", 'not'],
  ['He is not late.', 'not'],
  ['He ain’t late.', 'ain’t'],
  ['No dogs jump over the fence.', 'No'],
  ['No, dogs jump over the fence.', ''],
  ['No, no dogs jump.', 'no'],
  ['He never sleeps.', 'never'],
  ['He no longer sleeps.', 'no'],
  ['Nobody came.', 'Nobody'],
  ['I saw nothing.', 'nothing'],
  ['He ate without a spoon.', 'without'],
  ["Nobody didn't come.", 'Nobody not'],
];
for (const [text, want] of INVERTS)
  test(`inverts: ${text} [${want || 'nothing'}]`, () => {
    const [s] = B.read(text).sentences;
    const inverts = B.invertsOf(s);
    assert.equal(s.words.filter((w, i) => inverts[i]).map(w => w.full || w.text).join(' '), want);
  });

// ---------------------------------------------------------------------------------------------------- changing words

const find = (doc, word) => {
  const i = doc.sentences[0].words.findIndex(w => (w.full || w.text) === word);
  assert.ok(i >= 0, `"${word}" is not in "${B.write(doc)}"`);
  return i;
};
const swap = (text, word, to) => {
  const doc = B.read(text);
  const words = word.split(' ');
  const i = find(doc, words[0]);
  return B.write(B.replace(doc, 0, i, i + words.length, to).doc);
};
const pick = (text, word, id) => {
  const doc = B.read(text);
  const option = B.optionsFor(doc, 0, find(doc, word)).find(o => o.id === id);
  assert.ok(option, `no "${id}" for "${word}" in "${text}"`);
  return option.result ? B.write(option.result.doc) : text;
};

const SWAPS = [
  // The verb follows who it belongs to.
  ['The old dog sleeps by the fire.', 'dog', 'dogs', 'The old dogs sleep by the fire.'],
  ['The old dogs sleep by the fire.', 'dogs', 'cat', 'The old cat sleeps by the fire.'],
  ['The old dog slept by the fire.', 'dog', 'dogs', 'The old dogs slept by the fire.'],
  ['The soup is cold.', 'soup', 'drinks', 'The drinks are cold.'],
  ['The soup was cold.', 'soup', 'drinks', 'The drinks were cold.'],
  ["The cat doesn't drink milk.", 'cat', 'cats', "The cats don't drink milk."],
  ['the cat doesnt drink milk', 'cat', 'cats', 'the cats dont drink milk'],
  ['we havent eaten', 'we', 'he', 'he hasnt eaten'],
  ['The cat doesn’t drink milk.', 'cat', 'cats', 'The cats don’t drink milk.'],
  ['He has never eaten sushi.', 'He', 'They', 'They have never eaten sushi.'],
  ['Does the dog bite?', 'dog', 'dogs', 'Do the dogs bite?'],
  ['I need a new bike.', 'I', 'She', 'She needs a new bike.'],
  ['She is happy.', 'She', 'I', 'I am happy.'],
  ["She isn't happy.", 'She', 'I', 'I am not happy.'],
  ['The old dog sleeps.', 'The old dog', 'they', 'They sleep.'],
  ['The dog sleeps.', 'dog', 'dog and cat', 'The dog and cat sleep.'],
  ['The man with the red hat sells boats.', 'hat', 'hats', 'The man with the red hats sells boats.'],
  ['The man with the red hat sells boats.', 'man', 'men', 'The men with the red hat sell boats.'],
  ['The woman who lives next door plays the violin.', 'woman', 'women', 'The women who live next door play the violin.'],
  ['There is a spider in the bath.', 'spider', 'spiders', 'There are some spiders in the bath.'],
  ['The dog can sleep.', 'dog', 'dogs', 'The dogs can sleep.'],
  ['The dog likes the cat.', 'cat', 'cats', 'The dog likes the cats.'],
  // Each verb follows its own subject, and a shared subject has more than one verb.
  ['He runs and jumps.', 'He', 'They', 'They run and jump.'],
  ['They run and jump.', 'They', 'He', 'He runs and jumps.'],
  ['He can run and jump.', 'He', 'They', 'They can run and jump.'],
  ['They can run and jump.', 'They', 'He', 'He can run and jump.'],
  ['The dog barks and the cat sleeps.', 'dog', 'dogs', 'The dogs bark and the cat sleeps.'],
  ['The dog barks and the cat sleeps.', 'cat', 'cats', 'The dog barks and the cats sleep.'],
  ["I'm tired and it's cold.", 'I', 'she', "She's tired and it's cold."],
  ["She's late because it's raining.", 'She', 'They', "They're late because it's raining."],
  ['When she sleeps, he reads.', 'she', 'they', 'When they sleep, he reads.'],
  ['When she sleeps, he reads.', 'he', 'they', 'When she sleeps, they read.'],
  ["She's tired and it's cold.", 'and', 'but', "She's tired but it's cold."],
  ['He ran and jumped.', 'and jumped', '', 'He ran.'],
  ['The man who lives here sings and dances.', 'man', 'men', 'The men who live here sing and dance.'],
  // Joined words stay joined where they can, and are written in full where they can't.
  ["I'm cleaning the house.", 'I', 'she', "She's cleaning the house."],
  ["I'm cleaning the house.", 'I', 'they', "They're cleaning the house."],
  ['I’m tired.', 'I', 'she', 'She’s tired.'],
  ['im tired', 'i', 'she', 'shes tired'],
  ['im tired', 'i', 'we', "we're tired"],
  ["I'm tired.", 'I', 'the dogs', 'The dogs are tired.'],
  ["I've eaten.", 'I', 'she', "She's eaten."],
  ["She's eaten.", 'She', 'they', "They've eaten."],
  ["She's late.", 'She', 'James', 'James is late.'],
  ["I'll go.", 'I', 'Tom', 'Tom will go.'],
  ["I'll go.", 'I', 'she', "She'll go."],
  ["The dog's asleep.", 'dog', 'cat', "The cat's asleep."],
  ["The dog's asleep.", 'dog', 'dogs', 'The dogs are asleep.'],
  ["There's a spider in the bath.", 'spider', 'spiders', 'There are some spiders in the bath.'],
  ["The dog that's barking is mine.", 'dog', 'dogs', 'The dogs that are barking are mine.'],
  ["I'm tired.", 'am', 'was', 'I was tired.'],
  ["I'm tired.", 'am tired', 'am cold', "I'm cold."],
  ["I'm tired.", 'I', "she's", "She's tired."],
  ["I'm tired.", 'I am', "she's", "She's tired."],
  ["I'm tired.", 'I', '', 'Am tired.'],
  ["I'm tired.", 'am', '', 'I tired.'],
  ["I'm tired, mate.", 'I am', '', 'Tired, mate.'],
  ["I'm never late.", 'never', '', "I'm late."],
  ["Let's go.", 'us', 'him', 'Let him go.'],
  ["I won't go.", 'I', 'Tom', "Tom won't go."],
  ["I don't like cheese.", 'I', 'She', "She doesn't like cheese."],
  ["I don't like cheese.", 'like', 'eat', "I don't eat cheese."],
  ["I don't like cheese.", 'do not like', "don't eat", "I don't eat cheese."],
  ["He won't go.", 'will', 'can', "He can't go."],
  ["He can't go.", 'can', 'could', "He couldn't go."],
  ["He can't go.", 'can', 'will', "He won't go."],
  ["Can't he go?", 'Can', 'will', "Won't he go?"],
  ['He won’t go.', 'will', 'can', 'He can’t go.'],
  ['he wont go', 'will', 'does', 'he doesnt go'],
  ['he cant go', 'can', 'could', 'he couldnt go'],
  ["He won't go.", 'not', '', 'He will go.'],
  ["Won't he go?", 'not', '', 'Will he go?'],
  ['I cannot go.', 'I', 'They', 'They cannot go.'],
  ['I cannot go.', 'can', 'could', 'I could not go.'],
  ["He isn't here.", 'is', "wasn't", "He wasn't here."],
  ["He shouldn't've gone.", 'should', 'would', "He wouldn't've gone."],
  ["The dog that doesn't bite is mine.", 'dog', 'dogs', "The dogs that don't bite are mine."],
  ["I would've gone.", 'would', 'could', "I could've gone."],
  ["I'd've gone.", 'I', 'Tom', "Tom would've gone."],
  ["Tom's dog barks.", "Tom's", 'my', 'My dog barks.'],
  // Little words in front.
  ['I saw a dog.', 'dog', 'owl', 'I saw an owl.'],
  ['I saw an owl.', 'owl', 'unicorn', 'I saw a unicorn.'],
  ['There is no spider in the bath.', 'spider', 'spiders', 'There are no spiders in the bath.'],
  ['I saw a dog.', 'dog', 'angry dog', 'I saw an angry dog.'],
  ['I waited a minute.', 'minute', 'hour', 'I waited an hour.'],
  ['This dog barks.', 'dog', 'dogs', 'These dogs bark.'],
  // A plain verb takes the form of the one it replaces.
  ['The old dog slept by the fire.', 'slept', 'doze', 'The old dog dozed by the fire.'],
  ['The old dog slept by the fire.', 'slept', 'eat', 'The old dog ate by the fire.'],
  ['The dog sleeps.', 'sleeps', 'run', 'The dog runs.'],
  ['He has eaten it.', 'eaten', 'break', 'He has broken it.'],
  ['The kids are playing.', 'playing', 'run', 'The kids are running.'],
  ['The old dog slept by the fire.', 'slept', 'snores', 'The old dog snores by the fire.'],
  // Capitals and punctuation stay put.
  ['Dogs sleep.', 'Dogs', 'cats', 'Cats sleep.'],
  ['After dinner, Grandad dozed.', 'dinner', 'lunch', 'After lunch, Grandad dozed.'],
  ['Who slept in my bed?', 'bed', 'chair', 'Who slept in my chair?'],
  // Taking words out.
  ['The old dog slept.', 'old', '', 'The dog slept.'],
  ['The dog slept by the fire.', 'by the fire', '', 'The dog slept.'],
  ['Dogs sleep soundly.', 'soundly', '', 'Dogs sleep.'],
  ['I saw an old dog.', 'old', '', 'I saw a dog.'],
  ['Honestly the dog sleeps.', 'Honestly', '', 'The dog sleeps.'],
];
for (const [text, word, to, want] of SWAPS)
  test(`swap: ${text} [${word} > ${to || 'nothing'}]`, () => assert.equal(swap(text, word, to), want));

const PICKS = [
  ['The old dog sleeps by the fire.', 'dog', 'many', 'The old dogs sleep by the fire.'],
  ['The old dog sleeps by the fire.', 'fire', 'many', 'The old dog sleeps by the fires.'],
  ['A dog sleeps.', 'dog', 'many', 'Some dogs sleep.'],
  ['Dogs sleep.', 'Dogs', 'one', 'A dog sleeps.'],
  ['I bought that, dogs were sold.', 'dogs', 'one', 'I bought that, a dog was sold.'],
  ['My children are loud.', 'children', 'one', 'My child is loud.'],
  ['Three cups were on the table.', 'cups', 'one', 'One cup was on the table.'],
  ['The dog sleeps.', 'sleeps', 'past', 'The dog slept.'],
  ['The dog slept.', 'slept', 'present', 'The dog sleeps.'],
  ['The dogs slept.', 'slept', 'present', 'The dogs sleep.'],
  ['The dog slept.', 'slept', 'future', 'The dog will sleep.'],
  ['The dog will sleep.', 'sleep', 'past', 'The dog slept.'],
  ['The dog will sleep.', 'will', 'present', 'The dog sleeps.'],
  ['The soup is cold.', 'is', 'past', 'The soup was cold.'],
  ['The soup is cold.', 'is', 'future', 'The soup will be cold.'],
  ['The soup will be cold.', 'be', 'present', 'The soup is cold.'],
  ["The soup isn't cold.", 'is', 'future', "The soup won't be cold."],
  ["The soup won't be cold.", 'will', 'past', "The soup wasn't cold."],
  ["The cat didn't drink its milk.", 'did', 'present', "The cat doesn't drink its milk."],
  ["The cat didn't drink its milk.", 'drink', 'future', "The cat won't drink its milk."],
  ["The cat won't drink its milk.", 'will', 'past', "The cat didn't drink its milk."],
  ['He has never eaten sushi.', 'has', 'past', 'He had never eaten sushi.'],
  ['He has never eaten sushi.', 'eaten', 'future', 'He will never have eaten sushi.'],
  ['He will never have eaten sushi.', 'will', 'present', 'He has never eaten sushi.'],
  ['She never eats sushi.', 'eats', 'future', 'She will never eat sushi.'],
  ['Did the parcel arrive?', 'Did', 'future', 'Will the parcel arrive?'],
  ['Will the parcel arrive?', 'Will', 'present', 'Does the parcel arrive?'],
  ['The kids are playing outside.', 'playing', 'past', 'The kids were playing outside.'],
  ['The window was broken by the storm.', 'broken', 'future', 'The window will be broken by the storm.'],
  ['I left the house.', 'left', 'present', 'I leave the house.'],
  ['The dog bit me.', 'bit', 'present', 'The dog bites me.'],
  ["I'm tired.", 'am', 'past', 'I was tired.'],
  ['He ran and jumped.', 'ran', 'future', 'He will run and jump.'],
  ['He ran and jumped.', 'ran', 'present', 'He runs and jumps.'],
  ['He ran and jumped.', 'jumped', 'present', 'He runs and jumps.'],
  ['He ran and jumped.', 'jumped', 'future', 'He will run and jump.'],
  ['They will run and jump.', 'run', 'past', 'They ran and jumped.'],
  ["He won't run and jump.", 'run', 'past', "He didn't run and jump."],
  ['He is eating and drinking.', 'eating', 'past', 'He was eating and drinking.'],
  ['He has eaten and slept.', 'has', 'past', 'He had eaten and slept.'],
  ['He ran and was caught.', 'ran', 'future', 'He will run and be caught.'],
  ["I'm tired and it's cold.", 'is', 'past', "I'm tired and it was cold."],
  ["I'm tired and it's cold.", 'am', 'past', "I was tired and it's cold."],
  ['She opened the door and never smiled.', 'opened', 'future', 'She will open the door and never smile.'],
  ['When she left, he cried.', 'left', 'present', 'When she leaves, he cried.'],
  ["I won't be late.", 'will', 'present', 'I am not late.'],
  ["I don't like it.", 'do', 'past', "I didn't like it."],
  ["I don't like it.", 'like', 'future', "I won't like it."],
  ['I do not like it.', 'like', 'future', 'I will not like it.'],
  ["He isn't sleeping.", 'sleeping', 'past', "He wasn't sleeping."],
  ["Doesn't he sleep?", 'Does', 'future', "Won't he sleep?"],
  ["Won't he sleep?", 'Will', 'past', "Didn't he sleep?"],
  ['he doesnt sleep', 'does', 'future', 'he wont sleep'],
  ["I'm tired.", 'am', 'future', "I'll be tired."],
  ["I'll be tired.", 'will', 'present', "I'm tired."],
  ["I'll go.", 'will', 'past', 'I went.'],
  ["She's eaten.", 'has', 'past', "She'd eaten."],
  ["Tom's late.", 'is', 'future', 'Tom will be late.'],
  ["I've a dog.", 'have', 'future', 'I will have a dog.'],
  ["The dog's asleep.", 'dog', 'many', 'The dogs are asleep.'],
];
for (const [text, word, id, want] of PICKS)
  test(`pick: ${text} [${word}: ${id}]`, () => assert.equal(pick(text, word, id), want));

// plain, he..., yesterday he..., he has..., he is...
const VERBS = `purr purrs purred purred purring, sneeze sneezes sneezed sneezed sneezing, tick ticks ticked ticked ticking,
  scold scolds scolded scolded scolding, own owns owned owned owning, snow snows snowed snowed snowing, hoot hoots hooted hooted hooting,
  paste pastes pasted pasted pasting, snore snores snored snored snoring, stop stops stopped stopped stopping, hop hops hopped hopped hopping,
  hope hopes hoped hoped hoping, carry carries carried carried carrying, play plays played played playing, fix fixes fixed fixed fixing,
  watch watches watched watched watching, miss misses missed missed missing, buzz buzzes buzzed buzzed buzzing, go goes went gone going,
  die dies died died dying, tie ties tied tied tying, agree agrees agreed agreed agreeing, dye dyes dyed dyed dyeing,
  open opens opened opened opening, travel travels travelled travelled travelling, prefer prefers preferred preferred preferring,
  need needs needed needed needing, sing sings sang sung singing, bring brings brought brought bringing, feed feeds fed fed feeding,
  pass passes passed passed passing, show shows showed shown showing, mix mixes mixed mixed mixing, quit quits quit quit quitting,
  run runs ran run running, write writes wrote written writing, leave leaves left left leaving, bite bites bit bitten biting,
  lay lays laid laid laying, have has had had having, do does did done doing, be is was been being, google googles googled googled googling,
  rain rains rained rained raining, answer answers answered answered answering, undo undoes undid undone undoing`;
test('verb forms are spelled right, whichever form they start from', () => {
  for (const row of VERBS.split(',')) {
    const [base, s, past, part, ing] = row.trim().split(/\s+/);
    for (const from of new Set([base, s, past, part, ing])) assert.deepEqual(B.verbForms(from), { base, s, past, part, ing }, from);
  }
});

test('nothing is offered where it would make no sense', () => {
  const none = (text, word) => {
    const doc = B.read(text);
    assert.deepEqual(B.optionsFor(doc, 0, find(doc, word)).map(o => o.id), [], `${text} [${word}]`);
  };
  none('The dog can sleep.', 'sleep');
  none('Close the door quietly.', 'Close');
  none('Ben is a nurse.', 'Ben');
  none('We met on Saturday.', 'Saturday');
  none('The sheep slept.', 'sheep');
  none('She folded it carefully.', 'carefully');
});

test('it says what else it changed, and not what you changed yourself', () => {
  const doc = B.read('The old dog sleeps by the fire.');
  assert.deepEqual(B.replace(doc, 0, 2, 3, 'dogs').also, [{ from: 'sleeps', to: 'sleep' }]);
  assert.deepEqual(B.replace(doc, 0, 2, 3, 'cat').also, []);
  const option = (word, id) => B.optionsFor(doc, 0, find(doc, word)).find(o => o.id === id);
  assert.deepEqual(option('dog', 'many').result.also, [{ from: 'sleeps', to: 'sleep' }]);
  assert.equal(option('sleeps', 'future').text, 'will sleep');
  const both = B.read('He ran and jumped.');
  const later = word => B.optionsFor(both, 0, find(both, word)).find(o => o.id === 'future');
  assert.deepEqual([later('ran').text, later('ran').result.also], ['will run', [{ from: 'jumped', to: 'jump' }]]);
  assert.deepEqual([later('jumped').text, later('jumped').result.also], ['will jump', [{ from: 'ran', to: 'run' }, { from: '', to: 'will' }]]);
  assert.deepEqual(option('sleeps', 'future').result.also, []);
});

test('joined words are offered and counted in full', () => {
  const offers = (text, word) => {
    const doc = B.read(text);
    return B.optionsFor(doc, 0, find(doc, word)).map(o => (o.current ? '*' : '') + o.text);
  };
  assert.deepEqual(offers("I'm tired.", 'am'), ['was', '*am', 'will be']);
  assert.deepEqual(offers("I'll go.", 'go'), ['went', 'go', '*will go']);
  assert.deepEqual(offers("I don't go.", 'go'), ["didn't go", "*don't go", "won't go"]);
  const part = (text, from, to) => B.phrase(B.read(text).sentences[0].words.slice(from, to));
  assert.equal(part("I won't go.", 1, 2), 'will');
  assert.equal(part("I won't go.", 1, 4), "won't go");
  assert.equal(part("I won't go.", 2, 4), 'not go');
  assert.equal(part("I'm tired, mate.", 1, 4), 'am tired, mate');
  const doc = B.read("I've a dog.");
  const later = B.optionsFor(doc, 0, 1).find(o => o.id === 'future').result.doc;
  assert.deepEqual(B.blocksOf(later.sentences[0]), { who: 'I', action: 'will have', what: 'a dog' });
});

test('a change leaves the old document alone', () => {
  const doc = B.read('The old dog sleeps. It snores.');
  const before = JSON.stringify(doc);
  B.replace(doc, 0, 2, 3, 'dogs');
  B.setBlock(doc, 0, 0, 2, 'how');
  B.setPart(doc, 0, 0, 2, 'link');
  for (let i = 0; i < 4; i++) B.optionsFor(doc, 0, i);
  assert.equal(JSON.stringify(doc), before);
});

// ---------------------------------------------------------------------------------------------------- fixing blocks

test('a block fixed by hand stays fixed while other sentences change', () => {
  const text = 'Time flies like an arrow.';
  let doc = B.read(text);
  doc = B.setBlock(doc, 0, 0, 1, 'who').doc;
  doc = B.setBlock(doc, 0, 1, 2, 'action').doc;
  doc = B.setBlock(doc, 0, 2, 5, 'how').doc;
  const want = { who: 'Time', action: 'flies', how: 'like an arrow' };
  assert.deepEqual(B.blocksOf(doc.sentences[0]), want);
  const more = B.read(text + ' Dogs sleep.', doc);
  assert.equal(B.write(more), text + ' Dogs sleep.');
  assert.deepEqual(B.blocksOf(more.sentences[0]), want);
  assert.deepEqual(B.blocksOf(more.sentences[1]), { who: 'Dogs', action: 'sleep' });
});

test('a join can be made, moved and undone by hand', () => {
  const shape = doc => B.clausesOf(doc.sentences[0]).map(c => `${c.as || ''}:${c.blocks.link || ''}|${c.blocks.who || ''}|${c.blocks.action || ''}`);
  let doc = B.read("I'm tired and it's cold.");
  const text = B.write(doc);
  assert.deepEqual(shape(doc), [':|I|am', ':and|it|is']);
  // Out of the link block: one clause again.
  const one = B.setBlock(doc, 0, 3, 4, 'aside').doc;
  assert.equal(one.sentences[0].clauses.length, 1);
  assert.equal(one.sentences[0].words[3].block, 'aside');
  // And back.
  assert.deepEqual(shape(B.setBlock(one, 0, 3, 4, 'link').doc), [':|I|am', ':and|it|is']);
  assert.equal(B.write(one), text);

  // A whole clause can be another block of the one it leans on.
  doc = B.read("She's late since it's raining.");
  assert.deepEqual(shape(doc), [':|She|is', 'when:since|it|is raining']);
  doc = B.setBlock(doc, 0, 3, 7, 'why').doc;
  assert.deepEqual(shape(doc), [':|She|is', 'why:since|it|is raining']);
  assert.equal(B.blocksOf(doc.sentences[0]).why, 'since it is raining');

  // The clause it leaned on is taken out.
  doc = B.replace(B.read("She's late because it's raining."), 0, 0, 3, '').doc;
  assert.equal(B.write(doc), "Because it's raining.");
  assert.deepEqual(shape(doc), [':Because|it|is raining']);
});

test('after fixing a block, the verb knows who it belongs to', () => {
  let doc = B.read('Time flies like an arrow.');
  doc = B.setBlock(doc, 0, 0, 1, 'who').doc;
  doc = B.setBlock(doc, 0, 1, 2, 'action').doc;
  doc = B.setBlock(doc, 0, 2, 5, 'how').doc;
  assert.equal(B.write(B.replace(doc, 0, 0, 1, 'Birds').doc), 'Birds fly like an arrow.');
});

test('a label fixed by hand stays, and the rest of the sentence uses it', () => {
  let doc = B.read('The quick fox jumps over the dog.');
  doc = B.setPart(doc, 0, 4, 5, 'modifier').doc;
  const now = d => B.partsOf(d.sentences[0]).map(p => LETTER[p]).join(' ');
  assert.equal(now(doc), 's v n a m s n');
  assert.equal(now(B.read(B.write(doc) + ' Dogs sleep.', doc)), 's v n a m s n');
  assert.equal(now(B.replace(doc, 0, 4, 5, 'under').doc), 's v n a m s n');
  assert.equal(now(B.replace(doc, 0, 2, 3, 'foxes').doc), 's v n a m s n');
  // Moving it to another block starts it afresh.
  assert.equal(now(B.setBlock(doc, 0, 4, 5, 'who').doc), 's v n a m s n');
  assert.equal(B.setBlock(doc, 0, 4, 5, 'who').doc.sentences[0].words[4].part, undefined);

  // Left to itself, "two" with nothing to count is a name.
  doc = B.read('Two came.');
  assert.equal(now(doc), 'n a');
  doc = B.setPart(doc, 0, 0, 1, 'selector').doc;
  assert.equal(now(doc), 's a');
  assert.equal(now(B.replace(doc, 0, 0, 1, 'three').doc), 's a');

  // A word called a name can be made plural, and the word put in front of it isn't called one too.
  doc = B.setPart(B.read('I saw quick.'), 0, 2, 3, 'name').doc;
  assert.ok(B.optionsFor(doc, 0, 2).length);
  doc = B.setPart(B.read('Dogs sleep.'), 0, 0, 1, 'name').doc;
  doc = B.setPart(B.setPart(doc, 0, 0, 1, 'variation').doc, 0, 0, 1, 'name').doc;
  assert.equal(now(B.optionsFor(doc, 0, 0).find(o => o.id === 'one').result.doc), 's n a');
});

test('no change anyone can make throws, or leaves odd spaces', () => {
  const texts = ['sentences.json', 'sentences-fresh.json', 'sentences-alice.json'].flatMap(load).map(s => s.text);
  for (const text of texts) {
    const doc = B.read(text);
    doc.sentences.forEach((s, at) => s.words.forEach((w, i) => {
      const results = [
        ...['', 'owl', 'dogs', 'they', 'very old', 'run', "isn't", '😀', 'I'].map(t => B.replace(doc, at, i, i + 1, t)),
        ...B.optionsFor(doc, at, i).map(o => o.result).filter(Boolean),
        ...[...B.BLOCKS.map(b => b.id), null].map(b => B.setBlock(doc, at, i, i + 1, b)),
        ...B.PARTS.map(p => B.setPart(doc, at, i, i + 1, p.id)),
      ];
      for (const r of results) {
        const out = B.write(r.doc);
        assert.ok(!/ {2}|^ | $|undefined|null|NaN/.test(out), `${text} [${w.text}] gave "${out}"`);
        assert.equal(B.write(B.read(out)), out);
        for (const x of r.doc.sentences) for (const p of B.partsOf(x)) assert.ok(LETTER[p], `${out}: ${p}`);
      }
    }));
  }
});
