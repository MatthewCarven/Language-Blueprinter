// Language Blueprinter: the engine. Turns sentences into blocks and back, and changes words while keeping the sentence
// right. It knows nothing about the page: builder.js does the drawing.
//
// In a page:  <script src="vendor/compromise/compromise.js"></script> <script src="src/blueprinter.js"></script>
//             then use window.Blueprinter.
// In Node:    const Blueprinter = require('./src/blueprinter.js');
//
// A document is { sentences, tail }. A sentence is { words, clauses }. A clause is one action with everything that goes with
// it, so "I'm tired and it's cold" has two: { as, sub, of, passive, inverted, existential }.
//   sub     true if it leans on another clause: "because it's raining"
//   of      which clause it leans on               as      which block it is of that clause: 'why', or null
// A word is
//   { before, pre, text, post, label, block, role, part, full, joined, clause }
//   before  the space in front of it            label  what kind of word it is (see LABELS)
//   pre     punctuation stuck to its front      block  which block it's in, or null
//   post    punctuation stuck to its end        role   'subject', 'verb', 'relative verb' or null, for agreement
//   part    only there if it was set by hand: what the word does inside its block. partsOf() works out the rest.
//   full    only there if the word isn't written in full: 'am' for the "'m" in "I'm", 'will' for the "wo" in "won't"
//   clause  which of the sentence's clauses it's in. Its block is its block inside that clause.
//   joined  true if the word is stuck to the one before, like that "'m". "I'm" and "don't" are two words each.
// Joining before + pre + text + post for every word gives back exactly the text that was typed.

(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(require('../vendor/compromise/compromise.js'));
  else root.Blueprinter = make(root.nlp);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (nlp) {
  'use strict';

  const BLOCKS = [
    { id: 'who', name: 'Who', about: 'the one doing it, or being described' },
    { id: 'action', name: 'Action', about: 'what happens' },
    { id: 'what', name: 'What', about: 'the thing it happens to, or what something is' },
    { id: 'toWhom', name: 'To whom', about: 'who receives it' },
    { id: 'where', name: 'Where', about: 'a place' },
    { id: 'when', name: 'When', about: 'a time' },
    { id: 'how', name: 'How', about: 'the way it happens' },
    { id: 'why', name: 'Why', about: 'the reason' },
    { id: 'if', name: 'If', about: 'what it depends on' },
    { id: 'link', name: 'Link', about: 'joins one action to another' },
    { id: 'aside', name: 'Extra', about: 'words that could be dropped' },
  ];
  // What the words inside a block do. A block says what job something has in the sentence, and these say what it's made
  // of, so "the lazy dog" has the same parts whether it's a who or a where. 'label' is the label a word gets when it's
  // put in this part by hand.
  const PARTS = [
    { id: 'selector', name: 'Selector', about: 'which one, how many or whose: the, three, my, no', label: 'D' },
    { id: 'variation', name: 'Variation', about: 'what something is like: quick, brown, very old', label: 'J' },
    { id: 'name', name: 'Name', about: 'what something is called, or a word standing in for it: fox, Tom, she', label: 'N' },
    { id: 'action', name: 'Action', about: 'what happens, with its helpers: jumps, is, can', label: 'V' },
    { id: 'modifier', name: 'Verb modifier', about: 'changes the action by itself: quickly, never, yesterday', label: 'R' },
    { id: 'link', name: 'Link', about: 'joins two things: over, with, and, because', label: 'P' },
    { id: 'filler', name: 'Filler', about: 'adds nothing to the meaning: um, lol', label: 'I' },
  ];
  const LABELS = {
    N: 'noun or name', V: 'verb or helper', J: 'describing word', R: 'adverb', D: 'a, the, my, this, three',
    P: 'preposition or joining word', O: 'pronoun', C: 'and, or, but', I: 'filler',
  };

  const set = s => new Set(s.trim().split(/\s+/));
  const lower = s => s.toLowerCase().replace(/[‘’]/g, "'");
  const capital = s => s.charAt(0).toUpperCase() + s.slice(1);
  const startsCapital = s => s !== '' && s.charAt(0) !== s.charAt(0).toLowerCase();
  const inFull = w => w.full || w.text;
  const said = w => lower(inFull(w)); // what a word is, however it's written: "am" for the "'m" in "I'm"

  // ---------------------------------------------------------------------------------------------------- word lists

  const FILLER_START = set('um uh er like so ok okay well honestly basically anyway yeah hey oh');
  const FILLER_END = ['and stuff', 'or something', 'and things', 'or whatever', 'lol', 'haha'];
  const AUX = set(`can could will would shall should may might must do does did is are was were am have has had`);
  const MODAL = set('can could would shall should may might must');
  const BE = set('is are was were am be been being');
  const TAKES_NOT = set(`is are was were do does did has have had can could will would shall should must might need dare
    ought`);
  // "Won't" and "shan't" change the word in front as well.
  const BEFORE_NOT = { will: 'wo', shall: 'sha' };
  const NEGATIVE = set('not never');
  const INVERTS = set(`no not never nobody nothing nowhere none neither nor without ain't aint`);
  const RELATIVE = set('who that which');
  const PARTICLE_ALWAYS = set('up out away back');
  const PARTICLE = set('up out away back off down on over in');
  const TIME_ALONE = set('yesterday today tomorrow tonight');
  const TIME_HEAD = set(`yesterday today tomorrow tonight morning afternoon evening night day week month year hour minute
    weekend summer winter spring autumn noon midnight monday tuesday wednesday thursday friday saturday sunday january
    february march april may june july august september october november december`);
  const TIME_ADVERB = set('early late later soon now then yet already again always often sometimes recently');
  const PLACE_ADVERB = set(`home here there anywhere everywhere somewhere nowhere outside inside upstairs downstairs
    away`);
  const TIME_PREP = set('before after during until till since');
  const CLAUSE_TIME = set('before after until till while when once');
  // Words that start a clause leaning on another, and which block it becomes. Null means none of them fits.
  const LEANS = {
    because: 'why', when: 'when', whenever: 'when', while: 'when', before: 'when', after: 'when', until: 'when', till: 'when',
    since: 'when', once: 'when', as: 'when', if: 'if', unless: 'if', although: null, though: null, whereas: null,
  };
  const leans = k => Object.prototype.hasOwnProperty.call(LEANS, k);
  const ALSO_BEFORE_NOUNS = set('before after until till since as'); // "before lunch"
  const WONDERS = set('wonder ask know see check doubt decide care remember forget tell');
  const FOCUS = set('even only almost not nearly just hardly quite'); // "even Tom left"
  const CAUSES = set('need want have get see hear like keep find'); // "need my bike repaired and painted"
  const HELP_LIKE = set('help helps helped ask asks asked tell tells told let lets');
  const WH = { where: 'where', when: 'when', why: 'why', how: 'how', what: 'what' };

  const POSSESSIVE = set('my your his her its our their');
  const PLURAL_PRONOUN = set('we they these those many both few several you');
  const PRONOUN = set(`i you he she it we they me him us them this that these those who someone somebody anyone anybody
    everyone everybody nobody something anything everything nothing`);
  const ONE_WORD = set('a an this that one each every another');
  const MANY_WORD = set('these those two three four five six seven eight nine ten many several few both');
  const QUANTITY = set('all many much few several more most');
  const QUANTITY_OF = set('lot lots couple plenty bit');
  const ALWAYS_SELECTS = set('a an the every my your our their its');
  const OWNED = set('mine yours his hers ours theirs');
  const ASKS_WHICH = set('what which whose');
  // Words that strengthen or weaken the word after them.
  const DEGREE = set(`very too so really quite rather extremely incredibly almost nearly completely totally absolutely
    fairly slightly terribly awfully particularly especially perfectly highly far much more most less least as how`);
  const SHORT = { am: "'m", is: "'s", has: "'s", us: "'s", are: "'re", have: "'ve", will: "'ll", would: "'d", had: "'d", did: "'d" };
  // Joined words typed without their apostrophe. "Were", "well", "ill", "id", "hell", "shell", "shed" and "wed" are left
  // out, as they're words themselves. "Its" can be either: see itsIsJoined.
  const NO_APOSTROPHE = new Map(`i'm i've you're you've you'll he's she's it'll we've they're they've they'll that's what's
    who's where's there's here's how's`.split(/\s+/).map(w => [w.replace("'", ''), w]));
  const NEEDS_APOSTROPHE = set('were well ill id hell shell shed wed hed');
  const ALWAYS_PLURAL = set('clothes scissors trousers pants jeans shorts people police cattle');

  // base, past, past participle. compromise guesses wrongly when handed some of these ("left" gives "lefted"). Purr and
  // paste are regular, but are here because "purred" and "pasted" look like forms of "pur" and "past".
  const IRREGULAR = new Map();   // base -> { past, part }
  const IRREGULAR_BASE = new Map(); // any form -> base
  for (const line of `be was been, bear bore borne, beat beat beaten, become became become, begin began begun, bend bent bent,
    bet bet bet, bind bound bound, bite bit bitten, bleed bled bled, blow blew blown, break broke broken, breed bred bred,
    bring brought brought, build built built, burst burst burst, buy bought bought, catch caught caught, choose chose chosen,
    come came come, cost cost cost, creep crept crept, cut cut cut, deal dealt dealt, dig dug dug, do did done, draw drew drawn,
    drink drank drunk, drive drove driven, eat ate eaten, fall fell fallen, feed fed fed, feel felt felt, fight fought fought,
    find found found, flee fled fled, fly flew flown, forbid forbade forbidden, forget forgot forgotten, forgive forgave forgiven,
    freeze froze frozen, get got got, give gave given, go went gone, grow grew grown, hang hung hung, have had had,
    hear heard heard, hide hid hidden, hit hit hit, hold held held, hurt hurt hurt, keep kept kept, kneel knelt knelt,
    know knew known, lay laid laid, lead led led, leave left left, lend lent lent, let let let, light lit lit, lose lost lost,
    make made made, mean meant meant, meet met met, pay paid paid, put put put, quit quit quit, read read read, ride rode ridden,
    ring rang rung, rise rose risen, run ran run, say said said, see saw seen, seek sought sought, sell sold sold, send sent sent,
    set set set, shake shook shaken, shine shone shone, shoot shot shot, show showed shown, shrink shrank shrunk, shut shut shut,
    sing sang sung, sink sank sunk, sit sat sat, sleep slept slept, slide slid slid, speak spoke spoken, spend spent spent,
    spin spun spun, split split split, spread spread spread, stand stood stood, steal stole stolen, stick stuck stuck,
    sting stung stung, strike struck struck, swear swore sworn, sweep swept swept, swim swam swum, swing swung swung,
    take took taken, teach taught taught, tear tore torn, tell told told, think thought thought, throw threw thrown,
    understand understood understood, wake woke woken, wear wore worn, weep wept wept, win won won, wind wound wound,
    write wrote written, arise arose arisen, awake awoke awoken, cast cast cast, cling clung clung, grind ground ground,
    overcome overcame overcome, overtake overtook overtaken, rid rid rid, shed shed shed, sling slung slung, slit slit slit,
    spit spat spat, spring sprang sprung, stink stank stunk, stride strode stridden, string strung strung,
    thrust thrust thrust, tread trod trodden, undo undid undone, undergo underwent undergone, upset upset upset,
    weave wove woven, withdraw withdrew withdrawn, wring wrung wrung, misunderstand misunderstood misunderstood,
    mistake mistook mistaken, rebuild rebuilt rebuilt, rewrite rewrote rewritten, redo redid redone, foresee foresaw foreseen,
    purr purred purred, paste pasted pasted`.split(',')) {
    const [base, past, part] = line.trim().split(/\s+/);
    IRREGULAR.set(base, { past, part });
    for (const form of [past, part]) if (form !== base) IRREGULAR_BASE.set(form, base);
  }
  for (const form of ['am', 'is', 'are', 'was', 'were', 'being']) IRREGULAR_BASE.set(form, 'be');

  // Two-part verbs that double their last letter: "travelled", "preferred". Most don't: "opened".
  const DOUBLES = set(`admit begin cancel commit compel control equip expel forbid forget label level model occur omit patrol
    permit prefer propel quarrel rebel refer regret repel signal submit transfer travel tunnel`);

  // ------------------------------------------------------------------------------------------- verb and noun forms

  const cache = new Map();
  const remember = (kind, word, work) => {
    const key = kind + ' ' + word;
    if (!cache.has(key)) cache.set(key, work());
    return cache.get(key);
  };
  const conjugate = word => nlp(word).tag('Verb').verbs().conjugate()[0] || {};

  // "sleeps", "slept" and "sleeping" to "sleep".
  const baseOf = word => remember('base', word, () => {
    if (IRREGULAR_BASE.has(word)) return IRREGULAR_BASE.get(word);
    if (IRREGULAR.has(word) || !/(s|ed|ing)$/.test(word)) return word;
    // compromise makes the first guess. It only counts if the guess really has this form.
    const stem = word.replace(/(ied|ies)$/, 'y').replace(/(s|ed|ing)$/, '');
    const guesses = [lower(conjugate(word).Infinitive || word), stem + 'e', stem, stem.slice(0, -1), word];
    return guesses.find(b => b === word || (b.length > 1 && Object.values(formsOf(b)).includes(word)));
  });

  const formsOf = base => remember('forms', base, () => {
    if (base === 'be') return { base, s: 'is', past: 'was', part: 'been', ing: 'being' };
    // Spelling rules, because compromise invents some forms: "purrred", "snoze" for sneezed.
    const y = /[^aeiou]y$/.test(base);
    const e = /e$/.test(base);
    const twice = DOUBLES.has(base) || /^[^aeiou]*(qu)?[aeiou][^aeiouwxy]$/.test(base) ? base.slice(-1) : '';
    const past = y ? base.slice(0, -1) + 'ied' : e ? base + 'd' : base + twice + 'ed';
    return {
      base,
      s: base === 'have' ? 'has' : y ? base.slice(0, -1) + 'ies' : /(s|x|z|ch|sh|[^aeiou]o)$/.test(base) ? base + 'es' : base + 's',
      ing: /ie$/.test(base) ? base.slice(0, -2) + 'ying'
        : e && !/(ee|oe|ye)$/.test(base) ? base.slice(0, -1) + 'ing' : base + twice + 'ing',
      past: (IRREGULAR.get(base) || { past }).past,
      part: (IRREGULAR.get(base) || { part: past }).part,
    };
  });

  for (const base of IRREGULAR.keys())
    for (const form of [formsOf(base).s, formsOf(base).ing]) if (!IRREGULAR_BASE.has(form)) IRREGULAR_BASE.set(form, base);

  function formOf(word) {
    const f = formsOf(baseOf(word));
    return ['s', 'ing', 'past', 'part'].find(name => f[name] === word && word !== f.base) || 'base';
  }

  const nouns = word => nlp(word).tag('Noun').nouns();
  const pluralOf = word => remember('plural', word, () =>
    ALWAYS_PLURAL.has(word) ? word
      : word.endsWith('-in-law') ? pluralOf(word.slice(0, -7)) + '-in-law' : nouns(word).toPlural().text() || word);
  const singularOf = word => remember('singular', word, () =>
    (word.endsWith('-in-law') ? singularOf(word.slice(0, -7)) + '-in-law' : nouns(word).toSingular().text() || word));
  const isPlural = word => remember('isPlural', word, () =>
    ALWAYS_PLURAL.has(word) || (nouns(word).isPlural().found && singularOf(word) !== word));
  const isName = word => remember('isName', word, () => nlp(word).has('#ProperNoun'));

  const wantsAn = word => {
    const k = lower(word);
    if (/^(hour|honest|honou?r|heir)/.test(k)) return true;
    if (/^(uni([^mn]|$)|use|usu|eu|one|once|ut[ie])/.test(k)) return false;
    return /^[aeiou]/.test(k);
  };

  // ------------------------------------------------------------------------------------------------------- reading

  const bare = s => lower(s).replace(/[^\p{L}\p{N}']/gu, '');

  function makeWord(token) {
    const before = token.match(/^\s*/)[0];
    const rest = token.slice(before.length);
    const [, pre, text, post] = rest.match(/^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{N}]*)$/su);
    return text === '' ? { before, pre: '', text: rest, post: '' } : { before, pre, text, post };
  }

  function labelOf(tags) {
    const has = t => tags.includes(t);
    if (has('Expression')) return 'I';
    if (has('Possessive') || has('Determiner') || has('Value')) return 'D';
    if (has('Pronoun') || has('There') || has('QuestionWord')) return 'O';
    if (has('Adverb') || has('Negative')) return 'R';
    if (has('Particle') || has('Preposition') || has('Conjunction')) return 'P';
    if (has('Verb')) return 'V';
    if (has('Adjective')) return 'J';
    return 'N';
  }

  const termsOf = text => nlp(text).json({ terms: true }).flatMap(s => s.terms);
  const plain = s => s.replace(/[‘’]/g, "'");

  // "Its cold" is "it is cold", but "its old roof" has an owner. Read as "it is ...", an owner leaves a loose noun.
  function itsIsJoined(words, i) {
    const rest = words.slice(i + 1).map(w => Object.assign({}, w));
    if (words[i].post || !rest.length) return false;
    label([{ pre: '', text: 'it', post: '' }, { pre: '', text: 'is', post: '' }, ...rest]);
    const next = rest.find((w, j) => !('RJ'.includes(w.label) || (w.label === 'D' && !ALWAYS_SELECTS.has(said(w)) && rest[j + 1])));
    return !next || next.label !== 'N' || TIME_ALONE.has(said(next)) || OWNED.has(said(next));
  }

  // Cuts the "n't" off "don't", and off "dont". In "shouldn't've" there's one more piece. "Ain't" could be "am not", "is
  // not" or "are not", so it stays.
  function splitNot(w) {
    const [, start, not, have] = w.text.match(/^(.+?)(n['’]?t|(?<=can)not)(['’]ve)?$/i) || [];
    if (!start) return [w];
    const k = lower(start);
    const verb = Object.keys(BEFORE_NOT).find(v => BEFORE_NOT[v] === k) || (k === 'ca' ? 'can' : k);
    if (!TAKES_NOT.has(verb)) return [w];
    const at = k === 'ca' ? 3 : start.length; // "can" keeps its n
    const pieces = [{ text: w.text.slice(0, at) }, { text: w.text.slice(at, start.length + not.length), full: 'not', joined: true }];
    if (BEFORE_NOT[verb]) pieces[0].full = sameCase(w.text, verb);
    if (have) pieces.push({ text: have, full: 'have', joined: true });
    return pieces.map((p, n) => Object.assign({ before: n ? '' : w.before, pre: n ? '' : w.pre, text: '',
      post: n < pieces.length - 1 ? '' : w.post }, p));
  }

  // Cuts words that stand for two: "I'm" into "I" and "'m", "she's" into "she" and "'s", "don't" into "do" and "n't".
  // compromise knows when 's is "is", when it's "has", and when it shows an owner and has to stay.
  function splitJoined(typed) {
    const words = typed.flatMap(splitNot);
    const spelled = words.map((w, i) => {
      const k = lower(w.text);
      if (w.full) return w.full;
      return k === 'its' && itsIsJoined(words, i) ? "it's" : NO_APOSTROPHE.get(k) || plain(w.text);
    });
    if (!spelled.some(s => s.includes("'"))) return words;
    const terms = termsOf(words.map((w, i) => w.pre + spelled[i] + w.post).join(' ').replace(/[‘’]/g, "'"));
    const verbs = terms.filter(t => t.tags.includes('Verb')).length;
    let at = 0;
    return words.flatMap((w, i) => {
      const full = [];
      for (let got = 0; at < terms.length && (got < bare(spelled[i]).length || terms[at].text === ''); at++) {
        got += bare(terms[at].text).length;
        full.push(terms[at].implicit);
      }
      const pieces = spelled[i].split(/(?=')/);
      // "The baby's crying" is taken for a cry that the baby owns. With no other verb, it isn't.
      if (pieces.length === 2 && pieces[1] === "'s" && !full[full.length - 1] && !verbs && !w.post && words[i + 1]
        && /..ing$/.test(lower(words[i + 1].text)) && formOf(lower(words[i + 1].text)) === 'ing') full.push('is');
      // The full forms come last: "guinea-pig's" is three words to compromise.
      const ends = pieces.length < 2 ? [] : full.slice(1 - pieces.length);
      if (!ends.length || !ends.every((f, n) => SHORT[f] === lower(pieces[n + 1]))) return [w];
      let from = 0;
      return pieces.map((piece, n) => {
        const text = w.text.slice(from, from += piece.length);
        return Object.assign({ before: n ? '' : w.before, pre: n ? '' : w.pre, text, post: n < pieces.length - 1 ? '' : w.post },
          n ? { full: ends[n - 1], joined: true } : {});
      });
    });
  }

  // Gives every word its label. compromise may cut words differently ("guinea-pig" is two to it), so its terms are
  // matched up by their letters. If that ever fails, each word is labelled by itself.
  function label(words) {
    const lettered = text => termsOf(text).filter(t => bare(t.text) !== '');
    const shown = w => w.full || (w.text === '&' ? 'and' : plain(w.text));
    const parts = lettered(plain(words.map(w => w.pre + shown(w) + w.post).join(' ')));
    let at = 0;
    let lost = false;
    for (const w of words) {
      const wanted = bare(shown(w)).length;
      let got = 0;
      let tags = null;
      while (got < wanted && at < parts.length) {
        tags = parts[at].tags || [];
        got += bare(parts[at++].text).length;
      }
      if (got !== wanted) { lost = true; break; }
      w.label = tags ? labelOf(tags) : 'I';
    }
    if (lost || at !== parts.length)
      for (const w of words) w.label = bare(w.text) === '' ? 'I' : labelOf((lettered(inFull(w))[0] || {}).tags || []);

    words.forEach((w, i) => {
      const k = said(w);
      if (k === 'and' || k === 'or' || k === 'but' || k === '&') w.label = 'C';
      if (k === 'where' || k === 'when' || k === 'why' || k === 'how' || (w.label === 'P' && FOCUS.has(k))) w.label = 'R';
      // "No dogs", but not "No, dogs" or "no longer". Also "many dogs" and "all the dogs", but not "more beautiful".
      const next = w.post ? null : words[i + 1];
      if (k === 'stuff' && i > 0 && words[i - 1].label === 'C') w.label = 'N'; // "clothes and stuff"
      if (next && ((k === 'no' && lower(next.text) !== 'longer') || QUANTITY.has(k))) {
        if (next.label === 'V' && /(s|ing)$/.test(lower(next.text)) && !AUX.has(lower(next.text))) next.label = 'N';
        if (next.label === 'N' || (k === 'no' && 'JRD'.includes(next.label) && !ALWAYS_SELECTS.has(lower(next.text)))
          || (next.label === 'J' && k !== 'more' && k !== 'most' && k !== 'much')
          || (next.label === 'D' && k === 'all')) w.label = 'D';
      }
      // "The exhausted runner": what follows "the" can't be the action.
      let front = i - 1;
      while (words[front] && words[front].label === 'R' && !words[front].post) front--;
      if (w.label === 'V' && !AUX.has(k) && !w.post && words[i + 1] && 'NJ'.includes(words[i + 1].label) && words[front]
        && ALWAYS_SELECTS.has(said(words[front])) && ['ing', 'past', 'part'].includes(formOf(k))) w.label = 'J';
      if (k === 'her' && w.label === 'D' && !(words[i + 1] && 'NJ'.includes(words[i + 1].label))) w.label = 'O';
    });
  }

  // Decides which block each labelled word belongs to. Simple rules for sentences with one main verb: see WORKLOG.md
  // for how well they do. Returns what the rest of the engine needs to know about the sentence's shape.
  function group(words) {
    for (const w of words) { w.block = null; w.role = null; }
    let ws = words.map(w => ({ w, k: said(w), l: w.label, comma: /[,;:]/.test(w.post) }));
    const add = (block, list) => { for (const x of list) x.w.block = block; };

    // Filler at either end.
    while (ws.length > 2 && FILLER_START.has(ws[0].k)) add('aside', [ws.shift()]);
    for (let again = true; again;) {
      again = false;
      for (const f of FILLER_END) {
        const parts = f.split(' ');
        if (ws.length > parts.length + 1 && parts.every((p, i) => ws[ws.length - parts.length + i].k === p)) {
          add('aside', ws.splice(-parts.length));
          again = true;
        }
      }
    }

    const is = (i, labels) => i < ws.length && labels.includes(ws[i].l);

    // Reads one noun phrase (or a lone describing word) from i, and returns where it ends.
    const phraseEnd = i => {
      let j = i;
      if (is(j, 'O') || (j < ws.length && TIME_ALONE.has(ws[j].k))) return j + 1;
      let noun = false;
      while (j < ws.length) {
        const x = ws[j];
        if (j > i && (ws[j - 1].comma || TIME_ALONE.has(x.k))) break;
        if (x.l === 'N') noun = true;
        else if (x.l === 'D' || x.l === 'J') { if (noun) break; }
        else if (!(x.l === 'R' && is(j + 1, 'J') && !noun)) break;
        j++;
      }
      return j;
    };
    const isTime = list => list.length > 0 && TIME_HEAD.has(list[list.length - 1].k);
    const adverb = x =>
      add(TIME_ADVERB.has(x.k) || TIME_ALONE.has(x.k) ? 'when' : PLACE_ADVERB.has(x.k) ? 'where' : 'how', [x]);

    let i = 0;
    let subject = [];
    let inverted = false;
    const action = [];

    // "Where did you..."
    if (ws.length > 1 && WH[ws[0].k] && AUX.has(ws[1].k)) { add(WH[ws[0].k], [ws[0]]); i = 1; }

    const asked = i + 1 < ws.length && ws[i + 1].k === 'not' ? i + 2 : i + 1;
    if (i < ws.length && AUX.has(ws[i].k) && is(asked, 'DNOJ')) {
      // A question with the helper first: "Can you move...", "Don't you like..."
      inverted = true;
      action.push(...ws.slice(i, asked));
      const end = phraseEnd(asked);
      subject = ws.slice(asked, end);
      i = end;
    } else {
      // "Because of the rain, ...", "After dinner, ..." and "Yesterday ..."
      if (ws[i] && ws[i].k === 'because' && ws[i + 1] && ws[i + 1].k === 'of') {
        const end = phraseEnd(i + 2);
        add('why', ws.slice(i, end));
        i = end;
      } else if (is(i, 'P')) {
        const end = phraseEnd(i + 1);
        const list = ws.slice(i, end);
        add(isTime(list) || TIME_PREP.has(ws[i].k) ? 'when' : 'where', list);
        i = end;
      } else if (i < ws.length && TIME_ALONE.has(ws[i].k) && !is(i + 1, 'V')) add('when', [ws[i++]]);

      // Everything up to the main verb, stepping over "that bit me" and "who lives next door".
      while (is(i, 'R') && i + 1 < ws.length && !is(i + 1, 'JVR') && !FOCUS.has(ws[i].k) && !WH[ws[i].k]) adverb(ws[i++]);
      const from = i;
      while (i < ws.length && ws[i].l !== 'V') {
        if (RELATIVE.has(ws[i].k) && i > from && ws[i - 1].l === 'N') {
          const pronoun = i;
          while (i < ws.length && ws[i].l !== 'V') i++;
          // In "the dog that bites me", bites goes with dog. In "the dog that I like", like doesn't.
          if (is(i, 'V') && ws.slice(pronoun + 1, i).every(x => x.l === 'R')) ws[i].w.role = 'relative verb';
          // In "the dog that is barking is mine", the second "is" belongs to the dog again. In "that doesn't bite", the
          // "not" belongs with the rest. And in "the man who sings and dances left", only "left" is the man's own.
          const starts = j => AUX.has(ws[j].k) || ['s', 'past'].includes(formOf(ws[j].k));
          for (let main = false; is(i, 'V') ? !(main && starts(i)) : is(i, 'R') && AUX.has(ws[i - 1].k) && is(i + 1, 'V'); i++)
            if (is(i, 'V') && !AUX.has(ws[i].k)) main = true;
          while (is(i, 'C') && is(i + 1, 'V') && ws.slice(i + 2).some(x => x.l === 'V')) i += 2;
        } else i++;
      }
      subject = ws.slice(from, i);
      while (subject.length && subject[subject.length - 1].l === 'R') {
        const x = subject.pop();
        if (NEGATIVE.has(x.k)) action.push(x); else adverb(x);
      }
    }

    // The verb group.
    while (i < ws.length) {
      if (is(i, 'V') || NEGATIVE.has(ws[i].k)) action.push(ws[i++]);
      else if (is(i, 'R') && is(i + 1, 'V')) adverb(ws[i++]);
      else break;
    }
    // "Ran out", but not "ran out of the house" or "was out".
    const startsPhrase = j => is(j, 'DNOJ');
    const startsOf = j => j < ws.length && ws[j].k === 'of';
    if (i < ws.length && action.length && PARTICLE.has(ws[i].k) && !startsOf(i + 1) && !BE.has(action[action.length - 1].k)
      && (PARTICLE_ALWAYS.has(ws[i].k) || !startsPhrase(i + 1))) action.push(ws[i++]);

    const verbs = action.filter(x => x.l === 'V' || AUX.has(x.k));
    const main = verbs[verbs.length - 1];
    const passive = verbs.length > 1 && BE.has(verbs[verbs.length - 2].k) && !main.k.endsWith('ing');
    const existential = subject.length === 1 && subject[0].k === 'there';

    // Whatever follows the verb.
    const phrases = [];
    const objects = () => phrases.filter(p => p.type === 'object');
    while (i < ws.length) {
      const x = ws[i];
      if (x.k === 'because') { add('why', ws.slice(i)); break; }
      if (CLAUSE_TIME.has(x.k) && ws.slice(i + 1).some(y => y.l === 'V')) { add('when', ws.slice(i)); break; }
      if (x.k === 'at' && i + 1 < ws.length && ws[i + 1].k === 'all') { add('how', ws.slice(i, i + 2)); i += 2; continue; }

      // "need my resume fixed", "need someone to take...", "want to eat..."
      if (x.l === 'V' || (x.k === 'to' && is(i + 1, 'V'))) {
        const last = phrases[phrases.length - 1];
        if (last && last.type === 'object' && !(main && HELP_LIKE.has(main.k))) last.words.push(...ws.slice(i));
        else {
          if (last && last.type === 'object') last.type = 'helped';
          phrases.push({ type: 'object', words: ws.slice(i) });
        }
        break;
      }
      if (PARTICLE.has(x.k) && objects().length && !startsPhrase(i + 1) && !startsOf(i + 1)) { action.push(x); i++; continue; }
      if (x.l === 'P') {
        const end = Math.max(phraseEnd(i + 1), i + 1);
        const list = ws.slice(i, end);
        if (x.k === 'of' && phrases.length) phrases[phrases.length - 1].words.push(...list);
        else phrases.push({ type: 'prep', words: list });
        i = end;
        continue;
      }
      if (x.l === 'C' && objects().length && startsPhrase(i + 1)) {
        const end = phraseEnd(i + 1);
        objects().pop().words.push(...ws.slice(i, end));
        i = end;
        continue;
      }
      if (x.l === 'R' && !is(i + 1, 'J')) { adverb(x); i++; continue; }
      const end = Math.max(phraseEnd(i), i + 1);
      const list = ws.slice(i, end);
      if (isTime(list)) phrases.push({ type: 'time', words: list });
      else if (list.length === 1 && PLACE_ADVERB.has(list[0].k)) phrases.push({ type: 'place', words: list });
      else phrases.push({ type: 'object', words: list });
      i = end;
    }

    const things = objects();
    let agreesWith = subject;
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
      } else if (existential && p === things[0]) { add('who', p.words); agreesWith = p.words; }
      else if (things.length === 2 && p === things[0]) add('toWhom', p.words);
      else add('what', p.words);
    }
    if (!existential) add(passive ? 'what' : 'who', subject);
    add('action', action);
    for (const x of agreesWith) if (!x.w.role) x.w.role = 'subject';
    for (const x of verbs) x.w.role = 'verb';
    return { passive, inverted, existential };
  }

  function readSentence(text) {
    const words = splitJoined((text.match(/\s*\S+/g) || []).map(makeWord));
    label(words);
    return { words, clauses: arrange(words, clausesIn(words)) };
  }

  // Groups the words of one clause, looking harder for a verb if there seems to be none.
  function groupClause(words) {
    const shape = group(words);
    if (words.some(w => w.role === 'verb')) return shape;
    const verb = hiddenVerb(words);
    if (!verb) return shape;
    verb.label = 'V';
    return group(words);
  }

  // Gives every word its clause and its block. A cut is { from, link, as, sub }: where the clause starts, and which words
  // join it to the rest: [from, to].
  function arrange(words, cuts) {
    const clauses = cuts.map((cut, n) => {
      const own = words.slice(cut.from, n + 1 < cuts.length ? cuts[n + 1].from : words.length);
      const link = cut.link ? words.slice(...cut.link) : [];
      for (const w of own) w.clause = n;
      const shape = groupClause(own.filter(w => !link.includes(w)));
      for (const w of link) { w.block = 'link'; w.role = null; }
      return Object.assign({ as: cut.as || null, sub: Boolean(cut.sub), of: null }, shape);
    });
    return attach(clauses, cuts.map(cut => cut.front));
  }

  // "When she left, he cried": the first leans on the second. "He cried when she left": the second leans on the first.
  function attach(clauses, front = []) {
    if (clauses.length && clauses.every(c => c.sub)) Object.assign(clauses[0], { sub: false, as: null });
    clauses.forEach((c, n) => {
      if (!c.sub) { c.of = null; return; }
      const before = clauses.slice(0, n).map(x => x.sub).lastIndexOf(false);
      const after = clauses.findIndex((x, m) => m > n && !x.sub);
      c.of = after >= 0 && (front[n] || before < 0) ? after : before;
    });
    return clauses;
  }

  // ------------------------------------------------------------------------------------------------------- clauses

  // What some words would be as a clause by themselves. Works on copies.
  function tryOut(list) {
    const words = list.map(w => Object.assign({}, w, { clause: 0 }));
    const shape = groupClause(words);
    const at = words.findIndex(w => w.role === 'verb');
    const verbs = words.filter(w => w.role === 'verb');
    const subject = words.filter((w, i) => w.role === 'subject' && (i < at || shape.inverted || shape.existential));
    return { words, shape, at, verbs, subject, found: list.map((w, i) => (w.label === words[i].label ? null : i)).filter(i => i !== null) };
  }

  // Whether a verb can carry a clause with this subject: "the dog barks", but not "the dog barking" or "the dog bark".
  function carries(verb, number) {
    const k = said(verb);
    if (MODAL.has(k) || k === 'had' || k === 'did') return true;
    if (k === 'is' || k === 'has' || k === 'does') return number === '3';
    if (k === 'am') return number === '1';
    if (k === 'was') return number !== 'many';
    if (k === 'are' || k === 'were' || k === 'have' || k === 'do') return number === 'many' || (number === '1' && (k === 'have' || k === 'do'));
    const forms = formsOf(baseOf(k));
    return k === forms.past || (k === forms.s ? number === '3' : k === forms.base && number !== '3');
  }

  // Whether the words from i on are a clause with a subject of their own.
  function hasOwnSubject(words, i) {
    const t = tryOut(words.slice(i));
    if (t.at < 0 || !t.subject.length) return false;
    if (t.shape.inverted) return carries(t.verbs[0], ownNumber(t.words) || '3') && t.at === 0;
    const last = t.words.slice(0, t.at).filter(w => w.label !== 'R').pop();
    if (t.shape.existential) return carries(t.verbs[0], ownNumber(t.words));
    if (!last || 'PC'.includes(last.label)) return false;
    for (let j = t.words.indexOf(t.subject[0]); j < t.at; j++) {
      const w = t.words[j];
      const previous = t.words[j - 1];
      if (w.post || leans(said(w)) || said(w) === 'so') return false;
      // "the dog my brother": two things in a row aren't one subject.
      if (t.subject[0] !== w && 'NO'.includes(previous.label) && 'DO'.includes(w.label) && !RELATIVE.has(said(w))
        && !t.words.slice(0, j).some(x => RELATIVE.has(said(x)))) return false;
    }
    return carries(t.verbs[0], ownNumber(t.words));
  }

  // Whether the words from i on are another action by the same subject: "he ran and jumped", but not "to eat and sleep".
  function sharesSubject(words, i, left) {
    while (words[i] && words[i].label === 'R' && !words[i].post && words[i + 1]) i++;
    const w = words[i];
    if (!w || w.label !== 'V') return false;
    const main = left.verbs[left.verbs.length - 1];
    const lead = said(left.verbs[0]);
    const all = left.words.filter(x => x.label === 'V');
    const last = all[all.length - 1];
    const inside = last && last.role !== 'verb'; // the "eat" in "I want to eat"
    const k = said(w);
    const form = formOf(k);
    if (AUX.has(k)) return true;
    if (form === 'past' || k === formsOf(baseOf(k)).past) {
      if (!(inside && CAUSES.has(baseOf(said(main))) && said(last) === formsOf(baseOf(said(last))).part)) return true;
    }
    if (inside && formOf(said(last)) === form) return false;
    if (form === 's') return ownNumber(left.words) === '3';
    if (form === 'base') return !left.subject.length || MODAL.has(lead) || baseOf(lead) === 'do' || formOf(said(main)) === 'base';
    return left.verbs.length > 1 && formOf(said(main)) === form;
  }

  // Where the clause starts that the word at i makes lean on another, after "because", "so that" and the like. 0 if none.
  function leaningFrom(words, i) {
    const k = words[i] ? said(words[i]) : '';
    const next = words[i + 1];
    const soThat = k === 'so' && next && said(next) === 'that';
    const body = soThat ? i + 2 : i + 1;
    if (!(leans(k) || soThat) || words[i].post || !words[body] || words[body].label === 'P') return 0;
    if (k === 'when' && AUX.has(said(next))) return 0; // "When did you ..."
    const doing = k !== 'as' && k !== 'if' && words[body].label === 'V' && formOf(said(words[body])) === 'ing'; // "after eating"
    return doing || hasOwnSubject(words, body) ? body : 0;
  }

  // Finds where the clauses of a sentence start. A place only counts if there's a whole clause on both sides of it, so "bread
  // and milk" stays together.
  function clausesIn(words) {
    const cuts = [{ from: 0 }];
    for (let i = 0; i < words.length; i++) {
      const cut = cuts[cuts.length - 1];
      const w = words[i];
      const k = said(w);
      const next = words[i + 1];
      if (!next || (cut.link && i < cut.link[1])) continue;

      // "Because it rained". The words in front can belong to it: "even if", "as soon as", "and when".
      let at = i;
      if (k === 'as' && i > 1 && /^(soon|long)$/.test(said(words[i - 1])) && said(words[i - 2]) === 'as') at = i - 2;
      else if (i > cut.from && said(words[i - 1]) === 'even') at = i - 1;
      const body = leaningFrom(words, i);
      if (body) {
        if (at > cut.from && words[at - 1].label === 'C' && !words[at - 1].post) at--;
        const open = words.slice(cut.from, at);
        const empty = open.every(x => 'RIC'.includes(x.label));
        const left = empty ? null : tryOut(open);
        const asked = left && left.at >= 0 && (k === 'if' || k === 'when') && WONDERS.has(baseOf(said(left.verbs[left.verbs.length - 1])))
          && !words[at - 1].post && words[at - 1].label !== 'R';
        const found = { from: at, link: [at, body], as: k === 'so' ? 'why' : asked ? 'what' : LEANS[k], sub: true };
        if (empty && !cut.link) {
          // At the front, so there has to be something left for it to lean on.
          Object.assign(cut, found, { from: cut.from, front: true });
          i = body - 1;
          continue;
        }
        if (left && left.at >= 0) {
          cuts.push(Object.assign(found, { front: words[at].label === 'C' }));
          i = body - 1;
          continue;
        }
      }
      if (i === cut.from) continue;

      const comma = /[,;:–—-]/.test(words[i - 1].post) || /^[-–—]+$/.test(words[i - 1].text);
      const join = w.label === 'C' || k === 'so' || k === 'yet';
      const mainToCome = cut.front && cut.sub;
      const starts = mainToCome && 'DON'.includes(w.label);
      if (!join && !comma && !starts) continue;
      const begin = cut.link ? cut.link[1] : cut.from;
      if (i <= begin) continue;
      if (k === 'or' && i === begin + 1 && words[begin].label === 'N' && hasOwnSubject(words, i + 1)) words[begin].label = 'V';
      const left = tryOut(words.slice(begin, i));
      if (left.at < 0) continue;
      const from = join ? i + 1 : i;

      // "Anna sings and dances" and "it turned and rose slowly", when the second verb is taken for a noun. And "Stop or ...".
      const before = words[i - 1];
      const then = words[i + 2];
      if (join && next.label === 'N' && ((before.label === 'V' && !(then && then.label === 'V') && !before.post
        && formOf(said(before)) === formOf(said(next))) || (then && then.label === 'R' && formOf(said(next)) === 'past'))) next.label = 'V';

      // "So we left", but not "so fast that he fell".
      const plainly = (k !== 'so' && k !== 'yet') || ('DNO'.includes(next.label) && startsAlone(words, from));
      const own = plainly && hasOwnSubject(words, from) && !(w.label === 'C' && hiddenThing(words, from, left));
      const shared = !own && k !== 'so' && k !== 'yet' && !starts && (join || mainToCome || words.slice(from).some(x => x.label === 'C'))
        && sharesSubject(words, from, left);
      const order = mainToCome && comma && !own && w.label === 'V' && formOf(k) === 'base'; // "If you see Tom, tell him"
      if (!own && !shared && !order) continue;
      if (starts && !comma && !join && (!startsAlone(words, i) || commaLater(words, i))) continue;
      // Without a comma, a second action stays with the clause it's in: "when he came and saw her".
      const within = shared && cut.sub && !comma;
      cuts.push({ from: i, link: join ? [i, i + 1] : null, as: within ? cut.as : null, sub: within, front: within && cut.front });
      if (join) i++;
    }
    // "After dinner Grandad dozed" isn't a clause leaning on nothing.
    if (cuts.every(c => c.sub) && cuts[0].link && ALSO_BEFORE_NOUNS.has(said(words[cuts[0].link[0]]))) return [{ from: 0 }];
    return cuts;
  }

  // In "I bought bread and butter knives", "knives" is only taken for a verb because nothing else could be.
  function hiddenThing(words, from, left) {
    return tryOut(words.slice(from)).found.length > 0 && left.words.some(w => w.block === 'what');
  }

  // Whether the main clause starts at a comma further on: "If you drink from a bottle marked poison, it ...".
  const commaLater = (words, i) => words.some((w, j) => j > i && words[j - 1].post.includes(',') && w.label !== 'C' && hasOwnSubject(words, j));

  // With no comma, the main clause has to start plainly: "When she left he cried", "As she spoke her foot slipped".
  function startsAlone(words, i) {
    const t = tryOut(words.slice(i));
    if (words[i].label === 'O') return said(words[i]) !== 'you' || AUX.has(said(words[i + 1]));
    return t.words.indexOf(t.subject[0]) === 0 && !t.subject.some((w, j) => j && 'DO'.includes(w.label) && 'NO'.includes(t.subject[j - 1].label));
  }

  // compromise often takes a present-tense verb for a noun: "The cat purrs", "The floors creak". With no verb in sight,
  // the likeliest one is a noun straight after another that it would agree with. "The kitchen table" has none.
  function hiddenVerb(words) {
    return words.find((w, i) => {
      const previous = words[i - 1];
      if (!previous || w.label !== 'N' || previous.label !== 'N' || previous.post || startsCapital(w.text)) return false;
      return isPlural(lower(w.text)) !== isPlural(lower(previous.text));
    });
  }

  // Where one sentence ends and the next begins. compromise knows that "Mr. Smith" is one.
  function splitSentences(text) {
    const pieces = [];
    let at = 0;
    for (const s of nlp(text).json({ text: true, terms: false })) {
      const t = (s.text || '').trim();
      const found = t === '' ? -1 : text.indexOf(t, at);
      if (found < 0) continue;
      pieces.push(text.slice(at, found + t.length));
      at = found + t.length;
    }
    const rest = text.slice(at);
    if (rest.trim() === '') return { pieces, tail: rest };
    // Whatever wasn't matched belongs to the last sentence, so nothing typed is ever lost.
    if (pieces.length) pieces[pieces.length - 1] += rest.trimEnd(); else pieces.push(rest.trimEnd());
    return { pieces, tail: rest.slice(rest.trimEnd().length) };
  }

  // Text to blocks. Pass the previous document to keep its sentences, with any blocks fixed by hand, where their text
  // hasn't changed.
  function read(text, previous) {
    const { pieces, tail } = splitSentences(text);
    const kept = new Map();
    for (const s of previous ? previous.sentences : []) kept.set(writeSentence(s).trim(), s);
    return {
      sentences: pieces.map(piece => {
        const old = kept.get(piece.trim());
        if (!old) return readSentence(piece);
        const same = copy(old);
        if (same.words.length) same.words[0].before = piece.match(/^\s*/)[0];
        return same;
      }),
      tail,
    };
  }

  // ------------------------------------------------------------------------------------------------------- writing

  const writeWord = w => w.before + w.pre + w.text + w.post;
  const writeSentence = s => s.words.map(writeWord).join('');
  const write = doc => doc.sentences.map(writeSentence).join('') + doc.tail;

  // Some words as they'd be written by themselves: "don't like", but "am tired" for the end of "I'm tired", and "will" for
  // the start of "won't".
  const phrase = words => words.map((w, i) => {
    const whole = w.joined ? i === 0 : !(words[i + 1] && words[i + 1].joined);
    return (i ? (w.joined ? '' : ' ') + w.pre : '') + (whole ? inFull(w) : w.text) + (i < words.length - 1 ? w.post : '');
  }).join('');

  // Every clause's blocks as plain text, in full words. "She's late because it's raining" gives
  // [{ as: null, of: null, shares: null, blocks: { who: 'She', action: 'is', what: 'late' } },
  //  { as: 'why', of: 0, shares: null, blocks: { link: 'because', who: 'it', action: 'is raining' } }]
  // In "he ran and jumped", the second clause has no who of its own, and 'shares' says which clause has it.
  function clausesOf(sentence) {
    return sentence.clauses.map(({ as, of }, n) => {
      const leader = leaderOf(sentence, n);
      const blocks = {};
      for (const w of sentence.words)
        if (w.clause === n && w.block) blocks[w.block] = (blocks[w.block] ? blocks[w.block] + ' ' : '') + inFull(w);
      const named = leader !== n && blocks.action && numberOf(sentence, leader) !== null; // nobody is, in "sit down and eat"
      return { as, of, shares: named ? leader : null, blocks };
    });
  }

  // The blocks of the sentence's first main clause: { who: 'She', action: 'is', what: 'late', why: 'because it is raining' }.
  // Clauses leaning on it are blocks of it. Others, as in "..., and it's cold", are only in clausesOf.
  function blocksOf(sentence) {
    const main = sentence.clauses.findIndex(c => !c.sub);
    if (main < 0) return {};
    const { link, ...blocks } = clausesOf(sentence)[main].blocks;
    sentence.clauses.forEach((c, n) => {
      if (c.of !== main || !c.as) return;
      const text = sentence.words.filter(w => w.clause === n).map(inFull).join(' ');
      blocks[c.as] = blocks[c.as] ? blocks[c.as] + ' ' + text : text;
    });
    return blocks;
  }

  // What each word does inside its block, one id from PARTS per word. Worked out afresh each time, so it always fits the
  // sentence as it is now, apart from the ones set by hand.
  function partsOf({ words }) {
    const parts = [];
    // From the end, because "very" takes the part of the word after it.
    for (let i = words.length - 1; i >= 0; i--) parts[i] = words[i].part || partOf(words, i, parts[i + 1]);
    return parts;
  }

  // Which words turn a meaning around, one true or false per word: "no dogs", "I don't like it", "nobody came". The "no" in
  // "No, dogs jump" is only filler.
  const invertsOf = sentence => partsOf(sentence).map((part, i) => part !== 'filler' && INVERTS.has(said(sentence.words[i])));

  function partOf(words, i, nextPart) {
    const w = words[i];
    const k = said(w);
    const at = j => (words[j] ? said(words[j]) : '');
    const is = (j, labels) => Boolean(words[j]) && labels.includes(words[j].label);
    const next = w.post ? -1 : i + 1; // nothing reaches across a comma
    const previous = words[i - 1] && !words[i - 1].post ? i - 1 : -1;
    const afterLink = is(previous, 'P') && words[previous].block !== 'action';

    if (w.block === 'link') return 'link';
    if (w.label === 'I' || (w.block === 'aside' && (FILLER_START.has(k) || FILLER_END.includes(k)))) return 'filler';
    if ((k === 'at' && at(next) === 'all') || (k === 'all' && at(previous) === 'at')) return 'modifier';
    // "A lot of dogs" says how many dogs.
    if ((QUANTITY_OF.has(k) && at(next) === 'of') || (k === 'of' && QUANTITY_OF.has(at(previous)))
      || (k === 'a' && QUANTITY_OF.has(at(next)) && at(i + 2) === 'of')) return 'selector';

    if (w.block === 'action' && PARTICLE.has(k)) return 'modifier'; // "Pick it up", "he fell over"
    if (RELATIVE.has(k) && is(i - 1, 'NO') && !(w.label === 'D' && is(next, 'NJ'))) return 'link'; // "the dog that bit me"
    if (k === 'there' && w.block !== null && w.role !== 'subject') return afterLink ? 'name' : 'modifier';

    switch (w.label) {
      case 'D':
        // "Two dogs came", but "two came".
        return ALWAYS_SELECTS.has(k) || k.endsWith("'s") || is(next, 'NJD') || (is(next, 'R') && nextPart !== 'modifier')
          ? 'selector' : 'name';
      case 'O': return ASKS_WHICH.has(k) && is(next, 'NJ') ? 'selector' : 'name';
      case 'J': return QUANTITY.has(k) && at(next) === 'of' ? 'name' : 'variation';
      case 'V': return 'action';
      case 'C': return 'link';
      case 'P':
        // "He fell over" is finished. "He fell over the fence" needs its fence.
        return w.block === 'action' || (PARTICLE_ALWAYS.has(k) && is(previous, 'V') && at(next) !== 'of')
          || ((PARTICLE.has(k) || TIME_ADVERB.has(k)) && !words[next]) ? 'modifier' : 'link';
      case 'N':
        if (!(TIME_ALONE.has(k) || PLACE_ADVERB.has(k)) || w.role === 'subject') return 'name';
        return afterLink || is(previous, 'DJ') ? 'name' : 'modifier';
      default: // adverbs
        if (DEGREE.has(k) && ['variation', 'modifier', 'selector'].includes(nextPart) && next > 0) return nextPart;
        if (WH[k]) return AUX.has(at(next)) ? 'modifier' : 'link'; // "Where did you go?", "the place where it was"
        if (is(previous, 'D') && is(next, 'J')) return 'variation'; // "a brutally honest man"
        return afterLink && (TIME_ALONE.has(k) || PLACE_ADVERB.has(k)) ? 'name' : 'modifier';
    }
  }

  // Neighbouring words that share a block and a clause, in sentence order: [{ block, clause, from, to }], 'to' not included.
  const runsOf = sentence => sentence.words.reduce((runs, { block, clause }, i) => {
    const last = runs[runs.length - 1];
    if (last && last.block === block && last.clause === clause) last.to = i + 1;
    else runs.push({ block, clause, from: i, to: i + 1 });
    return runs;
  }, []);

  // The same for parts, from one word to another: "quick brown" is one run of variations. A word that inverts is always a
  // run of its own.
  function partRunsOf(sentence, from, to) {
    const parts = partsOf(sentence);
    const inverts = invertsOf(sentence);
    const runs = [];
    for (let i = from; i < to; i++) {
      const last = runs[runs.length - 1];
      if (last && last.part === parts[i] && !last.inverts && !inverts[i]) last.to = i + 1;
      else runs.push({ part: parts[i], inverts: inverts[i], from: i, to: i + 1 });
    }
    return runs;
  }

  // ------------------------------------------------------------------------------------------------------ changing

  const copy = value => JSON.parse(JSON.stringify(value));
  const sameCase = (from, to) => (startsCapital(from) ? capital(to) : to);

  // Who the verb has to agree with: '1' for I, '3' for he or the dog, 'many' for we, you or the dogs. Null when there's
  // nobody, as in "Close the door".
  function numberOf(sentence, n) {
    const words = sentence.words.filter(w => w.clause === n);
    const own = ownNumber(words);
    if (own !== null || !words.some(w => w.role === 'verb')) return own;
    // "He runs and jumps": the second verb has the same subject as the first.
    for (let m = n - 1; m >= 0; m--) if (sentence.clauses[m].sub === sentence.clauses[n].sub) return numberOf(sentence, m);
    return null;
  }

  const numbersOf = sentence => sentence.clauses.map((c, n) => numberOf(sentence, n));

  function ownNumber(words) {
    const all = words.filter(w => w.role === 'subject' || w.role === 'relative verb');
    let head = [];
    for (const w of all) {
      if (head.length && (w.label === 'P' || w.role === 'relative verb' || RELATIVE.has(lower(w.text)))) break;
      head.push(w);
    }
    head = head.filter(w => w.role === 'subject');
    const named = head.filter(w => 'NO'.includes(w.label));
    if (!named.length) return !head.length ? null : head.some(w => MANY_WORD.has(said(w))) ? 'many' : '3'; // "the three were"
    if (named.length > 1 && head.some(w => lower(w.text) === 'and')) return 'many';
    const last = named[named.length - 1];
    const k = lower(last.text);
    if (k === 'i') return '1';
    if (PRONOUN.has(k)) return PLURAL_PRONOUN.has(k) ? 'many' : '3';
    for (const w of head) {
      if (w.label !== 'D') continue;
      if (ONE_WORD.has(lower(w.text))) return '3';
      if (MANY_WORD.has(lower(w.text))) return 'many';
    }
    return isPlural(k) ? 'many' : '3';
  }

  const BE_FORMS = {
    present: { 1: 'am', 3: 'is', many: 'are' },
    past: { 1: 'was', 3: 'was', many: 'were' },
  };

  // The first verb of the group, in a given tense, agreeing with the subject.
  function finite(base, tense, number) {
    if (base === 'be') return BE_FORMS[tense][number || '3'];
    const f = formsOf(base);
    return tense === 'past' ? f.past : number === '3' ? f.s : f.base;
  }

  // 'present' or 'past', or null when it can't be told: "put" is both.
  function tenseOf(verb, number) {
    if (baseOf(verb) === 'be') return verb === 'was' || verb === 'were' ? 'past' : 'present';
    const f = formsOf(baseOf(verb));
    if (verb === f.s) return 'present';
    if (verb === f.past && verb === f.base) return number === '3' ? 'past' : null;
    if (verb === f.past) return 'past';
    return verb === f.base ? 'present' : null;
  }

  // Whether the short form of a word can be stuck to the one before: "she'll", but not "the dog'll" or "the dogs're".
  const STICKS = {
    am: set('i'), are: set('we you they'), have: set('i we you they would could should might must'), us: set('let'),
    will: set('i you he she it we they'), would: set('i you he she it we they'), had: set('i you he she it we they'),
  };
  function sticks(previous, full) {
    if (!previous || previous.post || !SHORT[full]) return false;
    if (full === 'is' || full === 'has') return 'NOR'.includes(previous.label) && !/(s|x|z|ch|sh)$/.test(said(previous));
    return Boolean(STICKS[full]) && STICKS[full].has(said(previous));
  }

  // One change being made: a copy of the sentence, and a list of whatever had to be changed along with it.
  function begin(doc, at) {
    const next = Object.assign({}, doc, { sentences: doc.sentences.slice() });
    const sentence = copy(doc.sentences[at]);
    next.sentences[at] = sentence;
    const also = [];
    return {
      sentence, also,
      words: sentence.words,
      retext(w, text) {
        const i = sentence.words.indexOf(w);
        const from = w.text;
        let to = sameCase(w.text, text);
        if (w.joined && sticks(sentence.words[i - 1], text)) {
          to = SHORT[text];
          if (!/['’]/.test(w.text) && !NEEDS_APOSTROPHE.has(said(sentence.words[i - 1]) + to.slice(1))) to = to.slice(1);
          if (w.text.includes('’')) to = to.replace(/'/g, '’');
          w.full = text;
        } else {
          if (w.joined) w.before = ' ';
          delete w.full;
          delete w.joined;
        }
        if (to !== from) also.push({ from, to });
        w.text = to;
        this.settle(i + 1);
      },
      // Mends the join between two words after one of them has changed. What can't be stuck on any more is written in full:
      // "I'll" but "Tom will", "isn't" but "am not".
      settle(i) {
        const previous = sentence.words[i - 1];
        const w = sentence.words[i];
        const not = Boolean(w && w.joined && w.full === 'not');
        const verb = previous && !previous.joined && !previous.post ? said(previous) : '';
        if (not && (lower(w.text) === 'not' ? verb === 'can' : TAKES_NOT.has(verb))) {
          const full = inFull(previous);
          if (BEFORE_NOT[verb]) Object.assign(previous, { full, text: sameCase(full, BEFORE_NOT[verb]) });
          if (lower(w.text) === 'not') return;
          const mark = (w.text.match(/['’]/) || [''])[0];
          w.text = (verb === 'can' ? '' : 'n') + mark + 't';
          return;
        }
        if (previous && previous.full && !previous.joined) { previous.text = previous.full; delete previous.full; }
        if (w && w.joined && !sticks(previous, w.full)) this.retext(w, w.full);
      },
      insert(i, text, like) {
        const w = Object.assign({}, like, { before: ' ', pre: '', post: '', text });
        delete w.part;
        delete w.full;
        delete w.joined;
        const after = sentence.words[i];
        if (i === 0 && after) {
          w.before = after.before;
          after.before = ' ';
          if (startsCapital(after.text) && !isName(after.text) && after.text !== 'I') {
            w.text = capital(w.text);
            after.text = after.text.charAt(0).toLowerCase() + after.text.slice(1);
          }
          w.pre = after.pre;
          after.pre = '';
        }
        sentence.words.splice(i, 0, w);
        also.push({ from: '', to: w.text });
        this.settle(i + 1);
      },
      remove(i) {
        const [gone] = sentence.words.splice(i, 1);
        also.push({ from: gone.text, to: '' });
        this.settle(i);
        tidyGap(sentence.words, i, gone);
      },
      done() {
        // A clause with no words left is gone.
        const left = sentence.clauses.map((c, n) => n).filter(n => sentence.words.some(w => w.clause === n));
        if (left.length < sentence.clauses.length) {
          for (const w of sentence.words) w.clause = left.indexOf(w.clause);
          sentence.clauses = attach(left.map(n => sentence.clauses[n]), left.map(n => sentence.clauses[n].of > n));
        }
        return { doc: next, also };
      },
    };
  }

  // After taking a word out: its punctuation and its capital letter move to its neighbours.
  function tidyGap(words, i, gone) {
    const previous = words[i - 1];
    const following = words[i];
    if (gone.post && previous) previous.post += gone.post;
    if (gone.pre && following) following.pre = gone.pre + following.pre;
    if (!previous && following) {
      following.before = gone.before;
      if (startsCapital(gone.text)) following.text = capital(following.text);
    }
  }

  // Makes the verbs match their subjects again, where who they agree with has changed.
  function agree(change, before) {
    change.sentence.clauses.forEach((c, n) => agreeClause(change, n, before[n]));
  }

  function agreeClause(change, n, before) {
    const { sentence } = change;
    const words = sentence.words.filter(w => w.clause === n);
    const number = numberOf(sentence, n);
    if (number === null || before === null || number === before) return;
    const first = words.find(w => w.role === 'verb');
    const targets = (first && leansOnHelper(sentence, n) ? [] : [first]).concat(words.filter(w => w.role === 'relative verb'));
    for (const w of targets) {
      if (!w || MODAL.has(said(w))) continue;
      const verb = said(w);
      if (verb === 'will') continue;
      const tense = tenseOf(verb, before);
      if (!tense || (tense === 'past' && baseOf(verb) !== 'be')) continue;
      change.retext(w, finite(baseOf(verb), tense, number));
    }
  }

  const verbsOf = (sentence, n) => sentence.words.filter(w => w.clause === n && w.role === 'verb');

  // The clause whose subject this one shares, or itself: 0 for both halves of "he ran and jumped".
  function leaderOf(sentence, n) {
    if (ownNumber(sentence.words.filter(w => w.clause === n)) !== null) return n;
    for (let m = n - 1; m >= 0; m--) if (sentence.clauses[m].sub === sentence.clauses[n].sub) return leaderOf(sentence, m);
    return n;
  }

  // Whether its verb follows a helper in the clause before: the "jump" in "he can run and jump".
  function leansOnHelper(sentence, n) {
    const leader = leaderOf(sentence, n);
    const [lead, second] = verbsOf(sentence, leader);
    const [verb] = verbsOf(sentence, n);
    return leader !== n && Boolean(lead && second && verb) && AUX.has(said(lead)) && !AUX.has(said(verb));
  }

  function fixArticle(change, i) {
    const w = change.words[i];
    const next = change.words[i + 1];
    if (w && next && /^an?$/.test(lower(w.text))) change.retext(w, wantsAn(next.text) ? 'an' : 'a');
  }

  // The words in front of a noun have to match it: "a dog" but "some dogs", "this dog" but "these dogs".
  function fixDeterminer(change, noun, addArticle) {
    const { words } = change;
    const at = words.indexOf(noun);
    let i = at - 1;
    const near = w => Boolean(w) && w.block === noun.block && w.clause === noun.clause;
    while (near(words[i]) && 'JR'.includes(words[i].label)) i--;
    const d = near(words[i]) && words[i].label === 'D' ? words[i] : null;
    const many = isPlural(lower(noun.text));
    if (!d) {
      const start = i + 1;
      const bareNoun = !(near(words[i]) && words[i].label !== 'P');
      if (addArticle && !many && bareNoun && !isName(noun.text))
        change.insert(start, wantsAn(words[start].text) ? 'an' : 'a', Object.assign({}, words[start], { label: 'D' }));
      return;
    }
    const k = lower(d.text);
    if (many) {
      if (k === 'a' || k === 'an') change.retext(d, 'some');
      else if (k === 'this') change.retext(d, 'these');
      else if (k === 'that') change.retext(d, 'those');
    } else {
      if (k === 'these') change.retext(d, 'this');
      else if (k === 'those') change.retext(d, 'that');
      else if (k === 'some' && pluralOf(lower(noun.text)) !== lower(noun.text)) change.retext(d, 'a');
      else if (k === 'many' || k === 'several' || k === 'few' || k === 'both') change.retext(d, 'a');
      else if (MANY_WORD.has(k)) change.retext(d, 'one');
    }
    fixArticle(change, words.indexOf(d));
  }

  // Replaces the words from..to (not including to) with typed text. Returns { doc, also }, where 'also' lists what else
  // had to change: [{ from: 'sleeps', to: 'sleep' }]. Empty text takes the words out.
  function replace(doc, at, from, to, text) {
    const change = begin(doc, at);
    const { sentence, words } = change;
    const before = numbersOf(sentence);
    const old = words.slice(from, to);
    const typed = splitJoined((text.match(/\S+/g) || []).map(makeWord));
    if (!old.length || (!typed.length && old.length === words.length)) return { doc, also: [] };

    if (!typed.length) {
      for (const w of old.slice().reverse()) {
        const i = words.indexOf(w);
        words.splice(i, 1);
        if (!old.includes(words[i])) change.settle(i);
        tidyGap(words, i, w);
      }
      fixArticle(change, from - 1);
      agree(change, before);
      return change.done();
    }

    const first = old[0];
    let last = old[old.length - 1];
    // Typing "she's" over the "I" of "I'm" replaces both.
    if (typed[typed.length - 1].joined && !last.joined && words[to] && words[to].joined) old.push(last = words[to]);
    if (typed.length === 1 && old.length === 1) {
      const w = typed[0];
      const k = lower(w.text);
      w.label = first.label;
      if (first.part) w.part = first.part;
      if ('NO'.includes(first.label)) w.label = PRONOUN.has(k.replace(/'.*$/, '')) ? 'O' : 'N';
      // Typing "doze" over "slept" means "dozed".
      const tag = labelAlone(w);
      if (first.label === 'V' && !AUX.has(k) && !AUX.has(said(first)) && (tag === 'V' || tag === 'N' || tag === 'J')) {
        const form = formOf(lower(first.text));
        if (form !== 'base' && baseOf(k) === k) {
          const fitted = sameCase(w.text, formsOf(k)[form]);
          if (fitted !== w.text) { change.also.push({ from: w.text, to: fitted }); w.text = fitted; }
        }
      }
    } else {
      label(typed);
      const end = typed[typed.length - 1];
      if (last.label === 'N' && !'NO'.includes(end.label)) end.label = 'N';
    }
    const subject = old.some(w => w.role === 'subject');
    const verb = old.some(w => w.role === 'verb');
    const blocks = new Set(old.map(w => w.block));
    for (const w of typed) {
      w.before = w.joined ? '' : ' ';
      w.clause = first.clause;
      w.block = blocks.size === 1 ? first.block : typed.length === old.length ? old[typed.indexOf(w)].block : first.block;
      w.role = subject ? 'subject' : verb && w.label === 'V' ? 'verb' : typed.length === 1 ? first.role : null;
    }
    if (first.joined && lower(typed[0].text) === first.full) Object.assign(typed[0], { text: first.text, full: first.full, joined: true });
    typed[0].before = first.joined && !typed[0].joined ? ' ' : first.before;
    typed[0].pre = first.pre + typed[0].pre;
    typed[typed.length - 1].post += last.post;
    if (from === 0 && startsCapital(first.text)) typed[0].text = capital(typed[0].text);
    words.splice(from, old.length, ...typed);

    const noun = typed.filter(w => w.label === 'N').pop();
    if (noun && old.length === 1) fixDeterminer(change, noun, false);
    fixArticle(change, words.indexOf(typed[0]) - 1);
    agree(change, before);
    change.settle(words.indexOf(typed[typed.length - 1]) + 1);
    return change.done();
  }

  const labelAlone = w => { const one = [Object.assign({}, w)]; label(one); return one[0].label; };

  // Changes "the dog" to "the dogs" or back.
  function setNumber(doc, at, i, many) {
    const change = begin(doc, at);
    const before = numbersOf(change.sentence);
    const w = change.words[i];
    const k = lower(w.text);
    w.text = sameCase(w.text, many ? pluralOf(k) : singularOf(k));
    fixDeterminer(change, w, true);
    agree(change, before);
    change.settle(change.words.indexOf(w) + 1);
    return change.done();
  }

  // Moves a clause to 'past', 'present' or 'future', and the clauses that share its subject with it: "he ran and jumped"
  // becomes "he will run and jump". Null when it can't: "can sleep", "Close the door".
  function setTense(doc, at, tense, n) {
    const change = begin(doc, at);
    const { sentence } = change;
    const leader = leaderOf(sentence, n);
    const followers = sentence.clauses.map((c, m) => m).filter(m => m !== leader && leaderOf(sentence, m) === leader)
      .map(m => ({ verb: verbsOf(sentence, m)[0], helped: leansOnHelper(sentence, m) }));
    const [lead, second] = verbsOf(sentence, leader);
    const number = numberOf(sentence, leader);
    // In "he has eaten and slept" and "he is eating and drinking" the helper does all the work.
    const helper = lead && second && baseOf(said(lead)) !== 'do' && said(lead) !== 'will';
    const others = []; // what changed outside the clause that was asked for
    if (!moveClause(change, leader, tense)) return null;
    if (n !== leader) others.push(...change.also);
    for (const { verb, helped } of followers) {
      const already = change.also.length;
      if (!verb || MODAL.has(said(verb)) || (helped && helper)) continue;
      const base = baseOf(said(verb));
      const now = verbsOf(sentence, leader);
      const plain = tense === 'future' || (now.length > 1 && baseOf(said(now[0])) === 'do');
      change.retext(verb, plain ? base : finite(base, tense, number));
      if (verb.clause !== n) others.push(...change.also.slice(already));
    }
    return { doc: change.done().doc, also: others };
  }

  // The same for one clause, with a change that's already being made. False when it can't.
  function moveClause(change, n, tense) {
    const { sentence, words } = change;
    const { inverted } = sentence.clauses[n];
    const number = numberOf(sentence, n);
    const verbs = verbsOf(sentence, n);
    const first = verbs[0];
    if (!first || number === null) return false;
    const k = said(first);
    if (MODAL.has(k)) return false;
    const next = verbs[1];
    const not = said(words[words.indexOf(first) + 1] || { text: '' }) === 'not';

    if (k === 'will') {
      if (tense === 'future') return true;
      if (!next) return false;
      const base = baseOf(said(next));
      const i = words.indexOf(first);
      const helper = base === 'be' || (base === 'have' && verbs.length > 2);
      if (helper) {
        // "won't be" to "isn't", "will never have" to "has never". In a question the two are apart: "Will it be".
        if (inverted) return false;
        change.retext(first, finite(base, tense, number));
        change.remove(words.indexOf(next));
      } else if (not || inverted) {
        change.retext(first, finite('do', tense, number));
      } else {
        change.retext(next, finite(base, tense, number));
        change.remove(i);
      }
      return true;
    }

    const base = baseOf(k);
    if (!['s', 'past', 'base'].includes(formOf(k)) && base !== 'be') return false;
    if (tense !== 'future') {
      change.retext(first, finite(base, tense, number));
      return true;
    }

    if (base === 'do' && next) {
      change.retext(first, 'will');
    } else if (base === 'be' || (base === 'have' && next)) {
      if (inverted) return false;
      change.retext(first, 'will');
      let i = words.indexOf(first) + 1;
      while (words[i] && words[i].label === 'R' && words[i].block === 'action') i++;
      change.insert(i, base, first);
    } else {
      let i = words.indexOf(first);
      change.retext(first, base);
      while (i > 0 && words[i - 1].clause === n && words[i - 1].label === 'R' && words[i - 1].role !== 'subject'
        && words[i - 1].block !== 'aside' && words[i - 1].block !== 'link') i--;
      change.insert(i, 'will', first);
    }
    return true;
  }

  // The ready-made changes for one word: [{ id, name, text, current, result }]. 'result' is what replace() returns.
  function optionsFor(doc, at, i) {
    const sentence = doc.sentences[at];
    const w = sentence.words[i];
    const k = lower(w.text);
    if (w.label === 'N' && w.block !== 'when' && !/'/.test(k)) {
      const name = isName(w.text) || (i > 0 && startsCapital(w.text));
      const one = singularOf(k);
      const many = pluralOf(k);
      if (name || one === many) return [];
      const plural = isPlural(k);
      return [false, true].map(wanted => ({
        id: wanted ? 'many' : 'one',
        name: wanted ? 'more than one' : 'just one',
        text: wanted ? many : one,
        current: wanted === plural,
        result: wanted === plural ? null : setNumber(doc, at, i, wanted),
      }));
    }
    if (w.role === 'verb') {
      const group = s => phrase(s.words.filter(x => x.clause === w.clause && x.block === 'action'
        && (x.role === 'verb' || NEGATIVE.has(said(x)))));
      const now = writeSentence(sentence);
      const options = ['past', 'present', 'future'].map(id => {
        const result = setTense(doc, at, id, w.clause);
        if (!result) return null;
        const after = result.doc.sentences[at];
        const shown = lower(group(after));
        return { id, name: { past: 'before', present: 'now', future: 'later' }[id],
          // The "jump" in "he will run and jump" is later too.
          text: id === 'future' && !/^(will|wo)/.test(shown) ? 'will ' + shown : shown,
          current: writeSentence(after) === now, result };
      }).filter(Boolean);
      return options.length > 1 ? options : [];
    }
    return [];
  }

  // Puts words in a block by hand. Null means no block. A whole clause that leans on another can be put in another of its
  // blocks. Putting a word in the link block starts a new clause there, and taking it out joins the two clauses.
  function setBlock(doc, at, from, to, block) {
    const change = begin(doc, at);
    const { sentence, words } = change;
    const n = words[from].clause;
    const clause = sentence.clauses[n];
    const whole = words.every((w, i) => (w.clause === n) === (i >= from && i < to));
    if (clause.sub && whole && to - from > 1 && block !== 'link') {
      clause.as = block;
      return change.done();
    }
    const linked = words[from].block === 'link';
    if (block === 'link' ? !linked : linked) {
      if (block === 'link') splitAt(sentence, from, to); else joinAt(sentence, n);
      if (block === 'link' || words.slice(from, to).every(w => w.block === block)) return change.done();
    }

    const verbs = words.map((w, i) => (w.clause === words[from].clause && w.role === 'verb' ? i : -1)).filter(i => i >= 0);
    for (let i = from; i < to; i++) {
      const w = words[i];
      if (w.block === block) continue;
      w.block = block;
      w.role = null;
      if (block === 'action' || block === 'who') delete w.part; // their label can change below
      if (block === 'action' && !'RP'.includes(w.label)) { w.label = 'V'; w.role = 'verb'; }
      if (block === 'who') {
        if (w.label === 'V') w.label = 'N';
        if (!(sentence.clauses[w.clause].passive && verbs.length && i > verbs[0])) w.role = 'subject';
      }
    }
    return change.done();
  }

  // Groups some of the clauses again after their edges have moved. Blocks fixed by hand in the others stay.
  function regroup(sentence, n) {
    const own = sentence.words.filter(w => w.clause === n);
    const links = own.filter(w => w.block === 'link');
    Object.assign(sentence.clauses[n], groupClause(own.filter(w => !links.includes(w))));
  }

  function splitAt(sentence, from, to) {
    const { words, clauses } = sentence;
    const n = words[from].clause;
    const k = said(words[from]);
    const front = clauses.map((c, m) => c.of > m);
    const starts = words.findIndex(w => w.clause === n) === from;
    if (!starts) {
      words.forEach((w, i) => { if (w.clause > n || (w.clause === n && i >= from)) w.clause++; });
      clauses.splice(n + 1, 0, {});
      front.splice(n + 1, 0, false);
    }
    const m = starts ? n : n + 1;
    Object.assign(clauses[m], { sub: leans(k), as: leans(k) ? LEANS[k] : null });
    for (const w of words.slice(from, to)) { w.block = 'link'; w.role = null; delete w.part; }
    regroup(sentence, m);
    if (!starts) regroup(sentence, n);
    sentence.clauses = attach(clauses, front);
  }

  function joinAt(sentence, n) {
    const { words, clauses } = sentence;
    const front = clauses.map((c, m) => c.of > m);
    for (const w of words) if (w.clause === n && w.block === 'link') w.block = null;
    const into = n > 0 ? n - 1 : 0;
    if (n === 0) Object.assign(clauses[0], { sub: false, as: null });
    else {
      for (const w of words) if (w.clause >= n) w.clause--;
      clauses.splice(n, 1);
      front.splice(n, 1);
    }
    regroup(sentence, into);
    sentence.clauses = attach(clauses, front);
  }

  // Says what words do inside their block, by hand. Their label follows, so a word called a name can be made plural.
  function setPart(doc, at, from, to, part) {
    const change = begin(doc, at);
    const wanted = PARTS.find(p => p.id === part);
    const now = partsOf(change.sentence);
    for (let i = from; i < to; i++) {
      const w = change.words[i];
      if (now[i] === part) continue;
      w.part = part;
      if (!(part === 'name' && w.label === 'O') && !(part === 'link' && w.label === 'C')) w.label = wanted.label;
    }
    return change.done();
  }

  return { BLOCKS, PARTS, LABELS, verbForms: word => Object.assign({}, formsOf(baseOf(lower(word)))), read, write, writeSentence,
    phrase, blocksOf, clausesOf, runsOf, partsOf, partRunsOf, invertsOf, replace, optionsFor, setBlock, setPart };
});
