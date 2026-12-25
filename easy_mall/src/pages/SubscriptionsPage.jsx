import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  Check,
  Clock,
  Crown,
  Flame,
  Info,
  RefreshCw,
  Share2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Store,
  X,
  Zap,
} from "lucide-react";
import { SiteHeader } from "../components/layout/SiteHeader";
import { SiteFooter } from "../components/layout/SiteFooter";
import { SubscriptionPosterModal } from "../components/subscriptions/SubscriptionPosterModal";
import { useAuth } from "../features/auth/AuthContext";
import { useTheme } from "../features/theme/ThemeContext";
import {
  createSubscriptionCheckout,
  fetchMySubscription,
  fetchSubscriptionPlans,
  simulateSubscriptionEvent,
} from "../features/subscriptions/api";
import { cx } from "../styles/theme";

const STATUS_META = {
  pending: { label: "En attente", cls: "bg-amber-500/15 text-amber-600 dark:text-amber-300" },
  succeeded: { label: "Réussi", cls: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300" },
  failed: { label: "Échoué", cls: "bg-rose-500/15 text-rose-600 dark:text-rose-300" },
  expired: { label: "Expiré", cls: "bg-zinc-500/15 text-zinc-600 dark:text-zinc-300" },
  refunded: { label: "Remboursé", cls: "bg-sky-500/15 text-sky-600 dark:text-sky-300" },
  active: { label: "Actif", cls: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300" },
  grace: { label: "Délai de grâce", cls: "bg-amber-500/15 text-amber-600 dark:text-amber-300" },
  cancelled: { label: "Résilié", cls: "bg-zinc-500/15 text-zinc-600 dark:text-zinc-300" },
};

function formatPrice(value, currency) {
  const num = Number(value || 0);
  if (num === 0) return "Gratuit";
  if (currency === "CDF") return `${num.toLocaleString("fr-FR")} CDF`;
  return `${num.toFixed(2)} USD`;
}

export default function SubscriptionsPage() {
  const { t, isDark } = useTheme();
  const { isAuthenticated } = useAuth();

  const [catalog, setCatalog] = useState({ plans: [], addons: [], channels: [], poster: null, simulation_allowed: false });
  const [me, setMe] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [currency, setCurrency] = useState("USD");
  const [billingCycle, setBillingCycle] = useState("monthly");
  const [posterOpen, setPosterOpen] = useState(false);

  // Checkout modal
  const [selectedItem, setSelectedItem] = useState(null); // { item_type, item }
  const [channel, setChannel] = useState("mobile_money");
  const [network, setNetwork] = useState("mpesa");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [pendingTx, setPendingTx] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const cat = await fetchSubscriptionPlans("web");
      setCatalog(cat);
      const mm = (cat.channels || []).find((c) => c.code === "mobile_money");
      const sim = (cat.channels || []).find((c) => c.code === "simulation");
      if (mm && mm.is_enabled && mm.configured) setChannel("mobile_money");
      else if (sim && sim.is_enabled && sim.configured) setChannel("simulation");
      else setChannel("mobile_money");

      if (isAuthenticated) {
        const sub = await fetchMySubscription();
        setMe(sub);
      } else {
        setMe(null);
      }
    } catch (err) {
      setError(err.message || "Impossible de charger les abonnements.");
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const mobileMoneyChannel = catalog.channels.find((c) => c.code === "mobile_money");
  const simulationChannel = catalog.channels.find((c) => c.code === "simulation");
  const anyWebChannelReady =
    (mobileMoneyChannel?.is_enabled && mobileMoneyChannel?.configured) ||
    (simulationChannel?.is_enabled && simulationChannel?.configured);

  function openCheckout(item_type, item) {
    setError("");
    setNotice("");
    setPendingTx(null);
    setSelectedItem({ item_type, item });
  }

  async function handleCheckoutSubmit(e) {
    e.preventDefault();
    if (!selectedItem) return;
    setSubmitting(true);
    setError("");
    try {
      const payload = {
        item_type: selectedItem.item_type,
        item_code: selectedItem.item.code,
        billing_cycle: selectedItem.item_type === "plan" ? billingCycle : "one_time",
        currency,
        channel,
        ...(channel === "mobile_money" ? { network, phone_number: phoneNumber.trim() } : {}),
      };
      const res = await createSubscriptionCheckout(payload);
      setPendingTx(res.transaction);
      setNotice(
        channel === "simulation"
          ? "Transaction de simulation créée. Utilisez les boutons ci-dessous pour simuler le résultat."
          : res.payment?.message || "Paiement initié. Confirmez sur votre téléphone."
      );
      await loadData();
    } catch (err) {
      setError(err.message || "Impossible d'initier le paiement.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSimulateOutcome(txId, outcome) {
    setSubmitting(true);
    setError("");
    try {
      const res = await simulateSubscriptionEvent(txId, outcome);
      setMe(res.summary);
      setPendingTx((curr) => (curr && curr.id === txId ? { ...curr, status: outcome } : curr));
      setNotice(`Résultat simulé : ${STATUS_META[outcome]?.label || outcome}.`);
      if (outcome === "succeeded") {
        setSelectedItem(null);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const currentPlanCode = me?.effective_plan?.code || "free";
  const currentSub = me?.subscription;
  const quotas = me?.quotas;

  return (
    <div className={cx("min-h-screen transition-colors duration-300", t.pageBg, t.textPrimary)}>
      <SiteHeader />

      <main className="mx-auto max-w-7xl space-y-10 px-4 py-8 sm:px-6 sm:py-12">
        {/* Hero */}
        <section
          className={cx(
            "relative overflow-hidden rounded-3xl border p-6 sm:p-10",
            isDark
              ? "border-indigo-500/30 bg-gradient-to-br from-slate-900 via-indigo-950 to-blue-950 text-white"
              : "border-indigo-200/80 bg-gradient-to-br from-indigo-600 via-blue-600 to-sky-600 text-white"
          )}
        >
          <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl space-y-3">
              <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-200">
                <Crown className="h-4 w-4" />
                <span>Abonnements Mall Marketplace</span>
              </div>
              <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
                Faites grandir votre boutique sur Mall
              </h1>
              <p className="text-sm leading-relaxed text-white/90 sm:text-base">
                Votre abonnement est lié à votre compte Mall et reste actif sur le web, Android et iOS. Paiement web sans prélèvement automatique par Mobile Money (M-Pesa, Orange Money, Airtel Money) en USD ou CDF.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => setPosterOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-white/15 px-4 py-2.5 text-sm font-semibold text-white ring-1 ring-white/30 backdrop-blur transition hover:bg-white/25"
              >
                <Share2 className="h-4 w-4" />
                Partager l'affiche
              </button>
              <button
                type="button"
                onClick={loadData}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-50"
              >
                <RefreshCw className="h-4 w-4" />
                Actualiser
              </button>
            </div>
          </div>
        </section>

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-600 dark:text-rose-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300">
            <Check className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {/* Current Plan & Quotas */}
        {isAuthenticated && me && (
          <section className={cx("rounded-2xl border p-6", t.cardBg, t.cardBorder)}>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <p className={cx("text-xs font-semibold uppercase tracking-wider", t.textMuted)}>Votre formule actuelle</p>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-2xl font-bold">{me.effective_plan?.name}</h2>
                  {currentSub && (
                    <span
                      className={cx(
                        "rounded-full px-2.5 py-0.5 text-xs font-semibold",
                        STATUS_META[currentSub.status]?.cls || "bg-zinc-500/15 text-zinc-600"
                      )}
                    >
                      {STATUS_META[currentSub.status]?.label || currentSub.status}
                    </span>
                  )}
                </div>
                {currentSub ? (
                  <p className={cx("text-sm", t.textMuted)}>
                    Valable jusqu'au <strong>{currentSub.current_period_end?.slice(0, 10)}</strong>
                    {currentSub.status === "grace" && currentSub.grace_period_end && (
                      <span className="ml-2 text-amber-600 dark:text-amber-300">
                        · Période de grâce jusqu'au {currentSub.grace_period_end.slice(0, 10)}
                      </span>
                    )}
                    {" · "}Canal : {currentSub.channel}
                  </p>
                ) : (
                  <p className={cx("text-sm", t.textMuted)}>Formule Particulier sans limite de durée.</p>
                )}
              </div>

              {me.addon_credits && (me.addon_credits.boost_24h > 0 || me.addon_credits.boost_7d > 0) && (
                <div className="flex flex-wrap gap-2">
                  {me.addon_credits.boost_24h > 0 && (
                    <span className="rounded-lg bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                      {me.addon_credits.boost_24h} Boost 24 h disponible(s)
                    </span>
                  )}
                  {me.addon_credits.boost_7d > 0 && (
                    <span className="rounded-lg bg-indigo-500/15 px-3 py-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                      {me.addon_credits.boost_7d} Boost 7 jours disponible(s)
                    </span>
                  )}
                </div>
              )}
            </div>

            {quotas && (
              <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <QuotaCard
                  label="Annonces actives"
                  used={quotas.active_listings_used}
                  limit={quotas.active_listings_limit}
                  t={t}
                  isDark={isDark}
                />
                <QuotaCard
                  label="Photos / annonce"
                  used={null}
                  limit={quotas.photos_per_listing_limit}
                  textOnly={`Max ${quotas.photos_per_listing_limit} photos`}
                  t={t}
                  isDark={isDark}
                />
                <QuotaCard
                  label="Recherches photo (mois)"
                  used={quotas.visual_searches_used}
                  limit={quotas.visual_searches_limit}
                  t={t}
                  isDark={isDark}
                />
                <QuotaCard
                  label="Boosts inclus (mois)"
                  used={quotas.boosts_used}
                  limit={quotas.boosts_included_limit}
                  t={t}
                  isDark={isDark}
                />
              </div>
            )}
          </section>
        )}

        {/* Controls: Billing cycle & Currency */}
        <section className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-2xl font-bold tracking-tight">Comparer les formules</h2>
            <p className={cx("text-sm", t.textMuted)}>
              Un changement de tarif ne modifie jamais les périodes déjà payées.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className={cx("inline-flex rounded-xl border p-1", t.cardBorder, t.cardBg)}>
              {[
                { key: "monthly", label: "Mensuel" },
                { key: "quarterly", label: "Trimestriel" },
              ].map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setBillingCycle(opt.key)}
                  className={cx(
                    "rounded-lg px-3.5 py-1.5 text-sm font-semibold transition",
                    billingCycle === opt.key
                      ? "bg-indigo-600 text-white"
                      : isDark
                        ? "text-zinc-300 hover:bg-zinc-800"
                        : "text-zinc-700 hover:bg-zinc-100"
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className={cx("inline-flex rounded-xl border p-1", t.cardBorder, t.cardBg)}>
              {["USD", "CDF"].map((cur) => (
                <button
                  key={cur}
                  type="button"
                  onClick={() => setCurrency(cur)}
                  className={cx(
                    "rounded-lg px-3.5 py-1.5 text-sm font-semibold transition",
                    currency === cur
                      ? "bg-indigo-600 text-white"
                      : isDark
                        ? "text-zinc-300 hover:bg-zinc-800"
                        : "text-zinc-700 hover:bg-zinc-100"
                  )}
                >
                  {cur}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* 3 Comparative Plan Cards */}
        {loading ? (
          <div className={cx("rounded-2xl border p-12 text-center text-sm", t.cardBg, t.cardBorder, t.textMuted)}>
            Chargement des formules…
          </div>
        ) : (
          <section className="grid gap-6 lg:grid-cols-3">
            {catalog.plans.map((plan) => {
              const isCurrent = currentPlanCode === plan.code;
              const isPlus = plan.code === "plus";
              const isPremium = plan.code === "premium";
              const rawPrice =
                currency === "CDF"
                  ? billingCycle === "quarterly"
                    ? plan.price_cdf_quarterly
                    : plan.price_cdf_monthly
                  : billingCycle === "quarterly"
                    ? plan.price_usd_quarterly
                    : plan.price_usd_monthly;

              return (
                <article
                  key={plan.code}
                  className={cx(
                    "flex flex-col rounded-2xl border p-6 transition shadow-sm",
                    isPremium
                      ? isDark
                        ? "border-amber-400/50 bg-gradient-to-b from-amber-500/10 to-zinc-900"
                        : "border-amber-300 bg-gradient-to-b from-amber-50/70 to-white"
                      : isPlus
                        ? isDark
                          ? "border-indigo-500/50 bg-gradient-to-b from-indigo-500/10 to-zinc-900"
                          : "border-indigo-300 bg-gradient-to-b from-indigo-50/60 to-white"
                        : cx(t.cardBg, t.cardBorder)
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p
                        className={cx(
                          "text-xs font-semibold uppercase tracking-wider",
                          isPremium
                            ? "text-amber-600 dark:text-amber-300"
                            : isPlus
                              ? "text-indigo-600 dark:text-indigo-300"
                              : t.textMuted
                        )}
                      >
                        {plan.subtitle}
                      </p>
                      <h3 className="mt-1 flex items-center gap-2 text-2xl font-bold">
                        {isPremium ? (
                          <Crown className="h-5 w-5 text-amber-500" />
                        ) : isPlus ? (
                          <Sparkles className="h-5 w-5 text-indigo-500" />
                        ) : (
                          <Store className="h-5 w-5 text-zinc-400" />
                        )}
                        {plan.name}
                      </h3>
                    </div>
                    {isCurrent && (
                      <span className="rounded-md bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                        Actuelle
                      </span>
                    )}
                  </div>

                  <p className={cx("mt-2 text-sm", t.textMuted)}>{plan.tagline}</p>

                  <div className="mt-6 flex items-baseline gap-1.5">
                    <span className="text-3xl font-extrabold tracking-tight">{formatPrice(rawPrice, currency)}</span>
                    {plan.code !== "free" && (
                      <span className={cx("text-sm", t.textMuted)}>
                        / {billingCycle === "quarterly" ? "3 mois" : "mois"}
                      </span>
                    )}
                  </div>

                  <ul className="mt-6 flex-1 space-y-2.5 text-sm">
                    {(plan.highlights || []).map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />
                        <span className={t.textPrimary}>{item}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-6 pt-4">
                    {plan.code === "free" ? (
                      <span
                        className={cx(
                          "block w-full rounded-xl border px-4 py-3 text-center text-sm font-semibold",
                          t.cardBorder,
                          t.textMuted
                        )}
                      >
                        {isCurrent ? "Formule active" : "Incluse par défaut"}
                      </span>
                    ) : !isAuthenticated ? (
                      <Link
                        to="/auth?mode=login"
                        className="block w-full rounded-xl bg-indigo-600 px-4 py-3 text-center text-sm font-semibold text-white transition hover:bg-indigo-700"
                      >
                        Se connecter pour souscrire
                      </Link>
                    ) : !anyWebChannelReady ? (
                      <button
                        type="button"
                        disabled
                        className={cx(
                          "w-full cursor-not-allowed rounded-xl border px-4 py-3 text-sm font-semibold opacity-75",
                          t.cardBorder,
                          t.textMuted
                        )}
                      >
                        Paiement bientôt disponible
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openCheckout("plan", plan)}
                        className={cx(
                          "w-full rounded-xl px-4 py-3 text-sm font-semibold text-white transition",
                          isPremium
                            ? "bg-amber-600 hover:bg-amber-700"
                            : "bg-indigo-600 hover:bg-indigo-700"
                        )}
                      >
                        {isCurrent ? `Renouveler ${plan.name}` : `Choisir ${plan.name}`}
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </section>
        )}

        {/* Add-ons / Boosts */}
        {catalog.addons.length > 0 && (
          <section className="space-y-4">
            <div>
              <h2 className="text-xl font-bold">Options & Boosts à la carte</h2>
              <p className={cx("text-sm", t.textMuted)}>
                Mettez vos annonces en avant dans « Populaires » et en tête de catégorie.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {catalog.addons.map((addon) => {
                const price = currency === "CDF" ? addon.price_cdf : addon.price_usd;
                return (
                  <div
                    key={addon.code}
                    className={cx("flex flex-col justify-between rounded-2xl border p-5", t.cardBg, t.cardBorder)}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        {addon.code.startsWith("boost") ? (
                          <Flame className="h-5 w-5 text-amber-500" />
                        ) : (
                          <Zap className="h-5 w-5 text-indigo-500" />
                        )}
                        <h3 className="text-lg font-bold">{addon.name}</h3>
                      </div>
                      <p className={cx("mt-2 text-sm", t.textMuted)}>{addon.description}</p>
                    </div>
                    <div className="mt-5 flex items-center justify-between gap-3">
                      <span className="text-xl font-extrabold">{formatPrice(price, currency)}</span>
                      {!isAuthenticated ? (
                        <Link
                          to="/auth?mode=login"
                          className="rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white"
                        >
                          Connexion
                        </Link>
                      ) : !anyWebChannelReady ? (
                        <span className={cx("text-xs font-semibold", t.textMuted)}>Paiement bientôt disponible</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openCheckout("addon", addon)}
                          className="rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700"
                        >
                          Acheter
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Payment rules & legal notice */}
        <section className={cx("grid gap-4 rounded-2xl border p-6 md:grid-cols-2", t.cardBg, t.cardBorder)}>
          <div className="flex gap-3">
            <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-indigo-500" />
            <div className="space-y-1 text-sm">
              <p className="font-semibold">Paiement web Mobile Money (RDC)</p>
              <p className={t.textMuted}>
                Sans prélèvement automatique. Vous recevez des rappels à J-7, J-3 et J-1 avant l'échéance. À expiration, vous disposez de 3 jours de grâce avant le retour au forfait Gratuit (vos annonces au-delà du quota sont masquées, jamais supprimées).
              </p>
            </div>
          </div>
          <div className="flex gap-3">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-500" />
            <div className="space-y-1 text-sm">
              <p className="font-semibold">Transparence & conditions</p>
              <p className={t.textMuted}>
                Les boosts inclus chaque mois ne sont pas reportés au mois suivant. Consultez nos{" "}
                <Link to="/conditions" className="font-semibold text-indigo-600 underline dark:text-indigo-400">
                  Conditions d'utilisation et confidentialité
                </Link>{" "}
                ou l'{" "}
                <Link to="/aide" className="font-semibold text-indigo-600 underline dark:text-indigo-400">
                  Aide & FAQ
                </Link>
                .
              </p>
            </div>
          </div>
        </section>

        {/* Transaction history */}
        {isAuthenticated && me && (
          <section className={cx("rounded-2xl border p-6", t.cardBg, t.cardBorder)}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold">Historique de vos abonnements & achats</h2>
              <Clock className={cx("h-4 w-4", t.textMuted)} />
            </div>
            {!me.transactions?.length ? (
              <p className={cx("text-sm", t.textMuted)}>Aucune transaction enregistrée pour le moment.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[600px] text-left text-sm">
                  <thead className={cx("border-b text-xs uppercase", t.border, t.textMuted)}>
                    <tr>
                      <th className="py-2.5 pr-4">Date</th>
                      <th className="py-2.5 pr-4">Offre</th>
                      <th className="py-2.5 pr-4">Canal</th>
                      <th className="py-2.5 pr-4">Montant</th>
                      <th className="py-2.5 pr-4">Statut</th>
                      <th className="py-2.5">Action</th>
                    </tr>
                  </thead>
                  <tbody className={cx("divide-y", t.border)}>
                    {me.transactions.map((tx) => (
                      <tr key={tx.id}>
                        <td className="py-3 pr-4 whitespace-nowrap">{tx.created_at?.slice(0, 10)}</td>
                        <td className="py-3 pr-4 font-medium">{tx.item_name}</td>
                        <td className="py-3 pr-4 uppercase text-xs">{tx.channel}</td>
                        <td className="py-3 pr-4 whitespace-nowrap">{formatPrice(tx.amount, tx.currency)}</td>
                        <td className="py-3 pr-4">
                          <span
                            className={cx(
                              "inline-block rounded-md px-2 py-0.5 text-xs font-semibold",
                              STATUS_META[tx.status]?.cls || "bg-zinc-500/15 text-zinc-600"
                            )}
                          >
                            {STATUS_META[tx.status]?.label || tx.status}
                          </span>
                        </td>
                        <td className="py-3">
                          {catalog.simulation_allowed && tx.channel === "simulation" && tx.status === "pending" ? (
                            <div className="flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleSimulateOutcome(tx.id, "succeeded")}
                                className="rounded bg-emerald-600 px-2 py-1 text-xs font-semibold text-white"
                              >
                                Valider
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSimulateOutcome(tx.id, "failed")}
                                className="rounded bg-rose-600 px-2 py-1 text-xs font-semibold text-white"
                              >
                                Échec
                              </button>
                            </div>
                          ) : (
                            <span className={cx("text-xs", t.textMuted)}>{tx.provider_reference?.slice(0, 14)}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </main>

      {/* Checkout Modal */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
          <div className={cx("w-full max-w-md rounded-2xl border p-6 shadow-2xl", t.cardBg, t.cardBorder)}>
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold">Finaliser : {selectedItem.item.name}</h3>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className={cx("rounded-lg p-1", isDark ? "hover:bg-zinc-800" : "hover:bg-zinc-100")}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCheckoutSubmit} className="mt-5 space-y-4">
              <div className={cx("rounded-xl border p-3.5 text-sm", t.cardBorder, t.surfaceAlt)}>
                <div className="flex justify-between">
                  <span className={t.textMuted}>Durée</span>
                  <span className="font-semibold">
                    {selectedItem.item_type === "addon"
                      ? "Achat unique"
                      : billingCycle === "quarterly"
                        ? "3 mois (sans auto-renouvellement)"
                        : "1 mois (sans auto-renouvellement)"}
                  </span>
                </div>
                <div className="mt-1.5 flex justify-between">
                  <span className={t.textMuted}>Montant</span>
                  <span className="font-bold">
                    {selectedItem.item_type === "addon"
                      ? formatPrice(
                          currency === "CDF" ? selectedItem.item.price_cdf : selectedItem.item.price_usd,
                          currency
                        )
                      : formatPrice(
                          currency === "CDF"
                            ? billingCycle === "quarterly"
                              ? selectedItem.item.price_cdf_quarterly
                              : selectedItem.item.price_cdf_monthly
                            : billingCycle === "quarterly"
                              ? selectedItem.item.price_usd_quarterly
                              : selectedItem.item.price_usd_monthly,
                          currency
                        )}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold uppercase tracking-wide">Canal de paiement</label>
                <select
                  value={channel}
                  onChange={(e) => setChannel(e.target.value)}
                  className={cx("w-full rounded-xl border px-3 py-2.5 text-sm", t.inputBg, t.inputBorder, t.textPrimary)}
                >
                  {mobileMoneyChannel?.is_enabled && (
                    <option value="mobile_money" disabled={!mobileMoneyChannel.configured}>
                      Mobile Money {!mobileMoneyChannel.configured ? "(bientôt disponible)" : "(M-Pesa / Orange / Airtel)"}
                    </option>
                  )}
                  {simulationChannel?.is_enabled && simulationChannel?.configured && (
                    <option value="simulation">Simulation (mode test / sandbox)</option>
                  )}
                </select>
              </div>

              {channel === "mobile_money" && (
                <>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wide">Opérateur</label>
                    <select
                      value={network}
                      onChange={(e) => setNetwork(e.target.value)}
                      className={cx("w-full rounded-xl border px-3 py-2.5 text-sm", t.inputBg, t.inputBorder, t.textPrimary)}
                    >
                      <option value="mpesa">M-Pesa (Vodacom)</option>
                      <option value="orange_money">Orange Money</option>
                      <option value="airtel_money">Airtel Money</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold uppercase tracking-wide">Numéro Mobile Money</label>
                    <input
                      type="tel"
                      required
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      placeholder="+243 81 000 0000"
                      className={cx("w-full rounded-xl border px-3 py-2.5 text-sm", t.inputBg, t.inputBorder, t.textPrimary)}
                    />
                  </div>
                </>
              )}

              {pendingTx && channel === "simulation" && (
                <div className="space-y-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-3 text-xs">
                  <p className="font-semibold">Transaction en attente : {pendingTx.provider_reference}</p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleSimulateOutcome(pendingTx.id, "succeeded")}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white"
                    >
                      Simuler paiement réussi
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleSimulateOutcome(pendingTx.id, "failed")}
                      className="rounded-lg bg-rose-600 px-3 py-1.5 font-semibold text-white"
                    >
                      Simuler échec
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleSimulateOutcome(pendingTx.id, "refunded")}
                      className="rounded-lg bg-sky-600 px-3 py-1.5 font-semibold text-white"
                    >
                      Simuler remboursement
                    </button>
                  </div>
                </div>
              )}

              <div className="flex items-start gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  En validant, vous acceptez les{" "}
                  <Link to="/conditions" className="underline">
                    Conditions d'utilisation
                  </Link>
                  . Aucun prélèvement automatique.
                </span>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
              >
                {submitting ? "Traitement…" : "Confirmer le paiement"}
              </button>
            </form>
          </div>
        </div>
      )}

      <SubscriptionPosterModal
        open={posterOpen}
        onClose={() => setPosterOpen(false)}
        poster={catalog.poster}
        plans={catalog.plans}
        currency={currency}
      />

      <SiteFooter t={t} />
    </div>
  );
}

function QuotaCard({ label, used, limit, textOnly, t, isDark }) {
  const unlimited = limit === -1;
  const pct = !unlimited && limit > 0 && used != null ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  return (
    <div className={cx("rounded-xl border p-4", t.cardBorder, isDark ? "bg-zinc-900/50" : "bg-zinc-50/80")}>
      <p className={cx("text-xs font-medium", t.textMuted)}>{label}</p>
      <p className="mt-1 text-lg font-bold">
        {textOnly ? textOnly : unlimited ? `${used ?? 0} / Illimité` : `${used ?? 0} / ${limit}`}
      </p>
      {!textOnly && !unlimited && limit > 0 && (
        <div className={cx("mt-2 h-1.5 w-full overflow-hidden rounded-full", isDark ? "bg-zinc-800" : "bg-zinc-200")}>
          <div className="h-full rounded-full bg-indigo-600 transition-all" style={{ width: `${pct}%` }} />
        </div>
      )}
    </div>
  );
}
