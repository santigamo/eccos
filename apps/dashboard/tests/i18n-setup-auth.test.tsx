import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { installServerFnMocks } from "./helpers/server-fn-mocks";

installServerFnMocks({ env: { BETTER_AUTH_URL: "http://localhost:3000" } });

const { LocaleProvider } = await import("../src/i18n/context");
const { resolveLocale } = await import("../src/i18n/locales");
const { SignInView } = await import("../src/components/blocks/auth-13/signin-view");
const { GoalStep } = await import("../src/components/setup-paths/goal-step");
const { SetupPaused } = await import("../src/components/setup-paths/setup-paused");
const { InvitationsView } = await import("../src/routes/invitations");
const { authErrorMessage, authSearchError, resendVerificationOutcome } = await import("../src/components/auth/auth-page");
const { auth } = await import("../src/messages/auth");
const { setup } = await import("../src/messages/setup");
const { twoFactor } = await import("../src/messages/two-factor");
const { lockedMessage, twoFactorErrorMessage } = await import("../src/lib/two-factor");
const { daysLeft, earlyAccessMessage, timeLeft, weekdayTime } = await import("../src/lib/setup-window");
const { stripMessage } = await import("../src/components/dashboard/setup-window-strip");
const { rich } = await import("../src/lib/rich-text");

const spanish = (node: React.ReactNode) => renderToStaticMarkup(<LocaleProvider initial="es">{node}</LocaleProvider>);

describe("before sign-in the language comes from the browser, as everywhere else", () => {
  test("no cookie yet: Accept-Language decides", () => {
    expect(resolveLocale(null, "es-ES,es;q=0.9,en;q=0.8")).toBe("es");
    expect(resolveLocale(null, "it-IT,it;q=0.9")).toBe("it");
    expect(resolveLocale(null, "de-DE")).toBe("en");
  });
});

describe("the auth and setup screens in Spanish", () => {
  test("sign-in", () => {
    const html = spanish(<SignInView redirectTo="/" searchError={null} />);
    expect(html).toContain("Iniciar sesión");
    expect(html).toContain("¿Has olvidado la contraseña?");
    expect(html).toContain("Crea tu cuenta");
    expect(html).not.toContain("Forgot password");
  });

  test("a ?error= only ever shows words the console wrote", () => {
    const html = spanish(<SignInView redirectTo="/" searchError="<script>alert(1)</script>" />);
    expect(html).toContain(auth.es.errors.generic);
    expect(html).not.toContain("alert(1)");
  });

  test("the invitation screen and its failure codes", () => {
    const html = spanish(
      <InvitationsView
        invitation={{ ok: false, kind: "unavailable", code: "unavailable" }}
        error={null}
        pending={false}
        onAccept={() => {}}
        onRetry={() => {}}
        signedInAs="a@b.test"
        hasWorkspace={false}
        signingOut={false}
        onSignOut={() => {}}
      />,
    );
    expect(html).toContain("No se puede abrir esta invitación");
    expect(html).toContain("Cerrar sesión");
  });

  test("the setup wizard's first step and its paused state", () => {
    expect(spanish(<GoalStep phone="+34 612 345 678" onPick={() => {}} />)).toContain("¿Qué quieres hacer primero?");
    expect(spanish(<SetupPaused />)).toContain("Suscríbete para reanudar");
  });
});

describe("Better Auth errors reach the console as codes, never as the provider's English", () => {
  const es = auth.es.errors;

  test("a code the console words", () => {
    expect(authErrorMessage({ code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" }, "x", es)).toBe(
      "Correo electrónico o contraseña incorrectos",
    );
    expect(authErrorMessage({ code: "EMAIL_NOT_VERIFIED" }, "x", es)).toContain("Verifica primero");
  });

  test("anything else is the caller's own line, and a rate limit its own", () => {
    expect(authErrorMessage({ status: 400, code: "WHATEVER", message: "Some English" }, "fallback", es)).toBe("fallback");
    expect(authErrorMessage({ status: 429, message: "Too many requests" }, "fallback", es)).toBe(es.rateLimited);
    expect(authErrorMessage({ code: "toString" }, "fallback", es)).toBe("fallback");
  });

  test("a ?error= code, in any case, or the generic line", () => {
    expect(authSearchError("invalid_token", es)).toBe(es.codes.INVALID_TOKEN as string);
    expect(authSearchError("nope", es)).toBe(es.generic);
    expect(authSearchError(undefined, es)).toBeNull();
  });

  test("the resend note and the two-factor refusals", () => {
    expect(resendVerificationOutcome(429, auth.es.resend).message).toContain("varias veces");
    const m = twoFactor.es.errors;
    expect(twoFactorErrorMessage("INVALID_CODE", m)).toContain("no coincide");
    expect(lockedMessage(1, m)).toContain("1 minuto");
    expect(lockedMessage(3, m)).toContain("3 minutos");
  });
});

describe("the setup window in each language", () => {
  const MINUTE = 60_000;
  const HOUR = 60 * MINUTE;
  const DAY = 24 * HOUR;

  test("counts, days and the strip", () => {
    for (const [locale, left, day] of [
      ["es", "quedan 1 d 17 h", "5 días"],
      ["it", "mancano 1 g 17 h", "5 giorni"],
      ["pt", "faltam 1 d 17 h", "5 dias"],
    ] as const) {
      const m = setup[locale].window;
      expect(timeLeft(42 * HOUR - MINUTE, m)).toBe(left);
      expect(earlyAccessMessage(5 * DAY, 0, m)).toContain(day);
      expect(daysLeft(5 * DAY, m)).toContain(day);
      expect(stripMessage(30 * MINUTE, 0, false, m)).toBe(m.subscribeNow);
    }
  });

  test("a date reads in the language's own order and words", () => {
    const at = Date.UTC(2026, 10, 28, 10, 42);
    expect(weekdayTime(at, "Europe/Madrid", setup.es.window)).toMatch(/^sáb 28 nov\D+11:42$/);
    expect(weekdayTime(at)).toBe("Sat 28 Nov at 10:42");
  });
});

describe("rich text", () => {
  test("bold and code marks, with the words around them", () => {
    const html = renderToStaticMarkup(<p>{rich("Click **Add**, then `https://hook`.")}</p>);
    expect(html).toContain('<span class="font-semibold">Add</span>');
    expect(html).toContain('<span class="font-mono text-xs">https://hook</span>');
  });
});
