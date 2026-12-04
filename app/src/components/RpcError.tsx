"use client";

import { useT } from "@/lib/i18n";

/**
 * A failed Fuji read: one plain sentence with the next step, a retry button, and the raw RPC error folded away
 * for anyone who wants it. Used by the audit, vault and sandbox pages.
 */
export function RpcError({ message, onRetry, className = "audit-status bad" }: { message: string; onRetry: () => void; className?: string }) {
  const t = useT();
  return (
    <div className={className} role="alert">
      <p>
        {t({
          tr: "Fuji test ağına şu an ulaşılamıyor. Birkaç saniye sonra tekrar dene; sorun sürerse sayfayı yenile.",
          en: "The Fuji testnet cannot be reached right now. Try again in a few seconds; if it persists, reload the page.",
        })}
      </p>
      <button className="btn ghost" type="button" onClick={onRetry}>
        {t({ tr: "Tekrar oku", en: "Read again" })}
      </button>
      {message && (
        <details className="rpc-detail">
          <summary>{t({ tr: "Teknik ayrıntı", en: "Technical detail" })}</summary>
          <code translate="no">{message.slice(0, 400)}</code>
        </details>
      )}
    </div>
  );
}
