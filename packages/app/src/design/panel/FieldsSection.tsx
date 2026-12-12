import type { ComponentType, Field } from '@trayful/formats/browser';
import { Button } from '../../ui/Button';
import { useState } from 'react';
import {
  fieldFromSpec,
  fieldKinds,
  fieldSpec,
  KIND_NAMES,
  parseDefault,
  setIn,
  withFieldRenamed,
  withNewField,
  type FieldSpec,
} from '../edit';
import { ListInput, Row, Select, TextInput } from './controls';
import { renameDraftField } from '../projectEdits';
import { Section } from './Section';
import { HELP } from './help';
import { editDraft } from '../store';

/** The type's data fields, which the inventory fills in for each design. */
export function FieldsSection({ type }: Readonly<{ type: ComponentType }>) {
  const fields = Object.entries(type.fields ?? {});
  return (
    <Section title="Data fields" help={HELP.fields}>
      {fields.length === 0 && <p className="muted">No fields: every component looks the same.</p>}
      {fields.map(([name, field]) => (
        <FieldEditor key={name} name={name} field={field} />
      ))}
      <Button icon="plus" onClick={() => editDraft(withNewField)}>
        Add field
      </Button>
    </Section>
  );
}

function FieldEditor({ name, field }: Readonly<{ name: string; field: Field }>) {
  const spec = fieldSpec(field);
  const update = (change: Partial<FieldSpec>) =>
    editDraft((t) => setIn(t, ['fields', name], fieldFromSpec({ ...spec, ...change })));
  return (
    <div className="design-field">
      <Row label="Name" path={['fields', name]}>
        {(id) => <FieldName id={id} name={name} />}
      </Row>
      <Row label="Kind">
        {(id) => (
          <Select
            id={id}
            value={spec.type}
            options={fieldKinds(spec.type)}
            labels={KIND_NAMES}
            onChange={(kind) => update({ type: kind ?? 'string' })}
          />
        )}
      </Row>
      {spec.type === 'enum' && (
        <Row label="Choices" path={['fields', name, 'enum']}>
          {(id) => (
            <ListInput
              id={id}
              values={spec.values}
              placeholder="red, green, blue"
              onChange={(values) => update({ values: values ?? [] })}
            />
          )}
        </Row>
      )}
      <Row label="Default" path={['fields', name, 'default']}>
        {(id) =>
          spec.type === 'enum' ? (
            <ChoiceDefault id={id} spec={spec} onChange={(value) => update({ default: value })} />
          ) : (
            <TextInput
              id={id}
              value={spec.default?.toString()}
              onChange={(text) => update({ default: parseDefault(text, spec) })}
            />
          )
        }
      </Row>
      <Row label="Description" path={['fields', name, 'description']}>
        {(id) => (
          <TextInput
            id={id}
            value={spec.description}
            placeholder="What the field is for"
            onChange={(text) => update({ description: text })}
          />
        )}
      </Row>
      <div className="design-field-actions">
        <label>
          <input
            type="checkbox"
            checked={!spec.optional}
            onChange={(e) => update({ optional: !e.target.checked })}
          />{' '}
          Required
        </label>
        <button
          type="button"
          onClick={() => editDraft((t) => setIn(t, ['fields', name], undefined))}
        >
          Remove
        </button>
      </div>
    </div>
  );
}

/** A choice list's default: one of its choices, or none. */
function ChoiceDefault({
  id,
  spec,
  onChange,
}: Readonly<{
  id: string;
  spec: FieldSpec;
  onChange: (value: string | number | undefined) => void;
}>) {
  return (
    <Select
      id={id}
      value={spec.default === undefined ? undefined : String(spec.default)}
      options={spec.values.map(String)}
      empty="None"
      onChange={(text) => onChange(spec.values.find((v) => String(v) === text))}
    />
  );
}

/**
 * A field's name, renamed when the box loses focus or Enter is pressed rather
 * than on every key, since each name in between would be a different field.
 */
function FieldName({ id, name }: Readonly<{ id: string; name: string }>) {
  const [text, setText] = useState(name);
  const commit = () => {
    const next = text.trim();
    if (next && next !== name) {
      // When the rename works the field shows under its new name; otherwise the old one is back.
      void renameDraftField(name, next, () =>
        editDraft((t) => withFieldRenamed(t, name, next)),
      ).then(() => setText(name));
    } else setText(name);
  };
  return (
    <input
      id={id}
      type="text"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && commit()}
    />
  );
}
