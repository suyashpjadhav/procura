"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  formatBasisPointsPercent,
  formatDisplayDate,
  formatMinorForInput,
  formatMoney,
  formatTimestampIst,
  parsePriceToMinor,
  parseTaxPercentToBasisPoints,
} from "@/lib/format";
import type { VendorViewResult } from "@/lib/vendor-quotes";

interface LineFormState {
  itemId: string;
  cantSupply: boolean;
  unitPrice: string;
  taxPercent: string;
}

function buildInitialLines(
  view: Extract<VendorViewResult, { state: "open" }>,
): LineFormState[] {
  const existingByItemId = new Map(
    (view.existingQuote?.lines ?? []).map((l) => [l.itemId, l]),
  );
  return view.items.map((item) => {
    const existing = existingByItemId.get(item.id);
    if (!existing) {
      return {
        itemId: item.id,
        cantSupply: false,
        unitPrice: "",
        taxPercent: "18",
      };
    }
    return {
      itemId: item.id,
      cantSupply: existing.cantSupply,
      unitPrice:
        existing.unitPriceMinor !== null
          ? formatMinorForInput(existing.unitPriceMinor)
          : "",
      taxPercent: existing.cantSupply
        ? "18"
        : formatBasisPointsPercent(existing.taxBasisPoints),
    };
  });
}

function VendorHeader({ buyerName }: { buyerName?: string }) {
  return (
    <header className="bg-[var(--brand)] px-5 py-4 text-white">
      <div className="mx-auto flex max-w-[640px] items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.svg"
            alt="Procura"
            width={28}
            height={28}
            className="brightness-0 invert"
          />
          <span className="text-[18px] font-semibold tracking-tight">
            {buyerName ? buyerName : "Procura"}
          </span>
        </div>
        {buyerName && (
          <span className="text-[14px] text-white/85">Quote request</span>
        )}
      </div>
    </header>
  );
}

function ProcuraFooterLine() {
  return (
    <p className="mt-8 text-[14px] text-[var(--muted)]">
      Need quotes for your own business?{" "}
      <Link
        href="/"
        className="font-medium text-[var(--brand)] underline underline-offset-2 focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
      >
        Try Procura.
      </Link>
    </p>
  );
}

export function VendorQuoteClient({
  token,
  view,
}: {
  token: string;
  view: VendorViewResult;
}) {
  if (view.state !== "open") {
    const buyerName =
      view.state === "deadline_passed" ? view.buyerName : undefined;
    return (
      <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)]">
        <VendorHeader buyerName={buyerName} />
        <main className="mx-auto max-w-[640px] px-5 py-8">
          {view.state === "not_found" && (
            <div className="space-y-3 border-t border-b border-[var(--line)] py-6">
              <h1 className="text-[24px] font-semibold">
                This quote link is not valid
              </h1>
              <p className="text-[16px] text-[var(--soft)]">
                Check the link with the buyer and try again.
              </p>
            </div>
          )}

          {view.state === "not_published" && (
            <div className="space-y-3 border-t border-b border-[var(--line)] py-6">
              <h1 className="text-[24px] font-semibold">
                This quote request is not open yet
              </h1>
              <p className="text-[16px] text-[var(--soft)]">
                Check back with the buyer once they publish the request.
              </p>
            </div>
          )}

          {view.state === "selected" && (
            <div className="space-y-3 rounded-[6px] border border-[var(--best)] bg-[var(--best-tint)] p-6">
              <h1 className="text-[24px] font-semibold text-[var(--best-text)]">
                You&apos;ve been selected.
              </h1>
              <p className="text-[16px] text-[var(--ink)]">
                The buyer will contact you about the order.
              </p>
            </div>
          )}

          {view.state === "closed" && (
            <div className="space-y-3 border-t border-b border-[var(--line)] py-6">
              <h1 className="text-[24px] font-semibold">
                This request is now closed
              </h1>
              <p className="text-[16px] text-[var(--soft)]">
                The buyer has completed this request.
              </p>
            </div>
          )}

          {view.state === "deadline_passed" && (
            <div className="space-y-4 border-t border-b border-[var(--line)] py-6">
              <h1 className="text-[24px] font-semibold">
                The deadline for this quote request has passed
              </h1>
              <p className="text-[16px] text-[var(--soft)]">
                {view.title} closed on {formatDisplayDate(view.deadline)}.
                {view.hasSubmittedQuote
                  ? " Your quote was received before the deadline."
                  : " Quotes can no longer be submitted."}
              </p>
            </div>
          )}

          <ProcuraFooterLine />
        </main>
      </div>
    );
  }

  return <OpenVendorQuoteForm token={token} view={view} />;
}

function OpenVendorQuoteForm({
  token,
  view,
}: {
  token: string;
  view: Extract<VendorViewResult, { state: "open" }>;
}) {
  const [lines, setLines] = useState<LineFormState[]>(() =>
    buildInitialLines(view),
  );
  const [deliveryDays, setDeliveryDays] = useState<string>(
    view.existingQuote ? String(view.existingQuote.deliveryDays) : "",
  );
  const [validUntil, setValidUntil] = useState<string>(
    view.existingQuote?.validUntil ?? "",
  );
  const [note, setNote] = useState<string>(view.existingQuote?.note ?? "");
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmationMessage, setConfirmationMessage] = useState<string | null>(
    view.existingQuote?.submittedAt
      ? `Quote sent on ${formatTimestampIst(view.existingQuote.updatedAt)}. You can update it until ${formatDisplayDate(view.deadline)}.`
      : null,
  );

  // Set first_opened_at from the browser after mount so link previews never trigger it.
  useEffect(() => {
    if (view.firstOpenedAt !== null) return;
    void fetch(`/api/q/${encodeURIComponent(token)}/opened`, {
      method: "POST",
    }).catch(() => {
      // Ignore transient network errors when recording open time.
    });
  }, [token, view.firstOpenedAt]);

  const runningTotals = useMemo(() => {
    let subtotalMinor = 0;
    let taxMinor = 0;
    let pricedCount = 0;

    for (let i = 0; i < view.items.length; i += 1) {
      const item = view.items[i];
      const line = lines[i];
      if (!line || line.cantSupply) continue;
      const unitPriceMinor = parsePriceToMinor(line.unitPrice);
      if (unitPriceMinor === null) continue;
      const bps = parseTaxPercentToBasisPoints(line.taxPercent) ?? 0;
      const lineSubtotal = item.quantity * unitPriceMinor;
      const lineTax = Math.round((lineSubtotal * bps) / 10_000);
      subtotalMinor += lineSubtotal;
      taxMinor += lineTax;
      pricedCount += 1;
    }

    return {
      subtotalMinor,
      taxMinor,
      totalMinor: subtotalMinor + taxMinor,
      pricedCount,
    };
  }, [lines, view.items]);

  function scrollToField(elementId: string) {
    const el = document.getElementById(elementId);
    if (!el) return;
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({
      behavior: prefersReduced ? "auto" : "smooth",
      block: "center",
    });
    el.focus({ preventScroll: true });
  }

  function updateLine(
    index: number,
    patch: Partial<LineFormState>,
  ) {
    const itemId = view.items[index]?.id;
    setLines((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row)),
    );
    if (itemId) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        if ("unitPrice" in patch || "cantSupply" in patch) {
          delete next[`unit-price-${itemId}`];
        }
        if ("taxPercent" in patch || "cantSupply" in patch) {
          delete next[`tax-${itemId}`];
        }
        return next;
      });
    }
    setErrorMessage(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);

    const nextErrors: Record<string, string> = {};
    let firstInvalidId: string | null = null;
    let hasPricedItem = false;

    for (let i = 0; i < view.items.length; i += 1) {
      const item = view.items[i];
      const line = lines[i];
      if (line.cantSupply) continue;
      const price = parsePriceToMinor(line.unitPrice);
      if (price === null) {
        const id = `unit-price-${item.id}`;
        nextErrors[id] = `Enter a valid unit price for "${item.name}".`;
        if (!firstInvalidId) firstInvalidId = id;
      } else {
        hasPricedItem = true;
      }
      const bps = parseTaxPercentToBasisPoints(line.taxPercent);
      if (bps === null) {
        const id = `tax-${item.id}`;
        nextErrors[id] = `Enter a valid tax % (0 to 100) for "${item.name}".`;
        if (!firstInvalidId) firstInvalidId = id;
      }
    }

    const parsedDays = Number(deliveryDays.trim());
    if (!Number.isInteger(parsedDays) || parsedDays < 1) {
      nextErrors["delivery-days"] =
        "Enter delivery days as a whole number (at least 1).";
      if (!firstInvalidId) firstInvalidId = "delivery-days";
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      if (firstInvalidId) {
        scrollToField(firstInvalidId);
      }
      return;
    }

    if (!hasPricedItem) {
      setFieldErrors({});
      setErrorMessage(
        "Enter a unit price for at least one item before sending your quote.",
      );
      if (view.items[0]) {
        scrollToField(`unit-price-${view.items[0].id}`);
      }
      return;
    }

    setFieldErrors({});

    setSubmitting(true);
    try {
      const response = await fetch(
        `/api/q/${encodeURIComponent(token)}/quote`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            deliveryDays: parsedDays,
            validUntil: validUntil.trim() || undefined,
            note: note.trim() || undefined,
            lines: lines.map((l) => ({
              itemId: l.itemId,
              cantSupply: l.cantSupply,
              unitPrice: l.unitPrice,
              taxPercent: l.taxPercent,
            })),
          }),
        },
      );

      const data = (await response.json()) as {
        ok?: boolean;
        error?: string;
        updatedAt?: string;
      };

      if (!response.ok || !data.ok) {
        setErrorMessage(
          data.error ?? "Could not send your quote. Please try again.",
        );
        return;
      }

      const timestamp = data.updatedAt
        ? formatTimestampIst(data.updatedAt)
        : "just now";
      setConfirmationMessage(
        `Quote sent (${timestamp}). You can update it until ${formatDisplayDate(view.deadline)}.`,
      );
    } catch {
      setErrorMessage("Could not send your quote. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] pb-32 text-[var(--ink)]">
      <VendorHeader buyerName={view.buyerName} />

      <main className="mx-auto max-w-[640px] px-5 pt-6">
        <div className="space-y-3 border-b border-[var(--line)] pb-5">
          <p className="text-[14px] text-[var(--muted)]">
            For {view.vendorName}
          </p>
          <h1 className="text-[28px] font-semibold leading-tight tracking-tight">
            {view.title}
          </h1>
          <p className="text-[16px] text-[var(--soft)]">{view.summary}</p>
          <dl className="grid grid-cols-1 gap-3 pt-2 text-[14px] sm:grid-cols-3">
            <div>
              <dt className="text-[var(--muted)]">Deliver to</dt>
              <dd className="mt-0.5 font-medium text-[var(--ink)]">
                {view.deliveryLocation}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Needed by</dt>
              <dd className="mt-0.5 font-medium text-[var(--ink)]">
                {formatDisplayDate(view.neededBy)}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--muted)]">Quote deadline</dt>
              <dd className="mt-0.5 font-medium text-[var(--ink)]">
                {formatDisplayDate(view.deadline)}
              </dd>
            </div>
          </dl>
        </div>

        {confirmationMessage && (
          <div
            role="status"
            className="mt-5 rounded-[6px] border border-[var(--best)] bg-[var(--best-tint)] px-4 py-3 text-[14px] font-medium text-[var(--best-text)]"
          >
            {confirmationMessage}
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="mt-5 rounded-[6px] border border-[var(--error)] bg-[var(--bg)] px-4 py-3 text-[14px] font-medium text-[var(--error)]"
          >
            {errorMessage}
          </div>
        )}

        <form id="vendor-quote-form" onSubmit={handleSubmit} className="mt-6 space-y-6">
          <section className="space-y-4">
            <h2 className="text-[18px] font-semibold">
              Items ({view.currency})
            </h2>
            <div className="divide-y divide-[var(--line)] border-t border-b border-[var(--line)]">
              {view.items.map((item, idx) => {
                const line = lines[idx];
                const priceMinor = !line.cantSupply
                  ? parsePriceToMinor(line.unitPrice)
                  : null;
                const bps = !line.cantSupply
                  ? (parseTaxPercentToBasisPoints(line.taxPercent) ?? 0)
                  : 0;
                const lineSubtotal =
                  priceMinor !== null ? item.quantity * priceMinor : null;
                const lineTax =
                  lineSubtotal !== null
                    ? Math.round((lineSubtotal * bps) / 10_000)
                    : null;
                const lineTotal =
                  lineSubtotal !== null && lineTax !== null
                    ? lineSubtotal + lineTax
                    : null;

                return (
                  <div key={item.id} className="space-y-3 py-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-[16px] font-semibold">
                          {item.name}
                        </p>
                        {item.specification && (
                          <p className="mt-0.5 text-[14px] text-[var(--soft)]">
                            {item.specification}
                          </p>
                        )}
                      </div>
                      <span className="shrink-0 text-[14px] font-medium tabular-nums text-[var(--ink)]">
                        {item.quantity} {item.unit}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div className="sm:col-span-2">
                        <label
                          htmlFor={`unit-price-${item.id}`}
                          className="mb-1 block text-[14px] font-medium text-[var(--ink)]"
                        >
                          Unit price ({view.currency})
                        </label>
                        <input
                          id={`unit-price-${item.id}`}
                          type="text"
                          inputMode="decimal"
                          placeholder="e.g. 49,500"
                          disabled={line.cantSupply}
                          aria-invalid={Boolean(
                            fieldErrors[`unit-price-${item.id}`],
                          )}
                          value={line.unitPrice}
                          onChange={(e) =>
                            updateLine(idx, { unitPrice: e.target.value })
                          }
                          className={`h-[52px] w-full rounded-[6px] border bg-[var(--bg)] px-3 text-[16px] tabular-nums text-[var(--ink)] disabled:bg-[var(--mist)] disabled:text-[var(--muted)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)] ${
                            fieldErrors[`unit-price-${item.id}`]
                              ? "border-[var(--error)]"
                              : "border-[var(--control)]"
                          }`}
                        />
                        {fieldErrors[`unit-price-${item.id}`] && (
                          <p
                            role="alert"
                            className="mt-1 text-[14px] font-medium text-[var(--error)]"
                          >
                            {fieldErrors[`unit-price-${item.id}`]}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={`tax-${item.id}`}
                          className="mb-1 block text-[14px] font-medium text-[var(--ink)]"
                        >
                          Tax %
                        </label>
                        <input
                          id={`tax-${item.id}`}
                          type="text"
                          inputMode="decimal"
                          disabled={line.cantSupply}
                          aria-invalid={Boolean(fieldErrors[`tax-${item.id}`])}
                          value={line.taxPercent}
                          onChange={(e) =>
                            updateLine(idx, { taxPercent: e.target.value })
                          }
                          className={`h-[52px] w-full rounded-[6px] border bg-[var(--bg)] px-3 text-[16px] tabular-nums text-[var(--ink)] disabled:bg-[var(--mist)] disabled:text-[var(--muted)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)] ${
                            fieldErrors[`tax-${item.id}`]
                              ? "border-[var(--error)]"
                              : "border-[var(--control)]"
                          }`}
                        />
                        {fieldErrors[`tax-${item.id}`] && (
                          <p
                            role="alert"
                            className="mt-1 text-[14px] font-medium text-[var(--error)]"
                          >
                            {fieldErrors[`tax-${item.id}`]}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2.5 text-[14px] font-medium text-[var(--ink)]">
                        <input
                          type="checkbox"
                          checked={line.cantSupply}
                          onChange={(e) =>
                            updateLine(idx, { cantSupply: e.target.checked })
                          }
                          className="h-5 w-5 rounded-[4px] border-[var(--control)] accent-[var(--brand)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
                        />
                        I can&apos;t supply this
                      </label>

                      {lineTotal !== null && (
                        <p className="text-[14px] tabular-nums text-[var(--soft)]">
                          Line total:{" "}
                          <span className="font-semibold text-[var(--ink)]">
                            {formatMoney(lineTotal, view.currency)}
                          </span>
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="space-y-4">
            <h2 className="text-[18px] font-semibold">Delivery and terms</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="delivery-days"
                  className="mb-1 block text-[14px] font-medium text-[var(--ink)]"
                >
                  Delivery days
                </label>
                <input
                  id="delivery-days"
                  type="text"
                  inputMode="numeric"
                  placeholder="e.g. 7"
                  aria-invalid={Boolean(fieldErrors["delivery-days"])}
                  value={deliveryDays}
                  onChange={(e) => {
                    setDeliveryDays(e.target.value);
                    setFieldErrors((prev) => {
                      const next = { ...prev };
                      delete next["delivery-days"];
                      return next;
                    });
                    setErrorMessage(null);
                  }}
                  className={`h-[44px] w-full rounded-[6px] border bg-[var(--bg)] px-3 text-[16px] tabular-nums text-[var(--ink)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)] ${
                    fieldErrors["delivery-days"]
                      ? "border-[var(--error)]"
                      : "border-[var(--control)]"
                  }`}
                />
                {fieldErrors["delivery-days"] && (
                  <p
                    role="alert"
                    className="mt-1 text-[14px] font-medium text-[var(--error)]"
                  >
                    {fieldErrors["delivery-days"]}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="valid-until"
                  className="mb-1 block text-[14px] font-medium text-[var(--ink)]"
                >
                  Price valid until (optional)
                </label>
                <input
                  id="valid-until"
                  type="date"
                  value={validUntil}
                  onChange={(e) => {
                    setValidUntil(e.target.value);
                    setErrorMessage(null);
                  }}
                  className="h-[44px] w-full rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-3 text-[16px] text-[var(--ink)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="vendor-note"
                className="mb-1 block text-[14px] font-medium text-[var(--ink)]"
              >
                Note for buyer (optional)
              </label>
              <textarea
                id="vendor-note"
                rows={3}
                maxLength={2000}
                value={note}
                onChange={(e) => {
                  setNote(e.target.value);
                  setErrorMessage(null);
                }}
                placeholder="Warranty, payment terms, or delivery notes"
                className="w-full rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-3 py-2.5 text-[16px] text-[var(--ink)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
              />
            </div>
          </section>
        </form>

        <ProcuraFooterLine />
      </main>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--line)] bg-[var(--mist)] px-5 py-3">
        <div className="mx-auto flex max-w-[640px] items-center justify-between gap-4">
          <div>
            <p className="text-[14px] text-[var(--muted)]">
              Total (incl. tax)
            </p>
            <p className="text-[20px] font-semibold tabular-nums text-[var(--ink)]">
              {formatMoney(runningTotals.totalMinor, view.currency)}
            </p>
          </div>
          <button
            type="submit"
            form="vendor-quote-form"
            disabled={submitting}
            className="h-[44px] shrink-0 rounded-[6px] bg-[var(--brand)] px-5 text-[16px] font-medium text-white hover:opacity-95 disabled:opacity-60 focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
          >
            {submitting ? "Sending..." : "Send quote"}
          </button>
        </div>
      </div>
    </div>
  );
}
