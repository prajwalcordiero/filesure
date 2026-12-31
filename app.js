import { buildStory, money, niceDate, fyLabel, describe } from "./story.js?v=10";

const $ = (s) => document.querySelector(s);
// Build elements with textContent only, so text from a file can never run as HTML.
function el(tag, cls, ...kids) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  n.append(...kids.filter((k) => k != null && k !== false));
  return n;
}
const MAX_BYTES = 2_000_000;

function headline(s) {
  const a = s.accounts;
  if (!a.length) return "No accounts have been filed in this data yet.";
  const f = a[0], l = a.at(-1);
  if (a.length === 1) return `In ${fyLabel(l.year)}, sales were ${money(l.revenue)} and ${l.profit < 0 ? "the loss" : "profit"} was ${money(Math.abs(l.profit))}.`;
  const verb = l.revenue > f.revenue ? "grew" : l.revenue < f.revenue ? "fell" : "stayed";
  return `Sales ${verb} from ${money(f.revenue)} in ${fyLabel(f.year)} to ${money(l.revenue)} in ${fyLabel(l.year)}.`;
}

function summary(s) {
  const l = s.accounts.at(-1), bits = [];
  if (l) {
    const losses = s.accounts.filter((x) => x.profit < 0).map((x) => fyLabel(x.year));
    bits.push(`The latest year on file ${l.profit < 0 ? "made a loss" : "was profitable"}.`);
    if (losses.length) bits.push(`Loss-making years: ${losses.join(", ")}.`);
  }
  const n = s.issues.filter((i) => i.level === "check").length;
  if (n) bits.push(`${n} thing${n > 1 ? "s" : ""} in the records need${n > 1 ? "" : "s"} checking.`);
  return bits.join(" ");
}

function stat(label, value, hint, bad) {
  return el("div", "stat", el("dt", "", label), el("dd", bad ? "neg" : "", value), el("dd", "hint", hint));
}

function kpi(type, label, value, hint, change, bad) {
  const badge = el("span", `badge ${type}`);
  badge.append(icon(type));
  return el("div", "stat kpi", badge, el("div", "",
    el("dt", "", label), el("dd", bad ? "neg" : "", value), el("dd", "hint", hint),
    change && el("dd", `change ${change.up ? "up" : "down"}`, change.text)));
}

// Change against the year just before; nothing if that year is missing.
function changes(s) {
  const [prev, last] = s.accounts.slice(-2);
  if (!last || prev.year !== last.year - 1) return {};
  const make = (diff, unit) => ({ up: diff >= 0, text: `${diff >= 0 ? "▲" : "▼"} ${Math.abs(diff).toFixed(1)}${unit} vs ${fyLabel(prev.year)}${[prev, last].some((a) => a.flags.includes("unit")) ? " (corrected)" : ""}` });
  return {
    sales: prev.revenue > 0 ? make((last.revenue / prev.revenue - 1) * 100, "%") : null,
    profit: prev.profit > 0 ? make((last.profit / prev.profit - 1) * 100, "%") : null,
    margin: prev.revenue > 0 && last.revenue > 0 ? make((last.profit / last.revenue - prev.profit / prev.revenue) * 100, " points") : null,
  };
}

// The logo goes back to Overview without reloading, so an opened file is kept.
document.querySelector(".brand").addEventListener("click", (e) => {
  const overview = document.querySelector("#tab-0");
  if (!overview) return; // nothing drawn yet: let the link reload the page
  e.preventDefault();
  overview.click();
});

const goTo = (name) => [...document.querySelectorAll(".tab")].find((b) => b.textContent === name)?.click();

function overview(s, header, numbers, corrected) {
  const n = s.issues.filter((i) => i.level === "check").length;
  const banner = el("button", `banner${n ? "" : " clear"}`,
    el("span", "", n ? `${n} thing${n > 1 ? "s" : ""} need${n > 1 ? "" : "s"} checking` : "Our checks flagged nothing"),
    el("b", "", "View →"));
  banner.type = "button";
  banner.addEventListener("click", () => goTo("Problems"));
  return [header, numbers,
    corrected && el("p", "legend", "* Compared with a figure whose unit we corrected."), banner,
    el("h2", "journey-title", "The company's journey"), roadMap(s)];
}

// Arrow buttons and faded edges, shown only when a chart is wider than its card.
function scroller(plot, title) {
  const view = el("div", "scroll", plot);
  const arrow = (dir, sign) => {
    const b = el("button", `arrow ${dir}`, sign > 0 ? "›" : "‹");
    b.type = "button";
    b.setAttribute("aria-label", `Scroll ${title} ${dir}`);
    b.addEventListener("click", () => view.scrollBy({ left: sign * view.clientWidth * 0.7, behavior: calm.matches ? "auto" : "smooth" }));
    return b;
  };
  const left = arrow("left", -1), right = arrow("right", 1);
  const wrap = el("div", "scroller", view, left, right);
  const update = () => {
    const more = view.scrollWidth - view.clientWidth;
    left.hidden = view.scrollLeft <= 2;
    right.hidden = view.scrollLeft >= more - 2;
    wrap.classList.toggle("fade-left", !left.hidden);
    wrap.classList.toggle("fade-right", !right.hidden);
  };
  view.addEventListener("scroll", update, { passive: true });
  new ResizeObserver(update).observe(view); // also fires when its tab is opened
  return wrap;
}

// The few facts worth noticing first.
function highlights(s) {
  const a = s.accounts;
  if (a.length < 2) return null;
  const best = (key) => a.reduce((x, y) => (y[key] > x[key] ? y : x));
  const jumps = a.slice(1).map((y, i) => ({ year: y.year, up: y.year === a[i].year + 1 && a[i].revenue > 0 ? y.revenue / a[i].revenue - 1 : -Infinity }));
  const jump = jumps.reduce((x, y) => (y.up > x.up ? y : x));
  const losses = a.filter((y) => y.profit < 0).length;
  const tile = (cls, label, value, hint) => el("li", cls, el("span", "", label), el("strong", "", value), el("small", "", hint));
  return el("ul", "highlights",
    tile("", "Highest sales", money(best("revenue").revenue), fyLabel(best("revenue").year)),
    best("profit").profit > 0 ? tile("good", "Best profit", money(best("profit").profit), fyLabel(best("profit").year)) : null,
    jump.up > 0 ? tile("good", "Fastest growth", `+${Math.round(jump.up * 100)}%`, `${fyLabel(jump.year)}, against the year before`) : null,
    tile(losses ? "bad" : "good", "Loss-making years", String(losses), `out of ${a.length} on file`));
}

function chart(title, note, items, boost) {
  const raw = items.map((i) => i.value ?? 0);
  const largest = Math.max(...raw.map(Math.abs)) || 1, highest = Math.max(...raw);
  // boost: square-root scale with a floor, so small years stay readable. Order is preserved.
  const size = (v) => (boost && v ? Math.sign(v) * (0.12 + 0.88 * Math.sqrt(Math.abs(v) / largest)) : v);
  const values = raw.map(size);
  const top = Math.max(0, ...values), bottom = Math.min(0, ...values), span = top - bottom || 1;
  const plot = el("div", "plot");
  for (const [n, { label, value, text, inferred }] of items.entries()) {
    const v = value == null ? null : size(value);
    const area = el("div", "area"), gap = v == null;
    area.style.setProperty("--zero", `${(top / span) * 100}%`);
    area.style.setProperty("--zero-left", `${(-bottom / span) * 100}%`);
    if (!gap) {
      const bar = el("div", `bar${v < 0 ? " neg" : ""}${inferred ? " inferred" : ""}`);
      // CSS uses these as top/height on wide screens and left/width on phones.
      bar.style.setProperty("--from-top", `${((top - Math.max(v, 0)) / span) * 100}%`);
      bar.style.setProperty("--from-left", `${((Math.min(v, 0) - bottom) / span) * 100}%`);
      bar.style.setProperty("--size", `${(Math.abs(v) / span) * 100}%`);
      bar.style.animationDelay = `${n * 60}ms`;
      area.append(bar);
    }
    const peak = !gap && value > 0 && value === highest;
    plot.append(el("div", `col${gap ? " gap" : ""}${peak ? " peak" : ""}`, el("span", "val", gap ? "No data" : text), area, el("span", "yr", label)));
  }
  return el("figure", "chart", el("figcaption", "", title, el("small", "", note)), scroller(plot, title));
}

const short = (v) => money(v).replace(" crore", " Cr").replace(" lakh", " L");

function accountItems(s, key) {
  return s.years.filter((y) => y.account || y.missing).map(({ year, account: a }) => {
    const mark = a?.flags.includes("unit") ? " *" : a?.flags.includes("revised") ? " †" : "";
    return { label: fyLabel(year), value: a?.[key], text: a && short(a[key]) + mark, inferred: a?.flags.includes("unit") };
  });
}

function returnItems(s) {
  return s.years.filter((y) => y.account || y.missing).map(({ year, events }) => {
    const n = events.filter((e) => e.form === "Annual return").at(-1)?.shareholders;
    return { label: fyLabel(year), value: Number.isFinite(n) ? n : null, text: String(n) };
  });
}

const MILESTONES = {
  "Incorporation": ["formed", "Company formed"],
  "Share allotment": ["shares", "New shares issued"],
  "Loan registered": ["loan", "Loan taken"],
  "Loan repaid": ["loan", "Loan repaid"],
  "Director left": ["director", "Director change"],
  "Director joined": ["director", "Director change"],
};

// Simple line icons, one per milestone type.
const ICONS = {
  overview: "M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z",
  money: "M7 5h10M7 9h10M8 5c7 0 7 9 0 9l7 6",
  missing: "M12 8v5M12 17h.01M12 3a9 9 0 100 18 9 9 0 000-18",
  problems: "M12 4l9 16H3zM12 10v4M12 17h.01",
  filings: "M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h7",
  margin: "M6 18L18 6M8 9a2 2 0 100-4 2 2 0 000 4M16 19a2 2 0 100-4 2 2 0 000 4",
  formed: "M5 21V4h10v17M15 10h4v11M3 21h18M9 8h2M9 12h2M9 16h2",
  shares: "M4 19h16M7 16v-5M12 16V6M17 16v-8",
  loan: "M3 10l9-6 9 6M5 10v8M10 10v8M14 10v8M19 10v8M3 20h18",
  director: "M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7M3 20c0-4 3-6 6-6s6 2 6 6M16 5a3 3 0 010 6M18 14c2 1 3 3 3 6",
};
function icon(type) {
  const ns = "http://www.w3.org/2000/svg", svg = document.createElementNS(ns, "svg"), path = document.createElementNS(ns, "path");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  path.setAttribute("d", ICONS[type]);
  svg.append(path);
  return svg;
}

// Oldest first. Director changes filed on the same day share one stop.
function roadMap(s) {
  const stops = [];
  for (const r of s.years.flatMap((y) => y.events).sort((a, b) => a.filed.localeCompare(b.filed))) {
    if (!MILESTONES[r.form]) continue;
    const [type, title] = MILESTONES[r.form], last = stops.at(-1);
    const text = describe(r).replace(/^Company formed\. /, "");
    if (type === "director" && last?.type === type && last.date === r.filed) last.lines.push(text);
    else stops.push({ type, title, date: r.filed, lines: [text], doubtful: r.doubtful });
  }
  return el("div", "journey",
    el("div", "track", el("div", "fill")),
    el("ol", "road", ...stops.map((p) => {
      const node = el("span", "node");
      node.append(icon(p.type));
      return el("li", `${p.type}${p.doubtful ? " doubtful" : ""}`,
        node,
        el("p", "year", p.date.slice(0, 4)),
        el("div", "card",
          el("p", "when", niceDate(p.date)),
          el("h3", "", p.title),
          ...p.lines.map((t) => el("p", "", t)),
          p.doubtful && el("p", "flag", "Check this date: it is before the loan was taken")));
    })));
}

// Fill the road down to where the reader has scrolled and light the stops it has passed.
const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
function updateRoad() {
  const road = $(".journey");
  if (!road || !road.offsetParent) return; // not on screen (another tab is open)
  const box = road.getBoundingClientRect();
  const atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
  const reach = calm.matches || atEnd ? box.height : Math.max(0, Math.min(box.height, window.innerHeight - 40 - box.top));
  road.style.setProperty("--progress", reach / box.height);
  // Once lit, a stop stays lit, so cards do not flicker when scrolling back up.
  let order = 0;
  for (const li of road.querySelectorAll("li:not(.lit)")) {
    if (li.offsetTop + 30 > reach) break;
    li.style.setProperty("--wait", `${order++ * 0.22}s`);
    li.classList.add("lit");
  }
}
let waiting = false;
function scheduleRoad() {
  if (waiting) return;
  waiting = true;
  requestAnimationFrame(() => { waiting = false; updateRoad(); });
}
window.addEventListener("scroll", scheduleRoad, { passive: true });
window.addEventListener("resize", scheduleRoad);
// Move the soft page light with the pointer (or finger).
window.addEventListener("pointermove", (e) => {
  document.documentElement.style.setProperty("--x", `${e.clientX}px`);
  document.documentElement.style.setProperty("--y", `${e.clientY}px`);
}, { passive: true });

const LEVELS = { check: "Needs checking", fixed: "Corrected", note: "Explained" };

function missingPanel(s) {
  if (!s.coverage.length) return [el("p", "sub", "There is not enough data to tell which years are missing.")];
  const count = (key) => {
    const due = s.coverage.filter((c) => c[key] !== null);
    return `${due.filter((c) => c[key]).length} of ${due.length}`;
  };
  const cell = (v) => el("td", "", el("span", `pill ${v ? "ok" : v === false ? "no" : "later"}`, v ? "On file" : v === false ? "Missing" : "Not due"));
  const table = el("table", "",
    el("thead", "", el("tr", "", ...["Year", "Accounts", "Annual return"].map((t) => el("th", "", t)))),
    el("tbody", "", ...s.coverage.map((c) => el("tr", "", el("th", "", fyLabel(c.year)), cell(c.accounts), cell(c.annualReturn)))));
  return [
    el("dl", "stats two", stat("Accounts on file", count("accounts"), "years that were due"), stat("Annual returns on file", count("annualReturn"), "years that were due")),
    el("div", "chart", table),
    el("p", "legend", "Missing means not in this file. It may still exist on the MCA record."),
  ];
}

function tabs(panels, company) {
  const bar = el("div", "tabs"), boxes = [];
  bar.setAttribute("aria-orientation", "vertical");
  bar.setAttribute("role", "tablist");
  const select = (n) => [...bar.children].forEach((b, i) => {
    b.setAttribute("aria-selected", String(i === n));
    b.tabIndex = i === n ? 0 : -1;
    boxes[i].hidden = i !== n;
  });
  const choose = (n) => {
    select(n);
    window.scrollTo(0, 0);
    bar.children[n].scrollIntoView({ block: "nearest", inline: "nearest" });
    // Reset the road, let the browser draw it unlit, then animate it.
    const road = boxes[n].querySelector(".journey");
    if (road) {
      road.style.setProperty("--progress", 0);
      road.querySelectorAll("li").forEach((li) => li.classList.remove("lit"));
      setTimeout(updateRoad, 120);
    }
  };
  panels.forEach(([name, content, type], i) => {
    const title = i > 0 && el("header", "title", el("p", "company", company), el("h2", "", name));
    const button = el("button", "tab", icon(type), name), box = el("section", "panel", title, ...content);
    button.type = "button";
    button.id = `tab-${i}`; box.id = `panel-${i}`;
    button.setAttribute("role", "tab");
    button.setAttribute("aria-controls", box.id);
    box.setAttribute("role", "tabpanel");
    box.setAttribute("aria-labelledby", button.id);
    button.addEventListener("click", () => choose(i));
    button.addEventListener("keydown", (e) => {
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const n = (i + step + panels.length) % panels.length;
      choose(n);
      bar.children[n].focus();
    });
    bar.append(button);
    boxes.push(box);
  });
  select(0);
  const more = (dir, sign) => {
    const b = el("button", `more ${dir}`, sign > 0 ? "›" : "‹");
    b.type = "button";
    b.setAttribute("aria-label", `Show more menu items to the ${dir}`);
    b.addEventListener("click", () => bar.scrollBy({ left: sign * bar.clientWidth * 0.6, behavior: calm.matches ? "auto" : "smooth" }));
    return b;
  };
  const left = more("left", -1), right = more("right", 1);
  const update = () => {
    left.hidden = bar.scrollLeft <= 2;
    right.hidden = bar.scrollLeft >= bar.scrollWidth - bar.clientWidth - 2;
  };
  bar.addEventListener("scroll", update, { passive: true });
  new ResizeObserver(update).observe(bar);
  $("#nav").replaceChildren(bar, left, right);
  return boxes;
}

function dropdown(label, options) {
  const box = el("select", "", ...options.map(([value, text]) => {
    const o = el("option", "", text);
    o.value = value;
    return o;
  }));
  return { box, field: el("label", "field", el("span", "", label), box) };
}

function filingsPanel(s) {
  const types = [...new Set(s.years.flatMap((y) => y.events.map((e) => e.form)))];
  const order = dropdown("Order", [["new", "Newest first"], ["old", "Oldest first"]]);
  const type = dropdown("Type", [["", "All types"], ...types.map((t) => [t, t])]);
  const count = el("p", "sub"), list = el("ol", "timeline");
  count.setAttribute("aria-live", "polite");

  const draw = () => {
    const newest = order.box.value === "new", wanted = type.box.value;
    const years = newest ? [...s.years].reverse() : s.years;
    let shown = 0;
    list.replaceChildren();
    for (const y of years) {
      const events = y.events.filter((e) => !wanted || e.form === wanted);
      if (newest) events.reverse();
      const flags = wanted ? [] : s.issues.filter((i) => i.year === y.year && i.level === "check");
      if (wanted && !events.length) continue;
      shown += events.length;
      const a = !wanted || wanted === "Accounts" ? y.account : null;
      list.append(el("li", flags.length ? "warn" : "",
        el("h3", "", fyLabel(y.year)),
        el("div", "",
          a && el("p", "figures", `Sales ${money(a.revenue)} · ${a.profit < 0 ? "Loss" : "Profit"} ${money(Math.abs(a.profit))}`),
          ...events.map((r) => el("p", "event", el("span", "", describe(r)), el("small", "", `Filed ${niceDate(r.filed)} · ${r.id ?? "no ID"}`))),
          ...flags.map((i) => el("p", "flag", i.title)),
          !events.length && !flags.length && el("p", "event", "No filings in this data."))));
    }
    count.textContent = `Showing ${shown} of ${s.count} filings. Years run April to March.`;
  };
  order.box.addEventListener("change", draw);
  type.box.addEventListener("change", draw);
  draw();
  return [el("div", "filters", order.field, type.field), count, list];
}

function render(s) {
  document.title = `${s.company} | Company Story`;
  const root = $("#story");
  root.replaceChildren();
  const l = s.accounts.at(-1);
  const openLoan = s.loans.find((x) => !x.repaid);

  const header = el("header", "head",
    el("p", "company", s.company),
    el("h1", "", headline(s).replace(/ in \d{4}-\d{2}(?= to| *\.)/g, "").replace(/ (lakh|crore)/g, "\u00a0$1")),
    l && el("p", "lede", s.accounts.length > 1 ? `${fyLabel(s.accounts[0].year)} to ${fyLabel(l.year)}` : `Year ${fyLabel(l.year)}`),
    s.note && el("p", "disclaimer", String(s.note)));

  const c = changes(s);
  // Short change text; a star marks a comparison with a corrected figure.
  const brief = (x) => x && { up: x.up, text: x.text.replace(" (corrected)", "*") };
  const numbers = el("dl", "stats",
    kpi("money", "Sales", l ? money(l.revenue) : "–", "", brief(c.sales)),
    kpi("shares", l?.profit < 0 ? "Loss" : "Profit", l ? money(Math.abs(l.profit)) : "–", "", brief(c.profit), l?.profit < 0),
    kpi("margin", "Profit margin", l && l.revenue > 0 ? `${((l.profit / l.revenue) * 100).toFixed(1)}%` : "–", "", brief(c.margin), l?.profit < 0));
  const corrected = Object.values(c).some((x) => x?.text.includes("(corrected)"));
  const people = el("dl", "stats",
    kpi("director", "Shareholders", String(s.shareholders?.count ?? "–"), s.shareholders?.year ? `Return for ${s.shareholders.year}` : "No annual return"),
    kpi("formed", "Directors", String(s.directors.length || "–"), s.directors.join(", ") || "None on file"),
    kpi("loan", "Loans", !s.loans.length ? "None" : openLoan ? money(openLoan.amount_inr) : "Repaid", openLoan?.unconfirmed ? "Status unconfirmed" : openLoan ? `Open, ${openLoan.lender}` : "On file"));

  const filings = filingsPanel(s);

  const issues = [];
  if (!s.issues.length) issues.push(el("p", "sub", "Our checks found nothing to flag. This does not prove the data is correct."));
  for (const level of Object.keys(LEVELS)) {
    const group = s.issues.filter((i) => i.level === level);
    if (!group.length) continue;
    issues.push(el("h3", `group ${level}`, `${LEVELS[level]} (${group.length})`));
    for (const i of group)
      issues.push(el("details", `issue ${level}`, el("summary", "", i.title), el("p", "", i.found), el("p", "", el("strong", "", "What we did: "), i.did)));
  }

  const money_ = s.accounts.length
    ? [highlights(s), el("div", "charts",
        chart("Sales", "Total revenue each year", accountItems(s, "revenue"), true),
        chart("Profit or loss", "Red bars are losses", accountItems(s, "profit"), true)),
      el("p", "legend", "* unit corrected by us  † revised by the company. Small values are drawn taller so they can be seen, so compare the amounts, not the bar heights.")]
    : [el("p", "sub", "No readable accounts in this file.")];

  root.append(...tabs([
    ["Overview", overview(s, header, numbers, corrected), "overview"],
    ["Money", money_, "money"],
    ["Owners", [people, chart("Shareholders", "From annual returns", returnItems(s))], "director"],
    ["Missing data", missingPanel(s), "missing"],
    ["Problems", issues, "problems"],
    ["All filings", filings, "filings"],
  ], s.company));
  setTimeout(updateRoad, 350);
}

function showError(message) {
  const box = $("#error");
  box.textContent = message ? `${message} The story below has not changed.` : "";
  box.hidden = !message;
}

function load(text) {
  if (!text.trim()) throw new Error("That file is empty.");
  let data;
  try { data = JSON.parse(text); } catch { throw new Error("That file is not valid JSON."); }
  render(buildStory(data));
}

$("#file").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  showError("");
  try {
    if (file.size > MAX_BYTES) throw new Error("That file is over 2 MB, which is too large for this page.");
    load(await file.text());
    $("#reset").hidden = false;
    window.scrollTo(0, 0);
  } catch (err) { showError(err.message); }
});

async function loadSample() {
  showError("");
  $("#reset").hidden = true;
  try {
    const res = await fetch("filings.json");
    if (!res.ok) throw new Error();
    load(await res.text());
  } catch {
    $("#story").replaceChildren(el("p", "lede", "The sample filings could not be loaded. Reload the page, or open a filings file above."));
  }
}
$("#reset").addEventListener("click", loadSample);
loadSample();