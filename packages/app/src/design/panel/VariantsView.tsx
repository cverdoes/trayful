// The inspector's other view of a component: its variants, the looks its copies
// take. What varies (its data fields, and those its faces imply), whether it is
// part of the player kit, and the variants the box holds, one of which the
// canvas draws.
import { componentFields, PLAYER_FIELD, type ComponentType } from '@trayful/formats/browser';
import { previewPiece } from '../../render/Preview';
import { Thumbnail } from '../../render/Thumbnail';
import { showDesignPage } from '../../route';
import { Button } from '../../ui/Button';
import type { BoxComponent } from '../api';
import { designName, distinctDesigns } from '../samples';
import { useDesign } from '../store';
import { FieldsSection } from './FieldsSection';
import { KitSection } from './KitSection';
import { Section } from './Section';

/** At most this many variants are drawn; the Inventory page has them all. */
const SHOWN = 24;

/** How long the longer side of each variant's picture is, in pixels. */
const LENGTH = 72;

/** The variants of a component: one per set of field values in the box, copies counted once. */
export function useVariants(type: ComponentType): BoxComponent[] {
  const components = useDesign((s) => s.components);
  return distinctDesigns(components.filter((c) => c.type === type.id));
}

/** The Variants view: what varies, the player kit, and the variants themselves. */
export function VariantsView({ type }: Readonly<{ type: ComponentType }>) {
  return (
    <>
      <VariantList type={type} />
      <FieldsSection type={type} />
      <ImpliedFields type={type} />
      <KitSection type={type} />
    </>
  );
}

/** Each variant in the box as a picture; the one picked is drawn on the canvas. */
function VariantList({ type }: Readonly<{ type: ComponentType }>) {
  const variants = useVariants(type);
  const sample = useDesign((s) => s.sample);
  // The draft, not the saved type, so an edit not yet saved shows here too.
  const types = { [type.id]: type };
  return (
    <Section title="Variants">
      {variants.length === 0 ? (
        <p className="muted">
          None in the box yet: the canvas shows stand-in values. Add some on the Inventory page.
        </p>
      ) : (
        <ul className="design-variants">
          {variants.slice(0, SHOWN).map((variant) => (
            <li key={variant.id}>
              <button
                type="button"
                aria-pressed={variant.id === sample}
                onClick={() => useDesign.setState({ sample: variant.id })}
              >
                <Thumbnail
                  piece={previewPiece(type, variant.data, 'up')}
                  length={LENGTH}
                  types={types}
                />
                <span>{designName(variant)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {variants.length > SHOWN && (
        <p className="muted">And {variants.length - SHOWN} more on the Inventory page.</p>
      )}
      <Button icon="box" onClick={() => showDesignPage('tray')}>
        Edit on the Inventory page
      </Button>
    </Section>
  );
}

/** Why a field no one declared is there: what on the faces asks for it. */
function impliedBy(name: string): string {
  if (name === 'tile') return 'the tile its image shows';
  if (name === PLAYER_FIELD) return 'its player’s colour, from the player kit';
  return 'shown by a label';
}

/** The fields the faces imply, which vary as declared ones do but are not edited here. */
function ImpliedFields({ type }: Readonly<{ type: ComponentType }>) {
  const implied = Object.keys(componentFields(type)).filter(
    (name) => !(name in (type.fields ?? {})),
  );
  if (implied.length === 0) return null;
  return (
    <Section title="Also varies">
      <ul className="design-implied">
        {implied.map((name) => (
          <li key={name}>
            <code>{name}</code> {impliedBy(name)}
          </li>
        ))}
      </ul>
    </Section>
  );
}
