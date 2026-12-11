import React, { useState } from "react";
import { Ban, CheckCircle2, Download, Eye, RotateCcw, ShieldAlert, Trash2, XCircle } from "lucide-react";
import { cx } from "../../styles/theme";
import { safeHref } from "./api";

const REPORT_REASONS = {
  counterfeit_product: "Produit contrefait",
  misleading_description: "Description trompeuse",
  misleading_photos: "Photos trompeuses",
  prohibited_product: "Produit interdit",
  scam_suspected: "Suspicion d'arnaque",
  misleading_pricing: "Prix trompeur",
  duplicate_or_spam: "Doublon ou spam",
  other: "Autre motif",
};

const DISPUTE_STATUS_LABELS = {
  open: "Ouvert",
  waiting_seller: "Attente vendeur",
  waiting_buyer: "Attente acheteur",
  under_review: "En examen",
  resolved: "Résolu",
  rejected: "Rejeté",
  closed: "Clôturé",
};

const MESSAGE_REPORT_REASONS = {
  threat: "Menace",
  inappropriate: "Propos inapproprié",
  harassment: "Harcèlement",
  fraud: "Fraude / arnaque",
  scam_suspected: "Tentative d'arnaque",
  spam: "Spam",
  other: "Autre motif",
};

const MESSAGE_REPORT_STATUS_LABELS = {
  new: "Nouveau",
  under_review: "En examen",
  valid: "Fondé",
  rejected: "Rejeté",
  closed: "Clôturé",
};

const VERIFICATION_STATUS_LABELS = {
  pending: "En attente",
  under_review: "En examen",
  needs_more_info: "Complément requis",
  approved: "Approuvée",
  rejected: "Refusée",
  expired: "Expirée",
  cancelled: "Annulée",
  draft: "Brouillon",
};

const REVIEWABLE_REQUEST_STATUSES = new Set(["pending", "under_review", "needs_more_info"]);

function StatusText({ tone, label }) {
  const color =
    tone === "success"
      ? "text-emerald-600"
      : tone === "danger"
      ? "text-rose-600"
      : "text-amber-600";
  return <span className={cx("text-xs font-semibold whitespace-nowrap", color)}>{label}</span>;
}

export function AdminModerationSection({
  mode = "moderation",
  reports,
  disputes,
  messageReports,
  verificationRequests,
  actionBusy,
  downloadBusy,
  onReportDecision,
  onDisputeReview,
  onMessageReportReview,
  onToggleSuspension,
  onVerificationReview,
  onDownloadDocument,
  t,
}) {
  const [subTab, setSubTab] = useState("reports");
  const [requestFilter, setRequestFilter] = useState("active");
  const [requestDecisions, setRequestDecisions] = useState({});
  const [disputeRefunds, setDisputeRefunds] = useState({});
  const [localError, setLocalError] = useState(null);

  const visibleVerificationRequests =
    requestFilter === "active"
      ? verificationRequests.filter((r) => REVIEWABLE_REQUEST_STATUSES.has(r.status))
      : verificationRequests;

  if (mode === "verifications") {
    return (
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className={cx("text-base font-semibold", t.textPrimary)}>Vérifications KYC & Commerçants</h2>
            <p className={cx("text-xs", t.textMuted)}>
              Vérifiez les pièces justificatives avant d'accorder un badge de confiance.
            </p>
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/70">
            {[
              { id: "active", label: "À examiner" },
              { id: "all", label: "Toutes" },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRequestFilter(opt.id)}
                className={cx(
                  "rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition",
                  requestFilter === opt.id ? cx(t.cardBg, t.textPrimary, "shadow-xs") : t.textMuted
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {visibleVerificationRequests.length === 0 ? (
          <div className={cx("rounded-xl border p-8 text-center text-sm", t.cardBorder, t.cardBg, t.textMuted)}>
            Aucune demande de vérification dans cette file.
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {visibleVerificationRequests.map((reqItem) => {
              const decision = requestDecisions[reqItem.id] || "approve";
              const isReviewable = REVIEWABLE_REQUEST_STATUSES.has(reqItem.status);
              const tone =
                reqItem.status === "approved"
                  ? "success"
                  : reqItem.status === "rejected"
                  ? "danger"
                  : "warning";

              return (
                <article key={reqItem.id} className={cx("rounded-xl border p-5", t.cardBorder, t.cardBg)}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className={cx("text-sm font-semibold", t.textPrimary)}>
                        {reqItem.user_display_name} · {reqItem.target_level_display}
                      </h3>
                      <p className={cx("mt-0.5 text-xs", t.textMuted)}>
                        {reqItem.verification_type_display} ·{" "}
                        <span className="font-mono tabular-nums">
                          {reqItem.submitted_at
                            ? new Date(reqItem.submitted_at).toLocaleString("fr-FR")
                            : "Brouillon"}
                        </span>
                      </p>
                    </div>
                    <StatusText tone={tone} label={VERIFICATION_STATUS_LABELS[reqItem.status] || reqItem.status} />
                  </div>

                  {reqItem.description && (
                    <p className={cx("mt-3 whitespace-pre-wrap text-sm", t.textMuted)}>{reqItem.description}</p>
                  )}

                  <div className={cx("mt-4 flex flex-wrap gap-2 border-t pt-3", t.border)}>
                    {(reqItem.documents || []).map((doc) => (
                      <div
                        key={doc.id}
                        className={cx("flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs", t.border)}
                      >
                        <span>
                          {doc.document_type} · <span className="font-mono tabular-nums">{doc.file_size_mb} Mo</span>
                        </span>
                        {doc.download_url && (
                          <button
                            type="button"
                            onClick={() => onDownloadDocument(doc)}
                            disabled={downloadBusy === doc.id}
                            className="inline-flex items-center gap-1 font-semibold text-indigo-600 hover:underline disabled:opacity-50"
                          >
                            <Download className="h-3.5 w-3.5" />
                            Télécharger
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  {isReviewable ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const message = String(new FormData(e.currentTarget).get("message") || "").trim();
                        onVerificationReview(reqItem, decision, message);
                      }}
                      className={cx("mt-4 grid gap-3 border-t pt-4 sm:grid-cols-3", t.border)}
                    >
                      <label className="flex flex-col gap-1 text-xs font-medium">
                        <span className={t.textPrimary}>Décision</span>
                        <select
                          value={decision}
                          onChange={(e) =>
                            setRequestDecisions((curr) => ({ ...curr, [reqItem.id]: e.target.value }))
                          }
                          className={cx("rounded-lg border px-3 py-2 text-sm", t.inputBg, t.border, t.textPrimary)}
                        >
                          <option value="approve">Approuver et certifier</option>
                          <option value="request_more_info">Demander un complément</option>
                          <option value="reject">Refuser la demande</option>
                        </select>
                      </label>
                      <label className="flex flex-col gap-1 text-xs font-medium sm:col-span-2">
                        <span className={t.textPrimary}>
                          {decision === "reject"
                            ? "Motif du refus (min. 3 car.)"
                            : decision === "request_more_info"
                            ? "Pièces ou précisions demandées"
                            : "Note interne (facultatif)"}
                        </span>
                        <input
                          name="message"
                          required={decision !== "approve"}
                          minLength={decision !== "approve" ? 3 : undefined}
                          defaultValue={reqItem.seller_message || reqItem.rejection_reason || ""}
                          placeholder="Précisez la décision…"
                          className={cx("rounded-lg border px-3 py-2 text-sm", t.inputBg, t.border, t.textPrimary)}
                        />
                      </label>
                      <div className="sm:col-span-3 flex justify-end">
                        <button
                          type="submit"
                          disabled={actionBusy}
                          className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 whitespace-nowrap"
                        >
                          Valider la vérification
                        </button>
                      </div>
                    </form>
                  ) : (
                    <p className={cx("mt-3 text-xs", t.textMuted)}>
                      Dossier clôturé{reqItem.reviewed_by ? ` par @${reqItem.reviewed_by}` : ""}.
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  const tabs = [
    { id: "reports", label: `Annonces (${reports.length})` },
    { id: "disputes", label: `Litiges (${disputes.length})` },
    { id: "messages", label: `Messages (${messageReports.length})` },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/70">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={cx(
                "rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition",
                subTab === tab.id ? cx(t.cardBg, t.textPrimary, "shadow-xs") : t.textMuted
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
        {localError && <p className="text-xs font-medium text-rose-600">{localError}</p>}
      </div>

      {subTab === "reports" && (
        reports.length === 0 ? (
          <div className={cx("rounded-xl border p-8 text-center text-sm", t.cardBorder, t.cardBg, t.textMuted)}>
            Aucun signalement d'annonce à traiter.
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {reports.map((report) => {
              const tone = report.status === "valid" ? "success" : report.status === "rejected" ? "danger" : "warning";
              return (
                <article key={report.id} className={cx("rounded-xl border p-5", t.cardBorder, t.cardBg)}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className={cx("text-sm font-semibold", t.textPrimary)}>{report.product_id || report.product}</h3>
                      <p className={cx("mt-0.5 text-xs", t.textMuted)}>
                        Signalé par @{report.reporter_username} · {REPORT_REASONS[report.reason] || report.reason} ·{" "}
                        <span className="font-mono tabular-nums">
                          {new Date(report.created_at).toLocaleString("fr-FR")}
                        </span>
                      </p>
                    </div>
                    <StatusText tone={tone} label={report.status_display || report.status} />
                  </div>

                  {report.description && (
                    <p className={cx("mt-3 text-sm", t.textMuted)}>{report.description}</p>
                  )}

                  <div className={cx("mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-3", t.border)}>
                    <div className="flex items-center gap-3 text-xs">
                      <span className={t.textMuted}>Vendeur · @{report.seller_username}</span>
                      {report.seller && (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() => onToggleSuspension(report.seller, report.seller_username, report.seller_is_suspended)}
                          className={cx(
                            "inline-flex items-center gap-1 font-semibold hover:underline disabled:opacity-50",
                            report.seller_is_suspended ? "text-emerald-600" : "text-rose-600"
                          )}
                        >
                          {report.seller_is_suspended ? <RotateCcw className="h-3.5 w-3.5" /> : <Ban className="h-3.5 w-3.5" />}
                          {report.seller_is_suspended ? "Réactiver vendeur" : "Suspendre vendeur"}
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => onReportDecision(report.id, "under_review", "Examen approfondi ouvert")}
                        className={cx("inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium", t.border, t.textPrimary)}
                      >
                        <Eye className="h-3.5 w-3.5" /> Examiner
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => onReportDecision(report.id, "reject", "Signalement non fondé après vérification")}
                        className={cx("inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium text-rose-600", t.border)}
                      >
                        <XCircle className="h-3.5 w-3.5" /> Rejeter
                      </button>
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => onReportDecision(report.id, "valid", "Signalement validé — annonce suspendue")}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Valider & Suspendre
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )
      )}

      {subTab === "disputes" && (
        disputes.length === 0 ? (
          <div className={cx("rounded-xl border p-8 text-center text-sm", t.cardBorder, t.cardBg, t.textMuted)}>
            Aucun litige commande enregistré.
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {disputes.map((dispute) => {
              const refundCfg = disputeRefunds[dispute.id] || { action: "none", amount: "" };
              const tone = dispute.status === "resolved" ? "success" : dispute.status === "rejected" ? "danger" : "warning";
              return (
                <article key={dispute.id} className={cx("rounded-xl border p-5", t.cardBorder, t.cardBg)}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className={cx("text-sm font-semibold", t.textPrimary)}>
                        Commande <span className="font-mono">#{String(dispute.order).slice(0, 8)}</span> · {dispute.reason}
                      </h3>
                      <p className={cx("mt-0.5 text-xs", t.textMuted)}>
                        Acheteur @{dispute.raised_by_username} vs Vendeur @{dispute.seller_username} ·{" "}
                        <span className="font-mono tabular-nums">
                          {new Date(dispute.created_at).toLocaleString("fr-FR")}
                        </span>
                      </p>
                    </div>
                    <StatusText tone={tone} label={DISPUTE_STATUS_LABELS[dispute.status] || dispute.status} />
                  </div>

                  <p className={cx("mt-3 text-sm", t.textMuted)}>{dispute.description || "Aucune description."}</p>

                  {Array.isArray(dispute.evidence_view) && dispute.evidence_view.length > 0 && (
                    <div className={cx("mt-3 rounded-lg border p-3 text-xs", t.border, t.textMuted)}>
                      <p className={cx("mb-1 font-semibold", t.textPrimary)}>Pièces & preuves transmises</p>
                      {dispute.evidence_view.map((item, idx) => {
                        const url = safeHref(item.source || item.message);
                        return (
                          <div key={`${dispute.id}-ev-${idx}`} className="truncate">
                            {url ? (
                              <a href={url} target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline">
                                {item.message || url}
                              </a>
                            ) : (
                              <span>{item.message || "Pièce jointe"}</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className={cx("mt-3 flex flex-wrap gap-4 text-xs", t.textMuted)}>
                    {dispute.raised_by && (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => onToggleSuspension(dispute.raised_by, dispute.raised_by_username, dispute.raised_by_is_suspended)}
                        className={cx("font-semibold hover:underline", dispute.raised_by_is_suspended ? "text-emerald-600" : "text-rose-600")}
                      >
                        {dispute.raised_by_is_suspended ? `Réactiver @${dispute.raised_by_username}` : `Suspendre @${dispute.raised_by_username}`}
                      </button>
                    )}
                    {dispute.seller && (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => onToggleSuspension(dispute.seller, dispute.seller_username, dispute.seller_is_suspended)}
                        className={cx("font-semibold hover:underline", dispute.seller_is_suspended ? "text-emerald-600" : "text-rose-600")}
                      >
                        {dispute.seller_is_suspended ? `Réactiver @${dispute.seller_username}` : `Suspendre @${dispute.seller_username}`}
                      </button>
                    )}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const fd = new FormData(e.currentTarget);
                      const status = String(fd.get("status") || dispute.status);
                      const resolution = String(fd.get("resolution") || "").trim();
                      if (["resolved", "rejected", "closed"].includes(status) && resolution.length < 3) {
                        setLocalError("Précisez la résolution (min. 3 caractères) pour clôturer le litige.");
                        return;
                      }
                      setLocalError(null);
                      onDisputeReview(dispute.id, {
                        status,
                        resolution,
                        refund_action: refundCfg.action,
                        refund_amount: refundCfg.action === "partial" ? refundCfg.amount : undefined,
                      });
                    }}
                    className={cx("mt-4 grid gap-3 border-t pt-4 sm:grid-cols-2", t.border)}
                  >
                    <label className="flex flex-col gap-1 text-xs font-medium">
                      <span className={t.textPrimary}>Statut de décision</span>
                      <select
                        name="status"
                        defaultValue={dispute.status}
                        className={cx("rounded-lg border px-3 py-2 text-sm", t.inputBg, t.border, t.textPrimary)}
                      >
                        {Object.entries(DISPUTE_STATUS_LABELS).map(([val, lbl]) => (
                          <option key={val} value={val}>{lbl}</option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-xs font-medium">
                      <span className={t.textPrimary}>Remboursement</span>
                      <select
                        value={refundCfg.action}
                        onChange={(e) =>
                          setDisputeRefunds((curr) => ({
                            ...curr,
                            [dispute.id]: { ...refundCfg, action: e.target.value },
                          }))
                        }
                        className={cx("rounded-lg border px-3 py-2 text-sm", t.inputBg, t.border, t.textPrimary)}
                      >
                        <option value="none">Aucun remboursement</option>
                        <option value="full">Remboursement intégral</option>
                        <option value="partial">Remboursement partiel</option>
                      </select>
                    </label>
                    {refundCfg.action === "partial" && (
                      <label className="flex flex-col gap-1 text-xs font-medium sm:col-span-2">
                        <span className={t.textPrimary}>Montant du remboursement ({dispute.order_currency || "USD"})</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          required
                          value={refundCfg.amount}
                          onChange={(e) =>
                            setDisputeRefunds((curr) => ({
                              ...curr,
                              [dispute.id]: { ...refundCfg, amount: e.target.value },
                            }))
                          }
                          className={cx("rounded-lg border px-3 py-2 text-sm font-mono tabular-nums", t.inputBg, t.border, t.textPrimary)}
                        />
                      </label>
                    )}
                    <label className="flex flex-col gap-1 text-xs font-medium sm:col-span-2">
                      <span className={t.textPrimary}>Résolution communiquée aux parties</span>
                      <textarea
                        name="resolution"
                        rows={2}
                        defaultValue={dispute.resolution || dispute.review_notes || ""}
                        maxLength={4000}
                        className={cx("rounded-lg border px-3 py-2 text-sm", t.inputBg, t.border, t.textPrimary)}
                      />
                    </label>
                    <div className="sm:col-span-2 flex justify-end">
                      <button
                        type="submit"
                        disabled={actionBusy}
                        className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                      >
                        Enregistrer l'arbitrage
                      </button>
                    </div>
                  </form>
                </article>
              );
            })}
          </div>
        )
      )}

      {subTab === "messages" && (
        messageReports.length === 0 ? (
          <div className={cx("rounded-xl border p-8 text-center text-sm", t.cardBorder, t.cardBg, t.textMuted)}>
            Aucun message signalé.
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {messageReports.map((report) => {
              const safeImg = safeHref(report.message_data?.image_url);
              const safeVoice = safeHref(report.message_data?.voice_url);
              const tone = report.status === "valid" ? "success" : report.status === "rejected" ? "danger" : "warning";
              return (
                <article key={report.id} className={cx("rounded-xl border p-5", t.cardBorder, t.cardBg)}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className={cx("text-sm font-semibold", t.textPrimary)}>
                        @{report.reported_username} · {MESSAGE_REPORT_REASONS[report.reason] || report.reason}
                      </h3>
                      <p className={cx("mt-0.5 text-xs", t.textMuted)}>
                        Signalé par @{report.reporter_username} ·{" "}
                        <span className="font-mono tabular-nums">
                          {new Date(report.created_at).toLocaleString("fr-FR")}
                        </span>
                      </p>
                    </div>
                    <StatusText tone={tone} label={MESSAGE_REPORT_STATUS_LABELS[report.status] || report.status} />
                  </div>

                  <div className={cx("mt-3 rounded-lg border p-3 text-sm", t.border, t.textPrimary)}>
                    {report.message_data?.content || "Contenu multimédia sans texte."}
                  </div>

                  {safeImg && (
                    <a href={safeImg} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs font-semibold text-indigo-600 hover:underline">
                      Ouvrir la pièce jointe image
                    </a>
                  )}
                  {safeVoice && <audio controls preload="none" src={safeVoice} className="mt-2 block max-w-full" />}

                  <div className={cx("mt-3 flex flex-wrap items-center gap-3 text-xs", t.textMuted)}>
                    {report.reported_user_id && (
                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() => onToggleSuspension(report.reported_user_id, report.reported_username, report.reported_user_is_suspended)}
                        className={cx("inline-flex items-center gap-1 font-semibold hover:underline", report.reported_user_is_suspended ? "text-emerald-600" : "text-rose-600")}
                      >
                        <ShieldAlert className="h-3.5 w-3.5" />
                        {report.reported_user_is_suspended ? `Réactiver @${report.reported_username}` : `Suspendre @${report.reported_username}`}
                      </button>
                    )}
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const fd = new FormData(e.currentTarget);
                      onMessageReportReview(report.id, {
                        status: String(fd.get("status") || report.status),
                        review_notes: String(fd.get("review_notes") || ""),
                        delete_message: fd.get("delete_message") === "on",
                      });
                    }}
                    className={cx("mt-4 grid gap-3 border-t pt-4 sm:grid-cols-2", t.border)}
                  >
                    <label className="flex flex-col gap-1 text-xs font-medium">
                      <span className={t.textPrimary}>Décision</span>
                      <select name="status" defaultValue={report.status} className={cx("rounded-lg border px-3 py-2 text-sm", t.inputBg, t.border, t.textPrimary)}>
                        {Object.entries(MESSAGE_REPORT_STATUS_LABELS).map(([val, lbl]) => (
                          <option key={val} value={val}>{lbl}</option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-xs font-medium">
                      <span className={t.textPrimary}>Note interne</span>
                      <input name="review_notes" defaultValue={report.review_notes || ""} className={cx("rounded-lg border px-3 py-2 text-sm", t.inputBg, t.border, t.textPrimary)} />
                    </label>
                    <label className="flex items-center gap-2 text-xs font-medium sm:col-span-2">
                      <input type="checkbox" name="delete_message" className="rounded border-slate-300" />
                      <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                      <span className={t.textPrimary}>Masquer ce message pour tous les participants</span>
                    </label>
                    <div className="sm:col-span-2 flex justify-end">
                      <button type="submit" disabled={actionBusy} className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60">
                        Enregistrer la décision
                      </button>
                    </div>
                  </form>
                </article>
              );
            })}
          </div>
        )
      )}
    </div>
  );
}
