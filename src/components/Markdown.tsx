import type { ReactNode } from 'react';

/**
 * Markdown mínimo para las sesiones que genera la IA: ##, ###, viñetas, **negrita** y _cursiva_.
 * Construye elementos de React (nunca HTML en crudo), así que es seguro aunque el texto venga
 * a medias mientras llega por streaming.
 */
function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|_[^_]+_|\*[^*]+\*)/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    out.push(
      tok.startsWith('**') ? (
        <strong key={m.index} className="text-slate-100">{tok.slice(2, -2)}</strong>
      ) : (
        <em key={m.index} className="text-slate-400">{tok.slice(1, -1)}</em>
      ),
    );
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let list: string[] = [];

  const flushList = () => {
    if (!list.length) return;
    blocks.push(
      <ul key={`ul-${blocks.length}`} style={{ margin: '4px 0 8px', paddingLeft: '1.1rem', listStyle: 'disc' }}>
        {list.map((item, i) => (
          <li key={i} className="mb-1">{inline(item)}</li>
        ))}
      </ul>,
    );
    list = [];
  };

  for (const raw of text.split('\n')) {
    const line = raw.trimEnd();
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
    if (bullet) {
      list.push(bullet[1]);
      continue;
    }
    flushList();
    if (!line.trim()) continue;
    const k = `b-${blocks.length}`;
    if (line.startsWith('### ')) {
      blocks.push(<h3 key={k} className="text-sky-300 font-semibold mt-4 mb-1">{inline(line.slice(4))}</h3>);
    } else if (line.startsWith('## ')) {
      blocks.push(<h2 key={k} className="text-lg font-bold text-slate-50 mb-1">{inline(line.slice(3))}</h2>);
    } else if (line.startsWith('# ')) {
      blocks.push(<h2 key={k} className="text-lg font-bold text-slate-50 mb-1">{inline(line.slice(2))}</h2>);
    } else {
      blocks.push(<p key={k} className="mb-2">{inline(line)}</p>);
    }
  }
  flushList();
  return <div className="text-sm leading-relaxed">{blocks}</div>;
}
