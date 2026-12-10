// Draws the question that `confirm`, `choose`, `ask` or `fill` has open.
import { useState } from 'react';
import { Button } from './Button';
import { Dialog } from './Dialog';
import {
  choicesOf,
  settled,
  useDialogs,
  type Answers,
  type FormField,
  type FormOption,
  type OpenDialog,
} from './dialogs';
import { Field } from './Field';

/** The question open now, as a dialog. Sits once at the top of the app. */
export function DialogHost() {
  const open = useDialogs((s) => s.open);
  if (!open) return null;
  if (open.kind === 'confirm') return <ConfirmDialog open={open} />;
  if (open.kind === 'choice') return <ChoiceDialog open={open} />;
  return <FormDialog key={open.question.title} open={open} />;
}

function ChoiceDialog({ open }: Readonly<{ open: Extract<OpenDialog, { kind: 'choice' }> }>) {
  const { title, facts, text, options } = open.question;
  return (
    <Dialog
      title={title}
      size="sm"
      onClose={() => open.answer(undefined)}
      actions={options.map((option) => (
        <Button
          key={option.value}
          variant={option.variant}
          onClick={() => open.answer(option.value)}
          data-focus={option.variant === 'primary' ? '' : undefined}
        >
          {option.label}
        </Button>
      ))}
    >
      {facts && facts.length > 0 && (
        <ul className="ui-dialog-facts">
          {facts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
      )}
      {text && <p>{text}</p>}
    </Dialog>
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
  const [typed, setTyped] = useState<Answers>({});
  const answers = settled(fields, typed);
  const shown = fields.filter((f) => f.name in answers);
  const answerable = shown.every(
    (f) => f.options !== undefined || f.allowEmpty === true || answers[f.name]!.trim() !== '',
  );
  const answer = (name: string, value: string) => setTyped((a) => ({ ...a, [name]: value }));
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
      {shown.map((field) => (
        <Field key={field.name} label={field.label} hint={field.hint}>
          <FieldBox
            field={field}
            choices={choicesOf(field, answers)}
            value={answers[field.name]!}
            onChange={answer}
          />
        </Field>
      ))}
    </Dialog>
  );
}

/** The box of one form field: a drop-down of its choices, or a text box. */
function FieldBox({
  field,
  choices,
  value,
  onChange,
}: Readonly<{
  field: FormField;
  choices: readonly FormOption[] | undefined;
  value: string;
  onChange: (name: string, value: string) => void;
}>) {
  if (choices) {
    return (
      <select value={value} onChange={(e) => onChange(field.name, e.target.value)}>
        {choices.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    );
  }
  return <input type="text" value={value} onChange={(e) => onChange(field.name, e.target.value)} />;
}
