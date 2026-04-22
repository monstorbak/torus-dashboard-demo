'use client';
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { IsomorphSimulator, PHASE_DURATIONS, PHASE_NAMES } from '@/lib/isomorphSimulator';
import type { SimulatorState } from '@/lib/isomorphSimulator';

const RFSpectrum = dynamic(() => import('@/components/RFSpectrum'), { ssr: false });
const PCBView    = dynamic(() => import('@/components/PCBView'),    { ssr: false });
const TorusView  = dynamic(() => import('@/components/TorusView'),  { ssr: false });
const LockStatus = dynamic(() => import('@/components/LockStatus'), { ssr: false });

function useUTCClock() {
  const [t, setT] = useState('');
  useEffect(() => {
    const tick = () => setT(new Date().toISOString().slice(11,19) + ' UTC');
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  return t;
}

const SIM = new IsomorphSimulator(0xDEADBEEF);
const LOOP = PHASE_DURATIONS.reduce((a,b) => a+b, 0);

export default function Dashboard() {
  const [state, setState]      = useState<SimulatorState | null>(null);
  const [paused, setPaused]    = useState(false);
  const [dev, setDev]          = useState(false);
  const [captions, setCaptions] = useState(true);
  const [freezeFrame, setFreezeFrame] = useState(false);
  const freezeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rafRef  = useRef<number>(0);
  const lastRef = useRef(0);
  const utc = useUTCClock();

  // RAF loop
  useEffect(() => {
    function loop(now: number) {
      rafRef.current = requestAnimationFrame(loop);
      if (paused || now - lastRef.current < 14) return;
      lastRef.current = now;
      setState(SIM.tick());
    }
    rafRef.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafRef.current);
  }, [paused]);

  // Keys
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === 'p' || e.key === 'P') setPaused(p => !p);
      else if ((e.key === 'n' || e.key === 'N') && state)
        SIM.skipToPhase((state.phaseIndex + 1) % 5);
      else if (e.key === '`' || e.key === '~') setDev(d => !d);
      else if (e.key === 'c' || e.key === 'C') setCaptions(c => !c);
      else if (e.key === 'f' || e.key === 'F')
        !document.fullscreenElement
          ? document.documentElement.requestFullscreen().catch(()=>{})
          : document.exitFullscreen().catch(()=>{});
      else if (e.key === 's' || e.key === 'S') {
        // Still frame — pause 1.5s and brighten active path
        setFreezeFrame(true);
        setPaused(true);
        if (freezeTimerRef.current) clearTimeout(freezeTimerRef.current);
        freezeTimerRef.current = setTimeout(() => {
          setFreezeFrame(false);
          setPaused(false);
        }, 1500);
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [state]);

  // Auto-fullscreen
  useEffect(() => {
    const t = setTimeout(() =>
      document.documentElement.requestFullscreen().catch(()=>{}), 800);
    return () => clearTimeout(t);
  }, []);

  const locked   = state?.locked ?? false;
  const progress = state ? (state.simTime / LOOP) * 100 : 0;
  const phase    = state?.phaseIndex ?? 0;

  const captionLines = [
    'Noise Phase — Random energy distributed across all 143 coincidence nodes. No coherent trajectory.',
    'RF bias modulates three coprime VCRO rings (N=11, N=13, N=17). Phase residues shift.',
    'Coherent trajectory emerges on the torus. Charge accumulates at exact coincidence node.',
    'Kinetic Interlock engaged. Mediant Reflex Arc predicts next hop in constant time.',
    'Physics Validation — Zero static power confirmed. O(1) lock. Thermal bloom at active node.',
  ];

  return (
    <div className="w-screen h-screen overflow-hidden flex flex-col"
         style={{ background: 'var(--bg)', color: 'var(--white)' }}>

      {/* ══ HEADER ═══════════════════════════════════════════════════════ */}
      <header className="shrink-0 flex items-center justify-between px-4"
              style={{
                height: '7%',
                background: 'linear-gradient(180deg, #080f1e 0%, var(--bg-panel) 100%)',
                borderBottom: '1px solid var(--border)',
              }}>
        {/* Left */}
        <div className="flex items-center gap-3">
          <div className="font-orbitron text-sm font-black tracking-widest"
               style={{ color: 'var(--cyan)', textShadow: '0 0 12px var(--cyan)' }}>
            AUTOCOSM
          </div>
          <div style={{ width: 1, height: 28, background: 'var(--border)' }}/>
          <div className="font-rajdhani text-[11px] leading-tight">
            <div className="font-semibold" style={{ color: 'var(--white)' }}>
              ISOMORPH-023 · Prime Geometry Engine
            </div>
            <div style={{ color: 'var(--white-dim)' }}>
              Live Physics Demonstration · Hardware Emulation Mode
            </div>
          </div>
          {/* LIVE badge */}
          <div className="font-mono-tech text-[8px] font-bold px-2 py-0.5 rounded ml-2"
               style={{
                 background: 'rgba(0,40,10,0.8)',
                 border: '1px solid rgba(0,180,80,0.4)',
                 color: '#00cc66',
                 whiteSpace: 'nowrap',
               }}>
            LIVE PHYSICS ENGINE — NOT PRE-RENDERED
          </div>
        </div>

        {/* Center */}
        <div className="flex flex-col items-center gap-0.5">
          <div className="font-mono-tech text-[9px] font-bold px-3 py-0.5 rounded"
               style={{
                 background: 'rgba(60,0,0,0.5)',
                 border: '1px solid rgba(180,40,40,0.4)',
                 color: '#ff6666',
                 letterSpacing: '0.12em',
               }}>
            UNCLASSIFIED // FOR OFFICIAL USE ONLY
          </div>
          {state && (
            <div className="font-mono-tech text-[8px]" style={{ color: 'var(--white-dim)' }}>
              CYCLE {state.cycleCount+1} &nbsp;·&nbsp; {state.phaseName}
            </div>
          )}
        </div>

        {/* Right */}
        <div className="flex items-center gap-4">
          <div className="font-mono-tech text-[9px] leading-tight text-right"
               style={{ color: 'var(--white-dim)' }}>
            <div>{utc}</div>
            <div>10 MHz system clock</div>
          </div>
          {/* Kinetic LED */}
          <div className="flex items-center gap-1.5">
            <div style={{
              width: 10, height: 10, borderRadius: '50%',
              background: locked ? '#00ff88' : '#0d4028',
              boxShadow: locked ? '0 0 8px #00ff88, 0 0 16px #00ff88' : 'none',
              transition: 'all 0.3s',
            }}/>
            <span className="font-mono-tech text-[9px] font-bold"
                  style={{ color: locked ? '#00ff88' : 'var(--white-dim)' }}>
              Kinetic Interlock {locked ? 'ENGAGED' : 'ARMED'}
            </span>
          </div>
          {paused && (
            <span className="font-mono-tech text-[9px] font-bold"
                  style={{ color: 'var(--amber)' }}>⏸ PAUSED</span>
          )}
        </div>
      </header>

      {/* Loop progress */}
      <div className="shrink-0" style={{ height: 2, background: 'var(--bg-panel)' }}>
        <div style={{
          height: '100%',
          width: `${progress}%`,
          background: 'linear-gradient(90deg, #0066aa, var(--cyan))',
          boxShadow: '0 0 6px var(--cyan)',
          transition: 'width 0.1s linear',
        }}/>
      </div>

      {/* ══ MAIN PANELS (89% height) ══════════════════════════════════════ */}
      <main className="flex-1 min-h-0 flex gap-1 p-1">

        {/* LEFT 26%: RF Spectrum */}
        <div className="shrink-0" style={{ width: '26%' }}>
          {state && <RFSpectrum state={state} />}
        </div>

        {/* CENTER-LEFT 26%: 2D PCB */}
        <div className="shrink-0 relative" style={{
          width: '26%',
          filter: freezeFrame ? 'brightness(1.35) saturate(1.2)' : 'none',
          transition: 'filter 0.15s ease',
        }}>
          {state && <PCBView state={state} locked={locked} />}
          {/* Mapping bridge — pulsing arrows when locked */}
          <div className="absolute right-0 top-1/2 z-10 flex flex-col items-center gap-1"
               style={{ transform: 'translate(50%, -50%)' }}>
            {locked ? (
              <div className="flex flex-col items-center gap-0.5"
                   style={{ animation: 'pulse-glow 1.2s ease-in-out infinite' }}>
                <span style={{ color: '#00ff88', fontSize: 14, lineHeight: 1 }}>▶</span>
                <div className="font-mono-tech text-[6px] font-bold"
                     style={{
                       color: '#00ff88',
                       writingMode: 'vertical-rl',
                       background: 'var(--bg)',
                       padding: '2px 1px',
                       border: '1px solid rgba(0,255,136,0.4)',
                       borderRadius: 2,
                       boxShadow: '0 0 6px rgba(0,255,136,0.3)',
                     }}>
                  LIVE
                </div>
                <span style={{ color: '#00ff88', fontSize: 14, lineHeight: 1 }}>◀</span>
              </div>
            ) : (
              <div className="font-mono-tech text-[6px]"
                   style={{
                     color: 'var(--white-dim)',
                     writingMode: 'vertical-rl',
                     background: 'var(--bg)',
                     padding: '2px 1px',
                     border: '1px solid var(--border)',
                     borderRadius: 2,
                   }}>
                MAP
              </div>
            )}
          </div>
        </div>

        {/* CENTER-RIGHT 26%: 3D Torus */}
        <div className="shrink-0" style={{
          width: '26%',
          filter: freezeFrame ? 'brightness(1.35) saturate(1.2)' : 'none',
          transition: 'filter 0.15s ease',
        }}>
          {state && <TorusView state={state} paused={paused} />}
        </div>

        {/* RIGHT 22%: Lock Status */}
        <div className="flex-1 min-w-0"
             style={locked ? {
               borderRight: `2px solid rgba(0,255,136,0.5)`,
               boxShadow: `inset -4px 0 12px rgba(0,255,136,0.08)`,
               animation: 'pulse-glow 1.8s ease-in-out infinite',
             } : {}}>
          {state && <LockStatus state={state} devMode={dev} />}
        </div>
      </main>

      {/* ══ FOOTER ════════════════════════════════════════════════════════ */}
      <footer className="shrink-0 overflow-hidden"
              style={{
                height: '4%',
                borderTop: '1px solid var(--border)',
                background: 'var(--bg-panel)',
                display: 'flex',
                alignItems: 'center',
              }}>
        <div className="font-mono-tech text-[8px] whitespace-nowrap"
             style={{
               color: 'var(--white-dim)',
               animation: 'marquee 35s linear infinite',
             }}>
          &nbsp;&nbsp;&nbsp;
          2D PCBA ↔ 3D Manifold — Real-time synchronized visualization of exact hardware in
          ISOMORPH-023 patent · Passive analog front-end · Zero static power in interlocks ·
          O(1) lock · N₁₁ × N₁₃ × N₁₇ = 2,431 coincidence states · Kinetic Interlock engaged ·
          P = pause · N = next phase · S = still frame (1.5s) · C = captions · F = fullscreen · ` = dev panel
          &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;
        </div>
      </footer>

      {/* ══ PHASE CAPTION ════════════════════════════════════════════════ */}
      {/* Freeze-frame flash indicator */}
      {freezeFrame && (
        <div className="fixed top-[8%] left-1/2 z-50 font-mono-tech text-[10px] font-bold px-3 py-1 rounded"
             style={{
               transform: 'translateX(-50%)',
               background: 'rgba(0,255,136,0.12)',
               border: '1px solid rgba(0,255,136,0.5)',
               color: '#00ff88',
               letterSpacing: '0.15em',
             }}>
          ⏸ STILL FRAME — 1.5 s
        </div>
      )}

      {captions && state && (
        <div className="fixed bottom-12 left-1/2 z-50 font-mono-tech text-center"
             style={{
               transform: 'translateX(-50%)',
               background: 'rgba(7,11,20,0.92)',
               border: '1px solid rgba(0,180,255,0.3)',
               borderRadius: 6,
               padding: '8px 24px',
               color: 'var(--cyan)',
               maxWidth: 640,
               backdropFilter: 'blur(6px)',
               fontSize: 13,
               fontWeight: 500,
               textShadow: '0 1px 8px rgba(0,0,0,0.9), 0 0 20px rgba(0,180,255,0.3)',
               letterSpacing: '0.04em',
             }}>
          {captionLines[phase]}
        </div>
      )}
    </div>
  );
}
