/* "Check a link" — looks for warning signs in an internship link, entirely in the browser.
   It reads the official sites already listed in data/internships.js, plus window.TRUSTED_SITES.
   It never opens the link and sends nothing anywhere. */
(function () {
  "use strict";

  var form = document.getElementById("checkForm");
  if (!form) return;
  var input = document.getElementById("checkUrl");
  var out = document.getElementById("checkResult");

  /* Endings that only government, academic or research bodies in India can register. */
  var OFFICIAL_ENDINGS = [
    { end: "gov.in", label: "an Indian government website (.gov.in)" },
    { end: "nic.in", label: "an Indian government website (.nic.in)" },
    { end: "ac.in", label: "an Indian academic institution (.ac.in)" },
    { end: "edu.in", label: "an Indian academic institution (.edu.in)" },
    { end: "res.in", label: "an Indian research institution (.res.in)" },
    { end: "ernet.in", label: "an Indian academic network address (.ernet.in)" },
    { end: "mil.in", label: "an Indian defence website (.mil.in)" }
  ];

  /* Second-level endings, so "isro.gov.in" counts as one site and "abc.co.in" as another. */
  var TWO_PART = ["gov.in", "nic.in", "ac.in", "edu.in", "res.in", "ernet.in", "mil.in", "co.in", "org.in", "net.in",
    "firm.in", "gen.in", "ind.in", "co.uk", "ac.uk", "org.uk", "com.au", "co.jp", "com.sg"];

  /* Sites where anyone can make a page: trusted only for the exact page listed, never the whole site. */
  var SHARED_HOSTS = ["github.com", "github.io", "google.com", "forms.gle", "sites.google.com", "linkedin.com",
    "medium.com", "notion.site", "wordpress.com", "blogspot.com"];

  var SHORTENERS = ["bit.ly", "tinyurl.com", "t.co", "goo.gl", "cutt.ly", "rb.gy", "is.gd", "shorturl.at", "tiny.cc",
    "rebrand.ly", "s.id", "ow.ly", "buff.ly", "lnkd.in", "shorte.st", "adf.ly", "bitly.com", "v.gd", "t.ly"];
  var CHAT = ["t.me", "telegram.me", "telegram.org", "chat.whatsapp.com", "wa.me", "whatsapp.com", "discord.gg"];
  var FREE_BUILDERS = ["blogspot.com", "wixsite.com", "weebly.com", "wordpress.com", "sites.google.com", "netlify.app",
    "vercel.app", "000webhostapp.com", "godaddysites.com", "webnode.page", "mystrikingly.com", "carrd.co",
    "jimdosite.com", "site123.me", "glitch.me", "web.app", "firebaseapp.com", "pages.dev", "framer.website"];
  var RISKY_ENDINGS = ["xyz", "top", "club", "online", "site", "live", "icu", "buzz", "click", "rest", "shop", "work",
    "loan", "win", "bid", "gq", "tk", "ml", "cf", "ga", "cyou", "sbs", "cfd", "monster", "fun"];
  var MONEY_WORDS = /(registration[-_ ]?fee|pay(ment)?|upi|fee|deposit|refundable|guarantee|confirm[-_ ]?seat|processing[-_ ]?charge)/i;

  /* Names that scammers copy, and the sites that really belong to them. */
  var BRANDS = [
    { word: "isro", name: "ISRO", sites: ["isro.gov.in"] },
    { word: "drdo", name: "DRDO", sites: ["drdo.gov.in"] },
    { word: "aicte", name: "AICTE", sites: ["aicte-india.org", "aicte.gov.in"] },
    { word: "nptel", name: "NPTEL", sites: ["nptel.ac.in"] },
    { word: "bsnl", name: "BSNL", sites: ["bsnl.co.in", "bsnl.in"] },
    { word: "pminternship", name: "the PM Internship Scheme", sites: ["mca.gov.in"] },
    { word: "iirs", name: "IIRS", sites: ["iirs.gov.in"] },
    { word: "cdac", name: "C-DAC", sites: ["cdac.in"] },
    { word: "nielit", name: "NIELIT", sites: ["nielit.gov.in"] },
    { word: "barc", name: "BARC", sites: ["barc.gov.in"] },
    { word: "bel-india", name: "BEL", sites: ["bel-india.in"] },
    { word: "qualcomm", name: "Qualcomm", sites: ["qualcomm.com"] },
    { word: "bosch", name: "Bosch", sites: ["bosch.in", "bosch.com"] },
    { word: "nokia", name: "Nokia", sites: ["nokia.com"] },
    { word: "intel", name: "Intel", sites: ["intel.com", "intel.in"] },
    { word: "microsoft", name: "Microsoft", sites: ["microsoft.com"] },
    { word: "google", name: "Google", sites: ["google.com", "withgoogle.com"] },
    { word: "amazon", name: "Amazon", sites: ["amazon.jobs", "amazon.com", "amazon.in"] },
    { word: "infosys", name: "Infosys", sites: ["infosys.com"] },
    { word: "wipro", name: "Wipro", sites: ["wipro.com"] },
    { word: "tcs", name: "TCS", sites: ["tcs.com", "tcsion.com"] },
    { word: "synopsys", name: "Synopsys", sites: ["synopsys.com"] },
    { word: "mathworks", name: "MathWorks", sites: ["mathworks.com"] },
    { word: "internshala", name: "Internshala", sites: ["internshala.com"] },
    { word: "iit", name: "an IIT", sites: [], academic: true },
    { word: "nit", name: "an NIT", sites: [], academic: true }
  ];

  function site(host) {
    var parts = host.split(".");
    if (parts.length >= 3 && TWO_PART.indexOf(parts.slice(-2).join(".")) >= 0) return parts.slice(-3).join(".");
    return parts.slice(-2).join(".");
  }
  function endsWith(host, end) { return host === end || host.slice(-(end.length + 1)) === "." + end; }
  function inList(host, list) { return list.some(function (d) { return endsWith(host, d); }); }

  /* Official sites the department has listed: whole sites, or exact page prefixes on shared hosts. */
  var trusted = { sites: {}, prefixes: [] };
  function addTrusted(url, label) {
    var u;
    try { u = new URL(url); } catch (e) { return; }
    var host = u.hostname.replace(/^www\./, "").toLowerCase();
    if (inList(host, SHARED_HOSTS)) {
      var first = u.pathname.split("/").filter(Boolean)[0];
      if (first) trusted.prefixes.push({ prefix: host + "/" + first.toLowerCase(), label: label });
      return;
    }
    var s = site(host);
    if (!trusted.sites[s]) trusted.sites[s] = label;
  }
  (window.TIEUPS || []).forEach(function (i) { addTrusted(i.url, i.org); });
  (window.INTERNSHIPS || []).forEach(function (i) { addTrusted(i.url, i.org); });
  (window.PORTALS || []).forEach(function (g) {
    (g.links || []).forEach(function (l) { addTrusted(l.url, l.name); });
    if (g.url) addTrusted(g.url, g.name);
  });
  (window.TRUSTED_SITES || []).forEach(function (t) {
    if (typeof t === "string") addTrusted(/^https?:/.test(t) ? t : "https://" + t, t);
    else if (t && t.url) addTrusted(t.url, t.name || t.url);
  });

  function check(raw) {
    var text = String(raw || "").trim();
    var findings = [];
    var add = function (level, msg) { findings.push({ level: level, msg: msg }); };
    if (!text) return null;
    if (/\s/.test(text) && !/^https?:\/\//i.test(text)) return { error: "Paste a single web link, for example https://www.isro.gov.in" };
    var hadScheme = /^[a-z][a-z0-9+.-]*:/i.test(text);
    if (/^(mailto|tel|javascript|data|file):/i.test(text)) return { error: "That is not a web page link. Paste a link that starts with https://" };
    var u;
    try { u = new URL(hadScheme ? text : "https://" + text); } catch (e) { return { error: "This does not look like a web link. Check that you copied all of it." }; }
    if (!/^https?:$/.test(u.protocol)) return { error: "That is not a web page link. Paste a link that starts with https://" };

    var host = u.hostname.toLowerCase().replace(/\.$/, "");
    var bare = host.replace(/^www\./, "");
    var s = site(bare);
    var full = bare + u.pathname.toLowerCase();
    var tld = bare.split(".").pop();
    var known = trusted.sites[s];
    var knownPage = trusted.prefixes.filter(function (p) { return full.indexOf(p.prefix) === 0; })[0];
    var official = OFFICIAL_ENDINGS.filter(function (o) { return endsWith(bare, o.end); })[0];

    /* Danger signs */
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(bare) || bare.indexOf(":") >= 0) add("bad", "The address is a bare number instead of a name. Real organisations do not do this.");
    if (inList(bare, CHAT)) add("bad", "This is a Telegram or WhatsApp link. Real internships are never offered only through chat groups.");
    if (u.username || u.password || /@/.test(text.split("?")[0].replace(/^[a-z]+:\/\//i, "").split("/")[0])) add("bad", "The link has an @ sign before the site name, a trick that hides the real address.");
    if (!known && !knownPage && !official) {
      BRANDS.forEach(function (b) {
        var hit = b.word.length <= 3
          ? new RegExp("(^|[.-])" + b.word + "([.-]|$)").test(bare.split(".").slice(0, -1).join("."))
          : bare.indexOf(b.word) >= 0;
        if (!hit) return;
        if (b.academic) add("bad", "The address uses the name of " + b.name + ", but every IIT and NIT website ends in .ac.in. This one does not.");
        else if (!inList(bare, b.sites)) add("bad", "The address uses the name " + b.name + ", but " + b.name + "'s real website is " + b.sites.join(" or ") + ". This is a different site.");
      });
    }
    if (!official && /(^|[.-])(gov|nic|ac|edu|res)[.-]in([.-]|$)|(^|[.-])gov[.-]/.test(bare)) add("bad", "The address contains \"gov\" or \".ac.in\" but does not end with it. Real government and college addresses end with .gov.in, .nic.in or .ac.in.");
    if (/xn--/.test(bare)) add("bad", "The address uses look-alike letters from other alphabets, a common trick to copy a real name.");

    /* Caution signs */
    if (u.protocol === "http:") add("warn", "The link is not secure (it starts with http:// and has no lock). Do not type passwords or personal details there.");
    if (inList(bare, SHORTENERS)) add("warn", "This is a short link, which hides where it really goes. Ask for the full address, or open it and paste the address it lands on.");
    if (inList(bare, FREE_BUILDERS) && !knownPage) add("warn", "The page is made with a free website builder. Real organisations use their own website.");
    if ((endsWith(bare, "google.com") && /^\/forms/.test(u.pathname)) || endsWith(bare, "forms.gle")) {
      if (!knownPage) add("warn", "This is a Google Form. Real colleges and companies use them too, but trust one only if the organisation's own website links to it.");
    }
    if (RISKY_ENDINGS.indexOf(tld) >= 0 && !known) add("warn", "The address ends in ." + tld + ", an ending that is cheap and often used by scam sites.");
    if (MONEY_WORDS.test(decodeURIComponent(u.pathname + u.search))) add("warn", "The link mentions payment or fees. Government internships never charge a fee, and a genuine company never asks you to pay to confirm a seat.");
    var label = bare.split(".").slice(0, -1).join(".");
    if ((label.match(/-/g) || []).length >= 3 || /\d{4,}/.test(label)) add("warn", "The site name has many hyphens or numbers, which is unusual for an established organisation.");

    /* Good signs */
    if (knownPage) add("good", "This page is on the list of official pages checked by the department (" + knownPage.label + ").");
    else if (known) add("good", "This is the official website of " + known + ", which is listed on this site.");
    else if (official) add("good", "This is " + official.label + ". Only government or academic bodies can get these addresses.");
    if (u.protocol === "https:") add("good", "The connection is secure (https).");

    var bad = findings.some(function (f) { return f.level === "bad"; });
    var warn = findings.some(function (f) { return f.level === "warn"; });
    var verdict;
    if (bad) verdict = { level: "bad", title: "Danger signs found", text: "Do not apply, share documents or pay anything through this link. Show it to the Internship Coordinator first." };
    else if (warn) verdict = { level: "warn", title: "Be careful", text: "Some things about this link are unusual. Confirm it on the organisation's official website before you apply." };
    else if (known || knownPage || official) verdict = { level: "good", title: "Official website", text: "No warning signs found. Still check the details on the page and never pay to get an internship." };
    else verdict = { level: "unknown", title: "No warning signs found, but not on our list", text: "This site is not one the department has checked. Search for the organisation's official website yourself and make sure the offer appears there." };
    return { host: bare, verdict: verdict, findings: findings };
  }

  var ICON = { good: "\u2713", warn: "!", bad: "\u2715", unknown: "?" };

  function show(result) {
    out.textContent = "";
    if (!result) { out.hidden = true; return; }
    out.hidden = false;
    if (result.error) {
      out.className = "check-result is-unknown";
      var p = document.createElement("p");
      p.className = "check-title";
      p.textContent = result.error;
      out.appendChild(p);
      return;
    }
    out.className = "check-result is-" + result.verdict.level;
    var head = document.createElement("div");
    head.className = "check-head";
    var badge = document.createElement("span");
    badge.className = "check-badge";
    badge.setAttribute("aria-hidden", "true");
    badge.textContent = ICON[result.verdict.level];
    var words = document.createElement("div");
    var title = document.createElement("p");
    title.className = "check-title";
    title.textContent = result.verdict.title;
    var site = document.createElement("p");
    site.className = "check-site";
    site.textContent = result.host;
    words.appendChild(title);
    words.appendChild(site);
    head.appendChild(badge);
    head.appendChild(words);
    out.appendChild(head);
    var advice = document.createElement("p");
    advice.className = "check-advice";
    advice.textContent = result.verdict.text;
    out.appendChild(advice);
    var ul = document.createElement("ul");
    ul.className = "check-list";
    var order = { bad: 0, warn: 1, good: 2 };
    result.findings.slice().sort(function (a, b) { return order[a.level] - order[b.level]; }).forEach(function (f) {
      var li = document.createElement("li");
      li.className = "is-" + f.level;
      li.textContent = f.msg;
      ul.appendChild(li);
    });
    if (ul.children.length) out.appendChild(ul);
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    show(check(input.value));
  });
  input.addEventListener("input", function () { if (!input.value.trim()) show(null); });

  window.checkInternshipLink = check;   /* used by the tests */
})();
