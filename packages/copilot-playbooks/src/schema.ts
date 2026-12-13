import { z } from "zod";

export const LOCALES = ["en", "es", "it", "pt"] as const;
export type Locale = (typeof LOCALES)[number];

/** The console's own signals, for blockers Meta reports without a code. */
export const SIGNAL_CODES = ["popup-blocked", "login-stuck", "closed-at-qr", "webhooks-stopped"] as const;

const labels = z.array(z.string().min(1)).min(1);

/** Labels to tap in order, verbatim from the interface the user sees in each language. */
const localizedPath = z.object({ en: labels, es: labels, it: labels, pt: labels }).strict();

const step = z
  .object({
    where: z.enum(["app", "computer", "meta"]),
    /** What the user does here, in English; the copilot words it in the user's language. */
    do: z.string().min(1),
    path: localizedPath.optional(),
    iphone: localizedPath.optional(),
    /** Set on the step before a payment-card or password screen, so vision pauses first. */
    privacyPause: z.literal(true).optional(),
  })
  .strict();

export const playbookSchema = z
  .object({
    /** Same id as the console's fix card when the blocker is the same. */
    id: z.string().regex(/^[a-z]+(-[a-z]+)*$/),
    phase: z.enum(["connect", "after-connect"]),
    triggers: z
      .object({
        /** Meta error codes or subcodes, or the console's signal when Meta gives none. */
        codes: z.array(z.union([z.string().regex(/^\d+$/), z.enum(SIGNAL_CODES)])).min(1),
        /** Short visual cues on screen, in English. */
        cues: z.array(z.string().min(1)),
      })
      .strict(),
    explanation: z.string().min(1),
    steps: z.array(step).min(1),
    doNotTouch: z.array(z.string().min(1)),
    knownDeadEnds: z.array(z.string().min(1)),
    /** The API check Eccos runs to confirm it is solved. */
    verify: z.enum(["waba-connected", "send-ok", "webhook-ok"]),
    escalate: z.string().min(1),
    /** Locales whose path labels nobody has seen on screen yet. */
    unverifiedLocales: z.array(z.enum(LOCALES)).min(1).optional(),
  })
  .strict();

export type Playbook = z.infer<typeof playbookSchema>;
export type Phase = Playbook["phase"];
