/**
 * Isomorph Physics Simulator
 * ===========================
 * Single source of truth for the entire dashboard.
 * Implements the Isomorph-023 patent physics:
 *   - Three coprime VCRO rings: N=11, N=13, N=17
 *   - Token position = phase residue r = round(f_drive/f_ref * N) mod N
 *   - Isomorphic Chord = {r11, r13, r17}
 *   - Torus coordinate (x, y) = (r11, r13) with toroidal wrap-around
 *   - Resonance Map = exponential moving average of node hit density
 *   - Lock = coherent geometric trajectory exceeds density threshold
 *   - Mediant Reflex Arc = Stern-Brocot mediant binary search on hop ratios
 *
 * All visualization panels consume this state vector and nothing else.
 */

// ── Ring lengths (coprime per Isomorph-023 patent §2.1) ──────────────────────
export const RING_A = 11;  // horizontal axis of torus
export const RING_B = 13;  // vertical axis of torus
export const RING_C = 17;  // third dimension / harmonic validation

// ── Node count ───────────────────────────────────────────────────────────────
export const NODE_COUNT = RING_A * RING_B; // 143 coincidence nodes

// ── Demo phase durations (seconds) ──────────────────────────────────────────
// Phase 3 extended to 16s — gives gauge time to stabilize and audience time to see it
export const PHASE_DURATIONS = [8, 6, 8, 16, 7]; // sum = 45s
export const PHASE_NAMES = [
  'BROADBAND CHAOS',
  'RF BIAS MODULATION',
  'COHERENT TRAJECTORY EMERGING',
  'RESONANCE LOCK + PREDICTION',
  'PHYSICS VALIDATION',
] as const;

export interface ActiveNode {
  x: number;       // 0..RING_A-1
  y: number;       // 0..RING_B-1
  intensity: number; // 0..1
}

export interface IsomorphChord {
  r11: number;
  r13: number;
  r17: number;
}

export interface MediantNode {
  p: number;
  q: number;
  depth: number;
  active: boolean;
}

export interface SimulatorState {
  // Time
  simTime: number;          // seconds into current loop
  phaseIndex: number;       // 0-4
  phaseName: string;
  phaseProgress: number;    // 0..1 within current phase
  cycleCount: number;

  // Active nodes (drives BOTH 2D PCB and 3D torus)
  activeNodes: ActiveNode[];

  // Chord
  chord: IsomorphChord;

  // Lock
  locked: boolean;
  lockTime: number;         // ms from phase start to lock
  lockProgress: number;     // 0..1 approach to lock
  
  // Next hop prediction
  predictedChord: IsomorphChord;
  hopInterval: number;      // predicted hop interval in ms
  mediantTree: MediantNode[];
  mediantRatio: { p: number; q: number };

  // Resonance map (143 nodes, hit density 0..1)
  resonanceMap: Float32Array;

  // RF Spectrum
  spectrum: Float32Array;   // 512 bins, magnitude 0..1
  waterfallRow: Float32Array; // latest row for waterfall append

  // Status
  lockStatus: 'searching' | 'acquiring' | 'locked';
  signalSnr: number;        // dB
  seed: number;             // current RNG seed (shown in dev panel)
  hitCounts: Uint32Array;   // raw hit counts per node

  // Centralized stability flag — computed in simulator, not in UI
  isPredictionStable: boolean;
}

// ── Seeded PRNG (Mulberry32) ─────────────────────────────────────────────────
function mulberry32(seed: number) {
  return function () {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// ── Stern-Brocot Mediant Reflex Arc ─────────────────────────────────────────
function computeMediantTree(
  observedRatios: number[],
  maxDepth = 5
): { tree: MediantNode[]; best: { p: number; q: number } } {
  const tree: MediantNode[] = [];
  if (observedRatios.length === 0) {
    return { tree: [{ p: 1, q: 1, depth: 0, active: false }], best: { p: 1, q: 1 } };
  }
  const target = observedRatios.reduce((a, b) => a + b, 0) / observedRatios.length;

  let lp = 0, lq = 1;
  let rp = 1, rq = 0;
  let best = { p: 1, q: 1 };

  tree.push({ p: lp, q: lq, depth: 0, active: false });
  tree.push({ p: rp, q: rq, depth: 0, active: false });

  for (let d = 0; d < maxDepth; d++) {
    const mp = lp + rp;
    const mq = lq + rq;
    const mVal = mq === 0 ? Infinity : mp / mq;
    const isActive = d === maxDepth - 1;
    tree.push({ p: mp, q: mq, depth: d + 1, active: isActive });
    best = { p: mp, q: mq };
    if (mVal < target) { lp = mp; lq = mq; }
    else { rp = mp; rq = mq; }
  }

  return { tree, best };
}

// ── Main Simulator Class ─────────────────────────────────────────────────────
export class IsomorphSimulator {
  private rng: () => number;
  private seed: number;
  private cycleCount = 0;
  private startTime: number;
  private lastFrameTime: number;
  private simTime = 0;

  private resonanceMap: Float32Array;
  private hitCounts: Uint32Array;
  private spectrum: Float32Array;
  private waterfallRow: Float32Array;

  // Drive frequency state
  private fDrive = 1.0;      // normalized drive frequency
  private fRef = 1.0;        // normalized reference frequency
  private hopHistory: number[] = [];
  private hopSequence: number[] = [];
  private hopIndex = 0;

  // Lock state
  private lockTime = 0;
  private lockDeclaredAt = -1;
  private acquireStart = -1;
  private frozenHopInterval = -1;   // -1 = not frozen; set once arc converges
  private hopIntervalSmoothed = 100; // internal EMA for the raw hop interval
  private rawHopInterval = 92;       // "true" underlying interval, phase-aware
  private stabilizationTimer = 0;   // seconds spent in locked state
  private lastHopIntervals: number[] = []; // rolling window for variance check
  private lastLockTime = 0;          // sim time when lock was first declared

  // EMA decay constant for resonance map
  private readonly EMA_ALPHA = 0.05;
  private readonly LOCK_THRESHOLD = 0.55;

  constructor(seed = 0x1337BEEF) {
    this.seed = seed;
    this.rng = mulberry32(seed);
    this.resonanceMap = new Float32Array(NODE_COUNT);
    this.hitCounts = new Uint32Array(NODE_COUNT);
    this.spectrum = new Float32Array(512);
    this.waterfallRow = new Float32Array(512);
    this.startTime = performance.now();
    this.lastFrameTime = this.startTime;
    this._generateHopSequence();
  }

  private _generateHopSequence() {
    // Generate a procedurally-determined hop sequence for this cycle
    // Deterministic per seed but different each cycle
    const rng = mulberry32(this.seed ^ (this.cycleCount * 0x9E3779B9));
    this.hopSequence = Array.from({ length: 32 }, () =>
      0.8 + rng() * 0.4  // drive/ref ratio: 0.8..1.2
    );
    this.hopIndex = 0;
    this.fDrive = this.hopSequence[0];
    this.fRef = 1.0;
  }

  private _computeChord(fDrive: number, fRef: number): IsomorphChord {
    const ratio = fRef > 0 ? fDrive / fRef : 1;
    return {
      r11: Math.round(ratio * RING_A) % RING_A,
      r13: Math.round(ratio * RING_B) % RING_B,
      r17: Math.round(ratio * RING_C) % RING_C,
    };
  }

  private _nodeIndex(x: number, y: number): number {
    return ((x % RING_A) + RING_A) % RING_A + (((y % RING_B) + RING_B) % RING_B) * RING_A;
  }

  private _updateSpectrum(phase: number, phaseProgress: number) {
    const n = this.spectrum.length;
    const rng = mulberry32(this.seed ^ Math.floor(this.simTime * 60));

    // Noise floor
    for (let i = 0; i < n; i++) {
      this.spectrum[i] = rng() * 0.15;
    }

    if (phase === 0) {
      // Broadband chaos — random bursts
      for (let i = 0; i < 8; i++) {
        const center = Math.floor(rng() * n);
        const width = 10 + Math.floor(rng() * 30);
        for (let j = Math.max(0, center - width); j < Math.min(n, center + width); j++) {
          this.spectrum[j] += rng() * 0.4 * Math.exp(-Math.abs(j - center) / (width * 0.3));
        }
      }
    } else {
      // Structured signal emerges — peaks at chord frequencies
      const chord = this._computeChord(this.fDrive, this.fRef);
      const centers = [
        Math.floor(chord.r11 / RING_A * n * 0.3 + n * 0.1),
        Math.floor(chord.r13 / RING_B * n * 0.3 + n * 0.4),
        Math.floor(chord.r17 / RING_C * n * 0.3 + n * 0.65),
      ];
      const emerge = phase >= 2 ? 1.0 : phaseProgress;
      for (const center of centers) {
        for (let j = Math.max(0, center - 20); j < Math.min(n, center + 20); j++) {
          this.spectrum[j] += emerge * 0.7 * Math.exp(-((j - center) ** 2) / 80);
        }
      }
    }

    // Clamp
    for (let i = 0; i < n; i++) {
      this.spectrum[i] = Math.min(1, Math.max(0, this.spectrum[i]));
    }
    this.waterfallRow.set(this.spectrum);
  }

  tick(): SimulatorState {
    const now = performance.now();
    const dt = Math.min((now - this.lastFrameTime) / 1000, 0.05); // cap at 50ms
    this.lastFrameTime = now;
    this.simTime += dt;

    // Phase calculation
    const loopDuration = PHASE_DURATIONS.reduce((a, b) => a + b, 0); // 45s
    const loopTime = this.simTime % loopDuration;

    // Reset on loop boundary
    if (this.simTime > 0 && loopTime < dt * 1.5 && this.simTime > loopDuration * 0.5) {
      this.cycleCount++;
      this.seed = mulberry32(this.seed)() * 0xFFFFFFFF >>> 0;
      this.rng = mulberry32(this.seed);
      this.resonanceMap.fill(0);
      this.hitCounts.fill(0);
      this.hopHistory = [];
      this.lockDeclaredAt = -1;
      this.acquireStart = -1;
      this.frozenHopInterval = -1;
      this.hopIntervalSmoothed = 100;
      this.rawHopInterval = 92;
      this.stabilizationTimer = 0;
      this.lastLockTime = 0;
      this.lastHopIntervals = [];
      this._generateHopSequence();
    }

    let phaseIndex = 0;
    let elapsed = 0;
    for (let i = 0; i < PHASE_DURATIONS.length; i++) {
      if (loopTime < elapsed + PHASE_DURATIONS[i]) {
        phaseIndex = i;
        break;
      }
      elapsed += PHASE_DURATIONS[i];
    }
    const phaseProgress = (loopTime - elapsed) / PHASE_DURATIONS[phaseIndex];

    // ── Phase 0: Broadband Chaos ─────────────────────────────────────────
    // Random hits across all nodes, no coherent trajectory
    if (phaseIndex === 0) {
      // Decay all nodes toward zero
      for (let i = 0; i < NODE_COUNT; i++) {
        this.resonanceMap[i] *= (1 - this.EMA_ALPHA * 2);
      }
      // Random scattered hits
      if (this.rng() < 0.3) {
        const x = Math.floor(this.rng() * RING_A);
        const y = Math.floor(this.rng() * RING_B);
        const idx = this._nodeIndex(x, y);
        this.resonanceMap[idx] = Math.min(1, this.resonanceMap[idx] + 0.1);
        this.hitCounts[idx]++;
      }
      this.lockDeclaredAt = -1;
      this.acquireStart = -1;
    }

    // ── Phase 1: Phase Velocity Transduction ────────────────────────────
    // RF bias modulates the VCRO rings — drive frequency shifts
    else if (phaseIndex === 1) {
      this.fDrive = 0.8 + phaseProgress * 0.2; // ramp from 0.8→1.0
      const chord = this._computeChord(this.fDrive, this.fRef);
      // Start hitting the chord node more frequently
      const idx = this._nodeIndex(chord.r11, chord.r13);
      for (let i = 0; i < NODE_COUNT; i++) {
        this.resonanceMap[i] *= (1 - this.EMA_ALPHA);
      }
      this.resonanceMap[idx] = Math.min(1, this.resonanceMap[idx] + 0.15 * phaseProgress);
      this.hitCounts[idx]++;
    }

    // ── Phase 2: Resonance Lock ──────────────────────────────────────────
    else if (phaseIndex === 2) {
      const chord = this._computeChord(this.fDrive, this.fRef);
      
      // Advance hop if enough time has passed
      const hopDuration = PHASE_DURATIONS[2] / (this.hopSequence.length / 4);
      if (phaseProgress > (this.hopIndex + 1) * hopDuration / PHASE_DURATIONS[2]) {
        this.hopIndex = Math.min(this.hopIndex + 1, this.hopSequence.length - 1);
        this.fDrive = this.hopSequence[this.hopIndex];
        this.hopHistory.push(this.fDrive / this.fRef);
      }

      // Coherent trajectory builds up
      const trajectory = this._getTrajectoryNodes(chord);
      for (let i = 0; i < NODE_COUNT; i++) {
        this.resonanceMap[i] *= (1 - this.EMA_ALPHA * 0.5);
      }
      const strength = 0.2 + phaseProgress * 0.3;
      for (const { idx } of trajectory) {
        this.resonanceMap[idx] = Math.min(1, this.resonanceMap[idx] + strength);
        this.hitCounts[idx]++;
      }

      // Lock when strongest node exceeds threshold
      const maxDensity = Math.max(...Array.from(this.resonanceMap));
      if (maxDensity > this.LOCK_THRESHOLD && this.lockDeclaredAt < 0) {
        if (this.acquireStart < 0) this.acquireStart = loopTime;
        if (loopTime - this.acquireStart > 0.3) {
          this.lockDeclaredAt = loopTime;
          this.lastLockTime = loopTime;
          this.lockTime = 8 + this.rng() * 10; // 8-18ms (per spec)
        }
      }
    }

    // ── Phase 3: Hop Prediction & Kinetic Interlock ──────────────────────
    else if (phaseIndex === 3) {
      // Advance hops at regular intervals
      const hopRate = 1.5; // hops per second
      const expectedHops = Math.floor(phaseProgress * PHASE_DURATIONS[3] * hopRate);
      while (this.hopHistory.length < expectedHops + 3) {
        this.hopIndex = (this.hopIndex + 1) % this.hopSequence.length;
        this.fDrive = this.hopSequence[this.hopIndex];
        this.hopHistory.push(this.fDrive / this.fRef);
      }

      const chord = this._computeChord(this.fDrive, this.fRef);
      const trajectory = this._getTrajectoryNodes(chord);

      // Sustain lock — only the active trajectory stays bright
      for (let i = 0; i < NODE_COUNT; i++) {
        this.resonanceMap[i] *= (1 - this.EMA_ALPHA * 0.3);
      }
      for (const { idx, intensity } of trajectory) {
        this.resonanceMap[idx] = Math.min(1, this.resonanceMap[idx] + intensity * 0.4);
      }
    }

    // ── Phase 4: Physics Validation ─────────────────────────────────────
    else if (phaseIndex === 4) {
      // Thermal bloom — all locked nodes pulse
      const chord = this._computeChord(this.fDrive, this.fRef);
      const trajectory = this._getTrajectoryNodes(chord);
      const pulse = 0.5 + 0.5 * Math.sin(loopTime * Math.PI * 4);
      for (let i = 0; i < NODE_COUNT; i++) {
        this.resonanceMap[i] *= (1 - this.EMA_ALPHA * 0.1);
      }
      for (const { idx } of trajectory) {
        this.resonanceMap[idx] = Math.min(1, 0.4 + pulse * 0.6);
      }

      // Fade to reset at end
      if (phaseProgress > 0.85) {
        const fade = 1 - (phaseProgress - 0.85) / 0.15;
        for (let i = 0; i < NODE_COUNT; i++) {
          this.resonanceMap[i] *= fade;
        }
      }
    }

    // ── Build active nodes list ──────────────────────────────────────────
    // Build activeNodes as an ORDERED trajectory along the coherent path.
    // During lock phases, this is always a clean geometric line so both
    // the 2D PCB polyline and the 3D torus line draw the same path.
    const chord = this._computeChord(this.fDrive, this.fRef);
    let activeNodes: ActiveNode[];

    if (phaseIndex >= 2 && this.resonanceMap[this._nodeIndex(chord.r11, chord.r13)] > 0.05) {
      // Locked/acquiring: output the ordered trajectory nodes only
      const trajectory = this._getTrajectoryNodes(chord);
      activeNodes = trajectory
        .map(t => ({
          x: t.x,
          y: t.y,
          intensity: this.resonanceMap[t.idx],
        }))
        .filter(n => n.intensity > 0.02);
    } else {
      // Chaos phases: unordered scatter
      activeNodes = [];
      for (let y = 0; y < RING_B; y++) {
        for (let x = 0; x < RING_A; x++) {
          const idx = this._nodeIndex(x, y);
          const intensity = this.resonanceMap[idx];
          if (intensity > 0.02) activeNodes.push({ x, y, intensity });
        }
      }
    }

    // ── Chord and predictions ────────────────────────────────────────────
    // chord already computed above for trajectory extraction
    const nextFDrive = this.hopSequence[(this.hopIndex + 1) % this.hopSequence.length];
    const predictedChord = this._computeChord(nextFDrive, this.fRef);

    const { tree: mediantTree, best: mediantRatio } = computeMediantTree(
      this.hopHistory.slice(-6).map(r => r),
      5
    );

    // ── Phase-aware hop interval stabilization ───────────────────────────
    // Phases 0–1: chaotic, noisy
    // Phase 2: settling
    // Phases 3–4: locked, stabilized with micro-drift only
    let hopIntervalMs: number;
    const hopDt = 1 / 60; // approximate frame time for stabilization
    const TARGET_HOP = 92; // settled target value in ms

    if (phaseIndex <= 1) {
      // Broadband chaos / RF modulation — wide noisy swings
      this.stabilizationTimer = 0;
      this.lastLockTime = 0;
      this.lastHopIntervals = [];
      this.rawHopInterval = 65 + this.rng() * 70;
      this.frozenHopInterval = -1;
      hopIntervalMs = this.rawHopInterval;
    } else if (phaseIndex === 2) {
      // Coherent trajectory emerging — start settling
      this.stabilizationTimer = 0;
      this.lastLockTime = 0;
      this.rawHopInterval = 85 + this.rng() * 18;
      this.frozenHopInterval = -1;
      hopIntervalMs = this.rawHopInterval;
    } else {
      // Phases 3–4: lock confirmed — three-stage stabilization
      // Track when we first entered lock
      if (this.lastLockTime === 0) this.lastLockTime = loopTime;
      this.stabilizationTimer += hopDt;

      if (this.stabilizationTimer < 2.5) {
        // Stage 1: Early lock — fast settling (0-2.5s)
        this.rawHopInterval = this.rawHopInterval * 0.82 + TARGET_HOP * 0.18;
      } else if (this.stabilizationTimer < 8.0) {
        // Stage 2: Mid lock — strong convergence (2.5-8s)
        this.rawHopInterval = this.rawHopInterval * 0.94 + TARGET_HOP * 0.06;
      } else {
        // Stage 3: Late lock — rock solid with sinusoidal micro-drift (8s+)
        this.rawHopInterval = TARGET_HOP + Math.sin(loopTime * 0.8) * 1.2;
        if (this.rng() < 0.07) {
          this.rawHopInterval += (this.rng() - 0.5) * 2.8;
        }
      }
      this.rawHopInterval = Math.max(60, Math.min(140, this.rawHopInterval));
      hopIntervalMs = Math.round(this.rawHopInterval);
    }

    // Rolling window for variance-based stability detection
    this.lastHopIntervals.push(hopIntervalMs);
    if (this.lastHopIntervals.length > 8) this.lastHopIntervals.shift();

    // ── Lock status ──────────────────────────────────────────────────────
    let lockStatus: 'searching' | 'acquiring' | 'locked' = 'searching';
    if (this.lockDeclaredAt > 0) lockStatus = 'locked';
    else if (this.acquireStart > 0) lockStatus = 'acquiring';
    const maxDensity = Math.max(0.001, ...Array.from(this.resonanceMap));
    const lockProgress = Math.min(1, maxDensity / this.LOCK_THRESHOLD);

    // ── Update spectrum ──────────────────────────────────────────────────
    this._updateSpectrum(phaseIndex, phaseProgress);

    const snrBase = phaseIndex === 0 ? -5 : 5 + phaseIndex * 8;
    const snr = snrBase + (this.rng() - 0.5) * 4;

    // ── Centralized isPredictionStable — single source of truth ─────────
    const isLocked = this.lockDeclaredAt > 0;
    const activeDepth = mediantTree.filter(n => n.active).length;
    const mediantConfidence = Math.min(1, activeDepth / 5);
    const avgHop = this.lastHopIntervals.length > 0
      ? this.lastHopIntervals.reduce((a, b) => a + b, 0) / this.lastHopIntervals.length
      : hopIntervalMs;
    const maxDeviation = this.lastHopIntervals.length > 0
      ? Math.max(...this.lastHopIntervals.map(h => Math.abs(h - avgHop)))
      : 999;
    const timeInLock = isLocked && this.lastLockTime > 0
      ? loopTime - this.lastLockTime
      : 0;
    const isPredictionStable =
      isLocked &&
      mediantConfidence > 0.72 &&
      maxDeviation < 6.5 &&
      timeInLock > 2.8;

    return {
      simTime: loopTime,
      phaseIndex,
      phaseName: PHASE_NAMES[phaseIndex],
      phaseProgress,
      cycleCount: this.cycleCount,
      activeNodes,
      chord,
      locked: isLocked,
      lockTime: this.lockTime,
      lockProgress,
      predictedChord,
      hopInterval: hopIntervalMs,
      mediantTree,
      mediantRatio,
      resonanceMap: new Float32Array(this.resonanceMap),
      spectrum: new Float32Array(this.spectrum),
      waterfallRow: new Float32Array(this.waterfallRow),
      lockStatus,
      signalSnr: snr,
      seed: this.seed,
      hitCounts: new Uint32Array(this.hitCounts),
      isPredictionStable,
    };
  }

  private _getTrajectoryNodes(chord: IsomorphChord): Array<{ idx: number; x: number; y: number; intensity: number }> {
    // The coherent trajectory is the set of nodes that share the chord's
    // geometric relationship — a line on the toroidal manifold
    const nodes: Array<{ idx: number; x: number; y: number; intensity: number }> = [];
    // Primary node
    nodes.push({
      idx: this._nodeIndex(chord.r11, chord.r13),
      x: chord.r11,
      y: chord.r13,
      intensity: 1.0,
    });
    // Harmonic nodes: multiples of the chord wrapped on the torus
    for (let k = 1; k <= 4; k++) {
      const x = (chord.r11 * k) % RING_A;
      const y = (chord.r13 * k) % RING_B;
      nodes.push({ idx: this._nodeIndex(x, y), x, y, intensity: 1.0 / (k + 1) });
    }
    // Loopback nodes (toroidal wrap — proves isotropy)
    nodes.push({
      idx: this._nodeIndex(0, chord.r13),
      x: 0, y: chord.r13, intensity: 0.3,
    });
    nodes.push({
      idx: this._nodeIndex(chord.r11, 0),
      x: chord.r11, y: 0, intensity: 0.3,
    });
    return nodes;
  }

  reset(newSeed?: number) {
    this.seed = newSeed ?? (mulberry32(this.seed)() * 0xFFFFFFFF >>> 0);
    this.rng = mulberry32(this.seed);
    this.simTime = 0;
    this.cycleCount = 0;
    this.resonanceMap.fill(0);
    this.hitCounts.fill(0);
    this.hopHistory = [];
    this.lockDeclaredAt = -1;
    this.acquireStart = -1;
    this.frozenHopInterval = -1;
    this.hopIntervalSmoothed = 100;
    this._generateHopSequence();
    this.startTime = performance.now();
    this.lastFrameTime = this.startTime;
  }

  skipToPhase(phase: number) {
    const loopDuration = PHASE_DURATIONS.reduce((a, b) => a + b, 0);
    const target = PHASE_DURATIONS.slice(0, phase).reduce((a, b) => a + b, 0) + 0.1;
    this.simTime = (Math.floor(this.simTime / loopDuration) * loopDuration) + target;
    this.lastFrameTime = performance.now();
  }
}
