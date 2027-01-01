# TODO: Language Blueprinter

## Needs Matthew
- [x] JavaScript or Python? -> JavaScript (2027-01-01)
- [x] A name -> Language Blueprinter (2027-01-01)
- [x] `git init` this folder and make the GitHub repo (2027-01-01)
- [ ] Choose a licence. The repo is public, and without one nobody else may reuse the code
- [ ] Confirm or change the "Proposed" list in WORKLOG.md

## To settle before any code
- [x] Which blocks a plain English sentence has: first draft in `tests/sentences.json`
- [ ] How typed text becomes blocks: score `compromise` and `wink-nlp` on `tests/sentences.json`, each with simple
      grouping rules on top. If both do badly on the tricky ones, look at a small neural parser

## First version (proposed)
- [ ] Type a sentence, see its blocks
- [ ] Swap a word, and the sentence rewrites itself correctly ("dog sleeps" / "dogs sleep")
- [ ] Fix a block the program got wrong
- [ ] Measure it: a set of sentences with known right blocks, and how many it gets

## After that
- [ ] Suggest words for a gap
- [ ] Search a book with a gap in the sentence
- [ ] Profiles, so other programs can choose their own blocks and matching
- [ ] Paragraphs: sentences linked together
