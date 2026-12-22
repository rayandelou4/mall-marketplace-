import React, { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Clock,
  CreditCard,
  ExternalLink,
  Globe,
  Heart,
  Mail,
  MapPin,
  MessageCircle,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Star,
  Store,
  Truck,
} from "lucide-react";
import { FaFacebook, FaInstagram, FaTiktok, FaWhatsapp } from "react-icons/fa";
import { SiteHeader } from "../components/layout/SiteHeader";
import { SiteFooter } from "../components/layout/SiteFooter";
import { ErrorBlock, LoadingBlock, SectionHeading } from "../components/ui/StatusBlocks";
import { ProductCard } from "../components/catalog/ProductCard";
import { ProfilePhotoViewer } from "../components/ui/ProfilePhotoViewer";
import { useTheme } from "../features/theme/ThemeContext";
import { useAuth } from "../features/auth/AuthContext";
import { fetchPublicProfile, updateProfile } from "../features/profile/api";
import { ProfileCustomizerPanel } from "../features/profile/ProfileCustomizerPanel";
import { getProfileTheme, safeExternalHref } from "../features/profile/profileThemes";
import {
  addSellerFavorite,
  fetchProductsPaginated,
  fetchSellerFavorites,
  removeSellerFavorite,
} from "../features/catalog/api";
import { fetchReviews } from "../features/reviews/api";
import { optimizedImageUrl } from "../lib/cloudinary";
import { formatPrice } from "../lib/format";
import { cx } from "../styles/theme";

function buildDraftFromProfile(profile) {
  return {
    profile_theme: profile?.profile_theme || "indigo",
    profile_layout: profile?.profile_layout || "grid",
    profile_tagline: profile?.profile_tagline || "",
    profile_hours: profile?.profile_hours || "",
    shop_cover_url: profile?.shop_cover_url || "",
    shop_description: profile?.shop_description || "",
    bio: profile?.bio || "",
    profile_featured_ids: Array.isArray(profile?.profile_featured_ids)
      ? profile.profile_featured_ids
      : [],
    profile_sections: {
      show_stats: profile?.profile_sections?.show_stats !== false,
      show_bio: profile?.profile_sections?.show_bio !== false,
      show_delivery: profile?.profile_sections?.show_delivery !== false,
      show_reviews: profile?.profile_sections?.show_reviews !== false,
    },
    profile_links: {
      website: profile?.profile_links?.website || "",
      instagram: profile?.profile_links?.instagram || "",
      facebook: profile?.profile_links?.facebook || "",
      tiktok: profile?.profile_links?.tiktok || "",
    },
  };
}

export default function ProfilePage() {
  const { username } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { t } = useTheme();
  const { user, isAuthenticated, updateUser } = useAuth();

  const [activeTab, setActiveTab] = useState("catalogue");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [sortBy, setSortBy] = useState("recent");
  const [searchQuery, setSearchQuery] = useState("");
  const [shareNotice, setShareNotice] = useState("");
  const [actionError, setActionError] = useState("");

  const [customizing, setCustomizing] = useState(false);
  const [customDraft, setCustomDraft] = useState(null);
  const [savingCustom, setSavingCustom] = useState(false);
  const [customError, setCustomError] = useState("");

  const [state, setState] = useState({
    loading: true,
    error: null,
    productsError: null,
    reviewsError: null,
    favoriteError: null,
    profile: null,
    products: [],
    totalProductsCount: 0,
    reviews: [],
    sellerFavorite: null,
    favoriteSaving: false,
  });

  useEffect(() => {
    let cancelled = false;
    setState((s) => ({
      ...s,
      loading: true,
      error: null,
      productsError: null,
      reviewsError: null,
      favoriteError: null,
    }));
    const showSellerActions = isAuthenticated && user?.username !== username;
    const sellerFavoritesRequest = showSellerActions ? fetchSellerFavorites() : Promise.resolve([]);

    Promise.allSettled([
      fetchPublicProfile(username),
      fetchProductsPaginated({ seller: username, page_size: 24 }),
      fetchReviews({ user: username }),
      sellerFavoritesRequest,
    ]).then(([profileResult, productsResult, reviewsResult, favoritesResult]) => {
      if (cancelled) return;
      if (profileResult.status === "rejected") {
        setState((current) => ({
          ...current,
          loading: false,
          error: profileResult.reason?.message || "Impossible de charger ce profil.",
          profile: null,
        }));
        return;
      }

      const rawProdPayload = productsResult.status === "fulfilled" ? productsResult.value : null;
      const products = Array.isArray(rawProdPayload?.results)
        ? rawProdPayload.results
        : Array.isArray(rawProdPayload)
          ? rawProdPayload
          : [];
      const totalProductsCount =
        typeof rawProdPayload?.count === "number" ? rawProdPayload.count : products.length;
      const reviews =
        reviewsResult.status === "fulfilled" && Array.isArray(reviewsResult.value)
          ? reviewsResult.value
          : [];
      const sellerFavorites =
        favoritesResult.status === "fulfilled" && Array.isArray(favoritesResult.value)
          ? favoritesResult.value
          : [];

      const loadedProfile = profileResult.value;
      setState({
        loading: false,
        error: null,
        productsError:
          productsResult.status === "rejected"
            ? productsResult.reason?.message || "Impossible de charger les annonces."
            : null,
        reviewsError:
          reviewsResult.status === "rejected"
            ? reviewsResult.reason?.message || "Impossible de charger les avis."
            : null,
        favoriteError:
          favoritesResult.status === "rejected"
            ? favoritesResult.reason?.message || "Le suivi des vendeurs est indisponible."
            : null,
        profile: loadedProfile,
        products,
        totalProductsCount,
        reviews,
        sellerFavorite:
          sellerFavorites.find((favorite) => favorite.seller_username === username) || null,
        favoriteSaving: false,
      });
      setCustomDraft(buildDraftFromProfile(loadedProfile));
    });

    return () => {
      cancelled = true;
    };
  }, [username, isAuthenticated, user?.username]);

  const isOwner = Boolean(isAuthenticated && user?.username === state.profile?.username);

  useEffect(() => {
    if (isOwner && searchParams.get("customize") === "1" && state.profile) {
      setCustomDraft(buildDraftFromProfile(state.profile));
      setCustomizing(true);
    }
  }, [isOwner, searchParams, state.profile]);

  async function handleToggleSellerFavorite() {
    if (!isAuthenticated) {
      navigate("/auth");
      return;
    }
    setActionError("");
    setState((current) => ({ ...current, favoriteSaving: true }));
    try {
      if (state.sellerFavorite) {
        await removeSellerFavorite(state.sellerFavorite.id);
        setState((current) => ({ ...current, sellerFavorite: null, favoriteSaving: false }));
      } else {
        const favorite = await addSellerFavorite(state.profile.id);
        setState((current) => ({ ...current, sellerFavorite: favorite, favoriteSaving: false }));
      }
    } catch (error) {
      setState((current) => ({ ...current, favoriteSaving: false }));
      setActionError(error.message || "Impossible de mettre à jour le suivi.");
    }
  }

  async function handleShareShop() {
    try {
      if (navigator.share) {
        await navigator.share({ title: displayName, url: shopUrl });
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shopUrl);
      } else {
        setShareNotice(shopUrl);
        return;
      }
      setShareNotice("Lien de la page copié et prêt à partager.");
    } catch (error) {
      if (error.name !== "AbortError") setShareNotice("Le partage n’a pas abouti.");
    }
  }

  async function handleSaveCustomization() {
    if (!customDraft) return;
    setSavingCustom(true);
    setCustomError("");
    try {
      const updated = await updateProfile(customDraft);
      updateUser(updated);
      setState((prev) => ({ ...prev, profile: { ...prev.profile, ...updated } }));
      setCustomDraft(buildDraftFromProfile(updated));
      setCustomizing(false);
      if (searchParams.get("customize")) {
        setSearchParams({}, { replace: true });
      }
      setShareNotice("Personnalisation enregistrée.");
    } catch (err) {
      setCustomError(err?.message || "Impossible d'enregistrer les modifications.");
    } finally {
      setSavingCustom(false);
    }
  }

  async function handleResetCustomization() {
    const resetPayload = {
      profile_theme: "indigo",
      profile_layout: "grid",
      profile_tagline: "",
      profile_hours: "",
      profile_featured_ids: [],
      profile_sections: {
        show_stats: true,
        show_bio: true,
        show_delivery: true,
        show_reviews: true,
      },
      profile_links: { website: "", instagram: "", facebook: "", tiktok: "" },
    };
    setCustomDraft((prev) => ({ ...prev, ...resetPayload }));
    setSavingCustom(true);
    setCustomError("");
    try {
      const updated = await updateProfile(resetPayload);
      updateUser(updated);
      setState((prev) => ({ ...prev, profile: { ...prev.profile, ...updated } }));
      setCustomizing(false);
      setShareNotice("Mise en page par défaut restaurée.");
    } catch (err) {
      setCustomError(err?.message || "Impossible de réinitialiser.");
    } finally {
      setSavingCustom(false);
    }
  }

  const { loading, error, profile, products, reviews } = state;

  // Live preview merges owner's unsaved draft when customizer is open
  const viewProfile = useMemo(() => {
    if (!profile) return null;
    if (isOwner && customizing && customDraft) {
      return { ...profile, ...customDraft };
    }
    return profile;
  }, [profile, isOwner, customizing, customDraft]);

  const accent = getProfileTheme(viewProfile?.profile_theme);
  const layoutMode = viewProfile?.profile_layout || "grid";
  const sections = viewProfile?.profile_sections || {
    show_stats: true,
    show_bio: true,
    show_delivery: true,
    show_reviews: true,
  };

  const isPro = viewProfile?.seller_type === "professional";
  const fullName = [viewProfile?.first_name, viewProfile?.last_name].filter(Boolean).join(" ");
  const displayName = viewProfile?.shop_name || fullName || viewProfile?.username || "Profil";
  const storyText = isPro
    ? viewProfile?.shop_description || viewProfile?.bio
    : viewProfile?.bio || viewProfile?.shop_description;

  const shopUrl =
    typeof window === "undefined"
      ? ""
      : `${window.location.origin}/${isPro ? "boutique" : "profil"}/${encodeURIComponent(username)}`;

  const hasBothTypes =
    products.some((p) => p.item_type === "product") &&
    products.some((p) => p.item_type === "service");

  const categoryOptions = useMemo(
    () => [
      ...new Map(
        products
          .filter((product) => product.category)
          .map((product) => [product.category, product.category_name || "Autres"])
      ).entries(),
    ],
    [products]
  );

  const featuredProducts = useMemo(() => {
    const ids = viewProfile?.profile_featured_ids || [];
    if (!ids.length) return [];
    const byId = new Map(products.map((p) => [p.id, p]));
    return ids.map((id) => byId.get(id)).filter(Boolean);
  }, [products, viewProfile?.profile_featured_ids]);

  const visibleProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = products.filter((p) => {
      if (categoryFilter !== "all" && p.category !== categoryFilter) return false;
      if (typeFilter !== "all" && p.item_type !== typeFilter) return false;
      if (q) {
        const hay = `${p.title || ""} ${p.description || ""} ${p.category_name || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === "price_asc") {
      return [...list].sort((a, b) => Number(a.price) - Number(b.price));
    }
    if (sortBy === "price_desc") {
      return [...list].sort((a, b) => Number(b.price) - Number(a.price));
    }
    return list;
  }, [products, categoryFilter, typeFilter, searchQuery, sortBy]);

  const externalLinks = useMemo(() => {
    const links = viewProfile?.profile_links || {};
    return [
      { id: "website", label: "Site web", href: safeExternalHref(links.website), Icon: Globe },
      { id: "instagram", label: "Instagram", href: safeExternalHref(links.instagram), Icon: FaInstagram },
      { id: "facebook", label: "Facebook", href: safeExternalHref(links.facebook), Icon: FaFacebook },
      { id: "tiktok", label: "TikTok", href: safeExternalHref(links.tiktok), Icon: FaTiktok },
    ].filter((item) => Boolean(item.href));
  }, [viewProfile?.profile_links]);

  const whatsappHref = useMemo(() => {
    const phone = String(viewProfile?.public_whatsapp || "").replace(/[^\d+]/g, "");
    if (!phone) return null;
    return `https://wa.me/${phone.replace(/^\+/, "")}?text=${encodeURIComponent(
      `Bonjour ${displayName}, je vous contacte depuis votre profil sur Mall.`
    )}`;
  }, [viewProfile?.public_whatsapp, displayName]);

  const gridClass =
    layoutMode === "compact"
      ? "grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5"
      : layoutMode === "editorial"
      ? "grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3"
      : "grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4";

  const avatarImage = viewProfile?.shop_logo_url || viewProfile?.avatar_url;

  return (
    <div className={cx("min-h-screen transition-colors duration-300", t.pageBg, t.textPrimary)}>
      <SiteHeader />

      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        {loading ? (
          <LoadingBlock t={t} />
        ) : error ? (
          <ErrorBlock message={error} t={t} />
        ) : (
          <>
            {/* Editorial Storefront / Profile Header Card */}
            <header className={cx("overflow-hidden rounded-2xl border", t.cardBorder, t.cardBg)}>
              {viewProfile.shop_cover_url ? (
                <div className="relative h-44 w-full overflow-hidden sm:h-60">
                  <img
                    src={optimizedImageUrl(viewProfile.shop_cover_url, 1280)}
                    alt={`Bannière de ${displayName}`}
                    className="h-full w-full object-cover"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-linear-to-t from-black/35 via-transparent to-transparent" />
                </div>
              ) : (
                <div className={cx("h-24 w-full bg-linear-to-r sm:h-28", accent.heroTint)} />
              )}

              <div className="px-5 pb-6 sm:px-8">
                <div className="-mt-10 flex flex-col gap-5 sm:-mt-12 md:flex-row md:items-end md:justify-between">
                  {/* Left: Identity & Unboxed Metadata */}
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
                    {avatarImage ? (
                      <ProfilePhotoViewer
                        src={optimizedImageUrl(avatarImage, 400)}
                        alt={`Photo de ${displayName}`}
                        title={displayName}
                        showTriggerOverlay
                        className={cx(
                          "h-22 w-22 shrink-0 overflow-hidden rounded-full border-4 shadow-md sm:h-24 sm:w-24",
                          t.cardBg === "bg-white" ? "border-white" : "border-slate-900"
                        )}
                      >
                        <img
                          src={optimizedImageUrl(avatarImage, 300)}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      </ProfilePhotoViewer>
                    ) : (
                      <div
                        className={cx(
                          "flex h-22 w-22 shrink-0 items-center justify-center rounded-full border-4 text-3xl font-semibold text-white shadow-md sm:h-24 sm:w-24",
                          t.cardBg === "bg-white" ? "border-white" : "border-slate-900",
                          accent.primaryBtn
                        )}
                      >
                        {viewProfile.username.charAt(0).toUpperCase()}
                      </div>
                    )}

                    <div className="min-w-0 pt-1 sm:pb-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h1 className={cx("text-2xl font-bold tracking-tight sm:text-3xl", t.textPrimary)}>
                          {displayName}
                        </h1>
                        {viewProfile.verification_badges?.some((b) => b.level === "level_3") && (
                          <CheckCircle2
                            className={cx("h-5 w-5 shrink-0", accent.accentText)}
                            title="Commerçant vérifié"
                          />
                        )}
                      </div>

                      {viewProfile.profile_tagline && (
                        <p className={cx("mt-1 text-sm font-medium", t.textSecondary)}>
                          {viewProfile.profile_tagline}
                        </p>
                      )}

                      {/* Unboxed Metadata Line (Zero-pill discipline) */}
                      <div className={cx("mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs", t.textMuted)}>
                        <span>@{viewProfile.username}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {viewProfile.seller_type_display ||
                            (isPro ? "Boutique professionnelle" : "Vendeur particulier")}
                        </span>
                        {isPro && viewProfile.shop_category && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className={cx("font-medium", t.textSecondary)}>
                              {viewProfile.shop_category}
                            </span>
                          </>
                        )}
                        {(viewProfile.public_location_display || viewProfile.city) && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1">
                              <MapPin className="h-3 w-3" />
                              {viewProfile.public_location_display || viewProfile.city}
                            </span>
                          </>
                        )}
                        {viewProfile.date_joined && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1">
                              <CalendarDays className="h-3 w-3" />
                              Membre depuis{" "}
                              {new Intl.DateTimeFormat("fr", { month: "long", year: "numeric" }).format(
                                new Date(viewProfile.date_joined)
                              )}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right: Action Hierarchy */}
                  <div className="flex flex-wrap items-center gap-2">
                    {isOwner ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setCustomDraft(buildDraftFromProfile(profile));
                            setCustomizing((v) => !v);
                          }}
                          className={cx(
                            "inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition whitespace-nowrap",
                            accent.primaryBtn
                          )}
                        >
                          <Pencil className="h-4 w-4" />
                          {customizing ? "Masquer l'éditeur" : "Personnaliser ma page"}
                        </button>
                        <Link
                          to="/vendeur/annonces/nouvelle"
                          className={cx(
                            "inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-sm font-semibold transition hover:border-indigo-400 whitespace-nowrap",
                            t.border,
                            t.textPrimary
                          )}
                        >
                          <Plus className="h-4 w-4" /> Publier
                        </Link>
                        <Link
                          to="/parametres"
                          className={cx(
                            "inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-sm font-medium transition hover:border-indigo-400 whitespace-nowrap",
                            t.border,
                            t.textSecondary
                          )}
                        >
                          <Settings className="h-4 w-4" /> Paramètres
                        </Link>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            if (!isAuthenticated) {
                              navigate("/auth");
                              return;
                            }
                            navigate("/messages", {
                              state: { startWith: { username: viewProfile.username } },
                            });
                          }}
                          className={cx(
                            "inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition whitespace-nowrap",
                            accent.primaryBtn
                          )}
                        >
                          <MessageCircle className="h-4 w-4" /> Contacter
                        </button>

                        <button
                          type="button"
                          onClick={handleToggleSellerFavorite}
                          disabled={state.favoriteSaving || Boolean(state.favoriteError)}
                          title={state.favoriteError || undefined}
                          className={cx(
                            "inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition disabled:opacity-60 whitespace-nowrap",
                            t.border,
                            state.sellerFavorite ? "text-rose-600 border-rose-300" : t.textPrimary
                          )}
                        >
                          <Heart className={cx("h-4 w-4", state.sellerFavorite && "fill-current")} />
                          {state.sellerFavorite ? "Suivi" : "Suivre"}
                        </button>

                        {whatsappHref && (
                          <a
                            href={whatsappHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={cx(
                              "inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-sm font-medium text-emerald-700 transition hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/40 whitespace-nowrap",
                              t.border
                            )}
                          >
                            <FaWhatsapp className="h-4 w-4" /> WhatsApp
                          </a>
                        )}
                      </>
                    )}

                    <button
                      type="button"
                      onClick={handleShareShop}
                      aria-label="Partager ce profil"
                      title="Partager"
                      className={cx(
                        "inline-flex items-center gap-1.5 rounded-xl border px-3 py-2.5 text-sm font-medium transition hover:border-indigo-400",
                        t.border,
                        t.textSecondary
                      )}
                    >
                      <Share2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {/* Optional inline presentation excerpt + hours + external links */}
                {(sections.show_bio !== false && storyText) ||
                viewProfile.profile_hours ||
                externalLinks.length > 0 ||
                viewProfile.verification_badges?.length > 0 ? (
                  <div className="mt-5 flex flex-col gap-3 border-t pt-4 dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      {sections.show_bio !== false && storyText && (
                        <p className={cx("max-w-2xl text-sm leading-relaxed", t.textSecondary)}>
                          {storyText}
                        </p>
                      )}
                      <div className={cx("flex flex-wrap items-center gap-x-4 gap-y-1 text-xs", t.textMuted)}>
                        {isPro && viewProfile.shop_address && (
                          <span className="inline-flex items-center gap-1.5">
                            <Store className="h-3.5 w-3.5" />
                            {viewProfile.shop_address}
                          </span>
                        )}
                        {viewProfile.profile_hours && (
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="h-3.5 w-3.5" />
                            {viewProfile.profile_hours}
                          </span>
                        )}
                        {isPro && viewProfile.shop_email && (
                          <a
                            href={`mailto:${viewProfile.shop_email}`}
                            className="inline-flex items-center gap-1.5 hover:underline"
                          >
                            <Mail className="h-3.5 w-3.5" />
                            {viewProfile.shop_email}
                          </a>
                        )}
                        {viewProfile.verification_badges?.map((badge) => (
                          <span
                            key={badge.level}
                            title={badge.meaning}
                            className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            {badge.label}
                          </span>
                        ))}
                      </div>
                    </div>

                    {externalLinks.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {externalLinks.map((linkItem) => (
                          <a
                            key={linkItem.id}
                            href={linkItem.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={cx(
                              "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition hover:border-indigo-400",
                              t.border,
                              t.textSecondary
                            )}
                          >
                            {React.createElement(linkItem.Icon, { className: "h-3.5 w-3.5" })}
                            {linkItem.label}
                            <ExternalLink className="h-3 w-3 opacity-60" />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                ) : null}

                {(shareNotice || actionError) && (
                  <p
                    role="status"
                    className={cx(
                      "mt-3 text-xs font-medium",
                      actionError ? "text-rose-600" : accent.accentText
                    )}
                  >
                    {actionError || shareNotice}
                  </p>
                )}
              </div>
            </header>

            {/* Optional Owner Live Customizer */}
            {isOwner && customizing && customDraft && (
              <div className="mt-6">
                <ProfileCustomizerPanel
                  draft={customDraft}
                  onChangeDraft={setCustomDraft}
                  products={products}
                  isProfessional={isPro}
                  t={t}
                  onSave={handleSaveCustomization}
                  onReset={handleResetCustomization}
                  onClose={() => {
                    setCustomizing(false);
                    setCustomError("");
                    if (searchParams.get("customize")) {
                      setSearchParams({}, { replace: true });
                    }
                  }}
                  saving={savingCustom}
                  error={customError}
                />
              </div>
            )}

            {/* Clean 3-Column Trust Metrics Bar (optional via sections.show_stats) */}
            {(sections.show_stats !== false || isOwner) && (
              <div
                className={cx(
                  "mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3",
                  sections.show_stats === false && isOwner && "opacity-55"
                )}
              >
                <div className={cx("flex items-center justify-between rounded-2xl border px-5 py-4", t.cardBorder, t.cardBg)}>
                  <div>
                    <p className={cx("text-xs", t.textMuted)}>Note moyenne</p>
                    <p className={cx("mt-1 font-mono text-2xl font-semibold tabular-nums", t.textPrimary)}>
                      {Number(viewProfile.average_rating || 0).toFixed(1)}
                      <span className={cx("ml-1 text-sm font-normal", t.textMuted)}>/ 5</span>
                    </p>
                  </div>
                  <Star className={cx("h-5 w-5", accent.accentText)} />
                </div>

                <div className={cx("flex items-center justify-between rounded-2xl border px-5 py-4", t.cardBorder, t.cardBg)}>
                  <div>
                    <p className={cx("text-xs", t.textMuted)}>Ventes réalisées</p>
                    <p className={cx("mt-1 font-mono text-2xl font-semibold tabular-nums", t.textPrimary)}>
                      {viewProfile.total_sales ?? 0}
                    </p>
                  </div>
                  <ShoppingBag className={cx("h-5 w-5", accent.accentText)} />
                </div>

                <div className={cx("flex items-center justify-between rounded-2xl border px-5 py-4", t.cardBorder, t.cardBg)}>
                  <div>
                    <p className={cx("text-xs", t.textMuted)}>
                      Annonces actives
                      {sections.show_stats === false && isOwner ? " · Masqué" : ""}
                    </p>
                    <p className={cx("mt-1 font-mono text-2xl font-semibold tabular-nums", t.textPrimary)}>
                      {state.totalProductsCount || products.length}
                    </p>
                  </div>
                  <Package className={cx("h-5 w-5", accent.accentText)} />
                </div>
              </div>
            )}

            {/* Organized Navigation Tabs */}
            <nav
              aria-label="Sections du profil"
              className={cx("mt-8 flex items-center gap-6 overflow-x-auto border-b", t.border)}
            >
              {[
                { id: "catalogue", label: `Catalogue (${state.totalProductsCount || products.length})`, visible: true },
                {
                  id: "avis",
                  label: `Avis (${reviews.length})`,
                  visible: sections.show_reviews !== false || isOwner,
                },
                { id: "apropos", label: "À propos & Livraison", visible: true },
              ]
                .filter((tab) => tab.visible)
                .map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={cx(
                        "-mb-px border-b-2 pb-3 text-sm font-semibold transition whitespace-nowrap shrink-0",
                        active ? accent.activeTab : cx("border-transparent", t.textMuted, "hover:opacity-80")
                      )}
                    >
                      {tab.label}
                    </button>
                  );
                })}
            </nav>

            {/* Tab 1: Catalogue */}
            {activeTab === "catalogue" && (() => {
              const PREVIEW_LIMIT = 6;
              const catalogTotal = state.totalProductsCount || products.length;
              const previewProducts = visibleProducts.slice(0, PREVIEW_LIMIT);
              const hasMoreThanPreview =
                visibleProducts.length > PREVIEW_LIMIT || catalogTotal > PREVIEW_LIMIT;
              const sellerCatalogPath = `/vendeurs/${encodeURIComponent(username)}/catalogue`;
              const productsOnlyCount = products.filter((p) => p.item_type !== "service").length;
              const servicesOnlyCount = products.filter((p) => p.item_type === "service").length;

              return (
                <div className="mt-6">
                  {/* Optional Pinned Showcase */}
                  {featuredProducts.length > 0 && (
                    <section className="mb-8" aria-label="Sélection mise en avant">
                      <SectionHeading
                        title="Sélection mise en avant"
                        subtitle="Articles épinglés en vitrine"
                        t={t}
                      />
                      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
                        {featuredProducts.map((p, i) => (
                          <ProductCard key={p.id} product={p} index={i} t={t} />
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Section Header for Seller Catalog */}
                  {products.length > 0 && (
                    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                      <div>
                        <h2 className={cx("text-lg font-bold tracking-tight", t.textPrimary)}>
                          Produits et services de {displayName}
                        </h2>
                        <p className={cx("mt-0.5 text-xs", t.textMuted)}>
                          {productsOnlyCount} produit{productsOnlyCount > 1 ? "s" : ""} · {servicesOnlyCount} service{servicesOnlyCount > 1 ? "s" : ""}
                          {catalogTotal > products.length ? ` · ${catalogTotal} au total` : ""}
                        </p>
                      </div>
                      <Link
                        to={sellerCatalogPath}
                        className={cx("inline-flex items-center gap-1.5 text-xs font-semibold hover:underline whitespace-nowrap shrink-0", accent.accentText)}
                      >
                        Ouvrir la page catalogue
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  )}

                  {/* Search + Filter + Sort Toolbar */}
                  {products.length > 0 && (
                    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="relative flex-1 sm:max-w-xs">
                        <Search className={cx("pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2", t.textMuted)} />
                        <input
                          type="search"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder={`Rechercher chez ${displayName}…`}
                          className={cx(
                            "w-full rounded-xl border py-2 pl-9 pr-3 text-sm outline-none focus:border-indigo-500",
                            t.inputBg,
                            t.border,
                            t.textPrimary
                          )}
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {hasBothTypes && (
                          <div className={cx("flex items-center gap-1 rounded-xl border p-1", t.border)}>
                            {[
                              ["all", "Tout"],
                              ["product", "Produits"],
                              ["service", "Services"],
                            ].map(([val, lbl]) => (
                              <button
                                key={val}
                                type="button"
                                onClick={() => setTypeFilter(val)}
                                className={cx(
                                  "rounded-lg px-2.5 py-1 text-xs font-medium transition whitespace-nowrap",
                                  typeFilter === val ? accent.activeFilter : t.textMuted
                                )}
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>
                        )}

                        <select
                          value={sortBy}
                          onChange={(e) => setSortBy(e.target.value)}
                          aria-label="Trier les annonces"
                          className={cx(
                            "rounded-xl border px-3 py-2 text-xs font-medium outline-none",
                            t.inputBg,
                            t.border,
                            t.textPrimary
                          )}
                        >
                          <option value="recent">Plus récents</option>
                          <option value="price_asc">Prix croissant</option>
                          <option value="price_desc">Prix décroissant</option>
                        </select>
                      </div>
                    </div>
                  )}

                  {categoryOptions.length > 1 && (
                    <div className="mb-5 flex flex-wrap gap-2" aria-label="Filtrer par catégorie">
                      <button
                        type="button"
                        onClick={() => setCategoryFilter("all")}
                        className={cx(
                          "rounded-lg border px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap",
                          categoryFilter === "all" ? accent.activeFilter : cx(t.border, t.textMuted)
                        )}
                      >
                        Toutes ({catalogTotal})
                      </button>
                      {categoryOptions.map(([id, name]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setCategoryFilter(id)}
                          className={cx(
                            "rounded-lg border px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap",
                            categoryFilter === id ? accent.activeFilter : cx(t.border, t.textMuted)
                          )}
                        >
                          {name}
                        </button>
                      ))}
                    </div>
                  )}

                  {state.productsError ? (
                    <p role="status" className={cx("text-sm", t.textMuted)}>
                      Les annonces n’ont pas pu être chargées : {state.productsError}
                    </p>
                  ) : visibleProducts.length === 0 ? (
                    <div className={cx("rounded-2xl border p-8 text-center", t.cardBorder, t.cardBg)}>
                      <p className={cx("text-sm font-medium", t.textPrimary)}>
                        {products.length === 0
                          ? "Aucune annonce publiée pour l'instant."
                          : "Aucune annonce ne correspond à ces filtres."}
                      </p>
                      {isOwner && products.length === 0 && (
                        <Link
                          to="/vendeur/annonces/nouvelle"
                          className={cx("mt-3 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold", accent.primaryBtn)}
                        >
                          <Plus className="h-3.5 w-3.5" /> Publier une première annonce
                        </Link>
                      )}
                    </div>
                  ) : (
                    <>
                      {layoutMode === "editorial" ? (
                        <div className={gridClass}>
                          {previewProducts.map((p) => (
                            <Link
                              key={p.id}
                              to={`/produit/${p.id}`}
                              className={cx(
                                "group flex flex-col overflow-hidden rounded-2xl border transition hover:-translate-y-0.5 hover:shadow-lg",
                                t.cardBorder,
                                t.cardBg
                              )}
                            >
                              <div className="aspect-[4/3] w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
                                {p.primary_image ? (
                                  <img
                                    src={optimizedImageUrl(p.primary_image, 640)}
                                    alt={p.title}
                                    className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]"
                                  />
                                ) : (
                                  <div className="flex h-full items-center justify-center text-xs text-slate-400">
                                    Sans photo
                                  </div>
                                )}
                              </div>
                              <div className="flex flex-1 flex-col p-4">
                                <div className={cx("flex items-center gap-2 text-xs", t.textMuted)}>
                                  <span>{p.category_name || "Annonce"}</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{p.city || "RDC"}</span>
                                </div>
                                <h3 className={cx("mt-1.5 text-base font-semibold line-clamp-1", t.textPrimary)}>
                                  {p.title}
                                </h3>
                                {p.description && (
                                  <p className={cx("mt-1 text-xs leading-relaxed line-clamp-2", t.textMuted)}>
                                    {p.description}
                                  </p>
                                )}
                                <p className={cx("mt-auto pt-3 font-mono text-base font-semibold tabular-nums", t.textPrimary)}>
                                  {formatPrice(p.price, p.currency)}
                                </p>
                              </div>
                            </Link>
                          ))}
                        </div>
                      ) : (
                        <div className={gridClass}>
                          {previewProducts.map((p, i) => (
                            <ProductCard key={p.id} product={p} index={i} t={t} />
                          ))}
                        </div>
                      )}

                      {/* Voir plus / Full Seller Catalog Banner */}
                      <div className={cx("mt-7 flex flex-col gap-3 rounded-2xl border p-5 sm:flex-row sm:items-center sm:justify-between", t.cardBorder, t.cardBg)}>
                        <div>
                          <p className={cx("text-sm font-semibold", t.textPrimary)}>
                            {hasMoreThanPreview
                              ? `Vous visualisez ${previewProducts.length} annonces sur ${catalogTotal} disponibles`
                              : `Toutes les annonces de ${displayName} et des vendeurs Mall`}
                          </p>
                          <p className={cx("mt-0.5 text-xs", t.textMuted)}>
                            Explorez le catalogue complet avec filtres avancés, tri par prix et produits de tous les vendeurs.
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                          <Link
                            to={sellerCatalogPath}
                            className={cx(
                              "inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition whitespace-nowrap",
                              accent.primaryBtn
                            )}
                          >
                            {hasMoreThanPreview ? `Voir plus (${catalogTotal})` : "Voir plus"}
                            <ArrowRight className="h-4 w-4" />
                          </Link>
                          <Link
                            to="/catalogue-vendeurs"
                            className={cx(
                              "inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-sm font-medium transition hover:border-indigo-400 whitespace-nowrap",
                              t.border,
                              t.textPrimary
                            )}
                          >
                            Tous les vendeurs
                          </Link>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              );
            })()}

            {/* Tab 2: Reviews */}
            {activeTab === "avis" && (
              <div className="mt-6">
                {sections.show_reviews === false && isOwner && (
                  <p className={cx("mb-4 text-xs", t.textMuted)}>
                    Section masquée aux visiteurs selon vos préférences.
                  </p>
                )}
                {state.reviewsError ? (
                  <p role="status" className={cx("text-sm", t.textMuted)}>
                    Les avis n’ont pas pu être chargés : {state.reviewsError}
                  </p>
                ) : reviews.length === 0 ? (
                  <div className={cx("rounded-2xl border p-8 text-center", t.cardBorder, t.cardBg)}>
                    <p className={cx("text-sm", t.textMuted)}>Aucun avis reçu pour l&apos;instant.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    {reviews.map((r) => (
                      <div key={r.id} className={cx("rounded-2xl border p-5", t.cardBorder, t.cardBg)}>
                        <div className="flex items-center justify-between gap-2">
                          <Link
                            to={`/profil/${encodeURIComponent(r.reviewer_username)}`}
                            className={cx("text-sm font-semibold hover:underline", t.textPrimary)}
                          >
                            @{r.reviewer_username}
                          </Link>
                          <span className="flex items-center gap-0.5 text-amber-400">
                            {Array.from({ length: 5 }).map((_, i) => (
                              <Star key={i} className={cx("h-3.5 w-3.5", i < r.rating && "fill-amber-400")} />
                            ))}
                          </span>
                        </div>
                        {r.comment && <p className={cx("mt-2.5 text-sm leading-relaxed", t.textSecondary)}>{r.comment}</p>}
                        {r.created_at && (
                          <p className={cx("mt-2 text-xs", t.textMuted)}>
                            {new Intl.DateTimeFormat("fr", { dateStyle: "medium" }).format(new Date(r.created_at))}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Tab 3: About, Delivery & Verification */}
            {activeTab === "apropos" && (
              <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div className={cx("rounded-2xl border p-6", t.cardBorder, t.cardBg)}>
                  <div className="flex items-start justify-between gap-3">
                    <h2 className={cx("text-base font-semibold", t.textPrimary)}>
                      {isPro ? "À propos de la boutique" : "Présentation & Confiance"}
                    </h2>
                    {isOwner && isPro && (
                      <Link
                        to="/parametres"
                        className={cx("text-xs font-semibold hover:underline", accent.accentText)}
                      >
                        Modifier
                      </Link>
                    )}
                  </div>
                  <p className={cx("mt-2 text-sm leading-relaxed", t.textSecondary)}>
                    {storyText || "Aucune présentation ajoutée pour le moment."}
                  </p>

                  {(isPro || viewProfile.profile_hours) && (
                    <dl className="mt-4 space-y-2.5 border-t pt-4 text-sm dark:border-slate-800">
                      {isPro && viewProfile.shop_category && (
                        <div className="flex items-start gap-2.5">
                          <Store className={cx("mt-0.5 h-4 w-4 shrink-0", accent.accentText)} />
                          <div>
                            <dt className={cx("text-xs", t.textMuted)}>Spécialité</dt>
                            <dd className={cx("font-medium", t.textPrimary)}>{viewProfile.shop_category}</dd>
                          </div>
                        </div>
                      )}
                      {isPro && viewProfile.shop_address && (
                        <div className="flex items-start gap-2.5">
                          <MapPin className={cx("mt-0.5 h-4 w-4 shrink-0", accent.accentText)} />
                          <div>
                            <dt className={cx("text-xs", t.textMuted)}>Point de vente / Retrait</dt>
                            <dd className={cx("font-medium", t.textPrimary)}>{viewProfile.shop_address}</dd>
                          </div>
                        </div>
                      )}
                      {viewProfile.profile_hours && (
                        <div className="flex items-start gap-2.5">
                          <Clock className={cx("mt-0.5 h-4 w-4 shrink-0", accent.accentText)} />
                          <div>
                            <dt className={cx("text-xs", t.textMuted)}>Horaires d&apos;ouverture</dt>
                            <dd className={cx("font-medium", t.textPrimary)}>{viewProfile.profile_hours}</dd>
                          </div>
                        </div>
                      )}
                      {isPro && viewProfile.shop_email && (
                        <div className="flex items-start gap-2.5">
                          <Mail className={cx("mt-0.5 h-4 w-4 shrink-0", accent.accentText)} />
                          <div>
                            <dt className={cx("text-xs", t.textMuted)}>E-mail professionnel</dt>
                            <dd>
                              <a
                                href={`mailto:${viewProfile.shop_email}`}
                                className={cx("font-medium hover:underline", accent.accentText)}
                              >
                                {viewProfile.shop_email}
                              </a>
                            </dd>
                          </div>
                        </div>
                      )}
                      {isPro && viewProfile.shop_rccm && (
                        <div className="flex items-start gap-2.5">
                          <ShieldCheck className={cx("mt-0.5 h-4 w-4 shrink-0", accent.accentText)} />
                          <div>
                            <dt className={cx("text-xs", t.textMuted)}>Immatriculation RCCM / ID Nat.</dt>
                            <dd className={cx("font-mono text-xs font-medium", t.textPrimary)}>
                              {viewProfile.shop_rccm}
                            </dd>
                          </div>
                        </div>
                      )}
                    </dl>
                  )}

                  {viewProfile.verification_badges?.length > 0 && (
                    <div className="mt-5 space-y-2 border-t pt-4 dark:border-slate-800">
                      <p className={cx("text-xs font-semibold uppercase tracking-wide", t.textMuted)}>
                        Vérifications du compte
                      </p>
                      {viewProfile.verification_badges.map((badge) => (
                        <div key={badge.level} className="flex items-start gap-2 text-sm">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                          <div>
                            <span className={cx("font-medium", t.textPrimary)}>{badge.label}</span>
                            {badge.meaning && (
                              <span className={cx("block text-xs", t.textMuted)}>{badge.meaning}</span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className={cx("rounded-2xl border p-6", t.cardBorder, t.cardBg)}>
                  <h2 className={cx("flex items-center gap-2 text-base font-semibold", t.textPrimary)}>
                    <Truck className={cx("h-4 w-4", accent.accentText)} />
                    Modes de livraison et remise
                  </h2>
                  {sections.show_delivery === false ? (
                    <p className={cx("mt-3 text-sm", t.textMuted)}>
                      Informations de livraison masquées par le vendeur. Contactez-le par message pour convenir des modalités.
                    </p>
                  ) : viewProfile.delivery_options?.length > 0 ? (
                    <ul className="mt-3 space-y-3">
                      {viewProfile.delivery_options.map((option) => (
                        <li
                          key={option.id || option.mode}
                          className={cx("rounded-xl border p-3.5", t.border)}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className={cx("text-sm font-semibold", t.textPrimary)}>
                              {option.mode_label || option.mode}
                            </span>
                            <span className={cx("font-mono text-xs font-semibold tabular-nums", t.textPrimary)}>
                              {Number(option.fees || 0) > 0 ? `${option.fees} USD` : "Gratuit / À convenir"}
                            </span>
                          </div>
                          {(option.conditions || option.estimated_delivery_days > 0) && (
                            <p className={cx("mt-1 text-xs", t.textMuted)}>
                              {[
                                option.conditions,
                                option.estimated_delivery_days > 0
                                  ? `Délai estimé : ${option.estimated_delivery_days} jour(s)`
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className={cx("mt-3 text-sm", t.textMuted)}>
                      Remise à la boutique ou livraison à convenir directement avec le vendeur via la messagerie.
                    </p>
                  )}

                  {externalLinks.length > 0 && (
                    <div className="mt-5 border-t pt-4 dark:border-slate-800">
                      <p className={cx("mb-2.5 text-xs font-semibold uppercase tracking-wide", t.textMuted)}>
                        Liens & Réseaux
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {externalLinks.map((linkItem) => (
                          <a
                            key={linkItem.id}
                            href={linkItem.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={cx(
                              "inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition hover:border-indigo-400",
                              t.border,
                              t.textPrimary
                            )}
                          >
                            {React.createElement(linkItem.Icon, { className: "h-3.5 w-3.5" })}
                            {linkItem.label}
                            <ExternalLink className="h-3 w-3 opacity-60" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {isPro &&
                  (viewProfile.shop_policies?.preparation_time ||
                    viewProfile.shop_policies?.return_policy ||
                    viewProfile.shop_policies?.warranty_info ||
                    viewProfile.shop_policies?.languages ||
                    viewProfile.shop_policies?.payment_methods?.length > 0) && (
                    <div className={cx("rounded-2xl border p-6 lg:col-span-2", t.cardBorder, t.cardBg)}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className={cx("flex items-center gap-2 text-base font-semibold", t.textPrimary)}>
                          <ShieldCheck className={cx("h-4 w-4", accent.accentText)} />
                          Engagements & Services de la boutique
                        </h2>
                        {isOwner && (
                          <Link
                            to="/parametres"
                            className={cx("text-xs font-semibold hover:underline", accent.accentText)}
                          >
                            Mettre à jour
                          </Link>
                        )}
                      </div>

                      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        {viewProfile.shop_policies?.preparation_time && (
                          <div className={cx("rounded-xl border p-4", t.border)}>
                            <p className={cx("flex items-center gap-1.5 text-xs font-medium", t.textMuted)}>
                              <Clock className="h-3.5 w-3.5" /> Préparation commande
                            </p>
                            <p className={cx("mt-1.5 text-sm font-semibold", t.textPrimary)}>
                              {viewProfile.shop_policies.preparation_time}
                            </p>
                          </div>
                        )}
                        {viewProfile.shop_policies?.return_policy && (
                          <div className={cx("rounded-xl border p-4", t.border)}>
                            <p className={cx("flex items-center gap-1.5 text-xs font-medium", t.textMuted)}>
                              <RotateCcw className="h-3.5 w-3.5" /> Retours & échanges
                            </p>
                            <p className={cx("mt-1.5 text-sm leading-snug", t.textPrimary)}>
                              {viewProfile.shop_policies.return_policy}
                            </p>
                          </div>
                        )}
                        {viewProfile.shop_policies?.warranty_info && (
                          <div className={cx("rounded-xl border p-4", t.border)}>
                            <p className={cx("flex items-center gap-1.5 text-xs font-medium", t.textMuted)}>
                              <ShieldCheck className="h-3.5 w-3.5" /> Garantie
                            </p>
                            <p className={cx("mt-1.5 text-sm leading-snug", t.textPrimary)}>
                              {viewProfile.shop_policies.warranty_info}
                            </p>
                          </div>
                        )}
                        {viewProfile.shop_policies?.languages && (
                          <div className={cx("rounded-xl border p-4", t.border)}>
                            <p className={cx("flex items-center gap-1.5 text-xs font-medium", t.textMuted)}>
                              <Globe className="h-3.5 w-3.5" /> Langues d&apos;accueil
                            </p>
                            <p className={cx("mt-1.5 text-sm font-medium", t.textPrimary)}>
                              {viewProfile.shop_policies.languages}
                            </p>
                          </div>
                        )}
                      </div>

                      {viewProfile.shop_policies?.payment_methods?.length > 0 && (
                        <div className="mt-4 border-t pt-4 dark:border-slate-800">
                          <p className={cx("flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide", t.textMuted)}>
                            <CreditCard className="h-3.5 w-3.5" /> Moyens de paiement acceptés
                          </p>
                          <p className={cx("mt-1.5 text-sm font-medium", t.textPrimary)}>
                            {viewProfile.shop_policies.payment_methods.join(" · ")}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
              </div>
            )}
          </>
        )}
      </div>

      <SiteFooter t={t} />
    </div>
  );
}
