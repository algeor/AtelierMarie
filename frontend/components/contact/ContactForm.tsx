"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { submitContact } from "@/lib/api";
import { ApiError } from "@/lib/api-client";
import { useLocalizedError } from "@/lib/useLocalizedError";
import { Button } from "@/components/ui/Button";
import { policyPath } from "@/lib/legal";
import type { Locale } from "@/i18n/routing";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_NAME_LENGTH = 100;
const MAX_EMAIL_LENGTH = 254;
const MAX_MESSAGE_LENGTH = 2000;

const FIELD_ORDER = ["name", "email", "message"] as const;
type FieldName = (typeof FIELD_ORDER)[number];
type FieldErrors = Partial<Record<FieldName, string>>;

export function ContactForm() {
  const t = useTranslations("contact");
  const locale = useLocale() as Locale;
  const getLocalizedError = useLocalizedError();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [validationActive, setValidationActive] = useState(false);
  const [focusRequest, setFocusRequest] = useState<{ field: FieldName } | null>(
    null,
  );
  const fieldRefs = useRef<
    Record<FieldName, HTMLInputElement | HTMLTextAreaElement | null>
  >({ name: null, email: null, message: null });

  useEffect(() => {
    if (!focusRequest) return;
    const field = fieldRefs.current[focusRequest.field];
    // The error and its description must be rendered before focus announces it.
    field?.focus({ preventScroll: true });
    field?.parentElement?.scrollIntoView({ block: "center", behavior: "instant" });
  }, [focusRequest]);

  const validateField = useCallback(
    (field: FieldName, value: string): string | undefined => {
      const trimmed = value.trim();
      switch (field) {
        case "name":
          if (!trimmed) return t("nameRequired");
          if (trimmed.length > MAX_NAME_LENGTH) return t("nameTooLong");
          break;
        case "email":
          if (!trimmed) return t("emailRequired");
          if (trimmed.length > MAX_EMAIL_LENGTH) return t("emailTooLong");
          if (!EMAIL_REGEX.test(trimmed)) return t("emailInvalid");
          break;
        case "message":
          if (!trimmed) return t("messageRequired");
          if (trimmed.length > MAX_MESSAGE_LENGTH) return t("messageTooLong");
          break;
      }
      return undefined;
    },
    [t],
  );

  function updateFieldError(field: FieldName, value: string) {
    if (!validationActive) return;
    const error = validateField(field, value);
    setErrors((previous) => ({ ...previous, [field]: error }));
  }

  const validate = useCallback((): FieldErrors => {
    const next: FieldErrors = {};
    const values = { name, email, message };
    for (const field of FIELD_ORDER) {
      const error = validateField(field, values[field]);
      if (error) next[field] = error;
    }
    return next;
  }, [email, message, name, validateField]);

  const handleSubmit = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      setSubmitError(null);
      setIsSuccess(false);

      const nextErrors = validate();
      setErrors(nextErrors);
      const firstInvalidField = FIELD_ORDER.find((field) => nextErrors[field]);
      if (firstInvalidField) {
        setValidationActive(true);
        setFocusRequest({ field: firstInvalidField });
        return;
      }

      setIsSubmitting(true);
      try {
        await submitContact({
          name: name.trim(),
          email: email.trim(),
          message: message.trim(),
          locale,
          website: website.trim(),
        });
        setName("");
        setEmail("");
        setMessage("");
        setWebsite("");
        setErrors({});
        setValidationActive(false);
        setFocusRequest(null);
        setIsSuccess(true);
      } catch (error) {
        if (error instanceof ApiError) {
          setSubmitError(getLocalizedError(error.code));
        } else {
          setSubmitError(t("genericError"));
        }
      } finally {
        setIsSubmitting(false);
      }
    },
    [email, getLocalizedError, locale, message, name, t, validate, website],
  );

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="editorial-soft-panel rounded-brand p-5 sm:p-6"
    >
      <div aria-live="polite" className="mb-5 min-h-[1px]">
        {isSuccess && (
          <p className="rounded-brand border border-success/25 bg-success/10 px-4 py-3 text-sm text-success">
            {t("success")}
          </p>
        )}
        {submitError && (
          <p className="rounded-brand border border-error/20 bg-error/10 px-4 py-3 text-sm text-error">
            {submitError}
          </p>
        )}
      </div>

      <div className="hidden" aria-hidden="true">
        <label htmlFor="contact-website">Website</label>
        <input
          id="contact-website"
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={website}
          onChange={(event) => setWebsite(event.target.value)}
        />
      </div>

      <div className="mb-5">
        <label
          htmlFor="contact-name"
          className="mb-1.5 block text-sm font-medium text-muted"
        >
          {t("name")} <span className="text-error">*</span>
        </label>
        <input
          id="contact-name"
          ref={(field) => {
            fieldRefs.current.name = field;
          }}
          type="text"
          value={name}
          maxLength={MAX_NAME_LENGTH}
          onChange={(event) => {
            setName(event.target.value);
            updateFieldError("name", event.target.value);
          }}
          aria-required="true"
          aria-invalid={errors.name ? "true" : undefined}
          aria-describedby={errors.name ? "contact-name-error" : undefined}
          className={`w-full rounded-brand border bg-surface/70 px-4 py-3 text-text placeholder:text-muted/50 focus:outline-none focus:ring-2 focus:ring-focus focus:ring-offset-2 focus:ring-offset-page ${
            errors.name ? "border-error" : "border-border/40"
          }`}
          placeholder={t("namePlaceholder")}
        />
        {errors.name && (
          <p id="contact-name-error" className="mt-1.5 text-sm text-error">
            {errors.name}
          </p>
        )}
      </div>

      <div className="mb-5">
        <label
          htmlFor="contact-email"
          className="mb-1.5 block text-sm font-medium text-muted"
        >
          {t("email")} <span className="text-error">*</span>
        </label>
        <input
          id="contact-email"
          ref={(field) => {
            fieldRefs.current.email = field;
          }}
          type="email"
          value={email}
          maxLength={MAX_EMAIL_LENGTH}
          onChange={(event) => {
            setEmail(event.target.value);
            updateFieldError("email", event.target.value);
          }}
          aria-required="true"
          aria-invalid={errors.email ? "true" : undefined}
          aria-describedby={errors.email ? "contact-email-error" : undefined}
          className={`w-full rounded-brand border bg-surface/70 px-4 py-3 text-text placeholder:text-muted/50 focus:outline-none focus:ring-2 focus:ring-focus focus:ring-offset-2 focus:ring-offset-page ${
            errors.email ? "border-error" : "border-border/40"
          }`}
          placeholder={t("emailPlaceholder")}
        />
        {errors.email && (
          <p id="contact-email-error" className="mt-1.5 text-sm text-error">
            {errors.email}
          </p>
        )}
      </div>

      <div className="mb-6">
        <label
          htmlFor="contact-message"
          className="mb-1.5 block text-sm font-medium text-muted"
        >
          {t("message")} <span className="text-error">*</span>
        </label>
        <textarea
          id="contact-message"
          ref={(field) => {
            fieldRefs.current.message = field;
          }}
          rows={6}
          value={message}
          maxLength={MAX_MESSAGE_LENGTH}
          onChange={(event) => {
            setMessage(event.target.value);
            updateFieldError("message", event.target.value);
          }}
          aria-required="true"
          aria-invalid={errors.message ? "true" : undefined}
          aria-describedby={
            errors.message ? "contact-message-error" : "contact-message-help"
          }
          className={`w-full resize-y rounded-brand border bg-surface/70 px-4 py-3 text-text placeholder:text-muted/50 focus:outline-none focus:ring-2 focus:ring-focus focus:ring-offset-2 focus:ring-offset-page ${
            errors.message ? "border-error" : "border-border/40"
          }`}
          placeholder={t("messagePlaceholder")}
        />
        {errors.message ? (
          <p id="contact-message-error" className="mt-1.5 text-sm text-error">
            {errors.message}
          </p>
        ) : (
          <p id="contact-message-help" className="mt-1.5 text-sm text-muted/70">
            {t("messageHelp")}
          </p>
        )}
      </div>

      <p className="mb-4 text-xs leading-5 text-muted/75">
        {t("privacyNoticePrefix")}{" "}
        <Link
          href={policyPath("privacy")}
          className="rounded-brand font-medium text-muted underline underline-offset-4 transition-colors hover:text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-page"
        >
          {t("privacyNoticeLink")}
        </Link>{" "}
        {t("privacyNoticeSuffix")}
      </p>

      <Button
        type="submit"
        size="lg"
        isLoading={isSubmitting}
        className="w-full sm:w-auto"
      >
        {isSubmitting ? t("submitting") : t("submit")}
      </Button>
    </form>
  );
}
