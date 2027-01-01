# TODO: Language Blueprinter

## Needs Matthew
- [x] JavaScript or Python? -> JavaScript (2027-01-01)
- [x] A name -> Language Blueprinter (2027-01-01)
- [x] `git init` this folder and make the GitHub repo (2027-01-01)
- [ ] Choose a licence. The repo is public, and without one nobody else may reuse the code
- [ ] Confirm or change the "Proposed" list in WORKLOG.md

## To settle before any code
- [x] Which blocks a plain English sentence has: first draft in `tests/sentences.json`
- [x] How typed text becomes blocks: `compromise` labels the words, our own rules group them. Scored against `wink-nlp`
      (2027-01-01, see WORKLOG.md)
- [ ] When nobody is named as the doer ("I must have been changed"), what goes in "who"?

## First version (proposed)
- [ ] Type a sentence, see its blocks
- [ ] Swap a word, and the sentence rewrites itself correctly ("dog sleeps" / "dogs sleep")
- [ ] Fix a block the program got wrong
- [ ] Measure it: a set of sentences with known right blocks, and how many it gets

## After that
- [ ] Teach the rules about sentences with more than one clause: "While she...", "if you...", "..., and Alice looked".
      Check on a new draw from the book (another seed), as the first one has been looked at
- [ ] Suggest words for a gap
- [ ] Search a book with a gap in the sentence
- [ ] Profiles, so other programs can choose their own blocks and matching
- [ ] Paragraphs: sentences linked together
