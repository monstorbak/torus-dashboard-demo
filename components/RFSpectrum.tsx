'use client';
import { useRef, useEffect } from 'react';
import type { SimulatorState } from '@/lib/isomorphSimulator';

interface Props { state: SimulatorState; }

const WATERFALL_ROWS = 80;

// Navy-to-cyan-to-white heat palette
function heatColor(v: number): [number, number, number] {
  const stops: [number, number, number, number][] = [
    [0,    0,   8,  20],
    [0.15, 0,  30,  70],
    [0.35, 0,  80, 160],
    [0.55, 0, 180, 220],
    [0.75, 80, 220, 255],
    [0.9, 200, 240, 255],
    [1.0, 255, 255, 255],
  ];
  for (let i = 1; i < stops.length; i++) {
    const [t0, r0, g0, b0] = stops[i-1];
    const [t1, r1, g1, b1] = stops[i];
    if (v <= t1) {
      const t = (v - t0) / (t1 - t0);
      return [r0 + (r1-r0)*t, g0 + (g1-g0)*t, b0 + (b1-b0)*t];
    }
  }
  return [255, 255, 255];
}

export default function RFSpectrum({ state }: Props) {
  const fftRef      = useRef<HTMLCanvasElement>(null);
  const waterfallRef = useRef<HTMLCanvasElement>(null);
  const wfImgRef    = useRef<ImageData | null>(null);

  // FFT
  useEffect(() => {
    const c = fftRef.current; if (!c) return;
    const ctx = c.getContext('2d')!;
    const W = c.width, H = c.height;
    ctx.clearRect(0, 0, W, H);
    ctx.imageSmoothingEnabled = false;
    ctx.textRendering = 'geometricPrecision';   // forces crisp text on canvas

    // Grid lines
    ctx.strokeStyle = 'rgba(30,58,95,0.6)'; ctx.lineWidth = 0.5;
    for (let i = 0; i <= 4; i++) {
      const y = H - (H * i / 4);
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    for (let i = 0; i <= 6; i++) {
      const x = W * i / 6;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }

    const sp = state.spectrum;
    const n  = sp.length;
    const bw = W / n;

    // Filled area under curve
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let i = 0; i < n; i++) {
      ctx.lineTo(i * bw + bw/2, H - sp[i] * H);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, 'rgba(0,180,255,0.5)');
    grad.addColorStop(1, 'rgba(0,40,80,0.1)');
    ctx.fillStyle = grad;
    ctx.fill();

    // White line on top
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(180,230,255,0.9)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < n; i++) {
      const x = i * bw + bw/2, y = H - sp[i] * H;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Peak markers
    ctx.fillStyle = '#00d4ff'; ctx.font = 'bold 9px monospace';
    const peaks: number[] = [];
    for (let i = 2; i < n - 2; i++) {
      if (sp[i] > sp[i-1] && sp[i] > sp[i+1] && sp[i] > 0.4) peaks.push(i);
    }
    for (const p of peaks.slice(0, 3)) {
      const x = p * bw; const y = H - sp[p] * H - 4;
      ctx.beginPath(); ctx.arc(x, H - sp[p]*H, 2.5, 0, Math.PI*2); ctx.fill();
    }

    // SNR
    const snrC = state.signalSnr > 10 ? '#00ff88' : state.signalSnr > 0 ? '#ffaa00' : '#ff6644';
    ctx.fillStyle = snrC;
    ctx.font = 'bold 13px "Share Tech Mono", monospace';
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
    ctx.fillText(`SNR ${state.signalSnr.toFixed(1)} dB`, W - 88, 16);
    ctx.fillStyle = 'rgba(100,140,180,0.7)'; ctx.font = '8px monospace';
    ctx.fillText('0 dBm', 3, 10);
    ctx.fillText('-120', 3, H - 3);
  }, [state.spectrum, state.signalSnr]);

  // Waterfall
  useEffect(() => {
    const c = waterfallRef.current; if (!c) return;
    const ctx = c.getContext('2d')!;
    const W = c.width, H = c.height;

    if (wfImgRef.current) {
      ctx.putImageData(wfImgRef.current, 0, 1);
    }

    const row = state.waterfallRow;
    const img = ctx.createImageData(W, 1);
    for (let i = 0; i < W; i++) {
      const bin = Math.floor((i / W) * row.length);
      const [r, g, b] = heatColor(row[bin]);
      img.data[i*4]   = r;
      img.data[i*4+1] = g;
      img.data[i*4+2] = b;
      img.data[i*4+3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    wfImgRef.current = ctx.getImageData(0, 0, W, H);
  }, [state.waterfallRow]);

  const freqLabels = ['2.40','2.45','2.50','2.55','2.60','2.65','2.70'];

  return (
    <div className="panel flex flex-col h-full p-2 gap-1.5">
      {/* Title */}
      <div className="flex items-center justify-between shrink-0">
        <span className="font-orbitron text-[10px] font-bold tracking-widest"
              style={{ color: 'var(--cyan)' }}>INPUT RF SPECTRUM</span>
        <span className="font-mono-tech text-[8px]" style={{ color: 'var(--white-dim)' }}>
          300 MHz IBW · RBW 1 MHz
        </span>
      </div>

      {/* FFT */}
      <div className="flex-1 min-h-0">
        <canvas ref={fftRef} className="w-full h-full" width={380} height={140} />
      </div>

      {/* Freq axis */}
      <div className="flex justify-between shrink-0"
           style={{ color: 'var(--white-dim)', fontSize: 8, fontFamily: 'monospace' }}>
        {freqLabels.map(f => <span key={f}>{f}</span>)}
      </div>

      {/* Waterfall */}
      <div className="shrink-0">
        <div className="font-mono-tech text-[8px] mb-0.5" style={{ color: 'var(--white-dim)' }}>
          WATERFALL ▾ time
        </div>
        <canvas ref={waterfallRef} className="w-full rounded" width={380} height={60} />
      </div>

      {/* Phase banner */}
      <div className="shrink-0 text-center font-mono-tech text-[9px] py-0.5 rounded"
           style={{
             background: state.phaseIndex === 0 ? 'rgba(255,68,68,0.08)' : 'rgba(0,180,255,0.08)',
             border: `1px solid ${state.phaseIndex === 0 ? 'rgba(255,68,68,0.3)' : 'rgba(0,212,255,0.3)'}`,
             color: state.phaseIndex === 0 ? '#ff6644' : 'var(--cyan)',
           }}>
        {state.phaseIndex === 0
          ? `⚡ BROADBAND CHAOS · ${state.activeNodes.length} random nodes`
          : `🔒 CHORD {${state.chord.r11}, ${state.chord.r13}, ${state.chord.r17}} · ${state.phaseName}`}
      </div>
    </div>
  );
}
