import React, { useState } from "react";
import { Check, ImagePlus, RotateCcw, Sparkles, Trash2, X } from "lucide-react";
import { uploadToCloudinary } from "../../lib/cloudinary";
import { cx } from "../../styles/theme";
import { PROFILE_ACCENT_THEMES, PROFILE_LAYOUT_OPTIONS } from "./profileThemes";

export function ProfileCustomizerPanel({
  draft,
  onChangeDraft,
  products = [],
  isProfessional,
  t,
  onSave,
  onReset,
  onClose,
  saving,
  error,
}) {
  const [uploadingCover, setUploadingCover] = useState(false);
  const [uploadError, setUploadError] = useState("");

  function updateField(field, value) {
    onChangeDraft((prev) => ({ ...prev, [field]: value }));
  }

  function updateSection(key, checked) {
    onChangeDraft((prev) => ({
      ...prev,
      profile_sections: {
        ...(prev.profile_sections || {}),
        [key]: checked,
      },
    }));
  }

  function updateLink(key, value) {
    onChangeDraft((prev) => ({
      ...prev,
      profile_links: {
        ...(prev.profile_links || {}),
        [key]: value,
      },
    }));
  }

  function toggleFeatured(productId) {
    onChangeDraft((prev) => {
      const current = Array.isArray(prev.profile_featured_ids) ? prev.profile_featured_ids : [];
      if (current.includes(productId)) {
        return { ...prev, profile_featured_ids: current.filter((id) => id !== productId) };
      }
      if (current.length >= 3) {
        return { ...prev, profile_featured_ids: [...current.slice(1), productId] };
      }
      return { ...prev, profile_featured_ids: [...current, productId] };
    });
  }

  async function handleCoverUpload(file) {
    if (!file) return;
    setUploadingCover(true);
    setUploadError("");
    try {
      const url = await uploadToCloudinary(file);
      updateField("shop_cover_url", url);
    } catch (err) {
      setUploadError(err?.message || "Impossible d'envoyer la bannière.");
    } finally {
      setUploadingCover(false);
    }
  }

  const inputClass = cx(
    "w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none transition focus:border-indigo-500",
    t.inputBg,
    t.border,
    t.textPrimary
  );

  const featuredIds = Array.isArray(draft.profile_featured_ids) ? draft.profile_featured_ids : [];
  const sections = draft.profile_sections || {};
  const links = draft.profile_links || {};

  return (
    <section
      aria-label="Personnaliser ma page publique"
      className={cx("mb-8 rounded-2xl border p-5 sm:p-6", t.cardBorder, t.cardBg)}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b pb-4 dark:border-slate-800">
        <div>
          <h2 className={cx("flex items-center gap-2 text-base font-semibold", t.textPrimary)}>
            <Sparkles className="h-4 w-4 text-indigo-500" />
            Personnaliser ma page publique
          </h2>
          <p className={cx("mt-1 text-sm", t.textMuted)}>
            Toutes les options sont facultatives : prévisualisez en direct puis enregistrez si vous le souhaitez.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer la personnalisation"
          className={cx("rounded-lg border p-2 transition hover:opacity-80", t.border, t.textMuted)}
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {(error || uploadError) && (
        <div className="mt-4 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
          {error || uploadError}
        </div>
      )}

      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Column 1: Visual Theme, Layout, Banner */}
        <div className="flex flex-col gap-5">
          <div>
            <span className={cx("mb-2 block text-xs font-semibold uppercase tracking-wide", t.textMuted)}>
              Couleur d&apos;accent de votre page
            </span>
            <div className="flex flex-wrap gap-2.5">
              {Object.values(PROFILE_ACCENT_THEMES).map((themeItem) => {
                const selected = (draft.profile_theme || "indigo") === themeItem.id;
                return (
                  <button
                    key={themeItem.id}
                    type="button"
                    onClick={() => updateField("profile_theme", themeItem.id)}
                    className={cx(
                      "inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition whitespace-nowrap",
                      selected
                        ? "border-indigo-500 bg-indigo-50/70 text-slate-900 dark:bg-indigo-950/50 dark:text-white"
                        : cx(t.border, t.textSecondary)
                    )}
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-full"
                      style={{ backgroundColor: themeItem.swatch }}
                    />
                    {themeItem.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className={cx("mb-2 block text-xs font-semibold uppercase tracking-wide", t.textMuted)}>
              Disposition du catalogue
            </span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {PROFILE_LAYOUT_OPTIONS.map((opt) => {
                const active = (draft.profile_layout || "grid") === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => updateField("profile_layout", opt.id)}
                    className={cx(
                      "rounded-xl border p-3 text-left transition",
                      active
                        ? "border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40"
                        : cx(t.border, "hover:border-slate-400")
                    )}
                  >
                    <span className={cx("block text-xs font-semibold", t.textPrimary)}>
                      {opt.label}
                    </span>
                    <span className={cx("mt-0.5 block text-[11px]", t.textMuted)}>
                      {opt.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className={cx("mb-2 block text-xs font-semibold uppercase tracking-wide", t.textMuted)}>
              Bannière de couverture (optionnelle)
            </span>
            <div className="flex flex-wrap items-center gap-2.5">
              <label
                className={cx(
                  "inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition hover:border-indigo-500",
                  t.border,
                  t.textPrimary
                )}
              >
                <ImagePlus className="h-4 w-4" />
                {uploadingCover ? "Envoi en cours…" : draft.shop_cover_url ? "Changer la bannière" : "Ajouter une bannière"}
                <input
                  type="file"
                  accept="image/*"
                  disabled={uploadingCover}
                  onChange={(e) => handleCoverUpload(e.target.files?.[0])}
                  className="sr-only"
                />
              </label>
              {draft.shop_cover_url && (
                <button
                  type="button"
                  onClick={() => updateField("shop_cover_url", "")}
                  className={cx("inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium text-rose-600", t.border)}
                >
                  <Trash2 className="h-3.5 w-3.5" /> Retirer
                </button>
              )}
            </div>
          </div>

          <div>
            <span className={cx("mb-2 block text-xs font-semibold uppercase tracking-wide", t.textMuted)}>
              Sections visibles aux visiteurs
            </span>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {[
                ["show_stats", "Indicateurs (note, ventes)"],
                ["show_bio", "Présentation / À propos"],
                ["show_delivery", "Modes de livraison"],
                ["show_reviews", "Avis clients"],
              ].map(([key, label]) => (
                <label
                  key={key}
                  className={cx("flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs font-medium", t.border, t.textPrimary)}
                >
                  <input
                    type="checkbox"
                    checked={sections[key] !== false}
                    onChange={(e) => updateSection(key, e.target.checked)}
                    className="h-4 w-4 accent-indigo-600"
                  />
                  {label}
                </label>
              ))}
            </div>
          </div>
        </div>

        {/* Column 2: Tagline, Hours, Presentation, Links, Featured items */}
        <div className="flex flex-col gap-4">
          <label className="block">
            <span className={cx("mb-1 block text-xs font-semibold uppercase tracking-wide", t.textMuted)}>
              Phrase d&apos;accroche (optionnelle)
            </span>
            <input
              type="text"
              maxLength={140}
              value={draft.profile_tagline || ""}
              onChange={(e) => updateField("profile_tagline", e.target.value)}
              placeholder="Ex. Livraison rapide à Kinshasa · Produits garantis"
              className={inputClass}
            />
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block">
              <span className={cx("mb-1 block text-xs font-semibold uppercase tracking-wide", t.textMuted)}>
                Disponibilité / Horaires
              </span>
              <input
                type="text"
                maxLength={100}
                value={draft.profile_hours || ""}
                onChange={(e) => updateField("profile_hours", e.target.value)}
                placeholder="Ex. Lun–Sam · 8h–18h"
                className={inputClass}
              />
            </label>
            <label className="block">
              <span className={cx("mb-1 block text-xs font-semibold uppercase tracking-wide", t.textMuted)}>
                Site web (optionnel)
              </span>
              <input
                type="url"
                value={links.website || ""}
                onChange={(e) => updateLink("website", e.target.value)}
                placeholder="https://maboutique.cd"
                className={inputClass}
              />
            </label>
          </div>

          <label className="block">
            <span className={cx("mb-1 block text-xs font-semibold uppercase tracking-wide", t.textMuted)}>
              {isProfessional ? "Présentation de la boutique" : "À propos de vous"}
            </span>
            <textarea
              rows={2}
              value={isProfessional ? draft.shop_description || "" : draft.bio || ""}
              onChange={(e) =>
                updateField(isProfessional ? "shop_description" : "bio", e.target.value)
              }
              placeholder="Présentez votre activité, vos garanties ou votre manière de travailler…"
              className={inputClass}
            />
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              ["instagram", "Instagram", "@maboutique"],
              ["facebook", "Facebook", "@maboutique"],
              ["tiktok", "TikTok", "@maboutique"],
            ].map(([key, label, placeholder]) => (
              <label key={key} className="block">
                <span className={cx("mb-1 block text-xs font-semibold uppercase tracking-wide", t.textMuted)}>
                  {label}
                </span>
                <input
                  type="text"
                  value={links[key] || ""}
                  onChange={(e) => updateLink(key, e.target.value)}
                  placeholder={placeholder}
                  className={inputClass}
                />
              </label>
            ))}
          </div>

          {products.length > 0 && (
            <div>
              <span className={cx("mb-2 block text-xs font-semibold uppercase tracking-wide", t.textMuted)}>
                Articles épinglés en vitrine ({featuredIds.length}/3)
              </span>
              <div className="flex max-h-32 flex-wrap gap-2 overflow-y-auto py-0.5">
                {products.slice(0, 12).map((item) => {
                  const picked = featuredIds.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleFeatured(item.id)}
                      className={cx(
                        "inline-flex max-w-[210px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition",
                        picked
                          ? "border-indigo-500 bg-indigo-600 text-white"
                          : cx(t.border, t.textSecondary)
                      )}
                    >
                      {picked && <Check className="h-3 w-3 shrink-0" />}
                      <span className="truncate">{item.title}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t pt-4 dark:border-slate-800">
        <button
          type="button"
          onClick={onReset}
          disabled={saving || uploadingCover}
          className={cx("inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition hover:opacity-80 disabled:opacity-50", t.border, t.textMuted)}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Réinitialiser par défaut
        </button>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className={cx("rounded-xl border px-4 py-2 text-sm font-medium", t.border, t.textPrimary)}
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={onSave}
            disabled={saving || uploadingCover}
            className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving ? "Enregistrement…" : "Enregistrer la page"}
          </button>
        </div>
      </div>
    </section>
  );
}
