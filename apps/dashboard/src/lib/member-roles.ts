import type { MemberRole } from "../members";
import { type MembersCopy, en } from "../messages/members/en";

/** The roles an invitation or a role change may give. Owner is never offered. */
export const ROLE_OPTIONS: readonly MemberRole[] = ["admin", "operator", "viewer"];

type RoleNames = MembersCopy["roles"];

/** One role in the active language; a role the console has no word for reads as itself, capitalised. */
export function roleLabel(role: string, m: RoleNames = en.roles): string {
  const name = role.trim();
  return (m as Record<string, string>)[name] ?? name.charAt(0).toUpperCase() + name.slice(1);
}

/** `"owner,admin"` reads as "Owner, Admin". */
export function rolesLabel(roles: string, m: RoleNames = en.roles): string {
  return roles
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean)
    .map((name) => roleLabel(name, m))
    .join(", ");
}

export const isOwnerRole = (role: string) => role.split(",").includes("owner");
