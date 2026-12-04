// A question mark that explains a word in a sentence or two, with a link to the page
// of the documentation that says more. Pointing at it or focusing it shows the
// explanation; a click keeps it open until a click elsewhere or Escape.
import { useId, useState } from 'react';
import { Icon } from './Icon';

export interface Help {
  /** One or two sentences on what the thing is. */
  text: string;
  /** The page of the docs that says more, such as `howto/design-components.md#undo`. */
  doc?: string;
}

/** The address of a page of the docs, on the docs page. */
function docAddress(doc: string): string {
  const [file, anchor] = doc.split('#');
  return `?docs=${file}${anchor ? `#${anchor}` : ''}`;
}

export function HelpTip({ about, help }: Readonly<{ about: string; help: Help }>) {
  const [pointed, setPointed] = useState(false);
  const [kept, setKept] = useState(false);
  const id = useId();
  const open = pointed || kept;
  return (
    <span
      className="ui-help"
      onMouseEnter={() => setPointed(true)}
      onMouseLeave={() => setPointed(false)}
      onFocus={() => setPointed(true)}
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget)) return;
        setPointed(false);
        setKept(false);
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return;
        e.stopPropagation();
        setPointed(false);
        setKept(false);
      }}
    >
      <button
        type="button"
        className="ui-help-button"
        aria-label={`What is ${about}?`}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onClick={() => setKept(!kept)}
      >
        <Icon name="help" size={16} />
      </button>
      {open && (
        <span className="ui-help-text" role="tooltip" id={id}>
          {help.text}
          {help.doc && (
            <a href={docAddress(help.doc)} target="_blank" rel="noreferrer">
              Learn more
            </a>
          )}
        </span>
      )}
    </span>
  );
}
