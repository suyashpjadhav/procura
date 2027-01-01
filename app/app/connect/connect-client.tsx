"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatTimestampIst } from "@/lib/format";
import { createApiKeyAction, revokeApiKeyAction } from "./actions";

export interface ApiKeyItem {
  id: string;
  name: string;
  lastFour: string;
  createdAt: string;
}

const SAMPLE_PROMPTS = [
  "Create a quote request in Procura for 20 laptops and 20 monitors delivered to our Bengaluru office by 15 January, with quotes due by 10 January.",
  "Compare the quotes for our Pune office equipment request and save a recommendation.",
] as const;

export function ConnectClient({
  mcpUrl,
  initialKeys,
}: {
  mcpUrl: string;
  initialKeys: ApiKeyItem[];
}) {
  const router = useRouter();
  const [prevInitialKeys, setPrevInitialKeys] = useState(initialKeys);
  const [keys, setKeys] = useState<ApiKeyItem[]>(initialKeys);

  if (initialKeys !== prevInitialKeys) {
    setPrevInitialKeys(initialKeys);
    setKeys(initialKeys);
  }

  const [keyName, setKeyName] = useState("");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [newKey, setNewKey] = useState<{
    id: string;
    name: string;
    key: string;
  } | null>(null);

  const [confirmRevoke, setConfirmRevoke] = useState<ApiKeyItem | null>(null);
  const [revoking, setRevoking] = useState(false);
  const [revokeError, setRevokeError] = useState<string | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function copyText(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 2000);
    } catch {
      // Clipboard may be unavailable in restricted contexts.
    }
  }

  async function handleCreateKey(e: React.FormEvent) {
    e.preventDefault();
    setCreateError(null);

    if (!keyName.trim()) {
      setCreateError("Enter a name for this key.");
      return;
    }

    setCreating(true);
    try {
      const result = await createApiKeyAction({ name: keyName });
      if (!result.ok) {
        setCreateError(result.error);
        return;
      }

      setNewKey({
        id: result.apiKey.id,
        name: result.apiKey.name,
        key: result.apiKey.key,
      });
      setKeys((prev) => [
        {
          id: result.apiKey.id,
          name: result.apiKey.name,
          lastFour: result.apiKey.lastFour,
          createdAt: result.apiKey.createdAt,
        },
        ...prev,
      ]);
      setKeyName("");
      router.refresh();
    } catch {
      setCreateError("Could not create the API key. Try again.");
    } finally {
      setCreating(false);
    }
  }

  async function handleRevokeConfirm() {
    if (!confirmRevoke) return;
    setRevoking(true);
    setRevokeError(null);

    try {
      const result = await revokeApiKeyAction({ keyId: confirmRevoke.id });
      if (!result.ok) {
        setRevokeError(result.error);
        return;
      }
      const revokedId = confirmRevoke.id;
      setKeys((prev) => prev.filter((k) => k.id !== revokedId));
      setNewKey((prev) => (prev?.id === revokedId ? null : prev));
      setConfirmRevoke(null);
      router.refresh();
    } catch {
      setRevokeError("Could not revoke the key. Try again.");
    } finally {
      setRevoking(false);
    }
  }

  return (
    <div className="space-y-10">
      <header className="border-b border-[var(--line)] pb-6">
        <h1 className="text-[32px] font-semibold leading-tight tracking-tight">
          Connect Claude
        </h1>
        <p className="mt-2 text-[16px] text-[var(--soft)]">
          Add Procura as a custom connector in Claude so Claude can create
          drafts and compare quotes for you.
        </p>
      </header>

      <section className="space-y-3">
        <h2 className="text-[18px] font-semibold">MCP address</h2>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <label htmlFor="mcp-url" className="sr-only">
            MCP address
          </label>
          <input
            id="mcp-url"
            type="text"
            readOnly
            value={mcpUrl}
            className="h-[44px] w-full flex-1 rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-3 font-mono text-[14px] text-[var(--ink)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
          />
          <button
            type="button"
            onClick={() => void copyText("mcp-url", mcpUrl)}
            className="h-[44px] shrink-0 rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-4 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--mist)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
          >
            {copiedId === "mcp-url" ? "Copied" : "Copy"}
          </button>
        </div>
      </section>

      <section className="space-y-5 border-t border-[var(--line)] pt-8">
        <div>
          <h2 className="text-[18px] font-semibold">API keys</h2>
          <p className="mt-1 text-[14px] text-[var(--soft)]">
            Create a key to paste into Claude. Each key is shown once when
            created.
          </p>
        </div>

        <form
          onSubmit={handleCreateKey}
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
        >
          <div className="flex-1">
            <label
              htmlFor="api-key-name"
              className="mb-1.5 block text-[14px] font-medium text-[var(--ink)]"
            >
              Key name
            </label>
            <input
              id="api-key-name"
              type="text"
              maxLength={100}
              placeholder="e.g. Claude web"
              value={keyName}
              onChange={(e) => {
                setKeyName(e.target.value);
                setCreateError(null);
              }}
              className="h-[44px] w-full rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-3 text-[16px] text-[var(--ink)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
            />
          </div>
          <button
            type="submit"
            disabled={creating}
            className="h-[44px] shrink-0 rounded-[6px] bg-[var(--brand)] px-5 text-[16px] font-medium text-white hover:opacity-95 disabled:opacity-60 focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
          >
            {creating ? "Creating..." : "Create API key"}
          </button>
        </form>

        {createError && (
          <p
            role="alert"
            className="text-[14px] font-medium text-[var(--error)]"
          >
            {createError}
          </p>
        )}

        {newKey && (
          <div
            role="status"
            className="space-y-3 rounded-[6px] border border-[var(--line)] bg-[var(--mist)] p-4"
          >
            <p className="text-[14px] font-medium text-[var(--ink)]">
              New key for {newKey.name}. Copy it now — you will not be able to
              see it again.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                type="text"
                readOnly
                aria-label="New API key"
                value={newKey.key}
                className="h-[44px] w-full flex-1 rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-3 font-mono text-[14px] text-[var(--ink)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
              />
              <button
                type="button"
                onClick={() => void copyText("new-key", newKey.key)}
                className="h-[44px] shrink-0 rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-4 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--mist)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
              >
                {copiedId === "new-key" ? "Copied" : "Copy"}
              </button>
            </div>
          </div>
        )}

        {keys.length === 0 ? (
          <p className="border-t border-b border-[var(--line)] py-4 text-[14px] text-[var(--muted)]">
            No active API keys yet.
          </p>
        ) : (
          <div className="divide-y divide-[var(--line)] border-t border-b border-[var(--line)]">
            {keys.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3.5"
              >
                <div>
                  <p className="text-[16px] font-medium text-[var(--ink)]">
                    {item.name}
                  </p>
                  <p className="mt-0.5 text-[14px] tabular-nums text-[var(--muted)]">
                    Ends in {item.lastFour} · Created{" "}
                    {formatTimestampIst(item.createdAt)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmRevoke(item);
                    setRevokeError(null);
                  }}
                  className="h-[44px] rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-4 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--mist)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
                >
                  Revoke
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-4 border-t border-[var(--line)] pt-8">
        <h2 className="text-[18px] font-semibold">How to connect</h2>
        <ol className="list-decimal space-y-2.5 pl-5 text-[16px] text-[var(--ink)]">
          <li>
            Open{" "}
            <a
              href="https://claude.ai/plugins"
              target="_blank"
              rel="noreferrer"
              className="font-medium text-[var(--brand)] underline underline-offset-2 focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
            >
              claude.ai/plugins
            </a>
          </li>
          <li>
            Click <strong>Add</strong>, then <strong>Add custom connector</strong>
          </li>
          <li>
            Paste the MCP address above and click <strong>Continue</strong>
          </li>
          <li>
            Name it <strong>Procura</strong>
          </li>
          <li>
            Choose <strong>API key</strong>, paste the key you created, and keep{" "}
            <strong>Authorization: Bearer</strong>
          </li>
          <li>
            Click <strong>Add</strong>
          </li>
        </ol>
      </section>

      <section className="space-y-4 border-t border-[var(--line)] pt-8">
        <h2 className="text-[18px] font-semibold">Try these in Claude</h2>
        <div className="space-y-3">
          {SAMPLE_PROMPTS.map((prompt, idx) => {
            const copyKey = `prompt-${idx}`;
            return (
              <div
                key={copyKey}
                className="flex flex-col gap-3 rounded-[6px] border border-[var(--line)] bg-[var(--mist)] p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <p className="text-[14px] leading-relaxed text-[var(--ink)]">
                  &ldquo;{prompt}&rdquo;
                </p>
                <button
                  type="button"
                  onClick={() => void copyText(copyKey, prompt)}
                  className="h-[44px] shrink-0 self-start rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-4 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--mist)] sm:self-center focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
                >
                  {copiedId === copyKey ? "Copied" : "Copy"}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {confirmRevoke && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="revoke-dialog-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
        >
          <div className="w-full max-w-[420px] rounded-[6px] border border-[var(--line)] bg-[var(--bg)] p-6 shadow-lg">
            <h2
              id="revoke-dialog-title"
              className="text-[18px] font-semibold text-[var(--ink)]"
            >
              Revoke &ldquo;{confirmRevoke.name}&rdquo;?
            </h2>
            <p className="mt-2 text-[14px] text-[var(--soft)]">
              Any Claude connection using this key (ending in{" "}
              {confirmRevoke.lastFour}) will stop working immediately.
            </p>
            {revokeError && (
              <p
                role="alert"
                className="mt-3 text-[14px] font-medium text-[var(--error)]"
              >
                {revokeError}
              </p>
            )}
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                disabled={revoking}
                onClick={() => setConfirmRevoke(null)}
                className="h-[44px] rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-4 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--mist)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={revoking}
                onClick={() => void handleRevokeConfirm()}
                className="h-[44px] rounded-[6px] bg-[var(--error)] px-4 text-[14px] font-medium text-white hover:opacity-95 disabled:opacity-60 focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
              >
                {revoking ? "Revoking..." : "Revoke key"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
