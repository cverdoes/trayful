import { CENTRE } from '@trayful/core';
import { useEffect } from 'react';
import { GroupPicker } from './table/GroupPicker';
import { RulesPanel } from './rules/RulesPanel';
import { Help } from './toolbar/Help';
import { useKeyboard } from './toolbar/keyboard';
import { Magnifier } from './table/Magnifier';
import { LookPanel, Lookers } from './table/LookPanel';
import { PointRipples } from './table/PointRipples';
import { MarkDialog } from './table/MarkDialog';
import { Activity, ErrorToast, Problems } from './Notices';
import { InviteDialog } from './toolbar/Invite';
import { Designer } from './design/Designer';
import { DocsPage } from './docs/DocsPage';
import { ClosedScreen, ExpiredInviteScreen, HandTray, JoinScreen } from './Players';
import { PlaytestsPage } from './playtests/PlaytestsPage';
import { PrintPage } from './print/PrintPage';
import { ConflictBanner } from './repository/ConflictBanner';
import { ConnectScreen } from './repository/ConnectScreen';
import { Prompts } from './Prompts';
import { RenderJob } from './render/Preview';
import { route, useAddress } from './route';
import { useStore } from './store';
import { Table } from './table/Table';
import { pageOf } from './table/viewport';
import { Toolbar } from './toolbar/Toolbar';
import { Tour } from './tour/Tour';
import { useTableTour } from './tour/tableTour';
import { UiPage } from './ui/UiPage';

export function App() {
  useTestHook();
  const fatal = useStore((s) => s.fatal);
  const gate = useStore((s) => s.gate);
  // The components page needs no table, so it shows whatever the connection says.
  if (route().ui) return <UiPage />;
  // The documentation needs no table either.
  if (route().docs) return <DocsPage />;
  // Where the server sends an invite link it does not know.
  if (route().expiredInvite) return <ExpiredInviteScreen />;
  if (fatal) return <div className="loading">{fatal}</div>;
  if (gate === 'closed') return <ClosedScreen />;
  if (gate === 'join') return <JoinScreen />;
  if (gate === 'connect') return <ConnectScreen />;
  return <Page />;
}

/**
 * The page the address asks for: the print sheets, design mode, the playtests, or
 * the table. Switching between the modes changes the address without a reload.
 */
function Page() {
  useAddress();
  const { print, design, playtests } = route();
  if (print) return <PrintPage />;
  if (design) return <Designer />;
  if (playtests) return <PlaytestsPage />;
  return <TableApp />;
}

function TableApp() {
  useKeyboard();
  useTableTour();
  const helpOpen = useStore((s) => s.helpOpen);
  const rulesOpen = useStore((s) => s.rulesOpen);
  const inviteOpen = useStore((s) => s.inviteOpen);
  return (
    <>
      <Table />
      <PointRipples />
      <GroupPicker />
      <MarkDialog />
      <Toolbar />
      <HandTray />
      <Prompts />
      {inviteOpen && <InviteDialog />}
      <Problems />
      <ConflictBanner />
      <ErrorToast />
      <Activity />
      <Lookers />
      <LookPanel />
      <RenderJob />
      <Magnifier />
      {rulesOpen && <RulesPanel />}
      {helpOpen && <Help />}
      <Tour />
    </>
  );
}

declare global {
  interface Window {
    /** Lets end-to-end tests read state and find pieces on screen. */
    __trayful?: {
      store: typeof useStore;
      /** Where a point on a surface (the Centre unless named) is on the page. */
      worldToScreen: (x: number, y: number, surface?: string) => { x: number; y: number };
      /** In design mode: where a point on a face, in millimetres, is on the page. */
      faceToScreen?: (side: 'front' | 'back', x: number, y: number) => { x: number; y: number };
    };
  }
}

function useTestHook() {
  useEffect(() => {
    window.__trayful = {
      store: useStore,
      worldToScreen: (x, y, surface = CENTRE) => {
        const [px, py] = pageOf(surface, [x, y]) ?? [Number.NaN, Number.NaN];
        return { x: px, y: py };
      },
    };
  }, []);
}
