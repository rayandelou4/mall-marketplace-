import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, Camera, ImagePlus, RotateCcw, Search, SlidersHorizontal, X } from "lucide-react";
import { SiteHeader } from "../components/layout/SiteHeader";
import { SiteFooter } from "../components/layout/SiteFooter";
import { ProductCard } from "../components/catalog/ProductCard";
import { SectionHeading, LoadingBlock, ErrorBlock } from "../components/ui/StatusBlocks";
import { useTheme } from "../features/theme/ThemeContext";
import { useAuth } from "../features/auth/AuthContext";
import { fetchCategories, fetchProductsPaginated, toggleFavorite, saveSearch } from "../features/catalog/api";
import { searchProductsByImage } from "../features/catalog/visualSearchApi";
import { cx } from "../styles/theme";

const CONDITIONS = [
  { value: "neuf", label: "Neuf" },
  { value: "comme_neuf", label: "Comme neuf" },
  { value: "bon_etat", label: "Bon état" },
  { value: "satisfaisant", label: "Satisfaisant" },
  { value: "a_reconditionner", label: "À reconditionner" },
];

// Valeur par défaut de REST_FRAMEWORK["PAGE_SIZE"] dans settings.py.
const PAGE_SIZE = 20;

function flattenCategories(items) {
  return items.flatMap((category) => [category, ...flattenCategories(category.children || [])]);
}

function writeFilters(searchParams, setSearchParams, values) {
  const next = new URLSearchParams(searchParams);
  Object.entries(values).forEach(([key, value]) => {
    const normalized = typeof value === "string" ? value.trim() : value;
    if (normalized) next.set(key, normalized);
    else next.delete(key);
  });
  next.delete("page");
  setSearchParams(next);
}

export default function CatalogPage() {
  const { t } = useTheme();
  const { isAuthenticated } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const filters = useMemo(
    () => ({
      search: searchParams.get("search") || "",
      category: searchParams.get("category") || "",
      city: searchParams.get("city") || "",
      condition: searchParams.get("condition") || "",
      item_type: searchParams.get("item_type") || "",
      price_min: searchParams.get("price_min") || "",
      price_max: searchParams.get("price_max") || "",
      currency: searchParams.get("currency") || "",
      seller_type: searchParams.get("seller_type") || "",
      available: searchParams.get("available") || "",
      ordering: searchParams.get("ordering") || "-created_at",
      page: Math.max(1, Number(searchParams.get("page") || 1) || 1),
    }),
    [searchParams]
  );

  const [categories, setCategories] = useState([]);
  const [state, setState] = useState({ loading: true, error: null, results: [], count: 0 });
  const [saveNotice, setSaveNotice] = useState(null);
  const [searchDraft, setSearchDraft] = useState(filters.search);
  const [cityDraft, setCityDraft] = useState(filters.city);
  const [searchMode, setSearchMode] = useState(() =>
    searchParams.get("visual") === "1" ? "visual" : "text"
  ); // "text" | "visual"
  const [showFilters, setShowFilters] = useState(false);
  const [visualSearchImage, setVisualSearchImage] = useState(null);
  const [visualSearchPreview, setVisualSearchPreview] = useState("");
  const [visualSearchMeta, setVisualSearchMeta] = useState(null);
  const [visualSearchResults, setVisualSearchResults] = useState(null);
  const [visualSearchLoading, setVisualSearchLoading] = useState(false);
  const [visualSearchError, setVisualSearchError] = useState(null);
  const visualSearchRequestId = useRef(0);
  const flatCategories = useMemo(() => flattenCategories(categories), [categories]);
  const availableCategories = filters.item_type
    ? flatCategories.filter((category) => category.category_type === filters.item_type)
    : flatCategories;

  const filterError = useMemo(() => {
    const hasMinimum = filters.price_min !== "";
    const hasMaximum = filters.price_max !== "";
    const minimum = Number(filters.price_min);
    const maximum = Number(filters.price_max);
    if (hasMinimum && (!Number.isFinite(minimum) || minimum < 0)) return "Le prix minimum doit être un nombre positif ou nul.";
    if (hasMaximum && (!Number.isFinite(maximum) || maximum < 0)) return "Le prix maximum doit être un nombre positif ou nul.";
    if (hasMinimum && hasMaximum && minimum > maximum) return "Le prix minimum ne peut pas dépasser le prix maximum.";
    if ((hasMinimum || hasMaximum) && !filters.currency) return "Choisissez une devise pour filtrer par prix.";
    return null;
  }, [filters]);

  useEffect(() => {
    fetchCategories().then(setCategories).catch(() => {});
  }, []);

  useEffect(() => {
    if (searchParams.get("visual") === "1") {
      setSearchMode("visual");
    }
  }, [searchParams]);

  useEffect(() => {
    if (!visualSearchImage) {
      setVisualSearchPreview("");
      return undefined;
    }
    const previewUrl = URL.createObjectURL(visualSearchImage);
    setVisualSearchPreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [visualSearchImage]);

  useEffect(() => setSearchDraft(filters.search), [filters.search]);
  useEffect(() => setCityDraft(filters.city), [filters.city]);

  useEffect(() => {
    const normalizedSearch = searchDraft.trim().replace(/\s+/g, " ");
    const normalizedCity = cityDraft.trim().replace(/\s+/g, " ");
    if (normalizedSearch === filters.search && normalizedCity === filters.city) return undefined;
    const timeout = window.setTimeout(() => writeFilters(searchParams, setSearchParams, {
      search: normalizedSearch,
      city: normalizedCity,
    }), 400);
    return () => window.clearTimeout(timeout);
  }, [searchDraft, cityDraft, filters.search, filters.city, searchParams, setSearchParams]);

  useEffect(() => {
    if (filterError) {
      setState((s) => ({ ...s, loading: false, error: null }));
      return undefined;
    }
    let cancelled = false;
    setState((s) => ({ ...s, loading: true }));
    fetchProductsPaginated(filters)
      .then((data) => {
        if (cancelled) return;
        setState({ loading: false, error: null, results: data.results || [], count: data.count || 0 });
      })
      .catch((err) => {
        if (!cancelled) setState((s) => ({ ...s, loading: false, error: err.message }));
      });
    return () => {
      cancelled = true;
    };
  }, [filters, filterError]);

  function updateFilter(key, value) {
    writeFilters(searchParams, setSearchParams, { [key]: value });
  }

  function updateItemType(value) {
    const currentCategory = flatCategories.find((category) => category.id === filters.category);
    writeFilters(searchParams, setSearchParams, {
      item_type: value,
      category: value && currentCategory?.category_type !== value ? "" : filters.category,
    });
  }

  function applySearch(event) {
    event.preventDefault();
    writeFilters(searchParams, setSearchParams, {
      search: searchDraft.replace(/\s+/g, " ").trim(),
      city: cityDraft.replace(/\s+/g, " ").trim(),
    });
  }

  function resetFilters() {
    setSearchDraft("");
    setCityDraft("");
    setSearchParams({});
  }

  function goToPage(page) {
    const next = new URLSearchParams(searchParams);
    next.set("page", String(page));
    setSearchParams(next);
  }

  async function handleToggleFavorite(product) {
    if (!isAuthenticated) {
      window.location.href = "/auth";
      return;
    }
    try {
      await toggleFavorite(product.id);
    } catch {
      /* pas critique pour la navigation */
    }
  }

  async function handleSaveSearch() {
    try {
      await saveSearch(filters.search || "Recherche sans nom", filters);
      setSaveNotice("Recherche enregistrée.");
    } catch (err) {
      setSaveNotice(err.message);
    }
  }

  async function handleVisualSearch(event) {
    event.preventDefault();
    if (!visualSearchImage) return;
    const requestId = ++visualSearchRequestId.current;
    setVisualSearchLoading(true);
    setVisualSearchError(null);
    setVisualSearchResults(null);
    setVisualSearchMeta(null);
    try {
      const response = await searchProductsByImage(visualSearchImage);
      if (requestId === visualSearchRequestId.current) {
        setVisualSearchResults(response.results || []);
        setVisualSearchMeta({
          detected_label: response.detected_label || "",
          keywords: response.keywords || [],
        });
      }
    } catch (error) {
      if (requestId === visualSearchRequestId.current) setVisualSearchError(error.message);
    } finally {
      if (requestId === visualSearchRequestId.current) setVisualSearchLoading(false);
    }
  }

  function handleVisualImageChange(file) {
    visualSearchRequestId.current += 1;
    setVisualSearchResults(null);
    setVisualSearchMeta(null);
    setVisualSearchError(null);
    setVisualSearchLoading(false);
    if (!file) {
      setVisualSearchImage(null);
      return;
    }
    if (!file.type.startsWith("image/")) {
      setVisualSearchError("Sélectionnez un fichier image.");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setVisualSearchError("La photo ne peut pas dépasser 8 Mo.");
      return;
    }
    setVisualSearchImage(file);
  }

  const totalPages = Math.max(1, Math.ceil(state.count / PAGE_SIZE));
  const inputClass = cx("w-full min-w-0 rounded-xl border px-3 py-2 text-sm", t.border, t.cardBg, t.textPrimary);
  const activeFilters = [
    filters.search && { key: "search", label: `Recherche : ${filters.search}` },
    filters.category && { key: "category", label: `Catégorie : ${flatCategories.find((item) => item.id === filters.category)?.name || "sélectionnée"}` },
    filters.item_type && { key: "item_type", label: filters.item_type === "service" ? "Services" : "Produits" },
    filters.condition && { key: "condition", label: `État : ${CONDITIONS.find((item) => item.value === filters.condition)?.label || filters.condition}` },
    filters.city && { key: "city", label: `Ville : ${filters.city}` },
    filters.price_min && { key: "price_min", label: `Dès ${filters.price_min} ${filters.currency}` },
    filters.price_max && { key: "price_max", label: `Jusqu'à ${filters.price_max} ${filters.currency}` },
    filters.currency && { key: "currency", label: `Devise : ${filters.currency}` },
    filters.seller_type && { key: "seller_type", label: filters.seller_type === "professional" ? "Commerçant professionnel" : "Particulier" },
    filters.available === "true" && { key: "available", label: "Disponibles uniquement" },
  ].filter(Boolean);
  const catalogTitle = filters.item_type === "product"
    ? "Produits"
    : filters.item_type === "service" ? "Services" : "Produits et services";

  return (
    <div className={cx("min-h-screen transition-colors duration-300", t.pageBg, t.textPrimary)}>
      <SiteHeader initialSearch={filters.search} />

      <div className="mx-auto min-w-0 max-w-7xl px-4 py-10 sm:px-6">
        <SectionHeading
          eyebrow={filters.search ? `Résultats pour « ${filters.search} »` : null}
          title={catalogTitle}
          subtitle={`${state.count} ${filters.item_type === "service" ? "service" : filters.item_type === "product" ? "produit" : "annonce"}${state.count > 1 ? "s" : ""}`}
          t={t}
        />

        {/* Espace de recherche unifié */}
        <div className={cx("mb-6 rounded-2xl border p-4 sm:p-5", t.cardBorder, t.cardBg)}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className={cx("inline-flex rounded-xl border p-1", t.border, t.inputBg)} role="tablist" aria-label="Mode de recherche">
              <button
                type="button"
                role="tab"
                aria-selected={searchMode === "text"}
                onClick={() => setSearchMode("text")}
                className={cx(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap",
                  searchMode === "text" ? "bg-indigo-600 text-white" : t.textMuted
                )}
              >
                <Search className="h-3.5 w-3.5" /> Par mots-clés
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={searchMode === "visual"}
                onClick={() => setSearchMode("visual")}
                className={cx(
                  "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap",
                  searchMode === "visual" ? "bg-indigo-600 text-white" : t.textMuted
                )}
              >
                <Camera className="h-3.5 w-3.5" /> Par photo (IA)
              </button>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowFilters((v) => !v)}
                className={cx(
                  "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition hover:border-indigo-400 lg:hidden",
                  t.border,
                  t.textPrimary
                )}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                {showFilters ? "Masquer filtres" : "Filtres"}
              </button>
              <Link
                to="/assistant-achat"
                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline whitespace-nowrap"
              >
                Assistant d’achat <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          {searchMode === "text" ? (
            <form onSubmit={applySearch} className={cx("flex min-w-0 items-center gap-2 rounded-xl border px-3 py-2", t.border, t.inputBg)} role="search">
              <Search className={cx("h-4 w-4 shrink-0", t.textMuted)} aria-hidden="true" />
              <input
                type="search"
                value={searchDraft}
                onChange={(event) => setSearchDraft(event.target.value)}
                placeholder="Rechercher un produit, un service, une catégorie…"
                aria-label="Rechercher dans le catalogue"
                className={cx("min-w-0 flex-1 bg-transparent text-sm outline-none", t.textPrimary)}
              />
              {searchDraft && (
                <button type="button" onClick={() => { setSearchDraft(""); updateFilter("search", ""); }} aria-label="Effacer la recherche" className={cx("rounded-full p-1", t.textMuted)}>
                  <X className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setSearchMode("visual")}
                aria-label="Rechercher avec une photo"
                title="Rechercher par photo"
                className={cx("hidden rounded-lg p-2 transition hover:bg-indigo-50 sm:inline-flex", t.textMuted)}
              >
                <Camera className="h-4 w-4" />
              </button>
              <button type="submit" aria-label="Lancer la recherche" className="shrink-0 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">
                Rechercher
              </button>
            </form>
          ) : (
            <form onSubmit={handleVisualSearch} className="flex flex-col gap-4" aria-labelledby="visual-search-title">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 flex-1">
                  <h2 id="visual-search-title" className={cx("text-sm font-semibold", t.textPrimary)}>
                    Importez une photo pour retrouver des annonces similaires
                  </h2>
                  <p className={cx("mt-1 text-xs leading-5", t.textMuted)}>
                    L’IA identifie l’article, son style et sa catégorie dans le catalogue disponible.
                  </p>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <label className={cx("inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold transition hover:border-indigo-400", t.border, t.textPrimary)}>
                    <ImagePlus className="h-4 w-4" />
                    {visualSearchImage ? "Changer la photo" : "Choisir une photo"}
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(event) => {
                        handleVisualImageChange(event.target.files?.[0]);
                        event.target.value = "";
                      }}
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={!visualSearchImage || visualSearchLoading}
                    className="min-h-11 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {visualSearchLoading ? "Analyse en cours…" : "Chercher par photo"}
                  </button>
                </div>
              </div>

              {visualSearchImage && visualSearchPreview && (
                <div className={cx("flex min-w-0 items-center gap-3 rounded-xl border p-2.5", t.border, t.surfaceAlt)}>
                  <img src={visualSearchPreview} alt="Aperçu de la photo sélectionnée" className="h-14 w-14 shrink-0 rounded-lg object-cover" />
                  <div className="min-w-0 flex-1">
                    <p className={cx("truncate text-sm font-medium", t.textPrimary)}>{visualSearchImage.name}</p>
                    <p className={cx("mt-0.5 text-xs tabular-nums", t.textMuted)}>
                      {(visualSearchImage.size / (1024 * 1024)).toFixed(2)} Mo · Prête pour l’analyse
                    </p>
                  </div>
                  <button type="button" onClick={() => handleVisualImageChange(null)} aria-label="Retirer la photo sélectionnée" title="Retirer la photo" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-rose-600 transition-colors hover:bg-rose-50 dark:hover:bg-rose-950/40">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              {visualSearchError && <p role="alert" className="text-sm text-rose-600">{visualSearchError}</p>}

              {visualSearchResults && (
                <div className={cx("border-t pt-4", t.border)}>
                  <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className={cx("text-sm font-semibold", t.textPrimary)}>
                        Résultats visuels ({visualSearchResults.length})
                      </h3>
                      {visualSearchMeta?.detected_label && (
                        <p className={cx("mt-0.5 text-xs", t.textMuted)}>
                          Détecté : {visualSearchMeta.detected_label}
                          {visualSearchMeta.keywords?.length > 0 && ` · ${visualSearchMeta.keywords.slice(0, 4).join(", ")}`}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleVisualImageChange(null)}
                      className="text-xs font-semibold text-indigo-600 hover:underline"
                    >
                      Effacer les résultats visuels
                    </button>
                  </div>
                  {visualSearchResults.length ? (
                    <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
                      {visualSearchResults.map((product, index) => (
                        <ProductCard key={product.id} product={product} index={index} t={t} onToggleFavorite={handleToggleFavorite} />
                      ))}
                    </div>
                  ) : (
                    <p className={cx("text-sm", t.textMuted)}>Aucun produit similaire trouvé pour cette photo.</p>
                  )}
                </div>
              )}
            </form>
          )}
        </div>

        <div className={cx("mb-6 min-w-0 grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:grid-cols-3 lg:grid lg:grid-cols-5", showFilters ? "grid" : "hidden lg:grid")}>
          <select value={filters.item_type} onChange={(e) => updateItemType(e.target.value)} className={inputClass}>
            <option value="">Produits et services</option>
            <option value="product">Produits</option>
            <option value="service">Services</option>
          </select>
          <select value={filters.category} onChange={(e) => updateFilter("category", e.target.value)} className={inputClass}>
            <option value="">Toutes catégories</option>
            {availableCategories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          {filters.item_type !== "service" && <select aria-label="État du produit" value={filters.condition} onChange={(e) => updateFilter("condition", e.target.value)} className={inputClass}>
              <option value="">Tout état</option>
              {CONDITIONS.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>}
          <input aria-label="Ville" placeholder="Ville" value={cityDraft} onChange={(e) => setCityDraft(e.target.value)} className={inputClass} />
          <input aria-label="Prix minimum" placeholder="Prix min" type="number" min="0" step="0.01" value={filters.price_min} onChange={(e) => updateFilter("price_min", e.target.value)} className={inputClass} />
          <input aria-label="Prix maximum" placeholder="Prix max" type="number" min="0" step="0.01" value={filters.price_max} onChange={(e) => updateFilter("price_max", e.target.value)} className={inputClass} />
          <select aria-label="Devise des prix" value={filters.currency} onChange={(e) => updateFilter("currency", e.target.value)} className={inputClass}>
            <option value="">Toutes devises</option>
            <option value="USD">USD</option>
            <option value="CDF">CDF</option>
          </select>
          <select aria-label="Type de vendeur" value={filters.seller_type} onChange={(e) => updateFilter("seller_type", e.target.value)} className={inputClass}>
            <option value="">Tous les vendeurs</option>
            <option value="individual">Particulier</option>
            <option value="professional">Commerçant professionnel</option>
          </select>
          <select aria-label="Disponibilité" value={filters.available} onChange={(e) => updateFilter("available", e.target.value)} className={inputClass}>
            <option value="">Toute disponibilité</option>
            <option value="true">Disponibles uniquement</option>
          </select>
          <select value={filters.ordering} onChange={(e) => updateFilter("ordering", e.target.value)} className={inputClass}>
            <option value="relevance">Pertinence</option>
            <option value="-created_at">Plus récents</option>
            <option value="created_at">Plus anciens</option>
            <option value="price">Prix croissant</option>
            <option value="-price">Prix décroissant</option>
          </select>
        </div>

        {filterError && <p role="alert" className="mb-4 text-sm font-medium text-rose-600">{filterError}</p>}

        {activeFilters.length > 0 && (
          <div className="mb-5 flex flex-wrap items-center gap-2" aria-label="Filtres actifs">
            {activeFilters.map(({ key, label }) => (
              <button key={key} type="button" onClick={() => updateFilter(key, "")} className={cx("inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs", t.border, t.textMuted)}>
                {label}<X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ))}
            <button type="button" onClick={resetFilters} className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold text-indigo-600 hover:underline">
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Réinitialiser
            </button>
          </div>
        )}

        {isAuthenticated && (
          <div className="mb-6 flex items-center gap-2">
            <button onClick={handleSaveSearch} className="text-xs font-medium text-indigo-600 hover:underline">
              Enregistrer cette recherche
            </button>
            {saveNotice && <span className={cx("text-xs", t.textMuted)}>{saveNotice}</span>}
          </div>
        )}

        {filterError ? null : state.loading ? (
          <LoadingBlock t={t} label="Chargement des annonces…" />
        ) : state.error ? (
          <ErrorBlock message={state.error} t={t} />
        ) : state.results.length === 0 ? (
          <p className={cx("text-sm", t.textMuted)}>Aucune annonce ne correspond à ces critères.</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {state.results.map((p, i) => (
                <ProductCard key={p.id} product={p} index={i} t={t} onToggleFavorite={handleToggleFavorite} />
              ))}
            </div>

            {totalPages > 1 && (
              <div className="mt-8 flex items-center justify-center gap-4 text-sm">
                <button disabled={filters.page <= 1} onClick={() => goToPage(filters.page - 1)} className={cx("rounded-full border px-4 py-2 disabled:opacity-40", t.border)}>
                  Précédent
                </button>
                <span className={t.textMuted}>Page {filters.page} / {totalPages}</span>
                <button disabled={filters.page >= totalPages} onClick={() => goToPage(filters.page + 1)} className={cx("rounded-full border px-4 py-2 disabled:opacity-40", t.border)}>
                  Suivant
                </button>
              </div>
            )}
          </>
        )}
      </div>

      <SiteFooter t={t} />
    </div>
  );
}
