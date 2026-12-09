import { parseLegal, splitTodo } from '@sora/shared';

function Inline({ text }: { text: string }) {
  return (
    <>
      {splitTodo(text).map((s, i) =>
        s.todo ? (
          <mark key={i} className="rounded bg-amber-100 px-1 text-amber-900" title="Perlu diisi pemilik usaha">
            {s.text}
          </mark>
        ) : (
          <span key={i}>{s.text}</span>
        ),
      )}
    </>
  );
}

/** Renders policy text (see parseLegal) as React elements; no HTML is ever injected. */
export function LegalText({ body }: { body: string }) {
  return (
    <div className="space-y-4 text-[15px] leading-relaxed text-ink-700">
      {parseLegal(body).map((b, i) =>
        b.type === 'h' ? (
          <h2 key={i} className="pt-3 text-lg font-semibold text-ink-900">
            <Inline text={b.text} />
          </h2>
        ) : b.type === 'ul' ? (
          <ul key={i} className="list-disc space-y-1.5 pl-5">
            {b.items.map((it, j) => (
              <li key={j}>
                <Inline text={it} />
              </li>
            ))}
          </ul>
        ) : (
          <p key={i}>
            <Inline text={b.text} />
          </p>
        ),
      )}
    </div>
  );
}
