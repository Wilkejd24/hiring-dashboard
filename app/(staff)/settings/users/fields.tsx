import { Chip } from "@/components/display/chip";
import { ClipboardCheck, Megaphone, Receipt, Users, type IconProps } from "@/components/icons/icons";
import { moduleAccent } from "@/components/appearance/module-colors";
import type { LeveledModule } from "./module-levels";

const ICONS = { hiring: Users, onboarding: ClipboardCheck, receipts: Receipt, communications: Megaphone };

export function ModuleIcon({ module, ...rest }: { module: LeveledModule["key"] } & IconProps) {
  const Icon = ICONS[module];
  return <Icon {...rest} className="shrink-0" style={{ color: moduleAccent(module) }} />;
}

export function FormError({ children }: { children: React.ReactNode }) {
  return children ? (
    <p role="alert" className="border-l-4 border-border-strong pl-2 text-sm font-semibold text-text">
      {children}
    </p>
  ) : null;
}

export function StatusBadge({ active }: { active: boolean }) {
  return <Chip variant={active ? "success" : "neutral"}>{active ? "Active" : "Inactive"}</Chip>;
}
