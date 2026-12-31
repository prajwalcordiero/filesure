// Pure logic: raw filings JSON -> a clean model the page can draw. No DOM here.
const FACTOR = { rupees: 1, lakhs: 1e5, crores: 1e7 };

// Years in which the usual filing deadline was officially moved.
const EXTENDED = { "2019-20": { due: "2021-01-30", why: "COVID-19 extension of the 2019-20 AGM to 31 Dec 2020" } };

export function money(v) {
  if (v == null) return "–";
  const sign = v < 0 ? "−" : "", a = Math.abs(v);
  const f = (n) => n.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  if (a >= 1e7) return `${sign}₹${f(a / 1e7)} crore`;
  if (a >= 1e5) return `${sign}₹${f(a / 1e5)} lakh`;
  return `${sign}₹${f(a)}`;
}

export function parseDate(s) {
  if (typeof s !== "string") return null;
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/), y, mo, d;
  if (m) [, y, mo, d] = m;
  else if ((m = s.match(/^(\d{2})[\/-](\d{2})[\/-](\d{4})$/))) [, d, mo, y] = m;
  else return null;
  const iso = `${y}-${mo}-${d}`, t = new Date(iso + "T00:00:00Z");
  return !isNaN(t) && t.toISOString().startsWith(iso) ? iso : null;
}

export const niceDate = (iso) =>
  new Date(iso + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

const fyStart = (fy) => {
  const m = /^(\d{4})-(\d{2})$/.exec(fy || "");
  return m && (Number(m[1]) + 1) % 100 === Number(m[2]) ? Number(m[1]) : null;
};
export const fyLabel = (y) => `${y}-${String((y + 1) % 100).padStart(2, "0")}`;
const fyOfDate = (iso) => Number(iso.slice(0, 4)) - (Number(iso.slice(5, 7)) < 4 ? 1 : 0);

export function buildStory(data, today = new Date().toISOString().slice(0, 10)) {
  if (!data || typeof data !== "object" || !Array.isArray(data.filings))
    throw new Error('This file has no "filings" list.');
  if (!data.filings.length) throw new Error("The filings list is empty, so there is no story to tell yet.");

  const issues = [];
  const add = (level, year, title, found, did) => issues.push({ level, year, title, found, did });

  // 1. Read each row, keeping only what can be placed in time.
  const rows = [], seen = new Map();
  data.filings.forEach((r, i) => {
    const date = parseDate(r?.filed);
    const name = `${r?.form ?? "Unknown form"} (${r?.id ?? "row " + (i + 1)})`;
    if (!date || !r.form) {
      add("check", null, `Unreadable filing: ${name}`, "The form name or filing date is missing or invalid.", "Left out of the story.");
      return;
    }
    const row = { ...r, filed: date };
    // Same content after normalising the date = the same filing entered twice.
    const key = JSON.stringify(Object.keys(row).sort().map((k) => [k, row[k]]));
    if (seen.has(key)) {
      const styles = r.filed !== seen.get(key) ? ` The two copies write the date differently (${seen.get(key)} and ${r.filed}).` : "";
      add("fixed", fyStart(r.financial_year), `${name} appears twice`, `Every detail matches.${styles}`, "Counted once.");
      return;
    }
    seen.set(key, r.filed);
    rows.push(row);
  });
  if (!rows.length) throw new Error("None of the filings has a readable form and date.");

  // 2. Accounts: convert to rupees; a later filing for the same year replaces the earlier one.
  const byYear = new Map();
  for (const r of rows.filter((r) => r.form === "Accounts")) {
    const y = fyStart(r.financial_year), k = FACTOR[r.unit];
    if (y == null || !k || !Number.isFinite(r.revenue) || !Number.isFinite(r.profit)) {
      add("check", y, `Accounts ${r.id} could not be read`, "Year, unit, revenue or profit is missing or invalid.", "Left out of the charts.");
      continue;
    }
    (byYear.get(y) ?? byYear.set(y, []).get(y)).push({ id: r.id, filed: r.filed, unit: r.unit, rawRevenue: r.revenue, rawProfit: r.profit, revenue: r.revenue * k, profit: r.profit * k });
  }
  const accounts = [...byYear.keys()].sort((a, b) => a - b).map((y) => {
    const list = byYear.get(y).sort((a, b) => a.filed.localeCompare(b.filed));
    const a = { year: y, ...list.at(-1), flags: [] };
    if (list.length > 1) {
      const old = list.at(-2);
      a.flags.push("revised");
      add("fixed", y, `Accounts for ${fyLabel(y)} were revised`,
        `First filed: revenue ${money(old.revenue)}, profit ${money(old.profit)}. Refiled on ${niceDate(a.filed)}: revenue ${money(a.revenue)}, profit ${money(a.profit)}.`,
        "Used the later figures. The first version is kept here for reference.");
    }
    return a;
  });

  // 3. Wrong unit label: revenue about 100x away from the neighbouring years.
  accounts.forEach((a, i) => {
    const near = [accounts[i - 1], accounts[i + 1]].filter((n) => n && n.revenue > 0 && !n.flags.includes("unit"));
    if (!near.length || a.revenue <= 0) return;
    const usual = Math.exp(near.reduce((s, n) => s + Math.log(n.revenue), 0) / near.length);
    const ratio = usual / a.revenue;
    const fix = ratio > 40 && ratio < 250 ? 100 : ratio < 1 / 40 && ratio > 1 / 250 ? 0.01 : null;
    // With only one neighbour we cannot tell which of the two is wrong.
    if (!fix || near.length < 2) return;
    const before = a.revenue;
    a.revenue *= fix; a.profit *= fix; a.flags.push("unit");
    add("fixed", a.year, `${fyLabel(a.year)} looks like it has the wrong unit`,
      `Filed as ${a.rawRevenue} ${a.unit} (${money(before)}), about 100 times ${fix > 1 ? "smaller" : "larger"} than the years around it.`,
      `Read it as ${money(a.revenue)} (profit ${money(a.profit)}). This is our inference: please confirm against the signed accounts.`);
  });
  if (new Set(rows.filter((r) => r.form === "Accounts").map((r) => r.unit)).size > 1)
    add("fixed", null, "Money is reported in different units", "Different years use rupees, lakhs or crores.", "Converted everything to rupees before comparing.");

  // 4. Missing years and late filings.
  const incorporated = rows.find((r) => r.form === "Incorporation");
  const first = incorporated ? fyOfDate(incorporated.filed) : accounts[0]?.year;
  // The newest year whose accounts should be in by today (30 October after year end).
  let lastDue = fyOfDate(today) - 1;
  if (today <= `${lastDue + 1}-10-30`) lastDue -= 1;
  const missingYears = [];
  if (first != null)
    for (let y = first; y <= lastDue; y++) if (!byYear.has(y)) missingYears.push(y);
  for (const y of missingYears)
    add("check", y, `No accounts for ${fyLabel(y)}`,
      `This file has no accounts for April ${y} to March ${y + 1}. They would normally be filed by about 30 October ${y + 1}.`,
      "Shown as a gap. We did not estimate it. Check the MCA record to see whether it was ever filed.");

  for (const [y, list] of byYear) {
    const original = list[0], ext = EXTENDED[fyLabel(y)];
    const usualDue = `${y + 1}-10-30`;
    if (ext && original.filed > usualDue && original.filed <= ext.due)
      add("note", y, `${fyLabel(y)} accounts were filed later than usual, but in time`,
        `Filed ${niceDate(original.filed)}.`, `Not marked late: ${ext.why}.`);
    else if (original.filed > (ext?.due ?? usualDue))
      add("check", y, `${fyLabel(y)} accounts look late`, `Filed ${niceDate(original.filed)}; usually due by ${niceDate(ext?.due ?? usualDue)}.`, "Flagged only. Extensions for individual companies are not in this data.");
  }

  // 5. Loans: a repayment must come after the loan it repays.
  const loans = rows.filter((r) => r.form === "Loan registered").map((r) => ({ ...r, repaid: null }));
  for (const p of rows.filter((r) => r.form === "Loan repaid")) {
    const same = loans.filter((l) => l.lender === p.lender && l.amount_inr === p.amount_inr);
    const ok = same.find((l) => !l.repaid && l.filed <= p.filed);
    if (ok) ok.repaid = p.filed;
    else {
      add("check", fyOfDate(p.filed), "A loan is marked repaid before it was taken",
        `${p.id} says ${money(p.amount_inr)} from ${p.lender} was repaid on ${niceDate(p.filed)}` +
          (same.length ? `, but the matching loan was registered on ${niceDate(same[0].filed)}.` : ", but no matching loan is registered."),
        "We did not guess the right date. Treat the loan status as unconfirmed.");
      p.doubtful = true;
      same.forEach((l) => (l.unconfirmed = true));
    }
  }

  // Which years have accounts and an annual return. null = not due yet.
  let lastReturnDue = fyOfDate(today) - 1;
  if (today <= `${lastReturnDue + 1}-11-29`) lastReturnDue -= 1;
  const returned = new Set(rows.filter((r) => r.form === "Annual return").map((r) => fyStart(r.financial_year)));
  const coverage = [];
  if (first != null)
    for (let y = first; y <= Math.max(lastDue, lastReturnDue, ...byYear.keys()); y++)
      coverage.push({ year: y, accounts: byYear.has(y) ? true : y <= lastDue ? false : null,
        annualReturn: returned.has(y) ? true : y <= lastReturnDue ? false : null });
  const noReturn = coverage.filter((c) => c.annualReturn === false).map((c) => fyLabel(c.year));
  if (noReturn.length)
    add("check", null, `Annual returns are missing for ${noReturn.length} year${noReturn.length > 1 ? "s" : ""}`,
      `This file has none for ${noReturn.join(", ")}.`, "Listed under Missing data. Check the MCA record to see whether they were filed.");

  const events = rows.sort((a, b) => a.filed.localeCompare(b.filed));
  const directors = new Set();
  let shareholders = null;
  for (const r of events) {
    if (r.form === "Incorporation") (r.directors ?? []).forEach((d) => directors.add(d));
    if (r.form === "Director joined") directors.add(r.name);
    if (r.form === "Director left") directors.delete(r.name);
    if (r.form === "Annual return" && Number.isFinite(r.shareholders)) shareholders = { count: r.shareholders, year: r.financial_year };
  }

  // 6. One entry per year, accounts grouped under the year they describe.
  const yearOf = (r) => fyStart(r.financial_year) ?? fyOfDate(r.filed);
  const all = [...events.map(yearOf), ...missingYears];
  const years = [];
  for (let y = Math.min(...all); y <= Math.max(...all); y++)
    years.push({ year: y, account: accounts.find((a) => a.year === y) ?? null, events: events.filter((r) => yearOf(r) === y), missing: missingYears.includes(y) });

  return { company: String(data.company || "Unnamed company"), note: data.note ?? "", incorporated: incorporated?.filed ?? null,
    accounts, years, coverage, issues, loans, directors: [...directors], shareholders, count: events.length };
}

export function describe(r) {
  switch (r.form) {
    case "Incorporation": return `Company formed. Directors: ${(r.directors ?? []).join(", ") || "not stated"}. Capital ${money(r.capital_inr)}.`;
    case "Accounts": return r.note === "Revised" ? "Revised accounts filed." : "Accounts filed.";
    case "Annual return": return `Annual return: ${r.shareholders ?? "?"} shareholders.`;
    case "Share allotment": return `Raised ${money(r.raised_inr)} by issuing ${Number(r.shares || 0).toLocaleString("en-IN")} new shares.`;
    case "Loan registered": return `Loan of ${money(r.amount_inr)} from ${r.lender}.`;
    case "Loan repaid": return `Loan of ${money(r.amount_inr)} from ${r.lender} marked repaid${r.doubtful ? " (this date is doubtful)" : ""}.`;
    case "Director joined": return `${r.name} joined as director.`;
    case "Director left": return `${r.name} left as director.`;
    default: return `${r.form} filed.`;
  }
}
