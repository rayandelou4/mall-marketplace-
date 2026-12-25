import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Crown,
  History,
  Image as ImageIcon,
  RefreshCw,
  Save,
  ShieldCheck,
  Sliders,
  UserCheck,
  XCircle,
} from "lucide-react";
import {
  fetchAdminSubscriptionsOverview,
  manualActivateSubscription,
  runAdminSubscriptionLifecycle,
  updateAdminPaymentChannel,
  updateAdminSubscriptionAddon,
  updateAdminSubscriptionPlan,
  updateAdminSubscriptionPoster,
} from "../../features/subscriptions/api";
import { cx } from "../../styles/theme";

export function AdminSubscriptionsPanel({ t, onNotify }) {
  const [subTab, setSubTab] = useState("plans");
  const [channelFilter, setChannelFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [manualForm, setManualForm] = useState({
    user_identifier: "",
    plan_code: "plus",
    billing_cycle: "monthly",
    amount: "9.99",
    currency: "USD",
    reason: "",
  });

  const [posterForm, setPosterForm] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAdminSubscriptionsOverview(channelFilter, statusFilter);
      setData(res);
      setPosterForm((curr) => curr || res.poster || {});
    } catch (err) {
      onNotify?.({ error: err.message });
    } finally {
      setLoading(false);
    }
  }, [channelFilter, statusFilter, onNotify]);

  useEffect(() => {
    load();
  }, [load]);

  async function savePlan(plan) {
    setBusy(true);
    try {
      await updateAdminSubscriptionPlan(plan.code, {
        name: plan.name,
        subtitle: plan.subtitle,
        is_active: plan.is_active,
        price_usd_monthly: Number(plan.price_usd_monthly),
        price_usd_quarterly: Number(plan.price_usd_quarterly),
        price_cdf_monthly: Number(plan.price_cdf_monthly),
        price_cdf_quarterly: Number(plan.price_cdf_quarterly),
        google_product_id_monthly: plan.google_product_id_monthly,
        google_product_id_quarterly: plan.google_product_id_quarterly,
        apple_product_id_monthly: plan.apple_product_id_monthly,
        apple_product_id_quarterly: plan.apple_product_id_quarterly,
        max_active_listings: Number(plan.max_active_listings),
        max_photos_per_listing: Number(plan.max_photos_per_listing),
        max_visual_searches_per_month: Number(plan.max_visual_searches_per_month),
        included_boosts_per_month: Number(plan.included_boosts_per_month),
      });
      onNotify?.({ success: `Formule « ${plan.name} » enregistrée (périodes déjà payées inchangées).` });
      await load();
    } catch (err) {
      onNotify?.({ error: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function toggleAddon(addon, overrides = {}) {
    setBusy(true);
    try {
      await updateAdminSubscriptionAddon(addon.code, {
        ...overrides,
        is_enabled: overrides.is_enabled !== undefined ? overrides.is_enabled : !addon.is_enabled,
      });
      onNotify?.({ success: `Option « ${addon.name} » mise à jour.` });
      await load();
    } catch (err) {
      onNotify?.({ error: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function toggleChannel(ch) {
    setBusy(true);
    try {
      await updateAdminPaymentChannel(ch.code, { is_enabled: !ch.is_enabled });
      onNotify?.({ success: `Canal « ${ch.label} » ${!ch.is_enabled ? "activé" : "désactivé"}.` });
      await load();
    } catch (err) {
      onNotify?.({ error: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleManualActivate(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await manualActivateSubscription({
        ...manualForm,
        amount: Number(manualForm.amount || 0),
      });
      setManualForm((prev) => ({ ...prev, user_identifier: "", reason: "" }));
      onNotify?.({ success: "Abonnement activé manuellement et consigné dans l'audit." });
      await load();
    } catch (err) {
      onNotify?.({ error: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleSavePoster(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await updateAdminSubscriptionPoster(posterForm);
      onNotify?.({ success: "Affiche promotionnelle mise à jour." });
      await load();
    } catch (err) {
      onNotify?.({ error: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleRunLifecycle() {
    setBusy(true);
    try {
      const res = await runAdminSubscriptionLifecycle();
      onNotify?.({
        success: `Cycle exécuté : ${res.reminders_sent || 0} rappel(s), ${res.grace_entered || 0} en grâce, ${res.expired || 0} expiré(s).`,
      });
      await load();
    } catch (err) {
      onNotify?.({ error: err.message });
    } finally {
      setBusy(false);
    }
  }

  function patchLocalPlan(code, field, value) {
    setData((prev) => ({
      ...prev,
      plans: prev.plans.map((p) => (p.code === code ? { ...p, [field]: value } : p)),
    }));
  }

  if (loading && !data) {
    return <div className={cx("rounded-2xl border p-8 text-center text-sm", t.cardBg, t.cardBorder, t.textMuted)}>Chargement des abonnements…</div>;
  }

  const tabs = [
    { id: "plans", label: "Formules & Options", icon: Crown },
    { id: "channels", label: "Canaux", icon: Sliders },
    { id: "ledger", label: "Abonnements & Tx", icon: ShieldCheck },
    { id: "manual", label: "Activation manuelle", icon: UserCheck },
    { id: "poster", label: "Affiche promo", icon: ImageIcon },
    { id: "audit", label: "Journal d'audit", icon: History },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={cx(
                  "inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition",
                  active
                    ? "border-indigo-600 bg-indigo-600 text-white"
                    : cx(t.cardBg, t.cardBorder, t.textPrimary)
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={handleRunLifecycle}
          className={cx("inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold", t.cardBg, t.cardBorder)}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Exécuter rappels & expirations
        </button>
      </div>

      {/* Plans & Addons */}
      {subTab === "plans" && data && (
        <div className="space-y-6">
          <div className="grid gap-5">
            {data.plans.map((plan) => (
              <div key={plan.code} className={cx("rounded-2xl border p-5 space-y-4", t.cardBg, t.cardBorder)}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-bold">
                      {plan.name} <span className={cx("text-xs font-normal", t.textMuted)}>({plan.code})</span>
                    </h3>
                    <p className={cx("text-xs", t.textMuted)}>
                      Les prix Google Play / App Store sont pilotés dans leurs consoles respectives ; renseignez ici les IDs produits.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-semibold">
                    <input
                      type="checkbox"
                      checked={Boolean(plan.is_active)}
                      onChange={(e) => patchLocalPlan(plan.code, "is_active", e.target.checked)}
                    />
                    Active
                  </label>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <NumField label="USD / mois" value={plan.price_usd_monthly} onChange={(v) => patchLocalPlan(plan.code, "price_usd_monthly", v)} t={t} />
                  <NumField label="USD / trimestre" value={plan.price_usd_quarterly} onChange={(v) => patchLocalPlan(plan.code, "price_usd_quarterly", v)} t={t} />
                  <NumField label="CDF / mois" value={plan.price_cdf_monthly} onChange={(v) => patchLocalPlan(plan.code, "price_cdf_monthly", v)} t={t} />
                  <NumField label="CDF / trimestre" value={plan.price_cdf_quarterly} onChange={(v) => patchLocalPlan(plan.code, "price_cdf_quarterly", v)} t={t} />

                  <NumField label="Max annonces (-1 = ∞)" value={plan.max_active_listings} onChange={(v) => patchLocalPlan(plan.code, "max_active_listings", v)} t={t} />
                  <NumField label="Max photos / annonce" value={plan.max_photos_per_listing} onChange={(v) => patchLocalPlan(plan.code, "max_photos_per_listing", v)} t={t} />
                  <NumField label="Recherches photo / mois" value={plan.max_visual_searches_per_month} onChange={(v) => patchLocalPlan(plan.code, "max_visual_searches_per_month", v)} t={t} />
                  <NumField label="Boosts inclus / mois" value={plan.included_boosts_per_month} onChange={(v) => patchLocalPlan(plan.code, "included_boosts_per_month", v)} t={t} />

                  <TxtField label="Google Product ID (mensuel)" value={plan.google_product_id_monthly} onChange={(v) => patchLocalPlan(plan.code, "google_product_id_monthly", v)} t={t} />
                  <TxtField label="Google Product ID (trimestriel)" value={plan.google_product_id_quarterly} onChange={(v) => patchLocalPlan(plan.code, "google_product_id_quarterly", v)} t={t} />
                  <TxtField label="Apple Product ID (mensuel)" value={plan.apple_product_id_monthly} onChange={(v) => patchLocalPlan(plan.code, "apple_product_id_monthly", v)} t={t} />
                  <TxtField label="Apple Product ID (trimestriel)" value={plan.apple_product_id_quarterly} onChange={(v) => patchLocalPlan(plan.code, "apple_product_id_quarterly", v)} t={t} />
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => savePlan(plan)}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                  >
                    <Save className="h-3.5 w-3.5" /> Enregistrer {plan.name}
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className={cx("rounded-2xl border p-5 space-y-3", t.cardBg, t.cardBorder)}>
            <h3 className="text-base font-bold">Options & Add-ons</h3>
            <div className="divide-y divide-zinc-200/40 dark:divide-zinc-800">
              {data.addons.map((addon) => (
                <div key={addon.code} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <p className="text-sm font-semibold">{addon.name}</p>
                    <p className={cx("text-xs", t.textMuted)}>
                      {addon.price_usd} USD · {Number(addon.price_cdf).toLocaleString("fr-FR")} CDF · {addon.code}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => toggleAddon(addon)}
                    className={cx(
                      "rounded-lg px-3 py-1.5 text-xs font-semibold",
                      addon.is_enabled
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : "bg-zinc-500/15 text-zinc-600 dark:text-zinc-300"
                    )}
                  >
                    {addon.is_enabled ? "Activée" : "Désactivée"}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Payment Channels */}
      {subTab === "channels" && data && (
        <div className="grid gap-4 md:grid-cols-2">
          {data.channels.map((ch) => (
            <div key={ch.code} className={cx("rounded-2xl border p-5 space-y-3", t.cardBg, t.cardBorder)}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold">{ch.label}</h3>
                  <p className={cx("text-xs", t.textMuted)}>Plateforme : {ch.platform} · Code : {ch.code}</p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => toggleChannel(ch)}
                  className={cx(
                    "rounded-lg px-3 py-1.5 text-xs font-semibold",
                    ch.is_enabled ? "bg-indigo-600 text-white" : "bg-zinc-500/20 text-zinc-500"
                  )}
                >
                  {ch.is_enabled ? "Activé" : "Désactivé"}
                </button>
              </div>
              <div className="flex items-center gap-2 text-xs">
                {ch.configured ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-4 w-4" /> Configuré côté serveur
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
                    <XCircle className="h-4 w-4" /> Variables d'environnement manquantes
                  </span>
                )}
              </div>
              {ch.missing_env?.length > 0 && (
                <p className={cx("text-xs", t.textMuted)}>
                  Variables à définir sur le serveur (aucune clé affichée) : {ch.missing_env.join(", ")}
                </p>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Subscriptions & Transactions ledger */}
      {subTab === "ledger" && data && (
        <div className={cx("rounded-2xl border p-5 space-y-4", t.cardBg, t.cardBorder)}>
          <div className="flex flex-wrap gap-3">
            <select
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
              className={cx("rounded-xl border px-3 py-2 text-xs font-semibold", t.inputBg, t.inputBorder, t.textPrimary)}
            >
              <option value="all">Tous les canaux</option>
              <option value="mobile_money">Mobile Money</option>
              <option value="google_play">Google Play</option>
              <option value="apple_iap">Apple IAP</option>
              <option value="simulation">Simulation</option>
              <option value="manual">Manuel</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className={cx("rounded-xl border px-3 py-2 text-xs font-semibold", t.inputBg, t.inputBorder, t.textPrimary)}
            >
              <option value="all">Tous les statuts</option>
              <option value="active">Actif</option>
              <option value="grace">Grâce</option>
              <option value="pending">En attente</option>
              <option value="succeeded">Réussi</option>
              <option value="failed">Échoué</option>
              <option value="expired">Expiré</option>
              <option value="refunded">Remboursé</option>
            </select>
          </div>

          <h4 className="text-sm font-bold">Abonnements ({data.subscriptions.length})</h4>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className={cx("border-b uppercase", t.border, t.textMuted)}>
                <tr>
                  <th className="py-2 pr-3">Utilisateur</th>
                  <th className="py-2 pr-3">Formule</th>
                  <th className="py-2 pr-3">Canal</th>
                  <th className="py-2 pr-3">Statut</th>
                  <th className="py-2">Fin de période</th>
                </tr>
              </thead>
              <tbody className={cx("divide-y", t.border)}>
                {data.subscriptions.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2.5 pr-3">{s.username} ({s.email})</td>
                    <td className="py-2.5 pr-3 font-semibold">{s.plan_code}</td>
                    <td className="py-2.5 pr-3 uppercase">{s.channel}</td>
                    <td className="py-2.5 pr-3">{s.status}</td>
                    <td className="py-2.5">{s.current_period_end?.slice(0, 10)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h4 className="pt-2 text-sm font-bold">Transactions ({data.transactions.length})</h4>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-xs">
              <thead className={cx("border-b uppercase", t.border, t.textMuted)}>
                <tr>
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Utilisateur</th>
                  <th className="py-2 pr-3">Offre</th>
                  <th className="py-2 pr-3">Canal</th>
                  <th className="py-2 pr-3">Montant</th>
                  <th className="py-2">Statut</th>
                </tr>
              </thead>
              <tbody className={cx("divide-y", t.border)}>
                {data.transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-2.5 pr-3">{tx.created_at?.slice(0, 10)}</td>
                    <td className="py-2.5 pr-3">{tx.username}</td>
                    <td className="py-2.5 pr-3 font-medium">{tx.item_name}</td>
                    <td className="py-2.5 pr-3 uppercase">{tx.channel}</td>
                    <td className="py-2.5 pr-3">{tx.amount} {tx.currency}</td>
                    <td className="py-2.5 font-semibold">{tx.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Manual activation */}
      {subTab === "manual" && (
        <form onSubmit={handleManualActivate} className={cx("rounded-2xl border p-5 space-y-4 max-w-xl", t.cardBg, t.cardBorder)}>
          <h3 className="text-base font-bold">Activation manuelle (après réception vérifiée)</h3>
          <TxtField label="Email, pseudo ou ID utilisateur" value={manualForm.user_identifier} onChange={(v) => setManualForm((f) => ({ ...f, user_identifier: v }))} t={t} required />
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-semibold">Formule</label>
              <select
                value={manualForm.plan_code}
                onChange={(e) => setManualForm((f) => ({ ...f, plan_code: e.target.value }))}
                className={cx("mt-1 w-full rounded-xl border px-3 py-2 text-sm", t.inputBg, t.inputBorder, t.textPrimary)}
              >
                <option value="plus">Mall Plus</option>
                <option value="premium">Mall Premium</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold">Durée</label>
              <select
                value={manualForm.billing_cycle}
                onChange={(e) => setManualForm((f) => ({ ...f, billing_cycle: e.target.value }))}
                className={cx("mt-1 w-full rounded-xl border px-3 py-2 text-sm", t.inputBg, t.inputBorder, t.textPrimary)}
              >
                <option value="monthly">Mensuel (30 jours)</option>
                <option value="quarterly">Trimestriel (90 jours)</option>
              </select>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <NumField label="Montant reçu" value={manualForm.amount} onChange={(v) => setManualForm((f) => ({ ...f, amount: v }))} t={t} />
            <div>
              <label className="text-xs font-semibold">Devise</label>
              <select
                value={manualForm.currency}
                onChange={(e) => setManualForm((f) => ({ ...f, currency: e.target.value }))}
                className={cx("mt-1 w-full rounded-xl border px-3 py-2 text-sm", t.inputBg, t.inputBorder, t.textPrimary)}
              >
                <option value="USD">USD</option>
                <option value="CDF">CDF</option>
              </select>
            </div>
          </div>
          <TxtField
            label="Motif vérifié (obligatoire, min 5 caractères)"
            value={manualForm.reason}
            onChange={(v) => setManualForm((f) => ({ ...f, reason: v }))}
            t={t}
            required
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Activer l'abonnement
          </button>
        </form>
      )}

      {/* Poster editor */}
      {subTab === "poster" && posterForm && (
        <form onSubmit={handleSavePoster} className={cx("rounded-2xl border p-5 space-y-4 max-w-2xl", t.cardBg, t.cardBorder)}>
          <h3 className="text-base font-bold">Affiche promotionnelle des formules</h3>
          <TxtField label="Badge" value={posterForm.badge_label || ""} onChange={(v) => setPosterForm((p) => ({ ...p, badge_label: v }))} t={t} />
          <TxtField label="Titre" value={posterForm.title || ""} onChange={(v) => setPosterForm((p) => ({ ...p, title: v }))} t={t} />
          <TxtField label="Texte / sous-titre" value={posterForm.subtitle || ""} onChange={(v) => setPosterForm((p) => ({ ...p, subtitle: v }))} t={t} />
          <TxtField label="URL de l'image" value={posterForm.image_url || ""} onChange={(v) => setPosterForm((p) => ({ ...p, image_url: v }))} t={t} />
          <TxtField label="Note paiement (affichée uniquement sur le web)" value={posterForm.payment_note || ""} onChange={(v) => setPosterForm((p) => ({ ...p, payment_note: v }))} t={t} />
          <div className="grid gap-3 sm:grid-cols-2">
            <TxtField label="Date début (ISO)" value={posterForm.starts_at || ""} onChange={(v) => setPosterForm((p) => ({ ...p, starts_at: v }))} t={t} />
            <TxtField label="Date fin (ISO)" value={posterForm.ends_at || ""} onChange={(v) => setPosterForm((p) => ({ ...p, ends_at: v }))} t={t} />
          </div>
          <label className="inline-flex items-center gap-2 text-sm font-semibold">
            <input
              type="checkbox"
              checked={Boolean(posterForm.is_published)}
              onChange={(e) => setPosterForm((p) => ({ ...p, is_published: e.target.checked }))}
            />
            Publiée dans Mall
          </label>
          <div>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              Enregistrer l'affiche
            </button>
          </div>
        </form>
      )}

      {/* Audit Log */}
      {subTab === "audit" && data && (
        <div className={cx("rounded-2xl border p-5 space-y-3", t.cardBg, t.cardBorder)}>
          <h3 className="text-base font-bold">Journal des changements (qui, quand, avant, après)</h3>
          {!data.audit_logs?.length ? (
            <p className={cx("text-xs", t.textMuted)}>Aucune modification enregistrée.</p>
          ) : (
            <div className="space-y-2">
              {data.audit_logs.map((entry) => (
                <div key={entry.id} className={cx("rounded-xl border p-3 text-xs", t.cardBorder)}>
                  <div className="flex flex-wrap justify-between gap-2 font-semibold">
                    <span>
                      {entry.actor_username} · {entry.target_type} ({entry.target_id}) · {entry.action}
                    </span>
                    <span className={t.textMuted}>{entry.created_at?.slice(0, 19).replace("T", " ")}</span>
                  </div>
                  {entry.reason && <p className={cx("mt-1", t.textMuted)}>Motif : {entry.reason}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function NumField({ label, value, onChange, t }) {
  return (
    <div>
      <label className={cx("text-xs font-medium", t.textMuted)}>{label}</label>
      <input
        type="number"
        step="any"
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
        className={cx("mt-1 w-full rounded-xl border px-3 py-2 text-sm", t.inputBg, t.inputBorder, t.textPrimary)}
      />
    </div>
  );
}

function TxtField({ label, value, onChange, t, required = false }) {
  return (
    <div>
      <label className={cx("text-xs font-medium", t.textMuted)}>{label}</label>
      <input
        type="text"
        required={required}
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value)}
        className={cx("mt-1 w-full rounded-xl border px-3 py-2 text-sm", t.inputBg, t.inputBorder, t.textPrimary)}
      />
    </div>
  );
}
