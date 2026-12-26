// An application's address, one line each.

export function AddressLines({ lines }: { lines: string[] }) {
  return lines.map((line, i) => (
    <span key={i} className="block">
      {line}
    </span>
  ));
}
