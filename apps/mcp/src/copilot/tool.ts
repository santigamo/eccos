import type { CopilotActor } from "@eccos/console-contract";
import type { ToolAnnotations } from "@modelcontextprotocol/server";
import type { z } from "zod";
import type { AuditResource } from "../audit";
import type { Clients } from "../tools/registry";

/** Every way a copilot call fails: the whole error result, never free text. */
export const COPILOT_ERROR_CODES = [
  "step_up_required",
  "forbidden",
  "quota_exceeded",
  "invalid_arguments",
  "not_found",
  "precondition_failed",
  "upstream_error",
] as const;

export type CopilotErrorCode = (typeof COPILOT_ERROR_CODES)[number];

export class CopilotError extends Error {
  constructor(readonly code: CopilotErrorCode) {
    super(code);
  }
}

/** What one call gets: the actor `authorizeCopilot` returned on this request and the private bindings. */
export interface CopilotCall {
  actor: CopilotActor;
  clients: Clients;
  consoleOrigin: string;
  /** Identifiers the call's audit line carries. Never content or secrets. */
  trail: AuditResource;
}

/**
 * One copilot tool. `confirm` is how the host asks the person before a mutating call
 * (`_meta["avisso/confirm"]`); a read-only tool needs none. `run` returns the structured result
 * or throws a {@link CopilotError}.
 */
export interface CopilotTool<I extends z.ZodObject = z.ZodObject> {
  name: string;
  title: string;
  description: string;
  inputSchema: I;
  annotations: ToolAnnotations;
  confirm?: "none" | "single";
  run(input: z.output<I>, call: CopilotCall): Promise<Record<string, unknown>>;
}

export const defineCopilotTool = <I extends z.ZodObject>(tool: CopilotTool<I>) => tool as unknown as CopilotTool;
