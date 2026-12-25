import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Heart,
  LayoutGrid,
  List,
  MapPin,
  MessageCircle,
  Package,
  RotateCcw,
  Search,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  Store,
  X,
} from "lucide-react";
import { SiteHeader } from "../components/layout/SiteHeader";
import { SiteFooter } from "../components/layout/SiteFooter";
import { ProductCard } from "../components/catalog/ProductCard";
import { ErrorBlock, LoadingBlock } from "../components/ui/StatusBlocks";
import { useTheme } from "../features/theme/ThemeContext";
import { useAuth } from "../features/auth/AuthContext";
import { fetchPublicProfile } from "../features/profile/api";
import { getProfileTheme } from "../features/profile/profileThemes";
import {
  addSellerFavorite,
  fetchCategories,
  fetchProductsPaginated,
  fetchSellerFavorites,
  removeSellerFavorite,
  toggleFavorite,
} from "../features/catalog/api";
import { optimizedImageUrl } from "../lib/cloudinary";
import { formatPrice } from "../lib/format";
import { cx } from "../styles/theme";

const PAGE_SIZE = 16;

function flattenCategories(items = []) {
  return items.flatMap((cat) => [cat, ...flattenCategories(cat.children || [])]);
}

export default function SellerCatalogPage() {
  const { username } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { t } = useTheme();
  const { user, isAuthenticated } = useAuth();

  // scope: "seller" (focused on :username) or "all" (all sellers)
  const initialScope = username && searchParams.get("scope") !== "all" ? "seller" : "all";
  const [scope, setScope] = useState(initialScope);
  const [viewMode, setViewMode] = useState("grid"); // "grid" | "editorial"
  const [showFiltersMobile, setShowFiltersMobile] = useState(false);

  const [searchDraft, setSearchDraft] = useState(searchParams.get("search") || "");
  const [shareNotice, setShareNotice] = useState("");
  const [favoriteNotice, setFavoriteNotice] = useState("");

  const [profileState, setProfileState] = useState({
    loading: Boolean(username),
    error: null,
    profile: null,
    sellerFavorite: null,
    favoriteSaving: false,
  });

  const [categories, setCategories] = useState([]);
  const [catalogState, setCatalogState] = useState({
    loading: true,
    error: null,
    results: [],
    count: 0,
  });

  useEffect(() => {
    setScope(username && searchParams.get("scope") !== "all" ? "seller" : "all");
  }, [username, searchParams]);

  const filters = useMemo(
    () => ({
      search: searchParams.get("search") || "",
      item_type: searchParams.get("item_type") || "",
      category: searchParams.get("category") || "",
      currency: searchParams.get("currency") || "",
      available: searchParams.get("available") || "",
      ordering: searchParams.get("ordering") || "-created_at",
      page: Math.max(1, Number(searchParams.get("page") || 1) || 1),
    }),
    [searchParams]
  );

  useEffect(() => {
    setSearchDraft(filters.search);
  }, [filters.search]);

  useEffect(() => {
    fetchCategories().then(setCategories).catch(() => {});
  }, []);

  // Load seller storefront profile when username is present
  useEffect(() => {
    if (!username) {
      setProfileState({
        loading: false,
        error: null,
        profile: null,
        sellerFavorite: null,
        favoriteSaving: false,
      });
      return undefined;
    }

    let cancelled = false;
    setProfileState((prev) => ({ ...prev, loading: true, error: null }));

    Promise.all([
      fetchPublicProfile(username),
      isAuthenticated ? fetchSellerFavorites().catch(() => []) : Promise.resolve([]),
    ])
      .then(([profile, sellerFavs]) => {
        if (cancelled) return;
        const matchedFav = Array.isArray(sellerFavs)
          ? sellerFavs.find((item) => String(item.seller) === String(profile.id))
          : null;
        setProfileState({
          loading: false,
          error: null,
          profile,
          sellerFavorite: matchedFav || null,
          favoriteSaving: false,
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setProfileState({
          loading: false,
          error: err.message || "Vendeur introuvable.",
          profile: null,
          sellerFavorite: null,
          favoriteSaving: false,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [username, isAuthenticated]);

  // Debounce search draft -> query param
  useEffect(() => {
    const normalized = searchDraft.trim().replace(/\s+/g, " ");
    if (normalized === filters.search) return undefined;
    const timer = window.setTimeout(() => {
      updateFilter("search", normalized);
    }, 350);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchDraft]);

  // Load catalog products & services
  useEffect(() => {
    let cancelled = false;
    setCatalogState((prev) => ({ ...prev, loading: true, error: null }));

    const queryPayload = {
      ...filters,
      page_size: PAGE_SIZE,
      ...(scope === "seller" && username ? { seller: username } : {}),
    };

    fetchProductsPaginated(queryPayload)
      .then((data) => {
        if (cancelled) return;
        setCatalogState({
          loading: false,
          error: null,
          results: data.results || [],
          count: data.count || 0,
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setCatalogState({
          loading: false,
          error: err.message || "Impossible de charger le catalogue.",
          results: [],
          count: 0,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [filters, scope, username]);

  function updateFilter(key, value) {
    const next = new URLSearchParams(searchParams);
    const normalized = typeof value === "string" ? value.trim() : value;
    if (normalized) next.set(key, normalized);
    else next.delete(key);
    next.delete("page");
    setSearchParams(next);
  }

  function updateItemType(value) {
    const flat = flattenCategories(categories);
    const currentCat = flat.find((c) => c.id === filters.category);
    const next = new URLSearchParams(searchParams);
    if (value) next.set("item_type", value);
    else next.delete("item_type");
    if (value && currentCat && currentCat.category_type !== value) {
      next.delete("category");
    }
    next.delete("page");
    setSearchParams(next);
  }

  function switchScope(nextScope) {
    const next = new URLSearchParams(searchParams);
    if (nextScope === "all" && username) {
      next.set("scope", "all");
    } else {
      next.delete("scope");
    }
    next.delete("page");
    setSearchParams(next);
    setScope(nextScope);
  }

  function resetAllFilters() {
    setSearchDraft("");
    const next = new URLSearchParams();
    if (scope === "all" && username) next.set("scope", "all");
    setSearchParams(next);
  }

  function goToPage(pageNum) {
    const next = new URLSearchParams(searchParams);
    next.set("page", String(pageNum));
    setSearchParams(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleToggleFavorite(product) {
    if (!isAuthenticated) {
      navigate("/auth");
      return;
    }
    try {
      const res = await toggleFavorite(product.id);
      setFavoriteNotice(
        res?.favorited
          ? `« ${product.title} » ajouté aux favoris.`
          : `« ${product.title} » retiré des favoris.`
      );
      window.setTimeout(() => setFavoriteNotice(""), 3000);
    } catch {
      /* non bloquant */
    }
  }

  async function handleToggleFollow() {
    const profile = profileState.profile;
    if (!profile) return;
    if (!isAuthenticated) {
      navigate("/auth");
      return;
    }
    setProfileState((prev) => ({ ...prev, favoriteSaving: true }));
    try {
      if (profileState.sellerFavorite) {
        await removeSellerFavorite(profileState.sellerFavorite.id);
        setProfileState((prev) => ({ ...prev, sellerFavorite: null, favoriteSaving: false }));
      } else {
        const created = await addSellerFavorite(profile.id);
        setProfileState((prev) => ({ ...prev, sellerFavorite: created, favoriteSaving: false }));
      }
    } catch {
      setProfileState((prev) => ({ ...prev, favoriteSaving: false }));
    }
  }

  async function handleShare() {
    try {
      const shareUrl = window.location.href;
      if (navigator.share) {
        await navigator.share({
          title: document.title,
          url: shareUrl,
        });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
        setShareNotice("Lien du catalogue copié.");
        window.setTimeout(() => setShareNotice(""), 2600);
      }
    } catch {
      /* ignore cancel */
    }
  }

  const profile = profileState.profile;
  const isPro = profile?.seller_type === "professional";
  const isOwner = Boolean(isAuthenticated && user && profile && user.username === profile.username);
  const accent = getProfileTheme(profile?.profile_theme);
  const displayName =
    isPro && profile?.shop_name
      ? profile.shop_name
      : `${profile?.first_name || ""} ${profile?.last_name || ""}`.trim() ||
        profile?.username ||
        username ||
        "Vendeurs Mall";

  const avatarImg =
    isPro && profile?.shop_logo_url ? profile.shop_logo_url : profile?.avatar_url;
  const coverImg = isPro && profile?.shop_cover_url ? profile.shop_cover_url : null;
  const ratingVal = Number(profile?.average_rating || 0).toFixed(1);

  const flatCategories = useMemo(() => flattenCategories(categories), [categories]);
  const availableCategories = useMemo(
    () =>
      filters.item_type
        ? flatCategories.filter((c) => c.category_type === filters.item_type)
        : flatCategories,
    [flatCategories, filters.item_type]
  );

  const totalPages = Math.max(1, Math.ceil(catalogState.count / PAGE_SIZE));
  const rangeStart = catalogState.count === 0 ? 0 : (filters.page - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(catalogState.count, filters.page * PAGE_SIZE);

  const hasActiveFilters = Boolean(
    filters.search ||
      filters.item_type ||
      filters.category ||
      filters.currency ||
      filters.available === "true" ||
      (filters.ordering && filters.ordering !== "-created_at")
  );

  const showingSellerHeader = Boolean(username && scope === "seller" && profile);

  return (
    <div className={cx("min-h-screen transition-colors duration-300", t.pageBg, t.textPrimary)}>
      <SiteHeader initialSearch={filters.search} />

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:py-10">
        {/* Top Breadcrumb Navigation */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs">
            {username ? (
              <Link
                to={`/vendeurs/${encodeURIComponent(username)}`}
                className={cx(
                  "inline-flex items-center gap-1.5 font-semibold transition hover:underline",
                  t.textSecondary
                )}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Retour au profil de {displayName}
              </Link>
            ) : (
              <Link
                to="/catalogue"
                className={cx(
                  "inline-flex items-center gap-1.5 font-semibold transition hover:underline",
                  t.textSecondary
                )}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Catalogue général
              </Link>
            )}
          </div>

          {/* Scope Toggle when arriving from a seller profile */}
          {username && (
            <div
              role="tablist"
              aria-label="Portée du catalogue"
              className={cx("inline-flex rounded-xl border p-1", t.border, t.cardBg)}
            >
              <button
                type="button"
                role="tab"
                aria-selected={scope === "seller"}
                onClick={() => switchScope("seller")}
                className={cx(
                  "rounded-lg px-3.5 py-1.5 text-xs font-semibold transition whitespace-nowrap",
                  scope === "seller" ? accent.activeFilter : t.textMuted
                )}
              >
                Catalogue de {displayName}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={scope === "all"}
                onClick={() => switchScope("all")}
                className={cx(
                  "rounded-lg px-3.5 py-1.5 text-xs font-semibold transition whitespace-nowrap",
                  scope === "all" ? "bg-indigo-600 text-white" : t.textMuted
                )}
              >
                Tous les vendeurs
              </button>
            </div>
          )}
        </div>

        {/* Storefront Hero Header (Seller Mode) OR Marketplace Directory Hero (All Sellers Mode) */}
        {showingSellerHeader ? (
          <section
            aria-label="En-tête de la vitrine vendeur"
            className={cx("mb-8 overflow-hidden rounded-3xl border", t.cardBorder, t.cardBg)}
          >
            {coverImg ? (
              <div className="relative h-28 w-full overflow-hidden bg-slate-900 sm:h-36">
                <img
                  src={optimizedImageUrl(coverImg, 1400)}
                  alt={`Bannière de ${displayName}`}
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-black/15 to-transparent" />
              </div>
            ) : (
              <div className={cx("h-16 w-full bg-gradient-to-r", accent.heroTint)} />
            )}

            <div className="px-5 pb-6 sm:px-8">
              <div className="relative -mt-8 flex flex-col gap-5 sm:-mt-10 lg:flex-row lg:items-end lg:justify-between">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
                  <div
                    className={cx(
                      "h-20 w-20 shrink-0 overflow-hidden rounded-2xl border-4 shadow-sm sm:h-24 sm:w-24",
                      t.cardBg,
                      "border-white dark:border-zinc-900"
                    )}
                  >
                    {avatarImg ? (
                      <img
                        src={optimizedImageUrl(avatarImg, 320)}
                        alt={displayName}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center bg-indigo-600 text-2xl font-bold text-white">
                        {displayName.charAt(0).toUpperCase()}
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 pt-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cx(
                          "inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em]",
                          accent.accentText
                        )}
                      >
                        <Store className="h-3.5 w-3.5" />
                        Vitrine &amp; Catalogue
                      </span>
                      {profile.verification_badges?.length > 0 && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          Vendeur vérifié
                        </span>
                      )}
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <h1 className={cx("text-2xl font-bold tracking-tight sm:text-3xl", t.textPrimary)}>
                        {displayName}
                      </h1>
                      {profile.verification_badges?.length > 0 && (
                        <CheckCircle2 className="h-5 w-5 text-emerald-500" aria-label="Compte vérifié" />
                      )}
                    </div>

                    {profile.profile_tagline && (
                      <p className={cx("mt-1 max-w-2xl text-sm", t.textSecondary)}>
                        {profile.profile_tagline}
                      </p>
                    )}

                    {/* Unboxed Quiet Metadata Row */}
                    <div className={cx("mt-2.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs", t.textMuted)}>
                      <span>@{profile.username}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {profile.seller_type_display ||
                          (isPro ? "Boutique professionnelle" : "Vendeur particulier")}
                      </span>
                      {isPro && profile.shop_category && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className={t.textSecondary}>{profile.shop_category}</span>
                        </>
                      )}
                      {(profile.public_location_display || profile.city) && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3" />
                            {profile.public_location_display || profile.city}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums text-amber-600 dark:text-amber-400">
                        <Star className="h-3 w-3 fill-current" />
                        {ratingVal}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                        <Package className="h-3 w-3" />
                        {catalogState.count} annonce{catalogState.count > 1 ? "s" : ""}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Link
                    to={`/vendeurs/${encodeURIComponent(profile.username)}`}
                    className={cx(
                      "inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-sm font-semibold transition hover:border-indigo-400 whitespace-nowrap",
                      t.border,
                      t.textPrimary
                    )}
                  >
                    Voir le profil
                  </Link>

                  {!isOwner && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          if (!isAuthenticated) {
                            navigate("/auth");
                            return;
                          }
                          navigate("/messages", {
                            state: { startWith: { username: profile.username } },
                          });
                        }}
                        className={cx(
                          "inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-semibold transition whitespace-nowrap",
                          accent.primaryBtn
                        )}
                      >
                        <MessageCircle className="h-4 w-4" />
                        Contacter
                      </button>

                      <button
                        type="button"
                        onClick={handleToggleFollow}
                        disabled={profileState.favoriteSaving}
                        className={cx(
                          "inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-sm font-semibold transition disabled:opacity-60 whitespace-nowrap",
                          t.border,
                          profileState.sellerFavorite ? "border-rose-300 text-rose-600" : t.textPrimary
                        )}
                      >
                        <Heart className={cx("h-4 w-4", profileState.sellerFavorite && "fill-current")} />
                        {profileState.sellerFavorite ? "Suivi" : "Suivre"}
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={handleShare}
                    aria-label="Partager le catalogue"
                    title="Partager"
                    className={cx(
                      "inline-flex items-center justify-center rounded-xl border p-2.5 text-sm transition hover:border-indigo-400",
                      t.border,
                      t.textSecondary
                    )}
                  >
                    <Share2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>
          </section>
        ) : (
          <section
            aria-label="Catalogue complet des vendeurs"
            className={cx("mb-8 rounded-3xl border p-6 sm:p-8", t.cardBorder, t.cardBg)}
          >
            <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
              <div className="max-w-2xl">
                <p className={cx("text-xs font-semibold uppercase tracking-[0.14em]", t.accentText)}>
                  Vitrines vérifiées · Mall
                </p>
                <h1 className={cx("mt-1.5 text-2xl font-bold tracking-tight sm:text-3xl", t.textPrimary)}>
                  Catalogue des vendeurs et boutiques
                </h1>
                <p className={cx("mt-2 text-sm leading-relaxed", t.textMuted)}>
                  Explorez l&apos;ensemble des produits et services publiés par les vendeurs particuliers et boutiques professionnelles sur la plateforme.
                </p>
              </div>
              <div className="flex items-center gap-6 border-t pt-4 md:border-t-0 md:pt-0 dark:border-zinc-800">
                <div>
                  <p className={cx("text-[11px] font-semibold uppercase tracking-wider", t.textMuted)}>
                    Annonces affichées
                  </p>
                  <p className={cx("mt-0.5 font-mono text-2xl font-semibold tabular-nums", t.textPrimary)}>
                    {catalogState.count}
                  </p>
                </div>
                {username && (
                  <button
                    type="button"
                    onClick={() => switchScope("seller")}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-indigo-700 whitespace-nowrap"
                  >
                    Revenir à {displayName}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </section>
        )}

        {profileState.error && username && scope === "seller" && (
          <div className="mb-6">
            <ErrorBlock message={profileState.error} showApi={false} />
          </div>
        )}

        {(shareNotice || favoriteNotice) && (
          <div
            role="status"
            className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300"
          >
            {shareNotice || favoriteNotice}
          </div>
        )}

        {/* Professional Filter & Control Bar */}
        <section
          aria-label="Filtres et tri du catalogue"
          className={cx("mb-6 rounded-2xl border p-4 sm:p-5", t.cardBorder, t.cardBg)}
        >
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            {/* Search Input */}
            <div className={cx("flex min-w-0 flex-1 items-center gap-2 rounded-xl border px-3 py-2", t.border, t.inputBg)}>
              <Search className={cx("h-4 w-4 shrink-0", t.textMuted)} />
              <input
                type="search"
                value={searchDraft}
                onChange={(e) => setSearchDraft(e.target.value)}
                placeholder={
                  scope === "seller" && username
                    ? `Rechercher un produit ou service chez ${displayName}…`
                    : "Rechercher un produit, un service ou un vendeur…"
                }
                aria-label="Rechercher dans le catalogue"
                className={cx("min-w-0 flex-1 bg-transparent text-sm outline-none", t.textPrimary)}
              />
              {searchDraft && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchDraft("");
                    updateFilter("search", "");
                  }}
                  aria-label="Effacer la recherche"
                  className={cx("rounded-full p-1 hover:opacity-75", t.textMuted)}
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* Segmented Type + Quick Controls */}
            <div className="flex flex-wrap items-center gap-2.5">
              <div className={cx("inline-flex rounded-xl border p-1", t.border, t.inputBg)}>
                {[
                  ["", "Tout"],
                  ["product", "Produits"],
                  ["service", "Services"],
                ].map(([val, lbl]) => (
                  <button
                    key={val || "all"}
                    type="button"
                    onClick={() => updateItemType(val)}
                    className={cx(
                      "rounded-lg px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap",
                      filters.item_type === val ? accent.activeFilter : t.textMuted
                    )}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setShowFiltersMobile((v) => !v)}
                className={cx(
                  "inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition lg:hidden",
                  t.border,
                  t.textPrimary
                )}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Filtres
              </button>

              <div
                className={cx(
                  "flex-wrap items-center gap-2.5",
                  showFiltersMobile ? "flex w-full pt-2 lg:w-auto lg:pt-0" : "hidden lg:flex"
                )}
              >
                <select
                  value={filters.currency}
                  onChange={(e) => updateFilter("currency", e.target.value)}
                  aria-label="Filtrer par devise"
                  className={cx("rounded-xl border px-3 py-2 text-xs font-medium outline-none", t.inputBg, t.border, t.textPrimary)}
                >
                  <option value="">Toutes devises</option>
                  <option value="USD">USD ($)</option>
                  <option value="CDF">CDF (FC)</option>
                </select>

                <button
                  type="button"
                  onClick={() => updateFilter("available", filters.available === "true" ? "" : "true")}
                  className={cx(
                    "rounded-xl border px-3 py-2 text-xs font-semibold transition whitespace-nowrap",
                    filters.available === "true"
                      ? accent.activeFilter
                      : cx(t.border, t.textSecondary, "hover:border-indigo-400")
                  )}
                >
                  Disponibles uniquement
                </button>

                <select
                  value={filters.ordering}
                  onChange={(e) => updateFilter("ordering", e.target.value)}
                  aria-label="Trier les annonces"
                  className={cx("rounded-xl border px-3 py-2 text-xs font-medium outline-none", t.inputBg, t.border, t.textPrimary)}
                >
                  <option value="-created_at">Plus récents</option>
                  <option value="price">Prix croissant</option>
                  <option value="-price">Prix décroissant</option>
                  <option value="-views_count">Plus consultés</option>
                </select>

                {/* Grid / Editorial Switch */}
                <div className={cx("inline-flex rounded-xl border p-1", t.border, t.inputBg)}>
                  <button
                    type="button"
                    onClick={() => setViewMode("grid")}
                    aria-label="Affichage en grille"
                    title="Grille"
                    className={cx(
                      "rounded-lg p-1.5 transition",
                      viewMode === "grid" ? accent.activeFilter : t.textMuted
                    )}
                  >
                    <LayoutGrid className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("editorial")}
                    aria-label="Affichage éditorial"
                    title="Éditorial"
                    className={cx(
                      "rounded-lg p-1.5 transition",
                      viewMode === "editorial" ? accent.activeFilter : t.textMuted
                    )}
                  >
                    <List className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Categories Row */}
          {availableCategories.length > 0 && (
            <div className={cx("mt-4 flex items-center gap-2 overflow-x-auto border-t pt-3.5", t.border)}>
              <button
                type="button"
                onClick={() => updateFilter("category", "")}
                className={cx(
                  "shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap",
                  !filters.category ? accent.activeFilter : cx(t.border, t.textMuted, "hover:border-indigo-400")
                )}
              >
                Toutes les catégories
              </button>
              {availableCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => updateFilter("category", filters.category === cat.id ? "" : cat.id)}
                  className={cx(
                    "shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap",
                    filters.category === cat.id
                      ? accent.activeFilter
                      : cx(t.border, t.textMuted, "hover:border-indigo-400")
                  )}
                >
                  {cat.name}
                </button>
              ))}
            </div>
          )}

          {/* Status & Reset Row */}
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <p className={cx("font-mono tabular-nums", t.textMuted)}>
              {catalogState.count > 0
                ? `Affichage ${rangeStart}–${rangeEnd} sur ${catalogState.count} annonce${catalogState.count > 1 ? "s" : ""}`
                : "Aucune annonce correspondante"}
            </p>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center gap-1.5 font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Réinitialiser les filtres
              </button>
            )}
          </div>
        </section>

        {/* Catalog Listings */}
        {catalogState.loading ? (
          <LoadingBlock t={t} label="Chargement du catalogue…" />
        ) : catalogState.error ? (
          <ErrorBlock message={catalogState.error} showApi={false} />
        ) : catalogState.results.length === 0 ? (
          <div className={cx("rounded-3xl border px-6 py-16 text-center", t.cardBorder, t.cardBg)}>
            <Package className={cx("mx-auto h-10 w-10", t.textMuted)} strokeWidth={1.5} />
            <h2 className={cx("mt-4 text-lg font-semibold", t.textPrimary)}>
              Aucun produit ou service trouvé
            </h2>
            <p className={cx("mx-auto mt-1.5 max-w-md text-sm", t.textMuted)}>
              {scope === "seller" && username
                ? "Ce vendeur n'a pas encore d'annonce correspondant à ces critères. Essayez d'élargir votre recherche ou explorez tous les vendeurs."
                : "Aucune annonce ne correspond à vos critères actuels."}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className={cx(
                    "inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-sm font-semibold transition hover:border-indigo-400",
                    t.border,
                    t.textPrimary
                  )}
                >
                  <RotateCcw className="h-4 w-4" /> Effacer les filtres
                </button>
              )}
              {username && scope === "seller" && (
                <button
                  type="button"
                  onClick={() => switchScope("all")}
                  className={cx("rounded-xl px-4 py-2 text-sm font-semibold transition", accent.primaryBtn)}
                >
                  Voir tous les vendeurs
                </button>
              )}
            </div>
          </div>
        ) : viewMode === "editorial" ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {catalogState.results.map((item) => (
              <div
                key={item.id}
                className={cx(
                  "group flex flex-col overflow-hidden rounded-2xl border transition hover:shadow-md sm:flex-row",
                  t.cardBorder,
                  t.cardBg
                )}
              >
                <Link
                  to={`/produit/${item.id}`}
                  className={cx("relative aspect-4/3 shrink-0 overflow-hidden sm:aspect-auto sm:w-48", t.surfaceAlt)}
                >
                  {item.primary_image ? (
                    <img
                      src={optimizedImageUrl(item.primary_image, 480)}
                      alt={item.title}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full min-h-36 items-center justify-center text-xs text-slate-400">
                      Sans photo
                    </div>
                  )}
                  {item.item_type === "service" && (
                    <span className="absolute left-2.5 top-2.5 rounded-md bg-emerald-700/90 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
                      Service
                    </span>
                  )}
                </Link>

                <div className="flex min-w-0 flex-1 flex-col justify-between p-4">
                  <div>
                    <div className={cx("flex items-center gap-2 text-[11px] font-medium", t.textMuted)}>
                      <span className="truncate">{item.category_name || "Annonce"}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 shrink-0">
                        <MapPin className="h-3 w-3" /> {item.city || "RDC"}
                      </span>
                    </div>
                    <Link to={`/produit/${item.id}`}>
                      <h3 className={cx("mt-1.5 text-base font-semibold line-clamp-1 hover:underline", t.textPrimary)}>
                        {item.title}
                      </h3>
                    </Link>
                    {item.description && (
                      <p className={cx("mt-1 text-xs leading-relaxed line-clamp-2", t.textMuted)}>
                        {item.description}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t pt-3 dark:border-zinc-800">
                    <p className={cx("font-mono text-base font-semibold tabular-nums", t.textPrimary)}>
                      {formatPrice(item.price, item.currency)}
                      {item.item_type === "service" && item.price_unit_display && item.price_unit !== "fixed"
                        ? ` · ${item.price_unit_display}`
                        : ""}
                    </p>
                    {(scope === "all" || !username) && item.seller_username ? (
                      <Link
                        to={`/vendeurs/${encodeURIComponent(item.seller_username)}`}
                        className={cx("text-xs font-medium hover:underline", accent.accentText)}
                      >
                        @{item.seller_username}
                      </Link>
                    ) : (
                      <Link
                        to={`/produit/${item.id}`}
                        className={cx("inline-flex items-center gap-1 text-xs font-semibold hover:underline", accent.accentText)}
                      >
                        Voir l&apos;annonce <ArrowRight className="h-3 w-3" />
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
            {catalogState.results.map((item, idx) => (
              <ProductCard
                key={item.id}
                product={item}
                index={idx}
                t={t}
                showSeller={scope === "all" || !username}
                onToggleFavorite={handleToggleFavorite}
              />
            ))}
          </div>
        )}

        {/* Pagination */}
        {!catalogState.loading && !catalogState.error && totalPages > 1 && (
          <nav
            aria-label="Pagination du catalogue"
            className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t pt-6 dark:border-zinc-800"
          >
            <p className={cx("font-mono text-xs tabular-nums", t.textMuted)}>
              Page {filters.page} sur {totalPages}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={filters.page <= 1}
                onClick={() => goToPage(filters.page - 1)}
                className={cx(
                  "inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition disabled:opacity-45",
                  t.border,
                  t.textPrimary
                )}
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Précédent
              </button>
              <button
                type="button"
                disabled={filters.page >= totalPages}
                onClick={() => goToPage(filters.page + 1)}
                className={cx(
                  "inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition disabled:opacity-45",
                  t.border,
                  t.textPrimary
                )}
              >
                Suivant <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </nav>
        )}
      </main>

      <SiteFooter t={t} />
    </div>
  );
}
