# Language Blueprinter

Build sentences out of visible blocks.

| Who | Action | Where |
|---|---|---|
| The old dog | sleeps | by the fire |

Each word has a label saying what it does inside its block:

| The | old | dog | sleeps | by | the | fire |
|---|---|---|---|---|---|---|
| Selector | Variation | Name | Action | Link | Selector | Name |

Type a sentence and see what each part is doing. Click a word to swap it, and the rest of the sentence keeps up: change
"dog" to "dogs" and "sleeps" becomes "sleep". If a block or a label is wrong, click it and choose the right one.

**Status: first version.** It works best on short sentences with one action. Longer ones, such as "While she was looking
at it, it vanished", often come out wrong.

Joined words count as two, so "I'm tired" is I / am / tired, and "don't" is do / not. Your text stays as you typed it.
Words that turn the meaning around, such as "no", "not" and "never", are marked **inverts**.

## Using it

Download the folder and open `index.html`. There's nothing to install, and nothing you type leaves your computer.

## Putting it in your own page

```html
<link rel="stylesheet" href="src/builder.css">
<div id="builder"></div>
<script src="vendor/compromise/compromise.js"></script>
<script src="src/blueprinter.js"></script>
<script src="src/builder.js"></script>
<script>
  Blueprinter.mount(document.getElementById('builder'), {
    text: 'The old dog sleeps by the fire.',
    onChange: (text, doc) => console.log(text, doc.sentences.map(Blueprinter.blocksOf)),
  });
</script>
```

`src/blueprinter.js` also works without the page, in a browser or in Node:

```js
const Blueprinter = require('./src/blueprinter.js');
const doc = Blueprinter.read('The old dog sleeps by the fire.');
Blueprinter.blocksOf(doc.sentences[0]); // { who: 'The old dog', action: 'sleeps', where: 'by the fire' }
Blueprinter.partsOf(doc.sentences[0]); // ['selector', 'variation', 'name', 'action', 'link', 'selector', 'name']
Blueprinter.write(Blueprinter.replace(doc, 0, 2, 3, 'dogs').doc); // 'The old dogs sleep by the fire.'
```

## Working on it

`npm test` runs the tests. It needs Node and nothing else.

- [TODO.md](TODO.md): what's next
- [WORKLOG.md](WORKLOG.md): decisions, and the reasons for them
- [tests/](tests): the tests, and sentences with the blocks we want back
- [spikes/compare-libraries/](spikes/compare-libraries): the experiment that compared two JavaScript language libraries

Word labelling and plurals come from [compromise](https://github.com/spencermountain/compromise) by Spencer Kelly, included
in `vendor/` under its MIT licence.
