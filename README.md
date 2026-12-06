# RideFix 🔧

> An offline roadside troubleshooter for common India bikes. Pick your bike and a symptom → ranked likely causes, DIY checks, and when to see a mechanic.

**Live app:** https://lonewulfs.github.io/ridefix/ · installs to your phone's home screen · works with no signal.

When your bike acts up on the road, you usually have no mechanic and no network.
RideFix is a tiny web app you install once and open anytime — even offline — to
figure out *what's likely wrong* and *what you can safely check or fix yourself*.

## What it does

- **Symptom → causes.** Choose a problem ("won't start", "chain noise", "low
  mileage", "brakes weak"…) and get the likely causes ordered most-common-first,
  each with a **Check** and a **Fix**, and a clear "see a mechanic" flag where it
  matters.
- **Know your bike.** Pick from common India models (Splendor, Activa, Shine,
  Pulsar, Classic 350, Apache, FZ, R15, Duke, Access…) for model-specific notes
  and the issues that bike tends to have. Not listed? "Other" covers the
  universal stuff.
- **Roadside quick help.** One tap to the emergencies: won't start, puncture,
  overheating, weak brakes.
- **100% offline.** After the first load it's cached on your phone — no signal
  needed at the roadside. No accounts, no tracking, no ads.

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

The bike models and troubleshooting content live in two editable JSON files:

- [`data/bikes.json`](data/bikes.json) — models, types, and model-specific notes
- [`data/symptoms.json`](data/symptoms.json) — symptoms → causes (check, fix,
  likelihood, severity, see-mechanic)

This is a **curated** knowledge base for the most common bikes, built to be
accurate and genuinely useful — not a scraped list of every bike ever. It's easy
to extend: add a model or a symptom to the JSON and it shows up automatically.

**Contributions welcome** — especially more models and real-world fixes. Open an
issue or PR. Always check your owner's manual for exact specs (oil grade, tyre
pressure, chain slack).

## Safety

RideFix gives **general guidance**, not a repair manual for your exact machine.
For brakes, fuel, and electrical faults you're unsure about, see a mechanic.

## License

[MIT](./LICENSE) · part of [DailyKit](https://github.com/LoneWulfs/DailyKit)
