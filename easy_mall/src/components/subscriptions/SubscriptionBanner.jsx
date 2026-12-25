import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Crown, Sparkles } from "lucide-react";
import { useTheme } from "../../features/theme/ThemeContext";
import { fetchSubscriptionPoster } from "../../features/subscriptions/api";
import { cx } from "../../styles/theme";

export function SubscriptionBanner({ className = "" }) {
  const { isDark } = useTheme();
  const [poster, setPoster] = useState(null);

  useEffect(() => {
    let active = true;
    fetchSubscriptionPoster("web")
      .then((res) => {
        if (active && res?.poster) setPoster(res.poster);
      })
      .catch(() => {
        // Silent fallback if poster unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  if (!poster || !poster.is_published) return null;

  const title = poster.title || "Passez à Mall Plus ou Mall Premium";
  const subtitle =
    poster.subtitle ||
    "Débloquez plus d'annonces, l'aide IA illimitée, vos codes promo, les boosts mensuels et le badge Boutique Pro.";

  return (
    <section
      className={cx(
        "relative overflow-hidden rounded-2xl border shadow-sm transition-colors",
        isDark
          ? "border-indigo-500/30 bg-gradient-to-br from-slate-900 via-indigo-950/90 to-blue-950 text-white"
          : "border-indigo-200/80 bg-gradient-to-br from-indigo-600 via-blue-600 to-sky-500 text-white",
        className
      )}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10 blur-2xl"
      />
      <div className="relative flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
        <div className="max-w-2xl space-y-2.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-200">
            <Crown className="h-4 w-4" />
            <span>{poster.badge_label || "Formules Mall"}</span>
          </div>
          <h2 className="text-xl font-bold leading-tight sm:text-2xl">{title}</h2>
          <p className="text-sm leading-relaxed text-white/90 sm:text-base">{subtitle}</p>
          {poster.payment_note && (
            <p className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-100">
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span>{poster.payment_note}</span>
            </p>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-3">
          {poster.image_url && (
            <img
              src={poster.image_url}
              alt={title}
              className="hidden h-24 w-32 rounded-xl border border-white/20 object-cover shadow-md md:block"
            />
          )}
          <Link
            to="/abonnements"
            className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-indigo-700 shadow-md transition hover:bg-indigo-50"
          >
            Voir les formules
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </section>
  );
}
