import React, { useEffect, useState } from "react";
import { X } from "lucide-react";
import { cx } from "../../styles/theme";

export function AdminActionModal({
  open,
  title,
  description,
  confirmLabel = "Confirmer",
  tone = "primary",
  requireReason = true,
  reasonLabel = "Motif de la décision (enregistré dans le journal d'audit)",
  reasonPlaceholder = "Précisez la raison de cette action…",
  defaultReason = "",
  busy = false,
  onClose,
  onConfirm,
  t,
}) {
  const [reason, setReason] = useState(defaultReason);
  const [localError, setLocalError] = useState(null);

  useEffect(() => {
    if (open) {
      setReason(defaultReason);
      setLocalError(null);
    }
  }, [open, defaultReason]);

  useEffect(() => {
    if (!open) return undefined;
    function onKey(e) {
      if (e.key === "Escape" && !busy) onClose?.();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  function handleSubmit(e) {
    e.preventDefault();
    const trimmed = reason.trim();
    if (requireReason && trimmed.length < 3) {
      setLocalError("Veuillez saisir un motif d'au moins 3 caractères.");
      return;
    }
    setLocalError(null);
    onConfirm(trimmed);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-modal-title"
    >
      <div className={cx("w-full max-w-md rounded-2xl border p-6 shadow-xl", t.cardBorder, t.cardBg)}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 id="admin-modal-title" className={cx("text-base font-semibold", t.textPrimary)}>
              {title}
            </h3>
            {description && <p className={cx("mt-1 text-sm", t.textMuted)}>{description}</p>}
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Fermer"
            className={cx("rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800", t.textMuted)}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-xs font-medium">
            <span className={t.textPrimary}>{reasonLabel}</span>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={reasonPlaceholder}
              maxLength={600}
              className={cx("rounded-xl border px-3 py-2 text-sm outline-none focus:border-indigo-500", t.inputBg, t.border, t.textPrimary)}
            />
          </label>

          {localError && <p className="text-xs font-medium text-rose-600">{localError}</p>}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className={cx("rounded-lg border px-4 py-2 text-sm font-medium", t.border, t.textPrimary)}
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={busy}
              className={cx(
                "rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60",
                tone === "danger" ? "bg-rose-600 hover:bg-rose-700" : "bg-indigo-600 hover:bg-indigo-700"
              )}
            >
              {busy ? "Traitement…" : confirmLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
