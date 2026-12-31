# Company story

Turns a company's MCA-style filings (JSON) into a one-page story. The sample company and figures are made up.

- `story.js`: reads, cleans and checks the data (no page code)
- `app.js`: draws the page
- `test.mjs`: checks the logic (`node test.mjs`)

Run locally: `python3 -m http.server` and open http://localhost:8000.

## Judgement calls
- Duplicates are counted once; a later filing for the same year replaces the earlier one.
- A year whose revenue is about 100x off both neighbours is corrected, hatched in the chart and labelled as an inference.
- Missing years are shown as gaps, never estimated.
- An impossible loan repayment date is flagged, not guessed.
- 2019-20 accounts filed in January 2021 are not marked late (COVID-19 AGM extension).

## Limits
- "Late" uses a 30 October rule for a private company; it ignores company-specific extensions.
- The unit check needs a year on each side, so it cannot catch a wrong unit in the first or last year.
- Annual returns are not checked for gaps.

Put your exported AI chats in `ai-chats/`.
