// The list beside the sheets for choosing what to print: components, and the designs of each.
import type { ComponentType } from '@trayful/formats/browser';
import { useState } from 'react';
import { Checkbox } from '../design/panel/controls';
import { Button } from '../ui/Button';
import { isChosen, matchesSearch, onlyFor, type Design } from './selection';

/** Designs grouped by component, in the order the inventory lists them. */
function byComponent(designs: readonly Design[]): [string, Design[]][] {
  const groups = new Map<string, Design[]>();
  for (const design of designs) {
    const group = groups.get(design.type);
    if (group) group.push(design);
    else groups.set(design.type, [design]);
  }
  return [...groups];
}

const copiesOf = (designs: readonly Design[]) =>
  designs.reduce((sum, design) => sum + design.copies.length, 0);

/** Ticks or unticks designs. */
type Tick = (designs: readonly Design[], on: boolean) => void;

export function ChooseComponents({
  designs,
  types,
  only,
  onChange,
}: Readonly<{
  designs: readonly Design[];
  types: Readonly<Record<string, ComponentType>>;
  only: readonly string[] | undefined;
  onChange: (only: string[] | undefined) => void;
}>) {
  const [search, setSearch] = useState('');
  const ticked = new Set(designs.filter((design) => isChosen(design, only)).map((d) => d.id));
  const tick: Tick = (some, on) => {
    const next = new Set(ticked);
    for (const design of some) {
      if (on) next.add(design.id);
      else next.delete(design.id);
    }
    onChange(onlyFor(designs, next));
  };
  const shown = designs.filter((design) => matchesSearch(design, types[design.type], search));
  const which = search ? 'found' : 'all';

  return (
    <aside className="print-choose" aria-label="What to print">
      <input
        type="search"
        className="print-search"
        aria-label="Find components to print"
        placeholder="Find by name or text"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <div className="print-choose-all">
        <Button onClick={() => tick(shown, true)}>Tick {which}</Button>
        <Button onClick={() => tick(shown, false)}>Untick {which}</Button>
      </div>
      {byComponent(shown).map(([type, group]) => (
        <ComponentChoice
          key={type}
          name={types[type]?.name ?? type}
          designs={group}
          ticked={ticked}
          searching={search !== ''}
          tick={tick}
        />
      ))}
    </aside>
  );
}

/** A component's tick box, and its designs' tick boxes when it has several, opened on request. */
function ComponentChoice({
  name,
  designs,
  ticked,
  searching,
  tick,
}: Readonly<{
  name: string;
  designs: readonly Design[];
  ticked: ReadonlySet<string>;
  /** Shows the designs a search found without asking. */
  searching: boolean;
  tick: Tick;
}>) {
  const [open, setOpen] = useState(false);
  const chosen = designs.filter((design) => ticked.has(design.id));
  const several = designs.length > 1;
  const expanded = several && (searching || open);
  return (
    <div className="print-component">
      <div className="print-component-row">
        <Checkbox
          label={name}
          checked={chosen.length === designs.length}
          onChange={(on) => tick(designs, on)}
        />
        <span className="muted">
          {copiesOf(chosen)} of {copiesOf(designs)}
        </span>
        {several && (
          <Button variant="quiet" aria-expanded={expanded} onClick={() => setOpen(!open)}>
            {expanded ? 'Hide variants' : `${designs.length} variants`}
          </Button>
        )}
      </div>
      {expanded && (
        <ul className="print-designs">
          {designs.map((design) => (
            <li key={design.id}>
              <Checkbox
                label={`${design.id}${design.copies.length > 1 ? ` ×${design.copies.length}` : ''}`}
                checked={ticked.has(design.id)}
                onChange={(on) => tick([design], on)}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
