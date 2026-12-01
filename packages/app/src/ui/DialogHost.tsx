// Draws the question that `confirm`, `ask` or `fill` has open.
import { useState } from 'react';
import { Button } from './Button';
import { Dialog } from './Dialog';
import { useDialogs, type Answers, type FormField, type OpenDialog } from './dialogs';
import { Field } from './Field';

/** The question open now, as a dialog. Sits once at the top of the app. */
export function DialogHost() {
  const open = useDialogs((s) => s.open);
  if (!open) return null;
  return open.kind === 'confirm' ? (
    <ConfirmDialog open={open} />
  ) : (
    <FormDialog key={open.question.title} open={open} />
  );
}

function ConfirmDialog({ open }: Readonly<{ open: Extract<OpenDialog, { kind: 'confirm' }> }>) {
  const { title, text, action, danger } = open.question;
  return (
    <Dialog
      title={title}
      size="sm"
      onClose={() => open.answer(false)}
      actions={
        <>
          {/* What removes something does not start with the focus, so Enter alone does not remove. */}
          <Button onClick={() => open.answer(false)} data-focus={danger ? '' : undefined}>
            Cancel
          </Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            onClick={() => open.answer(true)}
            data-focus={danger ? undefined : ''}
          >
            {action}
          </Button>
        </>
      }
    >
      {text && <p>{text}</p>}
    </Dialog>
  );
}

function FormDialog({ open }: Readonly<{ open: Extract<OpenDialog, { kind: 'form' }> }>) {
  const { title, text, fields, action = 'OK' } = open.question;
  const [answers, setAnswers] = useState<Answers>(() =>
    Object.fromEntries(fields.map((f) => [f.name, f.value ?? f.options?.[0]?.value ?? ''])),
  );
  const answerable = fields.every(
    (f) => f.options !== undefined || f.allowEmpty === true || answers[f.name]!.trim() !== '',
  );
  const answer = (name: string, value: string) => setAnswers((a) => ({ ...a, [name]: value }));
  return (
    <Dialog
      title={title}
      size="sm"
      onClose={() => open.answer(undefined)}
      onSubmit={() => {
        if (answerable) open.answer(answers);
      }}
      actions={
        <>
          <Button onClick={() => open.answer(undefined)}>Cancel</Button>
          <Button variant="primary" submit disabled={!answerable}>
            {action}
          </Button>
        </>
      }
    >
      {text && <p>{text}</p>}
      {fields.map((field) => (
        <Field key={field.name} label={field.label} hint={field.hint}>
          <FieldBox field={field} value={answers[field.name]!} onChange={answer} />
        </Field>
      ))}
    </Dialog>
  );
}

/** The box of one form field: a drop-down of its options, or a text box. */
function FieldBox({
  field,
  value,
  onChange,
}: Readonly<{ field: FormField; value: string; onChange: (name: string, value: string) => void }>) {
  if (field.options) {
    return (
      <select value={value} onChange={(e) => onChange(field.name, e.target.value)}>
        {field.options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    );
  }
  return <input type="text" value={value} onChange={(e) => onChange(field.name, e.target.value)} />;
}
