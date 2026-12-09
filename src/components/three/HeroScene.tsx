'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

const GREEN = new THREE.Color('#15C45A');
const GLOW = new THREE.Color('#4ADE80');

/** Textura redonda e suave para os pontos brilharem (gerada em código, sem arquivo). */
function makeGlowTexture() {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(180,255,210,0.8)');
  grad.addColorStop(1, 'rgba(21,196,90,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

/**
 * Rede de pontos e linhas finas flutuando em um cubo de profundidade.
 * Pontos próximos ao cursor são atraídos; linhas surgem entre pontos vizinhos.
 */
function Network({ count, linkDist }: { count: number; linkDist: number }) {
  const BOX = useMemo(() => new THREE.Vector3(17, 10, 9), []);
  const maxSeg = count * 5;

  const data = useMemo(() => {
    const base = new Float32Array(count * 3);
    const phase = new Float32Array(count * 3);
    const speed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      base[i * 3] = (Math.random() - 0.5) * BOX.x;
      base[i * 3 + 1] = (Math.random() - 0.5) * BOX.y;
      base[i * 3 + 2] = (Math.random() - 0.5) * BOX.z - 1;
      phase[i * 3] = Math.random() * Math.PI * 2;
      phase[i * 3 + 1] = Math.random() * Math.PI * 2;
      phase[i * 3 + 2] = Math.random() * Math.PI * 2;
      speed[i] = 0.15 + Math.random() * 0.25;
    }
    return { base, phase, speed, pos: new Float32Array(base) };
  }, [count, BOX]);

  const texture = useMemo(() => makeGlowTexture(), []);
  const pointsRef = useRef<THREE.Points>(null);
  const linesRef = useRef<THREE.LineSegments>(null);
  const linePos = useMemo(() => new Float32Array(maxSeg * 6), [maxSeg]);
  const lineCol = useMemo(() => new Float32Array(maxSeg * 6), [maxSeg]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const { base, phase, speed, pos } = data;
    // posição do mouse no plano z=0 (em unidades da cena)
    const mx = (state.pointer.x * state.viewport.width) / 2;
    const my = (state.pointer.y * state.viewport.height) / 2;
    const R = 3.4;

    for (let i = 0; i < count; i++) {
      const s = speed[i];
      let x = base[i * 3] + Math.sin(t * s + phase[i * 3]) * 0.6;
      let y = base[i * 3 + 1] + Math.cos(t * s * 0.9 + phase[i * 3 + 1]) * 0.6;
      const z = base[i * 3 + 2] + Math.sin(t * s * 0.7 + phase[i * 3 + 2]) * 0.5;
      // atração ao cursor
      const dx = mx - x;
      const dy = my - y;
      const d = Math.hypot(dx, dy);
      if (d < R) {
        const pull = Math.pow(1 - d / R, 2) * 0.75;
        x += dx * pull;
        y += dy * pull;
      }
      // suaviza para os pontos "escorregarem" até o alvo
      pos[i * 3] += (x - pos[i * 3]) * 0.12;
      pos[i * 3 + 1] += (y - pos[i * 3 + 1]) * 0.12;
      pos[i * 3 + 2] += (z - pos[i * 3 + 2]) * 0.12;
    }

    // linhas entre vizinhos
    let seg = 0;
    const lim2 = linkDist * linkDist;
    for (let i = 0; i < count && seg < maxSeg; i++) {
      for (let j = i + 1; j < count && seg < maxSeg; j++) {
        const dx = pos[i * 3] - pos[j * 3];
        const dy = pos[i * 3 + 1] - pos[j * 3 + 1];
        const dz = pos[i * 3 + 2] - pos[j * 3 + 2];
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < lim2) {
          const a = 1 - Math.sqrt(d2) / linkDist;
          const o = seg * 6;
          linePos[o] = pos[i * 3];
          linePos[o + 1] = pos[i * 3 + 1];
          linePos[o + 2] = pos[i * 3 + 2];
          linePos[o + 3] = pos[j * 3];
          linePos[o + 4] = pos[j * 3 + 1];
          linePos[o + 5] = pos[j * 3 + 2];
          const k = a * 0.9;
          lineCol[o] = lineCol[o + 3] = GREEN.r * k;
          lineCol[o + 1] = lineCol[o + 4] = GREEN.g * k;
          lineCol[o + 2] = lineCol[o + 5] = GREEN.b * k;
          seg++;
        }
      }
    }

    const pGeo = pointsRef.current!.geometry;
    pGeo.attributes.position.needsUpdate = true;
    const lGeo = linesRef.current!.geometry;
    lGeo.attributes.position.needsUpdate = true;
    lGeo.attributes.color.needsUpdate = true;
    lGeo.setDrawRange(0, seg * 2);
  });

  return (
    <group>
      <points ref={pointsRef}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[data.pos, 3]} />
        </bufferGeometry>
        <pointsMaterial
          map={texture}
          size={0.32}
          sizeAttenuation
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          color={GLOW}
        />
      </points>
      <lineSegments ref={linesRef} frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[linePos, 3]} />
          <bufferAttribute attach="attributes-color" args={[lineCol, 3]} />
        </bufferGeometry>
        <lineBasicMaterial vertexColors transparent depthWrite={false} blending={THREE.AdditiveBlending} />
      </lineSegments>
    </group>
  );
}

/** Silhueta do "Z" da marca, extrudada com chanfro. Frente grafite brilhante, laterais em verde. */
function useZGeometry() {
  return useMemo(() => {
    const s = new THREE.Shape();
    const pts: [number, number][] = [
      [-1.5, 1.7], [1.5, 1.7], [1.5, 0.95], [-0.42, -0.95], [1.5, -0.95], [1.5, -1.7],
      [-1.5, -1.7], [-1.5, -0.95], [0.42, 0.95], [-1.5, 0.95],
    ];
    s.moveTo(pts[0][0], pts[0][1]);
    pts.slice(1).forEach(([x, y]) => s.lineTo(x, y));
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.8, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.08, bevelSegments: 4, curveSegments: 1 });
    g.center();
    return g;
  }, []);
}

/** Peça sólida pequena que orbita o Z: caixa chanfrada em grafite com uma face verde. */
function Satelite({ raio, vel, fase, tam }: { raio: number; vel: number; fase: number; tam: number }) {
  const ref = useRef<THREE.Group>(null);
  useFrame((state) => {
    const t = state.clock.elapsedTime * vel + fase;
    if (!ref.current) return;
    ref.current.position.set(Math.cos(t) * raio, Math.sin(t * 1.3) * 0.9, Math.sin(t) * raio * 0.6);
    ref.current.rotation.set(t * 0.8, t * 0.6, 0);
  });
  return (
    <group ref={ref} scale={tam}>
      <mesh>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial color="#1b2620" metalness={0.7} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0, 0.502]}>
        <planeGeometry args={[0.7, 0.7]} />
        <meshStandardMaterial color="#15C45A" roughness={0.45} metalness={0.1} />
      </mesh>
    </group>
  );
}

/** O "Z" da marca em 3D: gira devagar e acompanha o mouse. No celular fica menor e mais ao centro. */
function ZMark({ mobile }: { mobile: boolean }) {
  const { viewport } = useThree();
  const geo = useZGeometry();
  const group = useRef<THREE.Group>(null);
  const baseX = mobile ? viewport.width * 0.18 : viewport.width * 0.21;
  const scale = mobile ? 0.62 : Math.min(1.0, Math.max(0.65, viewport.width / 15));

  useFrame((state, dt) => {
    const t = state.clock.elapsedTime;
    const k = Math.min(1, dt * 2.5);
    if (!group.current) return;
    group.current.rotation.y += (Math.sin(t * 0.4) * 0.35 + state.pointer.x * 0.55 - group.current.rotation.y) * k;
    group.current.rotation.x += (-state.pointer.y * 0.3 + Math.sin(t * 0.3) * 0.06 - group.current.rotation.x) * k;
    group.current.position.x += (baseX + state.pointer.x * 0.3 - group.current.position.x) * k;
    group.current.position.y = Math.sin(t * 0.6) * 0.12;
  });

  return (
    <group ref={group} position={[baseX, 0, 0]} scale={scale}>
      <mesh geometry={geo}>
        <meshPhysicalMaterial attach="material-0" color="#27372d" metalness={0.5} roughness={0.5} clearcoat={0.25} clearcoatRoughness={0.6} />
        <meshStandardMaterial attach="material-1" color="#15C45A" metalness={0.4} roughness={0.35} emissive="#0b6b31" emissiveIntensity={0.6} />
      </mesh>
      {!mobile && (
        <>
          <Satelite raio={3.1} vel={0.35} fase={0} tam={0.42} />
          <Satelite raio={3.6} vel={0.25} fase={2.2} tam={0.28} />
          <Satelite raio={2.7} vel={0.45} fase={4.1} tam={0.2} />
        </>
      )}
    </group>
  );
}

function Scene({ mobile }: { mobile: boolean }) {
  return (
    <>
      <fog attach="fog" args={['#0A0C0B', 8, 22]} />
      <ambientLight intensity={0.55} />
      <directionalLight position={[-4, 5, 6]} intensity={2.6} color="#ffffff" />
      <pointLight position={[6, -2, 3]} intensity={18} color="#4ADE80" />
      <pointLight position={[-6, 3, -2]} intensity={14} color="#ffffff" />
      <Network count={mobile ? 30 : 90} linkDist={mobile ? 3.4 : 2.7} />
      <ZMark mobile={mobile} />
    </>
  );
}

/** Cena 3D da abertura. Só desenha enquanto está visível, para poupar bateria e processador. */
export default function HeroScene({ mobile }: { mobile: boolean }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(true);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    let inView = true;
    const update = () => setActive(inView && !document.hidden);
    const io = new IntersectionObserver(([e]) => {
      inView = e.isIntersecting;
      update();
    });
    io.observe(el);
    document.addEventListener('visibilitychange', update);
    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  return (
    <div ref={wrap} className="absolute inset-0" aria-hidden>
      <Canvas
        dpr={[1, mobile ? 1.25 : 1.6]}
        camera={{ position: [0, 0, 9], fov: 50 }}
        gl={{ antialias: !mobile, alpha: true, powerPreference: 'high-performance' }}
        frameloop={active ? 'always' : 'never'}
        onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}
      >
        <Scene mobile={mobile} />
      </Canvas>
    </div>
  );
}
