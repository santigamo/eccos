import type { ConsoleApi } from "@eccos/console-contract";
import { AGENT_SCOPES, type AgentAction, type AgentScope, type MemberRole } from "@eccos/console-contract";
import type { AccountResources, GatewayApi, SecretClaimRequest } from "@eccos/gateway-contract";

/** The scope that grants each action (design § 3.2). */
export const SCOPE_OF = Object.fromEntries(Object.entries(AGENT_SCOPES).map(([scope, action]) => [action, scope])) as Record<
  AgentAction,
  AgentScope
>;

/**
 * The least role that holds each action: the role matrix in @eccos/auth-baseline/permissions,
 * with `send` at operator+ (contract § 4). Restated here because that module imports
 * better-auth at runtime and must stay out of this Worker; tests/worker/permissions.spec.ts
 * fails if the two drift.
 */
export const LEAST_ROLE = {
  view: "viewer",
  operate: "operator",
  send: "operator",
  configure: "admin",
  administer: "admin",
} as const satisfies Record<AgentAction, MemberRole>;

/**
 * Every `GatewayRPC` method a tool may call, bound to the action the console gates it with
 * (apps/dashboard/src/server/gateway.ts; the console sends under `operate`, which is `send`
 * here). A method left out is reachable by no tool. tests/worker/permissions.spec.ts quotes the
 * console's gating for each entry.
 */
export const GATEWAY_METHODS = {
  listAccountResources: "view",
  // Changing the mode is the console's, so `setStorageMode` and `previewStorageMode` are left out.
  getStorageMode: "view",
  listWabas: "view",
  getWabaHealth: "view",
  setWabaReference: "configure",
  startConnectSession: "administer",
  hasSubscriber: "view",
  getSubscriberConfig: "operate",
  getAccountWebhook: "operate",
  hasAccountWebhook: "view",
  listTemplates: "view",
  getStatus: "view",
  getConnectLink: "administer",
  issueConnectLink: "administer",
  reconcileWaba: "configure",
  resubscribe: "configure",
  listApiKeys: "administer",
  revokeApiKey: "administer",
  // Pending claims sit next to the key list (design § 3.6), which is administer.
  listSecretClaims: "administer",
  createTemplate: "configure",
  editTemplate: "configure",
  deleteTemplate: "configure",
  sendTemplateTest: "send",
  listInbound: "view",
  listOutbound: "view",
  readOutboundMessage: "view",
  listDeliveries: "view",
  getDelivery: "view",
  retryDelivery: "operate",
  retryFailedDeliveries: "operate",
  replayHeldEvents: "administer",
} as const satisfies { [K in keyof GatewayApi]?: AgentAction };

/**
 * `createSecretClaim` is gated by what the claim mints, not by the method: an API key claim is
 * administer like `issueApiKey` (design § 4, contract § 4 scopes). A webhook signing secret claim
 * is bound to no action: where events go stays in the console (eccos-sqtv.3). Each action gets a
 * wrapper that takes only its own kinds, by type and at runtime. `resolveSecretClaim` and `redeemSecretClaim` are in no table: redeeming
 * is the console's (`POST /api/claim`), never an agent's.
 */
export const SECRET_CLAIM_KINDS = {
  api_key: "administer",
} as const satisfies { [K in SecretClaimRequest["kind"]]?: AgentAction };

/** The same for `ConsoleRPC`. `authorize` and `requestElevation` belong to the server, not a tool. */
export const CONSOLE_METHODS = {
  getBilling: "administer",
} as const satisfies { [K in keyof ConsoleApi]?: AgentAction };

/**
 * Fields a method returns that its action may not see, removed before a tool gets the result.
 * `listAccountResources` is a view read (the console's `getAccountResources`), but its `keys`
 * belong to the API keys page, which is administer: `listApiKeys` is the way to them.
 */
const PROJECTIONS: { [K in keyof typeof GATEWAY_METHODS]?: (result: never) => unknown } = {
  listAccountResources: ({ keys: _keys, ...rest }: AccountResources): Omit<AccountResources, "keys"> => rest,
};

type ProjectedGateway = Omit<GatewayApi, "listAccountResources"> & {
  listAccountResources(accountId: string): Promise<Omit<AccountResources, "keys">>;
};

type MethodsOf<Table, A extends AgentAction> = { [K in keyof Table]: Table[K] extends A ? K : never }[keyof Table];

type ClaimKindOf<A extends AgentAction> = MethodsOf<typeof SECRET_CLAIM_KINDS, A>;

/** `createSecretClaim` for the claim kinds bound to `A`, and nothing when there are none. */
type ClaimsFor<A extends AgentAction> = [ClaimKindOf<A>] extends [never]
  ? unknown
  : {
      createSecretClaim(
        accountId: string,
        request: Extract<SecretClaimRequest, { kind: ClaimKindOf<A> }>,
        creator: Parameters<GatewayApi["createSecretClaim"]>[2],
      ): ReturnType<GatewayApi["createSecretClaim"]>;
    };

/** What `deps.for(action)` hands out: only the methods bound to `action`, as that action may see them. */
export interface ClientsFor<A extends AgentAction> {
  gateway: Pick<ProjectedGateway, MethodsOf<typeof GATEWAY_METHODS, A> & keyof ProjectedGateway> & ClaimsFor<A>;
  console: Pick<ConsoleApi, MethodsOf<typeof CONSOLE_METHODS, A> & keyof ConsoleApi>;
}

/** `A` when it is one action; `never` for a union, which would hand out several actions' methods. */
export type OneAction<A extends AgentAction> = [A] extends [infer One extends AgentAction]
  ? { [K in One]: [Exclude<One, K>] extends [never] ? K : never }[One]
  : never;

/**
 * An object carrying only `table`'s methods bound to `action`, each calling through `binding`
 * and passing its result through the method's projection, if any.
 */
export function methodsFor(binding: object, table: Record<string, AgentAction>, action: AgentAction): Record<string, unknown> {
  const target = binding as Record<string, (...args: unknown[]) => unknown>;
  const projections = PROJECTIONS as Record<string, ((result: unknown) => unknown) | undefined>;
  return Object.fromEntries(
    Object.entries(table)
      .filter(([, bound]) => bound === action)
      .map(([method]) => {
        const project = projections[method];
        const call = (...args: unknown[]) => target[method]?.(...args);
        return [method, project ? async (...args: unknown[]) => project(await call(...args)) : call];
      }),
  );
}

/** The gateway methods bound to `action`, plus `createSecretClaim` limited to the claim kinds bound to it. */
export function gatewayFor(binding: GatewayApi, action: AgentAction): Record<string, unknown> {
  const methods = methodsFor(binding, GATEWAY_METHODS, action);
  const kinds: string[] = Object.entries(SECRET_CLAIM_KINDS)
    .filter(([, bound]) => bound === action)
    .map(([kind]) => kind);
  if (kinds.length === 0) return methods;
  const createSecretClaim: GatewayApi["createSecretClaim"] = (accountId, request, creator) => {
    if (!kinds.includes(request?.kind)) {
      return Promise.reject(new Error(`a ${String(request?.kind)} claim is not ${action}`));
    }
    return binding.createSecretClaim(accountId, request, creator);
  };
  return { ...methods, createSecretClaim };
}

const ROLE_RANK: Record<MemberRole, number> = { viewer: 0, operator: 1, admin: 2, owner: 3 };

const withArticle = (role: MemberRole) => `${role === "viewer" ? "a" : "an"} ${role}`;

/** Whether `role` can ever hold `action`, whatever a grant carries. */
export const roleHolds = (role: MemberRole, action: AgentAction) =>
  Object.hasOwn(LEAST_ROLE, action) && ROLE_RANK[role] >= ROLE_RANK[LEAST_ROLE[action]];

/**
 * What an agent is told when its connection lacks an action: the role, when the person's role
 * falls short; otherwise the scope the grant left out.
 */
export function forbiddenMessage(action: AgentAction, actor: { role: MemberRole }): string {
  if (!Object.hasOwn(LEAST_ROLE, action)) return `This connection cannot "${String(action)}": Eccos has no such action.`;
  if (!roleHolds(actor.role, action)) {
    return `This connection acts for ${withArticle(actor.role)}, and ${action} needs ${withArticle(LEAST_ROLE[action])} or above in this workspace. Ask such a person to do this in the Eccos console.`;
  }
  return `This connection was not granted the ${SCOPE_OF[action]} scope that ${action} needs. Ask the person to connect the agent again and grant it.`;
}
