// The designer's state: the type being edited, its problems, and saving it.
import {
  freeTypeId,
  typeDraftProblems,
  type ComponentType,
  sameValue,
  type Problem,
} from '@trayful/formats/browser';
import { create } from 'zustand';
import { useStore } from '../store';
import {
  deleteType,
  fetchComponents,
  fetchLibrary,
  saveType,
  saveTypeText,
  type BoxComponent,
  type Library,
  type Refused,
} from './api';
import { editType, type Path, type Side } from './edit';
import { redone, stepped, undone, type Steps } from './panel/steps';

/**
 * Where the type being edited stands: saved to its file, waiting to be saved,
 * being saved, not valid yet (so not saved), or refused by the server.
 */
export type SaveStatus = 'saved' | 'unsaved' | 'saving' | 'invalid' | 'conflict' | 'failed';

interface DesignStore {
  library?: Library;
  /** Everything in the box, for counts and sample designs. */
  components: BoxComponent[];
  /** The type being edited, with the user's latest changes. */
  draft?: ComponentType;
  /** The same type as its file has it; undefined until a new type is first saved. */
  saved?: ComponentType;
  /**
   * The version of the type's file that `saved` came from. A save is checked
   * against it, so a change made to the file meanwhile is not overwritten.
   */
  baseHash?: string;
  side: Side;
  /** Index of the selected layer on `side`. */
  layer?: number;
  /** Index of the selected drop area, when a target is selected instead of a layer. */
  target?: number;
  /** The inspector's page open instead of its main one: a side's labels or drawing, or the drop areas. */
  page?: InspectorPage;
  /** Id of the component whose field values fill the faces; none means stand-in values. */
  sample?: string;
  /** The inspector shows what varies between the component's variants instead of how it looks. */
  variants?: boolean;
  problems: Problem[];
  status: SaveStatus;
  /** Why the last removal, or a save made against an older file, was refused. */
  message?: string;
  /** Why the last save was refused, when it would have broken the project; the page explains it. */
  refusal?: Refused;
  newTypeOpen: boolean;
  /** Earlier versions of the draft, newest last, for undo. */
  past: ComponentType[];
  /** Versions undone, newest last, for redo. */
  future: ComponentType[];
  /** Inspector sections folded (true) or unfolded (false) by hand, by title. */
  folded: Record<string, boolean>;
  /**
   * The YAML pane's text and the type it reads as, from the last time typing there
   * changed the draft. While the draft is still that type, it is saved as this text,
   * so the comments typed reach its file. `saved` once this very text is in the file.
   */
  paneText?: { text: string; type: ComponentType; saved?: boolean };
}

/** A page of the inspector that takes the whole panel, with a way back to the main one. */
export type InspectorPage = { kind: 'labels' | 'drawing'; side: Side } | { kind: 'drop-areas' };

export const useDesign = create<DesignStore>(() => ({
  components: [],
  side: 'front',
  problems: [],
  status: 'saved',
  newTypeOpen: false,
  past: [],
  future: [],
  folded: {},
}));

/** Whether an inspector section is folded: as the person left it this page session, else as it starts. */
export function isFolded(
  folded: DesignStore['folded'],
  title: string,
  startsFolded: boolean,
): boolean {
  return folded[title] ?? startsFolded;
}

/** Folds or unfolds an inspector section, for every component, until the page is left. */
export function setFolded(title: string, folded: boolean): void {
  useDesign.setState((s) => ({ folded: { ...s.folded, [title]: folded } }));
}

/** How long after the last change a valid type is saved. */
const SAVE_DELAY = 600;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
/** The save on its way to the server, if any; changes made meanwhile are saved after it. */
let saving: Promise<void> | undefined;
/** The library file a new type goes into; the server picks one when this is unset. */
let newTypeFile: string | undefined;
/** Counts the types opened, so a save that ends after another type was opened is ignored. */
let opened = 0;

export const projectId = () => useStore.getState().view?.project ?? '';

/** The version of the file a type is in, as the library last listed it. */
function fileHash(library: Library | undefined, id: string | undefined): string | undefined {
  const file = library && id ? library.types[id] : undefined;
  return file && library?.files[file];
}

/** Fetches which file holds which type, and what is in the box. */
export async function loadLibrary(): Promise<void> {
  const [library, components] = await Promise.all([
    fetchLibrary(projectId()),
    fetchComponents(projectId()),
  ]);
  useDesign.setState({ library, components });
}

/** Shows a type as its file has it, dropping any unsaved changes to the type shown before. */
export function openType(type: ComponentType | undefined): void {
  clearTimeout(saveTimer);
  opened++;
  newTypeFile = undefined;
  const { components, library } = useDesign.getState();
  useDesign.setState({
    draft: type,
    saved: type,
    baseHash: fileHash(library, type?.id),
    side: 'front',
    layer: undefined,
    target: undefined,
    page: undefined,
    sample: type && components.find((c) => c.type === type.id)?.id,
    problems: type ? typeDraftProblems(type) : [],
    status: 'saved',
    message: undefined,
    refusal: undefined,
    past: [],
    future: [],
    paneText: undefined,
  });
}

/** Changes the draft to the type typed into the YAML pane, keeping the text to save. */
export function editFromPane(text: string, type: ComponentType): void {
  useDesign.setState({ paneText: { text, type } });
  editDraft(() => type, true);
}

/** Typed edits closer together than this are one step to undo, so typing a word is one step. */
export const UNDO_MERGE = 800;
let lastEdit = 0;

/**
 * Changes the type being edited, and saves it shortly after if it is valid. Each
 * change is a step to undo; with `typing`, it joins the typing just before it.
 */
export function editDraft(change: (type: ComponentType) => ComponentType, typing = false): void {
  const { draft, past } = useDesign.getState();
  if (!draft) return;
  const next = change(draft);
  if (next !== draft) {
    const now = Date.now();
    const merge = typing && now - lastEdit < UNDO_MERGE;
    lastEdit = typing ? now : 0;
    useDesign.setState(stepped({ past, future: [] }, draft, merge));
  }
  showDraft(next);
}

/** Steps back to the type as it was before the last change. */
export function undo(): void {
  step(undone);
}

/** Puts back the last change undone. */
export function redo(): void {
  step(redone);
}

function step(
  move: (
    steps: Steps<ComponentType>,
    current: ComponentType,
  ) => { value: ComponentType; steps: Steps<ComponentType> } | undefined,
): void {
  const { draft, past, future } = useDesign.getState();
  const moved = draft && move({ past, future }, draft);
  if (!moved) return;
  lastEdit = 0;
  useDesign.setState(moved.steps);
  showDraft(moved.value);
}

/** Shows a new version of the draft with its problems, and saves it soon if it has none. */
function showDraft(next: ComponentType): void {
  const problems = typeDraftProblems(next);
  useDesign.setState({
    draft: next,
    problems,
    status: problems.length ? 'invalid' : 'unsaved',
    message: undefined,
    refusal: undefined,
  });
  clearTimeout(saveTimer);
  if (!problems.length) saveTimer = setTimeout(() => void saveDraft(), SAVE_DELAY);
}

/** A change handler that sets one value of the type being edited; undefined removes it. */
export const setValue = (path: Path) => (value: unknown) =>
  editDraft((type) => editType(type, path, value), true);

/**
 * Saves the type being edited, unless it is unchanged or invalid. While a save is on
 * its way, this waits for it; changes made meanwhile are saved when it is back.
 */
export async function saveDraft(): Promise<void> {
  if (saving) return saving;
  const { draft, saved, status } = useDesign.getState();
  if (!draft || status === 'invalid') return;
  // Undoing back to the saved version leaves nothing to save, unless a comment was typed.
  if (sameValue(draft, saved) && !panePending()) {
    if (status === 'unsaved') useDesign.setState({ status: 'saved' });
    return;
  }
  saving = send(draft).finally(() => (saving = undefined));
  return saving;
}

async function send(draft: ComponentType): Promise<void> {
  const { baseHash, library, paneText } = useDesign.getState();
  const file = library?.types[draft.id] ?? newTypeFile;
  const sentFor = opened;
  useDesign.setState({ status: 'saving', refusal: undefined });
  // A type already in a file, last changed by typing its YAML, is saved as that text.
  const text =
    library?.types[draft.id] && paneText && sameValue(paneText.type, draft) && paneText.text;
  const result = text
    ? await saveTypeText(projectId(), draft.id, { text, baseHash })
    : await saveType(projectId(), draft, { baseHash, file });
  if (sentFor !== opened) return;
  if (!result.ok) {
    useDesign.setState(
      result.conflict
        ? { status: 'conflict', message: result.message }
        : { status: 'failed', refusal: result },
    );
    return;
  }
  useDesign.setState({
    library: result.library,
    saved: draft,
    baseHash: fileHash(result.library, draft.id),
    status: 'saved',
  });
  const pane = useDesign.getState().paneText;
  if (text && pane?.text === text) useDesign.setState({ paneText: { ...pane, saved: true } });
  // Changes made while the save was on its way are saved in turn.
  if (!sameValue(useDesign.getState().draft, draft) || panePending()) editDraft((type) => type);
}

/** Text typed into the YAML pane that the file does not have yet, such as a new comment. */
function panePending(): boolean {
  const { paneText, draft } = useDesign.getState();
  return !!paneText && !paneText.saved && !!draft && sameValue(paneText.type, draft);
}

/**
 * Before showing another type: finishes saving this one. True when nothing
 * unsaved is left, false when its changes would be lost.
 */
export async function settle(): Promise<boolean> {
  clearTimeout(saveTimer);
  await saving;
  if (useDesign.getState().status === 'unsaved') await saveDraft();
  return useDesign.getState().status === 'saved';
}

/** After a conflict: replaces the user's changes with the type as its file now has it. */
export async function reloadType(): Promise<void> {
  const id = useDesign.getState().draft?.id;
  await loadLibrary();
  openType(id ? useStore.getState().view?.types[id] : undefined);
}

/** After a conflict: saves the user's version over the newer one in the file. */
export async function keepMine(): Promise<void> {
  await loadLibrary();
  const { draft, library } = useDesign.getState();
  // Saving against the file as it is now replaces the other change on purpose.
  useDesign.setState({
    status: 'unsaved',
    saved: draft && useStore.getState().view?.types[draft.id],
    baseHash: fileHash(library, draft?.id),
  });
  await saveDraft();
}

/**
 * The project files changed (here or elsewhere): refreshes what the designer
 * knows, and shows the newer version of the type when there is nothing unsaved.
 */
export async function projectChanged(types: Record<string, ComponentType>): Promise<void> {
  await loadLibrary();
  if (showWhenLoaded(types)) return;
  const { draft, saved, status } = useDesign.getState();
  if (status !== 'saved') return;
  const current = draft && types[draft.id];
  if (!draft || !saved) openType(Object.values(types)[0]);
  else if (!current) openType(Object.values(types)[0]);
  else if (!sameValue(current, saved)) {
    const { side, layer, target, page, sample } = useDesign.getState();
    openType(current);
    useDesign.setState({ side, layer, target, page, sample });
  }
}

/** A type the server is changing (a rename), to show once the project has the change. */
interface Expected {
  id: string;
  /** Whether the type the project has is the changed one yet. */
  ready: (type: ComponentType) => boolean;
  /** Keeps the side and selection, for a change to the type already shown. */
  keepSelection: boolean;
}
let expected: Expected | undefined;

/** Shows a type the server is changing once the project has the change: now, or when it arrives. */
export function expectType(change: Expected): void {
  expected = change;
  showWhenLoaded(useStore.getState().view?.types ?? {});
}

function showWhenLoaded(types: Record<string, ComponentType>): boolean {
  const type = expected && types[expected.id];
  if (!expected || !type || !expected.ready(type)) return false;
  const { side, layer, target, page } = useDesign.getState();
  const keep = expected.keepSelection;
  expected = undefined;
  openType(type);
  if (keep) useDesign.setState({ side, layer, target, page });
  return true;
}

/**
 * Starts a new type named `name` from `start` (a preset, or a type to copy), and
 * saves it straight away so it is in the library: in `file` if given.
 */
export async function createType(
  start: Omit<ComponentType, 'id'>,
  name: string,
  file?: string,
): Promise<void> {
  const taken = Object.keys(useStore.getState().view?.types ?? {});
  // The id and name come first, as people write them; a copied type brings its own.
  const rest = Object.fromEntries(
    Object.entries(start).filter(([key]) => key !== 'id' && key !== 'name'),
  );
  const type = { id: freeTypeId(name, taken), name, ...rest } as ComponentType;
  openType(undefined);
  newTypeFile = file;
  useDesign.setState({ draft: type, newTypeOpen: false, status: 'unsaved' });
  await saveDraft();
}

/** Copies the type being edited into a new type, in the same file. */
export async function duplicateType(): Promise<void> {
  const { draft, library } = useDesign.getState();
  if (!draft) return;
  await createType(draft, `${draft.name ?? draft.id} copy`, library?.types[draft.id]);
}

/** Removes the type being edited from its library file. */
export async function removeDraftType(): Promise<void> {
  const { draft } = useDesign.getState();
  if (!draft) return;
  try {
    const library = await deleteType(projectId(), draft.id);
    useDesign.setState({ library });
    const types = Object.values(useStore.getState().view?.types ?? {});
    openType(types.find((t) => t.id !== draft.id));
  } catch (err) {
    // The type stays as it was, so this is a message, not a failed save.
    useDesign.setState({ message: (err as Error).message });
  }
}
