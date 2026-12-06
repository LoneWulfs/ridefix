"use strict";

const state = { bikes: [], symptoms: [], byId: {}, bikeById: {}, selectedBike: null };
const app = document.getElementById("app");

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => (
  { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
));

async function loadData() {
  const [bikes, symptoms] = await Promise.all([
    fetch("data/bikes.json").then((r) => r.json()),
    fetch("data/symptoms.json").then((r) => r.json()),
  ]);
  state.bikes = bikes;
  state.symptoms = symptoms;
  symptoms.forEach((s) => { state.byId[s.id] = s; });
  bikes.forEach((b) => { state.bikeById[b.id] = b; });
  const saved = localStorage.getItem("ridefix.bike");
  if (saved && state.bikeById[saved]) state.selectedBike = saved;
}

function setBike(id) {
  state.selectedBike = id || null;
  if (id) localStorage.setItem("ridefix.bike", id);
  else localStorage.removeItem("ridefix.bike");
  render();
}

// ---------- views ----------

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
  const quick = ["wont-start", "puncture", "overheating", "brakes-weak"]
    .map((id) => state.byId[id])
    .filter(Boolean)
    .map((s) => `<a class="chip" href="#/s/${esc(s.id)}">${esc(s.title)}</a>`)
    .join("");

  let bikePanel = "";
  if (state.selectedBike) {
    const b = state.bikeById[state.selectedBike];
    if (b) {
      const issues = (b.common || [])
        .map((id) => state.byId[id]).filter(Boolean).map(symptomCard).join("");
      bikePanel = `<div class="panel note">
          <strong>${esc(b.name)}</strong> <span class="tag">${esc(b.type)}</span>${b.cc ? `<span class="tag">${esc(b.cc)} cc</span>` : ""}
          <p>${esc(b.note)}</p>
        </div>
        <h2>Common on your ${esc(b.name)}</h2>
        <div class="grid">${issues}</div>`;
    }
  }

  const all = state.symptoms.map(symptomCard).join("");

  app.innerHTML = `
    <h1>What's wrong with your bike?</h1>
    <p class="sub">Search a symptom or pick one below. Everything works offline.</p>
    <input class="search" id="q" type="search" placeholder="Search: won't start, chain noise, low mileage…" autocomplete="off">
    ${bikeSelector()}
    <div id="results"></div>
    <div class="panel quick">
      <h2>🛠 Roadside quick help</h2>
      <div class="chips">${quick}</div>
    </div>
    ${bikePanel}
    <h2>All symptoms</h2>
    <div class="grid">${all}</div>
  `;

  const sel = document.getElementById("bikesel");
  sel.addEventListener("change", (e) => setBike(e.target.value));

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
      : `<p class="empty">No match. Try a word like "start", "brake", "mileage", or "chain".</p>`;
  });
}

function symptomView(id) {
  const s = state.byId[id];
  if (!s) { app.innerHTML = `<a class="back" href="#/">← Back</a><p class="empty">Unknown symptom.</p>`; return; }

  const order = { high: 0, medium: 1, low: 2 };
  const causes = [...s.causes].sort((a, b) => (order[a.likelihood] ?? 3) - (order[b.likelihood] ?? 3));

  const causeHtml = causes.map((c) => `
    <div class="cause">
      <div class="cause-head">
        <span class="badge ${esc(c.likelihood)}">${esc(c.likelihood)}</span>
        <span class="name">${esc(c.title)}</span>
        <span class="likelihood">${esc(c.likelihood)} likelihood</span>
      </div>
      <p><span class="label">Check:</span> ${esc(c.check)}</p>
      <p><span class="label">Fix:</span> ${esc(c.fix)}</p>
      ${c.seeMechanic ? `<p class="mechanic">⚠ Best handled by a mechanic.</p>` : ""}
    </div>
  `).join("");

  app.innerHTML = `
    <a class="back" href="#/">← All symptoms</a>
    <span class="cat">${esc(s.category)}</span>
    <h1>${esc(s.title)}</h1>
    <p class="sub">Likely causes, most common first. Start from the top.</p>
    ${causeHtml}
    <div class="panel"><span class="muted">Safety first: for brakes, fuel, or electrical faults you're unsure about, get a mechanic. This is general guidance, not a repair manual for your exact model.</span></div>
  `;
  window.scrollTo(0, 0);
}

function render() {
  const hash = location.hash || "#/";
  const m = hash.match(/^#\/s\/(.+)$/);
  if (m) symptomView(decodeURIComponent(m[1]));
  else homeView();
}

async function main() {
  try {
    await loadData();
  } catch (e) {
    app.innerHTML = `<p class="empty">Couldn't load the bike data. If you opened the file directly, run it through a local server (it needs http). Error: ${esc(e.message)}</p>`;
    return;
  }
  window.addEventListener("hashchange", render);
  render();

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    });
  }
}

main();
