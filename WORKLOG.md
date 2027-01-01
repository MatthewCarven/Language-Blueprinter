# Worklog: Language Blueprinter

Named by Matthew on 2027-01-01. It was briefly called English Language Selector.

## 2027-01-01: Kickoff, shaping the idea

Planning only. No code yet.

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
Looked up, nothing installed (npm details as of 2027-01-01):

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

### Possible parts to borrow
- From flowchart editors: blocks holding several elements, with links to individual elements.
- Project Gutenberg books: a body of sentences to search.
