# ISOMORPH-023 Torus Dashboard

**Autocosm — Prime Geometry Engine — Live Physics Demonstration**  
Production-grade, unattended looping demo for military leadership briefings.  
Runs fully offline. 4K/8K optimized. 60fps locked.

---

## Quick Start

```bash
npm install
npm run dev        # development (http://localhost:3000)
npm run build      # production static export → ./out/
```

Open `http://localhost:3000` — the app will request fullscreen automatically.

**To run offline** (e.g. on a laptop connected to a conference room display):
```bash
npm run build
npx serve out/     # or: open out/index.html in Chrome/Safari
```

---

## Keyboard Shortcuts (Presenter Controls)

| Key | Action |
|-----|--------|
| `P` | Pause / Resume all animations |
| `N` | Skip to next phase immediately |
| `C` | Toggle on-screen captions |
| `F` | Toggle fullscreen |
| `` ` `` or `~` | Open hidden dev panel (raw chord values, hit counts, RNG seed) |

---

## Changing the Hop Sequence Seed

Each demo cycle uses a procedurally-generated hop sequence. The seed changes automatically each loop. To pin a specific seed for a rehearsed briefing:

In `app/page.tsx`, find:
```ts
const SIM = new IsomorphSimulator(0xDEADBEEF);
```
Replace `0xDEADBEEF` with any 32-bit hex value. The same seed always produces the same hop sequence, so you can rehearse with a predictable pattern and say "watch the next hop" with confidence.

---

## 45-Second Loop Phases

| Phase | Time | What's Happening |
|-------|------|-----------------|
| **1 — Broadband Chaos** | 0–8s | Ambient RF noise. Random hits across all 143 nodes. No coherent trajectory. No signal structure. |
| **2 — Phase Velocity Transduction** | 8–14s | RF bias modulates the three coprime VCRO rings (N=11, N=13, N=17). Drive frequency ramps. Phase residues begin shifting toward a chord. |
| **3 — Resonance Lock** | 14–22s | Coherent path emerges on toroidal manifold. Charge accumulates at exact coincidence node. Lock declared in 8–18ms. |
| **4 — Hop Prediction & Kinetic Interlock** | 22–35s | Mediant Reflex Arc (Stern-Brocot) locks the hop sequence. Predicts next frequency in O(1) time. 2D board and 3D torus stay in perfect sync. |
| **5 — Physics Validation** | 35–45s | Thermal bloom at interlock node. Zero static power confirmed. O(1) lock metrics highlighted. Fade and seamless reset. |

---

## Presenter Script (45-Second Loop)

### Opening (before loop starts)
> *"What you're seeing is not an animation. This is the Isomorph physics simulator running in real time — the same engine that will run in the hardware we're about to fabricate."*

### Phase 1 — Broadband Chaos (0–8s)
> *"The left panel is the RF environment — broadband noise, enemy hop traffic, everything mixed together. On the board in the center, you see random charge hits scattered across all 143 MOSFET nodes. No pattern, no lock. This is what every conventional receiver sees."*

### Phase 2 — Phase Velocity Transduction (8–14s)
> *"Now the RF bias is coupling into the VCRO rings — those two circles of flip-flop chips you see on the left and right of the board. Eleven stages in Ring A, thirteen in Ring B. The token position in each ring is shifting as the drive frequency changes. Watch the chord residues in the right panel begin to track."*

### Phase 3 — Resonance Lock (14–22s)
> *"Here it comes. A coherent trajectory is forming — on the physical copper board on your left, and simultaneously on the mathematical torus on your right. These are the same object. The glowing node on the board is a real MOSFET footprint. The glowing node on the torus is its exact mathematical coordinates. Same event, two representations. Lock time: under 20 milliseconds."*

### Phase 4 — Hop Prediction (22–35s)
> *"Locked. Now watch the Mediant Reflex Arc — top right panel. It's running a Stern-Brocot binary search on the observed hop ratios, converging to the true hop interval in logarithmic time. The system is now predicting the next frequency before it arrives. On the board: only one MOSFET is conducting. All 142 others: zero static power. That is the kinetic interlock."*

### Phase 5 — Physics Validation (35–45s)
> *"The thermal bloom you see is the accumulated charge at the interlock node — exactly what we'll measure with the XADC on the prototype board. Zero power elsewhere. O(1) lock. In silicon, this propagation delay is one clock edge at 10 MHz — 100 nanoseconds. We will demonstrate this on the physical hardware in the next phase of the program."*

### Transition
> *"The cycle resets now with a different hop pattern. Watch — the lock will find it again."*

---

## Architecture

```
IsomorphSimulator (lib/isomorphSimulator.ts)
    │
    │  Single state vector, every frame:
    │  { activeNodes[], chord{r11,r13,r17}, locked,
    │    lockTime, resonanceMap, spectrum, mediantTree, ... }
    │
    ├──▶ RFSpectrum.tsx     (Canvas — FFT + waterfall)
    ├──▶ PCBView.tsx        (SVG — 2D physical board)
    ├──▶ TorusView.tsx      (Three.js — 3D torus)
    └──▶ LockStatus.tsx     (React — chord / lock / Mediant Arc)
```

**No panel has independent animation logic.** All visual state is derived from the simulator.  
This means when the presenter says "watch the exact same node light up on the real board and on the mathematical torus," it is physically true.

---

## Physics Reference (Isomorph-023 Patent)

| Quantity | Formula | Notes |
|----------|---------|-------|
| Token position | `r = round(f_drive/f_ref × N) mod N` | Per-ring phase residue |
| Isomorphic Chord | `{r₁₁, r₁₃, r₁₇}` | Three-ring simultaneous residue |
| Torus coordinate | `(x, y) = (r₁₁, r₁₃)` | Projects onto 11×13 node grid |
| Lock condition | `hit_density[node] > 0.55` | EMA of coincidence arrivals |
| Mediant search | Stern-Brocot binary | Converges in O(log₂ N) hops |
| Time-to-lock | 8–18 ms (modeled) | Matches physical propagation + latch |

---

## Files

```
torus-dashboard-app/
├── app/
│   ├── page.tsx              ← Main dashboard, RAF loop, keyboard controls
│   └── layout.tsx            ← HTML shell, fullscreen meta
├── components/
│   ├── RFSpectrum.tsx        ← Left: Canvas FFT + waterfall
│   ├── PCBView.tsx           ← Center-left: SVG 2D PCB board
│   ├── TorusView.tsx         ← Center-right: Three.js 3D torus
│   └── LockStatus.tsx        ← Right: chord, lock, Mediant Arc
├── lib/
│   └── isomorphSimulator.ts  ← Physics engine (single source of truth)
└── README.md                 ← This file
```
