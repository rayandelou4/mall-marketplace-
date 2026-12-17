import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Check, ImagePlus, Sparkles, Trash2 } from "lucide-react";
import { SiteHeader } from "../components/layout/SiteHeader";
import { SiteFooter } from "../components/layout/SiteFooter";
import { SectionHeading, LoadingBlock } from "../components/ui/StatusBlocks";
import { TextField, Button, Alert } from "../components/ui/FormControls";
import { useTheme } from "../features/theme/ThemeContext";
import { useAuth } from "../features/auth/AuthContext";
import { fetchCategories } from "../features/catalog/api";
import { fetchCountries, fetchAreas } from "../features/localization/api";
import { WORLD_COUNTRIES, getCountryAlpha2 } from "../features/localization/countries";
import { fetchProductForEdit, createProduct, updateProduct } from "../features/seller/api";
import { requestListingSuggestions } from "../features/seller/assistantApi";
import { uploadToCloudinary } from "../lib/cloudinary";
import { cx } from "../styles/theme";

const CONDITIONS = [
  { value: "neuf", label: "Neuf" },
  { value: "comme_neuf", label: "Comme neuf" },
  { value: "bon_etat", label: "Bon état" },
  { value: "satisfaisant", label: "Satisfaisant" },
  { value: "a_reconditionner", label: "À reconditionner" },
];

const AI_QUICK_EXAMPLES = [
  "Baskets Nike Air Max taille 42 neuves, livraison possible à Kinshasa",
  "Cours particuliers de mathématiques et physique à domicile ou en ligne",
  "iPhone 13 128 Go en excellent état avec boîte et chargeur",
];

function flattenCategories(items) {
  return items.flatMap((category) => [category, ...flattenCategories(category.children || [])]);
}

const EMPTY_FORM = {
  item_type: "product",
  title: "",
  description: "",
  category: "",
  price: "",
  currency: "USD",
  price_unit: "fixed",
  condition: "bon_etat",
  city: "",
  country: "",
  stock_quantity: 1,
  pending_expiration_hours: 48,
  shipping_cost: 0,
  sale_method: "delivery",
  is_negotiable: true,
  min_offer_price: "",
  auto_accept_price: "",
  status: "draft",
  image_1: "",
  image_2: "",
  image_3: "",
  variants: [],
};

export default function ListingFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const { t } = useTheme();
  const { isAuthenticated, user } = useAuth();

  const [categories, setCategories] = useState([]);
  const [countries, setCountries] = useState([]);
  const [areas, setAreas] = useState([]);
  const [selectedCountryId, setSelectedCountryId] = useState("");
  const [selectedCountryCode, setSelectedCountryCode] = useState("");
  const [selectedAreaId, setSelectedAreaId] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);
  const [originalStockQuantity, setOriginalStockQuantity] = useState(null);
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const [uploadingImages, setUploadingImages] = useState({
    image_1: false,
    image_2: false,
    image_3: false,
  });
  const [localFiles, setLocalFiles] = useState({
    image_1: null,
    image_2: null,
    image_3: null,
  });
  const [localPreviews, setLocalPreviews] = useState({
    image_1: "",
    image_2: "",
    image_3: "",
  });
  const previewsRef = useRef(localPreviews);
  previewsRef.current = localPreviews;

  const [assistantNotes, setAssistantNotes] = useState("");
  const [assistantRequesting, setAssistantRequesting] = useState(false);
  const [assistantError, setAssistantError] = useState(null);
  const [assistantSuggestions, setAssistantSuggestions] = useState(null);
  const [appliedBanner, setAppliedBanner] = useState(false);

  useEffect(() => {
    if (!isAuthenticated) navigate("/auth");
  }, [isAuthenticated, navigate]);

  useEffect(() => {
    return () => {
      Object.values(previewsRef.current).forEach((url) => {
        if (url) URL.revokeObjectURL(url);
      });
    };
  }, []);

  useEffect(() => {
    if (!isEdit && user) {
      setForm((current) => ({
        ...current,
        city: current.city || user.city || "",
        country: current.country || user.country || "",
      }));
    }
  }, [isEdit, user]);

  useEffect(() => {
    fetchCategories().then(setCategories).catch(() => {});
    fetchCountries().then((items) => {
      setCountries(items);
      const storedCountry = (form.country || user?.country || "").trim().toLowerCase();
      const match = items.find(
        (country) =>
          country.name.toLowerCase() === storedCountry ||
          getCountryAlpha2(country.code).toLowerCase() === storedCountry
      );
      const worldCountry = WORLD_COUNTRIES.find(
        (country) => country.name.toLowerCase() === storedCountry
      );
      if (match) {
        setSelectedCountryId(match.id);
        setSelectedCountryCode(getCountryAlpha2(match.code));
      } else {
        setSelectedCountryId("");
        setSelectedCountryCode(worldCountry?.code || "");
      }
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!selectedCountryId) {
      setAreas([]);
      setSelectedAreaId("");
      return;
    }

    fetchAreas({ country: selectedCountryId, level: "province" })
      .then((items) => {
        setAreas(items);
        const storedCity = (form.city || "").trim();
        const match = items.find((area) => area.name.toLowerCase() === storedCity.toLowerCase());
        if (match) setSelectedAreaId(match.id);
      })
      .catch(() => setAreas([]));
  }, [selectedCountryId, form.city]);

  function handleCountryChange(countryCode) {
    const targetCountry = WORLD_COUNTRIES.find((country) => country.code === countryCode) || null;
    const storedCountry = countries.find(
      (country) => getCountryAlpha2(country.code) === countryCode
    );
    setSelectedCountryCode(countryCode);
    setSelectedCountryId(storedCountry?.id || "");
    setSelectedAreaId("");
    setAreas([]);
    setForm((current) => ({
      ...current,
      country: targetCountry ? targetCountry.name : "",
      city: "",
    }));
  }

  function handleAreaChange(areaId) {
    const targetArea = areas.find((area) => area.id === areaId) || null;
    setSelectedAreaId(areaId);
    setForm((current) => ({ ...current, city: targetArea ? targetArea.name : current.city }));
  }

  useEffect(() => {
    if (!isEdit) return;
    fetchProductForEdit(id)
      .then((p) => {
        setOriginalStockQuantity(p.stock_quantity);
        setForm({
          title: p.title,
          item_type: p.item_type || "product",
          description: p.description,
          category: p.category,
          price: p.price,
          currency: p.currency,
          price_unit: p.price_unit || "fixed",
          condition: p.condition,
          city: p.city,
          country: p.country,
          stock_quantity: p.stock_quantity,
          pending_expiration_hours: p.pending_expiration_hours || 48,
          variants: (p.variants || []).map((variant) => ({
            ...variant,
            attributesText: Object.entries(variant.attributes || {})
              .map(([key, value]) => `${key}=${value}`)
              .join(", "),
          })),
          shipping_cost: p.shipping_cost,
          sale_method: p.sale_method || "delivery",
          is_negotiable: p.is_negotiable !== false,
          min_offer_price: p.min_offer_price != null ? String(p.min_offer_price) : "",
          auto_accept_price: p.auto_accept_price != null ? String(p.auto_accept_price) : "",
          status: p.status,
          image_1: p.images?.[0]?.image_url || "",
          image_2: p.images?.[1]?.image_url || "",
          image_3: p.images?.[2]?.image_url || "",
        });
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [id, isEdit]);

  const update = (field) => (value) => setForm((f) => ({ ...f, [field]: value }));

  function addVariant() {
    setForm((current) => ({
      ...current,
      variants: [
        ...current.variants,
        {
          label: "",
          attributes: {},
          attributesText: "",
          stock_quantity: current.variants.length ? 0 : Number(current.stock_quantity || 0),
        },
      ],
    }));
  }

  function updateVariant(index, field, value) {
    setForm((current) => ({
      ...current,
      variants: current.variants.map((variant, variantIndex) =>
        variantIndex === index ? { ...variant, [field]: value } : variant
      ),
    }));
  }

  function removeVariant(index) {
    setForm((current) => ({
      ...current,
      variants: current.variants.filter((_, variantIndex) => variantIndex !== index),
    }));
  }

  const inputClass = cx(
    "w-full rounded-xl border px-4 py-2.5 text-sm outline-none focus:border-indigo-500",
    t.inputBg,
    t.border,
    t.textPrimary
  );

  const allCategories = useMemo(() => flattenCategories(categories), [categories]);
  const listingCategories = allCategories.filter(
    (category) => category.category_type === form.item_type
  );

  useEffect(() => {
    const selectedCategory = allCategories.find((category) => category.id === form.category);
    if (selectedCategory && selectedCategory.category_type !== form.item_type) {
      setForm((current) => ({ ...current, category: "" }));
    }
  }, [allCategories, form.category, form.item_type]);

  async function handleImageSelection(fileList) {
    const files = Array.from(fileList || []);
    const availableFields = ["image_1", "image_2", "image_3"].filter(
      (field) => !form[field] && !localFiles[field]
    );
    if (files.length > availableFields.length) {
      setError("Vous pouvez ajouter jusqu'à trois photos.");
      return;
    }
    setError(null);
    setAssistantSuggestions(null);

    for (const [index, file] of files.entries()) {
      const field = availableFields[index];
      const previewUrl = URL.createObjectURL(file);
      setLocalFiles((current) => ({ ...current, [field]: file }));
      setLocalPreviews((current) => {
        if (current[field]) URL.revokeObjectURL(current[field]);
        return { ...current, [field]: previewUrl };
      });
      setUploadingImages((current) => ({ ...current, [field]: true }));
      try {
        const url = await uploadToCloudinary(file);
        setForm((current) => ({ ...current, [field]: url }));
      } catch (err) {
        setLocalFiles((current) => ({ ...current, [field]: null }));
        setLocalPreviews((current) => {
          if (current[field]) URL.revokeObjectURL(current[field]);
          return { ...current, [field]: "" };
        });
        setError(err.message || "Le téléchargement de la photo a échoué.");
      } finally {
        setUploadingImages((current) => ({ ...current, [field]: false }));
      }
    }
  }

  function clearPhotoSlot(field) {
    setForm((current) => ({ ...current, [field]: "" }));
    setLocalFiles((current) => ({ ...current, [field]: null }));
    setLocalPreviews((current) => {
      if (current[field]) URL.revokeObjectURL(current[field]);
      return { ...current, [field]: "" };
    });
  }

  async function handleAssistantRequest() {
    const pickedFiles = ["image_1", "image_2", "image_3"]
      .map((field) => localFiles[field])
      .filter(Boolean);
    const imageUrls = [form.image_1, form.image_2, form.image_3].filter((url) =>
      url.startsWith("https://")
    );
    const cleanNotes = assistantNotes.trim();

    if (!pickedFiles.length && !imageUrls.length && !cleanNotes && !form.title.trim() && !form.description.trim()) {
      setAssistantError("Décrivez votre article en une phrase ou ajoutez une photo pour démarrer.");
      return;
    }

    setAssistantRequesting(true);
    setAssistantError(null);
    setAssistantSuggestions(null);
    setAppliedBanner(false);
    try {
      const suggestions = await requestListingSuggestions({
        files: pickedFiles,
        image_urls: imageUrls,
        notes: cleanNotes,
        item_type: form.item_type,
        title: form.title,
        description: form.description,
        category_id: form.category || null,
        currency: form.currency,
        price: form.price,
      });
      setAssistantSuggestions(suggestions);
    } catch (err) {
      setAssistantError(err.message);
    } finally {
      setAssistantRequesting(false);
    }
  }

  function applyAllSuggestions() {
    if (!assistantSuggestions) return;
    const nextType =
      assistantSuggestions.item_type === "service" || assistantSuggestions.item_type === "product"
        ? assistantSuggestions.item_type
        : form.item_type;
    const validCat = allCategories.find(
      (c) => c.id === assistantSuggestions.category_id && c.category_type === nextType
    );
    const validCondition = CONDITIONS.some((c) => c.value === assistantSuggestions.condition)
      ? assistantSuggestions.condition
      : form.condition;
    const hasSuggestedPrice =
      assistantSuggestions.suggested_price != null &&
      Number(assistantSuggestions.suggested_price) > 0;
    const nextCurrency =
      assistantSuggestions.suggested_currency === "CDF" ||
      assistantSuggestions.suggested_currency === "USD"
        ? assistantSuggestions.suggested_currency
        : form.currency;

    setForm((current) => ({
      ...current,
      item_type: nextType,
      title: assistantSuggestions.title || current.title,
      description: assistantSuggestions.description || current.description,
      category: validCat ? validCat.id : current.category,
      condition: nextType === "product" ? validCondition : "",
      price: hasSuggestedPrice ? String(assistantSuggestions.suggested_price) : current.price,
      currency: hasSuggestedPrice ? nextCurrency : current.currency,
      variants: nextType === "service" ? [] : current.variants,
    }));
    setAppliedBanner(true);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const images = [form.image_1, form.image_2, form.image_3].filter(Boolean);
    const payload = {
      item_type: form.item_type,
      title: form.title,
      description: form.description,
      category: form.category,
      price: form.price,
      currency: form.currency,
      price_unit: form.price_unit,
      condition: form.item_type === "product" ? form.condition : "",
      city: form.city,
      country: form.country,
      stock_quantity:
        form.item_type === "product"
          ? form.variants.length
            ? form.variants.reduce((total, variant) => total + Number(variant.stock_quantity || 0), 0)
            : Number(form.stock_quantity)
          : 1,
      pending_expiration_hours: Number(form.pending_expiration_hours),
      ...(form.item_type === "product" && form.variants.length > 0
        ? {
            variants: form.variants.map((variant) => ({
              ...(variant.id ? { id: variant.id } : {}),
              label: variant.label,
              attributes: Object.fromEntries(
                (variant.attributesText || "")
                  .split(",")
                  .map((pair) => pair.trim().split("="))
                  .filter(([key, value]) => key && value)
                  .map(([key, value]) => [key.trim(), value.trim()])
              ),
              stock_quantity: Number(variant.stock_quantity),
            })),
          }
        : {}),
      ...(isEdit && form.item_type === "product"
        ? { expected_stock_quantity: originalStockQuantity }
        : {}),
      shipping_cost: form.item_type === "product" ? form.shipping_cost : 0,
      sale_method: form.item_type === "product" ? form.sale_method : "delivery",
      is_negotiable: form.item_type === "product" ? Boolean(form.is_negotiable) : false,
      min_offer_price:
        form.item_type === "product" && form.is_negotiable && String(form.min_offer_price).trim() !== ""
          ? Number(form.min_offer_price)
          : null,
      auto_accept_price:
        form.item_type === "product" && form.is_negotiable && String(form.auto_accept_price).trim() !== ""
          ? Number(form.auto_accept_price)
          : null,
      status: form.status,
      images,
    };
    try {
      if (isEdit) await updateProduct(id, payload);
      else await createProduct(payload);
      navigate("/vendeur");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const pickedPhotoCount = ["image_1", "image_2", "image_3"].filter(
    (field) => form[field] || localFiles[field]
  ).length;
  const anyUploading = Object.values(uploadingImages).some(Boolean);

  return (
    <div className={cx("min-h-screen transition-colors duration-300", t.pageBg, t.textPrimary)}>
      <SiteHeader />

      <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
        <SectionHeading
          title={isEdit ? "Modifier l'annonce" : "Nouvelle annonce"}
          subtitle="Rédigez vous-même ou laissez l'assistant pré-remplir le formulaire à partir d'une photo ou d'une courte note."
          t={t}
        />

        {loading ? (
          <LoadingBlock t={t} />
        ) : (
          <div className="mt-6 flex flex-col gap-8">
            {/* Step 1: AI Pre-fill Assistant */}
            <section
              className={cx("rounded-2xl border p-5 sm:p-6", t.cardBg, t.border)}
              aria-labelledby="listing-assistant-title"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2
                    id="listing-assistant-title"
                    className={cx("flex items-center gap-2 text-base font-semibold", t.textPrimary)}
                  >
                    <Sparkles className="h-4 w-4 text-indigo-500" />
                    Pré-remplir avec l&apos;IA
                  </h2>
                  <p className={cx("mt-1 text-sm", t.textMuted)}>
                    Décrivez brièvement ce que vous proposez ou ajoutez une photo, puis appliquez les suggestions en un clic.
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                {AI_QUICK_EXAMPLES.map((example) => (
                  <button
                    key={example}
                    type="button"
                    onClick={() => setAssistantNotes(example)}
                    className={cx(
                      "rounded-lg border px-3 py-1.5 text-left text-xs transition hover:border-indigo-500",
                      t.inputBg,
                      t.border,
                      t.textSecondary
                    )}
                  >
                    {example}
                  </button>
                ))}
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                <label className="block">
                  <span className={cx("mb-1.5 block text-xs font-semibold uppercase tracking-wide", t.textMuted)}>
                    Note rapide (ou photo ci-dessous)
                  </span>
                  <input
                    type="text"
                    value={assistantNotes}
                    onChange={(e) => setAssistantNotes(e.target.value)}
                    placeholder="Ex. Montre Casio argentée neuve, 45 USD, remise Kinshasa"
                    className={inputClass}
                  />
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  <label
                    className={cx(
                      "inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium transition hover:border-indigo-500",
                      t.border,
                      t.textPrimary,
                      anyUploading && "pointer-events-none opacity-60"
                    )}
                  >
                    <ImagePlus className="h-4 w-4" />
                    {pickedPhotoCount > 0 ? `${pickedPhotoCount} photo(s)` : "Ajouter photo"}
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      disabled={anyUploading}
                      className="sr-only"
                      onChange={(event) => {
                        handleImageSelection(event.target.files);
                        event.target.value = "";
                      }}
                    />
                  </label>

                  <Button
                    type="button"
                    onClick={handleAssistantRequest}
                    disabled={assistantRequesting || anyUploading}
                    loading={assistantRequesting}
                    className="min-h-10 w-auto rounded-xl px-4"
                  >
                    {assistantRequesting ? "Rédaction…" : "Générer l'annonce"}
                  </Button>
                </div>
              </div>

              {assistantError && (
                <div className="mt-4">
                  <Alert type="error">{assistantError}</Alert>
                </div>
              )}

              {assistantSuggestions && (
                <div className={cx("mt-5 border-t pt-5", t.border)}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className={cx("text-sm font-semibold", t.textPrimary)}>
                        Proposition prête
                      </p>
                      <p className={cx("text-xs", t.textMuted)}>
                        Type : {assistantSuggestions.item_type === "service" ? "Service" : "Produit"}
                        {assistantSuggestions.category_id &&
                          ` · ${
                            allCategories.find((c) => c.id === assistantSuggestions.category_id)?.name ||
                            "Catégorie détectée"
                          }`}
                      </p>
                    </div>
                    <Button
                      type="button"
                      onClick={applyAllSuggestions}
                      className="min-h-10 w-auto rounded-xl px-4"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Check className="h-4 w-4" />
                        {appliedBanner ? "Appliqué au formulaire" : "Tout appliquer au formulaire"}
                      </span>
                    </Button>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-3 text-sm">
                    {assistantSuggestions.title && (
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className={t.textPrimary}>
                          <span className={cx("font-medium", t.textMuted)}>Titre : </span>
                          {assistantSuggestions.title}
                        </p>
                        <button
                          type="button"
                          onClick={() => update("title")(assistantSuggestions.title)}
                          className="text-xs font-semibold text-indigo-500 hover:underline"
                        >
                          Utiliser seul
                        </button>
                      </div>
                    )}

                    {assistantSuggestions.description && (
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <p className={cx("min-w-0 flex-1 whitespace-pre-wrap", t.textPrimary)}>
                          <span className={cx("font-medium", t.textMuted)}>Description : </span>
                          {assistantSuggestions.description}
                        </p>
                        <button
                          type="button"
                          onClick={() => update("description")(assistantSuggestions.description)}
                          className="text-xs font-semibold text-indigo-500 hover:underline"
                        >
                          Utiliser seule
                        </button>
                      </div>
                    )}

                    {assistantSuggestions.suggested_price > 0 && (
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <div>
                          <p className={t.textPrimary}>
                            <span className={cx("font-medium", t.textMuted)}>Prix conseillé : </span>
                            <span className="font-mono font-semibold">
                              {assistantSuggestions.suggested_price}{" "}
                              {assistantSuggestions.suggested_currency || "USD"}
                            </span>
                          </p>
                          {assistantSuggestions.price_rationale && (
                            <p className={cx("mt-0.5 text-xs", t.textMuted)}>
                              {assistantSuggestions.price_rationale}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setForm((current) => ({
                              ...current,
                              price: String(assistantSuggestions.suggested_price),
                              currency:
                                assistantSuggestions.suggested_currency === "CDF" ||
                                assistantSuggestions.suggested_currency === "USD"
                                  ? assistantSuggestions.suggested_currency
                                  : current.currency,
                            }))
                          }
                          className="text-xs font-semibold text-indigo-500 hover:underline"
                        >
                          Utiliser seul
                        </button>
                      </div>
                    )}

                    {assistantSuggestions.quality_suggestions?.length > 0 && (
                      <p className={cx("text-xs", t.textMuted)}>
                        Conseils : {assistantSuggestions.quality_suggestions.join(" · ")}
                      </p>
                    )}

                    {assistantSuggestions.disclaimer && (
                      <p className={cx("text-xs", t.textMuted)}>{assistantSuggestions.disclaimer}</p>
                    )}
                  </div>
                </div>
              )}
            </section>

            {/* Manual / Pre-filled Form */}
            <form onSubmit={handleSubmit} className="flex flex-col gap-8">
              {error && <Alert type="error">{error}</Alert>}

              {/* Section 1: Informations principales */}
              <section className={cx("flex flex-col gap-4 border-b pb-7", t.border)}>
                <h2 className={cx("text-base font-semibold", t.textPrimary)}>
                  1. Informations principales
                </h2>

                <fieldset>
                  <legend className={cx("mb-2 text-sm font-medium", t.textPrimary)}>
                    Type d&apos;annonce
                  </legend>
                  <div className={cx("grid grid-cols-2 gap-2 rounded-xl border p-1", t.border)}>
                    {[
                      ["product", "Produit"],
                      ["service", "Service"],
                    ].map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        aria-pressed={form.item_type === value}
                        onClick={() => {
                          setForm((current) => ({
                            ...current,
                            item_type: value,
                            category:
                              allCategories.find((category) => category.id === current.category)
                                ?.category_type === value
                                ? current.category
                                : "",
                            condition:
                              value === "product" && !current.condition
                                ? "bon_etat"
                                : current.condition,
                            variants: value === "service" ? [] : current.variants,
                          }));
                        }}
                        className={cx(
                          "rounded-lg px-3 py-2 text-sm font-medium transition",
                          form.item_type === value ? "bg-indigo-600 text-white" : t.textMuted
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </fieldset>

                <TextField label="Titre" value={form.title} onChange={update("title")} required t={t} />

                <label className="block">
                  <span className={cx("mb-1 block text-sm font-medium", t.textPrimary)}>
                    Description
                  </span>
                  <textarea
                    value={form.description}
                    onChange={(e) => update("description")(e.target.value)}
                    required
                    rows={4}
                    placeholder={
                      form.item_type === "service"
                        ? "Décrivez la prestation, vos disponibilités et les conditions…"
                        : "Décrivez l'article…"
                    }
                    className={inputClass}
                  />
                </label>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className={cx("mb-1 block text-sm font-medium", t.textPrimary)}>
                      Catégorie
                    </span>
                    <select
                      value={form.category}
                      onChange={(e) => update("category")(e.target.value)}
                      required
                      className={inputClass}
                    >
                      <option value="">Choisir…</option>
                      {listingCategories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {form.item_type === "product" && (
                    <label className="block">
                      <span className={cx("mb-1 block text-sm font-medium", t.textPrimary)}>État</span>
                      <select
                        value={form.condition}
                        onChange={(e) => update("condition")(e.target.value)}
                        className={inputClass}
                      >
                        {CONDITIONS.map((c) => (
                          <option key={c.value} value={c.value}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              </section>

              {/* Section 2: Tarif, remise et stock */}
              <section className={cx("flex flex-col gap-4 border-b pb-7", t.border)}>
                <h2 className={cx("text-base font-semibold", t.textPrimary)}>
                  2. Tarif et disponibilité
                </h2>

                <div
                  className={cx(
                    "grid grid-cols-2 gap-3",
                    form.item_type === "service" ? "sm:grid-cols-3" : "sm:grid-cols-3"
                  )}
                >
                  <TextField
                    label={form.item_type === "service" ? "Tarif" : "Prix"}
                    type="number"
                    value={form.price}
                    onChange={update("price")}
                    required
                    t={t}
                  />
                  <label className="block">
                    <span className={cx("mb-1 block text-sm font-medium", t.textPrimary)}>
                      Devise
                    </span>
                    <select
                      value={form.currency}
                      onChange={(e) => update("currency")(e.target.value)}
                      className={inputClass}
                    >
                      <option value="USD">USD</option>
                      <option value="CDF">CDF</option>
                    </select>
                  </label>
                  {form.item_type === "service" ? (
                    <label className="block col-span-2 sm:col-span-1">
                      <span className={cx("mb-1 block text-sm font-medium", t.textPrimary)}>
                        Tarification
                      </span>
                      <select
                        value={form.price_unit}
                        onChange={(e) => update("price_unit")(e.target.value)}
                        className={inputClass}
                      >
                        <option value="fixed">Forfait</option>
                        <option value="hour">Par heure</option>
                        <option value="day">Par jour</option>
                      </select>
                    </label>
                  ) : (
                    <TextField
                      label="Frais de livraison"
                      type="number"
                      value={form.sale_method === "delivery" ? form.shipping_cost : 0}
                      onChange={update("shipping_cost")}
                      disabled={form.sale_method === "pickup"}
                      t={t}
                    />
                  )}
                </div>

                {form.item_type === "product" && (
                  <>
                    <fieldset>
                      <legend className={cx("mb-2 block text-sm font-medium", t.textPrimary)}>
                        Mode de vente
                      </legend>
                      <div className={cx("grid grid-cols-2 gap-2 rounded-xl border p-1", t.border)}>
                        {[
                          ["delivery", "Livraison"],
                          ["pickup", "Remise à la boutique"],
                        ].map(([value, label]) => (
                          <button
                            key={value}
                            type="button"
                            aria-pressed={form.sale_method === value}
                            onClick={() => update("sale_method")(value)}
                            className={cx(
                              "rounded-lg px-3 py-2 text-sm font-semibold transition",
                              form.sale_method === value ? "bg-indigo-600 text-white" : t.textMuted
                            )}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </fieldset>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      {form.variants.length === 0 ? (
                        <TextField
                          label="Stock disponible"
                          type="number"
                          value={form.stock_quantity}
                          onChange={update("stock_quantity")}
                          required
                          t={t}
                        />
                      ) : (
                        <div className="flex items-center">
                          <p className={cx("text-sm font-medium", t.textPrimary)}>
                            Stock total :{" "}
                            {form.variants.reduce(
                              (total, variant) => total + Number(variant.stock_quantity || 0),
                              0
                            )}{" "}
                            unité(s)
                          </p>
                        </div>
                      )}
                      <TextField
                        label="Expiration commande (heures)"
                        type="number"
                        min={1}
                        step={1}
                        value={form.pending_expiration_hours}
                        onChange={update("pending_expiration_hours")}
                        required
                        t={t}
                      />
                    </div>

                    <div className={cx("rounded-xl border p-4", t.border)}>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <p className={cx("text-sm font-semibold", t.textPrimary)}>
                            Négociation de prix
                          </p>
                          <p className={cx("text-xs", t.textMuted)}>
                            Autorisez les acheteurs à proposer un prix et définissez vos seuils automatiques privés.
                          </p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={Boolean(form.is_negotiable)}
                          onClick={() => update("is_negotiable")(!form.is_negotiable)}
                          className={cx(
                            "min-h-9 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition",
                            form.is_negotiable
                              ? "bg-indigo-600 text-white"
                              : cx("border", t.border, t.textMuted)
                          )}
                        >
                          {form.is_negotiable ? "Négociable" : "Prix ferme"}
                        </button>
                      </div>

                      {form.is_negotiable && (
                        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                          <TextField
                            label={`Refus auto en dessous de (${form.currency}, privé)`}
                            type="number"
                            min="0.01"
                            step="0.01"
                            placeholder="Optionnel (ex. 70 % du prix)"
                            value={form.min_offer_price}
                            onChange={update("min_offer_price")}
                            t={t}
                          />
                          <TextField
                            label={`Acceptation auto dès (${form.currency}, privé)`}
                            type="number"
                            min="0.01"
                            step="0.01"
                            placeholder="Optionnel (ex. 90 % du prix)"
                            value={form.auto_accept_price}
                            onChange={update("auto_accept_price")}
                            t={t}
                          />
                        </div>
                      )}
                    </div>

                    {form.variants.map((variant, index) => (
                      <div
                        key={variant.id || `variant-${index}`}
                        className={cx(
                          "grid grid-cols-1 gap-3 rounded-xl border p-3 sm:grid-cols-[1fr_1fr_8rem_auto]",
                          t.border,
                          t.cardBg
                        )}
                      >
                        <TextField
                          label="Variante"
                          value={variant.label}
                          onChange={(value) => updateVariant(index, "label", value)}
                          required
                          t={t}
                        />
                        <TextField
                          label="Attributs (taille=M, couleur=Noir)"
                          value={variant.attributesText || ""}
                          onChange={(value) => updateVariant(index, "attributesText", value)}
                          t={t}
                        />
                        <TextField
                          label="Quantité"
                          type="number"
                          value={variant.stock_quantity}
                          onChange={(value) => updateVariant(index, "stock_quantity", value)}
                          required
                          t={t}
                        />
                        <button
                          type="button"
                          onClick={() => removeVariant(index)}
                          disabled={form.variants.length === 1}
                          aria-label={`Retirer la variante ${variant.label || index + 1}`}
                          className="self-end rounded-lg border border-rose-200 p-2 text-rose-600 disabled:opacity-40"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={addVariant}
                      className="self-start text-sm font-semibold text-indigo-600 hover:underline"
                    >
                      + Ajouter une variante (taille, couleur…)
                    </button>
                  </>
                )}
              </section>

              {/* Section 3: Localisation et photos */}
              <section className={cx("flex flex-col gap-4 border-b pb-7", t.border)}>
                <h2 className={cx("text-base font-semibold", t.textPrimary)}>
                  3. Localisation et photos
                </h2>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className={cx("mb-1 block text-sm font-medium", t.textPrimary)}>Pays</span>
                    <select
                      value={selectedCountryCode}
                      onChange={(event) => handleCountryChange(event.target.value)}
                      className={inputClass}
                    >
                      <option value="">Sélectionner un pays</option>
                      {WORLD_COUNTRIES.map((country) => (
                        <option key={country.code} value={country.code}>
                          {country.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className={cx("mb-1 block text-sm font-medium", t.textPrimary)}>
                      Province / commune
                    </span>
                    <select
                      value={selectedAreaId}
                      onChange={(event) => handleAreaChange(event.target.value)}
                      className={inputClass}
                      disabled={!selectedCountryId}
                    >
                      <option value="">Sélectionner</option>
                      {areas.map((area) => (
                        <option key={area.id} value={area.id}>
                          {area.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <TextField
                    label="Ville affichée"
                    value={form.city}
                    onChange={update("city")}
                    required
                    t={t}
                  />
                  <TextField
                    label="Pays affiché"
                    value={form.country}
                    onChange={update("country")}
                    required
                    t={t}
                  />
                </div>

                <div className="mt-2">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className={cx("text-sm font-medium", t.textPrimary)}>Photos</span>
                      <p className={cx("text-xs", t.textMuted)}>
                        Jusqu&apos;à 3 photos ou URL d&apos;images.
                      </p>
                    </div>
                    <label
                      className={cx(
                        "inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-semibold",
                        t.border,
                        t.textPrimary,
                        anyUploading && "pointer-events-none opacity-60"
                      )}
                    >
                      <ImagePlus className="h-4 w-4" />
                      {anyUploading ? "Envoi…" : "Choisir des photos"}
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        disabled={anyUploading}
                        className="sr-only"
                        onChange={(event) => {
                          handleImageSelection(event.target.files);
                          event.target.value = "";
                        }}
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {[
                      ["image_1", "Photo 1"],
                      ["image_2", "Photo 2"],
                      ["image_3", "Photo 3"],
                    ].map(([field, label]) => {
                      const previewSrc = form[field] || localPreviews[field];
                      return (
                        <div
                          key={field}
                          className={cx("min-w-0 rounded-xl border p-3", t.border, t.cardBg)}
                        >
                          <div className="relative mb-2 aspect-square overflow-hidden rounded-lg bg-black/5">
                            {previewSrc ? (
                              <img
                                src={previewSrc}
                                alt={label}
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div
                                className={cx(
                                  "flex h-full items-center justify-center text-sm",
                                  t.textMuted
                                )}
                              >
                                {uploadingImages[field] ? "Envoi…" : label}
                              </div>
                            )}
                            {previewSrc && (
                              <button
                                type="button"
                                onClick={() => clearPhotoSlot(field)}
                                aria-label={`Supprimer ${label.toLowerCase()}`}
                                className="absolute right-2 top-2 rounded-full bg-white p-2 text-rose-600 shadow"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                          <TextField
                            label={`URL ${label.toLowerCase()}`}
                            value={form[field]}
                            onChange={update(field)}
                            t={t}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* Section 4: Publication */}
              <section className="flex flex-col gap-4">
                <h2 className={cx("text-base font-semibold", t.textPrimary)}>4. Publication</h2>
                <label className="block">
                  <span className={cx("mb-1 block text-sm font-medium", t.textPrimary)}>Statut</span>
                  <select
                    value={form.status}
                    onChange={(e) => update("status")(e.target.value)}
                    className={inputClass}
                  >
                    <option value="draft">Brouillon</option>
                    <option value="published">Publié</option>
                    <option value="archived">Archivé</option>
                  </select>
                </label>

                <Button type="submit" loading={saving} disabled={saving || anyUploading}>
                  {anyUploading
                    ? "Préparation des photos…"
                    : form.status === "draft"
                      ? "Enregistrer le brouillon"
                      : form.status === "archived"
                        ? "Archiver l'annonce"
                        : isEdit
                          ? "Enregistrer les modifications"
                          : "Publier l'annonce"}
                </Button>
              </section>
            </form>
          </div>
        )}
      </div>

      <SiteFooter t={t} />
    </div>
  );
}
