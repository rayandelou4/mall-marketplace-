import React from "react";
import { ArrowUpRight } from "lucide-react";
import { formatPrice } from "../../lib/format";
import { cx } from "../../styles/theme";

const ORDER_STATUS_LABELS = {
  pending: "En attente",
  paid: "Payées",
  shipped: "Expédiées",
  delivered: "Livrées",
  cancelled: "Annulées",
  disputed: "En litige",
  refunded: "Remboursées",
};

const ACTION_LABELS = {
  user_suspend: "Suspension compte",
  user_unsuspend: "Réactivation compte",
  user_promote_staff: "Promotion admin",
  user_demote_staff: "Révocation admin",
  user_revoke_sessions: "Révocation sessions",
  product_approve: "Annonce approuvée",
  product_reject: "Annonce refusée",
  product_suspend: "Annonce suspendue",
  product_unsuspend: "Annonce rétablie",
  category_create: "Catégorie créée",
  category_update: "Catégorie modifiée",
  category_delete: "Catégorie supprimée",
  order_mark_paid: "Commande marquée payée",
  order_mark_shipped: "Commande expédiée",
  order_mark_delivered: "Commande livrée",
  order_cancel: "Commande annulée",
  order_refund: "Commande remboursée",
  platform_settings_update: "Règles mises à jour",
  product_report_valid: "Signalement validé",
  product_report_rejected: "Signalement rejeté",
  product_report_under_review: "Signalement en examen",
  dispute_review: "Décision litige",
  message_report_review: "Message modéré",
  verification_approve: "KYC approuvé",
  verification_reject: "KYC refusé",
  verification_request_more_info: "KYC complément demandé",
};

export function AdminOverviewSection({ overview, onNavigateSection, t }) {
  if (!overview) return null;

  const kpis = [
    {
      label: "Utilisateurs inscrits",
      value: overview.users.total,
      detail: `+${overview.users.new_last_7_days} sur 7 j · ${overview.users.staff_count} admin(s)`,
      target: "users",
    },
    {
      label: "Annonces actives",
      value: overview.products.active_listings,
      detail: `${overview.products.pending_moderation} en attente · ${overview.products.services_count} service(s)`,
      target: "products",
    },
    {
      label: "Commandes traitées",
      value: overview.orders.total,
      detail: `${overview.orders.recent_7_days} sur 7 j · ${overview.negotiations.open} négo(s) actives`,
      target: "orders",
    },
    {
      label: "Files prioritaires",
      value:
        overview.moderation.open_product_reports +
        overview.moderation.open_disputes +
        overview.moderation.open_message_reports +
        overview.verification.pending,
      detail: `${overview.moderation.high_risk_product_reports} alerte(s) risque élevé`,
      target: "moderation",
    },
  ];

  const priorityQueues = [
    {
      title: "Signalements d'annonces",
      count: overview.moderation.open_product_reports,
      note: `${overview.moderation.high_risk_product_reports} suspicion(s) arnaque/contrefaçon`,
      tab: "moderation",
    },
    {
      title: "Litiges commandes",
      count: overview.moderation.open_disputes,
      note: "Arbitrage et remboursements acheteurs",
      tab: "moderation",
    },
    {
      title: "Messages signalés",
      count: overview.moderation.open_message_reports,
      note: "Contrôle sécurité messagerie",
      tab: "moderation",
    },
    {
      title: "Vérifications vendeurs KYC",
      count: overview.verification.pending,
      note: "Justificatifs d'identité et commerce",
      tab: "verifications",
    },
  ];

  const gmvEntries = Object.entries(overview.revenue.gmv_by_currency || {});
  const commissionEntries = Object.entries(overview.revenue.commissions_by_currency || {});
  const statusEntries = Object.entries(overview.orders.by_status || {});

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => onNavigateSection(item.target)}
            className={cx(
              "flex flex-col justify-between rounded-xl border p-4 text-left transition hover:border-indigo-400",
              t.cardBorder,
              t.cardBg
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <span className={cx("text-xs font-medium", t.textMuted)}>{item.label}</span>
              <ArrowUpRight className={cx("h-3.5 w-3.5 shrink-0", t.textMuted)} />
            </div>
            <p className={cx("mt-2 font-mono text-2xl font-bold tabular-nums", t.textPrimary)}>
              {item.value}
            </p>
            <p className={cx("mt-1.5 text-xs", t.textMuted)}>{item.detail}</p>
          </button>
        ))}
      </div>

      <section className={cx("rounded-xl border", t.cardBorder, t.cardBg)}>
        <div className={cx("border-b px-5 py-3.5", t.border)}>
          <h2 className={cx("text-sm font-semibold", t.textPrimary)}>Files de modération et conformité</h2>
        </div>
        <div className="grid divide-y sm:grid-cols-2 sm:divide-x sm:divide-y-0 xl:grid-cols-4 border-slate-200 dark:border-slate-800">
          {priorityQueues.map((q) => (
            <button
              key={q.title}
              type="button"
              onClick={() => onNavigateSection(q.tab)}
              className={cx(
                "flex flex-col justify-between px-5 py-4 text-left transition hover:bg-slate-50/70 dark:hover:bg-slate-900/40",
                t.border
              )}
            >
              <span className={cx("text-xs font-medium", t.textMuted)}>{q.title}</span>
              <span
                className={cx(
                  "mt-2 font-mono text-xl font-bold tabular-nums",
                  q.count > 0 ? "text-amber-600" : t.textPrimary
                )}
              >
                {q.count}
              </span>
              <span className={cx("mt-1 text-xs", t.textMuted)}>{q.note}</span>
            </button>
          ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className={cx("rounded-xl border p-5", t.cardBorder, t.cardBg)}>
          <h2 className={cx("text-sm font-semibold", t.textPrimary)}>Volume d'affaires (GMV) & Commissions</h2>
          <p className={cx("mt-0.5 text-xs", t.textMuted)}>
            Taux de commission configuré :{" "}
            <span className="font-mono tabular-nums font-semibold">
              {overview.revenue.commission_rate_percent}%
            </span>
          </p>
          <div className={cx("mt-4 divide-y text-sm", t.border)}>
            {gmvEntries.length === 0 ? (
              <p className={cx("py-3 text-xs", t.textMuted)}>Aucune transaction comptabilisée pour le moment.</p>
            ) : (
              gmvEntries.map(([cur, total]) => (
                <div key={cur} className="flex items-center justify-between py-2.5">
                  <span className={t.textMuted}>GMV {cur}</span>
                  <span className={cx("font-mono font-semibold tabular-nums", t.textPrimary)}>
                    {formatPrice(total, cur)}
                  </span>
                </div>
              ))
            )}
            {commissionEntries.map(([cur, total]) => (
              <div key={`comm-${cur}`} className="flex items-center justify-between py-2.5">
                <span className={t.textMuted}>Commissions estimées ({cur})</span>
                <span className="font-mono font-semibold tabular-nums text-emerald-600">
                  {formatPrice(total, cur)}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className={cx("rounded-xl border p-5", t.cardBorder, t.cardBg)}>
          <h2 className={cx("text-sm font-semibold", t.textPrimary)}>Répartition des commandes</h2>
          <div className={cx("mt-4 divide-y text-sm", t.border)}>
            {statusEntries.length === 0 ? (
              <p className={cx("py-3 text-xs", t.textMuted)}>Aucune commande enregistrée.</p>
            ) : (
              statusEntries.map(([status, count]) => (
                <div key={status} className="flex items-center justify-between py-2.5">
                  <span className={t.textMuted}>{ORDER_STATUS_LABELS[status] || status}</span>
                  <span className={cx("font-mono font-semibold tabular-nums", t.textPrimary)}>{count}</span>
                </div>
              ))
            )}
          </div>
        </section>

        <section className={cx("rounded-xl border p-5", t.cardBorder, t.cardBg)}>
          <h2 className={cx("text-sm font-semibold", t.textPrimary)}>Catégories principales</h2>
          <div className={cx("mt-4 divide-y text-sm", t.border)}>
            {(overview.top_categories || []).slice(0, 6).map((cat) => (
              <div key={cat.category__name} className="flex items-center justify-between py-2.5">
                <span className={cx("truncate pr-3", t.textMuted)}>{cat.category__name}</span>
                <span className={cx("font-mono font-semibold tabular-nums", t.textPrimary)}>{cat.count}</span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className={cx("rounded-xl border", t.cardBorder, t.cardBg)}>
        <div className={cx("flex items-center justify-between border-b px-5 py-3.5", t.border)}>
          <h2 className={cx("text-sm font-semibold", t.textPrimary)}>Activité administrative récente</h2>
          <button
            type="button"
            onClick={() => onNavigateSection("governance")}
            className="text-xs font-semibold text-indigo-600 hover:underline whitespace-nowrap shrink-0"
          >
            Journal complet
          </button>
        </div>
        {(overview.recent_audits || []).length === 0 ? (
          <p className={cx("px-5 py-6 text-sm", t.textMuted)}>
            Aucune action enregistrée durant cette session. Toutes les décisions de modération apparaîtront ici.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className={cx("border-b text-xs", t.border, t.textMuted)}>
                  <th className="px-5 py-3 font-medium">Horodatage</th>
                  <th className="px-4 py-3 font-medium">Opérateur</th>
                  <th className="px-4 py-3 font-medium">Action</th>
                  <th className="px-4 py-3 font-medium">Cible</th>
                  <th className="px-5 py-3 font-medium">Motif</th>
                </tr>
              </thead>
              <tbody className={cx("divide-y", t.border)}>
                {overview.recent_audits.map((entry) => (
                  <tr key={entry.id}>
                    <td className={cx("whitespace-nowrap px-5 py-3 font-mono text-xs tabular-nums", t.textMuted)}>
                      {new Date(entry.created_at).toLocaleString("fr-FR")}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs font-medium">@{entry.actor_username}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs">
                      {ACTION_LABELS[entry.action] || entry.action}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium">{entry.target_label || entry.target_id}</td>
                    <td className={cx("px-5 py-3 text-xs", t.textMuted)}>{entry.reason || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
