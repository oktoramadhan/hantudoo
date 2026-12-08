// Renders a task's raw text with tags and links styled, keeping every character
// in place so it lines up exactly under the transparent text field.

const TOKEN = /\[([^\]\n]+)\]\(([^)\s]+)\)|(?<=^|\s)#[\p{L}\p{N}_][\p{L}\p{N}_-]*/gu;

type Token =
  | { type: 'text'; text: string }
  | { type: 'tag'; text: string }
  | { type: 'link'; label: string; url: string };

export function tokenize(text: string): Token[] {
  const out: Token[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const at = m.index!;
    if (at > last) out.push({ type: 'text', text: text.slice(last, at) });
    if (m[1] !== undefined) out.push({ type: 'link', label: m[1], url: m[2] });
    else out.push({ type: 'tag', text: m[0] });
    last = at + m[0].length;
  }
  if (last < text.length) out.push({ type: 'text', text: text.slice(last) });
  return out;
}

/** The link or tag under character `index`, for ⌘-click. */
export function tokenAt(text: string, index: number): { url?: string; tag?: string } | null {
  for (const m of text.matchAll(TOKEN)) {
    const at = m.index!;
    if (index >= at && index <= at + m[0].length) {
      return m[1] !== undefined ? { url: m[2] } : { tag: m[0].toLowerCase() };
    }
  }
  return null;
}

export function RichText({ text }: { text: string }) {
  return (
    <>
      {tokenize(text).map((t, i) => {
        if (t.type === 'text') return <span key={i}>{t.text}</span>;
        if (t.type === 'tag')
          return (
            <span key={i} className="tag">
              {t.text}
            </span>
          );
        return (
          <span key={i} className="link">
            <span className="link-mark">[</span>
            <span className="link-label">{t.label}</span>
            <span className="link-mark">](</span>
            <span className="link-url">{t.url}</span>
            <span className="link-mark">)</span>
          </span>
        );
      })}
    </>
  );
}
