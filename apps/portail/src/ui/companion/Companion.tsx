import { useMemo, useState } from 'react';
import { computeProject, createProject, type Project, type ProjectProgress } from '../../core/project';
import type { CloudSync } from '../../storage/sync';
import type { Workshop } from '../../storage/repository';
import { ProjectsScreen } from './ProjectsScreen';
import { SettingsScreen } from './SettingsScreen';
import { ShoppingScreen } from './ShoppingScreen';
import { StockScreen } from './StockScreen';

type CTab = 'stock' | 'projects' | 'shopping' | 'settings';

export interface CompanionProps {
  projects: Project[];
  workshop: Workshop;
  setWorkshop: (w: Workshop) => void;
  updateProject: (id: string, fn: (p: Project) => Project) => void;
  addProject: (p: Project) => void;
  openInDesigner: (id: string) => void;
  sync: CloudSync;
  onFullMode: () => void;
}

export const emptyProgress = (): ProjectProgress => ({ cut: [], steps: [], bought: [] });

/**
 * Mode compagnon : l'appli pensée pour le téléphone, à l'atelier ou au magasin.
 * Stock, suivi des projets (débit et montage à cocher), liste de courses.
 */
export function Companion(props: CompanionProps) {
  const [tab, setTab] = useState<CTab>(() => (localStorage.getItem('diay.companion.tab') as CTab) || 'projects');
  const [openId, setOpenId] = useState<string | null>(null);
  const [shopId, setShopId] = useState<string>(props.projects[0]?.id);
  const go = (t: CTab) => {
    localStorage.setItem('diay.companion.tab', t);
    setTab(t);
    setOpenId(null);
    window.scrollTo(0, 0);
  };

  const shopProject = props.projects.find((p) => p.id === shopId) ?? props.projects[0];
  const openProject = props.projects.find((p) => p.id === openId) ?? null;
  const { materials, catalog, stock } = props.workshop;
  const openResult = useMemo(() => (openProject ? computeProject(openProject, materials, catalog, stock) : null), [openProject, materials, catalog, stock]);
  const shopResult = useMemo(() => (shopProject && tab === 'shopping' ? computeProject(shopProject, materials, catalog, stock) : null), [shopProject, materials, catalog, stock, tab]);

  const setProgress = (id: string, fn: (p: ProjectProgress) => ProjectProgress) => props.updateProject(id, (p) => ({ ...p, progress: fn(p.progress ?? emptyProgress()) }));

  return (
    <div className="companion">
      <div className="companion-screen">
        {tab === 'stock' && <StockScreen workshop={props.workshop} setWorkshop={props.setWorkshop} />}
        {tab === 'projects' && (
          <ProjectsScreen
            projects={props.projects}
            workshop={props.workshop}
            open={openProject}
            result={openResult}
            onOpen={(id) => {
              setOpenId(id);
              window.scrollTo(0, 0);
            }}
            onBack={() => setOpenId(null)}
            setProgress={setProgress}
            onNew={() => {
              const p = createProject('Nouveau meuble');
              props.addProject(p);
              props.openInDesigner(p.id);
            }}
            openInDesigner={props.openInDesigner}
            onShop={(id) => {
              setShopId(id);
              go('shopping');
            }}
          />
        )}
        {tab === 'shopping' && shopProject && shopResult && (
          <ShoppingScreen
            projects={props.projects}
            project={shopProject}
            result={shopResult}
            onSelect={setShopId}
            workshop={props.workshop}
            setWorkshop={props.setWorkshop}
            setProgress={(fn) => setProgress(shopProject.id, fn)}
          />
        )}
        {tab === 'settings' && <SettingsScreen sync={props.sync} workshop={props.workshop} setWorkshop={props.setWorkshop} onFullMode={props.onFullMode} />}
      </div>

      <nav className="ios-tabbar" aria-label="Navigation">
        <TabButton active={tab === 'projects'} label="Projets" onClick={() => go('projects')} icon={<IconRuler />} />
        <TabButton active={tab === 'stock'} label="Stock" onClick={() => go('stock')} icon={<IconBox />} />
        <TabButton active={tab === 'shopping'} label="Courses" onClick={() => go('shopping')} icon={<IconCart />} />
        <TabButton active={tab === 'settings'} label="Réglages" onClick={() => go('settings')} icon={<IconGear />} />
      </nav>
    </div>
  );
}

function TabButton(props: { active: boolean; label: string; onClick: () => void; icon: React.ReactNode }) {
  return (
    <button className={`ios-tab ${props.active ? 'on' : ''}`} onClick={props.onClick} aria-current={props.active ? 'page' : undefined}>
      {props.icon}
      <span>{props.label}</span>
    </button>
  );
}

const svg = { width: 26, height: 26, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

function IconRuler() {
  return (
    <svg {...svg}>
      <rect x="3" y="7" width="18" height="10" rx="2" />
      <path d="M7 7v3M11 7v4M15 7v3M19 7v4" />
    </svg>
  );
}
function IconBox() {
  return (
    <svg {...svg}>
      <path d="M3 8l9-5 9 5v8l-9 5-9-5z" />
      <path d="M3 8l9 5 9-5M12 13v8" />
    </svg>
  );
}
function IconCart() {
  return (
    <svg {...svg}>
      <path d="M3 4h2l2.4 11h10.2L20 7H6.2" />
      <circle cx="9" cy="19" r="1.4" />
      <circle cx="17" cy="19" r="1.4" />
    </svg>
  );
}
function IconGear() {
  return (
    <svg {...svg}>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" />
    </svg>
  );
}
