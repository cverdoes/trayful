// The Tray: what is in the box of the component picked in the list, edited in
// place and saved to the inventory as you go.
import { useState, useRef } from 'react';
import { isStackable, type Asset, type ComponentType } from '@trayful/formats/browser';
import { useStore } from '../../store';
import { Button, IconButton } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { Menu, type MenuItem } from '../../ui/Menu';
import { PageHeader } from '../../ui/PageHeader';
import { Status, type StatusTone } from '../../ui/Status';
import { useDesign } from '../store';
import {
  columnsOf,
  deckName,
  designData,
  everyTile,
  newEntry,
  replaced,
  tiledImage,
  type TrayData,
  type TrayEntry,
} from './tray';
import { TrayEntryCard, type EntryContext } from './TrayEntry';
import { TrayPreview } from './TrayPreview';
import { useHistoryKeys } from '../panel/UndoButtons';
import { useTray, type TrayState, type TrayStatus } from './useTray';

export function TrayPage() {
  const id = useDesign((s) => s.draft?.id);
  const type = useStore((s) => (id ? s.view?.types[id] : undefined));
  if (!type) {
    return (
      <main className="tray-page">
        <EmptyState icon="box" title="No component picked">
          Pick a component in the list, or make a new one.
        </EmptyState>
      </main>
    );
  }
  if (type.is === 'stamp') {
    return (
      <main className="tray-page">
        <EmptyState icon="box" title="Stamps are not kept in the box">
          Any number of them can be pressed into the boxes of a sheet that accepts them.
        </EmptyState>
      </main>
    );
  }
  // A new key for each component, so nothing typed for one shows up for another.
  return <TrayEditor key={type.id} type={type} />;
}

/** What the save status shows: how it reads, a few words, and the whole of it on hover. */
const STATUS: Record<TrayStatus, { tone: StatusTone; text: string; title: string }> = {
  loading: { tone: 'busy', text: 'Loading…', title: 'Reading the inventory' },
  saved: { tone: 'ok', text: 'Saved', title: 'Saved to the inventory' },
  unsaved: { tone: 'quiet', text: 'Saving soon…', title: 'Saved a moment after you stop typing' },
  saving: { tone: 'busy', text: 'Saving…', title: 'Writing the inventory' },
  failed: { tone: 'bad', text: 'Not saved', title: 'The inventory could not be saved' },
  refused: {
    tone: 'bad',
    text: 'Not changed',
    title: 'Your edits are saved; that change was not made',
  },
};

function TrayEditor({ type }: Readonly<{ type: ComponentType }>) {
  const state = useTray(type.id);
  const { tray, status, edit, addCsv, toCsv, fromSheet, steps, undo, redo } = state;
  const images = useStore((s) => s.view?.assets.images ?? {});
  const inBox = useDesign((s) => s.components.filter((c) => c.type === type.id).length);
  useHistoryKeys(undo, redo);
  const image = tiledImage(type, images);
  const entries = tray?.entries ?? [];
  // The design whose cell was entered last, by entry and row, drawn beside the grids.
  const [editing, setEditing] = useState<{ entry: number; row: number }>();
  // An edit to the Tray's entries or CSV files; `alone` makes it a step of its own to undo.
  const change = (part: Partial<TrayData>, alone?: boolean) =>
    tray && edit({ ...tray, ...part }, alone);
  const context: EntryContext = {
    ...ofType(type, entries.length),
    players: useStore((s) => s.view?.playerColors.length ?? 0),
    image,
    tables: tray?.tables ?? {},
    onTable: (file, table, alone) => change({ tables: { ...tray?.tables, [file]: table } }, alone),
    onToCsv: status === 'failed' ? undefined : toCsv,
    onPullSheet: status === 'failed' ? undefined : fromSheet,
    onFocusRow: (entry, row) => setEditing({ entry, row }),
  };
  const shown = editing && entries[editing.entry];
  const data = shown && designData(shown, context.tables, context.columns, editing.row);
  return (
    <main className="tray-page" aria-label="Inventory">
      <PageHeader title={type.name ?? type.id} subtitle={`${inBox} in the box`}>
        <SaveState state={state} />
        <IconButton
          icon="undo"
          label="Undo"
          title="Undo (Ctrl+Z)"
          disabled={steps.past.length === 0}
          onClick={undo}
        />
        <IconButton
          icon="redo"
          label="Redo"
          title="Redo (Ctrl+Shift+Z)"
          disabled={steps.future.length === 0}
          onClick={redo}
        />
        {tray && (
          <AddMenu
            type={type}
            image={image}
            onAdd={(entry) => change({ entries: [...entries, entry] })}
            onCsv={addCsv}
          />
        )}
      </PageHeader>
      {entries.length === 0 && tray && (
        <EmptyState icon="box" title="None of these are in the box yet">
          The inventory lists what the box holds of this component. Use Add to type variants in,
          make every combination of some values, or read them from a CSV file.
        </EmptyState>
      )}
      <div className="tray-body">
        <div className="tray-entries">
          {entries.map((entry, i) => (
            <TrayEntryCard
              // Entries have no id of their own; their place is what identifies them here.
              key={i}
              entry={entry}
              index={i}
              context={context}
              onChange={(next, alone) => change({ entries: replaced(entries, i, next) }, alone)}
            />
          ))}
        </div>
        {editing && data && (
          <TrayPreview
            type={type}
            data={data}
            caption={`Row ${editing.row + 1} of ${shown.from ?? `entry ${editing.entry + 1}`}`}
          />
        )}
      </div>
    </main>
  );
}

/**
 * What entries need to know of their component: its fields, its sets, and the
 * name of its deck when it can stack into one.
 */
function ofType(type: ComponentType, sets: number) {
  return {
    columns: columnsOf(type),
    sets,
    deckName: isStackable(type) ? deckName(type) : undefined,
  };
}

/** The one way to put more of the component in the box: a menu of the kinds of entry. */
function AddMenu({
  type,
  image,
  onAdd,
  onCsv,
}: Readonly<{
  type: ComponentType;
  /** The image the component picks tiles of, if it does. */
  image: Asset | undefined;
  onAdd: (entry: TrayEntry) => void;
  onCsv: (csv: { name: string; text: string }) => void;
}>) {
  const file = useRef<HTMLInputElement>(null);
  const items: MenuItem[] = [
    {
      label: 'Variants',
      description: 'Type each variant as a row of a grid',
      icon: 'grid',
      onSelect: () => onAdd(newEntry('rows')),
    },
    {
      label: 'Every combination',
      description: 'A variant for each mix of the values you list',
      icon: 'layers',
      onSelect: () => onAdd(newEntry('each')),
    },
    {
      label: 'Import a CSV file',
      description: 'A variant for each row of a spreadsheet file',
      icon: 'file',
      onSelect: () => file.current?.click(),
    },
  ];
  if (image) {
    items.splice(2, 0, {
      label: 'One of every tile',
      description: `A variant for each tile of the image, ${image.rows * image.cols} in all`,
      icon: 'tiles',
      onSelect: () => onAdd(everyTile(type, image)),
    });
  }
  return (
    <>
      <Menu label="Add" button={{ kind: 'primary', icon: 'plus', text: 'Add' }} items={items} />
      <input
        ref={file}
        type="file"
        accept=".csv,text/csv"
        hidden
        onChange={(e) => {
          const picked = e.target.files?.[0];
          e.target.value = '';
          if (picked) void picked.text().then((text) => onCsv({ name: picked.name, text }));
        }}
      />
    </>
  );
}

/**
 * Whether the Tray is saved, and why not when it could not be. When setups use what
 * an edit takes away, a button takes it out of them too.
 */
function SaveState({ state }: Readonly<{ state: TrayState }>) {
  const { status, message, blockedBy, fromSetups } = state;
  return (
    <>
      <Status tone={STATUS[status].tone} title={STATUS[status].title}>
        {STATUS[status].text}
        {message && (
          <span className="error" title={message}>
            {blockedBy ? firstLine(message) : message}
          </span>
        )}
      </Status>
      {blockedBy && (
        <Button onClick={fromSetups}>
          Take it out of {blockedBy.length === 1 ? 'that setup' : 'those setups'} too
        </Button>
      )}
    </>
  );
}

/** A refusal's first line, which says what refused it; the problems under it are in its tooltip. */
function firstLine(message: string): string {
  return message.split('\n')[0]!;
}
