// Language Blueprinter: the visual builder. Draws sentences as blocks in any element of any page.
//
//   const builder = Blueprinter.mount(element, { text: 'The old dog slept.', onChange: (text, doc) => {} });
//   builder.text(); builder.setText('...');
//
// Needs blueprinter.js first, and builder.css for its looks.

(function (B) {
  'use strict';

  const el = (tag, props, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children.filter(c => c !== null && c !== undefined));
    return node;
  };
  const button = (text, className, onclick, pressed) => {
    const b = el('button', { type: 'button', className, onclick }, text);
    if (pressed !== undefined) b.setAttribute('aria-pressed', String(pressed));
    return b;
  };
  const nameOf = id => (B.BLOCKS.find(b => b.id === id) || { name: 'No block' }).name;
  const partOf = id => B.PARTS.find(p => p.id === id);

  let count = 0;

  B.mount = function (root, { text = '', onChange = () => {} } = {}) {
    const id = 'lb' + ++count;
    let doc = B.read(text);
    let open = null; // the words being changed: { at, from, to }
    let typing = 0; // when the last key went into the text box
    const undo = [];

    const input = el('textarea', { id: id + '-text', className: 'lb-text', rows: 2, value: text, spellcheck: true });
    const sentences = el('div', { className: 'lb-sentences' });
    const status = el('p', { className: 'lb-status' });
    status.setAttribute('role', 'status');
    const undoButton = button('Undo', 'lb-tool', goBack);
    const copyButton = button('Copy text', 'lb-tool', copyText);
    const box = el('div', { className: 'lb' },
      el('label', { className: 'lb-label', htmlFor: input.id }, 'Your sentence'), input,
      el('div', { className: 'lb-tools' }, undoButton, copyButton, status), sentences);
    root.append(box);

    const say = message => { status.textContent = message; };

    function change(next, message) {
      undo.push(doc);
      doc = next;
      typing = 0;
      input.value = B.write(doc);
      say(message || '');
      onChange(input.value, doc);
    }

    function goBack() {
      if (!undo.length) return;
      doc = undo.pop();
      open = null;
      typing = 0;
      input.value = B.write(doc);
      say('Undone.');
      onChange(input.value, doc);
      draw();
    }

    async function copyText() {
      try {
        await navigator.clipboard.writeText(input.value);
        say('Copied.');
      } catch {
        input.select();
        say('Your browser blocked copying. The text is selected, so press Ctrl+C.');
      }
    }

    // One undo step for a burst of typing, not one per key.
    input.addEventListener('input', () => {
      if (Date.now() - typing > 1000) undo.push(doc);
      typing = Date.now();
      doc = B.read(input.value, doc);
      open = null;
      say('');
      onChange(input.value, doc);
      draw();
    });

    const quote = s => `“${s}”`;
    function explain(did, also) {
      if (!also.length) return did;
      const list = also.map(a => (!a.from ? `added ${quote(a.to)}` : !a.to ? `took out ${quote(a.from)}`
        : `${quote(a.from)} became ${quote(a.to)}`));
      return `${did} To match, ${list.join(' and ')}.`;
    }

    const wordsIn = (at, from, to) => doc.sentences[at].words.slice(from, to);
    const textOf = (at, from, to) => B.phrase(wordsIn(at, from, to));

    function close(focus) {
      const was = open;
      open = null;
      draw();
      if (!focus || !was) return;
      const row = sentences.children[was.at];
      const words = row ? row.querySelectorAll('.lb-word') : [];
      (words[Math.min(was.from, words.length - 1)] || input).focus();
    }

    function apply(result, did) {
      change(result.doc, explain(did, result.also));
      close(true);
    }

    function toggle(at, from, to) {
      const same = open && open.at === at && open.from === from && open.to === to;
      open = same ? null : { at, from, to };
      say('');
      draw();
      const field = sentences.querySelector('.lb-swap');
      if (field) { field.focus(); field.select(); }
    }

    function panel() {
      const { at, from, to } = open;
      const old = textOf(at, from, to);
      const all = wordsIn(at, from, to);
      const field = el('input', { id: id + '-swap', className: 'lb-swap', type: 'text', value: old, autocomplete: 'off' });
      const swap = () => {
        const typed = field.value.trim();
        if (typed === old) return close(true);
        if (typed === '') return remove();
        apply(B.replace(doc, at, from, to, typed), `Swapped ${quote(old)} for ${quote(typed)}.`);
      };
      const remove = () => apply(B.replace(doc, at, from, to, ''), `Took out ${quote(old)}.`);
      const form = el('form', { className: 'lb-row', onsubmit: e => { e.preventDefault(); swap(); } },
        el('label', { htmlFor: field.id }, 'Change to'), field, el('button', { type: 'submit', className: 'lb-main' }, 'Swap'),
        doc.sentences[at].words.length > all.length ? button('Take out', 'lb-chip', remove) : null);

      const options = all.length === 1 ? B.optionsFor(doc, at, from) : [];
      const ready = options.length === 0 ? null : el('div', { className: 'lb-row' },
        el('span', { className: 'lb-row-name' }, options[0].id === 'past' ? 'When' : 'How many'),
        el('div', { className: 'lb-chips' }, ...options.map(o => {
          const b = button(o.text, 'lb-chip', () => (o.current ? close(true)
            : apply(o.result, `Now it says ${quote(o.text)}.`)), o.current);
          b.append(el('small', {}, o.name));
          return b;
        })));

      // A whole action that leans on another is one block of it, but it can't be its action or its link.
      const { as, sub } = doc.sentences[at].clauses[all[0].clause];
      const nested = sub && all.length > 1 && all.length === doc.sentences[at].words.filter(w => w.clause === all[0].clause).length;
      const current = nested ? as : all.every(w => w.block === all[0].block) ? all[0].block : undefined;
      const blocks = el('div', { className: 'lb-row' },
        el('span', { className: 'lb-row-name' }, 'Block'),
        el('div', { className: 'lb-chips' }, ...[...B.BLOCKS, { id: null, name: 'No block', about: 'doesn’t belong in any of them' }]
          .filter(b => !nested || (b.id !== 'action' && b.id !== 'link')).map(b => {
          const chip = button(b.name, 'lb-chip lb-tint', () => (b.id === current ? close(true)
            : apply(B.setBlock(doc, at, from, to, b.id), `Put ${quote(old)} in ${quote(b.name)}.`)), b.id === current);
          chip.dataset.block = b.id || 'none';
          chip.title = b.about;
          return chip;
        })));

      const part = all.length === 1 ? B.partsOf(doc.sentences[at])[from] : null;
      const parts = part === null ? null : el('div', { className: 'lb-row' },
        el('span', { className: 'lb-row-name' }, 'Label'),
        el('div', { className: 'lb-chips' }, ...B.PARTS.map(p => {
          const chip = button(p.name, 'lb-chip', () => (p.id === part ? close(true)
            : apply(B.setPart(doc, at, from, to, p.id), `Labelled ${quote(old)} as ${quote(p.name)}.`)), p.id === part);
          chip.title = p.about;
          return chip;
        })));

      const node = el('div', { className: 'lb-panel' }, form, ready, blocks, parts);
      node.setAttribute('role', 'group');
      node.setAttribute('aria-label', `Change ${old}`);
      node.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); close(true); } });
      return node;
    }

    // One row for each main action, with the actions that lean on it as blocks of blocks.
    function drawSentence(sentence, at) {
      const rows = new Map();
      const nests = new Map();
      const placeFor = n => {
        const { as, of } = sentence.clauses[n];
        const main = of !== null && as ? of : n;
        if (!rows.has(main)) rows.set(main, el('div', { className: 'lb-blocks' }));
        if (main === n) return rows.get(main);
        if (!nests.has(n)) {
          const from = sentence.words.findIndex(w => w.clause === n);
          const to = from + sentence.words.filter(w => w.clause === n).length;
          const whole = open && open.at === at && open.from === from && open.to === to;
          const name = button(nameOf(as), 'lb-name', () => toggle(at, from, to));
          name.title = 'Change this whole block';
          name.setAttribute('aria-label', `${nameOf(as)} block: ${textOf(at, from, to)}`);
          name.setAttribute('aria-expanded', String(Boolean(whole)));
          const inner = el('div', { className: 'lb-blocks' });
          const nest = el('div', { className: 'lb-block lb-nest lb-tint' + (whole ? ' lb-open' : '') }, name, inner);
          nest.dataset.block = as;
          rows.get(main).append(nest);
          nests.set(n, inner);
        }
        return nests.get(n);
      };
      const clauses = B.clausesOf(sentence);
      // In "he ran and jumped", a faint "He" says who jumped.
      const drawShared = n => {
        const theirs = sentence.words.filter(w => w.clause === clauses[n].shares);
        const block = theirs.find(w => w.role === 'subject').block;
        const who = B.phrase(theirs.filter(w => w.block === block));
        const ghost = el('div', { className: 'lb-block lb-tint lb-shared', title: 'The same as before' },
          el('div', { className: 'lb-name' }, nameOf(block)), el('div', { className: 'lb-words' }, who));
        ghost.dataset.block = block || 'none';
        placeFor(n).append(ghost);
      };
      const shared = new Set();
      for (const run of B.runsOf(sentence)) {
        if (clauses[run.clause].shares !== null && run.block !== 'link' && !shared.has(run.clause)) {
          shared.add(run.clause);
          drawShared(run.clause);
        }
        const whole = open && open.at === at && open.from === run.from && open.to === run.to && run.to - run.from > 1;
        const name = button(nameOf(run.block), 'lb-name', () => toggle(at, run.from, run.to));
        name.title = 'Change this whole block';
        name.setAttribute('aria-label', `${nameOf(run.block)} block: ${textOf(at, run.from, run.to)}`);
        name.setAttribute('aria-expanded', String(Boolean(whole)));
        const words = el('div', { className: 'lb-words' });
        // Neighbours with the same label share it: "quick brown" is one Variation.
        for (const shared of B.partRunsOf(sentence, run.from, run.to)) {
          const part = partOf(shared.part);
          const group = el('div', { className: 'lb-part-words' });
          for (let i = shared.from; i < shared.to; i++) {
            const w = sentence.words[i];
            const on = Boolean(open && open.at === at && open.from === i && open.to === i + 1);
            const b = button(w.full || w.text, 'lb-word' + (w.post ? ' lb-tight' : ''), () => toggle(at, i, i + 1));
            // The "am" in "I'm" is shown in full, with a note of how it's written.
            if (w.full) b.append(el('small', {}, w.text));
            b.setAttribute('aria-label', w.full ? `${w.full}, written ${w.text}` : w.text);
            b.setAttribute('aria-expanded', String(on));
            group.append(el('span', {}, w.pre, b, w.post));
          }
          words.append(el('div', { className: 'lb-part', title: `${part.name}: ${part.about}` }, group,
            el('div', { className: 'lb-part-name' }, part.name),
            shared.inverts ? el('div', { className: 'lb-inverts', title: 'Turns the meaning around' }, 'inverts') : null));
        }
        const block = el('div', { className: 'lb-block lb-tint' + (whole ? ' lb-open' : '') }, name, words);
        block.dataset.block = run.block || 'none';
        placeFor(run.clause).append(block);
      }
      const unsure = sentence.words.length > 1 && !sentence.words.some(w => w.block === 'action');
      return el('section', { className: 'lb-sentence' }, ...rows.values(),
        unsure ? el('p', { className: 'lb-hint' },
          'I can’t find the action in this one. If there is one, click the word and choose Action.') : null,
        open && open.at === at ? panel() : null);
    }

    function draw() {
      sentences.replaceChildren(...doc.sentences.map(drawSentence));
      if (!doc.sentences.length) sentences.append(el('p', { className: 'lb-hint' }, 'Type something above and its blocks appear here.'));
      undoButton.disabled = !undo.length;
      copyButton.disabled = input.value.trim() === '';
    }
    draw();

    return {
      text: () => input.value,
      doc: () => doc,
      setText(next) { open = null; change(B.read(next), ''); draw(); },
    };
  };
})(globalThis.Blueprinter);
