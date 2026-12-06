"use strict";

const state = {
  bikes: [], symptoms: [], causes: [],
  byId: {}, bikeById: {}, causeById: {},
  selectedBike: null,
  dx: new Set(),            // selected symptom ids for multi-symptom diagnosis
  feedback: {},             // causeId -> "up" | "down"
};
const app = document.getElementById("app");

const WEIGHT = { high: 3, medium: 2, low: 1 };

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => (
  { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
));

async function loadData() {
  const [bikes, symptoms, causes] = await Promise.all([
    fetch("data/bikes.json").then((r) => r.json()),
    fetch("data/symptoms.json").then((r) => r.json()),
    fetch("data/causes.json").then((r) => r.json()),
  ]);
  state.bikes = bikes;
  state.symptoms = symptoms;
  state.causes = causes;
  symptoms.forEach((s) => { state.byId[s.id] = s; });
  bikes.forEach((b) => { state.bikeById[b.id] = b; });
  causes.forEach((c) => { state.causeById[c.id] = c; });

  const saved = localStorage.getItem("ridefix.bike");
  if (saved && state.bikeById[saved]) state.selectedBike = saved;
  try { state.feedback = JSON.parse(localStorage.getItem("ridefix.feedback") || "{}"); } catch { state.feedback = {}; }
}

function setBike(id) {
  state.selectedBike = id || null;
  if (id) localStorage.setItem("ridefix.bike", id);
  else localStorage.removeItem("ridefix.bike");
  render();
}

function bikeName() {
  const b = state.selectedBike ? state.bikeById[state.selectedBike] : null;
  return b && b.id !== "generic" ? b.name : "";
}

// ---------- live search links (never fabricated: they open a fresh search) ----------

function ytURL(cause) {
  const q = [bikeName(), cause.video].filter(Boolean).join(" ") + (bikeName() ? "" : " motorcycle");
  return "https://www.youtube.com/results?search_query=" + encodeURIComponent(q.trim());
}
function webURL(cause) {
  const q = [bikeName(), cause.video].filter(Boolean).join(" ") + (bikeName() ? "" : " motorcycle") + " how to fix";
  return "https://www.google.com/search?q=" + encodeURIComponent(q.trim());
}

// ---------- shared cause renderer ----------

function causeBlock(c, badgeClass, badgeText, subText) {
  const vote = state.feedback[c.id];
  return `
    <div class="cause">
      <div class="cause-head">
        <span class="badge ${esc(badgeClass)}">${esc(badgeText)}</span>
        <span class="name">${esc(c.title)}</span>
        ${subText ? `<span class="likelihood">${esc(subText)}</span>` : ""}
      </div>
      ${c.part ? `<p class="partline"><span class="label">Part:</span> ${esc(c.part)}</p>` : ""}
      <p><span class="label">Check:</span> ${esc(c.check)}</p>
      <p><span class="label">Fix:</span> ${esc(c.fix)}</p>
      ${c.code ? `<p class="code"><span class="label">Error code:</span> ${esc(c.code)}</p>` : ""}
      ${c.seeMechanic ? `<p class="mechanic">⚠ Best handled by a mechanic.</p>` : ""}
      <div class="links">
        <a class="lnk yt" href="${esc(ytURL(c))}" target="_blank" rel="noopener">▶ Watch fix videos</a>
        <a class="lnk web" href="${esc(webURL(c))}" target="_blank" rel="noopener">🔎 Read guides</a>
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
  const quick = ["wont-start", "puncture", "overheating", "brakes-weak", "fi-light-on"]
    .map((id) => state.byId[id]).filter(Boolean)
    .map((s) => `<a class="chip" href="#/s/${esc(s.id)}">${esc(s.title)}</a>`).join("");

  let bikePanel = "";
  if (state.selectedBike) {
    const b = state.bikeById[state.selectedBike];
    if (b) {
      const issues = (b.common || []).map((id) => state.byId[id]).filter(Boolean).map(symptomCard).join("");
      bikePanel = `<div class="panel note">
          <strong>${esc(b.name)}</strong> <span class="tag">${esc(b.type)}</span>${b.cc ? `<span class="tag">${esc(b.cc)} cc</span>` : ""}${b.fi ? `<span class="tag">FI</span>` : ""}
          <p>${esc(b.note)}</p>
        </div>
        <h2>Common on your ${esc(b.name)}</h2>
        <div class="grid">${issues}</div>`;
    }
  }

  const all = state.symptoms.map(symptomCard).join("");

  app.innerHTML = `
    <h1>What's wrong with your bike?</h1>
    <p class="sub">Search a symptom, pick one below, or run a multi-symptom diagnosis. Everything works offline.</p>
    <input class="search" id="q" type="search" placeholder="Search: won't start, FI light, chain noise, horn…" autocomplete="off">
    ${bikeSelector()}
    <div id="results"></div>
    <a class="cta" href="#/diagnose">
      <span class="cta-ic" aria-hidden="true">🔎</span>
      <span><strong>Diagnose by symptoms</strong><br><span class="muted">Tick everything you notice &rarr; get the most likely cause</span></span>
    </a>
    <div class="panel quick">
      <h2>🛠 Roadside quick help</h2>
      <div class="chips">${quick}</div>
    </div>
    ${bikePanel}
    <h2>All symptoms <span class="count">${state.symptoms.length}</span></h2>
    <div class="grid">${all}</div>
    <p class="sub codes-link">Seeing a warning light? <a href="#/codes">Read about FI / engine error codes &rarr;</a></p>
  `;

  document.getElementById("bikesel").addEventListener("change", (e) => setBike(e.target.value));

  const q = document.getElementById("q");
  const results = document.getElementById("results");
  q.addEventListener("input", () => {
    const term = q.value.trim().toLowerCase();
    if (!term) { results.innerHTML = ""; return; }
    const hits = state.symptoms.filter((s) => {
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
    <a class="cta" href="#/diagnose"><span class="cta-ic" aria-hidden="true">🔎</span><span><strong>Not sure?</strong> Tick several symptoms to narrow it down</span></a>
    <div class="panel"><span class="muted">Safety first: for brakes, fuel, or electrical faults you're unsure about, see a mechanic. General guidance, not a repair manual for your exact model.</span>
    <div class="report"><a href="https://github.com/LoneWulfs/ridefix/issues/new" target="_blank" rel="noopener">Spotted a wrong fix or missing problem? Tell us &rarr;</a></div></div>
  `;
  window.scrollTo(0, 0);
}

// ---------- multi-symptom diagnosis ----------

function diagnoseView() {
  const cats = {};
  state.symptoms.forEach((s) => { (cats[s.category] = cats[s.category] || []).push(s); });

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

// ---------- error codes reference ----------

function codesView() {
  const b = state.selectedBike ? state.bikeById[state.selectedBike] : null;
  const name = bikeName();
  const codeSearch = "https://www.google.com/search?q=" + encodeURIComponent(((name || "motorcycle") + " FI error code list meaning").trim());
  const ytSearch = "https://www.youtube.com/results?search_query=" + encodeURIComponent(((name || "motorcycle") + " FI light read error code").trim());

  app.innerHTML = `
    <a class="back" href="#/">&larr; Home</a>
    <h1>FI / engine error codes</h1>
    <p class="sub">What the warning light is telling you on a fuel-injected (FI/EFI) bike.</p>
    ${bikeSelector()}

    <div class="panel note">
      <strong>The FI / engine (MIL) light</strong>
      <p>On an FI bike, the engine-shaped or "FI" light signals a fault the ECU has detected. A steady light during a ride, or the bike dropping into a weak "limp" mode, means read the code soon. A quick flash at ignition-on that then goes out is just the normal self-check.</p>
    </div>

    <div class="panel">
      <strong>How to read the blink code</strong>
      <p>Most Indian FI bikes flash the fault number on the MIL light as a pattern of <em>long</em> and <em>short</em> blinks (long = tens, short = units). The exact way to enter the read mode and the code meanings are <strong>brand- and model-specific</strong>, so match the pattern to your model's list.</p>
      <p class="muted">Many showrooms and some phone apps can read codes directly. A workshop scanner is the surest way.</p>
    </div>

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
    </div>

    <div class="links big">
      <a class="lnk yt" href="${esc(ytSearch)}" target="_blank" rel="noopener">▶ How to read codes on ${esc(name || "your bike")}</a>
      <a class="lnk web" href="${esc(codeSearch)}" target="_blank" rel="noopener">🔎 ${esc(name || "Your bike")} error-code list</a>
    </div>

    <p class="sub"><a href="#/s/fi-light-on">See the FI warning-light symptom &rarr;</a></p>
    <div class="panel"><div class="report"><a href="https://github.com/LoneWulfs/ridefix/issues/new" target="_blank" rel="noopener">Know your model's exact codes? Help us add them &rarr;</a></div></div>
  `;

  document.getElementById("bikesel").addEventListener("change", (e) => setBike(e.target.value));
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
