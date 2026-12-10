// The Arrange menu for two or more loose pieces on one surface: line them up along an
// edge or the middle, space them out evenly, or lay them out in a grid. Each is one
// change, undone in one step.
import { arrangeable, arrangeCommand, type Arrangement } from '../table/arrange';
import { useStore } from '../store';
import { Menu, type MenuItem } from '../ui/Menu';

const CHOICES: [Arrangement, string][] = [
  ['left', 'Align left edges'],
  ['centre', 'Align centres across'],
  ['right', 'Align right edges'],
  ['top', 'Align top edges'],
  ['middle', 'Align middles down'],
  ['bottom', 'Align bottom edges'],
  ['across', 'Space out evenly across'],
  ['down', 'Space out evenly down'],
  ['grid', 'Lay out in a grid'],
];

/** Spacing out needs a piece between the first and the last. */
const SPACING: ReadonlySet<Arrangement> = new Set(['across', 'down']);

/** `named` shows the menu's name beside its icon, where the bar has room for it. */
export function ArrangeMenu({ named }: Readonly<{ named: boolean }>) {
  const table = useStore((s) => s.table);
  const types = useStore((s) => s.view?.types);
  const selection = useStore((s) => s.selection);
  const command = useStore((s) => s.command);
  const placed = table && types ? arrangeable(table, types, selection) : undefined;
  if (!placed) return null;
  const items = CHOICES.map(([how, label]): MenuItem => {
    const arrange = arrangeCommand(placed, how);
    const few = SPACING.has(how) && placed.length < 3;
    return {
      label,
      separated: how === 'top' || how === 'across' || how === 'grid',
      disabled: few || !arrange,
      hint: few ? 'Select three pieces or more to space them out' : undefined,
      onSelect: () => arrange && command(arrange),
    };
  });
  return (
    <Menu
      label="Arrange"
      button={
        named
          ? { kind: 'secondary', icon: 'grid', text: 'Arrange' }
          : { kind: 'icon', icon: 'grid' }
      }
      align="start"
      items={items}
    />
  );
}
