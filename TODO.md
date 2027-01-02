# TODO: Language Blueprinter

## Needs Matthew
- [ ] Are **If** and **Link** good names for the two new blocks?
- [x] JavaScript or Python? -> JavaScript (2027-01-01)
- [x] A name -> Language Blueprinter (2027-01-01)
- [x] `git init` this folder and make the GitHub repo (2027-01-01)
- [ ] Choose a licence. The repo is public, and without one nobody else may reuse the code
- [ ] Confirm or change the "Proposed" list in WORKLOG.md
- [ ] **Try the page by hand** (started 2027-01-02). Sentences that come out wrong are the most useful thing to note

## To settle before any code
- [x] Which blocks a plain English sentence has: first draft in `tests/sentences.json`
- [x] How typed text becomes blocks: `compromise` labels the words, our own rules group them. Scored against `wink-nlp`
      (2027-01-01, see WORKLOG.md)
- [ ] When nobody is named as the doer ("I must have been changed"), what goes in "who"?

## First version (done 2027-01-01)
- [x] Type a sentence, see its blocks
- [x] Swap a word, and the sentence rewrites itself correctly ("dog sleeps" / "dogs sleep")
- [x] Fix a block the program got wrong
- [x] Measure it: a set of sentences with known right blocks, and how many it gets (`npm test`)

## After that
- [x] Show what each block is made of: selector, variation, name, action, verb modifier (Matthew's labels), plus link and
      filler (2027-01-02)
- [x] "No" in "No dogs jump" is a selector, not filler (2027-01-02)
- [x] Test sentences with "very", "too" and "no" in them, and with owners ("Tom's dog") (2027-01-02)
- [x] "I'm tired", "It's cold" and "She's late" have an action: joined words are split in two (Matthew's idea, 2027-01-02)
- [x] Show the "not" in "don't", "can't" and "isn't", and mark the words that turn a meaning around (2027-01-02)
- [ ] "I'm too tired to cook" is read as if someone tired I
- [ ] Say who the owner is when a selector holds one: "my sister", "Tom's dog". The story checker needs it
- [x] Sentences with more than one action: "While she...", "if you...", "..., and Alice looked" (2027-01-02)
- [ ] Check that on a new random draw from the book (another seed). It needs the book downloaded again: ask Matthew
- [ ] Blocks inside What for "I think it's broken", and for "so fast that he fell"
- [ ] "Its" and "their" should follow when who changes
- [ ] Suggest words for a gap
- [ ] Search a book with a gap in the sentence
- [ ] Profiles, so other programs can choose their own blocks and matching
- [ ] Paragraphs: sentences linked together

## Later ideas
- [ ] Story checker (Matthew, 2027-01-01). Build up a profile of each character from the blocks: names, what they own, who
      they're related to, what they've done. Then point out where a name changes by mistake for a stretch and changes back,
      say "Tom" becoming "Tim" for two pages while still owning Tom's dog.
    - Needs paragraphs first, and a way to work out who "he" and "she" mean.
    - It should point out suspicious spots and let the writer decide. A nickname or a new character isn't a mistake.
