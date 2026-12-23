import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import type { Design, Solid } from '../core/types';
import { download } from './fields';

/**
 * Aperçu 3D du meuble, à faire tourner au doigt ou à la souris.
 * Léger : l'image n'est recalculée que quand on bouge la vue (pas de boucle permanente),
 * et ce module (three.js) n'est chargé qu'à l'ouverture de l'aperçu.
 */

const COLORS: Record<Solid['role'], number> = {
  side: 0xd9b48a,
  top: 0xdcb98f,
  bottom: 0xd2ab80,
  divider: 0xcfa475,
  shelf: 0xe6c79f,
  plinth: 0xb88b5f,
  back: 0xc39a6e,
  door: 0xe8c99c,
  drawer: 0xe8c99c,
  'drawer-box': 0xd9bb93,
  handle: 0x4a4540,
};

/** Angle d'ouverture des portes. */
const DOOR_ANGLE = (100 * Math.PI) / 180;

interface Mover {
  move: NonNullable<Solid['move']>;
  /** Groupe qui bouge : pivote (porte) ou avance (tiroir). */
  node: THREE.Group;
  /** Groupe où ranger les pièces de cet élément (dans le repère du meuble). */
  content: THREE.Group;
  open: number;
  target: number;
}

type View = 'iso' | 'front' | 'side' | 'top';

export default function Viewer3D({ design, name }: { design: Design; name: string }) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ setView: (v: View) => void; setExplode: (on: boolean) => void; setAllOpen: (on: boolean) => void } | null>(null);
  const [exploded, setExploded] = useState(false);
  const [allOpen, setAllOpen] = useState(false);
  const movable = !!design.solids?.some((s) => s.move);
  const [view, setView] = useState<View>('iso');

  useEffect(() => {
    const el = host.current;
    setAllOpen(false);
    if (!el || !design.solids?.length) return;
    const { width: W, height: H, depth: D } = design.outer;
    const size = Math.max(W, H, D);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, size / 100, size * 20);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xd8cfc4, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(-0.6 * size, 1.4 * size, 1.2 * size);
    scene.add(sun);
    const fill = new THREE.DirectionalLight(0xffffff, 0.5);
    fill.position.set(size, 0.4 * size, -size);
    scene.add(fill);

    // Sol discret pour situer le meuble.
    const floor = new THREE.Mesh(new THREE.CircleGeometry(size * 1.1, 48), new THREE.MeshBasicMaterial({ color: 0xece8e2 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(W / 2, -0.5, -D / 2);
    scene.add(floor);

    const group = new THREE.Group();
    scene.add(group);
    const center = new THREE.Vector3(W / 2, H / 2, -((design.zMin ?? 0) + D / 2));
    const meshes: { mesh: THREE.Object3D; dir: THREE.Vector3 }[] = [];
    // Portes et tiroirs : un groupe par pièce mobile. Une porte pivote autour de l'axe de ses charnières.
    const movers = new Map<string, Mover>();
    const moverFor = (move: NonNullable<Solid['move']>): THREE.Group => {
      const found = movers.get(move.id);
      if (found) return found.content;
      const outer = new THREE.Group();
      const node = new THREE.Group();
      if (move.kind === 'hinge') {
        outer.position.set(move.x, 0, 0);
        node.position.set(-move.x, 0, 0);
        const pivot = new THREE.Group();
        pivot.add(node);
        outer.add(pivot);
        movers.set(move.id, { move, node: pivot, content: node, open: 0, target: 0 });
        group.add(outer);
        return node;
      }
      outer.add(node);
      group.add(outer);
      movers.set(move.id, { move, node, content: node, open: 0, target: 0 });
      return node;
    };
    const place = (m: Mover) => {
      if (m.move.kind === 'hinge') m.node.rotation.y = -m.move.dir * DOOR_ANGLE * m.open;
      else m.node.position.z = m.move.travel * m.open;
    };
    const edgeMat = new THREE.LineBasicMaterial({ color: 0x6b4a2b, transparent: true, opacity: 0.55 });
    const mats = new Map<string, THREE.MeshStandardMaterial>();
    for (const s of design.solids) {
      const geo = solidGeometry(s);
      if (!geo) continue;
      let mat = mats.get(s.role);
      if (!mat) {
        const metal = s.role === 'handle';
        mat = new THREE.MeshStandardMaterial({ color: COLORS[s.role], roughness: metal ? 0.35 : 0.75, metalness: metal ? 0.6 : 0, side: THREE.DoubleSide });
        mats.set(s.role, mat);
      }
      const mesh = new THREE.Mesh(geo, mat);
      const holder = new THREE.Group();
      holder.add(mesh);
      holder.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), edgeMat));
      if (s.move) {
        holder.userData.moveId = s.move.id;
        moverFor(s.move).add(holder);
      } else group.add(holder);
      geo.computeBoundingBox();
      const c = geo.boundingBox!.getCenter(new THREE.Vector3());
      const dir = c.sub(center);
      dir.y *= 0.6;
      meshes.push({ mesh: holder, dir });
    }

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(center);
    controls.enablePan = true;
    controls.minDistance = size * 0.4;
    controls.maxDistance = size * 6;
    controls.maxPolarAngle = Math.PI * 0.52;

    let frame = 0;
    const render = () => {
      frame = 0;
      renderer.render(scene, camera);
    };
    const request = () => {
      if (!frame) frame = requestAnimationFrame(render);
    };
    controls.addEventListener('change', request);

    const resize = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      request();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    // Petites animations (vue, éclaté) : quelques images seulement, puis on s'arrête.
    let anim = 0;
    const animate = (step: (k: number) => void, ms = 450) => {
      cancelAnimationFrame(anim);
      const t0 = performance.now();
      const tick = () => {
        const k = Math.min(1, (performance.now() - t0) / ms);
        step(1 - Math.pow(1 - k, 3));
        controls.update();
        request();
        if (k < 1) anim = requestAnimationFrame(tick);
      };
      tick();
    };

    // Ouverture des portes et tiroirs : une petite boucle qui ne tourne que pendant le mouvement.
    let moveFrame = 0;
    let last = 0;
    const stepMovers = (now: number) => {
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      let busy = false;
      movers.forEach((m) => {
        if (m.open === m.target) return;
        const d = m.target - m.open;
        m.open = Math.abs(d) < 0.01 ? m.target : m.open + Math.sign(d) * Math.min(Math.abs(d), dt * 2.2);
        place(m);
        busy = true;
      });
      request();
      moveFrame = busy ? requestAnimationFrame(stepMovers) : 0;
      if (!busy) last = 0;
    };
    const kick = () => {
      if (!moveFrame) moveFrame = requestAnimationFrame(stepMovers);
    };

    // Toucher une porte ou un tiroir l'ouvre ou le ferme (un simple appui, pas un glisser).
    const ray = new THREE.Raycaster();
    let down: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, y: e.clientY };
    };
    const onUp = (e: PointerEvent) => {
      if (!down || !movers.size) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      down = null;
      if (moved > 6) return;
      const r = renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      const hit = ray.intersectObjects(group.children, true).find((h) => h.object instanceof THREE.Mesh);
      let o: THREE.Object3D | null = hit?.object ?? null;
      while (o && !o.userData.moveId) o = o.parent;
      const m = o ? movers.get(o.userData.moveId as string) : undefined;
      if (!m) return;
      m.target = m.target > 0.5 ? 0 : 1;
      kick();
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);

    const dist = size * 2.3;
    const positions: Record<View, THREE.Vector3> = {
      iso: new THREE.Vector3(center.x - dist * 0.55, center.y + dist * 0.35, center.z + dist * 0.75),
      front: new THREE.Vector3(center.x, center.y, center.z + dist),
      side: new THREE.Vector3(center.x - dist, center.y, center.z),
      top: new THREE.Vector3(center.x, center.y + dist, center.z + dist * 0.25),
    };
    camera.position.copy(positions.iso);
    controls.update();

    let explode = 0;
    api.current = {
      setAllOpen: (on) => {
        movers.forEach((m) => (m.target = on ? 1 : 0));
        kick();
      },
      setView: (v) => {
        const from = camera.position.clone();
        const to = positions[v];
        const fromT = controls.target.clone();
        animate((k) => {
          camera.position.lerpVectors(from, to, k);
          controls.target.lerpVectors(fromT, center, k);
        });
      },
      setExplode: (on) => {
        const from = explode;
        const to = on ? 0.45 : 0;
        animate((k) => {
          explode = from + (to - from) * k;
          for (const m of meshes) m.mesh.position.copy(m.dir).multiplyScalar(explode);
        });
      },
    };
    resize();

    return () => {
      cancelAnimationFrame(frame);
      cancelAnimationFrame(anim);
      cancelAnimationFrame(moveFrame);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      ro.disconnect();
      controls.dispose();
      group.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) o.geometry.dispose();
      });
      mats.forEach((m) => m.dispose());
      edgeMat.dispose();
      floor.geometry.dispose();
      (floor.material as THREE.Material).dispose();
      renderer.dispose();
      renderer.domElement.remove();
      api.current = null;
    };
  }, [design]);

  if (!design.solids?.length) return <p className="muted">Pas de 3D : vérifie les cotes.</p>;

  const exportStl = () => {
    // Volumes seuls (pas les arêtes), meuble assemblé et fermé, quelle que soit la vue affichée.
    const meshesOnly = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial();
    for (const s of design.solids ?? []) {
      const geo = solidGeometry(s);
      if (geo) meshesOnly.add(new THREE.Mesh(geo, mat));
    }
    const stl = new STLExporter().parse(meshesOnly, { binary: false }) as string;
    download(`${slug(name)}.stl`, stl, 'model/stl');
    meshesOnly.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    mat.dispose();
  };

  return (
    <div className="viewer3d">
      <div className="viewer3d-canvas" ref={host} />
      <div className="viewer3d-bar">
        <div className="segmented" role="radiogroup" aria-label="Vue">
          {(
            [
              ['iso', '3/4'],
              ['front', 'Face'],
              ['side', 'Côté'],
              ['top', 'Dessus'],
            ] as [View, string][]
          ).map(([v, label]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={view === v}
              className={view === v ? 'on' : ''}
              onClick={() => {
                setView(v);
                api.current?.setView(v);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={exploded ? 'on' : ''}
          onClick={() => {
            setExploded(!exploded);
            api.current?.setExplode(!exploded);
          }}
        >
          {exploded ? 'Assembler' : 'Vue éclatée'}
        </button>
        {movable && (
          <button
            type="button"
            className={allOpen ? 'on' : ''}
            onClick={() => {
              setAllOpen(!allOpen);
              api.current?.setAllOpen(!allOpen);
            }}
          >
            {allOpen ? 'Tout fermer' : 'Ouvrir portes et tiroirs'}
          </button>
        )}
        <button type="button" onClick={exportStl} title="Fichier 3D en millimètres, importable dans SketchUp, Fusion, FreeCAD…">
          Exporter en 3D (.stl)
        </button>
      </div>
      <p className="muted small viewer3d-hint">
        {movable && 'Touche une porte ou un tiroir pour l\'ouvrir. '}Fais glisser pour tourner, pince ou molette pour zoomer, deux doigts ou clic droit pour déplacer.
      </p>
    </div>
  );
}

/** Contour extrudé, placé dans le repère du meuble (z inversé : la façade regarde la caméra). */
function solidGeometry(s: Solid): THREE.BufferGeometry | null {
  if (s.pts.length < 3 || s.thickness <= 0) return null;
  const shape = new THREE.Shape(s.pts.map(([u, v]) => new THREE.Vector2(u, v)));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: s.thickness, bevelEnabled: false, curveSegments: 1 });
  const m = new THREE.Matrix4();
  // Colonnes = images des axes locaux u, v, w (extrusion), puis translation.
  if (s.plane === 'side') m.set(0, 0, 1, s.offset, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 0, 1);
  else if (s.plane === 'front') m.set(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, -s.offset, 0, 0, 0, 1);
  else m.set(1, 0, 0, 0, 0, 0, 1, s.offset, 0, -1, 0, 0, 0, 0, 0, 1);
  geo.applyMatrix4(m);
  if (s.place) {
    geo.rotateY(s.place.rotY);
    geo.translate(s.place.x, 0, -s.place.z);
  }
  geo.computeVertexNormals();
  return geo;
}

function slug(s: string) {
  return (
    s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .toLowerCase() || 'meuble'
  );
}
