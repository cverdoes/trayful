// Questions any code can put to the person in a dialog: a yes or no, one of a few ways on, a line of text, or a short form.
import { create } from 'zustand';

/** A yes-or-no question. `action` names the button that says yes, such as "Delete". */
export interface Confirmation {
  title: string;
  /** What saying yes does, when the title does not say it all. */
  text?: string;
  action: string;
  /** Whether saying yes removes something, so the button warns. */
  danger?: boolean;
}

/** One button of a choice. */
interface ChoiceOption {
  value: string;
  label: string;
  /** How the button looks: the main way on, one that removes something, or a plain one. */
  variant?: 'primary' | 'danger' | 'secondary';
}

/** A question with a few ways on, such as save, discard or go back, and facts to choose by. */
export interface Choice {
  title: string;
  /** Short facts, shown as a list above the text. */
  facts?: readonly string[];
  text?: string;
  /** The buttons along the bottom, the main one last. */
  options: readonly ChoiceOption[];
}

/** A question answered with a line of text. */
export interface Question {
  title: string;
  text?: string;
  /** The name of the box the answer is typed in. */
  label: string;
  /** What the box starts with. */
  value?: string;
  /** The name of the button that gives the answer; "OK" when left out. */
  action?: string;
  /** Whether an empty answer is one. Otherwise the answer cannot be given until something is typed. */
  allowEmpty?: boolean;
}

/** One choice of a drop-down. */
export interface FormOption {
  value: string;
  label: string;
}

/** One box of a form: a text box, or a drop-down when it has `options`. */
export interface FormField {
  /** The key its answer comes back under. */
  name: string;
  label: string;
  /** What the box starts with, or the option picked at first. */
  value?: string;
  hint?: string;
  /**
   * The choices of a drop-down, or a function that gives them from the other answers,
   * such as the player counts of the setup picked. A field with no choices is hidden.
   */
  options?: readonly FormOption[] | ((answers: Answers) => readonly FormOption[]);
  /** Whether an empty text box is an answer. Otherwise the form cannot be sent until something is typed. */
  allowEmpty?: boolean;
}

/** A few questions answered together, such as a name and a setup. */
export interface Form {
  title: string;
  text?: string;
  fields: readonly FormField[];
  /** The name of the button that sends the form; "OK" when left out. */
  action?: string;
}

/** A form's answers, by field name, text trimmed. */
export type Answers = Record<string, string>;

/** The choices a drop-down offers with these answers, or nothing for a text box. */
export function choicesOf(field: FormField, answers: Answers): readonly FormOption[] | undefined {
  return typeof field.options === 'function' ? field.options(answers) : field.options;
}

/**
 * The answers a form gives as it stands, from what the person typed or picked: a
 * drop-down's answer is always one of its choices, and a field with none is left out.
 */
export function settled(fields: readonly FormField[], typed: Answers): Answers {
  const answers: Answers = {};
  for (const field of fields) {
    const choices = choicesOf(field, { ...typed, ...answers });
    const value = typed[field.name] ?? field.value ?? '';
    if (!choices) answers[field.name] = value;
    else if (choices.length > 0) {
      answers[field.name] = choices.some((c) => c.value === value) ? value : choices[0]!.value;
    }
  }
  return answers;
}

/** The question open now, and how its answer gets back to who asked. */
export type OpenDialog =
  | { kind: 'confirm'; question: Confirmation; answer: (yes: boolean) => void }
  | { kind: 'choice'; question: Choice; answer: (value: string | undefined) => void }
  | { kind: 'form'; question: Form; answer: (answers: Answers | undefined) => void };

/** The question on screen, if any. `DialogHost` draws it. */
export const useDialogs = create<{ open?: OpenDialog }>(() => ({}));

/** Asks a yes-or-no question. Closing the dialog says no. */
export function confirm(question: Confirmation): Promise<boolean> {
  return new Promise((resolve) => {
    show({ kind: 'confirm', question, answer: closing(resolve) });
  });
}

/** Asks which of a few ways to go on. Closing the dialog gives nothing. */
export function choose(question: Choice): Promise<string | undefined> {
  return new Promise((resolve) => {
    show({ kind: 'choice', question, answer: closing(resolve) });
  });
}

/** Asks for a line of text, trimmed. Gives nothing when the person backs out. */
export async function ask(question: Question): Promise<string | undefined> {
  const { label, value, allowEmpty, ...rest } = question;
  const answers = await fill({ ...rest, fields: [{ name: 'answer', label, value, allowEmpty }] });
  return answers?.answer;
}

/** Asks the questions of a form together. Gives nothing when the person backs out. */
export function fill(form: Form): Promise<Answers | undefined> {
  return new Promise((resolve) => {
    show({
      kind: 'form',
      question: form,
      answer: closing((answers: Answers | undefined) => resolve(answers && trimmed(answers))),
    });
  });
}

function trimmed(answers: Answers): Answers {
  return Object.fromEntries(Object.entries(answers).map(([name, text]) => [name, text.trim()]));
}

/** Shows a question. One already open is backed out of first. */
function show(next: OpenDialog): void {
  const { open } = useDialogs.getState();
  if (open?.kind === 'confirm') open.answer(false);
  else open?.answer(undefined);
  useDialogs.setState({ open: next });
}

/** An answer that also takes the dialog away. */
function closing<T>(resolve: (value: T) => void): (value: T) => void {
  return (value) => {
    useDialogs.setState({ open: undefined });
    resolve(value);
  };
}
