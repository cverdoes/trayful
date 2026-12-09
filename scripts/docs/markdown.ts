// Reading the docs' Markdown in the scripts that check and publish them.

/** Markdown without its code, where a link or image is only an example of how to write one. */
export function withoutCode(markdown: string): string {
  return markdown.replace(/^```[\s\S]*?^```/gm, '').replace(/`[^`\n]*`/g, '');
}
