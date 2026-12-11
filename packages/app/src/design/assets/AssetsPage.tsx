import { freeTypeId, slugify, type Asset } from '@trayful/formats/browser';
import { useMemo, useRef, useState } from 'react';
import { useStore } from '../../store';
import { Chip } from '../../ui/Badge';
import { Button, IconButton } from '../../ui/Button';
import { ask, confirm } from '../../ui/dialogs';
import { EmptyState } from '../../ui/EmptyState';
import { Field } from '../../ui/Field';
import { Menu } from '../../ui/Menu';
import { PageHeader } from '../../ui/PageHeader';
import {
  addImageAsset,
  removeColorAsset,
  removeImageAsset,
  setColorAsset,
  setImageAsset,
} from '../api';
import { assetPath } from '../edit';
import { readImage } from '../files';
import { renameImage } from '../projectEdits';
import { projectId, useDesign } from '../store';
import { Checkbox } from '../panel/controls';
import { fileImages, type FileImage } from './fileImages';
import { PlayerColorList, usePlayerColors, type Run } from './PlayerColors';
import { TilePicker } from './TilePicker';

/**
 * The project's images and colours, named once and used by any component. The
 * table and the designer pick up each change as soon as it is saved.
 */
export function AssetsPage() {
  const images = useStore((s) => s.view?.assets.images ?? {});
  const [message, setMessage] = useState<string>();
  const run: Run = (change) => {
    setMessage(undefined);
    change().catch((err: unknown) => setMessage(err instanceof Error ? err.message : String(err)));
  };
  return (
    <main
      className="assets-page"
      aria-label="Assets"
      // A picture dropped anywhere on the page is added.
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        addImages(e.dataTransfer.files, run);
      }}
    >
      <PageHeader
        title="Assets"
        subtitle="Images and colours, named once and used by any component."
      >
        {message && (
          <span className="error" role="alert">
            {message}
          </span>
        )}
        <AddImages run={run} />
      </PageHeader>
      <section aria-label="Images">
        <h3>Images</h3>
        {Object.keys(images).length === 0 ? (
          <EmptyState icon="image" title="No images yet">
            Drop picture files here, or use Add images. A sheet of cards or a strip of die faces is
            cut into tiles by its rows and columns.
          </EmptyState>
        ) : (
          <ul className="asset-images">
            {Object.entries(images).map(([name, image]) => (
              <ImageCard key={name} name={name} image={image} run={run} />
            ))}
          </ul>
        )}
      </section>
      <FileImagesSection run={run} />
      <ColorsSection run={run} />
      <section aria-label="Player colours">
        <h3>Player colours</h3>
        <p className="muted">
          Each player kit is made once in each of these, and players sit in this order.
        </p>
        <PlayerColorList run={run} />
      </section>
    </main>
  );
}

/** Saves pictures into the project, each named after its file. */
function addImages(files: FileList | null, run: Run): void {
  for (const file of Array.from(files ?? [])) {
    run(async () => {
      const image = await readImage(file).catch(() => {
        throw new Error(`"${file.name}" is not a picture; add a PNG, JPEG, GIF, WebP or SVG.`);
      });
      await addImageAsset(projectId(), assetPath(image.name), image.base64);
    });
  }
}

/** The page's main action: picks pictures to add. They can be dropped on the page too. */
function AddImages({ run }: Readonly<{ run: Run }>) {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button variant="primary" icon="plus" onClick={() => picker.current?.click()}>
        Add images
      </Button>
      <input
        ref={picker}
        type="file"
        accept="image/*"
        multiple
        hidden
        aria-label="Add images"
        onChange={(e) => {
          addImages(e.target.files, run);
          e.target.value = '';
        }}
      />
    </>
  );
}

function ImageCard({ name, image, run }: Readonly<{ name: string; image: Asset; run: Run }>) {
  const setTiles = (rows: number, cols: number) =>
    run(() => setImageAsset(projectId(), name, { file: image.file, rows, cols }));
  const rename = () =>
    run(async () => {
      const to = await ask({
        title: `Rename "${name}"`,
        text: 'Components that show the image are changed too.',
        label: 'New name',
        value: name,
        action: 'Rename',
      });
      if (to && to !== name) await renameImage(name, to);
    });
  const remove = () =>
    run(async () => {
      const yes = await confirm({
        title: `Remove "${name}"?`,
        text: `This takes the name off ${image.file}. The file stays in the project.`,
        action: 'Remove',
        danger: true,
      });
      if (yes) await removeImageAsset(projectId(), name);
    });
  return (
    <li className="asset-image" aria-label={name}>
      <TilePicker image={image} label={`Tiles of ${name}`} />
      <div className="asset-heading">
        <div className="asset-name">
          <strong>{name}</strong>
          <span>{image.file}</span>
        </div>
        <Menu
          label={`Actions for ${name}`}
          button={{ kind: 'icon', icon: 'more' }}
          items={[
            {
              label: 'Rename',
              icon: 'edit',
              hint: 'Components that show the image are changed too.',
              onSelect: rename,
            },
            {
              label: 'Remove',
              icon: 'trash',
              danger: true,
              hint: 'Takes the name off the image. The file stays.',
              onSelect: remove,
            },
          ]}
        />
      </div>
      <div className="asset-tiles">
        <WholeNumber
          label="Rows"
          value={image.rows}
          onChange={(rows) => setTiles(rows, image.cols)}
        />
        <WholeNumber
          label="Columns"
          value={image.cols}
          onChange={(cols) => setTiles(image.rows, cols)}
        />
      </div>
    </li>
  );
}

/**
 * Images components show straight from a file, such as card art a field names in
 * the inventory. Naming one moves it up among the images, where it can be cut
 * into tiles and picked in the designer; the components keep working as they are.
 */
function FileImagesSection({ run }: Readonly<{ run: Run }>) {
  const view = useStore((s) => s.view);
  const components = useDesign((s) => s.components);
  const found = useMemo(
    () => (view ? fileImages(view.types, components, view.assets) : []),
    [view, components],
  );
  if (found.length === 0) return null;
  return (
    <section aria-label="Images used by file">
      <h3>Used by file</h3>
      <p className="muted">
        Components show these straight from their files, such as art a field names in the inventory.
        Name one to cut it into tiles or pick it in the designer.
      </p>
      <ul className="asset-images">
        {found.map((image) => (
          <FileImageCard key={image.file} image={image} run={run} />
        ))}
      </ul>
    </section>
  );
}

function FileImageCard({ image, run }: Readonly<{ image: FileImage; run: Run }>) {
  const images = useStore((s) => s.view?.assets.images ?? {});
  const stem = image.file.replace(/^.*\//, '').replace(/\.[^.]*$/, '');
  const name = () =>
    run(async () => {
      const chosen = await ask({
        title: `Name ${image.file}`,
        text: 'Components that show the file keep showing it.',
        label: 'Name',
        value: freeTypeId(stem, Object.keys(images)),
        action: 'Name',
      });
      const slug = chosen && slugify(chosen);
      // Naming a file never takes the name off another image.
      if (slug && images[slug]) throw new Error(`"${slug}" already names ${images[slug].file}.`);
      if (slug) await setImageAsset(projectId(), slug, { file: image.file, rows: 1, cols: 1 });
    });
  return (
    <li className="asset-image by-file" aria-label={image.file}>
      <TilePicker image={{ file: image.file, rows: 1, cols: 1 }} label={`Picture ${image.file}`} />
      <div className="asset-heading">
        <div className="asset-name">
          <strong>{image.file}</strong>
          <span>Shown by {image.shownBy.join(', ')}</span>
        </div>
        <Button onClick={name}>Name it</Button>
      </div>
    </li>
  );
}

/** A count from 1, reported once what is typed is one. */
function WholeNumber({
  label,
  value,
  onChange,
}: Readonly<{ label: string; value: number; onChange: (value: number) => void }>) {
  const [typed, setTyped] = useState(String(value));
  // Taken up again when the count changes elsewhere, such as in the file.
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setTyped(String(value));
  }
  return (
    <Field label={label}>
      <input
        type="number"
        min={1}
        value={typed}
        onChange={(e) => {
          setTyped(e.target.value);
          if (isCount(e.target.value) && Number(e.target.value) !== value) {
            onChange(Number(e.target.value));
          }
        }}
      />
    </Field>
  );
}

const isCount = (text: string) => /^[1-9]\d*$/.test(text);

/**
 * Named colours, usable on any component by name. Any of them can be a player
 * colour: player kits are made in those, in the order they were marked.
 */
function ColorsSection({ run }: Readonly<{ run: Run }>) {
  const colors = useStore((s) => s.view?.assets.colors ?? {});
  const players = usePlayerColors(run);
  const [name, setName] = useState('');
  const [color, setColor] = useState('#888888');
  const add = () => {
    const slug = slugify(name);
    if (slug) run(() => setColorAsset(projectId(), slug, color).then(() => setName('')));
  };
  return (
    <section aria-label="Colours">
      <h3>Colours</h3>
      <ul className="asset-colors">
        {Object.entries(colors).map(([key, value]) => (
          <li key={key}>
            <ColorPicker
              label={`Colour ${key}`}
              value={value}
              onPicked={(picked) => run(() => setColorAsset(projectId(), key, picked))}
            />
            <strong>{key}</strong>
            <Chip>{value}</Chip>
            <Checkbox
              label="Player colour"
              checked={players.isPlayer(key)}
              onChange={(on) => players.mark(key, on)}
            />
            <IconButton
              icon="trash"
              label={`Remove colour ${key}`}
              onClick={() => run(() => removeColorAsset(projectId(), key))}
            />
          </li>
        ))}
      </ul>
      <form
        className="asset-new-color"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <Field label="New colour">
          <input
            aria-label="New colour name"
            placeholder="sea"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <input
          type="color"
          aria-label="New colour"
          value={color}
          onChange={(e) => setColor(e.target.value)}
        />
        <Button submit disabled={!name.trim()}>
          Add colour
        </Button>
      </form>
    </section>
  );
}

/**
 * A colour picker that saves once a colour is settled on (the picker closed),
 * not at every colour passed on the way there.
 */
function ColorPicker({
  label,
  value,
  onPicked,
}: Readonly<{ label: string; value: string; onPicked: (color: string) => void }>) {
  const hex = /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : '#888888';
  const [picking, setPicking] = useState<string>();
  return (
    <input
      type="color"
      aria-label={label}
      value={picking ?? hex}
      onChange={(e) => setPicking(e.target.value)}
      onBlur={() => {
        if (picking && picking !== hex) onPicked(picking);
        setPicking(undefined);
      }}
    />
  );
}
