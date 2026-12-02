// A cell of the Tray for an image field: the picture it names, small, beside the
// name or path, with the project's images to pick from and a picture to add.
import { useId, useRef, type DragEvent } from 'react';
import { projectFileUrl } from '../../render/images';
import { useStore } from '../../store';
import { Icon } from '../../ui/Icon';
import { addImageAsset } from '../api';
import { assetPath } from '../edit';
import { readImage } from '../files';
import { projectId, useDesign } from '../store';

/** The image names and paths worth offering: the named images, then those other designs use. */
export function imageChoices(named: readonly string[], used: readonly unknown[]): string[] {
  const paths = used.filter((v): v is string => typeof v === 'string' && v !== '');
  return [...new Set([...named, ...paths.toSorted((a, b) => a.localeCompare(b))])];
}

export function ImageCell({
  field,
  value,
  label,
  onChange,
}: Readonly<{
  /** The field's name, to offer what the component's other designs use. */
  field: string;
  value: string | undefined;
  label: string;
  onChange: (value: string | undefined) => void;
}>) {
  const list = useId();
  const view = useStore((s) => s.view);
  const images = view?.assets.images ?? {};
  const type = useDesign((s) => s.draft?.id);
  const components = useDesign((s) => s.components);
  const used = components.filter((c) => c.type === type).map((c) => c.data[field]);
  const file = value ? (images[value]?.file ?? value) : undefined;

  const add = async (picked: File | undefined) => {
    if (!picked) return;
    try {
      const image = await readImage(picked);
      const { name } = await addImageAsset(projectId(), assetPath(image.name), image.base64);
      onChange(name);
    } catch (err) {
      useDesign.setState({ message: `Could not add the image: ${(err as Error).message}` });
    }
  };
  const drop = (e: DragEvent) => {
    const picked = e.dataTransfer.files[0];
    if (!picked) return;
    e.preventDefault();
    void add(picked);
  };

  return (
    <div
      className="tray-image-cell"
      onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()}
      onDrop={drop}
    >
      {file && view ? (
        <img className="tray-image-thumb" src={projectFileUrl(view, file)} alt="" />
      ) : (
        <span className="tray-image-thumb" aria-hidden="true" />
      )}
      <input
        type="text"
        aria-label={label}
        list={list}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value)}
      />
      <datalist id={list}>
        {imageChoices(Object.keys(images), used).map((choice) => (
          <option key={choice} value={choice} />
        ))}
      </datalist>
      <AddPicture label={label} onPick={(picked) => void add(picked)} />
    </div>
  );
}

/** A button that picks a picture file to add. */
function AddPicture({
  label,
  onPick,
}: Readonly<{ label: string; onPick: (file: File | undefined) => void }>) {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        className="tray-image-add"
        aria-label={`Add a picture for ${label}`}
        title="Add a picture, or drop one here"
        onClick={() => picker.current?.click()}
      >
        <Icon name="image" />
      </button>
      <input
        ref={picker}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const picked = e.target.files?.[0];
          e.target.value = '';
          onPick(picked);
        }}
      />
    </>
  );
}
