import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { MapPin, Star, Package, ShoppingBag, Settings, Heart, MessageCircle, CalendarDays, Share2 } from "lucide-react";
import { FaFacebook } from "react-icons/fa";
import { Link } from "react-router-dom";
import { SiteHeader } from "../components/layout/SiteHeader";
import { SiteFooter } from "../components/layout/SiteFooter";
import { SectionHeading, LoadingBlock, ErrorBlock } from "../components/ui/StatusBlocks";
import { StatCard } from "../components/ui/StatCard";
import { ProductCard } from "../components/catalog/ProductCard";
import { useTheme } from "../features/theme/ThemeContext";
import { useAuth } from "../features/auth/AuthContext";
import { fetchPublicProfile } from "../features/profile/api";
import { addSellerFavorite, fetchProducts, fetchSellerFavorites, removeSellerFavorite } from "../features/catalog/api";
import { fetchReviews } from "../features/reviews/api";
import { cx } from "../styles/theme";
import { ProfilePhotoViewer } from "../components/ui/ProfilePhotoViewer";

export default function ProfilePage() {
  const { username } = useParams();
  const navigate = useNavigate();
  const { t } = useTheme();
  const { user, isAuthenticated } = useAuth();
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [shareNotice, setShareNotice] = useState("");
  const [state, setState] = useState({ loading: true, error: null, productsError: null, reviewsError: null, favoriteError: null, profile: null, products: [], reviews: [], sellerFavorite: null, favoriteSaving: false });

  useEffect(() => {
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: null, productsError: null, reviewsError: null, favoriteError: null }));
    const showSellerActions = isAuthenticated && user?.username !== username;
    const sellerFavoritesRequest = showSellerActions
      ? fetchSellerFavorites()
      : Promise.resolve([]);
    Promise.allSettled([
      fetchPublicProfile(username),
      fetchProducts({ seller: username }),
      fetchReviews({ user: username }),
      sellerFavoritesRequest,
    ])
      .then(([profileResult, productsResult, reviewsResult, favoritesResult]) => {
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

        const products = productsResult.status === "fulfilled" && Array.isArray(productsResult.value)
          ? productsResult.value
          : [];
        const reviews = reviewsResult.status === "fulfilled" && Array.isArray(reviewsResult.value)
          ? reviewsResult.value
          : [];
        const sellerFavorites = favoritesResult.status === "fulfilled" && Array.isArray(favoritesResult.value)
          ? favoritesResult.value
          : [];

        setState({
          loading: false,
          error: null,
          productsError: productsResult.status === "rejected" ? productsResult.reason?.message || "Impossible de charger les annonces." : null,
          reviewsError: reviewsResult.status === "rejected" ? reviewsResult.reason?.message || "Impossible de charger les avis." : null,
          favoriteError: favoritesResult.status === "rejected" ? favoritesResult.reason?.message || "Le suivi des vendeurs est indisponible." : null,
          profile: profileResult.value,
          products,
          reviews,
          sellerFavorite: sellerFavorites.find((favorite) => favorite.seller_username === username) || null,
          favoriteSaving: false,
        });
      });
    return () => {
      cancelled = true;
    };
  }, [username, isAuthenticated, user?.username]);

  async function handleToggleSellerFavorite() {
    if (!isAuthenticated) {
      navigate("/auth");
      return;
    }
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
      window.alert(error.message);
    }
  }

  async function handleShareShop() {
    try {
      if (navigator.share) {
        await navigator.share({ title: shopName, url: shopUrl });
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shopUrl);
      } else {
        setShareNotice(shopUrl);
        return;
      }
      setShareNotice("Lien de la boutique prêt à partager.");
    } catch (error) {
      if (error.name !== "AbortError") setShareNotice("Le partage n’a pas abouti.");
    }
  }

  const { loading, error, profile, products, reviews } = state;
  const shopUrl = typeof window === "undefined"
    ? ""
    : `${window.location.origin}/boutique/${encodeURIComponent(username)}`;
  const shopName = profile?.shop_name || profile?.username || "Boutique";
  const categoryOptions = [...new Map(products.filter((product) => product.category).map((product) => [product.category, product.category_name || "Autres"])).entries()];
  const visibleProducts = categoryFilter === "all" ? products : products.filter((product) => product.category === categoryFilter);

  return (
    <div className={cx("min-h-screen transition-colors duration-300", t.pageBg, t.textPrimary)}>
      <SiteHeader />

      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        {loading ? (
          <LoadingBlock t={t} />
        ) : error ? (
          <ErrorBlock message={error} t={t} />
        ) : (
          <>
            {profile.shop_cover_url && (
              <div className="mb-5 h-40 overflow-hidden rounded-xl sm:h-56">
                <img src={profile.shop_cover_url} alt={`Bannière de ${shopName}`} className="h-full w-full object-cover" />
              </div>
            )}
            <div
              className={cx(
                "flex flex-col items-center gap-4 rounded-2xl border p-8 text-center sm:flex-row sm:text-left",
                t.cardBorder,
                t.cardBg
              )}
            >
              {profile.shop_logo_url || profile.avatar_url ? (
                <ProfilePhotoViewer
                  src={profile.shop_logo_url || profile.avatar_url}
                  alt={`Logo de ${shopName}`}
                  title={shopName}
                  showTriggerOverlay
                  className="h-20 w-20 shrink-0 overflow-hidden rounded-full ring-2 ring-white shadow-md"
                >
                  <img src={profile.shop_logo_url || profile.avatar_url} alt="" className="h-full w-full object-cover" />
                </ProfilePhotoViewer>
              ) : (
                <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-3xl font-semibold text-white">
                  {profile.username.charAt(0).toUpperCase()}
                </div>
              )}
              <div>
                <h1 className={cx("text-2xl font-semibold", t.textPrimary)}>{shopName}</h1>
                <p className={cx("text-sm", t.textMuted)}>@{profile.username}</p>
                <p className={cx("mt-1 text-xs font-medium uppercase tracking-wide", t.textMuted)}>
                  {profile.seller_type_display || (profile.seller_type === "professional" ? "Commerçant professionnel" : "Particulier")}
                </p>
                {profile.verification_badges?.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {profile.verification_badges.map((badge) => (
                      <span
                        key={badge.level}
                        title={badge.meaning}
                        className="rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-800"
                      >
                        {badge.label}
                      </span>
                    ))}
                  </div>
                )}
                {profile.shop_description && <p className={cx("mt-2 text-sm", t.textMuted)}>{profile.shop_description}</p>}
                {profile.date_joined && (
                  <p className={cx("mt-2 flex items-center justify-center gap-1 text-xs sm:justify-start", t.textMuted)}>
                    <CalendarDays className="h-3 w-3" /> Boutique depuis {new Intl.DateTimeFormat("fr", { month: "long", year: "numeric" }).format(new Date(profile.date_joined))}
                  </p>
                )}
                {(profile.public_location_display || profile.city) && (
                  <p className={cx("mt-1 flex items-center justify-center gap-1 text-xs sm:justify-start", t.textMuted)}>
                    <MapPin className="h-3 w-3" /> {profile.public_location_display || profile.city}
                  </p>
                )}
              </div>
              {user?.username === profile.username && (
                <div className="ml-0 flex flex-wrap justify-center gap-2 sm:ml-auto">
                  <Link
                    to="/parametres"
                    className={cx("inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold hover:border-indigo-400", t.border, t.textPrimary)}
                  >
                    <Settings className="h-4 w-4" /> Modifier mon profil
                  </Link>
                  <Link
                    to="/parametres?section=adresses"
                    className={cx("inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold hover:border-indigo-400", t.border, t.textPrimary)}
                  >
                    <MapPin className="h-4 w-4" /> Adresse de livraison
                  </Link>
                </div>
              )}
              {isAuthenticated && user?.username !== profile.username && (
                <div className="flex flex-wrap gap-2 sm:ml-auto">
                  <button
                    type="button"
                    onClick={() => navigate("/messages", { state: { startWith: { username: profile.username } } })}
                    className="inline-flex items-center gap-2 rounded-full bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
                  >
                    <MessageCircle className="h-4 w-4" /> Contacter
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleSellerFavorite}
                    disabled={state.favoriteSaving || Boolean(state.favoriteError)}
                    title={state.favoriteError || undefined}
                    className={cx(
                      "inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold disabled:opacity-60",
                      t.border,
                      state.sellerFavorite ? "text-rose-600" : t.textPrimary
                    )}
                  >
                    <Heart className={cx("h-4 w-4", state.sellerFavorite && "fill-current")} />
                    {state.sellerFavorite ? "Retirer des favoris" : "Suivre ce vendeur"}
                  </button>
                </div>
              )}
              <div className="flex gap-2 sm:ml-auto">
                <button type="button" onClick={handleShareShop} aria-label="Partager la boutique avec une autre application" title="Autres applications" className={cx("rounded-full border p-2", t.border, t.textPrimary)}>
                  <Share2 className="h-4 w-4" />
                </button>
                <a href={`https://wa.me/?text=${encodeURIComponent(`${shopName} : ${shopUrl}`)}`} target="_blank" rel="noreferrer" aria-label="Partager la boutique sur WhatsApp" title="WhatsApp" className={cx("rounded-full border p-2", t.border, t.textPrimary)}>
                  <MessageCircle className="h-4 w-4" />
                </a>
                <a href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shopUrl)}`} target="_blank" rel="noreferrer" aria-label="Partager la boutique sur Facebook" title="Facebook" className={cx("rounded-full border p-2", t.border, t.textPrimary)}>
                  <FaFacebook className="h-4 w-4" />
                </a>
              </div>
            </div>
            {state.favoriteError && user?.username !== profile.username && (
              <p role="status" className={cx("mt-2 text-xs", t.textMuted)}>
                Le suivi des vendeurs est temporairement indisponible.
              </p>
            )}

            <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <StatCard icon={Star} label="Note moyenne" value={Number(profile.average_rating || 0).toFixed(1)} t={t} />
              <StatCard icon={Package} label="Annonces publiées" value={products.length} t={t} />
              <StatCard icon={ShoppingBag} label="Ventes" value={profile.total_sales} t={t} />
            </div>
            {shareNotice && <p role="status" className={cx("mt-2 break-all text-xs", t.textMuted)}>{shareNotice}</p>}

            {profile.delivery_options?.length > 0 && (
              <section className="mt-8" aria-label="Informations de livraison">
                <SectionHeading title="Livraison et remise" t={t} />
                <ul className="flex flex-wrap gap-x-6 gap-y-2">
                  {profile.delivery_options.map((option) => (
                    <li key={`${option.mode}-${option.estimated_delivery_days}`} className={cx("text-sm", t.textMuted)}>
                      {option.mode}{option.estimated_delivery_days > 0 ? ` · ${option.estimated_delivery_days} jour(s) estimé(s)` : ""}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <div className="mt-10">
              <SectionHeading title="Annonces publiées" t={t} />
              {categoryOptions.length > 0 && (
                <div className="mb-4 flex flex-wrap gap-2" aria-label="Filtrer par catégorie">
                  <button type="button" onClick={() => setCategoryFilter("all")} aria-pressed={categoryFilter === "all"} className={cx("rounded-full border px-3 py-1.5 text-xs font-semibold", t.border, categoryFilter === "all" ? "bg-indigo-600 text-white" : t.textMuted)}>Toutes</button>
                  {categoryOptions.map(([id, name]) => (
                    <button key={id} type="button" onClick={() => setCategoryFilter(id)} aria-pressed={categoryFilter === id} className={cx("rounded-full border px-3 py-1.5 text-xs font-semibold", t.border, categoryFilter === id ? "bg-indigo-600 text-white" : t.textMuted)}>{name}</button>
                  ))}
                </div>
              )}
              {state.productsError ? (
                <p role="status" className={cx("text-sm", t.textMuted)}>
                  Les annonces n’ont pas pu être chargées : {state.productsError}
                </p>
              ) : visibleProducts.length === 0 ? (
                <p className={cx("text-sm", t.textMuted)}>Aucune annonce publiée pour l'instant.</p>
              ) : (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                  {visibleProducts.map((p, i) => (
                    <ProductCard key={p.id} product={p} index={i} t={t} />
                  ))}
                </div>
              )}
            </div>

            <div className="mt-10">
              <SectionHeading title={`Avis reçus (${reviews.length})`} t={t} />
              {state.reviewsError ? (
                <p role="status" className={cx("text-sm", t.textMuted)}>
                  Les avis n’ont pas pu être chargés : {state.reviewsError}
                </p>
              ) : reviews.length === 0 ? (
                <p className={cx("text-sm", t.textMuted)}>Aucun avis reçu pour l'instant.</p>
              ) : (
                <div className="flex flex-col gap-3">
                  {reviews.map((r) => (
                    <div key={r.id} className={cx("rounded-2xl border p-4", t.cardBorder, t.cardBg)}>
                      <div className="flex items-center justify-between">
                        <span className={cx("text-sm font-semibold", t.textPrimary)}>{r.reviewer_username}</span>
                        <span className="flex items-center gap-0.5 text-amber-400">
                          {Array.from({ length: 5 }).map((_, i) => (
                            <Star key={i} className={cx("h-3.5 w-3.5", i < r.rating && "fill-amber-400")} />
                          ))}
                        </span>
                      </div>
                      {r.comment && <p className={cx("mt-2 text-sm", t.textMuted)}>{r.comment}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      <SiteFooter t={t} />
    </div>
  );
}
