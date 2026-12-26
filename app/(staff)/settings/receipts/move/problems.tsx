"use client";

// A titled list of things worth knowing about a move.

export function Problems({ list, title = "Worth knowing" }: { list: string[]; title?: string }) {
  if (!list.length) return null;
  return (
    <div className="text-sm">
      <p className="font-semibold">{title}</p>
      <ul className="max-h-60 list-disc overflow-y-auto pl-5" tabIndex={0} aria-label={title}>
        {list.map((line, i) => (
          <li key={i} className="break-words">
            {line}
          </li>
        ))}
      </ul>
    </div>
  );
}
