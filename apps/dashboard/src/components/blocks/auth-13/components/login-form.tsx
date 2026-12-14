import type { ComponentProps, ReactNode } from "react";

import { Button } from "@/components/ui/button";
import {
  Field,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Logo } from "@/components/blocks/app-shell-7/components/logo";
import {
  AUTH_ERROR_BANNER_CLASS,
} from "@/components/auth/auth-page";
import { PasswordField } from "@/components/auth/password-field";
import { useMessages } from "@/i18n/context";
import { auth } from "@/messages/auth";
import { ArrowRightIcon } from "lucide-react";

type FormSubmitHandler = NonNullable<ComponentProps<"form">["onSubmit"]>;
export type FormSubmitEvent = Parameters<FormSubmitHandler>[0];

/**
 * Eccos sign-in form on the reui auth-13 split-screen skeleton.
 *
 * Design-contract adaptations vs the stock block: machine-voice labels
 * (11px uppercase, tracking-wider), tokenised palette (both themes), the real
 * email+password flow (the stock block's magic link and social logins do
 * not exist in Eccos), pending state, the shared anti-enumeration error
 * mapping, and no external image dependencies.
 */
export function LoginForm({
  onSubmit,
  error,
  pending,
  email,
  password,
  onEmailChange,
  onPasswordChange,
  fieldErrors = {},
  onFieldClear,
  signUpHref = "/signup",
  google,
}: {
  signUpHref?: string;
  /** "Continue with Google", when the deployment offers it. */
  google?: ReactNode;
  onSubmit: (event: FormSubmitEvent) => void;
  error: string | null;
  pending: boolean;
  email: string;
  password: string;
  onEmailChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  /** Inline field-level validation errors (cleared as the user types). */
  fieldErrors?: Record<string, string | null>;
  onFieldClear?: (key: string) => void;
}) {
  const m = useMessages(auth);
  const clearField = (key: string) => onFieldClear?.(key);
  return (
    <div className="mx-auto flex w-full max-w-[22rem] flex-col gap-8">
      {/* Heading */}
      <div className="flex flex-col gap-6">
        <div className="flex items-center gap-3">
          <Logo />
          <span className="text-foreground text-sm font-semibold tracking-[0.18em] uppercase">
            Eccos
          </span>
        </div>

        <div className="flex flex-col gap-2">
          <h1 className="text-3xl leading-tight font-semibold text-balance">
            {m.signIn.title}
          </h1>
          <p className="text-muted-foreground text-base text-pretty">
            {m.signIn.tagline}
          </p>
        </div>
      </div>

      {/* Form */}
      <form className="flex flex-col gap-5" onSubmit={onSubmit} noValidate>
        <FieldGroup className="gap-4">
          <Field className="gap-2">
            <FieldLabel
              htmlFor="signin-email"
              className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase"
            >
              {m.fields.email}
            </FieldLabel>
            <Input
              id="signin-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => {
                onEmailChange(event.target.value);
                clearField("email");
              }}
              aria-invalid={fieldErrors.email || error ? true : undefined}
              aria-describedby={
                [fieldErrors.email ? "signin-email-error" : null, error ? "signin-error" : null]
                  .filter(Boolean)
                  .join(" ") || undefined
              }
            />
            {fieldErrors.email ? (
              <p id="signin-email-error" className="text-destructive-foreground text-xs" role="alert">
                {fieldErrors.email}
              </p>
            ) : null}
          </Field>
          <PasswordField
            id="signin-password"
            label={m.fields.password}
            value={password}
            onChange={(value) => {
              onPasswordChange(value);
              clearField("password");
            }}
            autoComplete="current-password"
            errorId={fieldErrors.password ? "signin-password-error" : error ? "signin-error" : undefined}
            hasError={Boolean(fieldErrors.password) || Boolean(error)}
          />
          {fieldErrors.password ? (
            <p id="signin-password-error" className="text-destructive-foreground text-xs" role="alert">
              {fieldErrors.password}
            </p>
          ) : null}
        </FieldGroup>

        {error ? (
          <p
            id="signin-error"
            className={AUTH_ERROR_BANNER_CLASS}
            role="alert"
          >
            {error}
          </p>
        ) : null}

        <div className="flex items-center justify-between gap-3">
          <Button type="submit" disabled={pending}>
            {pending ? m.signIn.pending : m.signIn.submit}
            <ArrowRightIcon aria-hidden="true" data-icon="inline-end" />
          </Button>
          <a
            href="/forgot-password"
            className="text-muted-foreground text-xs hover:text-foreground"
          >
            {m.signIn.forgot}
          </a>
        </div>
      </form>

      {google}

      <div className="flex items-center gap-3">
        <Separator className="flex-1" />
        <span className="text-muted-foreground text-xs uppercase tracking-wider">
          {m.signIn.newToEccos}
        </span>
        <Separator className="flex-1" />
      </div>

      <a href={signUpHref} className="block">
        <Button type="button" variant="outline" className="w-full">
          {m.signIn.createAccount}
        </Button>
      </a>
    </div>
  );
}
