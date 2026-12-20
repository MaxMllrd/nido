import { useState } from 'react';
import type { CloudSync } from '../../storage/sync';
import type { Workshop } from '../../storage/repository';
import { SyncPanel } from '../SyncPanel';
import { WorkshopTab } from '../WorkshopTab';
import { Group, NavBar, Row } from './ios';

export function SettingsScreen(props: { sync: CloudSync; workshop: Workshop; setWorkshop: (w: Workshop) => void; onFullMode: () => void }) {
  const [page, setPage] = useState<'root' | 'materials'>('root');

  if (page === 'materials') {
    return (
      <>
        <NavBar title="Matériaux et prix" back={{ label: 'Réglages', onClick: () => setPage('root') }} />
        <div className="ios-embed">
          <WorkshopTab workshop={props.workshop} setWorkshop={props.setWorkshop} sync={props.sync} hideSync />
        </div>
      </>
    );
  }

  return (
    <>
      <NavBar title="Réglages" />
      <div className="ios-embed">
        <SyncPanel sync={props.sync} />
      </div>
      <Group>
        <Row title="Matériaux et prix" subtitle={`${props.workshop.materials.length} matériaux`} chevron onClick={() => setPage('materials')} />
      </Group>
      <Group footer="Le mode conception affiche tous les réglages du meuble, le calepinage et les plans détaillés. Plus confortable sur ordinateur ou tablette.">
        <Row title="Ouvrir le mode conception" chevron onClick={props.onFullMode} />
      </Group>
      <p className="ios-hint center">dIAy · conception de meubles d'atelier</p>
    </>
  );
}
