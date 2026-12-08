import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Ban,
  Check,
  Clock3,
  ImageOff,
  MessageCircle,
  ShoppingBag,
  X,
} from "lucide-react";
import { SiteHeader } from "../components/layout/SiteHeader";
import { SiteFooter } from "../components/layout/SiteFooter";
import { SectionHeading, LoadingBlock, ErrorBlock } from "../components/ui/StatusBlocks";
import { useTheme } from "../features/theme/ThemeContext";
import { useAuth } from "../features/auth/AuthContext";
import { useCart } from "../features/cart/CartContext";
import {
  acceptNegotiation,
  counterNegotiation,
  fetchNegotiations,
  rejectNegotiation,
  withdrawNegotiation,
} from "../features/negotiations/api";
import { useNegotiationSocket } from "../features/negotiations/useNegotiationSocket";
import { fetchProduct } from "../features/catalog/api";
import { optimizedImageUrl } from "../lib/cloudinary";
import { formatPrice } from "../lib/format";
import { cx } from "../styles/theme";

const STATUS_META = {
  open: { label: "En cours", toneClass: "text-amber-700 dark:text-amber-400" },
  accepted: { label: "Acceptée · prix réservé", toneClass: "text-emerald-700 dark:text-emerald-400" },
  rejected: { label: "Refusée", toneClass: "text-rose-700 dark:text-rose-400" },
  withdrawn: { label: "Retirée par l’acheteur", toneClass: "text-zinc-500 dark:text-zinc-400" },
  expired: { label: "Expirée", toneClass: "text-zinc-500 dark:text-zinc-400" },
  completed: { label: "Commandée", toneClass: "text-indigo-600 dark:text-indigo-400" },
};

const EVENT_LABELS = {
  proposal: "Offre initiale",
  counter_proposal: "Contre-offre",
  accepted: "Offre acceptée",
  rejected: "Offre refusée",
  withdrawn: "Offre retirée",
  expired: "Expirée",
  checkout: "Commande créée",
};

function formatDate(value) {
  if (!value) return "";
  return new Intl.DateTimeFormat("fr-CD", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function formatRemaining(targetIso, nowMs) {
  if (!targetIso) return "";
  const diff = new Date(targetIso).getTime() - nowMs;
  if (diff <= 0) return "Expiré";
  const mins = Math.floor(diff / 60_000);
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return `${days} j ${remHours} h`;
  }
  if (hours > 0) return `${hours} h ${remMins} min`;
  return `${Math.max(1, remMins)} min`;
}

export default function NegotiationsPage() {
  const { t } = useTheme();
  const { user, isAuthenticated } = useAuth();
  const { addItem } = useCart();
  const location = useLocation();
  const navigate = useNavigate();

  const [state, setState] = useState({ loading: true, error: null, items: [] });
  const [notice, setNotice] = useState(location.state?.notice || "");
  const [filter, setFilter] = useState("all");
  const [busyId, setBusyId] = useState(null);
  const [counterAmounts, setCounterAmounts] = useState({});
  const [counterNotes, setCounterNotes] = useState({});
  const [confirmWithdrawId, setConfirmWithdrawId] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const load = useCallback(() => {
    setState((current) => ({ ...current, loading: true, error: null }));
    fetchNegotiations()
      .then((items) => setState({ loading: false, error: null, items: items || [] }))
      .catch((error) => setState({ loading: false, error: error.message, items: [] }));
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      navigate("/auth");
      return;
    }
    load();
  }, [isAuthenticated, load, navigate]);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  useNegotiationSocket(isAuthenticated, (payload) => {
    const updated = payload?.negotiation;
    if (!updated?.id) return;
    setState((current) => {
      const exists = current.items.some((item) => item.id === updated.id);
      const nextItems = exists
        ? current.items.map((item) => (item.id === updated.id ? updated : item))
        : [updated, ...current.items];
      return { ...current, items: nextItems };
    });
  });

  async function handleAction(negotiation, action, amount = null) {
    setBusyId(negotiation.id);
    setNotice("");
    setState((current) => ({ ...current, error: null }));
    try {
      let updated;
      if (action === "accept") {
        updated = await acceptNegotiation(negotiation.id);
      } else if (action === "reject") {
        updated = await rejectNegotiation(negotiation.id);
      } else if (action === "withdraw") {
        updated = await withdrawNegotiation(negotiation.id);
        setConfirmWithdrawId(null);
      } else {
        const note = counterNotes[negotiation.id] || "";
        updated = await counterNegotiation(negotiation.id, Number(amount), note);
        setCounterAmounts((prev) => ({ ...prev, [negotiation.id]: "" }));
        setCounterNotes((prev) => ({ ...prev, [negotiation.id]: "" }));
      }
      if (updated?.id) {
        setState((current) => ({
          ...current,
          items: current.items.map((item) => (item.id === updated.id ? updated : item)),
        }));
      } else {
        load();
      }
    } catch (error) {
      setState((current) => ({ ...current, error: error.message }));
    } finally {
      setBusyId(null);
    }
  }

  async function handleCheckout(negotiation) {
    setBusyId(negotiation.id);
    try {
      const product = await fetchProduct(negotiation.product);
      const variant = product.variants?.find((item) => item.id === negotiation.variant) || null;
      addItem(product, negotiation.quantity || 1, null, variant, {
        id: negotiation.id,
        accepted_price: negotiation.accepted_price,
        reserved_until: negotiation.reserved_until,
        quantity: negotiation.quantity || 1,
      });
      navigate("/panier");
    } catch (error) {
      setState((current) => ({ ...current, error: error.message }));
    } finally {
      setBusyId(null);
    }
  }

  const enriched = useMemo(() => {
    return state.items.map((neg) => {
      const isBuyer = neg.buyer_username === user?.username;
      const actionNeeded =
        (neg.status === "open" && neg.turn_username === user?.username) ||
        (neg.status === "accepted" && isBuyer);
      return { neg, isBuyer, actionNeeded };
    });
  }, [state.items, user?.username]);

  const counts = useMemo(() => {
    return {
      all: enriched.length,
      action: enriched.filter((e) => e.actionNeeded).length,
      waiting: enriched.filter((e) => e.neg.status === "open" && !e.actionNeeded).length,
      accepted: enriched.filter((e) => e.neg.status === "accepted").length,
      closed: enriched.filter((e) =>
        ["rejected", "expired", "withdrawn", "completed"].includes(e.neg.status)
      ).length,
    };
  }, [enriched]);

  const filtered = useMemo(() => {
    if (filter === "action") return enriched.filter((e) => e.actionNeeded);
    if (filter === "waiting") return enriched.filter((e) => e.neg.status === "open" && !e.actionNeeded);
    if (filter === "accepted") return enriched.filter((e) => e.neg.status === "accepted");
    if (filter === "closed") {
      return enriched.filter((e) =>
        ["rejected", "expired", "withdrawn", "completed"].includes(e.neg.status)
      );
    }
    return enriched;
  }, [enriched, filter]);

  return (
    <div className={cx("min-h-screen transition-colors duration-300", t.pageBg, t.textPrimary)}>
      <SiteHeader />
      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
        <SectionHeading
          title="Mes négociations"
          subtitle="Proposez, contre-offrez jusqu’à 5 fois avec un délai de 48 h par tour. Un accord réserve le prix pendant 24 h."
          t={t}
        />

        {notice && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
            {notice}
          </div>
        )}

        {state.error && (
          <div className="mt-4">
            <ErrorBlock message={state.error} t={t} />
          </div>
        )}

        {/* Segmented filter tabs */}
        <div
          role="tablist"
          aria-label="Filtrer les négociations"
          className={cx("mt-6 flex flex-wrap gap-1 rounded-xl border p-1", t.border, t.cardBg)}
        >
          {[
            ["all", `Toutes (${counts.all})`],
            ["action", `À traiter (${counts.action})`],
            ["waiting", `En attente (${counts.waiting})`],
            ["accepted", `Acceptées (${counts.accepted})`],
            ["closed", `Terminées (${counts.closed})`],
          ].map(([key, label]) => {
            const active = filter === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(key)}
                className={cx(
                  "min-h-9 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 transition",
                  active
                    ? "bg-indigo-600 text-white"
                    : cx(t.textMuted, "hover:text-indigo-600")
                )}
              >
                {label}
              </button>
            );
          })}
        </div>

        {state.loading ? (
          <LoadingBlock t={t} />
        ) : filtered.length === 0 ? (
          <div className={cx("mt-6 rounded-2xl border p-8 text-center text-sm", t.cardBorder, t.textMuted)}>
            {state.items.length === 0 ? (
              <>
                Aucune négociation pour le moment.{" "}
                <Link to="/catalogue" className="font-semibold text-indigo-600 hover:underline">
                  Explorer les annonces
                </Link>
              </>
            ) : (
              "Aucune négociation dans cette catégorie."
            )}
          </div>
        ) : (
          <div className="mt-6 flex flex-col gap-5">
            {filtered.map(({ neg, isBuyer }) => {
              const proposalEvents = (neg.events || []).filter((e) =>
                ["proposal", "counter_proposal"].includes(e.kind)
              );
              const latestProposal = proposalEvents.at(-1);
              const canRespond =
                neg.status === "open" &&
                (neg.turn_username
                  ? neg.turn_username === user?.username
                  : latestProposal?.actor_username !== user?.username);
              const counterParty = isBuyer ? neg.seller_username : neg.buyer_username;
              const statusMeta = STATUS_META[neg.status] || {
                label: neg.status,
                toneClass: t.textMuted,
              };
              const counterAmount = counterAmounts[neg.id] || "";
              const counterNote = counterNotes[neg.id] || "";
              const askingPrice = Number(neg.asking_price || 0);
              const latestOfferNum = Number(latestProposal?.amount || 0);
              const myPrevSellerCounter = !isBuyer
                ? proposalEvents
                    .filter((e) => e.actor_username === user?.username)
                    .map((e) => Number(e.amount))
                    .at(-1)
                : null;
              const ceiling = myPrevSellerCounter || askingPrice;
              const midpoint =
                latestOfferNum > 0 && ceiling > latestOfferNum
                  ? Number(((latestOfferNum + ceiling) / 2).toFixed(2))
                  : null;
              const myPrevBuyerOffer = isBuyer
                ? proposalEvents
                    .filter((e) => e.actor_username === user?.username)
                    .map((e) => Number(e.amount))
                    .at(-1) || 0
                : 0;
              const buyerMidpoint =
                isBuyer && latestOfferNum > myPrevBuyerOffer
                  ? Number(((myPrevBuyerOffer + latestOfferNum) / 2).toFixed(2))
                  : null;
              const suggestedMid = isBuyer ? buyerMidpoint : midpoint;

              return (
                <article
                  key={neg.id}
                  className={cx("rounded-2xl border p-4 sm:p-5", t.cardBorder, t.cardBg)}
                >
                  {/* Top Summary Header */}
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex min-w-0 flex-1 items-start gap-3.5">
                      <Link
                        to={`/produit/${neg.product}`}
                        className={cx("h-14 w-14 shrink-0 overflow-hidden rounded-xl border", t.border)}
                      >
                        {neg.product_image ? (
                          <img
                            src={optimizedImageUrl(neg.product_image, 200)}
                            alt={neg.product_title}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center bg-black/5">
                            <ImageOff className={cx("h-5 w-5", t.textMuted)} />
                          </div>
                        )}
                      </Link>
                      <div className="min-w-0 flex-1">
                        <Link
                          to={`/produit/${neg.product}`}
                          className={cx("block truncate text-base font-semibold hover:underline", t.textPrimary)}
                        >
                          {neg.product_title}
                        </Link>
                        <div className={cx("mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs", t.textMuted)}>
                          <span>
                            {isBuyer ? `Vendeur : @${neg.seller_username}` : `Acheteur : @${neg.buyer_username}`}
                          </span>
                          {neg.variant_label && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{neg.variant_label}</span>
                            </>
                          )}
                          {(neg.quantity || 1) > 1 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>Qté : {neg.quantity}</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className={cx("font-semibold", statusMeta.toneClass)}>
                            {statusMeta.label}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Right Price Block */}
                    <div className="text-right tabular-nums">
                      {askingPrice > 0 && (
                        <p className={cx("text-xs line-through", t.textMuted)}>
                          {formatPrice(askingPrice, neg.currency)}
                        </p>
                      )}
                      <p className={cx("font-mono text-lg font-semibold", t.textPrimary)}>
                        {formatPrice(neg.accepted_price || latestProposal?.amount || askingPrice, neg.currency)}
                      </p>
                      {neg.savings_percent > 0 && (
                        <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                          -{neg.savings_percent} % sur le prix
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Clean Hairline Timeline */}
                  <ol className={cx("mt-4 divide-y border-t text-sm", t.border)}>
                    {(neg.events || []).map((event) => (
                      <li
                        key={event.id}
                        className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <span className={cx("font-medium", t.textPrimary)}>
                            {event.actor_username || "Système"}
                          </span>
                          <span className={t.textMuted}>
                            {" · "}
                            {EVENT_LABELS[event.kind] || event.kind}
                          </span>
                          {event.amount != null && (
                            <span className={cx("font-mono font-semibold tabular-nums", t.textPrimary)}>
                              {" : "}
                              {formatPrice(event.amount, neg.currency)}
                            </span>
                          )}
                          {event.note && (
                            <p className={cx("mt-0.5 text-xs italic", t.textMuted)}>
                              « {event.note} »
                            </p>
                          )}
                        </div>
                        <time className={cx("text-xs tabular-nums", t.textMuted)} dateTime={event.created_at}>
                          {formatDate(event.created_at)}
                        </time>
                      </li>
                    ))}
                  </ol>

                  {/* Status / Countdown Footer */}
                  <div className={cx("mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs", t.border)}>
                    {neg.status === "open" ? (
                      <span className={cx("flex items-center gap-1.5 tabular-nums", t.textMuted)}>
                        <Clock3 className="h-3.5 w-3.5 shrink-0" />
                        {canRespond
                          ? `À vous de répondre · expire dans ${formatRemaining(neg.expires_at, nowMs)}`
                          : `En attente de @${counterParty} · expire dans ${formatRemaining(neg.expires_at, nowMs)}`}
                        {" · "}
                        {neg.proposal_count}/{neg.max_proposals} échanges
                      </span>
                    ) : neg.status === "accepted" ? (
                      <span className="flex items-center gap-1.5 font-medium text-emerald-700 tabular-nums dark:text-emerald-400">
                        <Clock3 className="h-3.5 w-3.5 shrink-0" />
                        Prix bloqué · reste {formatRemaining(neg.reserved_until, nowMs)} pour finaliser
                      </span>
                    ) : (
                      <span className={t.textMuted}>
                        {neg.proposal_count}/{neg.max_proposals} échanges effectués
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        navigate("/messages", {
                          state: {
                            startWith: {
                              username: counterParty,
                              productId: neg.product,
                              productTitle: neg.product_title,
                            },
                          },
                        })
                      }
                      className={cx("inline-flex items-center gap-1.5 font-semibold hover:text-indigo-600", t.textSecondary)}
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      Discuter avec @{counterParty}
                    </button>
                  </div>

                  {/* Buyer Checkout Action on Accepted */}
                  {neg.status === "accepted" && isBuyer && (
                    <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
                      <button
                        type="button"
                        onClick={() => handleCheckout(neg)}
                        disabled={busyId === neg.id}
                        className="flex min-h-11 items-center gap-2 rounded-full bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                      >
                        <ShoppingBag className="h-4 w-4" />
                        {busyId === neg.id
                          ? "Chargement…"
                          : `Commander · ${formatPrice(
                              Number(neg.accepted_price) * (neg.quantity || 1),
                              neg.currency
                            )}`}
                      </button>
                    </div>
                  )}

                  {/* Buyer Withdrawal While Waiting */}
                  {neg.status === "open" && isBuyer && !canRespond && (
                    <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
                      {confirmWithdrawId === neg.id ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={cx("text-xs", t.textMuted)}>Retirer cette proposition ?</span>
                          <button
                            type="button"
                            onClick={() => handleAction(neg, "withdraw")}
                            disabled={busyId === neg.id}
                            className="min-h-10 rounded-full bg-rose-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                          >
                            Confirmer le retrait
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmWithdrawId(null)}
                            className={cx("min-h-10 rounded-full border px-4 py-2 text-xs font-semibold", t.border, t.textSecondary)}
                          >
                            Annuler
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmWithdrawId(neg.id)}
                          disabled={busyId === neg.id}
                          className={cx("flex min-h-10 items-center gap-1.5 rounded-full border px-4 py-2 text-xs font-semibold hover:border-rose-500 hover:text-rose-600", t.border, t.textSecondary)}
                        >
                          <Ban className="h-3.5 w-3.5" /> Retirer mon offre
                        </button>
                      )}
                    </div>
                  )}

                  {/* Active Counterparty Actions (Accept / Reject / Counter + Midpoint) */}
                  {canRespond && (
                    <div className={cx("mt-4 flex flex-col gap-3 border-t pt-4", t.border)}>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleAction(neg, "accept")}
                          disabled={busyId === neg.id}
                          className="flex min-h-11 items-center justify-center gap-2 rounded-full bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          <Check className="h-4 w-4" />
                          Accepter {formatPrice(latestProposal?.amount, neg.currency)}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAction(neg, "reject")}
                          disabled={busyId === neg.id}
                          className={cx("flex min-h-11 items-center justify-center gap-2 rounded-full border px-4 py-2.5 text-sm font-semibold hover:border-rose-500 hover:text-rose-600 disabled:opacity-50", t.border, t.textPrimary)}
                        >
                          <X className="h-4 w-4" /> Refuser
                        </button>
                        {suggestedMid && neg.proposal_count < neg.max_proposals && (
                          <button
                            type="button"
                            onClick={() =>
                              setCounterAmounts((prev) => ({
                                ...prev,
                                [neg.id]: String(suggestedMid),
                              }))
                            }
                            className={cx("min-h-11 rounded-full border px-4 py-2.5 text-xs font-semibold tabular-nums hover:border-indigo-500", t.border, t.textSecondary)}
                          >
                            Couper en deux · {formatPrice(suggestedMid, neg.currency)}
                          </button>
                        )}
                      </div>

                      {neg.proposal_count < neg.max_proposals ? (
                        <form
                          className="grid grid-cols-1 gap-2 sm:grid-cols-[10rem_1fr_auto]"
                          onSubmit={(event) => {
                            event.preventDefault();
                            if (counterAmount) handleAction(neg, "counter", counterAmount);
                          }}
                        >
                          <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            value={counterAmount}
                            onChange={(e) =>
                              setCounterAmounts((cur) => ({ ...cur, [neg.id]: e.target.value }))
                            }
                            placeholder={`Montant (${neg.currency})`}
                            required
                            className={cx("min-h-11 rounded-xl border px-3.5 py-2 font-mono text-base sm:text-sm tabular-nums", t.inputBg, t.border, t.textPrimary)}
                          />
                          <input
                            type="text"
                            maxLength={280}
                            value={counterNote}
                            onChange={(e) =>
                              setCounterNotes((cur) => ({ ...cur, [neg.id]: e.target.value }))
                            }
                            placeholder="Message court (optionnel)"
                            className={cx("min-h-11 rounded-xl border px-3.5 py-2 text-base sm:text-sm", t.inputBg, t.border, t.textPrimary)}
                          />
                          <button
                            type="submit"
                            disabled={busyId === neg.id || !counterAmount}
                            className={cx("min-h-11 rounded-full border px-5 py-2.5 text-sm font-semibold hover:border-indigo-500 disabled:opacity-50", t.border, t.textPrimary)}
                          >
                            Contre-offrir
                          </button>
                        </form>
                      ) : (
                        <p className={cx("text-xs font-medium", t.textMuted)}>
                          Dernier échange atteint ({neg.max_proposals}/{neg.max_proposals}) : acceptez ou refusez cette offre finale.
                        </p>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </main>
      <SiteFooter t={t} />
    </div>
  );
}