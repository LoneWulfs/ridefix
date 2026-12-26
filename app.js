"use strict";

const state = {
  bikes: [], symptoms: [], causes: [], codes: null,
  byId: {}, bikeById: {}, causeById: {},
  selectedBike: null,
  dx: new Set(),            // selected symptom ids for multi-symptom diagnosis
  feedback: {},             // causeId -> "up" | "down"
  codesBrand: null,         // brand chosen on the Codes page
  wiz: { step: 1, cats: new Set() },   // guided-questionnaire progress
};
const app = document.getElementById("app");

const WEIGHT = { high: 3, medium: 2, low: 1 };

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => (
  { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
));
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Colloquial + Hinglish phrases layered on top of each symptom's own keywords,
// so a rider can describe the problem naturally. Kept honest: this is an
// on-device keyword match, not a chatbot.
const NL_SYNONYMS = {
  "wont-start": ["start nahi", "start nahi hoti", "chalu nahi", "chaalu nahi", "chaloo nahi", "band ho gayi", "bike band", "nahi chalti", "won't start", "wont start", "not starting", "starting problem", "crank nahi"],
  "self-start-weak": ["self nahi", "self weak", "self slow", "button se nahi", "crank slow", "starter slow", "sirf click"],
  "wont-idle-cold": ["subah", "morning", "thand", "sardi", "cold me", "first start"],
  "starts-hard-hot": ["garam hone par", "garam hokar", "after riding", "heat soak", "re start"],
  "battery-drains": ["battery down", "battery dead", "battery baith", "battery khatam", "battery discharge", "battery jaldi"],
  "starts-then-dies": ["band ho jati", "band ho jaati", "ruk jati", "stall ho", "idle nahi", "chalu hokar band"],
  "low-mileage": ["average kam", "mileage kam", "mileage gir", "mileage drop", "petrol zyada", "fuel zyada", "kam average"],
  "chain-noise": ["chain awaaz", "chain noise", "khat khat", "chain dheeli", "chain loose", "chain se awaaz"],
  "clutch-gears": ["gear nahi", "gear hard", "gear change nahi", "clutch slip", "clutch pakad", "gear change"],
  "brakes-weak": ["brake kam", "brake fail", "brake soft", "brake nahi lagti", "brake awaaz", "brake loose"],
  "overheating": ["garam ho jata", "engine garam", "zyada garam", "heat", "temperature zyada"],
  "vibration": ["kampan", "hilti", "vibrate", "handle hilta"],
  "puncture": ["punchar", "tyre flat", "hawa nikal", "tyre pankcher", "tube pankcher"],
  "smoke": ["dhuan", "dhuaan", "white smoke", "kala dhuan"],
  "lights-electrical": ["light kam", "headlight dim", "light flicker", "light jhilmil", "light ki problem"],
  "pickup-loss": ["pickup kam", "pickup nahi", "power kam", "power nahi", "slow pickup", "dam nahi"],
  "misfire-jerky": ["jhatka", "jhatke", "hichki", "misfire", "jerk marti"],
  "engine-knocking": ["engine khat khat", "knock", "tappet awaaz", "engine awaaz", "ping"],
  "fuel-smell-leak": ["petrol smell", "petrol ki smell", "petrol leak", "fuel leak", "petrol leak", "leak ho rahi", "petrol gir"],
  "fi-light-on": ["engine light", "fi light", "check engine", "warning light", "yellow light", "error light"],
  "horn-not-working": ["horn nahi", "horn band", "horn not", "horn kaam nahi"],
  "indicators-not-working": ["indicator nahi", "indicator band", "blinker", "turn signal nahi"],
  "speedo-not-working": ["speedo", "meter nahi", "meter band", "odometer nahi", "console dead"],
  "pulls-to-side": ["side kheechti", "ek side", "pull karti", "alignment", "steering kheech"],
  "wheel-bearing-noise": ["humming", "bearing awaaz", "wheel noise", "pahiya awaaz"],
  "suspension-issue": ["suspension", "fork oil", "bouncy", "shocker", "shock leak", "suspension soft"],
  "ev-wont-turn-on": ["scooter on nahi", "power on nahi", "dash off", "chalu nahi hoti", "no power"],
  "ev-range-drop": ["range kam", "range drop", "charge jaldi", "range gir", "battery jaldi khatam"],
  "ev-wont-charge": ["charge nahi ho", "charging nahi", "not charging", "charge nahi ho rahi"],
  "ev-slow-charge": ["slow charge", "charging slow", "charge dheere", "der lagti"],
  "ev-power-cut": ["power cut", "riding me band", "limp mode", "chalte chalte band"],
  "ev-error-display": ["error code", "error display", "warning display", "fault code"],
  "ev-overheat": ["battery garam", "motor garam", "scooter garam"],
};

// On-device natural-language symptom matcher. Returns ranked {id, score, n}.
function analyzeText(text) {
  const t = " " + text.toLowerCase().replace(/[^a-z0-9'\s]/g, " ").replace(/\s+/g, " ").trim() + " ";
  // Only consider EV symptoms when the text (or the chosen bike) actually signals an EV,
  // so a shared word like "battery" doesn't pull in EV faults on a petrol bike.
  const evCtx = bikePowertrain() === "ev" ||
    /\b(ev|electric|scooter|charge|charging|charger|motor|range|kwh|ola|ather|chetak|iqube|vida)\b/.test(t);
  const results = [];
  for (const s of visibleSymptoms()) {
    if (s.power === "ev" && !evCtx) continue;
    const terms = [...(s.keywords || []), ...(NL_SYNONYMS[s.id] || [])];
    let score = 0;
    const hits = new Set();
    for (let term of terms) {
      term = term.toLowerCase().trim();
      if (!term || hits.has(term)) continue;
      let found, weight;
      if (term.includes(" ")) {
        found = t.includes(" " + term + " ") || t.includes(" " + term) || t.includes(term + " ");
        weight = 1 + term.split(" ").length * 0.5; // reward specific phrases
      } else {
        found = new RegExp("\\b" + escapeRe(term) + "\\b").test(t);
        weight = 1;
      }
      if (found) { score += weight; hits.add(term); }
    }
    if (score > 0) results.push({ id: s.id, score, n: hits.size });
  }
  results.sort((a, b) => b.score - a.score || b.n - a.n);
  return results;
}

async function loadData() {
  const [bikes, symptoms, causes, codes] = await Promise.all([
    fetch("data/bikes.json").then((r) => r.json()),
    fetch("data/symptoms.json").then((r) => r.json()),
    fetch("data/causes.json").then((r) => r.json()),
    fetch("data/codes.json").then((r) => r.json()),
  ]);
  state.bikes = bikes;
  state.symptoms = symptoms;
  state.causes = causes;
  state.codes = codes;
  symptoms.forEach((s) => { state.byId[s.id] = s; });
  bikes.forEach((b) => { state.bikeById[b.id] = b; });
  causes.forEach((c) => { state.causeById[c.id] = c; });

  const saved = localStorage.getItem("ridefix.bike");
  if (saved && state.bikeById[saved]) state.selectedBike = saved;
  try { state.feedback = JSON.parse(localStorage.getItem("ridefix.feedback") || "{}"); } catch { state.feedback = {}; }
}

function setBike(id) {
  state.selectedBike = id || null;
  state.codesBrand = null; // a bike choice resets the Codes-page brand override
  if (id) localStorage.setItem("ridefix.bike", id);
  else localStorage.removeItem("ridefix.bike");
  render();
}

function bikeName() {
  const b = state.selectedBike ? state.bikeById[state.selectedBike] : null;
  return b && b.id !== "generic" ? b.name : "";
}

function bikePowertrain() {
  const b = state.selectedBike ? state.bikeById[state.selectedBike] : null;
  return b ? (b.powertrain || "ice") : null;
}

function symVisible(s) {
  if (!s) return false;
  const p = bikePowertrain();
  if (!p || p === "all") return true;
  const sp = s.power || "both";
  return sp === "both" || sp === p;
}

function visibleSymptoms() { return state.symptoms.filter(symVisible); }

// ---------- live search links (never fabricated: they open a fresh search) ----------

function ytURL(cause) {
  const q = [bikeName(), cause.video].filter(Boolean).join(" ") + (bikeName() ? "" : " motorcycle");
  return "https://www.youtube.com/results?search_query=" + encodeURIComponent(q.trim());
}
function webURL(cause) {
  const q = [bikeName(), cause.video].filter(Boolean).join(" ") + (bikeName() ? "" : " motorcycle") + " how to fix";
  return "https://www.google.com/search?q=" + encodeURIComponent(q.trim());
}
function buyURL(c) {
  const q = c.buy || (c.part ? c.part + " motorcycle" : "motorcycle spare part");
  return "https://www.amazon.in/s?k=" + encodeURIComponent(q);
}

const PART_ICONS = [
  [/charge port|charger|mains/i, "🔌"], [/batter|charg/i, "🔋"], [/spark|ignition/i, "⚡"],
  [/air filter/i, "🌬️"], [/chain|sprocket/i, "⛓️"], [/clutch/i, "⚙️"], [/brake/i, "🛑"],
  [/tyre|wheel|rim/i, "🛞"], [/oil/i, "🛢️"], [/fuel|injector|mixture|carburettor/i, "⛽"],
  [/coolant|radiator|thermal|cooling|heat/i, "🌡️"],
  [/wiring|fuse|relay|switch|horn|indicator|instrument|electronic|controller|bms|firmware|aux/i, "🔌"],
  [/starter/i, "🔘"], [/suspension/i, "🪛"], [/steering|frame/i, "🧭"], [/battery|traction/i, "🔋"],
];
function iconFor(part) {
  if (!part) return "🔧";
  for (const [re, ic] of PART_ICONS) if (re.test(part)) return ic;
  return "🔧";
}

function coolingLabel(c) {
  return c === "air" ? "Air-cooled" : c === "oil" ? "Oil-cooled" : c === "liquid" ? "Liquid-cooled" : "";
}
function bikeSpecTags(b) {
  const t = [`<span class="tag">${esc(b.type)}</span>`];
  if (b.cc) t.push(`<span class="tag">${esc(b.cc)} cc</span>`);
  const cl = coolingLabel(b.cooling);
  if (cl) t.push(`<span class="tag">${esc(cl)}</span>`);
  if (b.powertrain === "ev") t.push(`<span class="tag ev">Electric</span>`);
  else t.push(`<span class="tag">${b.fi ? "Fuel injection" : "Carburettor"}</span>`);
  return t.join("");
}

// ---------- shared cause renderer ----------

function causeBlock(c, badgeClass, badgeText, subText) {
  const vote = state.feedback[c.id];
  const vids = c.videos || [];
  const vidLinks = vids.length
    ? vids.map((v) => `<a class="lnk yt" href="${esc(v.u)}" target="_blank" rel="noopener">▶ ${esc(v.t)}</a>`).join("") +
      `<a class="lnk yt ghost" href="${esc(ytURL(c))}" target="_blank" rel="noopener">▶ More</a>`
    : `<a class="lnk yt" href="${esc(ytURL(c))}" target="_blank" rel="noopener">▶ Watch fix videos</a>`;
  return `
    <div class="cause">
      <div class="cause-head">
        <span class="badge ${esc(badgeClass)}">${esc(badgeText)}</span>
        <span class="name"><span class="cause-ic" aria-hidden="true">${iconFor(c.part)}</span>${esc(c.title)}</span>
        ${subText ? `<span class="likelihood">${esc(subText)}</span>` : ""}
      </div>
      ${c.part ? `<p class="partline"><span class="label">Part:</span> ${esc(c.part)}</p>` : ""}
      <p><span class="label">Check:</span> ${esc(c.check)}</p>
      <p><span class="label">Fix:</span> ${esc(c.fix)}</p>
      ${c.code ? `<p class="code"><span class="label">Error code:</span> ${esc(c.code)}</p>` : ""}
      ${c.seeMechanic ? `<p class="mechanic">⚠ Best handled by a mechanic.</p>` : ""}
      <div class="links">
        ${vidLinks}
        <a class="lnk web" href="${esc(webURL(c))}" target="_blank" rel="noopener">🔎 Read guides</a>
        ${c.buy ? `<a class="lnk buy" href="${esc(buyURL(c))}" target="_blank" rel="noopener">🛒 Where to buy</a>` : ""}
      </div>
      <div class="fb" data-cause="${esc(c.id)}">
        <span class="fb-q">Did this help?</span>
        <button class="fb-btn ${vote === "up" ? "on up" : ""}" data-vote="up" type="button">👍</button>
        <button class="fb-btn ${vote === "down" ? "on down" : ""}" data-vote="down" type="button">👎</button>
      </div>
    </div>`;
}

// ---------- home ----------

function symptomCard(s) {
  return `<a class="card" href="#/s/${esc(s.id)}">
    <span class="cat">${esc(s.category)}</span>
    <div class="ttl">${esc(s.title)}</div>
  </a>`;
}

function bikeSelector() {
  const opts = state.bikes.map((b) =>
    `<option value="${esc(b.id)}" ${b.id === state.selectedBike ? "selected" : ""}>${esc(b.name)}</option>`
  ).join("");
  return `<div class="bikebar">
    <label for="bikesel">Your bike:</label>
    <select id="bikesel" aria-label="Select your bike">
      <option value="">— choose (optional) —</option>
      ${opts}
    </select>
  </div>`;
}

function homeView() {
  const quickIds = bikePowertrain() === "ev"
    ? ["ev-wont-turn-on", "ev-wont-charge", "ev-range-drop", "puncture", "brakes-weak"]
    : ["wont-start", "puncture", "overheating", "brakes-weak", "fi-light-on"];
  const quick = quickIds
    .map((id) => state.byId[id]).filter(Boolean)
    .map((s) => `<a class="chip" href="#/s/${esc(s.id)}">${esc(s.title)}</a>`).join("");

  let bikePanel = "";
  if (state.selectedBike) {
    const b = state.bikeById[state.selectedBike];
    if (b) {
      const issues = (b.common || []).map((id) => state.byId[id]).filter(Boolean).map(symptomCard).join("");
      const norm = b.id !== "generic" && b.powertrain !== "ev"
        ? `<p class="muted small specnote">Specs shown are for the current model. Variants differ by year: today's bikes are <strong>BS6</strong> (OBD-II compliant); pre-2020 versions were BS3/BS4 and some were carburetted. Check your bike's year for its exact spec.</p>`
        : "";
      bikePanel = `<div class="panel note bikepanel">
          <div class="bikehead"><strong>${esc(b.name)}</strong></div>
          <div class="spectags">${bikeSpecTags(b)}</div>
          <p>${esc(b.note)}</p>
          ${norm}
        </div>
        <h2>Common on your ${esc(b.name)}</h2>
        <div class="grid">${issues}</div>`;
    }
  }

  const vis = visibleSymptoms();
  const all = vis.map(symptomCard).join("");

  app.innerHTML = `
    <h1>What's wrong with your bike?</h1>
    <p class="sub">Search a symptom, pick one below, or run a multi-symptom diagnosis. Everything works offline.</p>
    <input class="search" id="q" type="search" placeholder="Search: won't start, charge, FI light, chain, horn…" autocomplete="off">
    ${bikeSelector()}
    <div id="results"></div>
    <a class="cta cta-ai" href="#/ask">
      <span class="cta-ic" aria-hidden="true">✨</span>
      <span><strong>Describe it in your words <span class="ai-badge">AI</span></strong><br><span class="muted">Type the problem (English or Hinglish) &rarr; RideFix finds the likely cause, offline</span></span>
    </a>
    <a class="cta" href="#/guide">
      <span class="cta-ic" aria-hidden="true">🔎</span>
      <span><strong>Guided diagnosis</strong><br><span class="muted">Answer a couple of questions &rarr; get the most likely cause, with fix videos</span></span>
    </a>
    <div class="panel quick">
      <h2>🛠 Roadside quick help</h2>
      <div class="chips">${quick}</div>
    </div>
    ${bikePanel}
    <h2>All symptoms <span class="count">${vis.length}</span></h2>
    <div class="grid">${all}</div>
    <p class="sub codes-link">Seeing a warning light or error? <a href="#/codes">Read about error codes &rarr;</a></p>
  `;

  document.getElementById("bikesel").addEventListener("change", (e) => setBike(e.target.value));

  const q = document.getElementById("q");
  const results = document.getElementById("results");
  q.addEventListener("input", () => {
    const term = q.value.trim().toLowerCase();
    if (!term) { results.innerHTML = ""; return; }
    const hits = visibleSymptoms().filter((s) => {
      const hay = (s.title + " " + s.category + " " + (s.keywords || []).join(" ")).toLowerCase();
      return hay.includes(term);
    });
    results.innerHTML = hits.length
      ? `<div class="grid">${hits.map(symptomCard).join("")}</div>`
      : `<p class="empty">No match. Try "start", "light", "brake", "horn", "mileage", or "chain".</p>`;
  });
}

// ---------- single symptom ----------

function symptomView(id) {
  const s = state.byId[id];
  if (!s) { app.innerHTML = `<a class="back" href="#/">&larr; Back</a><p class="empty">Unknown symptom.</p>`; return; }

  const order = { high: 0, medium: 1, low: 2 };
  const causes = [...s.causes].sort((a, b) => (order[a.likelihood] ?? 3) - (order[b.likelihood] ?? 3));

  const blocks = causes.map((ref) => {
    const c = state.causeById[ref.id];
    if (!c) return "";
    return causeBlock(c, ref.likelihood, ref.likelihood, ref.likelihood + " likelihood");
  }).join("");

  app.innerHTML = `
    <a class="back" href="#/">&larr; All symptoms</a>
    <span class="cat">${esc(s.category)}</span>
    <h1>${esc(s.title)}</h1>
    <p class="sub">Likely causes, most common first. Start from the top. ${bikeName() ? `Videos tuned for your <strong>${esc(bikeName())}</strong>.` : ""}</p>
    ${blocks}
    <a class="cta" href="#/guide"><span class="cta-ic" aria-hidden="true">🔎</span><span><strong>Not sure?</strong> Run a guided diagnosis to narrow it down</span></a>
    <div class="panel"><span class="muted">Safety first: for brakes, fuel, or electrical faults you're unsure about, see a mechanic. General guidance, not a repair manual for your exact model.</span>
    <div class="report"><a href="https://github.com/LoneWulfs/ridefix/issues/new" target="_blank" rel="noopener">Spotted a wrong fix or missing problem? Tell us &rarr;</a></div></div>
  `;
  window.scrollTo(0, 0);
}

// ---------- multi-symptom diagnosis ----------

function diagnoseView() {
  const vis = visibleSymptoms();
  const visIds = new Set(vis.map((s) => s.id));
  [...state.dx].forEach((id) => { if (!visIds.has(id)) state.dx.delete(id); });

  const cats = {};
  vis.forEach((s) => { (cats[s.category] = cats[s.category] || []).push(s); });

  const groups = Object.keys(cats).map((cat) => `
    <fieldset class="dxgroup">
      <legend>${esc(cat)}</legend>
      ${cats[cat].map((s) => `
        <label class="dxopt">
          <input type="checkbox" value="${esc(s.id)}" ${state.dx.has(s.id) ? "checked" : ""}>
          <span>${esc(s.title)}</span>
        </label>`).join("")}
    </fieldset>`).join("");

  app.innerHTML = `
    <a class="back" href="#/">&larr; Home</a>
    <h1>Diagnose by symptoms</h1>
    <p class="sub">Tick <strong>every</strong> symptom you notice. RideFix ranks the cause that best explains the combination, then gives you videos and guides to fix it.</p>
    ${bikeSelector()}
    <div class="dxbar">
      <span id="dxcount" class="muted"></span>
      <button id="dxclear" class="btn-ghost" type="button">Clear all</button>
    </div>
    ${groups}
    <h2>Most likely cause</h2>
    <div id="dxresults"></div>
  `;

  document.getElementById("bikesel").addEventListener("change", (e) => { setBike(e.target.value); });

  app.querySelectorAll('.dxopt input[type="checkbox"]').forEach((cb) => {
    cb.addEventListener("change", () => {
      if (cb.checked) state.dx.add(cb.value); else state.dx.delete(cb.value);
      computeDx();
    });
  });
  document.getElementById("dxclear").addEventListener("click", () => {
    state.dx.clear();
    app.querySelectorAll('.dxopt input[type="checkbox"]').forEach((cb) => { cb.checked = false; });
    computeDx();
  });

  computeDx();
  window.scrollTo(0, 0);
}

function computeDx() {
  const out = document.getElementById("dxresults");
  const countEl = document.getElementById("dxcount");
  const picked = [...state.dx];
  if (countEl) countEl.textContent = picked.length ? `${picked.length} symptom${picked.length > 1 ? "s" : ""} selected` : "";

  if (!picked.length) {
    out.innerHTML = `<p class="empty">Tick one or more symptoms above to see the most likely cause.</p>`;
    return;
  }

  const score = {}, matches = {};
  picked.forEach((sid) => {
    const s = state.byId[sid];
    if (!s) return;
    s.causes.forEach((ref) => {
      score[ref.id] = (score[ref.id] || 0) + (WEIGHT[ref.likelihood] || 1);
      (matches[ref.id] = matches[ref.id] || new Set()).add(sid);
    });
  });

  // convergence bonus: a cause that explains several picked symptoms ranks higher
  const ranked = Object.keys(score).map((cid) => {
    const m = matches[cid].size;
    return { cid, m, final: score[cid] * (1 + 0.6 * (m - 1)) };
  }).sort((a, b) => b.final - a.final || b.m - a.m);

  const max = ranked[0].final;
  const top = ranked.slice(0, 8);

  const html = top.map((r, i) => {
    const c = state.causeById[r.cid];
    if (!c) return "";
    const rel = r.final / max;
    const cls = i === 0 || rel >= 0.66 ? "high" : rel >= 0.33 ? "medium" : "low";
    const label = i === 0 ? "top match" : cls;
    const matchedTitles = [...matches[r.cid]].map((sid) => state.byId[sid] && state.byId[sid].title).filter(Boolean);
    const sub = `explains ${r.m} of ${picked.length}`;
    return causeBlock(c, cls, label, sub) +
      `<p class="explains">Points to this from: ${matchedTitles.map((t) => `<span class="pill">${esc(t)}</span>`).join(" ")}</p>`;
  }).join("");

  out.innerHTML = html +
    `<div class="panel"><span class="muted">Ranking is a heuristic from the symptoms you picked - start with the top cause and work down. For brakes, fuel leaks, or electrical faults you're unsure about, see a mechanic.</span></div>`;
}

// ---------- AI assistant: describe it in your words ----------

const NL_EXAMPLES = [
  { label: "Morning no-start", text: "bike won't start in the morning and the self just clicks, battery feels weak" },
  { label: "Mileage + smoke", text: "mileage dropped a lot and there is black smoke from the exhaust, poor pickup" },
  { label: "Chain + jerks", text: "chain noise and the bike jerks at steady throttle" },
  { label: "Hinglish", text: "subah start nahi hoti aur battery jaldi baith jaati hai" },
];

function askView() {
  app.innerHTML = `
    <a class="back" href="#/">&larr; Home</a>
    <h1>Describe it in your words <span class="ai-badge">AI</span></h1>
    <p class="sub">Tell RideFix what's happening - plain English or Hinglish - and it finds the likely cause. <span class="muted">Runs fully on your phone, offline. Nothing is sent anywhere.</span></p>
    ${bikeSelector()}
    <textarea id="nltext" class="nlbox" rows="4" placeholder="e.g. subah start nahi hoti aur battery weak lagti hai&#10;or: loses pickup and black smoke from the exhaust"></textarea>
    <div class="nlex"><span class="muted small">Try:</span>${NL_EXAMPLES.map((e, i) =>
      `<button class="exchip" type="button" data-ex="${i}">${esc(e.label)}</button>`).join("")}</div>
    <div class="wiznav"><span class="muted small" id="nlhint">On-device match - not a chatbot. Always check it against what you see.</span><button id="nlgo" class="btn-primary" type="button">Analyze &rarr;</button></div>
    <div id="nlout"></div>
  `;

  document.getElementById("bikesel").addEventListener("change", (e) => setBike(e.target.value));

  const ta = document.getElementById("nltext");
  app.querySelectorAll(".exchip").forEach((b) => b.addEventListener("click", () => {
    ta.value = NL_EXAMPLES[+b.getAttribute("data-ex")].text;
    runNL();
  }));
  document.getElementById("nlgo").addEventListener("click", runNL);
  ta.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); runNL(); }
  });
  window.scrollTo(0, 0);
}

function runNL() {
  const out = document.getElementById("nlout");
  const text = (document.getElementById("nltext").value || "").trim();
  if (!text) { out.innerHTML = `<p class="empty">Type a description above, then tap Analyze.</p>`; return; }
  const res = analyzeText(text).slice(0, 6);
  if (!res.length) {
    out.innerHTML = `<p class="empty">Couldn't match that to a known symptom. Try different words, or <a href="#/guide">use guided diagnosis &rarr;</a></p>`;
    return;
  }
  state.dx = new Set(res.map((r) => r.id));
  renderNLOut(res);
}

function renderNLOut(res) {
  const out = document.getElementById("nlout");
  const chips = res.map((r) => {
    const s = state.byId[r.id];
    if (!s) return "";
    const on = state.dx.has(r.id);
    return `<button class="detchip ${on ? "on" : ""}" data-sym="${esc(r.id)}" type="button">${on ? "\u2713 " : "+ "}${esc(s.title)}</button>`;
  }).join("");

  out.innerHTML = `
    <div class="panel note">
      <strong>I read these symptoms</strong>
      <p class="muted small">Tap to add or remove - the diagnosis updates live. Missing one? <a href="#/guide">Open guided diagnosis &rarr;</a></p>
      <div class="detchips">${chips}</div>
    </div>
    <h2>Most likely cause</h2>
    <div id="dxresults"></div>
  `;

  out.querySelectorAll(".detchip").forEach((b) => b.addEventListener("click", () => {
    const id = b.getAttribute("data-sym");
    if (state.dx.has(id)) state.dx.delete(id); else state.dx.add(id);
    renderNLOut(res);
  }));

  computeDx();
}

// ---------- guided questionnaire ----------

function guideView() {
  const vis = visibleSymptoms();
  const visIds = new Set(vis.map((s) => s.id));
  [...state.dx].forEach((id) => { if (!visIds.has(id)) state.dx.delete(id); });

  const cats = {};
  vis.forEach((s) => { (cats[s.category] = cats[s.category] || []).push(s); });
  const catNames = Object.keys(cats);
  // drop any chosen category that no longer exists for this powertrain
  [...state.wiz.cats].forEach((c) => { if (!catNames.includes(c)) state.wiz.cats.delete(c); });

  const w = state.wiz;
  const totalSteps = 3;
  const dots = Array.from({ length: totalSteps }, (_, i) =>
    `<span class="dot ${i + 1 === w.step ? "on" : ""} ${i + 1 < w.step ? "done" : ""}"></span>`).join("");
  const progress = `<div class="wizbar"><span class="muted small">Step ${w.step} of ${totalSteps}</span><div class="dots">${dots}</div></div>`;

  let body = "";

  if (w.step === 1) {
    const catIcon = (c) => ({
      "Starting & Electrical": "🔑", "Engine & Performance": "🏍️", "Fuel & Mileage": "⛽",
      "Electronics & Sensors": "🔌", "Brakes": "🛑", "Tyres & Wheels": "🛞",
      "Transmission & Clutch": "⚙️", "Handling & Ride": "🪛", "Electric": "⚡",
    }[c] || "🔧");
    const chips = catNames.map((c) =>
      `<button class="qcat ${state.wiz.cats.has(c) ? "on" : ""}" data-cat="${esc(c)}" type="button">
        <span class="qcat-ic" aria-hidden="true">${catIcon(c)}</span>${esc(c)}
        <span class="qcat-n">${cats[c].length}</span>
      </button>`).join("");
    body = `
      <h2 class="qh">Where's the trouble?</h2>
      <p class="sub">Pick one or more areas. We'll only ask about symptoms that fit.</p>
      <div class="qcats">${chips}</div>
      <div class="wiznav">
        <span></span>
        <button id="wnext" class="btn-primary" type="button" ${state.wiz.cats.size ? "" : "disabled"}>Next &rarr;</button>
      </div>`;
  } else if (w.step === 2) {
    const chosen = state.wiz.cats.size ? [...state.wiz.cats] : catNames;
    const groups = chosen.map((cat) => `
      <fieldset class="dxgroup">
        <legend>${esc(cat)}</legend>
        ${(cats[cat] || []).map((s) => `
          <label class="dxopt">
            <input type="checkbox" value="${esc(s.id)}" ${state.dx.has(s.id) ? "checked" : ""}>
            <span>${esc(s.title)}</span>
          </label>`).join("")}
      </fieldset>`).join("");
    body = `
      <h2 class="qh">What are you noticing?</h2>
      <p class="sub">Tick <strong>every</strong> symptom you see or hear - the more you tick, the sharper the diagnosis.</p>
      <div class="dxbar"><span id="dxcount" class="muted"></span></div>
      ${groups}
      <p class="sub"><a href="#/diagnose">Prefer one big checklist of all symptoms? &rarr;</a></p>
      <div class="wiznav">
        <button id="wback" class="btn-ghost" type="button">&larr; Back</button>
        <button id="wnext" class="btn-primary" type="button" ${state.dx.size ? "" : "disabled"}>See result &rarr;</button>
      </div>`;
  } else {
    body = `
      <h2 class="qh">Most likely cause</h2>
      <p class="sub">Based on the ${state.dx.size} symptom${state.dx.size > 1 ? "s" : ""} you picked${bikeName() ? ` on your <strong>${esc(bikeName())}</strong>` : ""}. Start at the top.</p>
      <div id="dxresults"></div>
      <div class="wiznav">
        <button id="wback" class="btn-ghost" type="button">&larr; Change symptoms</button>
        <button id="wrestart" class="btn-ghost" type="button">Start over</button>
      </div>`;
  }

  app.innerHTML = `
    <a class="back" href="#/">&larr; Home</a>
    <h1>Guided diagnosis</h1>
    ${bikeSelector()}
    ${progress}
    ${body}
  `;

  document.getElementById("bikesel").addEventListener("change", (e) => setBike(e.target.value));

  if (w.step === 1) {
    app.querySelectorAll(".qcat").forEach((btn) => btn.addEventListener("click", () => {
      const c = btn.getAttribute("data-cat");
      if (state.wiz.cats.has(c)) state.wiz.cats.delete(c); else state.wiz.cats.add(c);
      guideView();
    }));
    const nx = document.getElementById("wnext");
    if (nx) nx.addEventListener("click", () => { if (state.wiz.cats.size) { state.wiz.step = 2; guideView(); } });
  } else if (w.step === 2) {
    app.querySelectorAll('.dxopt input[type="checkbox"]').forEach((cb) => cb.addEventListener("change", () => {
      if (cb.checked) state.dx.add(cb.value); else state.dx.delete(cb.value);
      const c = document.getElementById("dxcount");
      if (c) c.textContent = state.dx.size ? `${state.dx.size} selected` : "";
      const nx = document.getElementById("wnext");
      if (nx) nx.disabled = !state.dx.size;
    }));
    const c = document.getElementById("dxcount");
    if (c) c.textContent = state.dx.size ? `${state.dx.size} selected` : "";
    document.getElementById("wback").addEventListener("click", () => { state.wiz.step = 1; guideView(); });
    document.getElementById("wnext").addEventListener("click", () => { if (state.dx.size) { state.wiz.step = 3; guideView(); } });
  } else {
    computeDx();
    document.getElementById("wback").addEventListener("click", () => { state.wiz.step = 2; guideView(); });
    document.getElementById("wrestart").addEventListener("click", () => {
      state.dx.clear(); state.wiz.cats.clear(); state.wiz.step = 1; guideView();
    });
  }
  window.scrollTo(0, 0);
}

// ---------- error codes reference ----------

function codesView() {
  const name = bikeName();
  const isEv = bikePowertrain() === "ev";
  const subject = name || (isEv ? "electric scooter" : "motorcycle");
  const codeSearch = "https://www.google.com/search?q=" + encodeURIComponent((subject + (isEv ? " error code meaning" : " FI error code list meaning")).trim());
  const ytSearch = "https://www.youtube.com/results?search_query=" + encodeURIComponent((subject + (isEv ? " error code fix" : " FI light read error code")).trim());

  const C = state.codes || { tables: {}, notes: {}, caveat: "", obdNote: "" };
  const bikeBrand = (() => {
    const b = state.selectedBike ? state.bikeById[state.selectedBike] : null;
    return b && b.id !== "generic" && b.powertrain !== "ev" ? b.brand : null;
  })();
  const brand = state.codesBrand || bikeBrand;
  const brandOrder = ["OBD-II", "Honda", "Yamaha", "Suzuki", "Bajaj", "TVS", "Hero", "Royal Enfield", "KTM", "Jawa"];
  const chips = brandOrder
    .map((bn) => `<button class="cbrand ${bn === brand ? "on" : ""}" data-brand="${esc(bn)}" type="button">${esc(bn)}</button>`)
    .join("");

  const renderTable = (t) => {
    const rows = t.codes
      .map((x) => `<tr><td class="cc">${esc(x.c)}</td><td>${esc(x.area)}</td><td class="cm">${esc(x.meaning)}</td></tr>`)
      .join("");
    const src = (t.sources || [])
      .map((s) => `<a href="${esc(s.u)}" target="_blank" rel="noopener">${esc(s.t)}</a>`).join(" &middot; ");
    return `<strong>${esc(t.label)}</strong>
      <p class="muted">${esc(t.read)}</p>
      <div class="tablewrap"><table class="codes"><thead><tr><th>Code</th><th>Area</th><th>What it usually means</th></tr></thead><tbody>${rows}</tbody></table></div>
      ${C.obdNote ? `<p class="muted small">${esc(C.obdNote)}</p>` : ""}
      <p class="muted small">${esc(C.caveat)}</p>
      ${src ? `<p class="muted small">Sources: ${src}</p>` : ""}`;
  };

  let brandPanel;
  if (!brand) {
    brandPanel = `<div class="panel">
      <strong>Fault-code tables by brand</strong>
      <div class="chips cbrands">${chips}</div>
      <p class="muted">Pick your brand${bikeBrand ? "" : " (or choose your bike above)"}. Honda, Yamaha and Suzuki have their own code lists; every BS6 bike also reads the <strong>standard OBD-II</strong> P-codes.</p>
    </div>`;
  } else {
    const t = C.tables[brand];
    const n = C.notes[brand];
    let inner;
    if (t) {
      inner = renderTable(t);
    } else if (n) {
      inner = `<strong>${esc(brand)}</strong><p>${esc(n.text)}</p>` + (n.obd && C.tables["OBD-II"] ? renderTable(C.tables["OBD-II"]) : "");
    } else {
      inner = `<strong>${esc(brand)}</strong><p class="muted">No code table yet for this brand.</p>`;
    }
    const fromBike = bikeBrand && brand === bikeBrand && !state.codesBrand;
    brandPanel = `<div class="panel">
      <div class="chips cbrands">${chips}</div>
      ${fromBike ? `<p class="muted small">Showing ${esc(brand)} (from your selected bike) - tap another brand to compare.</p>` : ""}
      <div class="brandbody">${inner}</div>
    </div>`;
  }

  const iceBody = `
    <div class="panel note">
      <strong>The FI / engine (MIL) light</strong>
      <p>On an FI bike, the engine-shaped or "FI" light signals a fault the ECU has detected. A steady light during a ride, or the bike dropping into a weak "limp" mode, means read the code soon. A quick flash at ignition-on that then goes out is just the normal self-check.</p>
    </div>
    <div class="panel">
      <strong>How to read the code</strong>
      <p>Most FI bikes flash the fault number on the MIL light as <em>long</em> and <em>short</em> blinks (long = tens, short = units), or show it on the dash in a diagnostic mode. The exact method and meanings are <strong>brand- and model-specific</strong> - see your brand's table below.</p>
      <p class="muted">Many showrooms and some phone apps can read codes directly. A workshop scanner is the surest way.</p>
    </div>
    ${brandPanel}
    <div class="panel">
      <strong>Common fault areas (what a code usually points to)</strong>
      <ul class="codelist">
        <li><strong>O2 / oxygen sensor</strong> - exhaust mixture reading off; often rich/lean running.</li>
        <li><strong>TPS (throttle position sensor)</strong> - jerky response, stalling, poor idle.</li>
        <li><strong>MAP / IAT (intake pressure / air temp)</strong> - wrong fuelling, hard starting.</li>
        <li><strong>CKP (crank position sensor)</strong> - no-start or sudden cut-outs.</li>
        <li><strong>Injector or fuel-pump circuit</strong> - weak running, stalling, no-start.</li>
        <li><strong>ECT (coolant temp, liquid-cooled)</strong> - fan/fuelling faults, overheating readings.</li>
        <li><strong>Wiring / connector</strong> - a loose or corroded plug mimics a sensor failure.</li>
      </ul>
      <p class="muted">Clearing a code without fixing the cause just brings it back. Fix the fault, then reset.</p>
    </div>`;

  const evBody = `
    <div class="panel note">
      <strong>The display warning / error code</strong>
      <p>An electric scooter shows faults as a code or warning on the digital dash or in its companion app - there's no engine blink light. A steady warning, a sudden power cut, or a capped speed means read it and act soon.</p>
    </div>
    <div class="panel">
      <strong>First steps that often clear it</strong>
      <ul class="codelist">
        <li><strong>Power-cycle</strong> - switch off, wait ~30 seconds, switch on.</li>
        <li><strong>Check the app</strong> - it usually explains the code and flags pending <strong>firmware / OTA updates</strong>; install them.</li>
        <li><strong>Removable batteries</strong> - make sure each pack is firmly seated and the contacts are clean and dry.</li>
      </ul>
      <p class="muted">Note the exact code before you clear it - it tells the dealer what happened.</p>
    </div>
    <div class="panel">
      <strong>Common fault areas (what a code usually points to)</strong>
      <ul class="codelist">
        <li><strong>BMS / battery</strong> - cell imbalance, a sensor, or a protection trip.</li>
        <li><strong>Motor / controller</strong> - power cuts, jerks, or limited speed.</li>
        <li><strong>Charger / charging</strong> - won't charge, slow charge, or a port fault.</li>
        <li><strong>Thermal</strong> - overheat protection (limp mode) in heat or after hard riding.</li>
        <li><strong>Sensor / connector</strong> - a loose plug can mimic a bigger fault.</li>
      </ul>
      <p class="muted">The high-voltage system is <strong>not</strong> a DIY area. A code that won't clear needs the dealer.</p>
    </div>`;

  app.innerHTML = `
    <a class="back" href="#/">&larr; Home</a>
    <h1>${isEv ? "EV error codes & warnings" : "FI / engine error codes"}</h1>
    <p class="sub">${isEv ? "What the warning or error on your electric scooter's display means." : "What the warning light is telling you on a fuel-injected (FI/EFI) bike."}</p>
    ${bikeSelector()}
    ${isEv ? evBody : iceBody}
    <div class="links big">
      <a class="lnk yt" href="${esc(ytSearch)}" target="_blank" rel="noopener">▶ How to read codes on ${esc(name || (isEv ? "your scooter" : "your bike"))}</a>
      <a class="lnk web" href="${esc(codeSearch)}" target="_blank" rel="noopener">🔎 ${esc(name || (isEv ? "Your scooter" : "Your bike"))} error-code list</a>
    </div>
    <p class="sub"><a href="#/s/${isEv ? "ev-error-display" : "fi-light-on"}">See the ${isEv ? "EV error-display" : "FI warning-light"} symptom &rarr;</a></p>
    <div class="panel"><div class="report"><a href="https://github.com/LoneWulfs/ridefix/issues/new" target="_blank" rel="noopener">Know your model's exact codes? Help us add them &rarr;</a></div></div>
  `;

  document.getElementById("bikesel").addEventListener("change", (e) => setBike(e.target.value));
  app.querySelectorAll(".cbrand").forEach((btn) =>
    btn.addEventListener("click", () => { state.codesBrand = btn.getAttribute("data-brand"); codesView(); })
  );
  window.scrollTo(0, 0);
}

// ---------- feedback (delegated) ----------

app.addEventListener("click", (e) => {
  const btn = e.target.closest(".fb-btn");
  if (!btn) return;
  const wrap = btn.closest(".fb");
  const cid = wrap.getAttribute("data-cause");
  const vote = btn.getAttribute("data-vote");
  if (state.feedback[cid] === vote) delete state.feedback[cid];
  else state.feedback[cid] = vote;
  try { localStorage.setItem("ridefix.feedback", JSON.stringify(state.feedback)); } catch {}
  wrap.querySelectorAll(".fb-btn").forEach((b) => {
    const v = b.getAttribute("data-vote");
    b.classList.toggle("on", state.feedback[cid] === v);
    b.classList.toggle("up", v === "up" && state.feedback[cid] === v);
    b.classList.toggle("down", v === "down" && state.feedback[cid] === v);
  });
});

// ---------- router ----------

function render() {
  const hash = location.hash || "#/";
  const m = hash.match(/^#\/s\/(.+)$/);
  if (m) { symptomView(decodeURIComponent(m[1])); return; }
  if (hash.startsWith("#/ask")) { askView(); return; }
  if (hash.startsWith("#/guide")) { guideView(); return; }
  if (hash.startsWith("#/diagnose")) { diagnoseView(); return; }
  if (hash.startsWith("#/codes")) { codesView(); return; }
  homeView();
  updateNav();
}

function updateNav() {
  const hash = location.hash || "#/";
  document.querySelectorAll(".nav a").forEach((a) => {
    a.classList.toggle("active", a.getAttribute("href") === hash || (hash === "#/" && a.getAttribute("href") === "#/"));
  });
}

async function main() {
  try {
    await loadData();
  } catch (e) {
    app.innerHTML = `<p class="empty">Couldn't load the bike data. If you opened the file directly, run it through a local server (it needs http). Error: ${esc(e.message)}</p>`;
    return;
  }
  window.addEventListener("hashchange", () => { render(); updateNav(); });
  render();
  updateNav();

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    });
  }
}

main();
