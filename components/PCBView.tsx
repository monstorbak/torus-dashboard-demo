'use client';
/**
 * PCBView — 2D Physical PCBA rendering
 * Photorealistic-style PCB using SVG with:
 *   - Deep green FR4 soldermask + specular highlight
 *   - Copper traces with bevel gradient
 *   - 143 MOSFET coincidence nodes
 *   - ACTIVE TRAJECTORY POLYLINE with animated electron-flow particles
 *   - Gold toroidal loopback traces on board edges (pulse when path wraps)
 *   - Flip-flop chip circles with token-position highlighting
 */
import { useMemo, useState, useEffect, useRef } from 'react';
import type { SimulatorState } from '@/lib/isomorphSimulator';
import { RING_A, RING_B } from '@/lib/isomorphSimulator';

interface Props { state: SimulatorState; locked?: boolean; }

const BW = 520, BH = 400;
const ML = 72, MR = 72, MT = 36, MB = 32;
const GW = BW - ML - MR, GH = BH - MT - MB;
const CW = GW / (RING_A - 1), CH = GH / (RING_B - 1);
const tx = (x: number) => ML + x * CW;
const ty = (y: number) => MT + y * CH;

interface HoverInfo { x: number; y: number; px: number; py: number; charge: number; hits: number; }

// Animated particle along a polyline path
function ElectronParticle({ points, delay, duration }: {
  points: string; delay: number; duration: number;
}) {
  return (
    <circle r="3" fill="#ffffff" opacity="0.9">
      <animateMotion
        dur={`${duration}s`}
        begin={`${delay}s`}
        repeatCount="indefinite"
        path={`M ${points}`}
      />
    </circle>
  );
}

export default function PCBView({ state, locked: lockedProp }: Props) {
  const [hover, setHover] = useState<HoverInfo | null>(null);
  const [dashOffset, setDashOffset] = useState(0);
  const rafRef = useRef<number>(0);

  // Animate dash offset for flowing electrons on the trajectory line
  useEffect(() => {
    let offset = 0;
    function tick() {
      rafRef.current = requestAnimationFrame(tick);
      offset = (offset - 0.8) % 18; // flow direction
      setDashOffset(offset);
    }
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, []);

  const locked = lockedProp ?? state.locked;

  const nodeMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const n of state.activeNodes) m.set(`${n.x},${n.y}`, n.intensity);
    return m;
  }, [state.activeNodes]);

  // Build ordered polyline points from activeNodes (simulator guarantees order during lock)
  const trajectoryPoints = useMemo(() => {
    if (state.activeNodes.length < 2) return '';
    return state.activeNodes
      .filter(n => n.intensity > 0.08)
      .map(n => `${tx(n.x).toFixed(1)},${ty(n.y).toFixed(1)}`)
      .join(' ');
  }, [state.activeNodes]);

  // Path string for animateMotion (M x,y L x,y L ...)
  const trajectoryPath = useMemo(() => {
    const pts = state.activeNodes.filter(n => n.intensity > 0.08);
    if (pts.length < 2) return '';
    return pts.map((n, i) =>
      `${i === 0 ? 'M' : 'L'} ${tx(n.x).toFixed(1)} ${ty(n.y).toFixed(1)}`
    ).join(' ');
  }, [state.activeNodes]);

  // Check if path uses toroidal wrap (x=0 or x=RING_A-1 or y=0 or y=RING_B-1)
  const pathUsesWrap = useMemo(() =>
    state.activeNodes.some(n => n.x === 0 || n.x === RING_A-1 || n.y === 0 || n.y === RING_B-1),
    [state.activeNodes]);

  const wrapOpacity = pathUsesWrap && locked ? 0.95 : 0.7;
  const wrapAnim    = pathUsesWrap && locked;

  // Chip circles
  const chipsA = useMemo(() =>
    Array.from({ length: RING_A }, (_, i) => {
      const a = (i / RING_A) * Math.PI * 2 - Math.PI / 2;
      return { x: 32 + 24 * Math.cos(a), y: BH/2 + 24 * Math.sin(a), i };
    }), []);

  const chipsB = useMemo(() =>
    Array.from({ length: RING_B }, (_, i) => {
      const a = (i / RING_B) * Math.PI * 2 - Math.PI / 2;
      return { x: BW - 32 + 28 * Math.cos(a), y: BH/2 + 28 * Math.sin(a), i };
    }), []);

  const activeA = new Set(state.activeNodes.map(n => n.x));
  const activeB = new Set(state.activeNodes.map(n => n.y));
  const tokenA  = state.chord.r11;
  const tokenB  = state.chord.r13;

  const trajectoryColor = locked ? '#00ff88' : '#00d4ff';

  return (
    <div className="panel flex flex-col h-full p-2 gap-1"
         style={locked ? { boxShadow: `0 0 0 1px ${trajectoryColor}44, 0 0 12px ${trajectoryColor}22` } : {}}>
      <div className="flex items-center justify-between shrink-0">
        <span className="font-orbitron text-[10px] font-bold tracking-widest"
              style={{ color: 'var(--cyan)' }}>ISOMORPH PCBA · 4-LAYER FR4</span>
        <span className="font-mono-tech text-[8px]" style={{ color: 'var(--white-dim)' }}>
          {RING_A}×{RING_B} = 143 nodes
        </span>
      </div>

      <div className="flex-1 min-h-0 relative rounded overflow-hidden"
           onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${BW} ${BH}`} className="w-full h-full">
          <defs>
            <pattern id="fr4" x="0" y="0" width="12" height="12" patternUnits="userSpaceOnUse">
              <rect width="12" height="12" fill="#0c2010"/>
              <line x1="0" y1="6" x2="12" y2="6" stroke="#0e2412" strokeWidth="0.8"/>
              <line x1="6" y1="0" x2="6" y2="12" stroke="#0e2412" strokeWidth="0.8"/>
            </pattern>
            <linearGradient id="gold-h" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#e8c840"/>
              <stop offset="60%" stopColor="#c8a020"/>
              <stop offset="100%" stopColor="#a07010"/>
            </linearGradient>
            {/* Specular highlight on board top edge */}
            <linearGradient id="pcb-specular" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%"   stopColor="rgba(255,255,255,0.06)"/>
              <stop offset="8%"   stopColor="rgba(255,255,255,0.02)"/>
              <stop offset="100%" stopColor="rgba(0,0,0,0)"/>
            </linearGradient>
            <filter id="node-glow" x="-120%" y="-120%" width="340%" height="340%">
              <feGaussianBlur in="SourceGraphic" stdDeviation="2.5" result="blur"/>
              <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
            </filter>
            <filter id="trace-glow" x="-60%" y="-60%" width="220%" height="220%">
              <feGaussianBlur in="SourceGraphic" stdDeviation="1.8" result="blur"/>
              <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
            </filter>
            <filter id="path-glow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur in="SourceGraphic" stdDeviation="4" result="blur"/>
              <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
            </filter>
            <filter id="bloom-hot" x="-200%" y="-200%" width="500%" height="500%">
              <feGaussianBlur in="SourceGraphic" stdDeviation="8" result="blur"/>
              <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
            </filter>
            <filter id="chip-glow" x="-100%" y="-100%" width="300%" height="300%">
              <feGaussianBlur in="SourceGraphic" stdDeviation="2" result="blur"/>
              <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
            </filter>
          </defs>

          {/* ── Board body ─────────────────────────────────────────── */}
          <rect x="0" y="0" width={BW} height={BH} rx="6" fill="url(#fr4)"/>
          <rect x="0" y="0" width={BW} height={BH} rx="6" fill="rgba(0,40,10,0.4)"
                stroke="#1a4020" strokeWidth="1"/>
          {/* Specular highlight — top edge */}
          <rect x="0" y="0" width={BW} height={BH} rx="6" fill="url(#pcb-specular)"/>
          {/* Inner grid area */}
          <rect x={ML-8} y={MT-6} width={GW+16} height={GH+12} rx="3"
                fill="rgba(0,20,5,0.4)" stroke="#1a3018" strokeWidth="0.5"/>

          {/* ── Gold loopback traces — pulse when path wraps ──────── */}
          {(['top','bottom','left','right'] as const).map(side => {
            const rects = {
              top:    { x: ML-6, y: 2,          w: GW+12, h: MT-8  },
              bottom: { x: ML-6, y: MT+GH+6,    w: GW+12, h: MB-6  },
              left:   { x: 2,    y: MT-6,        w: ML-10, h: GH+12 },
              right:  { x: ML+GW+8, y: MT-6,     w: MR-10, h: GH+12 },
            }[side];
            return (
              <g key={side}>
                <rect {...rects} rx="2" fill="rgba(200,160,32,0.10)"
                      stroke="url(#gold-h)" strokeWidth={wrapAnim ? 4 : 3}
                      opacity={wrapOpacity}>
                  {wrapAnim && (
                    <animate attributeName="opacity"
                      values={`${wrapOpacity};0.95;${wrapOpacity}`}
                      dur="2s" repeatCount="indefinite"/>
                  )}
                </rect>
              </g>
            );
          })}
          <text x={BW/2} y="12" textAnchor="middle" fill="#c8a040" fontSize="6"
                opacity="0.85" fontFamily="monospace">
            Physical Copper Torus Wrap — Zero Rollover Energy Cost
          </text>

          {/* ── Layer label — TOP of board ────────────────────────── */}
          <text x={BW/2} y={MT-8} textAnchor="middle" fill="#1a4020" fontSize="5.5"
                fontFamily="monospace">
            Layer 1 Top — Ring A (11-stage VCRO One-Hot Kinetic Counter)
          </text>

          {/* ── Ring B horizontal traces (Layer 4, cyan dashed) ──── */}
          {Array.from({length: RING_B}, (_, y) => {
            const isActive = activeB.has(y);
            return (
              <g key={`rb${y}`}>
                <line x1={tx(0)} y1={ty(y)} x2={tx(RING_A-1)} y2={ty(y)}
                      stroke={isActive ? '#006688' : '#003344'}
                      strokeWidth={isActive ? 1.5 : 1}
                      strokeDasharray="5,3" opacity="0.7"/>
                {isActive && (
                  <line x1={tx(0)} y1={ty(y)} x2={tx(RING_A-1)} y2={ty(y)}
                        stroke="#00aacc" strokeWidth="1.2" strokeDasharray="5,3"
                        opacity="0.45" filter="url(#trace-glow)"/>
                )}
                <text x={tx(RING_A-1)+5} y={ty(y)+3} fill="#1a3a28" fontSize="5"
                      fontFamily="monospace">B{y}</text>
              </g>
            );
          })}

          {/* ── Ring A vertical traces (Layer 1, copper/blue) ─────── */}
          {Array.from({length: RING_A}, (_, x) => {
            const isActive = activeA.has(x);
            return (
              <g key={`ra${x}`}>
                <line x1={tx(x)} y1={ty(0)} x2={tx(x)} y2={ty(RING_B-1)}
                      stroke={isActive ? '#1a4499' : '#0a1a44'}
                      strokeWidth={isActive ? 2 : 1.5} opacity="0.8"/>
                {isActive && (
                  <line x1={tx(x)} y1={ty(0)} x2={tx(x)} y2={ty(RING_B-1)}
                        stroke="#4488ff" strokeWidth="1.5" opacity="0.4"
                        filter="url(#trace-glow)"/>
                )}
                <text x={tx(x)} y={ty(0)-5} textAnchor="middle"
                      fill="#1a3344" fontSize="5" fontFamily="monospace">A{x}</text>
              </g>
            );
          })}

          {/* ── ACTIVE TRAJECTORY POLYLINE ─────────────────────────────── */}
          {trajectoryPoints && (
            <g>
              {/* Wide bloom glow pass */}
              <polyline points={trajectoryPoints}
                fill="none"
                stroke={trajectoryColor}
                strokeWidth="8"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.18"
                filter="url(#path-glow)"/>
              {/* Mid glow */}
              <polyline points={trajectoryPoints}
                fill="none"
                stroke={trajectoryColor}
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.35"/>
              {/* Core animated dashed line */}
              <polyline points={trajectoryPoints}
                fill="none"
                stroke={locked ? '#ffffff' : trajectoryColor}
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray="6,3"
                strokeDashoffset={dashOffset}
                opacity="0.95"/>
            </g>
          )}

          {/* ── Coincidence nodes (MOSFETs at intersections) ──────── */}
          {Array.from({length: RING_A}, (_, x) =>
            Array.from({length: RING_B}, (_, y) => {
              const intensity = nodeMap.get(`${x},${y}`) ?? 0;
              const isActive  = intensity > 0.05;
              const isHot     = intensity > 0.55;
              const nx = tx(x), ny = ty(y);
              const idx = x + y * RING_A;
              return (
                <g key={`n${x}-${y}`}
                   onMouseEnter={() => setHover({
                     x, y, px: nx, py: ny,
                     charge: state.resonanceMap?.[idx] ?? 0,
                     hits:   state.hitCounts?.[idx] ?? 0,
                   })}
                   style={{ cursor: 'crosshair' }}>
                  {/* Chip footprint — glows green when hot */}
                  <rect x={nx-4} y={ny-2.5} width={8} height={5}
                        fill={isHot ? 'rgba(0,255,136,0.12)' : '#071409'}
                        stroke={isActive ? (isHot ? '#00ff88' : '#1a4433') : '#0c1c10'}
                        strokeWidth={isHot ? 0.8 : 0.4} rx="0.5"/>
                  {/* Capacitor charge-fill animation — rises from bottom when hot */}
                  {isHot && (
                    <rect x={nx-3.5} y={ny+2.5} width={7} height={0}
                          fill={trajectoryColor} opacity={0.55} rx="0.3">
                      <animate attributeName="height"
                               values="0;5;0" dur="1.4s" repeatCount="indefinite"
                               calcMode="spline"
                               keySplines="0.4 0 0.6 1; 0.4 0 0.6 1"/>
                      <animate attributeName="y"
                               values={`${ny+2.5};${ny-2.5};${ny+2.5}`} dur="1.4s"
                               repeatCount="indefinite"
                               calcMode="spline"
                               keySplines="0.4 0 0.6 1; 0.4 0 0.6 1"/>
                    </rect>
                  )}
                  {/* Via holes */}
                  <circle cx={nx-2.5} cy={ny} r="0.8" fill="#050e07" stroke="#0a2010" strokeWidth="0.3"/>
                  <circle cx={nx+2.5} cy={ny} r="0.8" fill="#050e07" stroke="#0a2010" strokeWidth="0.3"/>
                  {/* Bloom on hot nodes */}
                  {isHot && (
                    <circle cx={nx} cy={ny} r={12}
                            fill={trajectoryColor} opacity={0.14 * intensity}
                            filter="url(#bloom-hot)"/>
                  )}
                  {/* Pulsing outer halo on hot nodes */}
                  {isHot && (
                    <circle cx={nx} cy={ny} r={7}
                            fill="none" stroke={trajectoryColor} strokeWidth="0.8"
                            opacity={intensity * 0.6}>
                      <animate attributeName="r" values="5;9;5" dur="1.2s" repeatCount="indefinite"/>
                      <animate attributeName="opacity"
                               values={`${intensity*0.6};${intensity*0.2};${intensity*0.6}`}
                               dur="1.2s" repeatCount="indefinite"/>
                    </circle>
                  )}
                  {/* Node dot */}
                  <circle cx={nx} cy={ny}
                          r={isHot ? 3.8 : isActive ? 2.6 : 1.4}
                          fill={isHot ? '#ffffff' : isActive ? trajectoryColor : '#0a2018'}
                          opacity={isActive ? Math.min(1, intensity*0.9+0.15) : 0.45}
                          filter={isHot ? 'url(#node-glow)' : undefined}/>
                  {/* Inner ring */}
                  {isActive && (
                    <circle cx={nx} cy={ny} r={isHot ? 5.5 : 4}
                            fill="none" stroke={trajectoryColor} strokeWidth="0.7"
                            opacity={intensity * 0.65}/>
                  )}
                  {/* Coordinate label (sparse) */}
                  {(x % 3 === 0 && y % 4 === 0) && (
                    <text x={nx+5} y={ny-3} fill="#142818" fontSize="4" fontFamily="monospace">
                      ({x},{y})
                    </text>
                  )}
                </g>
              );
            })
          )}

          {/* ── Animated electron particles on trajectory ─────────── */}
          {/* Particle radius 3.5–4.0 when locked (up from 2.4–3.2) for 4K visibility */}
          {trajectoryPath && state.activeNodes.length >= 2 && (
            <g opacity="0.92">
              {[0, 0.33, 0.66].map((d, i) => (
                <g key={i}>
                  {/* Glow halo around each particle */}
                  <circle r={locked ? 7 : 5.5}
                          fill={locked ? '#00ff88' : '#00aaff'}
                          opacity={locked ? 0.18 : 0.12}>
                    <animateMotion
                      dur={locked ? '0.9s' : '1.4s'}
                      begin={`${d * (locked ? 0.9 : 1.4)}s`}
                      repeatCount="indefinite">
                      <mpath xlinkHref="#traj-path"/>
                    </animateMotion>
                  </circle>
                  {/* Core particle — 4.0 locked, 3.5 acquiring */}
                  <circle r={locked ? 4.0 : 3.5}
                          fill={locked ? '#ffffff' : '#00d4ff'}
                          opacity={locked ? 0.98 : 0.85}>
                    <animateMotion
                      dur={locked ? '0.9s' : '1.4s'}
                      begin={`${d * (locked ? 0.9 : 1.4)}s`}
                      repeatCount="indefinite">
                      <mpath xlinkHref="#traj-path"/>
                    </animateMotion>
                  </circle>
                </g>
              ))}
              <path id="traj-path" d={trajectoryPath} fill="none" stroke="none"/>
            </g>
          )}

          {/* ── Flip-flop chips — Ring A circle (left) ───────────── */}
          <circle cx="32" cy={BH/2} r="24" fill="none" stroke="#1a3020"
                  strokeWidth="0.5" strokeDasharray="2,2" opacity="0.7"/>
          <text x="32" y={BH/2-38} textAnchor="middle" fill="#1a4028"
                fontSize="5.5" fontFamily="monospace">VCRO</text>
          <text x="32" y={BH/2-32} textAnchor="middle" fill="#1a4028"
                fontSize="4.5" fontFamily="monospace">Ring A (11)</text>
          {chipsA.map(({x, y, i}) => {
            const on = tokenA === i;
            return (
              <g key={`ca${i}`}>
                {on && (
                  <rect x={x-7} y={y-5} width={14} height={10}
                        fill={trajectoryColor} opacity={0.15}
                        filter="url(#chip-glow)" rx="2"/>
                )}
                <rect x={x-4.5} y={y-2.5} width={9} height={5}
                      fill={on ? '#091a28' : '#060d0a'}
                      stroke={on ? trajectoryColor : '#1a3020'}
                      strokeWidth={on ? 1.5 : 0.5} rx="0.5"/>
                <text x={x} y={y+1.8} textAnchor="middle"
                      fill={on ? trajectoryColor : '#1a3020'}
                      fontSize="3.5" fontFamily="monospace">{i}</text>
              </g>
            );
          })}

          {/* ── Flip-flop chips — Ring B circle (right) ──────────── */}
          <circle cx={BW-32} cy={BH/2} r="28" fill="none" stroke="#1a3020"
                  strokeWidth="0.5" strokeDasharray="2,2" opacity="0.7"/>
          <text x={BW-32} y={BH/2-44} textAnchor="middle" fill="#1a4028"
                fontSize="5.5" fontFamily="monospace">VCRO</text>
          <text x={BW-32} y={BH/2-38} textAnchor="middle" fill="#1a4028"
                fontSize="4.5" fontFamily="monospace">Ring B (13)</text>
          {chipsB.map(({x, y, i}) => {
            const on = tokenB === i;
            return (
              <g key={`cb${i}`}>
                {on && (
                  <rect x={x-7} y={y-5} width={14} height={10}
                        fill={trajectoryColor} opacity={0.15}
                        filter="url(#chip-glow)" rx="2"/>
                )}
                <rect x={x-4.5} y={y-2.5} width={9} height={5}
                      fill={on ? '#091a28' : '#060d0a'}
                      stroke={on ? '#00aacc' : '#1a3020'}
                      strokeWidth={on ? 1.5 : 0.5} rx="0.5"/>
                <text x={x} y={y+1.8} textAnchor="middle"
                      fill={on ? '#00bbdd' : '#1a3020'}
                      fontSize="3.5" fontFamily="monospace">{i}</text>
              </g>
            );
          })}

          {/* ── SCU chips ─────────────────────────────────────────── */}
          {[0.25,0.5,0.75].map((f, i) => {
            const bx = ML + GW*f, by = MT - 14;
            return (
              <g key={`scu${i}`}>
                <rect x={bx-7} y={by-4} width={14} height={8}
                      fill="#071409" stroke="#1a4020" strokeWidth="0.6" rx="1"/>
                <text x={bx} y={by+1.5} textAnchor="middle"
                      fill="#1a4020" fontSize="4" fontFamily="monospace">SCU{i}</text>
              </g>
            );
          })}
        </svg>

        {/* ── Node hover callout ────────────────────────────────── */}
        {hover && (
          <div className="absolute z-20 pointer-events-none rounded p-2 font-mono-tech text-[8px]"
               style={{
                 left: `${Math.min(hover.px / BW * 100 + 3, 58)}%`,
                 top:  `${Math.min(hover.py / BH * 100 - 5, 62)}%`,
                 background: 'rgba(7,11,20,0.95)',
                 border: '1px solid var(--cyan)',
                 color: 'var(--cyan)',
                 minWidth: 140,
                 backdropFilter: 'blur(4px)',
               }}>
            <div className="font-bold">Node ({hover.x},{hover.y})</div>
            <div style={{color:'var(--white-dim)'}}>Charge: {(hover.charge*3.3).toFixed(2)} V</div>
            <div style={{color:'rgba(100,140,180,0.55)', fontSize: 7, marginTop: 1}}>
              (scaled to 3.3 V logic rail — real hardware would show actual capacitor voltage)
            </div>
            <div style={{color:'var(--white-dim)'}}>Hits: {hover.hits}</div>
            <div className="mt-1 font-mono-tech text-[7px]"
                 style={{color:'rgba(100,140,180,0.7)', maxWidth:135}}>
              Series N-MOSFET · Active only when Ring A + Ring B tokens present
            </div>
            <div className="mt-0.5 font-mono-tech text-[7px]"
                 style={{color:'rgba(0,180,255,0.6)'}}>
              Also lit on 3D manifold at (u={((hover.x/RING_A)*360).toFixed(0)}°,
              v={((hover.y/RING_B)*360).toFixed(0)}°)
            </div>
          </div>
        )}
      </div>

      {/* Status bar */}
      <div className="shrink-0 text-center font-mono-tech text-[9px] py-0.5 rounded"
           style={{
             background: locked ? 'rgba(0,255,136,0.07)' : 'rgba(0,180,255,0.05)',
             border: `1px solid ${locked ? 'rgba(0,255,136,0.25)' : 'rgba(0,180,255,0.15)'}`,
             color: locked ? 'var(--green-lock)' : 'var(--cyan)',
           }}>
        {locked
          ? `⚡ KINETIC INTERLOCK · Node (${state.chord.r11},${state.chord.r13}) · ZERO STATIC POWER`
          : state.phaseIndex === 0
          ? 'AMBIENT — Random hits across physical copper'
          : `ACQUIRING · Chord {${state.chord.r11},${state.chord.r13},${state.chord.r17}}`}
      </div>
    </div>
  );
}
