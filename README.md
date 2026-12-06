# RideFix 🔧

> An offline roadside troubleshooter for common India bikes. Pick your bike and a symptom → ranked likely causes, DIY checks, and when to see a mechanic.

**Live app:** https://lonewulfs.github.io/ridefix/ · installs to your phone's home screen · works with no signal.

When your bike acts up on the road, you usually have no mechanic and no network.
RideFix is a tiny web app you install once and open anytime — even offline — to
figure out *what's likely wrong* and *what you can safely check or fix yourself*.

## What it does

- **Diagnose by symptoms.** Tick *everything* you notice ("won't start" + "dim
  lights" + "battery keeps dying") and RideFix ranks the single cause that best
  explains the whole combination — a weak battery here — above causes that only
  explain part of it. Each result shows which of your symptoms point to it.
- **Symptom → causes.** Or just pick one problem and get the likely causes
  ordered most-common-first, each with a **Check**, a **Fix**, the **part**
  involved, and a clear "see a mechanic" flag where it matters.
- **Fix videos & guides.** Every cause has **Watch fix videos** and **Read
  guides** buttons that open a live YouTube / web search pre-filled with your bike
  and the exact problem — so the results are always current, never dead links.
- **Electronics & error codes.** Covers the electrical/sensor side too — FI
  warning light, horn, indicators, speedo, charging — plus a **brand-by-brand
  error-code reference**: real, sourced FI code tables for **Honda** (PGM-FI
  blink codes), **Yamaha** (dash fault codes) and **Suzuki** (C-codes / dealer
  mode); a **standard OBD-II P-code table** that applies to every BS6 (2020+)
  bike and is shown for the OBD-II brands (Bajaj, TVS, Hero, Royal Enfield, KTM,
  Jawa); and display/BMS guidance for EVs. Codes vary by model/year, so each
  table says so and links its sources.
- **Petrol & electric.** 45+ common India models — commuters, sportbikes,
  cruisers and scooters (Splendor, Activa, Shine, Pulsar, Classic 350, Apache,
  FZ, R15, Duke, Dominar, Himalayan…) **plus EV scooters** (Ola S1, Ather 450,
  TVS iQube, Bajaj Chetak, Hero Vida). Pick your bike and RideFix shows the
  symptoms that actually apply to it — petrol bikes get engine/fuel/chain help,
  EVs get battery/charging/range/BMS help. Not listed? "Other" shows everything.
- **Feedback.** Mark any fix 👍/👎 (saved on your device) and report a wrong or
  missing problem in one tap.
- **Roadside quick help.** One tap to the emergencies: won't start, puncture,
  overheating, weak brakes, FI light.
- **100% offline.** After the first load it's cached on your phone — no signal
  needed at the roadside. No accounts, no tracking, no ads. (The video/guide
  search links do need a connection, since they open live search results.)

## Install on your phone

1. Open **https://lonewulfs.github.io/ridefix/** in your mobile browser.
2. **Add to Home Screen** (browser menu → *Install app* / *Add to Home screen*).
3. Launch it like any app. It now works offline.

## Run it locally

It's plain HTML/CSS/JS — no build, no dependencies. It just needs to be served
over http (so `fetch` and the service worker work):

```bash
python -m http.server 8000
# then open http://localhost:8000
```

## The knowledge base

The bike models and troubleshooting content live in three editable JSON files:

- [`data/bikes.json`](data/bikes.json) — models, types, FI flag, and a
  `powertrain` (`ice` / `ev` / `all`) that decides which symptoms show
- [`data/symptoms.json`](data/symptoms.json) — each symptom links to the causes
  that explain it, with a per-symptom likelihood and a `power` tag
  (`ice` / `ev` / `both`)
- [`data/causes.json`](data/causes.json) — the canonical causes (part, check,
  fix, severity, see-mechanic, video search seed, error-code note). Because
  symptoms *reference* causes by id, one cause (e.g. a weak battery) can be shared
  across many symptoms — which is exactly what powers the multi-symptom ranking.
- [`data/codes.json`](data/codes.json) — per-brand FI error-code tables (with
  sources) plus notes for brands with no public table. Verified against service
  manuals / reference lists; still a guide, not a substitute for your model's
  manual.

This is a **curated** knowledge base for the most common bikes, built to be
accurate and genuinely useful — not a scraped list of every bike ever. It's easy
to extend: add a model, a symptom, or a cause to the JSON and it shows up
automatically.

**Contributions welcome** — especially more models and real-world fixes. Open an
issue or PR. Always check your owner's manual for exact specs (oil grade, tyre
pressure, chain slack).

## Safety

RideFix gives **general guidance**, not a repair manual for your exact machine.
For brakes, fuel, and electrical faults you're unsure about, see a mechanic.

## License

[MIT](./LICENSE) · part of [DailyKit](https://github.com/LoneWulfs/DailyKit)
