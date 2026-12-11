import React, { useEffect, useState } from "react";
import { Ban, CheckCircle2, KeyRound, Plus, RotateCcw, Search, Shield, ShieldOff, Trash2, XCircle } from "lucide-react";
import { formatPrice } from "../../lib/format";
import { cx } from "../../styles/theme";

const ORDER_STATUS_LABELS = {
  pending: "En attente",
  paid: "Payée",
  shipped: "Expédiée",
  delivered: "Livrée",
  cancelled: "Annulée",
  disputed: "En litige",
  refunded: "Remboursée",
};

export function AdminUsersSection({
  users,
  currentUserId,
  filters,
  onFilterChange,
  onToggleSuspension,
  onToggleStaffRole,
  onRevokeSessions,
  actionBusy,
  t,
}) {
  return (
    <div className="flex flex-col gap-4">
      <div className={cx("flex flex-wrap items-center gap-3 rounded-xl border p-4", t.cardBorder, t.cardBg)}>
        <div className={cx("flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border px-3 py-2", t.inputBg, t.border)}>
          <Search className={cx("h-4 w-4 shrink-0", t.textMuted)} />
          <input
            type="search"
            value={filters.search}
            onChange={(e) => onFilterChange({ ...filters, search: e.target.value })}
            placeholder="Rechercher @pseudo, e-mail, boutique, téléphone…"
            className={cx("w-full bg-transparent text-sm outline-none", t.textPrimary)}
          />
        </div>
        <select
          value={filters.role}
          onChange={(e) => onFilterChange({ ...filters, role: e.target.value })}
          className={cx("rounded-lg border px-3 py-2 text-sm", t.inputBg, t.border, t.textPrimary)}
        >
          <option value="all">Tous les profils</option>
          <option value="staff">Administrateurs</option>
          <option value="professional">Commerçants pro</option>
          <option value="individual">Particuliers</option>
        </select>
        <select
          value={filters.status}
          onChange={(e) => onFilterChange({ ...filters, status: e.target.value })}
          className={cx("rounded-lg border px-3 py-2 text-sm", t.inputBg, t.border, t.textPrimary)}
        >
          <option value="all">Tous les statuts</option>
          <option value="active">Actifs</option>
          <option value="suspended">Suspendus</option>
          <option value="verified">E-mail vérifié</option>
          <option value="unverified">E-mail non vérifié</option>
        </select>
      </div>

      <div className={cx("overflow-hidden rounded-xl border", t.cardBorder, t.cardBg)}>
        {users.length === 0 ? (
          <p className={cx("p-8 text-center text-sm", t.textMuted)}>Aucun utilisateur trouvé pour ces critères.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className={cx("border-b text-xs", t.border, t.textMuted)}>
                  <th className="px-4 py-3 font-medium">Compte</th>
                  <th className="px-4 py-3 font-medium">Rôle & Type</th>
                  <th className="px-4 py-3 font-medium">Activité</th>
                  <th className="px-4 py-3 font-medium">État sécurité</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className={cx("divide-y", t.border)}>
                {users.map((u) => {
                  const isSelf = String(u.id) === String(currentUserId);
                  return (
                    <tr key={u.id}>
                      <td className="px-4 py-3">
                        <p className={cx("font-semibold", t.textPrimary)}>
                          @{u.username} {isSelf ? "(vous)" : ""}
                        </p>
                        <p className={cx("text-xs", t.textMuted)}>
                          {u.email} {u.city ? `· ${u.city}` : ""}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <span className={u.is_staff ? "font-semibold text-indigo-600" : t.textPrimary}>
                          {u.is_staff ? "Administrateur" : u.seller_type === "professional" ? "Commerçant pro" : "Membre"}
                        </span>
                        <p className={cx("mt-0.5", t.textMuted)}>
                          {u.is_email_verified ? "E-mail vérifié" : "E-mail en attente"}
                          {u.certifications?.length ? ` · ${u.certifications.length} certif.` : ""}
                        </p>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums">
                        <span>{u.listings_count} ann.</span>
                        <span className={t.textMuted}> · {u.orders_count} cmd</span>
                        {u.open_disputes_count > 0 && (
                          <p className="text-amber-600">{u.open_disputes_count} litige(s)</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {u.is_suspended ? (
                          <div>
                            <span className="font-semibold text-rose-600">Suspendu</span>
                            {u.suspension_reason && <p className={cx("mt-0.5 max-w-xs truncate", t.textMuted)}>{u.suspension_reason}</p>}
                          </div>
                        ) : (
                          <span className="font-semibold text-emerald-600">Actif</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => onRevokeSessions(u)}
                            title="Déconnecter immédiatement toutes les sessions actives"
                            className={cx("inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium", t.border, t.textPrimary)}
                          >
                            <KeyRound className="h-3.5 w-3.5" /> Sessions
                          </button>
                          {!isSelf && (
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => onToggleStaffRole(u)}
                              className={cx("inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium", t.border, t.textPrimary)}
                            >
                              {u.is_staff ? <ShieldOff className="h-3.5 w-3.5" /> : <Shield className="h-3.5 w-3.5" />}
                              {u.is_staff ? "Retirer admin" : "Nommer admin"}
                            </button>
                          )}
                          {!isSelf && !u.is_staff && (
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => onToggleSuspension(u.id, u.username, u.is_suspended)}
                              className={cx(
                                "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold",
                                t.border,
                                u.is_suspended ? "text-emerald-600" : "text-rose-600"
                              )}
                            >
                              {u.is_suspended ? <RotateCcw className="h-3.5 w-3.5" /> : <Ban className="h-3.5 w-3.5" />}
                              {u.is_suspended ? "Réactiver" : "Suspendre"}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function AdminProductsSection({ products, filters, onFilterChange, onModerateProduct, actionBusy, t }) {
  return (
    <div className="flex flex-col gap-4">
      <div className={cx("flex flex-wrap items-center gap-3 rounded-xl border p-4", t.cardBorder, t.cardBg)}>
        <div className={cx("flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border px-3 py-2", t.inputBg, t.border)}>
          <Search className={cx("h-4 w-4 shrink-0", t.textMuted)} />
          <input
            type="search"
            value={filters.search}
            onChange={(e) => onFilterChange({ ...filters, search: e.target.value })}
            placeholder="Rechercher par titre, ville ou vendeur…"
            className={cx("w-full bg-transparent text-sm outline-none", t.textPrimary)}
          />
        </div>
        <select
          value={filters.item_type}
          onChange={(e) => onFilterChange({ ...filters, item_type: e.target.value })}
          className={cx("rounded-lg border px-3 py-2 text-sm", t.inputBg, t.border, t.textPrimary)}
        >
          <option value="all">Produits & Services</option>
          <option value="product">Produits uniquement</option>
          <option value="service">Services uniquement</option>
        </select>
        <select
          value={filters.moderation}
          onChange={(e) => onFilterChange({ ...filters, moderation: e.target.value })}
          className={cx("rounded-lg border px-3 py-2 text-sm", t.inputBg, t.border, t.textPrimary)}
        >
          <option value="all">Tous les états</option>
          <option value="pending">En attente d'approbation</option>
          <option value="approved">Approuvées</option>
          <option value="rejected">Refusées</option>
          <option value="suspended">Suspendues</option>
          <option value="sold">Vendues</option>
        </select>
      </div>

      <div className={cx("overflow-hidden rounded-xl border", t.cardBorder, t.cardBg)}>
        {products.length === 0 ? (
          <p className={cx("p-8 text-center text-sm", t.textMuted)}>Aucune annonce correspondante.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className={cx("border-b text-xs", t.border, t.textMuted)}>
                  <th className="px-4 py-3 font-medium">Annonce</th>
                  <th className="px-4 py-3 font-medium">Vendeur</th>
                  <th className="px-4 py-3 font-medium">Prix</th>
                  <th className="px-4 py-3 font-medium">Modération</th>
                  <th className="px-4 py-3 text-right font-medium">Décision</th>
                </tr>
              </thead>
              <tbody className={cx("divide-y", t.border)}>
                {products.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3">
                      <p className={cx("font-semibold", t.textPrimary)}>{p.title}</p>
                      <p className={cx("text-xs", t.textMuted)}>
                        {p.item_type === "service" ? "Service" : "Produit"} · {p.category_name} · {p.city}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium">@{p.seller_username}</td>
                    <td className="px-4 py-3 font-mono text-xs font-semibold tabular-nums whitespace-nowrap">
                      {formatPrice(p.price, p.currency)}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {p.is_suspended ? (
                        <span className="font-semibold text-rose-600">Suspendue</span>
                      ) : p.moderation_status === "pending" ? (
                        <span className="font-semibold text-amber-600">En attente</span>
                      ) : p.moderation_status === "rejected" ? (
                        <span className="font-semibold text-rose-600">Refusée</span>
                      ) : (
                        <span className="font-semibold text-emerald-600">Approuvée</span>
                      )}
                      {p.moderation_reason && <p className={cx("mt-0.5 max-w-xs truncate", t.textMuted)}>{p.moderation_reason}</p>}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {(p.moderation_status !== "approved" || p.is_suspended) && (
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => onModerateProduct(p, p.is_suspended ? "unsuspend" : "approve")}
                            className={cx("inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold text-emerald-600", t.border)}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> {p.is_suspended ? "Rétablir" : "Approuver"}
                          </button>
                        )}
                        {!p.is_suspended && (
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => onModerateProduct(p, "suspend")}
                            className={cx("inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold text-rose-600", t.border)}
                          >
                            <Ban className="h-3.5 w-3.5" /> Suspendre
                          </button>
                        )}
                        {p.moderation_status === "pending" && (
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => onModerateProduct(p, "reject")}
                            className={cx("inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium text-amber-600", t.border)}
                          >
                            <XCircle className="h-3.5 w-3.5" /> Refuser
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function AdminOrdersSection({ orders, filters, onFilterChange, onModerateOrder, actionBusy, t }) {
  return (
    <div className="flex flex-col gap-4">
      <div className={cx("flex flex-wrap items-center gap-3 rounded-xl border p-4", t.cardBorder, t.cardBg)}>
        <div className={cx("flex min-w-[220px] flex-1 items-center gap-2 rounded-lg border px-3 py-2", t.inputBg, t.border)}>
          <Search className={cx("h-4 w-4 shrink-0", t.textMuted)} />
          <input
            type="search"
            value={filters.search}
            onChange={(e) => onFilterChange({ ...filters, search: e.target.value })}
            placeholder="N° commande, acheteur, vendeur, article…"
            className={cx("w-full bg-transparent text-sm outline-none", t.textPrimary)}
          />
        </div>
        <select
          value={filters.status}
          onChange={(e) => onFilterChange({ ...filters, status: e.target.value })}
          className={cx("rounded-lg border px-3 py-2 text-sm", t.inputBg, t.border, t.textPrimary)}
        >
          <option value="all">Tous les statuts</option>
          {Object.entries(ORDER_STATUS_LABELS).map(([val, lbl]) => (
            <option key={val} value={val}>{lbl}</option>
          ))}
        </select>
      </div>

      <div className={cx("overflow-hidden rounded-xl border", t.cardBorder, t.cardBg)}>
        {orders.length === 0 ? (
          <p className={cx("p-8 text-center text-sm", t.textMuted)}>Aucune commande trouvée.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className={cx("border-b text-xs", t.border, t.textMuted)}>
                  <th className="px-4 py-3 font-medium">Commande</th>
                  <th className="px-4 py-3 font-medium">Acheteur</th>
                  <th className="px-4 py-3 font-medium">Total</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                  <th className="px-4 py-3 text-right font-medium">Supervision</th>
                </tr>
              </thead>
              <tbody className={cx("divide-y", t.border)}>
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td className="px-4 py-3">
                      <p className={cx("font-mono text-xs font-semibold", t.textPrimary)}>#{o.id.slice(0, 8)}</p>
                      <p className={cx("text-xs", t.textMuted)}>
                        {o.items?.length || 0} article(s) ·{" "}
                        <span className="font-mono tabular-nums">{new Date(o.created_at).toLocaleDateString("fr-FR")}</span>
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium">@{o.buyer_username || "—"}</td>
                    <td className="px-4 py-3 font-mono text-xs font-semibold tabular-nums whitespace-nowrap">
                      {formatPrice(o.total_amount, o.currency)}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <span className={cx("font-semibold", ["cancelled", "refunded", "disputed"].includes(o.status) ? "text-rose-600" : o.status === "delivered" ? "text-emerald-600" : "text-amber-600")}>
                        {ORDER_STATUS_LABELS[o.status] || o.status}
                      </span>
                      {o.has_dispute && <span className={cx("ml-1.5 text-xs", t.textMuted)}>· Litige</span>}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {o.status === "pending" && (
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => onModerateOrder(o, "mark_paid")}
                            className={cx("rounded-lg border px-2.5 py-1.5 text-xs font-medium", t.border, t.textPrimary)}
                          >
                            Marquer payée
                          </button>
                        )}
                        {["pending", "paid", "shipped", "disputed"].includes(o.status) && (
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => onModerateOrder(o, "mark_delivered")}
                            className={cx("rounded-lg border px-2.5 py-1.5 text-xs font-medium text-emerald-600", t.border)}
                          >
                            Clore livrée
                          </button>
                        )}
                        {!["cancelled", "refunded"].includes(o.status) && (
                          <button
                            type="button"
                            disabled={actionBusy}
                            onClick={() => onModerateOrder(o, "refund")}
                            className={cx("rounded-lg border px-2.5 py-1.5 text-xs font-semibold text-rose-600", t.border)}
                          >
                            Rembourser
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export function AdminCategoriesSection({ categories, onCreateCategory, onDeleteCategory, actionBusy, t }) {
  const [name, setName] = useState("");
  const [categoryType, setCategoryType] = useState("product");
  const [error, setError] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    if (name.trim().length < 2) {
      setError("Nom requis (au moins 2 caractères).");
      return;
    }
    setError(null);
    await onCreateCategory({ name: name.trim(), category_type: categoryType });
    setName("");
  }

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={handleSubmit} className={cx("flex flex-wrap items-end gap-3 rounded-xl border p-4", t.cardBorder, t.cardBg)}>
        <label className="flex min-w-[220px] flex-1 flex-col gap-1 text-xs font-medium">
          <span className={t.textPrimary}>Nouvelle catégorie</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex. Véhicules & Mobilité"
            className={cx("rounded-lg border px-3 py-2 text-sm", t.inputBg, t.border, t.textPrimary)}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium">
          <span className={t.textPrimary}>Type</span>
          <select
            value={categoryType}
            onChange={(e) => setCategoryType(e.target.value)}
            className={cx("rounded-lg border px-3 py-2 text-sm", t.inputBg, t.border, t.textPrimary)}
          >
            <option value="product">Produit</option>
            <option value="service">Service</option>
          </select>
        </label>
        <button
          type="submit"
          disabled={actionBusy}
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" /> Ajouter
        </button>
        {error && <p className="w-full text-xs font-medium text-rose-600">{error}</p>}
      </form>

      <div className={cx("overflow-hidden rounded-xl border", t.cardBorder, t.cardBg)}>
        <table className="w-full text-left text-sm">
          <thead>
            <tr className={cx("border-b text-xs", t.border, t.textMuted)}>
              <th className="px-4 py-3 font-medium">Nom</th>
              <th className="px-4 py-3 font-medium">Slug</th>
              <th className="px-4 py-3 font-medium">Type</th>
              <th className="px-4 py-3 font-medium">Annonces</th>
              <th className="px-4 py-3 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody className={cx("divide-y", t.border)}>
            {categories.map((cat) => (
              <tr key={cat.id}>
                <td className={cx("px-4 py-3 font-semibold", t.textPrimary)}>{cat.name}</td>
                <td className={cx("px-4 py-3 font-mono text-xs", t.textMuted)}>{cat.slug}</td>
                <td className="px-4 py-3 text-xs">{cat.category_type === "service" ? "Service" : "Produit"}</td>
                <td className="px-4 py-3 font-mono text-xs tabular-nums">{cat.product_count ?? 0}</td>
                <td className="px-4 py-3 text-right">
                  <button
                    type="button"
                    disabled={actionBusy || (cat.product_count ?? 0) > 0}
                    onClick={() => onDeleteCategory(cat.id)}
                    title={(cat.product_count ?? 0) > 0 ? "Utilisée par des annonces" : "Supprimer"}
                    className={cx("inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium text-rose-600 disabled:opacity-40", t.border)}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Supprimer
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminGovernanceSection({
  settings,
  auditLogs,
  auditFilter,
  onAuditFilterChange,
  onSaveSettings,
  actionBusy,
  t,
}) {
  const [form, setForm] = useState(
    settings || {
      commission_rate_percent: 5,
      auto_approve_listings: true,
      negotiation_floor_percent: 60,
      negotiation_max_offers_per_day: 15,
      loyalty_max_redemption_percent: 20,
      maintenance_banner: "",
    }
  );
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (settings) {
      setForm(settings);
    }
  }, [settings]);

  async function handleSubmit(e) {
    e.preventDefault();
    setSavedNotice(false);
    await onSaveSettings(form);
    setSavedNotice(true);
  }

  return (
    <div className="flex flex-col gap-6">
      <form onSubmit={handleSubmit} className={cx("rounded-xl border p-5", t.cardBorder, t.cardBg)}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className={cx("text-base font-semibold", t.textPrimary)}>Règles commerciales & sécurité</h2>
            <p className={cx("text-xs", t.textMuted)}>
              Paramètres appliqués en temps réel sur les nouvelles annonces, négociations et commandes.
            </p>
          </div>
          {savedNotice && <span className="text-xs font-semibold text-emerald-600">Paramètres enregistrés</span>}
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex flex-col gap-1 text-xs font-medium">
            <span className={t.textPrimary}>Commission plateforme (%)</span>
            <input
              type="number"
              min="0"
              max="30"
              step="0.5"
              value={form.commission_rate_percent}
              onChange={(e) => setForm({ ...form, commission_rate_percent: Number(e.target.value) })}
              className={cx("rounded-lg border px-3 py-2 text-sm font-mono tabular-nums", t.inputBg, t.border, t.textPrimary)}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium">
            <span className={t.textPrimary}>Plancher négociation (%)</span>
            <input
              type="number"
              min="30"
              max="95"
              value={form.negotiation_floor_percent}
              onChange={(e) => setForm({ ...form, negotiation_floor_percent: Number(e.target.value) })}
              className={cx("rounded-lg border px-3 py-2 text-sm font-mono tabular-nums", t.inputBg, t.border, t.textPrimary)}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium">
            <span className={t.textPrimary}>Quota offres / 24 h</span>
            <input
              type="number"
              min="1"
              max="50"
              value={form.negotiation_max_offers_per_day}
              onChange={(e) => setForm({ ...form, negotiation_max_offers_per_day: Number(e.target.value) })}
              className={cx("rounded-lg border px-3 py-2 text-sm font-mono tabular-nums", t.inputBg, t.border, t.textPrimary)}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium">
            <span className={t.textPrimary}>Plafond fidélité (%)</span>
            <input
              type="number"
              min="0"
              max="50"
              value={form.loyalty_max_redemption_percent}
              onChange={(e) => setForm({ ...form, loyalty_max_redemption_percent: Number(e.target.value) })}
              className={cx("rounded-lg border px-3 py-2 text-sm font-mono tabular-nums", t.inputBg, t.border, t.textPrimary)}
            />
          </label>
        </div>

        <label className="mt-4 flex flex-col gap-1 text-xs font-medium">
          <span className={t.textPrimary}>Message d'information / bannière de maintenance (optionnel)</span>
          <input
            type="text"
            maxLength={280}
            value={form.maintenance_banner || ""}
            onChange={(e) => setForm({ ...form, maintenance_banner: e.target.value })}
            placeholder="Ex. Opération de maintenance programmée dimanche à 02h00 UTC"
            className={cx("rounded-lg border px-3 py-2 text-sm", t.inputBg, t.border, t.textPrimary)}
          />
        </label>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={Boolean(form.auto_approve_listings)}
              onChange={(e) => setForm({ ...form, auto_approve_listings: e.target.checked })}
              className="rounded border-slate-300"
            />
            <span className={t.textPrimary}>Publication directe des nouvelles annonces (sinon file d'attente modération)</span>
          </label>
          <button
            type="submit"
            disabled={actionBusy}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            Enregistrer les règles
          </button>
        </div>
      </form>

      <section className={cx("overflow-hidden rounded-xl border", t.cardBorder, t.cardBg)}>
        <div className={cx("flex flex-wrap items-center justify-between gap-3 border-b px-5 py-3.5", t.border)}>
          <h2 className={cx("text-sm font-semibold", t.textPrimary)}>Journal d'audit sécurité & modération</h2>
          <div className="flex items-center gap-2">
            <input
              type="search"
              value={auditFilter.search}
              onChange={(e) => onAuditFilterChange({ ...auditFilter, search: e.target.value })}
              placeholder="Filtrer par opérateur, action, cible…"
              className={cx("rounded-lg border px-3 py-1.5 text-xs", t.inputBg, t.border, t.textPrimary)}
            />
            <select
              value={auditFilter.target_type}
              onChange={(e) => onAuditFilterChange({ ...auditFilter, target_type: e.target.value })}
              className={cx("rounded-lg border px-2.5 py-1.5 text-xs", t.inputBg, t.border, t.textPrimary)}
            >
              <option value="all">Toutes cibles</option>
              <option value="user">Utilisateurs</option>
              <option value="product">Annonces</option>
              <option value="order">Commandes</option>
              <option value="dispute">Litiges</option>
              <option value="verification">KYC</option>
              <option value="settings">Règles</option>
            </select>
          </div>
        </div>
        {auditLogs.length === 0 ? (
          <p className={cx("p-6 text-center text-sm", t.textMuted)}>Aucune entrée d'audit correspondante.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className={cx("border-b text-xs", t.border, t.textMuted)}>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Admin</th>
                  <th className="px-4 py-3 font-medium">Action</th>
                  <th className="px-4 py-3 font-medium">Cible</th>
                  <th className="px-4 py-3 font-medium">Motif</th>
                  <th className="px-4 py-3 font-medium">IP</th>
                </tr>
              </thead>
              <tbody className={cx("divide-y", t.border)}>
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className={cx("whitespace-nowrap px-4 py-2.5 font-mono text-xs tabular-nums", t.textMuted)}>
                      {new Date(log.created_at).toLocaleString("fr-FR")}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-xs font-semibold">@{log.actor_username}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs">{log.action}</td>
                    <td className="px-4 py-2.5 text-xs">{log.target_label || log.target_id}</td>
                    <td className={cx("px-4 py-2.5 text-xs", t.textMuted)}>{log.reason || "—"}</td>
                    <td className={cx("whitespace-nowrap px-4 py-2.5 font-mono text-xs", t.textMuted)}>{log.ip || "—"}</td>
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
