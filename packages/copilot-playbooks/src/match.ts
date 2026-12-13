import { PLAYBOOKS } from "./playbooks";
import type { Phase, Playbook } from "./schema";

/** Entries triggered by this exact code in this phase, in playbook order: check the first one first. */
export function match(code: string, phase: Phase): Playbook[] {
  return PLAYBOOKS.filter((entry) => entry.phase === phase && entry.triggers.codes.includes(code));
}
