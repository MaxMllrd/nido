import { useEffect, useMemo, useRef, useState } from 'react';
import { computeProject, createProject, exportProjectFile, newId, parseProjectFile, type Project } from '../core/project';
import { LocalRepository, type Workshop } from '../storage/repository';
import { CloudSync } from '../storage/sync';
import { SyncBadge, useSyncStatus } from './SyncPanel';
import { SharePanel } from './SharePanel';
import { CutListTab, slug } from './CutListTab';
import { DesignTab } from './DesignTab';
import { download } from './fields';
import { NestingTab } from './NestingTab';
import { PlanTab } from './PlanTab';
import { Companion } from './companion/Companion';
import { ShoppingTab } from './ShoppingTab';
import { StockTab } from './StockTab';
import { WorkshopTab } from './WorkshopTab';

type Tab = 'design' | 'plan' | 'cutlist' | 'nesting' | 'shopping' | 'stock' | 'workshop';
const TABS: { id: Tab; label: string }[] = [
  { id: 'design', label: 'Conception' },
  { id: 'plan', label: 'Plan et montage' },
  { id: 'cutlist', label: 'Débit' },
  { id: 'nesting', label: 'Calepinage' },
  { id: 'shopping', label: 'Achats' },
  { id: 'stock', label: 'Stock' },
  { id: 'workshop', label: 'Atelier et compte' },
];

const repo = new LocalRepository();
let reloadFromRepo: () => void = () => {};
const sync = new CloudSync(repo, () => reloadFromRepo());

export function App() {
  const [workshop, setWorkshopState] = useState<Workshop>(() => repo.loadWorkshop());
  const [projects, setProjects] = useState<Project[]>(() => {
    const list = repo.listProjects();
    if (list.length) return list;
    const first = createProject('Ma bibliothèque');
    repo.saveProject(first);
    return [first];
  });
  const [currentId, setCurrentId] = useState(projects[0].id);
  const [tab, setTab] = useState<Tab>('design');
  const [mode, setModeState] = useState<'full' | 'companion'>(() => {
    const saved = localStorage.getItem('diay.mode');
    if (saved === 'full' || saved === 'companion') return saved;
    return window.matchMedia('(max-width: 760px)').matches ? 'companion' : 'full';
  });
  const setMode = (m: 'full' | 'companion') => {
    localStorage.setItem('diay.mode', m);
    setModeState(m);
    window.scrollTo(0, 0);
  };
  const fileInput = useRef<HTMLInputElement>(null);
  const syncStatus = useSyncStatus(sync);

  // Données arrivées d'un autre appareil : on relit le stockage local.
  reloadFromRepo = () => {
    let list = repo.listProjects();
    if (!list.length) {
      const p = createProject('Nouveau meuble');
      repo.saveProject(p);
      list = [p];
    }
    setProjects(list);
    setWorkshopState(repo.loadWorkshop());
  };

  const project = projects.find((p) => p.id === currentId) ?? projects[0];
  const result = useMemo(() => computeProject(project, workshop.materials, workshop.catalog, workshop.stock), [project, workshop]);

  useEffect(() => {
    document.title = `${project.name} · dIAy`;
  }, [project.name]);

  const setWorkshop = (w: Workshop) => {
    const next = { ...w, updatedAt: new Date().toISOString() };
    setWorkshopState(next);
    repo.saveWorkshop(next);
    sync.schedule();
  };

  const update = (fn: (p: Project) => Project) => updateById(project.id, fn);

  const updateById = (id: string, fn: (p: Project) => Project) => {
    setProjects((list) =>
      list.map((p) => {
        if (p.id !== id) return p;
        const next = { ...fn(p), updatedAt: new Date().toISOString() };
        repo.saveProject(next);
        sync.schedule();
        return next;
      }),
    );
  };

  const addProject = (p: Project) => {
    repo.saveProject(p);
    sync.schedule();
    setProjects((list) => [p, ...list]);
    setCurrentId(p.id);
    setTab('design');
  };

  const importFile = async (file: File) => {
    try {
      const data = parseProjectFile(await file.text());
      // Ajoute les matières et articles inconnus de cet appareil, sans écraser les siens.
      const materials = [...workshop.materials, ...data.materials.filter((m) => !workshop.materials.some((x) => x.id === m.id))];
      const catalog = [...workshop.catalog, ...data.catalog.filter((c) => !workshop.catalog.some((x) => x.id === c.id))];
      setWorkshop({ ...workshop, materials, catalog });
      const exists = projects.some((p) => p.id === data.project.id);
      addProject(exists ? { ...data.project, id: newId(), name: `${data.project.name} (importé)` } : data.project);
    } catch (e) {
      alert((e as Error).message);
    }
  };

  if (mode === 'companion') {
    return (
      <Companion
        projects={projects}
        workshop={workshop}
        setWorkshop={setWorkshop}
        updateProject={updateById}
        addProject={(p) => {
          repo.saveProject(p);
          sync.schedule();
          setProjects((list) => [p, ...list]);
          setCurrentId(p.id);
        }}
        openInDesigner={(id) => {
          setCurrentId(id);
          setTab('design');
          setMode('full');
        }}
        sync={sync}
        onFullMode={() => setMode('full')}
      />
    );
  }

  return (
    <div className="app">
      <header className="topbar no-print">
        <div className="brand">
          d<span>IA</span>y
        </div>
        <div className="project-bar">
          <select value={project.id} onChange={(e) => setCurrentId(e.target.value)} aria-label="Projet">
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <details className="menu">
            <summary aria-label="Actions du projet">⋯</summary>
            <div className="menu-items" onClick={(e) => (e.currentTarget.parentElement as HTMLDetailsElement).removeAttribute('open')}>
              <button onClick={() => addProject(createProject('Nouveau meuble'))}>Nouveau projet</button>
              <button
                onClick={() => {
                  const now = new Date().toISOString();
                  addProject({ ...structuredClone(project), id: newId(), name: `${project.name} (variante)`, createdAt: now, updatedAt: now });
                }}
              >
                Dupliquer (variante)
              </button>
              <button
                onClick={() => {
                  const name = prompt('Nom du projet', project.name);
                  if (name?.trim()) update((p) => ({ ...p, name: name.trim() }));
                }}
              >
                Renommer
              </button>
              <button onClick={() => download(`${slug(project.name)}.diay.json`, JSON.stringify(exportProjectFile(project, workshop.materials, workshop.catalog), null, 2), 'application/json')}>
                Exporter le fichier projet
              </button>
              <button onClick={() => fileInput.current?.click()}>Importer un fichier projet</button>
              <button onClick={() => setMode('companion')}>Mode compagnon (téléphone)</button>
              <button
                className="danger"
                disabled={projects.length <= 1}
                onClick={() => {
                  if (!confirm(`Supprimer « ${project.name} » ?`)) return;
                  repo.deleteProject(project.id);
                  sync.schedule();
                  const rest = projects.filter((p) => p.id !== project.id);
                  setProjects(rest);
                  setCurrentId(rest[0].id);
                }}
              >
                Supprimer
              </button>
            </div>
          </details>
          <input
            ref={fileInput}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importFile(f);
              e.target.value = '';
            }}
          />
        </div>
          <nav className="tabs no-print">
          {TABS.map((t) => (
            <button key={t.id} className={t.id === tab ? 'active' : ''} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </nav>
        <SyncBadge sync={sync} onClick={() => setTab('workshop')} />
      </header>


      <main>
        <h1 className="print-only">{project.name}</h1>
        {tab === 'design' && <DesignTab project={project} result={result} materials={workshop.materials} update={update} />}
        {tab === 'plan' && <PlanTab project={project} result={result} />}
        {tab === 'cutlist' && <CutListTab project={project} result={result} />}
        {tab === 'nesting' && <NestingTab project={project} result={result} materials={result.design.stocks} update={update} />}
        {tab === 'shopping' && <ShoppingTab project={project} result={result} update={update} workshop={workshop} setWorkshop={setWorkshop} />}
        {tab === 'stock' && <StockTab workshop={workshop} setWorkshop={setWorkshop} />}
        {tab === 'workshop' && <WorkshopTab workshop={workshop} setWorkshop={setWorkshop} sync={sync} />}
        {tab === 'workshop' && syncStatus.email && <SharePanel sync={sync} project={project} onCopy={addProject} />}
      </main>
    </div>
  );
}
