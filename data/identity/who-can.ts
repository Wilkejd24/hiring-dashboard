import { eq, inArray, or, sql, type SQL } from "drizzle-orm";
import { communicationsLevels, onboardingLevels, receiptsLevels } from "@/data/core/app-roles";
import { user } from "@/data/core/schema";
import { appRoles, COMMUNICATIONS_PERMISSIONS, EVERYONE_PERMISSIONS, FINANCE_PERMISSIONS, LEVEL_PERMISSIONS, ROLE_PERMISSIONS, type Permission } from "./permissions";

/** The columns `can` decides from, for a query that asks about people it finds. */
export const accessColumns = {
  appRole: user.appRole,
  onboardingLevel: user.onboardingLevel,
  receiptsLevel: user.receiptsLevel,
  communicationsLevel: user.communicationsLevel,
  financeAccess: user.financeAccess,
  communicationsAccess: user.communicationsAccess,
};

/**
 * `can` as a condition on the `user` table, made from the same tables, so a list of people (who may be picked, who is
 * emailed) follows the same rule. It does not ask whether they are active. Tested against `can` for every combination.
 */
export function whoCan(permission: Permission): SQL {
  if (EVERYONE_PERMISSIONS.includes(permission)) return sql`true`;
  const roles = appRoles.filter((r) => ROLE_PERMISSIONS[r].includes(permission));
  const onboarding = onboardingLevels.filter((l) => LEVEL_PERMISSIONS.onboardingLevel[l].includes(permission));
  const receipts = receiptsLevels.filter((l) => LEVEL_PERMISSIONS.receiptsLevel[l].includes(permission));
  const communications = communicationsLevels.filter((l) => LEVEL_PERMISSIONS.communicationsLevel[l].includes(permission));
  return (
    or(
      roles.length > 0 ? inArray(user.appRole, roles) : undefined,
      onboarding.length > 0 ? inArray(user.onboardingLevel, onboarding) : undefined,
      receipts.length > 0 ? inArray(user.receiptsLevel, receipts) : undefined,
      communications.length > 0 ? inArray(user.communicationsLevel, communications) : undefined,
      FINANCE_PERMISSIONS.includes(permission) ? eq(user.financeAccess, true) : undefined,
      COMMUNICATIONS_PERMISSIONS.includes(permission) ? eq(user.communicationsAccess, true) : undefined,
    ) ?? sql`false`
  );
}

/** `seesOnlyTasks` as a condition on the `user` table. */
export const whoSeesOnlyTasks = () => sql<boolean>`(not ${whoCan("candidate.view")} and not ${whoCan("onboarding.view")})`;
