import { ComponentType, flattenIssues, formatPath } from '@trayful/formats/browser';
import { Document, isScalar, parseDocument, visit } from 'yaml';

/**
 * A type as a library file would hold it, for a type not saved to one yet. Short
 * lists of plain values are written on one line, as `[63, 88]`.
 */
export function typeYaml(type: ComponentType): string {
  const doc = new Document([type]);
  visit(doc, {
    Seq: (_key, node) => {
      if (node !== doc.contents && node.items.every(isScalar)) node.flow = true;
    },
  });
  return doc.toString({ flowCollectionPadding: false, lineWidth: 0, singleQuote: true });
}

/**
 * Reads the YAML pane's text as the type `id`: the type, or what is wrong with the
 * text, each problem on a line of its own.
 */
export function readType(text: string, id: string): { type?: ComponentType; problems: string[] } {
  const doc = parseDocument(text);
  if (doc.errors.length) return { problems: doc.errors.map((e) => e.message.split('\n')[0]!) };
  const result = ComponentType.safeParse(doc.toJS());
  if (!result.success) {
    const issues = flattenIssues(result.error.issues);
    return { problems: issues.map((i) => `${formatPath(i.path) || 'component'}: ${i.message}`) };
  }
  if (result.data.id !== id) {
    return { problems: [`id: this is "${id}"; rename it with Rename, not here.`] };
  }
  return { type: result.data, problems: [] };
}
