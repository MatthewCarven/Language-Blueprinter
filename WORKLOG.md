# Worklog: Language Blueprinter

Named by Matthew on 2027-01-01. It was briefly called English Language Selector.

## 2027-01-01: Kickoff, shaping the idea

Planning, a comparison of two libraries, then the first working page.

### Where it came from
Matthew's starting point: generate sentences and "interpret" them, build sentences and paragraphs visually, then
re-interpret them or search stored data for similar data.

### Decided (Matthew)
- The name is **Language Blueprinter**, and it's written in **JavaScript**.
- It covers **writing** (building sentences with suggestions) and **exploring** (searching by building a sentence with
  gaps in it).
- It is only the language part. Matthew sees uses for it in many places, and those programs are separate projects.

### Proposed (Claude, not yet confirmed)
- The core is a sentence held as blocks (who / action / what / where), not as a string. Building, generating,
  interpreting and searching all work on the same blocks.
- Four jobs: **read** (text to blocks), **write** (blocks to text), **suggest** (words for a gap), **find** (sentences
  that fit, with reasons). Plus a visual builder that any page can include.
- Typing comes first: a messy sentence goes in, blocks appear, and the person fixes only what's wrong. A form full of
  boxes would put people off.
- A program using it supplies a **profile**: which blocks it has, and whether each must be the same, opposite ("bought" and
  "sold") or can be ignored when matching. The blueprinter itself stays general.
- It runs in the browser, so a web page can use it without a server.
- First version: one page. Type a sentence, see its blocks, swap a word, watch the sentence rewrite itself.

### How text might become blocks
What was on offer (npm details as of 2027-01-01). The first two were then tested, see the next section:

| Option | Size unpacked | Licence | Notes |
|---|---|---|---|
| `compromise` 14.22.1 | 3.1 MB, plus 2 small dependencies | MIT | Rules, runs in a browser, updated December 2026. Its docs say it doesn't build full syntax trees |
| `wink-nlp` 2.4.0 with `wink-eng-lite-web-model` 1.8.1 | 0.7 MB + 3.8 MB | MIT | Updated June 2025. Accuracy not looked into yet |
| `en-parse` 1.1.7 | not listed | MIT | A real grammar parser, but its author calls it an experiment, and npm shows nothing since 2022 |
| A small neural parser through `@huggingface/transformers` | 11 MB, plus its runtime and a model | Apache-2.0 | One search found no ready-made English grammar parser for it. One would probably need converting |

So no library found yet gives blocks directly. The likely shape is a library that labels the words, and our own rules that
group them into blocks. `tests/sentences.json` has 30 sentences (12 plain, 14 tricky, 4 messy) with the right blocks, to
measure that before choosing.

Choices made in those sentences (Claude's, open to change):
- "Who" is the doer, even when the grammar says otherwise: in "The window was broken by the storm", who is the storm.
- Words that add nothing ("like", "lol", "and stuff") go in an "aside" block, so they can be dropped.

### compromise against wink-nlp
Both were put under the same grouping rules (`spikes/compare-libraries/group.mjs`), so a difference in score comes from
how each labels words.

| Test | compromise | wink-nlp |
|---|---|---|
| First set, 30 sentences, every block right | 29 | 27 |
| Fresh set, 26 sentences, every block right | 25 | 21 |
| Word labels right, both sets | 351 of 361 | 346 of 361 |
| *Alice in Wonderland*, 24 random sentences, who and action right | 17 | 17 |
| Changes word forms (dogs, slept, will sleep) | yes | no, only finds the base form |
| Browser download, compressed | about 150 KB | about 1 MB |

**Recommended: `compromise`.** Over the first two sets it alone was right 7 times and wink-nlp alone once. That's a small
sample, so the accuracy lead is likely but not proven. Changing word forms settles it, because the "write" job needs that.

How far to trust these numbers:
- **The first two sets flatter the rules.** Claude wrote the sentences, the labels and the rules, and the rules get every
  sentence right when given hand-made labels. The Alice score is the realistic one.
- Alice was marked before anything was run, and only for who and action. Sentences with speech marks were left out, so
  the whole book would be harder. Curly apostrophes were straightened, and a stray space in "pennyworth" fixed.
- The rules were not changed after seeing any score.

What went wrong:
- On Alice, almost every miss was the rules, not the library: a clause in front ("While she was looking...", "if you
  only..."), a second clause after "and", and openers such as "Here" and "Alas". **That's where the work is.**
- wink-nlp mostly mistakes verbs for nouns ("Dogs sleep", "Close the door"), and then there's no action to find.
- compromise reads "Time flies like an arrow" as an order to time some flies.
- compromise's plural changes every noun: "The old dogs sleep by the fires". The verb follows by itself, which is good,
  but we must change only the chosen block.

To settle: in "I must have been changed", is "I" the who? By our own rule (who is the doer) nobody is named, and the rules
left it empty. It was marked as "I", so it counts as a miss for both.

### The first page
Matthew said go. It's `index.html`, which opens with a double-click: plain scripts, because browsers won't load JavaScript
modules from a file on disk. `src/blueprinter.js` is the engine, and `src/builder.js` draws it, so other pages can use either.

How it works:
- A sentence is kept as its words in order, and each word knows its block. Joining them gives back exactly what was typed.
- Changing a word repairs only what has to follow: the verb, "a" or "an", "this" or "these". The page says what it changed.
- A block fixed by hand stays fixed while other sentences are edited.

Found while building it:
- **Short present-tense sentences were badly read, and the test sentences had hidden it**, being mostly past tense.
  compromise takes the verb in "The cat purrs" for a noun. On two new lists the right action came out in 80 of 118 and 77 of
  114. Now, when no verb is found, a noun that agrees with the noun before it is taken as the verb: 115 of 118, and 113 of
  114 on the second list, which the fix wasn't written from. wink-nlp knew the verb in 52 and 46 of them.
- **compromise's verb spelling can't be trusted**: "purrred", "snoze" for sneezed, "tuck" for ticked. Verb forms now come
  from spelling rules and a table of irregular verbs. 400 verbs go to every form and back with none wrong. Its plurals were
  fine, apart from "brother-in-law" (handled) and "axes" (read as the plural of axis).
- The tests were checked by breaking the engine in 13 places. Each break was noticed.

Known limits:
- Sentences with more than one clause, as before.
- "Its" and "their" don't follow: "The cats drank its milk".
- A plural first word that could be a verb is taken for one: "Lights flicker in the morning".
- A question that starts with "is" or "has" can't be moved to the future.

### Possible parts to borrow
- From flowchart editors: blocks holding several elements, with links to individual elements.
- Project Gutenberg books: a body of sentences to search.

## 2027-01-02: What a block is made of

### Matthew's labels
Matthew marked up "the quick brown fox jumps over the lazy dog" word by word, and expects other examples to break it:

| Word | Label |
|---|---|
| the | object definition / plurality selector: the, many, a number, or the inversion "no" |
| quick, brown, lazy | object variation |
| fox, dog | object name and/or definition |
| jumps | verb or action |
| over | verb modifier |

This is a second layer, and doesn't replace the blocks. A block says what job something does in the sentence (who, where).
These labels say what it's made of. The same kind of object can fill any block: "the lazy dog" is inside a where.

### Trying to break it
Claude sorted the 361 words of the first two test sets by hand, counting pronouns as names and helpers ("can", "was") as
part of the action. **341 fit the labels as drawn.** The 20 that don't:
- 9 join two things, and the verb is at most one of them: "the man **with** the red hat", "because" x2, "before you leave",
  "someone **to** take", "the dog **that**", "the woman **who**", "and", "or"
- 8 are filler: "lol" x2, "so" x2, "um", "ok", "like", "honestly"
- 2 are a "there" that stands for nothing ("There is a spider"), and 1 is a question's "where"

Claude wrote those sentences and did the sorting, so real writing will fit less well. *Alice* wasn't sorted.

What the labels need (Claude's suggestions, not confirmed):
- **Split "verb modifier" in two.** "Quickly", "never" and "up" finish the thought alone (16 words). "Over" needs an object
  after it (22 words), and the same kind of word can join two objects with no verb between them. Call that one a **link**.
  It takes in the 9 joining words as well. A link that joins two actions ("because") is also the way into sentences with
  more than one clause.
- **A selector can hold an owner**: "my sister", "Tom's dog". 18 of the 78 selectors do. The story checker needs this.
- **A variation can come after the verb**: "The soup is cold". It still belongs to the soup.
- **A variation or a modifier can be turned up or down**: "very old", "too late". None of the 56 sentences had one, which is
  a hole in the test sets.

Found on the way: "no" in "No dogs jump over the fence" is labelled as filler. It should be a selector.

### Built
Matthew said go, with "link" added and the "no" mistake fixed. Each word on the page now has its label under it, and
neighbours with the same label share one, as in Matthew's drawing. Clicking a word lets you change its label.

How it works:
- `partsOf` in `src/blueprinter.js` works the labels out from what the engine already knew, each time the sentence is drawn.
  A label fixed by hand is kept with the word, including when the word is swapped for another one.
- Matthew's names, shortened: Selector, Variation, Name, Action, Verb modifier. Claude added Link and Filler.
- "Very" and "too" take the label of the word they strengthen, so "very old" is one variation.
- "Yesterday", with no link or selector, is a verb modifier. "There" in "There is a spider" counts as a name.
- "No dogs" is now a selector and a name. That also fixed blocks: "There is no milk" used to put "no" in How.

How well it does, against labels Claude marked by hand before writing the rules (`tests/word-parts.json`):

| Sentences | Words right | Whole sentences right |
|---|---|---|
| The two test sets and the new cases, used to write the rules | 474 of 478 | 78 of 80 |
| 25 new ones the rules weren't written from | 171 of 172 | 24 of 25 |
| *Alice in Wonderland*, not used for the rules either | 260 of 264 | 21 of 24 |

- Read these as a little generous. Claude wrote all but the Alice sentences and did all the marking, two answers were
  allowed where either made sense, and Claude had seen how compromise labels the Alice words before marking them.
- On Alice a right label is easier than a right block: who and action come out right in 17 of 24.
- The new code was broken on purpose in 21 places. 19 were noticed, and a test was added that catches the other two.

Found on the way: **"I'm tired", "It's cold" and "She's late" have no action.** The verb is stuck to "I'm" and the engine
keeps that as one word. Not new, but these are everyday sentences. It's on the todo list.

### Joined words
Matthew's idea: "I'm", "it's" and "she's" are two words run together, and the apostrophe gives it away, so treat them as two.

- "I'm tired" is now held as three words: "I", "'m" (full form "am") and "tired". The text stays as typed. The page shows
  "am" with a small "'m" beside it, and `blocksOf` gives full words, so a search for "am" will find it.
- **'s is the hard one.** It can be "is", "has", "us" ("let's") or an owner ("Tom's dog"), and an owner isn't split.
  compromise tells them apart well. The engine adds two rules: "the baby's crying", and typing without apostrophes ("im",
  "thats", and "its" when nothing is owned).
- Changing a word keeps the join where it's still good English: "I'm" to "she's", but "I'll" to "Tom will".
- All 46 sentences used while writing the rules split correctly, and so did 43 that weren't. Each gets the same blocks and
  labels as the sentence written in full. Claude wrote both lists (`tests/joined-words.json`).
- The new code was broken on purpose in 30 places. The tests notice 29, and the other one changes nothing.
- "The dog that is barking is mine" also had no action, joined or not. Fixed.

Still wrong:
- "Don't", "can't" and "isn't" stay one word, labelled Action. They have an action, so the blocks work, but the "not" is hidden.
- "What's it mean?" is read as "what is it mean". "Ill" and "id" without an apostrophe aren't split, as they're words too.
- "I'm too tired to cook" takes "tired" as something done to I. So does "I am too tired to cook".

### "Not", and words that invert
Matthew: "don't" is a reverse action, and "not" inverts the term. That's the same inversion as the "no" in the first drawing:
"no" turns an object around and "not" turns an action around.

- "Don't", "can't", "won't" and the like are now two words, as "I'm" already was: "do" and "not". "Cannot" and "dont" too.
- Words that turn a meaning around carry an **inverts** mark as well as their label: no, not, never, nobody, nothing, nowhere,
  none, neither, nor, without. `invertsOf` gives it for each word, so a search can tell "I like cheese" from "I don't like
  cheese". The "No" in "No, dogs jump" is filler and has no mark.
- The mark is on the word, not the whole block, because a block can hold a clause of its own: in "I think it isn't broken",
  it's "broken" that's turned around, and not the thinking.
- Changing a word keeps the join right: "won't" to "can't" to "couldn't". With "I", "isn't" becomes "am not".
- 18 more sentences used while writing the rules, and 22 that weren't, all split correctly. The new code was broken on purpose
  in 29 places. Three turned out to be code that did nothing, now removed, and one needed a test. The tests now notice all 26.

Still wrong: "ain't" stays one word, because it can be "am not", "is not" or "are not". It does carry the mark. In "Not every dog
barks", "not" is marked but called a verb modifier, though it belongs to "every".

### More than one action
"I'm tired and it's cold" used to have one action and "tired and it is cold" as its what. Now each action is a **clause** with
blocks of its own, joined by Matthew's link.

- **Side by side**: "and", "but", "or", "so", or a comma. Each action gets its own row: "I'm tired" / "and it's cold".
- **Leaning**: "because it's raining" is still a Why block of "she's late", but now it has blocks inside. "When", "before",
  "while", "after" and the like become When, and "I wonder if..." becomes What.
- Two new blocks (Claude's, not confirmed): **If**, because "if it rains" isn't a time or a reason, and **Link**, for the joining
  word.
- **A shared who**: in "he ran and jumped" the second row shows a faint "He". `clausesOf` says which clause the who is in.
- Words change in the right clause. "He runs and jumps" with "they" gives "They run and jump", and moving "ran" to later gives
  "He will run and jump". In "I'm tired and it's cold", each half changes alone.
- **Fixing a join by hand**: put a word in the Link block to start a new action there. Take it out to join the two again.
  Blocks fixed by hand in those two actions are worked out again, and the others stay.

How it works: every joining word and comma is a candidate. Both sides are tried as clauses, and the cut only counts if each has a
verb that fits its subject. That's why "bread and milk", "Tom and Ben ran" and "I want to eat and sleep" stay whole.

`tests/two-actions.json` was marked by hand before the rules were written:

| Sentences | First score | Now |
|---|---|---|
| 36 used to write the rules | 35 | 36 |
| 30 Claude wrote and kept aside | 30 | 30 |
| 24 from books | 16 | 22 |

- **16 of 24 is the honest score for real writing**, and the 22 isn't: the rules were mended after looking at those misses. The
  book sentences are quoted from memory, and picked, not drawn at random.
- The new code was broken on purpose in 53 places. 39 were noticed at first, and tests were added for the other 14.
- "The exhausted runner" is now read right. That's the one miss among the 25 kept-aside label sentences, so that set isn't unseen
  any more either.

Still wrong:
- "He ran so fast that he fell" keeps one action. So does the last part of "I don't know if he's coming but ill wait", as "ill"
  isn't read as "I'll".
- "The day when he left was cold" and "After dinner Grandad dozed" (no comma) put words in the wrong block.
- "I think it's broken" has its second action inside What, with no blocks of its own.
