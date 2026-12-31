// Daily robot for the internship site.
//
// For every listing in data/internships.js it opens the official page and records, in data/status.js:
//   link      "ok"      the page opened
//             "dead"    the page is gone (404 / 410, or the web address no longer exists)
//             "blocked" the site refused or ignored the robot (403, 429, 5xx, time-out) — never treated as dead
//   fails     how many checks in a row found the page dead (the site hides a listing at 2)
//   deadline  a closing date read from the page, only when it is written as a full date
//             right after words such as "last date", "deadline", "apply by", "open till"
//   closed    true when the page says applications or registration are closed
//
// The site (assets/js/app.js) reads data/status.js. This script never edits data/internships.js.
// Exit code is always 0 so a bad day on the internet never stops the site from publishing.

import { readFileSync, writeFileSync, appendFileSync, existsSync } from "node:fs";
import vm from "node:vm";

const DATA_FILE = process.env.DATA_FILE || "data/internships.js";
const STATUS_FILE = process.env.STATUS_FILE || "data/status.js";
const CONTROL_URL = process.env.CONTROL_URL || "https://github.com/";
const TIMEOUT_MS = Number(process.env.TIMEOUT_MS || 25000);
const HIDE_AFTER = 2;            // dead on this many checks in a row = hidden on the site
const MAX_DAYS_AHEAD = 400;      // ignore "deadlines" further away than this
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";

/* ------------------------------------------------------------------ reading the data files */

export function loadData(file) {
  const sandbox = { window: {} };
  vm.runInNewContext(readFileSync(file, "utf8"), sandbox, { filename: file });
  const w = sandbox.window;
  const listings = [...(w.TIEUPS || []), ...(w.INTERNSHIPS || [])]
    .filter((i) => i && i.id && /^https?:\/\//i.test(i.url || ""))
    .map((i) => ({ id: i.id, name: `${i.title} (${i.org})`, url: i.url, auto: i.auto !== false, deadline: i.deadline }));
  const links = [];
  for (const p of w.PORTALS || []) {
    if (p && Array.isArray(p.links)) {
      for (const l of p.links) if (/^https?:\/\//i.test(l.url || "")) links.push({ name: l.name, url: l.url });
    } else if (p && /^https?:\/\//i.test(p.url || "")) {
      links.push({ name: p.name, url: p.url });
    }
  }
  return { listings, links };
}

export function loadStatus(file) {
  if (!existsSync(file)) return { checked: "", items: {}, links: {} };
  try {
    const sandbox = { window: {} };
    vm.runInNewContext(readFileSync(file, "utf8"), sandbox, { filename: file });
    const s = sandbox.window.STATUS || {};
    return { checked: s.checked || "", items: s.items || {}, links: s.links || {} };
  } catch {
    return { checked: "", items: {}, links: {} };
  }
}

/* ------------------------------------------------------------------ reading a page */

export function htmlToText(html) {
  return String(html)
    .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;|&#xa0;/gi, " ")
    .replace(/&ndash;|&mdash;|&#8211;|&#8212;|&#x2013;|&#x2014;/gi, "-")
    .replace(/&amp;/gi, "&")
    .replace(/&#(\d+);/g, (m, n) => (Number(n) < 65536 ? String.fromCharCode(Number(n)) : " "))
    .replace(/&[a-z]+;/gi, " ")
    .replace(/[‒-―]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const MON = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";

function iso(y, m, d) {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1) return null;   // e.g. 31 June
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/* Every full date (with a 4-digit year) in the text, with its position. */
export function findDates(text) {
  const out = [];
  const add = (m, date) => { if (date) out.push({ start: m.index, end: m.index + m[0].length, date }); };
  let m;
  const a = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?[\\s\\-.,]{0,3}${MON}\\.?[\\s\\-.,']{0,3}(20\\d{2})\\b`, "gi");
  while ((m = a.exec(text))) add(m, iso(+m[3], MONTHS[m[2].slice(0, 3).toLowerCase()], +m[1]));
  const b = new RegExp(`\\b${MON}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(20\\d{2})\\b`, "gi");
  while ((m = b.exec(text))) add(m, iso(+m[3], MONTHS[m[1].slice(0, 3).toLowerCase()], +m[2]));
  const c = /\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](20\d{2})\b/g;      // Indian order: day, month, year
  while ((m = c.exec(text))) add(m, +m[2] > 12 && +m[1] <= 12 ? iso(+m[3], +m[1], +m[2]) : iso(+m[3], +m[2], +m[1]));
  const d = /\b(20\d{2})-(\d{2})-(\d{2})\b/g;
  while ((m = d.exec(text))) add(m, iso(+m[1], +m[2], +m[3]));
  return out.sort((x, y) => x.start - y.start);
}

const STRONG = /\b(last\s+dates?|closing\s+date|due\s+date|deadline|apply\s+(?:by|before|on\s+or\s+before)|applications?\s+(?:close[sd]?|closing|due|(?:are\s+|is\s+)?(?:open|accepted|invited)\s+(?:till|until|up\s?to))|registrations?\s+(?:close[sd]?|closing|(?:are\s+|is\s+)?open\s+(?:till|until|up\s?to))|closes\s+on|on\s+or\s+before|not\s+later\s+than|latest\s+by|extended\s+(?:up\s?to|till|until|to))\b/gi;
const WEAK = /\b(till|until|up\s?to)\b/gi;
const APPLY_WORDS = /(appl|regist|submi|accept|enrol|open)/i;

/* A closing date, or null. Only dates written straight after deadline words count. */
export function findDeadline(text, todayIso) {
  const dates = findDates(text);
  if (!dates.length) return null;
  const limit = new Date(Date.parse(todayIso) + MAX_DAYS_AHEAD * 86400000).toISOString().slice(0, 10);
  const found = [];
  const consider = (keyStart, keyEnd, window) => {
    const after = dates.filter((d) => d.start >= keyEnd && d.start - keyEnd <= window);
    if (!after.length) return;
    let pick = after[0];
    const next = dates[dates.indexOf(pick) + 1];
    // "16 March 2026 to 31 March 2026": the second date is the closing one
    if (next && next.start - pick.end <= 12 && /\b(to|till|until)\b|-/i.test(text.slice(pick.end, next.start))) pick = next;
    found.push({ date: pick.date, evidence: text.slice(Math.max(0, keyStart - 30), Math.min(text.length, pick.end + 20)).trim() });
  };
  let m;
  STRONG.lastIndex = 0;
  while ((m = STRONG.exec(text))) consider(m.index, m.index + m[0].length, 90);
  WEAK.lastIndex = 0;
  while ((m = WEAK.exec(text))) {
    if (APPLY_WORDS.test(text.slice(Math.max(0, m.index - 60), m.index))) consider(m.index, m.index + m[0].length, 15);
  }
  const upcoming = found.filter((f) => f.date >= todayIso && f.date <= limit).sort((x, y) => (x.date < y.date ? -1 : 1));
  return upcoming[0] || null;
}

const CLOSED = /\b(?:registrations?|applications?|admissions?|(?:application|registration)\s+(?:window|portal|form|process)|portal|call(?:\s+for\s+applications)?)\s+(?:(?:is|are|has\s+been|have\s+been|has|have)\s+)?(?:now\s+|currently\s+)?closed\b|\b(?:no\s+longer|not)\s+accepting\s+applications\b/gi;
const NOT_ABOUT_STUDENTS = /(organi[sz]ation|mentor|employer|compan|vendor|tender|recruiter)/i;

/* The sentence that says applications are closed, or null. */
export function findClosed(text) {
  let m;
  CLOSED.lastIndex = 0;
  while ((m = CLOSED.exec(text))) {
    if (NOT_ABOUT_STUDENTS.test(text.slice(Math.max(0, m.index - 40), m.index))) continue;
    return text.slice(Math.max(0, m.index - 30), Math.min(text.length, m.index + m[0].length + 30)).trim();
  }
  return null;
}

/* ------------------------------------------------------------------ visiting a page */

export function classify(status, error) {
  if (error) {
    if (error.name === "TimeoutError" || error.name === "AbortError") return { level: "blocked", detail: "timed out" };
    const code = String(error.cause?.code || error.code || error.name || "");
    if (code === "ENOTFOUND") return { level: "dead", detail: "address not found" };
    return { level: "blocked", detail: `no response (${code || "network error"})` };
  }
  if (status >= 200 && status < 400) return { level: "ok", detail: String(status) };
  if (status === 404 || status === 410) return { level: "dead", detail: `HTTP ${status}` };
  return { level: "blocked", detail: `HTTP ${status}` };
}

async function get(url) {
  return fetch(url, {
    redirect: "follow",
    headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml,*/*;q=0.8", "accept-language": "en-IN,en;q=0.9" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

export async function visit(url, wantText) {
  try {
    let res = await get(url);
    if (res.status === 404 || res.status === 410) {
      await new Promise((r) => setTimeout(r, 1500));      // one retry: some servers answer the first robot visit wrongly
      res = await get(url);
    }
    const result = classify(res.status);
    if (result.level === "ok" && wantText && /text\/|html|xml/i.test(res.headers.get("content-type") || "")) {
      result.text = htmlToText((await res.text()).slice(0, 2_000_000));
    }
    return result;
  } catch (error) {
    return classify(0, error);
  }
}

async function inBatches(list, size, fn) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(...(await Promise.all(list.slice(i, i + size).map(fn))));
  return out;
}

/* ------------------------------------------------------------------ main */

function todayInIndia() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });   // YYYY-MM-DD
}

function handTypedDates(deadline) {
  return (Array.isArray(deadline) ? deadline : [deadline]).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || "")));
}

async function main() {
  const today = process.env.TODAY || todayInIndia();
  const { listings, links } = loadData(DATA_FILE);
  const prev = loadStatus(STATUS_FILE);
  const say = (md) => { if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, md); console.log(md); };
  const output = (line) => { if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, line + "\n"); };

  // If the robot itself has no internet, keep yesterday's results instead of marking everything dead.
  const control = await visit(CONTROL_URL, false);
  if (control.level !== "ok") {
    say("The robot could not reach the internet on this run. Yesterday's results were kept.\n");
    output("newly_dead=0");
    return;
  }

  const newlyDead = [];
  const step = (old, r) => (r.level === "dead" ? (old?.fails || 0) + 1 : r.level === "ok" ? 0 : old?.fails || 0);

  // Visit everything first. If a large share looks dead at once, the fault is almost certainly
  // the network on GitHub's side, not forty organisations on the same morning: count none of them.
  const visited = new Map();
  await inBatches([...listings, ...links], 4, async (l) => visited.set(l.url + "|" + (l.id || ""), await visit(l.url, !!l.id && l.auto)));
  const total = visited.size;
  const deadNow = [...visited.values()].filter((r) => r.level === "dead").length;
  const suspect = deadNow > Math.max(4, total * 0.4);
  if (suspect) {
    for (const r of visited.values()) if (r.level === "dead") { r.level = "blocked"; r.detail = "not counted: too many links failed at once"; }
    say(`**${deadNow} of ${total} links looked dead on this run.** That points to a network problem, so none of them was counted.\n\n`);
  }
  const visitOf = (l) => visited.get(l.url + "|" + (l.id || ""));

  const items = {};
  const rows = await inBatches(listings, 4, async (l) => {
    const r = visitOf(l);
    const old = prev.items[l.id] || {};
    const item = { link: r.level, fails: step(old, r), detail: r.detail };
    if (r.level === "ok" && l.auto && r.text) {
      const dl = findDeadline(r.text, today);
      const closed = findClosed(r.text);
      if (dl) { item.deadline = dl.date; item.deadlineEvidence = dl.evidence.slice(0, 200); }
      if (closed) { item.closed = true; item.closedEvidence = closed.slice(0, 200); }
    } else if (r.level === "blocked" && l.auto) {
      // Could not read the page today: keep what was read before, if it is still in the future.
      if (old.deadline && old.deadline >= today) { item.deadline = old.deadline; item.deadlineEvidence = old.deadlineEvidence; }
      if (old.closed) { item.closed = true; item.closedEvidence = old.closedEvidence; }
    }
    if (item.fails === HIDE_AFTER && (old.fails || 0) < HIDE_AFTER) newlyDead.push(l);
    items[l.id] = item;
    return { l, item };
  });

  const linkStatus = {};
  const linkRows = await inBatches(links, 4, async (l) => {
    const r = visitOf(l);
    const old = prev.links[l.url] || {};
    const item = { link: r.level, fails: step(old, r), detail: r.detail };
    if (item.fails === HIDE_AFTER && (old.fails || 0) < HIDE_AFTER) newlyDead.push(l);
    linkStatus[l.url] = item;
    return { l, item };
  });

  const status = { checked: today, hideAfter: HIDE_AFTER, items, links: linkStatus };
  writeFileSync(
    STATUS_FILE,
    "/* Written by the daily robot (.github/scripts/auto-update.mjs). Do not edit by hand:\n" +
    "   it is replaced on every run. To switch the robot's effects off, see SITE.auto in internships.js. */\n" +
    "window.STATUS = " + JSON.stringify(status, null, 1) + ";\n"
  );

  /* ---------- report ---------- */
  const esc = (s) => String(s || "").replace(/\|/g, "/").replace(/\s+/g, " ");
  const all = [...rows, ...linkRows];
  const hidden = all.filter((x) => x.item.fails >= HIDE_AFTER);
  const deadOnce = all.filter((x) => x.item.link === "dead" && x.item.fails < HIDE_AFTER);
  const blocked = all.filter((x) => x.item.link === "blocked");
  const dated = rows.filter((x) => x.item.deadline);
  const differ = dated.filter((x) => { const h = handTypedDates(x.l.deadline).filter((d) => d >= today); return h.length && !h.includes(x.item.deadline); });
  const closed = rows.filter((x) => x.item.closed);

  let md = `## Daily check, ${today}\n\n`;
  md += `${all.length} links checked: ${all.filter((x) => x.item.link === "ok").length} opened, ${blocked.length} could not be read, ${all.filter((x) => x.item.link === "dead").length} gone.\n\n`;
  if (hidden.length) md += `### Hidden on the site because the page is gone (${hidden.length})\nFix or remove these in \`data/internships.js\`. They come back by themselves if the page returns.\n\n| Listing | Link | Result |\n| --- | --- | --- |\n${hidden.map((x) => `| ${esc(x.l.name)} | ${x.l.url} | ${x.item.detail}, ${x.item.fails} checks in a row |`).join("\n")}\n\n`;
  if (deadOnce.length) md += `### Gone on this check only (${deadOnce.length})\nStill shown. Hidden if the next check fails too.\n\n${deadOnce.map((x) => `- ${esc(x.l.name)}: ${x.l.url} (${x.item.detail})`).join("\n")}\n\n`;
  if (dated.length) md += `### Closing dates read from official pages (${dated.length})\n\n| Listing | Date | Words on the page |\n| --- | --- | --- |\n${dated.map((x) => `| ${esc(x.l.name)} | ${x.item.deadline} | ${esc(x.item.deadlineEvidence)} |`).join("\n")}\n\n`;
  if (differ.length) md += `### Date on the page differs from the date typed in the data file (${differ.length})\nThe site shows the typed date. Check these and correct the data file if the page is right.\n\n${differ.map((x) => `- ${esc(x.l.name)}: typed ${handTypedDates(x.l.deadline).join(", ")}; page says ${x.item.deadline}`).join("\n")}\n\n`;
  if (closed.length) md += `### Pages that say applications are closed (${closed.length})\n\n${closed.map((x) => `- ${esc(x.l.name)}: "${esc(x.item.closedEvidence)}"`).join("\n")}\n\n`;
  if (blocked.length) md += `### Could not be read by the robot (${blocked.length})\nThese sites refuse or ignore automated visits. Nothing is hidden for this reason; open them by hand now and then.\n\n${blocked.map((x) => `- ${esc(x.l.name)}: ${x.item.detail}`).join("\n")}\n\n`;
  say(md);

  if (newlyDead.length) {
    writeFileSync("link-report.md", `These links were gone on ${HIDE_AFTER} checks in a row and are now hidden on the site.\nFix or remove them in \`data/internships.js\`.\n\n${newlyDead.map((l) => `- ${esc(l.name)}: ${l.url}`).join("\n")}\n`);
  }
  output(`newly_dead=${newlyDead.length}`);
}

if (process.argv[1] && process.argv[1].endsWith("auto-update.mjs")) await main();
