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
};

type View = 'iso' | 'front' | 'side' | 'top';

export default function Viewer3D({ design, name }: { design: Design; name: string }) {
  const host = useRef<HTMLDivElement>(null);
  const api = useRef<{ setView: (v: View) => void; setExplode: (on: boolean) => void; group: THREE.Group } | null>(null);
  const [exploded, setExploded] = useState(false);
  const [view, setView] = useState<View>('iso');

  useEffect(() => {
    const el = host.current;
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
    const center = new THREE.Vector3(W / 2, H / 2, -D / 2);
    const meshes: { mesh: THREE.Object3D; dir: THREE.Vector3 }[] = [];
    const edgeMat = new THREE.LineBasicMaterial({ color: 0x6b4a2b, transparent: true, opacity: 0.55 });
    const mats = new Map<string, THREE.MeshStandardMaterial>();
    for (const s of design.solids) {
      const geo = solidGeometry(s);
      if (!geo) continue;
      let mat = mats.get(s.role);
      if (!mat) {
        mat = new THREE.MeshStandardMaterial({ color: COLORS[s.role], roughness: 0.75, metalness: 0, side: THREE.DoubleSide });
        mats.set(s.role, mat);
      }
      const mesh = new THREE.Mesh(geo, mat);
      const holder = new THREE.Group();
      holder.add(mesh);
      holder.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), edgeMat));
      group.add(holder);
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
      group,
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
    if (!api.current) return;
    const g = api.current.group.clone(true);
    // On n'exporte que les volumes (pas les arêtes), dans leur position assemblée.
    g.traverse((o) => {
      o.position.set(0, 0, 0);
    });
    const meshesOnly = new THREE.Group();
    g.traverse((o) => {
      if (o instanceof THREE.Mesh) meshesOnly.add(o.clone());
    });
    const stl = new STLExporter().parse(meshesOnly, { binary: false }) as string;
    download(`${slug(name)}.stl`, stl, 'model/stl');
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
        <button type="button" onClick={exportStl} title="Fichier 3D en millimètres, importable dans SketchUp, Fusion, FreeCAD…">
          Exporter en 3D (.stl)
        </button>
      </div>
      <p className="muted small viewer3d-hint">Fais glisser pour tourner, pince ou molette pour zoomer, deux doigts ou clic droit pour déplacer.</p>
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
