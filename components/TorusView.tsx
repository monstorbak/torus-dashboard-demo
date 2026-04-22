'use client';
/**
 * TorusView — 3D Torus with Three.js
 * Metallic copper-toned torus with glowing cyan ring beneath.
 * Nodes at (r11, r13) positions on torus surface.
 * Hero visual element — driven 1:1 by simulator state.
 */
import { useEffect, useRef, useState } from 'react';
import type { SimulatorState } from '@/lib/isomorphSimulator';
import { RING_A, RING_B } from '@/lib/isomorphSimulator';

interface Props { state: SimulatorState; paused: boolean; }

// Convert torus coordinates to 3D position
function torusPos(u: number, v: number, R = 1.8, r = 0.65) {
  return [
    (R + r * Math.cos(v)) * Math.cos(u),
    r * Math.sin(v),
    (R + r * Math.cos(v)) * Math.sin(u),
  ] as [number, number, number];
}

export default function TorusView({ state, paused }: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const glRef    = useRef<{
    renderer: any; scene: any; camera: any;
    torusOuter: any; torusInner: any; glowRing: any;
    nodes: any[]; traceGroup: any;
    angle: number; raf: number; THREE: any;
    specLight: any;
  } | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  // Init scene once
  useEffect(() => {
    if (!mountRef.current || glRef.current) return;
    let alive = true;

    import('three').then(THREE => {
      if (!alive || !mountRef.current) return;
      const el = mountRef.current;
      const W = el.clientWidth || 380, H = el.clientHeight || 320;

      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
      renderer.setSize(W, H);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setClearColor(0x000000, 0);
      el.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(42, W / H, 0.1, 100);
      camera.position.set(0, 1.8, 5.2);
      camera.lookAt(0, 0, 0);

      // Lighting
      const ambient = new THREE.AmbientLight(0x0a1428, 0.8);
      scene.add(ambient);
      const keyLight = new THREE.DirectionalLight(0x4488cc, 1.2);
      keyLight.position.set(3, 5, 3);
      scene.add(keyLight);
      const fillLight = new THREE.PointLight(0x00aaff, 0.8, 15);
      fillLight.position.set(-3, -2, 2);
      scene.add(fillLight);
      const rimLight = new THREE.PointLight(0x002244, 0.5, 10);
      rimLight.position.set(0, -4, 0);
      scene.add(rimLight);

      // ── Specular highlight light — small bright point that creates a
      //    moving glint on the metallic surface as the torus rotates
      const specLight = new THREE.PointLight(0xaaddff, 2.5, 8);
      specLight.position.set(2.5, 2.0, 2.0);
      scene.add(specLight);

      // ── Torus — outer solid (metallic navy-blue with strong specular) ──
      const torusGeo = new THREE.TorusGeometry(1.8, 0.65, 48, 120);
      const torusMat = new THREE.MeshPhongMaterial({
        color: 0x1a3050,
        specular: 0x88ccff,     // cool blue-white specular
        shininess: 80,          // tight specular lobe = crisp highlight
        emissive: 0x000000,
        reflectivity: 0.6,
      });
      const torusOuter = new THREE.Mesh(torusGeo, torusMat);
      scene.add(torusOuter);

      // ── Torus wireframe overlay ──────────────────────────────────────
      const wireMat = new THREE.MeshBasicMaterial({
        color: 0x1e4a7a,
        wireframe: true,
        transparent: true,
        opacity: 0.18,
      });
      const torusWire = new THREE.Mesh(
        new THREE.TorusGeometry(1.8, 0.65, 16, 60), wireMat
      );
      scene.add(torusWire);

      // ── Glow ring beneath torus ──────────────────────────────────────
      // Flat ring disc with emissive cyan glow
      const ringGeo = new THREE.RingGeometry(1.4, 2.4, 64);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x00aaff,
        transparent: true,
        opacity: 0.0,
        side: THREE.DoubleSide,
      });
      const glowRing = new THREE.Mesh(ringGeo, ringMat);
      glowRing.rotation.x = -Math.PI / 2;
      glowRing.position.y = -0.7;
      scene.add(glowRing);

      // Second, bigger diffuse halo
      const haloGeo = new THREE.RingGeometry(1.0, 3.5, 64);
      const haloMat = new THREE.MeshBasicMaterial({
        color: 0x0066cc,
        transparent: true,
        opacity: 0.0,
        side: THREE.DoubleSide,
      });
      const haloMesh = new THREE.Mesh(haloGeo, haloMat);
      haloMesh.rotation.x = -Math.PI / 2;
      haloMesh.position.y = -0.75;
      scene.add(haloMesh);
      (glowRing as any).halo = haloMesh;

      // ── Node spheres ──────────────────────────────────────────────────
      const nodeGeo = new THREE.SphereGeometry(0.045, 8, 8);
      const nodes: any[] = [];
      for (let xi = 0; xi < RING_A; xi++) {
        for (let yi = 0; yi < RING_B; yi++) {
          const mat = new THREE.MeshStandardMaterial({
            color: 0x1a6080,
            emissive: 0x000000,
            metalness: 0.5,
            roughness: 0.3,
          });
          const mesh = new THREE.Mesh(nodeGeo, mat);
          const u = (xi / RING_A) * Math.PI * 2;
          const v = (yi / RING_B) * Math.PI * 2;
          const [px, py, pz] = torusPos(u, v);
          mesh.position.set(px, py, pz);
          mesh.userData = { xi, yi, u, v };
          scene.add(mesh);
          nodes.push(mesh);
        }
      }

      // ── Trace group ───────────────────────────────────────────────────
      const traceGroup = new THREE.Group();
      scene.add(traceGroup);

      // Store refs
      glRef.current = {
        renderer, scene, camera,
        torusOuter, torusInner: torusWire, glowRing,
        nodes, traceGroup,
        angle: 0, raf: 0, THREE,
        specLight,
      };

      // Resize observer
      const ro = new ResizeObserver(() => {
        const w = el.clientWidth, h = el.clientHeight;
        if (w && h) {
          renderer.setSize(w, h);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
        }
      });
      ro.observe(el);

      // Render loop
      const clock = new THREE.Clock();
      let elapsed = 0;
      function animate() {
        const gl = glRef.current;
        if (!gl) return;
        gl.raf = requestAnimationFrame(animate);
        const delta = clock.getDelta();
        const s = stateRef.current;
        const isPaused = pausedRef.current;

        // Slow rotation (0.002–0.003 rad/frame per spec)
        if (!isPaused) {
          gl.angle += delta * 0.25; // ~0.004 rad/frame at 60fps
          elapsed += delta;
        }

        // Gentle breathing scale: 1.0 ↔ 1.015 over 8s
        const breathScale = 1.0 + 0.015 * Math.sin((elapsed / 8) * Math.PI * 2);
        torusOuter.scale.setScalar(breathScale);
        torusWire.scale.setScalar(breathScale);

        // Orbit the specular highlight slowly — creates a moving glint on the torus
        const specAngle = elapsed * 0.6;
        gl.specLight.position.set(
          2.5 * Math.cos(specAngle),
          2.0,
          2.5 * Math.sin(specAngle),
        );

        // Apply rotation to torus and nodes
        const rot = gl.angle;
        torusOuter.rotation.y = rot;
        torusWire.rotation.y = rot;

        // Node positions rotate with torus
        for (const mesh of gl.nodes) {
          const { u, v } = mesh.userData;
          const [px, py, pz] = torusPos(u, v);
          const cosR = Math.cos(rot), sinR = Math.sin(rot);
          mesh.position.set(
            px * cosR - pz * sinR, py, px * sinR + pz * cosR
          );
        }

        // Update node colors from sim state
        const nodeMap = new Map<string, number>();
        for (const n of s.activeNodes) nodeMap.set(`${n.x},${n.y}`, n.intensity);

        for (const mesh of gl.nodes) {
          const { xi, yi } = mesh.userData;
          const intensity = nodeMap.get(`${xi},${yi}`) ?? 0;
          const mat = mesh.material;

          if (intensity > 0.6) {
            mat.color.setHex(0xffffff);
            mat.emissive.setHex(0x4499ff);
            mat.emissiveIntensity = intensity * 1.5;
            mesh.scale.setScalar(1.8 + intensity * 1.2);
          } else if (intensity > 0.05) {
            mat.color.setHex(0x44aaff);
            mat.emissive.setHex(0x0066aa);
            mat.emissiveIntensity = intensity * 0.8;
            mesh.scale.setScalar(1 + intensity * 0.8);
          } else {
            mat.color.setHex(0x1a4a6a);
            mat.emissive.setHex(0x000000);
            mat.emissiveIntensity = 0;
            mesh.scale.setScalar(0.9);
          }
        }

        // Update trace lines
        for (const child of [...gl.traceGroup.children]) {
          gl.traceGroup.remove(child);
        }
        const activeNodes = s.activeNodes.filter(n => n.intensity > 0.25);
        if (activeNodes.length >= 2) {
          const points = activeNodes.map(n => {
            const u = (n.x / RING_A) * Math.PI * 2;
            const v = (n.y / RING_B) * Math.PI * 2;
            const [px, py, pz] = torusPos(u, v);
            const cosR = Math.cos(rot), sinR = Math.sin(rot);
            return new THREE.Vector3(px * cosR - pz * sinR, py, px * sinR + pz * cosR);
          });
          const lineGeo = new THREE.BufferGeometry().setFromPoints(points);
          const lineMat = new THREE.LineBasicMaterial({
            color: s.locked ? 0x00ff88 : 0x00ccff,
            transparent: true,
            opacity: 0.8,
          });
          gl.traceGroup.add(new THREE.Line(lineGeo, lineMat));
        }

        // Glow ring intensity based on lock state
        const glowIntensity = s.locked ? 0.55 : s.lockProgress * 0.3;
        (glowRing.material as any).opacity = glowIntensity;
        (glowRing as any).halo.material.opacity = glowIntensity * 0.4;

        // Update key light color based on phase
        const colors = [0x1a2a3a, 0x1a3a5a, 0x2a4a7a, 0x00aaff, 0x00ff88];
        keyLight.color.setHex(colors[Math.min(s.phaseIndex, 4)]);
        keyLight.intensity = 1.0 + s.lockProgress * 0.8;

        renderer.render(scene, camera);
      }
      animate();

      return () => { ro.disconnect(); };
    });

    return () => {
      alive = false;
      if (glRef.current) {
        cancelAnimationFrame(glRef.current.raf);
        glRef.current.renderer.dispose();
        if (mountRef.current && glRef.current.renderer.domElement.parentNode === mountRef.current) {
          mountRef.current.removeChild(glRef.current.renderer.domElement);
        }
        glRef.current = null;
      }
    };
  }, []);

  return (
    <div className="panel flex flex-col h-full p-2 gap-1"
         style={state.locked ? {
           boxShadow: `0 0 0 1px rgba(0,255,136,0.4), 0 0 16px rgba(0,255,136,0.15)`,
         } : {}}>
      <div className="flex items-center justify-between shrink-0">
        <span className="font-orbitron text-[10px] font-bold tracking-widest"
              style={{ color: 'var(--cyan)' }}>3D TOROIDAL MANIFOLD</span>
        <span className="font-mono-tech text-[8px]" style={{ color: 'var(--white-dim)' }}>
          Abstract → Physical (1:1)
        </span>
      </div>

      <div ref={mountRef} className="flex-1 min-h-0 rounded overflow-hidden"
           style={{ background: 'radial-gradient(ellipse at center, #060e1e 0%, #020609 70%)' }}/>

      {/* Chord overlay */}
      <div className="shrink-0 flex justify-between font-mono-tech text-[9px] px-1">
        {[
          {l:'r₁₁', v:state.chord.r11, c:'#4488ff'},
          {l:'r₁₃', v:state.chord.r13, c:'#00bbdd'},
          {l:'r₁₇', v:state.chord.r17, c:'#00ff88'},
        ].map(({l,v,c}) => (
          <span key={l} style={{ color: 'var(--white-dim)' }}>
            {l}=<span style={{ color: c, fontWeight: 'bold' }}>{v}</span>
          </span>
        ))}
        <span style={{
          color: state.locked ? 'var(--green-lock)' :
                 state.lockStatus === 'acquiring' ? 'var(--amber)' : 'var(--white-dim)',
          fontWeight: 'bold',
        }}>
          {state.locked ? '🔒 LOCKED' : state.lockStatus === 'acquiring' ? '⟳' : '◎'}
        </span>
      </div>

      <div className="shrink-0 text-center font-mono-tech text-[9px] py-0.5 rounded"
           style={{
             background: state.locked ? 'rgba(0,255,136,0.07)' : 'rgba(0,180,255,0.05)',
             border: `1px solid ${state.locked ? 'rgba(0,255,136,0.25)' : 'rgba(0,180,255,0.2)'}`,
             color: state.locked ? 'var(--green-lock)' : 'var(--cyan)',
           }}>
        {state.locked
          ? `O(1) lock confirmed · ${state.lockTime.toFixed(1)} ms`
          : `${state.phaseName} · Phase ${state.phaseIndex + 1}/5`}
      </div>
    </div>
  );
}
