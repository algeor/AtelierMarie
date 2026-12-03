"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { createStripeRetrySession, getOrder } from "@/lib/api";
import { ApiError } from "@/lib/api-client";
import { canRetryPayment, paymentOrderHref } from "@/lib/paymentRecovery";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import type { OrderResponse } from "@/lib/types";

export default function RetryPaymentPage() {
  const tOrders = useTranslations("orders");
  const tPayment = useTranslations("orders.payment");
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const orderId = params.id as string;
  const suppliedToken = searchParams.get("payment_return_token") ?? searchParams.get("token");
  const [order, setOrder] = useState<OrderResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [terminal, setTerminal] = useState(false);
  const [refreshCount, setRefreshCount] = useState(0);
  const inFlight = useRef(false);
  const token = suppliedToken || order?.payment_return_token || null;
  const retryAvailable = Boolean(order && canRetryPayment(order, token) && !terminal);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    getOrder(orderId, suppliedToken)
      .then((data) => {
        if (!cancelled) {
          setOrder(data);
          setTerminal(false);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const inaccessible = err instanceof ApiError &&
          ["NOT_FOUND", "UNAUTHORIZED", "FORBIDDEN"].includes(err.code);
        if (inaccessible) {
          setOrder(null);
          setTerminal(true);
        }
        setError(tOrders(inaccessible ? "notFoundDescription" : "loadErrorDescription"));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [orderId, suppliedToken, refreshCount, tOrders]);

  async function startPayment() {
    if (inFlight.current || !retryAvailable || !order) return;
    if (!canRetryPayment(order, token)) {
      setTerminal(true);
      setError(tPayment("retryUnavailable"));
      return;
    }
    inFlight.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const { stripe_checkout_url } = await createStripeRetrySession(orderId, token);
      const target = new URL(stripe_checkout_url, window.location.origin);
      if (target.origin === window.location.origin) {
        router.push(target.pathname + target.search + target.hash);
      } else {
        window.location.assign(stripe_checkout_url);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        const terminalError = ["ALREADY_PAID", "INVALID_PAYMENT_STATE", "NOT_FOUND", "UNAUTHORIZED", "FORBIDDEN", "PAYMENT_METHOD_UNAVAILABLE"].includes(err.code);
        setTerminal(terminalError);
        if (err.code === "ALREADY_PAID") {
          setOrder((current) => current ? { ...current, payment_status: "paid" } : current);
        }
        setError(tPayment(
          err.code === "ALREADY_PAID" ? "returnPaid"
            : err.code === "PAYMENT_IN_PROGRESS" ? "retryInProgress"
              : err.code === "RATE_LIMITED" ? "retryRateLimited"
                : terminalError ? "retryUnavailable" : "retryError"
        ));
      } else {
        setError(tPayment("retryError"));
      }
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  return (
    <main className="bg-page px-4 py-12 text-text sm:px-6">
      <div className="editorial-soft-panel mx-auto max-w-md rounded-brand p-6 sm:p-8">
        <h1 className="mb-4 font-heading text-2xl">{tPayment("sectionTitle")}</h1>
        {loading && !order ? <Skeleton className="mb-4 h-6 w-48" /> : (
          <p className="mb-4 text-sm text-muted">
            {order?.payment_status === "paid" ? tPayment("returnPaid")
              : retryAvailable ? tPayment("retryReady") : tPayment("retryUnavailable")}
          </p>
        )}
        {error && <p role="alert" className="mb-4 text-sm text-error">{error}</p>}
        {submitting && <p role="status" className="mb-4 text-sm">{tPayment("retryRedirecting")}</p>}
        <div className="flex flex-col gap-3">
          {retryAvailable && (
            <Button onClick={startPayment} disabled={loading} isLoading={submitting} className="min-h-11">
              {tPayment(order?.payment_status === "failed" ? "retryPayment" : "continuePayment")}
            </Button>
          )}
          <Button variant="secondary" disabled={loading || submitting} onClick={() => setRefreshCount((count) => count + 1)} className="min-h-11">
            {tPayment("refreshStatus")}
          </Button>
          <Link href={paymentOrderHref(orderId, token)} className="inline-flex min-h-11 items-center justify-center rounded-brand px-4 py-2 underline focus-visible:ring-2 focus-visible:ring-focus">
            {tPayment("viewOrder")}
          </Link>
        </div>
      </div>
    </main>
  );
}
