"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useState, useSyncExternalStore } from "react";
import {
  formatBasisPointsPercent,
  formatDisplayDate,
  formatMoney,
  formatTimestampIst,
} from "@/lib/format";
import { useVisibilityPolling } from "@/lib/use-visibility-polling";
import {
  chooseVendorAction,
  deleteDraftAction,
  publishRequestAction,
  saveDraftAction,
  saveRecommendationTextAction,
} from "./actions";

const CURRENCIES = ["INR", "USD", "SGD", "AED"] as const;

export interface RequestDetailData {
  id: string;
  title: string;
  summary: string;
  deliveryLocation: string;
  neededBy: string;
  deadline: string;
  currency: string;
  status: "draft" | "published" | "awarded";
  source: "claude" | "manual";
  recommendationQuoteId: string | null;
  recommendationText: string | null;
  awardedQuoteId: string | null;
  awardedVendorName: string | null;
  awardedAt: string | null;
  updatedAt: string;
  editUrl: string;
  items: Array<{
    id: string;
    position: number;
    name: string;
    specification: string;
    quantity: number;
    unit: string;
  }>;
  vendors: Array<{
    id: string;
    name: string;
    token: string;
    firstOpenedAt: string | null;
    repliedAt: string | null;
  }>;
  comparison: {
    lowestCompleteQuoteId: string | null;
    lowestCompleteQuoteIds: string[];
    quotes: Array<{
      quoteId: string;
      invitedVendorId: string;
      vendorName: string;
      deliveryDays: number | null;
      validUntil: string | null;
      submittedAt: string | null;
      isComplete: boolean;
      completenessLabel: string;
      missingItems: string[];
      totalBeforeTaxMinor: number;
      totalTaxMinor: number;
      totalAfterTaxMinor: number;
      untrusted_vendor_note: string | null;
      lines: Array<{
        itemId: string;
        itemName: string;
        quantity: number;
        unit: string;
        unitPriceMinor: number | null;
        taxBasisPoints: number;
        lineSubtotalMinor: number | null;
        lineTaxMinor: number | null;
        lineTotalMinor: number | null;
        isLowestUnitPrice: boolean;
      }>;
    }>;
  };
  activity: Array<{
    id: string;
    message: string;
    createdAt: string;
  }>;
}

interface DraftItemRow {
  clientKey: string;
  id?: string;
  name: string;
  specification: string;
  quantity: string;
  unit: string;
}

interface DraftVendorRow {
  clientKey: string;
  id?: string;
  name: string;
}

interface DraftFormState {
  title: string;
  summary: string;
  deliveryLocation: string;
  neededBy: string;
  deadline: string;
  currency: string;
  items: DraftItemRow[];
  vendors: DraftVendorRow[];
}

function toDraftFormState(detail: RequestDetailData): DraftFormState {
  return {
    title: detail.title,
    summary: detail.summary,
    deliveryLocation: detail.deliveryLocation,
    neededBy: detail.neededBy,
    deadline: detail.deadline,
    currency: CURRENCIES.includes(detail.currency as (typeof CURRENCIES)[number])
      ? detail.currency
      : "INR",
    items: detail.items.map((item) => ({
      clientKey: item.id,
      id: item.id,
      name: item.name,
      specification: item.specification,
      quantity: String(item.quantity),
      unit: item.unit,
    })),
    vendors: detail.vendors.map((vendor) => ({
      clientKey: vendor.id,
      id: vendor.id,
      name: vendor.name,
    })),
  };
}

function isDeadlinePassedIst(deadline: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(deadline)) return true;
  const endOfDayIst = new Date(`${deadline}T23:59:59.999+05:30`);
  if (Number.isNaN(endOfDayIst.getTime())) return true;
  return Date.now() > endOfDayIst.getTime();
}

function makeClientKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `row-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

const emptySubscribe = () => () => {};

function getClientOrigin() {
  return window.location.origin;
}

function getServerOrigin() {
  return "";
}

const STATUS_LABELS: Record<RequestDetailData["status"], string> = {
  draft: "Draft",
  published: "Collecting quotes",
  awarded: "Vendor chosen",
};

const STATUS_CLASSES: Record<RequestDetailData["status"], string> = {
  draft: "bg-[var(--draft-tint)] text-[var(--ink)]",
  published: "bg-[var(--wait-tint)] text-[var(--wait-text)]",
  awarded: "bg-[var(--best-tint)] text-[var(--best-text)]",
};

export function RequestDetailClient({
  initialDetail,
}: {
  initialDetail: RequestDetailData;
}) {
  const router = useRouter();
  const [prevInitialDetail, setPrevInitialDetail] = useState(initialDetail);
  const [detail, setDetail] = useState<RequestDetailData>(initialDetail);
  const [form, setForm] = useState<DraftFormState>(() =>
    toDraftFormState(initialDetail),
  );
  const [loadedUpdatedAt, setLoadedUpdatedAt] = useState(
    initialDetail.updatedAt,
  );
  const [isDirty, setIsDirty] = useState(false);
  const [remoteChanged, setRemoteChanged] = useState(false);
  const [latestRemoteDetail, setLatestRemoteDetail] =
    useState<RequestDetailData | null>(null);

  if (initialDetail !== prevInitialDetail) {
    setPrevInitialDetail(initialDetail);
    if (
      initialDetail.updatedAt !== loadedUpdatedAt ||
      initialDetail.status !== detail.status
    ) {
      if (!isDirty || initialDetail.status !== "draft") {
        setDetail(initialDetail);
        setForm(toDraftFormState(initialDetail));
        setLoadedUpdatedAt(initialDetail.updatedAt);
        setRemoteChanged(false);
        setLatestRemoteDetail(null);
      } else {
        setRemoteChanged(true);
        setLatestRemoteDetail(initialDetail);
      }
    }
  }

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [missingRequirements, setMissingRequirements] = useState<string[]>([]);
  const [savedNotice, setSavedNotice] = useState(false);

  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [showPublishConfirm, setShowPublishConfirm] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  const [recommendationText, setRecommendationText] = useState(
    initialDetail.recommendationText ?? "",
  );
  const [recommendationDirty, setRecommendationDirty] = useState(false);
  const [savingRecommendation, setSavingRecommendation] = useState(false);
  const [recommendationSavedNotice, setRecommendationSavedNotice] =
    useState(false);
  const [recommendationError, setRecommendationError] = useState<string | null>(
    null,
  );

  const [choosingQuote, setChoosingQuote] = useState<{
    quoteId: string;
    vendorName: string;
    isComplete: boolean;
    completenessLabel: string;
  } | null>(null);
  const [choosing, setChoosing] = useState(false);

  const origin = useSyncExternalStore(
    emptySubscribe,
    getClientOrigin,
    getServerOrigin,
  );
  const [copiedVendorId, setCopiedVendorId] = useState<string | null>(null);

  const pollDetail = useCallback(async () => {
    try {
      const response = await fetch(`/api/requests/${detail.id}`, {
        cache: "no-store",
      });
      if (!response.ok) return;
      const data = (await response.json()) as { request?: RequestDetailData };
      if (!data.request) return;

      const remote = data.request;
      if (remote.updatedAt === loadedUpdatedAt && remote.status === detail.status) {
        return;
      }

      if (!isDirty || remote.status !== "draft") {
        setDetail(remote);
        setForm(toDraftFormState(remote));
        setLoadedUpdatedAt(remote.updatedAt);
        setRemoteChanged(false);
        setLatestRemoteDetail(null);
        if (!recommendationDirty) {
          setRecommendationText(remote.recommendationText ?? "");
        }
      } else {
        setRemoteChanged(true);
        setLatestRemoteDetail(remote);
      }
    } catch {
      // Ignore transient network errors during background polling.
    }
  }, [
    detail.id,
    detail.status,
    isDirty,
    loadedUpdatedAt,
    recommendationDirty,
  ]);

  useVisibilityPolling(
    pollDetail,
    detail.status === "draft" || detail.status === "published",
  );

  function updateForm(updater: (prev: DraftFormState) => DraftFormState) {
    setForm(updater);
    setIsDirty(true);
    setSavedNotice(false);
    setMissingRequirements([]);
  }

  function buildPayload(forceOverwrite: boolean) {
    return {
      id: detail.id,
      title: form.title,
      summary: form.summary,
      deliveryLocation: form.deliveryLocation,
      neededBy: form.neededBy,
      deadline: form.deadline,
      currency: form.currency,
      expectedUpdatedAt: forceOverwrite ? undefined : loadedUpdatedAt,
      items: form.items.map((item) => ({
        ...(item.id ? { id: item.id } : {}),
        name: item.name,
        specification: item.specification,
        quantity: Number(item.quantity),
        unit: item.unit,
      })),
      vendors: form.vendors.map((vendor) => ({
        ...(vendor.id ? { id: vendor.id } : {}),
        name: vendor.name,
      })),
    };
  }

  function validateDraftClient(): Record<string, string> {
    const errors: Record<string, string> = {};
    if (!form.title.trim()) errors.title = "Title is required.";
    if (!form.summary.trim()) errors.summary = "Summary is required.";
    if (!form.deliveryLocation.trim()) {
      errors.deliveryLocation = "Delivery location is required.";
    }
    if (!form.neededBy.trim()) errors.neededBy = "Needed-by date is required.";
    if (!form.deadline.trim()) errors.deadline = "Quote deadline is required.";
    if (form.items.length === 0) {
      errors.items = "Add at least one item.";
    }
    form.items.forEach((item, idx) => {
      if (!item.name.trim()) {
        errors[`items.${idx}.name`] = "Item name is required.";
      }
      const qty = Number(item.quantity);
      if (!Number.isInteger(qty) || qty <= 0) {
        errors[`items.${idx}.quantity`] = "Enter a whole number greater than 0.";
      }
      if (!item.unit.trim()) {
        errors[`items.${idx}.unit`] = "Unit is required.";
      }
    });
    form.vendors.forEach((vendor, idx) => {
      if (!vendor.name.trim()) {
        errors[`vendors.${idx}.name`] = "Vendor name is required.";
      }
    });
    return errors;
  }

  async function refreshFromServer() {
    const response = await fetch(`/api/requests/${detail.id}`, {
      cache: "no-store",
    });
    if (response.ok) {
      const data = (await response.json()) as { request?: RequestDetailData };
      if (data.request) {
        setDetail(data.request);
        setForm(toDraftFormState(data.request));
        setLoadedUpdatedAt(data.request.updatedAt);
        setIsDirty(false);
        setRemoteChanged(false);
        setLatestRemoteDetail(null);
      }
    }
  }

  async function handleSave(forceOverwrite = false) {
    setFieldErrors({});
    setFormError(null);
    setMissingRequirements([]);
    setSavedNotice(false);

    const clientErrors = validateDraftClient();
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      setFormError("Fix the highlighted fields before saving.");
      return;
    }

    setSaving(true);
    try {
      const result = await saveDraftAction(buildPayload(forceOverwrite));
      if (!result.ok) {
        if (result.fieldErrors) setFieldErrors(result.fieldErrors);
        if (result.conflict) setRemoteChanged(true);
        setFormError(result.formError ?? "Could not save changes.");
        return;
      }

      await refreshFromServer();
      router.refresh();
      setSavedNotice(true);
    } finally {
      setSaving(false);
    }
  }

  function handleLoadLatest() {
    if (latestRemoteDetail) {
      setDetail(latestRemoteDetail);
      setForm(toDraftFormState(latestRemoteDetail));
      setLoadedUpdatedAt(latestRemoteDetail.updatedAt);
      setIsDirty(false);
      setRemoteChanged(false);
      setLatestRemoteDetail(null);
      setFieldErrors({});
      setFormError(null);
    } else {
      void refreshFromServer();
    }
  }

  function handleOpenPublishConfirm() {
    setFieldErrors({});
    setFormError(null);
    setMissingRequirements([]);

    const clientErrors = validateDraftClient();
    const missing: string[] = [];

    if (form.items.length === 0) {
      missing.push("Add at least one item before you publish.");
    }
    if (form.vendors.length === 0) {
      missing.push("Add at least one vendor before you publish.");
    }
    if (isDeadlinePassedIst(form.deadline)) {
      missing.push("Choose a quote deadline that has not passed in Asia/Kolkata.");
    }

    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
    }

    if (missing.length > 0) {
      setMissingRequirements(missing);
      return;
    }

    if (Object.keys(clientErrors).length > 0) {
      setFormError("Fix the highlighted fields before publishing.");
      return;
    }

    setShowPublishConfirm(true);
  }

  async function handleConfirmPublish() {
    setPublishing(true);
    setFormError(null);
    setMissingRequirements([]);
    try {
      const result = await publishRequestAction(buildPayload(remoteChanged));
      if (!result.ok) {
        setShowPublishConfirm(false);
        if (result.fieldErrors) setFieldErrors(result.fieldErrors);
        if (result.conflict) setRemoteChanged(true);
        setFormError(result.formError ?? "Could not publish this request.");
        return;
      }

      setShowPublishConfirm(false);
      await refreshFromServer();
      router.refresh();
    } finally {
      setPublishing(false);
    }
  }

  async function handleConfirmDelete() {
    setDeleting(true);
    setFormError(null);
    try {
      const result = await deleteDraftAction({ id: detail.id });
      if (!result.ok) {
        setShowDeleteConfirm(false);
        setFormError(result.formError ?? "Could not delete this draft.");
        return;
      }
      router.push("/app");
      router.refresh();
    } finally {
      setDeleting(false);
    }
  }

  async function handleSaveRecommendation() {
    setFormError(null);
    setRecommendationError(null);
    setRecommendationSavedNotice(false);
    setSavingRecommendation(true);
    try {
      const result = await saveRecommendationTextAction({
        id: detail.id,
        reasoning: recommendationText,
      });
      if (!result.ok) {
        setRecommendationError(
          result.formError ?? "Could not save recommendation.",
        );
        return;
      }
      setRecommendationDirty(false);
      await refreshFromServer();
      router.refresh();
      setRecommendationSavedNotice(true);
    } finally {
      setSavingRecommendation(false);
    }
  }

  async function handleConfirmChooseVendor() {
    if (!choosingQuote) return;
    setChoosing(true);
    setFormError(null);
    try {
      const result = await chooseVendorAction({
        requestId: detail.id,
        quoteId: choosingQuote.quoteId,
      });
      if (!result.ok) {
        setChoosingQuote(null);
        setFormError(result.formError ?? "Could not record your choice.");
        return;
      }
      setChoosingQuote(null);
      await refreshFromServer();
      router.refresh();
    } finally {
      setChoosing(false);
    }
  }

  function moveItem(index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= form.items.length) return;
    updateForm((prev) => {
      const nextItems = [...prev.items];
      const [moved] = nextItems.splice(index, 1);
      nextItems.splice(targetIndex, 0, moved);
      return { ...prev, items: nextItems };
    });
  }

  function addItem() {
    updateForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          clientKey: makeClientKey(),
          name: "",
          specification: "",
          quantity: "1",
          unit: "pcs",
        },
      ],
    }));
  }

  function removeItem(index: number) {
    updateForm((prev) => ({
      ...prev,
      items: prev.items.filter((_, idx) => idx !== index),
    }));
  }

  function addVendor() {
    updateForm((prev) => ({
      ...prev,
      vendors: [
        ...prev.vendors,
        {
          clientKey: makeClientKey(),
          name: "",
        },
      ],
    }));
  }

  function removeVendor(index: number) {
    updateForm((prev) => ({
      ...prev,
      vendors: prev.vendors.filter((_, idx) => idx !== index),
    }));
  }

  async function copyVendorLink(vendorId: string, url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedVendorId(vendorId);
      window.setTimeout(() => {
        setCopiedVendorId((current) => (current === vendorId ? null : current));
      }, 2000);
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
  }

  const isDraft = detail.status === "draft";

  return (
    <div className="space-y-8">
      <div>
        <Link
          href="/app"
          className="inline-flex min-h-[44px] items-center text-[14px] font-medium text-[var(--brand)] hover:underline focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
        >
          ← Back to requests
        </Link>

        <div className="mt-2 flex flex-col gap-4 border-b border-[var(--line)] pb-6 md:flex-row md:items-start md:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-[32px] font-semibold leading-tight tracking-tight">
                {isDraft ? form.title || "Untitled draft" : detail.title}
              </h1>
              <span
                className={`inline-block rounded-[6px] px-2.5 py-0.5 text-[14px] font-medium ${STATUS_CLASSES[detail.status]}`}
              >
                {STATUS_LABELS[detail.status]}
              </span>
              {detail.source === "claude" && (
                <span className="inline-block rounded-[6px] bg-[var(--mist)] px-2.5 py-0.5 text-[14px] text-[var(--soft)]">
                  Created by Claude
                </span>
              )}
            </div>
            {isDraft && detail.source === "claude" && (
              <p className="mt-2 text-[16px] text-[var(--soft)]">
                Claude wrote this draft. Check it before you publish.
              </p>
            )}
          </div>

          {isDraft && (
            <div className="flex flex-wrap items-center gap-3">
              {savedNotice && (
                <span
                  role="status"
                  className="text-[14px] font-medium text-[var(--best-text)]"
                >
                  Saved
                </span>
              )}
              <button
                type="button"
                onClick={() => void handleSave(false)}
                disabled={saving || publishing}
                className="h-[44px] rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-4 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--mist)] disabled:opacity-60 focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
              >
                {saving ? "Saving..." : "Save changes"}
              </button>
              <button
                type="button"
                onClick={handleOpenPublishConfirm}
                disabled={saving || publishing}
                className="h-[44px] rounded-[6px] bg-[var(--brand)] px-4 text-[14px] font-medium text-white hover:opacity-95 disabled:opacity-60 focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
              >
                Publish and create links
              </button>
            </div>
          )}
        </div>
      </div>

      {remoteChanged && isDraft && (
        <div
          role="alert"
          className="rounded-[6px] border border-[var(--wait-text)] bg-[var(--wait-tint)] px-4 py-3 text-[14px] text-[var(--wait-text)]"
        >
          <p className="font-medium">
            Claude or another tab updated this draft while you were editing.
          </p>
          <p className="mt-1">
            Saving now will overwrite those changes. You can load the latest
            version or save anyway.
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleLoadLatest}
              className="h-[44px] rounded-[6px] border border-[var(--wait-text)] bg-[var(--bg)] px-3 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--mist)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
            >
              Load latest
            </button>
            <button
              type="button"
              onClick={() => void handleSave(true)}
              disabled={saving}
              className="h-[44px] rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-3 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--mist)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
            >
              Save anyway
            </button>
          </div>
        </div>
      )}

      {missingRequirements.length > 0 && (
        <div
          role="alert"
          className="rounded-[6px] border border-[var(--error)] bg-[var(--bg)] px-4 py-3 text-[14px] text-[var(--error)]"
        >
          <p className="font-medium">
            Complete these before publishing:
          </p>
          <ul className="mt-1.5 list-disc pl-5">
            {missingRequirements.map((msg) => (
              <li key={msg}>{msg}</li>
            ))}
          </ul>
        </div>
      )}

      {formError && (
        <p role="alert" className="text-[14px] font-medium text-[var(--error)]">
          {formError}
        </p>
      )}

      {isDraft ? (
        <>
          <section className="space-y-5">
            <h2 className="text-[18px] font-semibold">Request details</h2>
            <div className="grid gap-5 md:grid-cols-2">
              <div className="md:col-span-2">
                <label
                  htmlFor="title"
                  className="mb-1.5 block text-[14px] font-medium text-[var(--ink)]"
                >
                  Title
                </label>
                <input
                  id="title"
                  type="text"
                  value={form.title}
                  onChange={(e) =>
                    updateForm((prev) => ({ ...prev, title: e.target.value }))
                  }
                  className="h-[44px] w-full rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-3 text-[16px] text-[var(--ink)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
                />
                {fieldErrors.title && (
                  <p className="mt-1 text-[14px] text-[var(--error)]">
                    {fieldErrors.title}
                  </p>
                )}
              </div>

              <div className="md:col-span-2">
                <label
                  htmlFor="summary"
                  className="mb-1.5 block text-[14px] font-medium text-[var(--ink)]"
                >
                  Summary
                </label>
                <textarea
                  id="summary"
                  rows={3}
                  value={form.summary}
                  onChange={(e) =>
                    updateForm((prev) => ({ ...prev, summary: e.target.value }))
                  }
                  className="w-full rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-3 py-2.5 text-[16px] text-[var(--ink)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
                />
                {fieldErrors.summary && (
                  <p className="mt-1 text-[14px] text-[var(--error)]">
                    {fieldErrors.summary}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="deliveryLocation"
                  className="mb-1.5 block text-[14px] font-medium text-[var(--ink)]"
                >
                  Delivery location
                </label>
                <input
                  id="deliveryLocation"
                  type="text"
                  value={form.deliveryLocation}
                  onChange={(e) =>
                    updateForm((prev) => ({
                      ...prev,
                      deliveryLocation: e.target.value,
                    }))
                  }
                  className="h-[44px] w-full rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-3 text-[16px] text-[var(--ink)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
                />
                {fieldErrors.deliveryLocation && (
                  <p className="mt-1 text-[14px] text-[var(--error)]">
                    {fieldErrors.deliveryLocation}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="currency"
                  className="mb-1.5 block text-[14px] font-medium text-[var(--ink)]"
                >
                  Currency
                </label>
                <select
                  id="currency"
                  value={form.currency}
                  onChange={(e) =>
                    updateForm((prev) => ({
                      ...prev,
                      currency: e.target.value,
                    }))
                  }
                  className="h-[44px] w-full rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-3 text-[16px] text-[var(--ink)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
                >
                  {CURRENCIES.map((code) => (
                    <option key={code} value={code}>
                      {code}
                    </option>
                  ))}
                </select>
                {fieldErrors.currency && (
                  <p className="mt-1 text-[14px] text-[var(--error)]">
                    {fieldErrors.currency}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="neededBy"
                  className="mb-1.5 block text-[14px] font-medium text-[var(--ink)]"
                >
                  Needed by
                </label>
                <input
                  id="neededBy"
                  type="date"
                  value={form.neededBy}
                  onChange={(e) =>
                    updateForm((prev) => ({
                      ...prev,
                      neededBy: e.target.value,
                    }))
                  }
                  className="h-[44px] w-full rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-3 text-[16px] text-[var(--ink)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
                />
                {fieldErrors.neededBy && (
                  <p className="mt-1 text-[14px] text-[var(--error)]">
                    {fieldErrors.neededBy}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="deadline"
                  className="mb-1.5 block text-[14px] font-medium text-[var(--ink)]"
                >
                  Quote deadline
                </label>
                <input
                  id="deadline"
                  type="date"
                  value={form.deadline}
                  onChange={(e) =>
                    updateForm((prev) => ({
                      ...prev,
                      deadline: e.target.value,
                    }))
                  }
                  className="h-[44px] w-full rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-3 text-[16px] text-[var(--ink)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
                />
                {fieldErrors.deadline && (
                  <p className="mt-1 text-[14px] text-[var(--error)]">
                    {fieldErrors.deadline}
                  </p>
                )}
              </div>
            </div>
          </section>

          <section className="space-y-4 border-t border-[var(--line)] pt-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-[18px] font-semibold">Items</h2>
              <button
                type="button"
                onClick={addItem}
                className="h-[44px] rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-4 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--mist)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
              >
                Add item
              </button>
            </div>

            {fieldErrors.items && (
              <p className="text-[14px] text-[var(--error)]">
                {fieldErrors.items}
              </p>
            )}

            {form.items.length === 0 ? (
              <p className="border-t border-b border-[var(--line)] py-6 text-[16px] text-[var(--soft)]">
                No items yet. Add at least one item before publishing.
              </p>
            ) : (
              <div className="divide-y divide-[var(--line)] border-t border-b border-[var(--line)]">
                {form.items.map((item, idx) => (
                  <div
                    key={item.clientKey}
                    className="grid gap-3 py-4 md:grid-cols-12 md:items-start"
                  >
                    <div className="md:col-span-4">
                      <label
                        htmlFor={`item-name-${item.clientKey}`}
                        className="mb-1 block text-[14px] font-medium text-[var(--ink)]"
                      >
                        Item name
                      </label>
                      <input
                        id={`item-name-${item.clientKey}`}
                        type="text"
                        value={item.name}
                        onChange={(e) =>
                          updateForm((prev) => ({
                            ...prev,
                            items: prev.items.map((row, rowIdx) =>
                              rowIdx === idx
                                ? { ...row, name: e.target.value }
                                : row,
                            ),
                          }))
                        }
                        className="h-[44px] w-full rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-3 text-[16px] text-[var(--ink)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
                      />
                      {fieldErrors[`items.${idx}.name`] && (
                        <p className="mt-1 text-[14px] text-[var(--error)]">
                          {fieldErrors[`items.${idx}.name`]}
                        </p>
                      )}
                    </div>

                    <div className="md:col-span-4">
                      <label
                        htmlFor={`item-spec-${item.clientKey}`}
                        className="mb-1 block text-[14px] font-medium text-[var(--ink)]"
                      >
                        Specification
                      </label>
                      <input
                        id={`item-spec-${item.clientKey}`}
                        type="text"
                        value={item.specification}
                        onChange={(e) =>
                          updateForm((prev) => ({
                            ...prev,
                            items: prev.items.map((row, rowIdx) =>
                              rowIdx === idx
                                ? { ...row, specification: e.target.value }
                                : row,
                            ),
                          }))
                        }
                        className="h-[44px] w-full rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-3 text-[16px] text-[var(--ink)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3 md:col-span-2">
                      <div>
                        <label
                          htmlFor={`item-qty-${item.clientKey}`}
                          className="mb-1 block text-[14px] font-medium text-[var(--ink)]"
                        >
                          Quantity
                        </label>
                        <input
                          id={`item-qty-${item.clientKey}`}
                          type="number"
                          min={1}
                          step={1}
                          value={item.quantity}
                          onChange={(e) =>
                            updateForm((prev) => ({
                              ...prev,
                              items: prev.items.map((row, rowIdx) =>
                                rowIdx === idx
                                  ? { ...row, quantity: e.target.value }
                                  : row,
                              ),
                            }))
                          }
                          className="h-[44px] w-full rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-3 text-right text-[16px] tabular-nums text-[var(--ink)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
                        />
                        {fieldErrors[`items.${idx}.quantity`] && (
                          <p className="mt-1 text-[14px] text-[var(--error)]">
                            {fieldErrors[`items.${idx}.quantity`]}
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor={`item-unit-${item.clientKey}`}
                          className="mb-1 block text-[14px] font-medium text-[var(--ink)]"
                        >
                          Unit
                        </label>
                        <input
                          id={`item-unit-${item.clientKey}`}
                          type="text"
                          value={item.unit}
                          onChange={(e) =>
                            updateForm((prev) => ({
                              ...prev,
                              items: prev.items.map((row, rowIdx) =>
                                rowIdx === idx
                                  ? { ...row, unit: e.target.value }
                                  : row,
                              ),
                            }))
                          }
                          className="h-[44px] w-full rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-3 text-[16px] text-[var(--ink)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
                        />
                        {fieldErrors[`items.${idx}.unit`] && (
                          <p className="mt-1 text-[14px] text-[var(--error)]">
                            {fieldErrors[`items.${idx}.unit`]}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-end gap-2 md:col-span-2 md:pt-6">
                      <button
                        type="button"
                        onClick={() => moveItem(idx, -1)}
                        disabled={idx === 0}
                        aria-label={`Move ${item.name || "item"} up`}
                        className="flex h-[44px] w-[44px] items-center justify-center rounded-[6px] border border-[var(--control)] bg-[var(--bg)] text-[var(--ink)] hover:bg-[var(--mist)] disabled:opacity-40 focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
                      >
                        <svg
                          width="16"
                          height="16"
                          viewBox="0 0 16 16"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.75"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M8 12V4M4 8l4-4 4 4" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        onClick={() => moveItem(idx, 1)}
                        disabled={idx === form.items.length - 1}
                        aria-label={`Move ${item.name || "item"} down`}
                        className="flex h-[44px] w-[44px] items-center justify-center rounded-[6px] border border-[var(--control)] bg-[var(--bg)] text-[var(--ink)] hover:bg-[var(--mist)] disabled:opacity-40 focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
                      >
                        <svg
                          width="16"
                          height="16"
                          viewBox="0 0 16 16"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.75"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M8 4v8M4 8l4 4 4-4" />
                        </svg>
                      </button>
                      <button
                        type="button"
                        onClick={() => removeItem(idx)}
                        aria-label={`Remove ${item.name || "item"}`}
                        className="flex h-[44px] w-[44px] items-center justify-center rounded-[6px] border border-[var(--control)] bg-[var(--bg)] text-[var(--error)] hover:bg-[var(--mist)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
                      >
                        <svg
                          width="16"
                          height="16"
                          viewBox="0 0 16 16"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.75"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M3 4h10M6 4V2.5h4V4M5 4v9h6V4" />
                        </svg>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-4 border-t border-[var(--line)] pt-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-[18px] font-semibold">Vendors</h2>
              <button
                type="button"
                onClick={addVendor}
                className="h-[44px] rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-4 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--mist)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
              >
                Add vendor
              </button>
            </div>

            {form.vendors.length === 0 ? (
              <p className="border-t border-b border-[var(--line)] py-6 text-[16px] text-[var(--soft)]">
                No vendors yet. Add at least one vendor before publishing.
              </p>
            ) : (
              <div className="divide-y divide-[var(--line)] border-t border-b border-[var(--line)]">
                {form.vendors.map((vendor, idx) => (
                  <div
                    key={vendor.clientKey}
                    className="flex flex-wrap items-start gap-3 py-3"
                  >
                    <div className="min-w-[220px] flex-1">
                      <label
                        htmlFor={`vendor-name-${vendor.clientKey}`}
                        className="mb-1 block text-[14px] font-medium text-[var(--ink)]"
                      >
                        Vendor name
                      </label>
                      <input
                        id={`vendor-name-${vendor.clientKey}`}
                        type="text"
                        value={vendor.name}
                        onChange={(e) =>
                          updateForm((prev) => ({
                            ...prev,
                            vendors: prev.vendors.map((row, rowIdx) =>
                              rowIdx === idx
                                ? { ...row, name: e.target.value }
                                : row,
                            ),
                          }))
                        }
                        className="h-[44px] w-full rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-3 text-[16px] text-[var(--ink)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
                      />
                      {fieldErrors[`vendors.${idx}.name`] && (
                        <p className="mt-1 text-[14px] text-[var(--error)]">
                          {fieldErrors[`vendors.${idx}.name`]}
                        </p>
                      )}
                    </div>

                    <div className="pt-6">
                      <button
                        type="button"
                        onClick={() => removeVendor(idx)}
                        className="h-[44px] rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-3 text-[14px] font-medium text-[var(--error)] hover:bg-[var(--mist)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="border-t border-[var(--line)] pt-6">
            <button
              type="button"
              onClick={() => setShowDeleteConfirm(true)}
              disabled={saving || publishing || deleting}
              className="h-[44px] rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-4 text-[14px] font-medium text-[var(--error)] hover:bg-[var(--mist)] disabled:opacity-60 focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
            >
              Delete draft
            </button>
          </section>
        </>
      ) : (
        <>
          {detail.status === "awarded" && detail.awardedVendorName && (
            <section className="rounded-[6px] border border-[var(--best)] bg-[var(--best-tint)] px-5 py-4">
              <p className="text-[16px] font-semibold text-[var(--best-text)]">
                Vendor chosen: {detail.awardedVendorName}
              </p>
              {detail.awardedAt && (
                <p className="mt-1 text-[14px] text-[var(--ink)]">
                  Chosen on {formatTimestampIst(detail.awardedAt)}. This request
                  is now closed.
                </p>
              )}
            </section>
          )}

          <section className="space-y-3">
            <p className="text-[16px] text-[var(--soft)]">{detail.summary}</p>
            <dl className="grid gap-4 border-t border-b border-[var(--line)] py-4 sm:grid-cols-2 md:grid-cols-4">
              <div>
                <dt className="text-[14px] text-[var(--muted)]">
                  Delivery location
                </dt>
                <dd className="mt-1 text-[16px] font-medium">
                  {detail.deliveryLocation}
                </dd>
              </div>
              <div>
                <dt className="text-[14px] text-[var(--muted)]">Needed by</dt>
                <dd className="mt-1 text-[16px] font-medium">
                  {formatDisplayDate(detail.neededBy)}
                </dd>
              </div>
              <div>
                <dt className="text-[14px] text-[var(--muted)]">
                  Quote deadline
                </dt>
                <dd className="mt-1 text-[16px] font-medium">
                  {formatDisplayDate(detail.deadline)}
                </dd>
              </div>
              <div>
                <dt className="text-[14px] text-[var(--muted)]">Currency</dt>
                <dd className="mt-1 text-[16px] font-medium">
                  {detail.currency}
                </dd>
              </div>
            </dl>
          </section>

          <section className="rounded-[6px] bg-[var(--mist)] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[18px] font-semibold">Recommendation</h2>
              {detail.recommendationQuoteId && (
                <span className="text-[14px] font-medium text-[var(--brand)]">
                  Suggested:{" "}
                  {detail.comparison.quotes.find(
                    (q) => q.quoteId === detail.recommendationQuoteId,
                  )?.vendorName ?? "Selected quote"}
                </span>
              )}
            </div>
            {detail.status === "published" ? (
              <div className="mt-3 space-y-3">
                <label
                  htmlFor="recommendation-text"
                  className="block text-[14px] text-[var(--soft)]"
                >
                  {detail.recommendationText
                    ? "Claude's recommendation (you can edit this note before choosing a vendor):"
                    : "No recommendation yet. Ask Claude to compare quotes, or write your own note here:"}
                </label>
                <textarea
                  id="recommendation-text"
                  rows={3}
                  maxLength={5000}
                  value={recommendationText}
                  onChange={(e) => {
                    setRecommendationText(e.target.value);
                    setRecommendationDirty(true);
                    setRecommendationSavedNotice(false);
                    setRecommendationError(null);
                  }}
                  className="w-full rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-3 py-2.5 text-[16px] text-[var(--ink)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
                />
                {recommendationError && (
                  <p
                    role="alert"
                    className="text-[14px] font-medium text-[var(--error)]"
                  >
                    {recommendationError}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void handleSaveRecommendation()}
                    disabled={savingRecommendation || !recommendationText.trim()}
                    className="h-[44px] rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-4 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--mist)] disabled:opacity-60 focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
                  >
                    {savingRecommendation ? "Saving..." : "Save recommendation"}
                  </button>
                  {recommendationSavedNotice && (
                    <span
                      role="status"
                      className="text-[14px] font-medium text-[var(--best-text)]"
                    >
                      Saved
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <p className="mt-2 whitespace-pre-wrap text-[16px] text-[var(--ink)]">
                {detail.recommendationText || "No recommendation recorded."}
              </p>
            )}
          </section>

          <section className="space-y-4">
            <h2 className="text-[18px] font-semibold">Quote comparison</h2>
            {detail.comparison.quotes.length === 0 ? (
              <div className="space-y-4">
                <p className="border-t border-b border-[var(--line)] py-4 text-[16px] text-[var(--soft)]">
                  No quotes received yet. Share the vendor links below to
                  collect prices.
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-[16px]">
                    <thead>
                      <tr className="border-b border-[var(--line)] text-[14px] font-medium text-[var(--muted)]">
                        <th className="py-3 pr-4 font-medium">Item</th>
                        <th className="py-3 px-4 font-medium">Specification</th>
                        <th className="py-3 pl-4 text-right font-medium">
                          Quantity
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {detail.items.map((item) => (
                        <tr
                          key={item.id}
                          className="border-b border-[var(--line)]"
                        >
                          <td className="py-3 pr-4 font-medium">{item.name}</td>
                          <td className="py-3 px-4 text-[var(--soft)]">
                            {item.specification || "—"}
                          </td>
                          <td className="py-3 pl-4 text-right tabular-nums">
                            {item.quantity} {item.unit}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse text-left text-[16px]">
                  <thead>
                    <tr>
                      <th className="sticky left-0 z-10 w-[220px] bg-[var(--bg)] py-1 pr-4" />
                      {detail.comparison.quotes.map((quote) => {
                        const isBest =
                          detail.comparison.lowestCompleteQuoteIds.includes(
                            quote.quoteId,
                          );
                        const isChosen =
                          detail.status === "awarded" &&
                          detail.awardedQuoteId === quote.quoteId;

                        return (
                          <th key={quote.quoteId} className="min-w-[200px] p-0 align-bottom font-normal">
                            {isBest ? (
                              <div className="best-cap bg-[var(--best)] px-5 py-1.5 text-center text-[14px] font-medium text-[var(--ink)]">
                                Best complete price
                              </div>
                            ) : isChosen ? (
                              <div className="best-cap bg-[var(--best)] px-5 py-1.5 text-center text-[14px] font-medium text-[var(--ink)]">
                                Chosen vendor
                              </div>
                            ) : null}
                          </th>
                        );
                      })}
                    </tr>
                    <tr className="border-b border-[var(--line)]">
                      <th className="sticky left-0 z-10 bg-[var(--bg)] py-3 pr-4 text-[14px] font-medium text-[var(--muted)]">
                        Item
                      </th>
                      {detail.comparison.quotes.map((quote) => {
                        const isBest =
                          detail.comparison.lowestCompleteQuoteIds.includes(
                            quote.quoteId,
                          );
                        const isChosen =
                          detail.status === "awarded" &&
                          detail.awardedQuoteId === quote.quoteId;
                        const colTint =
                          isBest || isChosen ? "bg-[var(--best-tint)]" : "";

                        return (
                          <th
                            key={quote.quoteId}
                            className={`px-4 py-3 text-right align-top ${colTint}`}
                          >
                            <div className="text-[16px] font-semibold text-[var(--ink)]">
                              {quote.vendorName}
                            </div>
                            {isChosen && isBest && (
                              <div className="mt-1 text-[14px] font-medium text-[var(--best-text)]">
                                Chosen vendor
                              </div>
                            )}
                            {!quote.isComplete && (
                              <span className="mt-1 inline-block rounded-[6px] bg-[var(--wait-tint)] px-2 py-0.5 text-[14px] font-medium text-[var(--wait-text)]">
                                {quote.completenessLabel}
                              </span>
                            )}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {detail.items.map((item) => (
                      <tr
                        key={item.id}
                        className="border-b border-[var(--line)] align-top"
                      >
                        <td className="sticky left-0 z-10 bg-[var(--bg)] py-3.5 pr-4">
                          <div className="font-medium text-[var(--ink)]">
                            {item.name}
                          </div>
                          {item.specification && (
                            <div className="text-[14px] text-[var(--soft)]">
                              {item.specification}
                            </div>
                          )}
                          <div className="mt-0.5 text-[14px] tabular-nums text-[var(--muted)]">
                            {item.quantity} {item.unit}
                          </div>
                        </td>
                        {detail.comparison.quotes.map((quote) => {
                          const isBest =
                            detail.comparison.lowestCompleteQuoteIds.includes(
                              quote.quoteId,
                            );
                          const isChosen =
                            detail.status === "awarded" &&
                            detail.awardedQuoteId === quote.quoteId;
                          const colTint =
                            isBest || isChosen ? "bg-[var(--best-tint)]" : "";
                          const line = quote.lines.find(
                            (l) => l.itemId === item.id,
                          );

                          if (!line || line.unitPriceMinor === null) {
                            return (
                              <td
                                key={quote.quoteId}
                                className={`px-4 py-3.5 text-right text-[14px] text-[var(--muted)] ${colTint}`}
                              >
                                Can&apos;t supply
                              </td>
                            );
                          }

                          return (
                            <td
                              key={quote.quoteId}
                              className={`px-4 py-3.5 text-right tabular-nums ${colTint}`}
                            >
                              <div
                                className={`font-medium ${
                                  line.isLowestUnitPrice
                                    ? "text-[var(--best-text)]"
                                    : "text-[var(--ink)]"
                                }`}
                              >
                                {formatMoney(
                                  line.unitPriceMinor,
                                  detail.currency,
                                )}{" "}
                                each
                              </div>
                              {line.isLowestUnitPrice && (
                                <div className="text-[14px] font-medium text-[var(--best-text)]">
                                  Lowest
                                </div>
                              )}
                              <div className="mt-0.5 text-[14px] text-[var(--soft)]">
                                {line.lineTotalMinor !== null
                                  ? `${formatMoney(line.lineTotalMinor, detail.currency)} (incl. ${formatBasisPointsPercent(line.taxBasisPoints)}% tax)`
                                  : ""}
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}

                    <tr className="border-b border-[var(--line)] text-[14px]">
                      <td className="sticky left-0 z-10 bg-[var(--bg)] py-3 pr-4 font-medium text-[var(--muted)]">
                        Delivery
                      </td>
                      {detail.comparison.quotes.map((quote) => {
                        const isBest =
                          detail.comparison.lowestCompleteQuoteIds.includes(
                            quote.quoteId,
                          );
                        const isChosen =
                          detail.status === "awarded" &&
                          detail.awardedQuoteId === quote.quoteId;
                        const colTint =
                          isBest || isChosen ? "bg-[var(--best-tint)]" : "";
                        return (
                          <td
                            key={quote.quoteId}
                            className={`px-4 py-3 text-right tabular-nums text-[var(--ink)] ${colTint}`}
                          >
                            {quote.deliveryDays !== null
                              ? `${quote.deliveryDays} ${quote.deliveryDays === 1 ? "day" : "days"}`
                              : "—"}
                          </td>
                        );
                      })}
                    </tr>

                    <tr className="border-b border-[var(--line)] text-[14px]">
                      <td className="sticky left-0 z-10 bg-[var(--bg)] py-3 pr-4 font-medium text-[var(--muted)]">
                        Valid until
                      </td>
                      {detail.comparison.quotes.map((quote) => {
                        const isBest =
                          detail.comparison.lowestCompleteQuoteIds.includes(
                            quote.quoteId,
                          );
                        const isChosen =
                          detail.status === "awarded" &&
                          detail.awardedQuoteId === quote.quoteId;
                        const colTint =
                          isBest || isChosen ? "bg-[var(--best-tint)]" : "";
                        return (
                          <td
                            key={quote.quoteId}
                            className={`px-4 py-3 text-right text-[var(--soft)] ${colTint}`}
                          >
                            {quote.validUntil
                              ? formatDisplayDate(quote.validUntil)
                              : "—"}
                          </td>
                        );
                      })}
                    </tr>

                    <tr className="border-b border-[var(--line)] text-[14px] align-top">
                      <td className="sticky left-0 z-10 bg-[var(--bg)] py-3 pr-4 font-medium text-[var(--muted)]">
                        Vendor note
                      </td>
                      {detail.comparison.quotes.map((quote) => {
                        const isBest =
                          detail.comparison.lowestCompleteQuoteIds.includes(
                            quote.quoteId,
                          );
                        const isChosen =
                          detail.status === "awarded" &&
                          detail.awardedQuoteId === quote.quoteId;
                        const colTint =
                          isBest || isChosen ? "bg-[var(--best-tint)]" : "";
                        return (
                          <td
                            key={quote.quoteId}
                            className={`px-4 py-3 text-right text-[var(--soft)] ${colTint}`}
                          >
                            {quote.untrusted_vendor_note ? (
                              <span className="whitespace-pre-wrap break-words">
                                {quote.untrusted_vendor_note}
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                        );
                      })}
                    </tr>

                    <tr className="border-t-2 border-[var(--ink)] border-b border-[var(--line)]">
                      <td className="sticky left-0 z-10 bg-[var(--bg)] py-4 pr-4">
                        <div className="text-[14px] text-[var(--muted)]">
                          Before tax
                        </div>
                        <div className="mt-1 text-[16px] font-semibold">
                          Total (incl. tax)
                        </div>
                      </td>
                      {detail.comparison.quotes.map((quote) => {
                        const isBest =
                          detail.comparison.lowestCompleteQuoteIds.includes(
                            quote.quoteId,
                          );
                        const isChosen =
                          detail.status === "awarded" &&
                          detail.awardedQuoteId === quote.quoteId;
                        const colTint =
                          isBest || isChosen ? "bg-[var(--best-tint)]" : "";

                        return (
                          <td
                            key={quote.quoteId}
                            className={`px-4 py-4 text-right tabular-nums ${colTint}`}
                          >
                            <div className="text-[14px] text-[var(--soft)]">
                              {formatMoney(
                                quote.totalBeforeTaxMinor,
                                detail.currency,
                              )}
                            </div>
                            <div
                              className={`mt-1 text-[20px] font-bold ${
                                isBest || isChosen
                                  ? "text-[var(--best-text)]"
                                  : "text-[var(--ink)]"
                              }`}
                            >
                              {formatMoney(
                                quote.totalAfterTaxMinor,
                                detail.currency,
                              )}
                            </div>
                          </td>
                        );
                      })}
                    </tr>

                    {detail.status === "published" && (
                      <tr>
                        <td className="sticky left-0 z-10 bg-[var(--bg)] py-4 pr-4" />
                        {detail.comparison.quotes.map((quote) => {
                          const isBest =
                            detail.comparison.lowestCompleteQuoteIds.includes(
                              quote.quoteId,
                            );
                          const colTint = isBest
                            ? "bg-[var(--best-tint)]"
                            : "";
                          const isRecommended =
                            detail.recommendationQuoteId === quote.quoteId;

                          return (
                            <td
                              key={quote.quoteId}
                              className={`px-4 py-4 text-right ${colTint}`}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  setChoosingQuote({
                                    quoteId: quote.quoteId,
                                    vendorName: quote.vendorName,
                                    isComplete: quote.isComplete,
                                    completenessLabel: quote.completenessLabel,
                                  })
                                }
                                className={
                                  isRecommended
                                    ? "h-[44px] rounded-[6px] bg-[var(--brand)] px-4 text-[14px] font-medium text-white hover:opacity-95 focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
                                    : "h-[44px] rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-4 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--mist)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
                                }
                              >
                                Choose this vendor
                              </button>
                            </td>
                          );
                        })}
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="grid gap-8 border-t border-[var(--line)] pt-6 lg:grid-cols-3">
            <div className="space-y-4 lg:col-span-2">
              <h2 className="text-[18px] font-semibold">Vendor links</h2>
              <div className="divide-y divide-[var(--line)] border-t border-b border-[var(--line)]">
                {detail.vendors.map((vendor) => {
                  const vendorPath = `/q/${vendor.token}`;
                  const vendorUrl = origin
                    ? `${origin}${vendorPath}`
                    : vendorPath;
                  const whatsappText = `Hello ${vendor.name}, please send us your quote for ${detail.title} by ${formatDisplayDate(detail.deadline)}. Open this private link to fill in your prices: ${vendorUrl}`;
                  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(whatsappText)}`;

                  return (
                    <div key={vendor.id} className="space-y-3 py-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[16px] font-semibold">
                          {vendor.name}
                        </span>
                        <div className="flex flex-wrap items-center gap-2 text-[14px]">
                          <span
                            className={`rounded-[6px] px-2 py-0.5 ${
                              vendor.firstOpenedAt
                                ? "bg-[var(--draft-tint)] text-[var(--ink)]"
                                : "bg-[var(--mist)] text-[var(--muted)]"
                            }`}
                          >
                            {vendor.firstOpenedAt
                              ? `Opened ${formatTimestampIst(vendor.firstOpenedAt)}`
                              : "Not opened yet"}
                          </span>
                          <span
                            className={`rounded-[6px] px-2 py-0.5 ${
                              vendor.repliedAt
                                ? "bg-[var(--best-tint)] text-[var(--best-text)]"
                                : "bg-[var(--wait-tint)] text-[var(--wait-text)]"
                            }`}
                          >
                            {vendor.repliedAt
                              ? `Replied ${formatTimestampIst(vendor.repliedAt)}`
                              : "Waiting for quote"}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <code className="min-w-0 flex-1 overflow-x-auto rounded-[6px] bg-[var(--mist)] px-3 py-2.5 text-[14px] text-[var(--ink)]">
                          {vendorUrl}
                        </code>
                        <button
                          type="button"
                          onClick={() => void copyVendorLink(vendor.id, vendorUrl)}
                          className="h-[44px] rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-4 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--mist)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
                        >
                          {copiedVendorId === vendor.id ? "Copied" : "Copy"}
                        </button>
                        <a
                          href={whatsappHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-[44px] items-center rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-4 text-[14px] font-medium text-[var(--brand)] hover:bg-[var(--mist)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
                        >
                          Share on WhatsApp
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="space-y-4">
              <h2 className="text-[18px] font-semibold">Activity</h2>
              <ul className="divide-y divide-[var(--line)] border-t border-b border-[var(--line)] text-[14px]">
                {detail.activity.map((entry) => (
                  <li key={entry.id} className="py-3">
                    <p className="text-[var(--ink)]">{entry.message}</p>
                    <p className="mt-0.5 text-[var(--muted)]">
                      {formatTimestampIst(entry.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        </>
      )}

      {showPublishConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="publish-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-5"
        >
          <div className="w-full max-w-[440px] rounded-[6px] border border-[var(--line)] bg-[var(--bg)] p-6 shadow-lg">
            <h2 id="publish-dialog-title" className="text-[18px] font-semibold">
              Publish this quote request?
            </h2>
            <p className="mt-2 text-[16px] text-[var(--soft)]">
              Once published, you can no longer edit this request. Private quote
              links will be created for {form.vendors.length}{" "}
              {form.vendors.length === 1 ? "vendor" : "vendors"}.
            </p>
            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowPublishConfirm(false)}
                disabled={publishing}
                className="h-[44px] rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-4 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--mist)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmPublish()}
                disabled={publishing}
                className="h-[44px] rounded-[6px] bg-[var(--brand)] px-4 text-[14px] font-medium text-white hover:opacity-95 disabled:opacity-60 focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
              >
                {publishing ? "Publishing..." : "Publish and create links"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showDeleteConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-5"
        >
          <div className="w-full max-w-[440px] rounded-[6px] border border-[var(--line)] bg-[var(--bg)] p-6 shadow-lg">
            <h2 id="delete-dialog-title" className="text-[18px] font-semibold">
              Delete &ldquo;{detail.title}&rdquo;?
            </h2>
            <p className="mt-2 text-[16px] text-[var(--soft)]">
              This permanently deletes this draft. This cannot be undone.
            </p>
            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                disabled={deleting}
                className="h-[44px] rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-4 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--mist)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                disabled={deleting}
                className="h-[44px] rounded-[6px] border border-[var(--error)] bg-[var(--bg)] px-4 text-[14px] font-medium text-[var(--error)] hover:bg-[var(--mist)] disabled:opacity-60 focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
              >
                {deleting ? "Deleting..." : "Delete draft"}
              </button>
            </div>
          </div>
        </div>
      )}
      {choosingQuote && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="choose-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-5"
        >
          <div className="w-full max-w-[440px] rounded-[6px] border border-[var(--line)] bg-[var(--bg)] p-6 shadow-lg">
            <h2 id="choose-dialog-title" className="text-[18px] font-semibold">
              Choose {choosingQuote.vendorName}?
            </h2>
            <p className="mt-2 text-[16px] text-[var(--soft)]">
              This records your decision and closes the request. It does not
              place an order or make a payment.
            </p>
            {(() => {
              const unrepliedCount = detail.vendors.filter(
                (v) => v.repliedAt === null,
              ).length;
              const warnings: string[] = [];
              if (unrepliedCount > 0) {
                warnings.push(
                  `${unrepliedCount} invited ${unrepliedCount === 1 ? "vendor has" : "vendors have"} not replied yet.`,
                );
              }
              if (!choosingQuote.isComplete) {
                warnings.push(
                  `This quote is incomplete (${choosingQuote.completenessLabel}).`,
                );
              }
              if (warnings.length === 0) return null;
              return (
                <div className="mt-3 rounded-[6px] bg-[var(--wait-tint)] px-3.5 py-2.5 text-[14px] text-[var(--wait-text)]">
                  <ul className="list-disc pl-4">
                    {warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </div>
              );
            })()}
            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={() => setChoosingQuote(null)}
                disabled={choosing}
                className="h-[44px] rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-4 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--mist)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmChooseVendor()}
                disabled={choosing}
                className="h-[44px] rounded-[6px] bg-[var(--brand)] px-4 text-[14px] font-medium text-white hover:opacity-95 disabled:opacity-60 focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
              >
                {choosing ? "Saving..." : "Choose this vendor"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
