// The start of the bar along the top, the same on the table and in the designer:
// the mark, the project's name and the Design | Play switch. What follows it is the
// mode's own: the table menu on the table, the pages in the designer.
import { Mark } from './Mark';
import { openDesign, openPlay } from './modes';
import type { Mode } from './route';
import { useStore } from './store';
import { ModeSwitch } from './ui/ModeSwitch';

/**
 * The mark, the name and, for the host, the switch to the other mode. It never
 * shrinks with what follows it, so the switch stays in the same place when the
 * mode changes.
 */
export function ModeTitle({ mode }: Readonly<{ mode: Mode }>) {
  const name = useStore((s) => s.view?.name);
  const host = useStore((s) => s.me?.host ?? false);
  return (
    <div className="mode-title">
      <Mark size={30} />
      <strong title={name}>{name ?? 'Trayful'}</strong>
      {host && (
        <ModeSwitch mode={mode} onSwitch={mode === 'play' ? openDesign : () => openPlay()} />
      )}
    </div>
  );
}
