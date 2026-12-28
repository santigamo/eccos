/**
 * Role/capability model for the customer dashboard (contract §4).
 *
 * Better Auth's Organization plugin provides identity-plane RBAC; the Eccos
 * access controller and the four organization roles mapped onto the contract's
 * role matrix are defined in `@eccos/auth-baseline/permissions`, and this module
 * is the console's entry point to them. `gateway` is the Eccos-specific resource:
 *
 *   view       — read status, logs (inbound/outbound/deliveries), broadcasts, scheduled sends, templates
 *   operate    — retry delivery, cancel a broadcast or scheduled send, read subscriber config
 *   configure  — write subscriber config, resubscribe webhook, re-check a
 *                number's provisioning
 *   administer — API key management, Embedded Signup (/connect), export data
 *   erase      — GDPR erasure (eraseByPhone), relay-only storage on or off, whether
 *                the workspace handles health data
 *
 * Role matrix (minimum role per action):
 *   view: viewer+ | operate: operator+ | configure: admin+ |
 *   administer: admin+ | erase: owner
 *
 * Membership + permission checks are re-evaluated on every server operation
 * (contract §5); the browser-supplied org selection is never evidence.
 */

export {
  ac,
  admin,
  GATEWAY_ACTIONS,
  operator,
  owner,
  roles,
  viewer,
} from "@eccos/auth-baseline/permissions";
export type { GatewayAction } from "@eccos/auth-baseline/permissions";
