'use client';
/**
 * LockStatus — Right panel
 * Premium gauge-based display:
 *   - Circular lock dial
 *   - Chord bar charts (r11, r13, r17)
 *   - Semi-circular hop prediction speedometer
 *   - Mediant Reflex Arc convergence tree
 */
import { useRef, useEffect, useState } from 'react';
import type { SimulatorState } from '@/lib/isomorphSimulator';
import { RING_A, RING_B, RING_C } from '@/lib/isomorphSimulator';

interface Props { state: SimulatorState; devMode: boolean; }

// ── Circular lock gauge ───────────────────────────────────────────────────────
function LockGauge({ progress, locked, lockTime }: {
  progress: number; locked: boolean; lockTime: number;
}) {
  const cRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = cRef.current; if (!c) return;
    const ctx = c.getContext('2d')!;
    const W = c.width, H = c.height, cx = W/2, cy = H/2, r = Math.min(W,H)/2 - 8;
    ctx.clearRect(0,0,W,H);

    // Background ring
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI*2);
    ctx.strokeStyle = '#0d2040'; ctx.lineWidth = 8; ctx.stroke();

    // Tick marks
    for (let i = 0; i < 24; i++) {
      const a = (i/24) * Math.PI*2 - Math.PI/2;
      const inner = r - (i%6===0 ? 12 : 7);
      ctx.beginPath();
      ctx.moveTo(cx + (r+1)*Math.cos(a), cy + (r+1)*Math.sin(a));
      ctx.lineTo(cx + inner*Math.cos(a), cy + inner*Math.sin(a));
      ctx.strokeStyle = i%6===0 ? '#1e4a7a' : '#0d2a40';
      ctx.lineWidth = i%6===0 ? 1.5 : 0.8;
      ctx.stroke();
    }

    // Progress arc
    const startA = -Math.PI/2;
    const endA   = startA + progress * Math.PI * 2;
    const arcColor = locked ? '#00ff88' : progress > 0.6 ? '#00ccff' : '#0088cc';
    ctx.beginPath(); ctx.arc(cx, cy, r, startA, endA);
    ctx.strokeStyle = arcColor; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.stroke();

    // Glow on progress end
    if (progress > 0.05) {
      ctx.beginPath(); ctx.arc(cx, cy, r, startA, endA);
      ctx.strokeStyle = arcColor.replace(')', ',0.3)').replace('rgb','rgba');
      ctx.lineWidth = 14; ctx.stroke();
    }

    // Center text
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (locked) {
      ctx.fillStyle = '#00ff88'; ctx.font = 'bold 11px monospace';
      ctx.fillText('LOCKED', cx, cy - 8);
      ctx.fillStyle = '#00aa55'; ctx.font = '9px monospace';
      ctx.fillText(`${lockTime.toFixed(1)} ms`, cx, cy + 6);
    } else {
      ctx.fillStyle = '#00aacc'; ctx.font = 'bold 14px monospace';
      ctx.fillText(`${Math.round(progress*100)}%`, cx, cy - 4);
      ctx.fillStyle = '#336688'; ctx.font = '8px monospace';
      ctx.fillText('ACQUIRING', cx, cy + 10);
    }
  }, [progress, locked, lockTime]);

  return <canvas ref={cRef} width={110} height={110} className="w-full h-full" />;
}

// ── Chord bar chart ───────────────────────────────────────────────────────────
function ChordBars({ chord }: { chord: {r11:number;r13:number;r17:number} }) {
  const items = [
    { l:'r₁₁', v:chord.r11, max:RING_A, color:'#4488ff' },
    { l:'r₁₃', v:chord.r13, max:RING_B, color:'#00bbdd' },
    { l:'r₁₇', v:chord.r17, max:RING_C, color:'#00ff88' },
  ];
  return (
    <div className="flex flex-col gap-1.5 w-full">
      {items.map(({ l, v, max, color }) => (
        <div key={l} className="flex items-center gap-2">
          <span className="font-mono-tech text-[9px] w-6 shrink-0"
                style={{ color: 'var(--white-dim)' }}>{l}</span>
          <div className="flex-1 h-3 rounded-sm overflow-hidden"
               style={{ background: 'rgba(10,20,40,0.8)' }}>
            <div className="h-full rounded-sm transition-all duration-150"
                 style={{
                   width: `${(v/max)*100}%`,
                   background: `linear-gradient(90deg, ${color}88, ${color})`,
                   boxShadow: `0 0 6px ${color}66`,
                 }}/>
          </div>
          <span className="font-mono-tech text-[10px] font-bold w-5 text-right shrink-0"
                style={{ color }}>{v}</span>
          <span className="font-mono-tech text-[8px] w-7 shrink-0"
                style={{ color: 'rgba(100,140,180,0.5)' }}>/{max}</span>
        </div>
      ))}
    </div>
  );
}

// ── Semi-circular speedometer ─────────────────────────────────────────────────
function Speedometer({ value, max, label, unit, color = '#00ccff', stable = false }: {
  value: number; max: number; label: string; unit: string; color?: string; stable?: boolean;
}) {
  const cRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = cRef.current; if (!c) return;
    const ctx = c.getContext('2d')!;
    const W = c.width, H = c.height;
    const cx = W/2, cy = H - 10, r = Math.min(W*0.48, H - 18);
    ctx.clearRect(0,0,W,H);

    const startA = Math.PI, endA = Math.PI*2; // bottom semicircle
    const frac = Math.min(1, value/max);
    const needleA = startA + frac * Math.PI;

    // Track
    ctx.beginPath(); ctx.arc(cx, cy, r, startA, endA);
    ctx.strokeStyle = '#0d2040'; ctx.lineWidth = 6; ctx.stroke();

    // Ticks
    for (let i = 0; i <= 10; i++) {
      const a = startA + (i/10) * Math.PI;
      const outer = r + 3, inner = r - (i%5===0 ? 10 : 5);
      ctx.beginPath();
      ctx.moveTo(cx + outer*Math.cos(a), cy + outer*Math.sin(a));
      ctx.lineTo(cx + inner*Math.cos(a), cy + inner*Math.sin(a));
      ctx.strokeStyle = i%5===0 ? '#1e4a7a' : '#0d2a40';
      ctx.lineWidth = i%5===0 ? 1.5 : 0.7;
      ctx.stroke();
    }

    // Filled arc
    ctx.beginPath(); ctx.arc(cx, cy, r, startA, needleA);
    ctx.strokeStyle = color; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.stroke();

    // Glow
    ctx.beginPath(); ctx.arc(cx, cy, r, startA, needleA);
    ctx.strokeStyle = color + '44'; ctx.lineWidth = 12; ctx.stroke();

    // Needle
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + (r-12)*Math.cos(needleA), cy + (r-12)*Math.sin(needleA));
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5; ctx.lineCap = 'round'; ctx.stroke();

    // Center hub
    ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI*2);
    ctx.fillStyle = color; ctx.fill();

    // Value label
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = color; ctx.font = `bold 11px monospace`;
    ctx.fillText(`${Math.round(value)}`, cx, cy - r*0.38);
    ctx.fillStyle = '#336688'; ctx.font = '8px monospace';
    ctx.fillText(unit, cx, cy - r*0.38 + 12);
    ctx.fillStyle = '#1e4a7a'; ctx.font = '7px monospace';
    ctx.fillText(label, cx, cy - 2);

    // STABLE badge under needle
    if (stable) {
      ctx.fillStyle = '#00ff88';
      ctx.font = 'bold 7px monospace';
      ctx.fillText('STABLE', cx, cy - 2);
    }
  }, [value, max, label, unit, color, stable]);

  return <canvas ref={cRef} width={110} height={62} className="w-full h-full"/>;
}

// ── Main component ────────────────────────────────────────────────────────────
export default function LockStatus({ state, devMode }: Props) {
  const { chord, locked, lockTime, lockProgress, predictedChord,
          hopInterval, mediantTree, mediantRatio, phaseIndex,
          cycleCount, seed, hitCounts, phaseName } = state;

  // ── Smoothed hop interval with hysteresis ───────────────────────────
  const [displayedHopInterval, setDisplayedHopInterval] = useState(hopInterval);

  useEffect(() => {
    // Confidence: active node exists at depth ≥ 3 → high confidence → more smoothing
    const hasDeepActive = mediantTree.some(n => n.active && n.depth >= 3);
    const alpha = hasDeepActive ? 0.12 : 0.30; // lower alpha = heavier smoothing
    setDisplayedHopInterval(prev => prev * (1 - alpha) + hopInterval * alpha);
  }, [hopInterval, mediantTree]);

  // ── Stability detection ─────────────────────────────────────────────
  // Stable when mediant tree has converged to depth ≥ 4 AND lock is confirmed
  const isStable = locked &&
    mediantTree.some(n => n.active && n.depth >= 4) &&
    mediantRatio.q > 0;

  const gaugeColor = isStable ? '#00ff88' : '#00ccff';

  return (
    <div className="panel flex flex-col h-full p-2 gap-2 overflow-hidden">
      <div className="font-orbitron text-[10px] font-bold tracking-widest shrink-0"
           style={{ color: 'var(--cyan)' }}>
        LOCK STATUS
      </div>

      {/* ── Lock Gauge ──────────────────────────────────────────────── */}
      <div className="shrink-0 flex flex-col items-center">
        <div style={{ width: 110, height: 110 }}>
          <LockGauge progress={lockProgress} locked={locked} lockTime={lockTime} />
        </div>
      </div>

      {/* ── Chord bars ──────────────────────────────────────────────── */}
      <div className="shrink-0">
        <div className="font-mono-tech text-[8px] mb-1.5"
             style={{ color: 'var(--white-dim)' }}>ISOMORPHIC CHORD</div>
        <ChordBars chord={chord} />
      </div>

      <div style={{ height: 1, background: 'rgba(30,74,122,0.4)' }} className="shrink-0"/>

      {/* ── Next hop speedometer ──────────────────────────────────── */}
      <div className="shrink-0">
        <div className="font-mono-tech text-[8px] mb-1"
             style={{ color: 'var(--white-dim)' }}>NEXT HOP PREDICTION</div>
        <div className="flex gap-2 items-end">
          <div style={{ width: 110, height: 62, flexShrink: 0 }}>
            <Speedometer value={displayedHopInterval} max={150} label="HOP INTERVAL" unit="ms"
                         color={gaugeColor} stable={isStable}/>
          </div>
          <div className="flex flex-col gap-0.5 text-[8px] font-mono-tech flex-1">
            <div style={{ color: 'var(--white-dim)' }}>
              r₁₁′ = <span style={{ color: '#4488ff', fontWeight: 'bold' }}>{predictedChord.r11}</span>
            </div>
            <div style={{ color: 'var(--white-dim)' }}>
              r₁₃′ = <span style={{ color: '#00bbdd', fontWeight: 'bold' }}>{predictedChord.r13}</span>
            </div>
            <div style={{ color: 'var(--white-dim)' }}>
              r₁₇′ = <span style={{ color: '#00ff88', fontWeight: 'bold' }}>{predictedChord.r17}</span>
            </div>
            <div className="mt-0.5" style={{ color: 'rgba(100,140,180,0.6)' }}>
              ratio {mediantRatio.p}/{mediantRatio.q}
            </div>
            {isStable && (
              <div className="mt-1 font-bold text-[9px]"
                   style={{ color: '#00ff88', letterSpacing: '0.1em' }}>
                ● STABLE
              </div>
            )}
          </div>
        </div>
      </div>

      <div style={{ height: 1, background: 'rgba(30,74,122,0.4)' }} className="shrink-0"/>

      {/* ── Mediant Reflex Arc ────────────────────────────────────── */}
      <div className="flex-1 min-h-0 overflow-hidden">
        <div className="font-mono-tech text-[8px] mb-1"
             style={{ color: 'var(--white-dim)' }}>
          MEDIANT REFLEX ARC
        </div>
        <div className="space-y-1 overflow-hidden">
          {mediantTree.slice(0, 7).map((node, i) => (
            <div key={i} className="flex items-center gap-1.5">
              <span className="font-mono-tech text-[7px] w-3"
                    style={{ color: 'rgba(100,140,180,0.5)' }}>{node.depth}</span>
              <div className="flex-1 h-1 rounded-full overflow-hidden"
                   style={{ background: 'rgba(10,20,40,0.8)' }}>
                <div className="h-full rounded-full"
                     style={{
                       width: `${Math.min(100,(node.depth/5)*100+5)}%`,
                       background: node.active
                         ? 'linear-gradient(90deg,#0066aa,#00ccff)'
                         : 'rgba(30,58,95,0.6)',
                     }}/>
              </div>
              <span className="font-mono-tech text-[9px] font-bold min-w-[36px] text-right"
                    style={{ color: node.active ? 'var(--cyan)' : 'rgba(30,74,122,0.9)' }}>
                {node.p}/{node.q}
              </span>
              {node.active && (
                <span className="text-[6px]" style={{ color: '#00aa55' }}>●</span>
              )}
            </div>
          ))}
        </div>
        <div className="font-mono-tech text-[7px] mt-1 text-center"
             style={{ color: 'rgba(100,140,180,0.5)' }}>
          ≈ {mediantRatio.q > 0 ? (mediantRatio.p/mediantRatio.q).toFixed(4) : '—'} · O(log₂ n)
        </div>
      </div>

      {/* ── Phase / cycle ────────────────────────────────────────── */}
      <div className="shrink-0">
        <div className="flex gap-0.5 mb-1">
          {[0,1,2,3,4].map(i => (
            <div key={i} className="flex-1 h-1 rounded-sm transition-all duration-300"
                 style={{
                   background: i < phaseIndex ? '#0066aa' :
                               i === phaseIndex ? 'var(--cyan)' : 'rgba(10,20,40,0.8)',
                   boxShadow: i === phaseIndex ? '0 0 4px var(--cyan)' : 'none',
                 }}/>
          ))}
        </div>
        <div className="font-mono-tech text-[8px]" style={{ color: 'var(--white-dim)' }}>
          Cycle {cycleCount+1} · {phaseName}
        </div>
      </div>

      {/* ── Dev panel ────────────────────────────────────────────── */}
      {devMode && (
        <div className="shrink-0 rounded p-1.5 font-mono-tech text-[7px]"
             style={{ background: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255,170,0,0.3)' }}>
          <div className="font-bold mb-0.5" style={{ color: 'var(--amber)' }}>DEV (~)</div>
          <div style={{ color: 'var(--white-dim)' }}>
            Seed: 0x{seed.toString(16).toUpperCase().padStart(8,'0')}
          </div>
          <div style={{ color: 'var(--white-dim)' }}>t: {state.simTime.toFixed(2)}s</div>
          <div style={{ color: 'var(--white-dim)' }}>Lock: {(lockProgress*100).toFixed(1)}%</div>
          {hitCounts && (
            <div style={{ color: 'rgba(100,140,180,0.6)' }}>
              Top: {Array.from(hitCounts).map((h,i)=>({h,i}))
                .sort((a,b)=>b.h-a.h).slice(0,3)
                .map(({h,i})=>`(${i%RING_A},${Math.floor(i/RING_A)}):${h}`)
                .join(' ')}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
