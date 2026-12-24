/** Naming the places inside a channel (story 22.10). Pure. */

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const small = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

/** What a place's name says beyond its channel's: "Lobby slides" in Slides is "Lobby". */
export function partOf(place: string, channel: string): string {
  const at = place.toLowerCase().indexOf(channel.toLowerCase());
  if (at < 0) return place;
  return capital(`${place.slice(0, at)} ${place.slice(at + channel.length)}`.replace(/\s+/g, " ").replace(/^[\s,:–-]+|[\s,:–-]+$/g, ""));
}

/** "Pre-service and lobby". */
export const together = (parts: string[]) => {
  const said = [...new Set(parts.filter(Boolean))].map((p, i) => (i === 0 ? p : small(p)));
  return said.length < 2 ? (said[0] ?? "") : `${said.slice(0, -1).join(", ")} and ${said.at(-1)}`;
};
