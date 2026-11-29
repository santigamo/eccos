import { CodeXmlIcon, type LucideIcon, PlugIcon } from "lucide-react";
import type { Choice } from "./choice-list";
import type { SetupCopy } from "../../messages/setup";

export type Tool = "make" | "n8n" | "zapier" | "other";

/** What each tool's guide says lives in messages/setup; what never changes with the language lives here. */
export const TOOL_IDS: Tool[] = ["make", "n8n", "zapier", "other"];

const ICONS: Record<Tool, LucideIcon> = { make: PlugIcon, n8n: PlugIcon, zapier: PlugIcon, other: CodeXmlIcon };

/** The shape of the address in that tool, shown in the paste field. */
export const PLACEHOLDERS: Record<Tool, string> = {
  make: "https://hook.eu2.make.com/…",
  n8n: "https://…/webhook/…",
  zapier: "https://hooks.zapier.com/hooks/catch/…",
  other: "https://",
};

/** The picker's cards, in the active language. */
export function toolChoices(m: SetupCopy): Choice<Tool>[] {
  return TOOL_IDS.map((id) => ({
    id,
    icon: ICONS[id],
    title: id === "other" ? m.pick.otherTitle : m.guides[id].name,
    detail: m.guides[id].detail,
  }));
}
