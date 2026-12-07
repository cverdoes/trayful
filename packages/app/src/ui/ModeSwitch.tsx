// The switch between designing a project's components and playing with them, at
// the same place on the table's toolbar and the designer's header.
import type { Mode } from '../route';
import { Icon, type IconName } from './Icon';

const MODES: readonly { mode: Mode; label: string; icon: IconName; hint: string }[] = [
  { mode: 'design', label: 'Design', icon: 'palette', hint: 'Design the components (M)' },
  { mode: 'play', label: 'Play', icon: 'dice', hint: 'Play with them on the table (M)' },
  {
    mode: 'playtests',
    label: 'Playtests',
    icon: 'clipboard',
    hint: 'Look back at the playtests recorded at the tables',
  },
];

/** A button for each mode, the mode shown pressed; pressing the other switches to it. A narrow window shows only their icons. */
export function ModeSwitch({
  mode,
  onSwitch,
}: Readonly<{ mode: Mode; onSwitch: (to: Mode) => void }>) {
  return (
    <div className="ui-mode-switch" data-tour="mode-switch" role="group" aria-label="Mode">
      {MODES.map((m) => (
        <button
          key={m.mode}
          type="button"
          title={m.hint}
          aria-label={m.label}
          aria-pressed={m.mode === mode}
          onClick={() => m.mode !== mode && onSwitch(m.mode)}
        >
          <Icon name={m.icon} size={16} />
          <span className="ui-mode-label">{m.label}</span>
        </button>
      ))}
    </div>
  );
}
