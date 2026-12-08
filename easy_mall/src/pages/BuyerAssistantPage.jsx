import React, { useEffect, useState } from "react";
import { ArrowRight, RotateCcw, Search } from "lucide-react";
import { Link } from "react-router-dom";
import { SiteHeader } from "../components/layout/SiteHeader";
import { SiteFooter } from "../components/layout/SiteFooter";
import { ProductCard } from "../components/catalog/ProductCard";
import { SectionHeading } from "../components/ui/StatusBlocks";
import { askBuyerAssistant } from "../features/catalog/buyerAssistantApi";
import { useTheme } from "../features/theme/ThemeContext";
import { formatPrice } from "../lib/format";
import { cx } from "../styles/theme";

const EXAMPLES = [
  {
    label: "Ordinateur portable études ≤ 350 $",
    message: "Je cherche un ordinateur portable fiable pour mes études.",
    item_type: "product",
    max_price: "350",
    currency: "USD",
  },
  {
    label: "Téléphone bon état ≤ 200 $",
    message: "Un smartphone en bon état avec bonne batterie.",
    item_type: "product",
    max_price: "200",
    currency: "USD",
  },
  {
    label: "Coiffure ou beauté à Kinshasa",
    message: "Service de coiffure, tresses ou mise en beauté à domicile ou en salon.",
    item_type: "service",
    max_price: "",
    currency: "USD",
    city: "Kinshasa",
  },
  {
    label: "Dépannage ou réparation informatique",
    message: "Technicien pour réparation d'ordinateur ou smartphone.",
    item_type: "service",
    max_price: "",
    currency: "",
  },
];

export default function BuyerAssistantPage() {
  const { t } = useTheme();
  const [message, setMessage] = useState("");
  const [itemType, setItemType] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [city, setCity] = useState("");
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState(null);
  const [response, setResponse] = useState(null);

  useEffect(() => {
    setError(null);
  }, [message, itemType, maxPrice, currency, city]);

  async function runSearch(override) {
    const payload = {
      message: (override?.message ?? message).trim(),
      item_type: override?.item_type ?? itemType,
      max_price: override?.max_price ?? maxPrice,
      currency: override?.currency ?? (maxPrice ? currency : ""),
      city: (override?.city ?? city).trim(),
    };
    if (!payload.message) return;

    setSearching(true);
    setError(null);
    setResponse(null);
    try {
      const data = await askBuyerAssistant(payload);
      setResponse(data);
    } catch (requestError) {
      setError(requestError.message || "La recherche assistée est momentanément indisponible.");
    } finally {
      setSearching(false);
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    runSearch();
  }

  function applyExample(example) {
    setMessage(example.message);
    setItemType(example.item_type || "");
    setMaxPrice(example.max_price || "");
    setCurrency(example.currency || "USD");
    setCity(example.city || "");
  }

  function handleReset() {
    setMessage("");
    setItemType("");
    setMaxPrice("");
    setCurrency("USD");
    setCity("");
    setResponse(null);
    setError(null);
  }

  const criteria = response?.criteria || {};
  const offers = response?.offers || [];
  const priceRanges = Object.entries(
    offers.reduce((totals, { product }) => {
      const price = Number(product.price);
      const curr = product.currency;
      const current = totals[curr] || { min: price, max: price };
      totals[curr] = { min: Math.min(current.min, price), max: Math.max(current.max, price) };
      return totals;
    }, {})
  );

  const inputClass = cx(
    "w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500",
    t.inputBg,
    t.border,
    t.textPrimary
  );

  return (
    <div className={cx("min-h-screen transition-colors duration-300", t.pageBg, t.textPrimary)}>
      <SiteHeader />
      <main className="mx-auto min-h-[70vh] max-w-5xl px-4 py-10 sm:px-6">
        <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <SectionHeading
            eyebrow="Assistant d’achat"
            title="Trouvez exactement ce qu’il vous faut"
            subtitle="Décrivez votre besoin en français courant et ajustez vos critères si besoin. Les offres proviennent uniquement des annonces disponibles."
            t={t}
          />
          <Link
            to="/catalogue"
            className="inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:underline whitespace-nowrap"
          >
            Parcourir tout le catalogue <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <form
          onSubmit={handleSubmit}
          className={cx("rounded-2xl border p-5 sm:p-6", t.cardBorder, t.cardBg)}
        >
          <div className="mb-4">
            <p className={cx("mb-2 text-xs font-semibold", t.textMuted)}>
              Exemples rapides pour démarrer :
            </p>
            <div className="flex flex-wrap gap-2">
              {EXAMPLES.map((example) => (
                <button
                  key={example.label}
                  type="button"
                  onClick={() => applyExample(example)}
                  className={cx(
                    "min-h-10 rounded-lg border px-3 py-2 text-xs font-medium transition hover:border-indigo-400",
                    t.border,
                    t.inputBg,
                    t.textPrimary
                  )}
                >
                  {example.label}
                </button>
              ))}
            </div>
          </div>

          <label htmlFor="buyer-assistant-message" className={cx("mb-2 block text-sm font-semibold", t.textPrimary)}>
            Que recherchez-vous ?
          </label>
          <textarea
            id="buyer-assistant-message"
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            maxLength={1200}
            rows={3}
            placeholder="Ex. Je cherche un téléphone Samsung en bon état à Kinshasa, budget max 250 USD, ou un prestataire pour réparer un PC…"
            className={cx(
              "w-full resize-y rounded-xl border px-4 py-3 text-sm outline-none focus:border-indigo-500",
              t.inputBg,
              t.border,
              t.textPrimary
            )}
          />

          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <span className={cx("mb-1.5 block text-xs font-semibold", t.textMuted)}>Type</span>
              <div className={cx("grid grid-cols-3 gap-1 rounded-xl border p-1", t.border, t.inputBg)}>
                {[
                  ["", "Tout"],
                  ["product", "Produits"],
                  ["service", "Services"],
                ].map(([val, label]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => setItemType(val)}
                    className={cx(
                      "rounded-lg px-2 py-1.5 text-xs font-semibold transition",
                      itemType === val ? "bg-indigo-600 text-white" : t.textMuted
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <label className="block">
              <span className={cx("mb-1.5 block text-xs font-semibold", t.textMuted)}>Budget maximum</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={maxPrice}
                onChange={(event) => setMaxPrice(event.target.value)}
                placeholder="Optionnel"
                className={inputClass}
              />
            </label>

            <label className="block">
              <span className={cx("mb-1.5 block text-xs font-semibold", t.textMuted)}>Devise</span>
              <select
                value={currency}
                onChange={(event) => setCurrency(event.target.value)}
                className={inputClass}
              >
                <option value="USD">USD ($)</option>
                <option value="CDF">CDF (FC)</option>
              </select>
            </label>

            <label className="block">
              <span className={cx("mb-1.5 block text-xs font-semibold", t.textMuted)}>Ville</span>
              <input
                type="text"
                value={city}
                onChange={(event) => setCity(event.target.value)}
                placeholder="Ex. Kinshasa, Goma"
                className={inputClass}
              />
            </label>
          </div>

          <div className={cx("mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4", t.border)}>
            <p className={cx("text-xs", t.textMuted)}>
              Prix, vendeurs et disponibilités vérifiés directement sur le catalogue.
            </p>
            <div className="flex items-center gap-2">
              {(message || response || itemType || maxPrice || city) && (
                <button
                  type="button"
                  onClick={handleReset}
                  className={cx(
                    "inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition hover:border-indigo-400",
                    t.border,
                    t.textMuted
                  )}
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Effacer
                </button>
              )}
              <button
                type="submit"
                disabled={searching || !message.trim()}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Search className="h-4 w-4" />
                {searching ? "Analyse en cours…" : "Trouver des offres"}
              </button>
            </div>
          </div>
        </form>

        {error && (
          <div role="alert" className={cx("mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700")}>
            {error}
          </div>
        )}

        {response && (
          <section className="mt-10" aria-live="polite">
            <div className={cx("mb-6 border-b pb-4", t.border)}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className={cx("text-xl font-semibold", t.textPrimary)}>
                  {offers.length} offre{offers.length > 1 ? "s" : ""} correspondante{offers.length > 1 ? "s" : ""}
                </h2>
                {priceRanges.length > 0 && (
                  <p className={cx("text-xs tabular-nums", t.textMuted)}>
                    Fourchette :{" "}
                    {priceRanges
                      .map(([curr, range]) =>
                        `${formatPrice(range.min, curr)}${range.min !== range.max ? ` à ${formatPrice(range.max, curr)}` : ""}`
                      )
                      .join(" · ")}
                  </p>
                )}
              </div>

              {criteria.assistant_summary && (
                <p className={cx("mt-1.5 text-sm", t.textPrimary)}>{criteria.assistant_summary}</p>
              )}

              <div className={cx("mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs", t.textMuted)}>
                <span>
                  {criteria.max_price != null && criteria.currency
                    ? `Budget appliqué : ${formatPrice(criteria.max_price, criteria.currency)}`
                    : "Sans plafond de budget"}
                </span>
                {criteria.keywords?.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Mots-clés : {criteria.keywords.join(", ")}</span>
                  </>
                )}
                {criteria.important_features?.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Priorités : {criteria.important_features.join(", ")}</span>
                  </>
                )}
              </div>
            </div>

            {offers.length ? (
              <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                {offers.map(({ product, reasons }, index) => (
                  <div key={product.id} className="flex flex-col">
                    <ProductCard product={product} index={index} t={t} showSeller />
                    <div className={cx("mt-3 border-t pt-3 text-xs", t.border, t.textMuted)}>
                      <p className={cx("font-semibold", t.textPrimary)}>Pourquoi cette annonce</p>
                      <p className="mt-1 leading-relaxed">
                        {(reasons || []).slice(0, 2).join(" · ")}
                      </p>
                      <p className="mt-1.5 tabular-nums">
                        {product.item_type === "service"
                          ? "Prestation disponible"
                          : `Stock : ${product.stock_quantity} · ${product.condition_display || "État non précisé"}`}
                        {" · "}Note vendeur : {Number(product.seller_rating || 0).toFixed(1)} / 5
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className={cx("rounded-2xl border py-10 text-center", t.border, t.cardBg)}>
                <p className={cx("text-sm font-medium", t.textPrimary)}>
                  Aucune annonce disponible ne correspond exactement à ces critères.
                </p>
                <p className={cx("mt-1 text-xs", t.textMuted)}>
                  Essayez d’augmenter le budget ou de simplifier les mots-clés.
                </p>
              </div>
            )}
          </section>
        )}
      </main>
      <SiteFooter t={t} />
    </div>
  );
}