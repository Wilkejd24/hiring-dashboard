import type { RolePage } from "@/data/access/roles";

/** Epic 16 story 2: the role's hiring lead and team, and whether the role is limited to them. Nothing when none is set. */
export function HiringTeamLine({ team }: { team: RolePage["team"] }) {
  if (!team.lead && team.members.length === 0 && !team.limited) return null;
  const name = (p: { name: string; active: boolean }) => (p.active ? p.name : `${p.name} (inactive)`);
  return (
    <p className="text-sm text-text-muted break-words" data-testid="hiring-team">
      {[
        team.lead ? `Hiring lead: ${name(team.lead)}` : "No hiring lead",
        team.members.length ? `Team: ${team.members.map(name).join(", ")}` : null,
        team.limited ? "Only the hiring team and admins can see this role" : null,
      ]
        .filter(Boolean)
        .join(" · ")}
    </p>
  );
}
