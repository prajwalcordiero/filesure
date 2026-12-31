import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildStory, parseDate } from "./story.js";

const s = buildStory(JSON.parse(readFileSync("filings.json")), "2026-12-31");
const has = (t) => assert.ok(s.issues.some((i) => i.title.includes(t)), "missing issue: " + t);
["appears twice", "2021-22 were revised", "wrong unit", "different units", "No accounts for 2020-21",
  "No accounts for 2025-26", "repaid before", "later than usual", "Annual returns are missing for 7"].forEach(has);
assert.equal(s.accounts.find((a) => a.year === 2023).revenue, 8.91e7);
assert.equal(s.accounts.find((a) => a.year === 2021).revenue, 412.9e5);
assert.deepEqual(s.directors, ["Meera Joshi", "Farah Khan"]);
assert.equal(parseDate("31/02/2020"), null);
assert.throws(() => buildStory({}), /no "filings"/);
assert.throws(() => buildStory({ filings: [] }), /empty/);
assert.throws(() => buildStory({ filings: [null, 5] }), /None of/);
console.log("All checks passed.", s.issues.length, "issues:");
s.issues.forEach((i) => console.log(` [${i.level}] ${i.title}`));
