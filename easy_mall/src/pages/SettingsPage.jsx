import React, { useEffect, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { CheckCircle2, Lock, Mail, MapPin, Pencil, Plus, Store, Trash2, UserRound } from "lucide-react";
import { SiteHeader } from "../components/layout/SiteHeader";
import { SiteFooter } from "../components/layout/SiteFooter";
import { SectionHeading } from "../components/ui/StatusBlocks";
import { AreaField, TextField, PhoneField, PasswordField, Button, Alert } from "../components/ui/FormControls";
import { useTheme } from "../features/theme/ThemeContext";
import { useAuth } from "../features/auth/AuthContext";
import { updateProfile, changePassword } from "../features/profile/api";
import {
  createPrivateAddress,
  deletePrivateAddress,
  fetchAreas,
  fetchCountries,
  fetchPrivateAddresses,
  updatePrivateAddress,
} from "../features/localization/api";
import { WORLD_COUNTRIES, getCountryAlpha2 } from "../features/localization/countries";
import { uploadToCloudinary } from "../lib/cloudinary";
import { cx } from "../styles/theme";

const EMPTY_ADDRESS = {
  label: "",
  countryId: "",
  countryCode: "",
  countryName: "",
  areaName: "",
  streetAddress: "",
  landmark: "",
  phoneNumber: "",
  isDefault: true,
};

const SETTINGS_SECTIONS = [
  { id: "profil", label: "Profil personnel", description: "Identité, photo, bio et contact", icon: UserRound },
  { id: "boutique", label: "Boutique & Vendeur", description: "Statut, vitrine et contact WhatsApp", icon: Store },
  { id: "adresses", label: "Adresses de livraison", description: "Vos adresses privées de commande", icon: MapPin },
  { id: "securite", label: "Mot de passe", description: "Sécurité et accès au compte", icon: Lock },
];

function resolveInitialSection(searchParams, hash) {
  const param = searchParams.get("section");
  if (SETTINGS_SECTIONS.some((s) => s.id === param)) return param;
  const cleanHash = String(hash || "").replace(/^#/, "");
  if (SETTINGS_SECTIONS.some((s) => s.id === cleanHash)) return cleanHash;
  return "profil";
}

export default function SettingsPage() {
  const { t } = useTheme();
  const { user, isAuthenticated, bootstrapping, updateUser, resendEmailVerification, authLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeSection, setActiveSection] = useState(() => resolveInitialSection(searchParams, location.hash));
  const [resendNotice, setResendNotice] = useState(null);
  const [resendError, setResendError] = useState(null);

  useEffect(() => {
    if (!bootstrapping && !isAuthenticated) navigate("/auth");
  }, [bootstrapping, isAuthenticated, navigate]);

  useEffect(() => {
    const target = resolveInitialSection(searchParams, location.hash);
    if (searchParams.get("section") || location.hash) {
      setActiveSection(target);
    }
  }, [location.hash, searchParams]);

  function selectSection(sectionId) {
    setActiveSection(sectionId);
    setSearchParams({ section: sectionId }, { replace: true });
  }

  async function handleResend() {
    setResendNotice(null);
    setResendError(null);
    try {
      await resendEmailVerification();
      setResendNotice("Code de vérification renvoyé.");
    } catch (err) {
      setResendError(err.message);
    }
  }

  const [form, setForm] = useState({
    first_name: user?.first_name || "",
    last_name: user?.last_name || "",
    bio: user?.bio || "",
    avatar_url: user?.avatar_url || "",
    city: user?.city || "",
    country: user?.country || "",
    seller_type: user?.seller_type || "individual",
    shop_name: user?.shop_name || "",
    shop_description: user?.shop_description || "",
    shop_logo_url: user?.shop_logo_url || "",
    shop_cover_url: user?.shop_cover_url || "",
    show_phone_on_listings: Boolean(user?.show_phone_on_listings),
    phone_number: user?.phone_number || "",
  });
  const [profileError, setProfileError] = useState(null);
  const [profileNotice, setProfileNotice] = useState(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingShopImage, setUploadingShopImage] = useState({ logo: false, cover: false });
  const [countries, setCountries] = useState([]);
  const [areas, setAreas] = useState([]);
  const [selectedCountryId, setSelectedCountryId] = useState("");
  const [selectedCountryCode, setSelectedCountryCode] = useState("");
  const update = (field) => (value) => setForm((f) => ({ ...f, [field]: value }));

  useEffect(() => {
    fetchCountries().then((data) => {
      setCountries(data);
      if (!data.length) return;
      const userCountry = (user?.country || "").trim();
      const match = data.find((country) => country.name.toLowerCase() === userCountry.toLowerCase()
        || country.code.toLowerCase() === userCountry.toLowerCase());
      if (match) {
        setSelectedCountryId(match.id);
        setSelectedCountryCode(getCountryAlpha2(match.code));
      } else {
        const worldCountry = WORLD_COUNTRIES.find((country) => country.name.toLowerCase() === userCountry.toLowerCase());
        setSelectedCountryId("");
        setSelectedCountryCode(worldCountry?.code || "");
      }
    }).catch(() => {});
  }, [user?.country]);

  useEffect(() => {
    if (!selectedCountryId) {
      setAreas([]);
      return;
    }

    fetchAreas({ country: selectedCountryId, level: "province" })
      .then(setAreas)
      .catch(() => setAreas([]));
  }, [selectedCountryId]);

  function handleCountryChange(countryCode) {
    const targetCountry = WORLD_COUNTRIES.find((country) => country.code === countryCode);
    const storedCountry = countries.find((country) => getCountryAlpha2(country.code) === countryCode);
    setSelectedCountryCode(countryCode);
    setSelectedCountryId(storedCountry?.id || "");
    setAreas([]);
    update("country")(targetCountry ? targetCountry.name : "");
    update("city")("");
  }

  async function handleAvatarChange(file) {
    if (!file) return;
    setUploadingAvatar(true);
    setProfileError(null);
    try {
      update("avatar_url")(await uploadToCloudinary(file));
    } catch (error) {
      setProfileError(error.message || "Le téléchargement de la photo a échoué.");
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleShopImageChange(field, file) {
    if (!file) return;
    const key = field === "shop_logo_url" ? "logo" : "cover";
    setUploadingShopImage((current) => ({ ...current, [key]: true }));
    setProfileError(null);
    try {
      update(field)(await uploadToCloudinary(file));
    } catch (error) {
      setProfileError(error.message || "Le téléchargement de l'image de boutique a échoué.");
    } finally {
      setUploadingShopImage((current) => ({ ...current, [key]: false }));
    }
  }

  async function handleProfileSubmit(e) {
    e.preventDefault();
    setSavingProfile(true);
    setProfileError(null);
    setProfileNotice(null);
    try {
      const updated = await updateProfile(form);
      updateUser(updated);
      setProfileNotice("Profil mis à jour.");
    } catch (err) {
      setProfileError(err.message);
    } finally {
      setSavingProfile(false);
    }
  }

  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordError, setPasswordError] = useState(null);
  const [passwordNotice, setPasswordNotice] = useState(null);
  const [savingPassword, setSavingPassword] = useState(false);

  const [addresses, setAddresses] = useState([]);
  const [addressesLoading, setAddressesLoading] = useState(false);
  const [addressForm, setAddressForm] = useState(EMPTY_ADDRESS);
  const [editingAddressId, setEditingAddressId] = useState(null);
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [addressAreas, setAddressAreas] = useState([]);
  const [addressSaving, setAddressSaving] = useState(false);
  const [addressError, setAddressError] = useState(null);
  const [addressNotice, setAddressNotice] = useState(null);

  useEffect(() => {
    if (!isAuthenticated) return;
    setAddressesLoading(true);
    fetchPrivateAddresses()
      .then((list) => {
        const items = Array.isArray(list) ? list : [];
        setAddresses(items);
        if (items.length === 0) {
          setShowAddressForm(true);
        }
      })
      .catch(() => {})
      .finally(() => setAddressesLoading(false));
  }, [isAuthenticated]);

  useEffect(() => {
    if (!addressForm.countryId) {
      setAddressAreas([]);
      return;
    }
    fetchAreas({ country: addressForm.countryId, level: "province" })
      .then(setAddressAreas)
      .catch(() => setAddressAreas([]));
  }, [addressForm.countryId]);

  function updateAddressField(field, value) {
    setAddressForm((current) => ({ ...current, [field]: value }));
  }

  function handleAddressCountryChange(countryCode) {
    const country = WORLD_COUNTRIES.find((item) => item.code === countryCode);
    const savedCountry = countries.find((item) => getCountryAlpha2(item.code) === countryCode);
    setAddressForm((current) => ({
      ...current,
      countryId: savedCountry?.id || "",
      countryCode: country?.code || "",
      countryName: country?.name || "",
      areaName: "",
    }));
  }

  function startEditAddress(addr) {
    const rawCode = addr.country?.code || "";
    const alpha2 = rawCode ? getCountryAlpha2(rawCode) : "";
    const matchedWorld = WORLD_COUNTRIES.find(
      (c) =>
        (alpha2 && c.code === alpha2) ||
        (addr.country?.name && c.name.toLowerCase() === addr.country.name.toLowerCase())
    );
    const matchedSaved = countries.find(
      (c) => c.id === addr.country?.id || (matchedWorld && getCountryAlpha2(c.code) === matchedWorld.code)
    );
    setEditingAddressId(addr.id);
    setAddressForm({
      label: addr.label || "",
      countryId: matchedSaved?.id || addr.country?.id || "",
      countryCode: matchedWorld?.code || alpha2 || "",
      countryName: matchedWorld?.name || addr.country?.name || "",
      areaName: addr.administrative_area_name || addr.administrative_area?.name || "",
      streetAddress: addr.street_address || "",
      landmark: addr.landmark || "",
      phoneNumber: addr.phone_number || "",
      isDefault: Boolean(addr.is_default),
    });
    setAddressError(null);
    setAddressNotice(null);
    setShowAddressForm(true);
  }

  function startNewAddress() {
    setEditingAddressId(null);
    setAddressForm({ ...EMPTY_ADDRESS, isDefault: addresses.length === 0 });
    setAddressError(null);
    setAddressNotice(null);
    setShowAddressForm(true);
  }

  async function handleAddressSubmit(e) {
    e.preventDefault();
    setAddressSaving(true);
    setAddressError(null);
    setAddressNotice(null);
    const payload = {
      label: addressForm.label,
      country_id: addressForm.countryId || null,
      country_code: addressForm.countryCode,
      country_name: addressForm.countryName,
      administrative_area_id: null,
      administrative_area_name: addressForm.areaName,
      street_address: addressForm.streetAddress,
      landmark: addressForm.landmark,
      phone_number: addressForm.phoneNumber,
      is_default: addressForm.isDefault,
    };
    try {
      if (editingAddressId) {
        const updated = await updatePrivateAddress(editingAddressId, payload);
        setAddresses((current) =>
          current.map((item) => {
            if (item.id === updated.id) return updated;
            return updated.is_default ? { ...item, is_default: false } : item;
          })
        );
        setAddressNotice("Adresse mise à jour.");
      } else {
        const created = await createPrivateAddress(payload);
        setAddresses((current) => [
          created,
          ...(created.is_default ? current.map((item) => ({ ...item, is_default: false })) : current),
        ]);
        setAddressNotice("Adresse enregistrée.");
      }
      setEditingAddressId(null);
      setAddressForm(EMPTY_ADDRESS);
      setShowAddressForm(false);
    } catch (err) {
      setAddressError(err.message || "Impossible d’enregistrer cette adresse.");
    } finally {
      setAddressSaving(false);
    }
  }

  async function handleSetDefaultAddress(addr) {
    setAddressError(null);
    setAddressNotice(null);
    try {
      const updated = await updatePrivateAddress(addr.id, { is_default: true });
      setAddresses((current) =>
        current.map((item) => ({ ...item, is_default: item.id === updated.id }))
      );
      setAddressNotice("Adresse par défaut mise à jour.");
    } catch (err) {
      setAddressError(err.message || "Action impossible.");
    }
  }

  async function handleDeleteAddress(id) {
    setAddressError(null);
    setAddressNotice(null);
    try {
      await deletePrivateAddress(id);
      setAddresses((current) => {
        const next = current.filter((item) => item.id !== id);
        if (next.length === 0) setShowAddressForm(true);
        return next;
      });
      if (editingAddressId === id) {
        setEditingAddressId(null);
        setAddressForm(EMPTY_ADDRESS);
      }
      setAddressNotice("Adresse supprimée.");
    } catch (err) {
      setAddressError(err.message || "Suppression impossible.");
    }
  }

  async function handlePasswordSubmit(e) {
    e.preventDefault();
    setSavingPassword(true);
    setPasswordError(null);
    setPasswordNotice(null);
    try {
      await changePassword({ old_password: oldPassword, new_password: newPassword });
      updateUser({ has_password: true });
      setPasswordNotice(
        user?.has_password === false ? "Mot de passe défini avec succès." : "Mot de passe modifié."
      );
      setOldPassword("");
      setNewPassword("");
    } catch (err) {
      setPasswordError(err.message);
    } finally {
      setSavingPassword(false);
    }
  }

  const inputClass = cx(
    "w-full rounded-xl border px-4 py-2.5 text-sm outline-none focus:border-indigo-500",
    t.inputBg, t.border, t.textPrimary
  );

  return (
    <div className={cx("min-h-screen transition-colors duration-300", t.pageBg, t.textPrimary)}>
      <SiteHeader />

      <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <SectionHeading
          title="Paramètres du compte"
          subtitle="Choisissez une rubrique pour modifier uniquement les informations souhaitées."
          t={t}
        />

        <div className="grid gap-6 md:grid-cols-[260px_minmax(0,1fr)] md:items-start">
          {/* Menu de sélection des sections */}
          <nav
            aria-label="Rubriques des paramètres"
            className="grid grid-cols-2 gap-2 md:sticky md:top-24 md:grid-cols-1"
          >
            {SETTINGS_SECTIONS.map((section) => {
              const Icon = section.icon;
              const isActive = activeSection === section.id;
              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => selectSection(section.id)}
                  aria-current={isActive ? "page" : undefined}
                  className={cx(
                    "flex items-start gap-3 rounded-2xl border p-3.5 text-left transition",
                    isActive
                      ? "border-indigo-600 bg-indigo-600 text-white shadow-sm"
                      : cx(t.cardBorder, t.cardBg, "hover:border-indigo-400")
                  )}
                >
                  <Icon className={cx("mt-0.5 h-4 w-4 shrink-0", isActive ? "text-white" : "text-indigo-600")} />
                  <span className="min-w-0 flex-1">
                    <span className={cx("block text-sm font-semibold", isActive ? "text-white" : t.textPrimary)}>
                      {section.label}
                    </span>
                    <span className={cx("mt-0.5 hidden text-xs md:block", isActive ? "text-indigo-100" : t.textMuted)}>
                      {section.description}
                    </span>
                  </span>
                </button>
              );
            })}
          </nav>

          {/* Contenu de la section active uniquement */}
          <div className="min-w-0">
            {activeSection === "profil" && (
              <section aria-label="Profil personnel" className={cx("rounded-2xl border p-5 sm:p-6", t.cardBorder, t.cardBg)}>
                <div className="mb-5">
                  <h2 className={cx("text-lg font-semibold", t.textPrimary)}>Profil personnel</h2>
                  <p className={cx("mt-1 text-sm", t.textMuted)}>
                    Mettez à jour votre identité, votre photo et vos coordonnées publiques.
                  </p>
                </div>

                <div className={cx("mb-5 flex items-center justify-between gap-4 rounded-xl border p-3.5", t.border)}>
                  {user?.is_email_verified ? (
                    <span className="flex items-center gap-2 text-sm font-medium text-emerald-600">
                      <CheckCircle2 className="h-4 w-4" /> E-mail vérifié
                    </span>
                  ) : (
                    <>
                      <span className={cx("flex items-center gap-2 text-sm font-medium", t.textMuted)}>
                        <Mail className="h-4 w-4" /> E-mail non vérifié
                      </span>
                      <button
                        type="button"
                        onClick={handleResend}
                        disabled={authLoading}
                        className="text-sm font-semibold text-indigo-600 hover:underline disabled:opacity-60"
                      >
                        Renvoyer le code
                      </button>
                    </>
                  )}
                </div>
                {(resendNotice || resendError) && (
                  <div className="mb-5">
                    <Alert type={resendError ? "error" : "success"}>{resendError || resendNotice}</Alert>
                  </div>
                )}

                <form onSubmit={handleProfileSubmit} className="flex flex-col gap-4">
                  {profileError && <Alert type="error">{profileError}</Alert>}
                  {profileNotice && !profileError && <Alert type="success">{profileNotice}</Alert>}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <TextField label="Prénom" value={form.first_name} onChange={update("first_name")} t={t} />
                    <TextField label="Nom" value={form.last_name} onChange={update("last_name")} t={t} />
                  </div>
                  <label className="block">
                    <span className={cx("mb-1 block text-sm font-medium", t.textPrimary)}>Biographie</span>
                    <textarea value={form.bio} onChange={(e) => update("bio")(e.target.value)} rows={3} className={inputClass} />
                  </label>
                  <label className="block">
                    <span className={cx("mb-1 block text-sm font-medium", t.textPrimary)}>Photo de profil</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(event) => handleAvatarChange(event.target.files?.[0])}
                      className={cx("w-full rounded-xl border px-3 py-2 text-sm", t.border, t.inputBg, t.textPrimary)}
                    />
                    {uploadingAvatar && <span className={cx("mt-1 block text-xs", t.textMuted)}>Téléchargement de la photo…</span>}
                    {form.avatar_url && <img src={form.avatar_url} alt="Aperçu de la photo de profil" className="mt-2 h-20 w-20 rounded-full object-cover" />}
                  </label>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block">
                      <span className={cx("mb-1 block text-sm font-medium", t.textPrimary)}>Pays</span>
                      <select value={selectedCountryCode} onChange={(event) => handleCountryChange(event.target.value)} className={inputClass}>
                        <option value="">Sélectionner un pays</option>
                        {WORLD_COUNTRIES.map((country) => (
                          <option key={country.code} value={country.code}>{country.name}</option>
                        ))}
                      </select>
                    </label>
                    <AreaField label="Province / région" value={form.city} onChange={update("city")} areas={areas} placeholder="Choisir une suggestion ou saisir une région" maxLength={100} t={t} />
                  </div>
                  <PhoneField label="Téléphone" value={form.phone_number} onChange={update("phone_number")} defaultCountryCode={selectedCountryCode || "CD"} required t={t} />
                  <Button type="submit" loading={savingProfile || uploadingAvatar} disabled={uploadingAvatar}>Enregistrer le profil</Button>
                </form>
              </section>
            )}

            {activeSection === "boutique" && (
              <section aria-label="Boutique et vendeur" className={cx("rounded-2xl border p-5 sm:p-6", t.cardBorder, t.cardBg)}>
                <div className="mb-5">
                  <h2 className={cx("text-lg font-semibold", t.textPrimary)}>Boutique & Vendeur</h2>
                  <p className={cx("mt-1 text-sm", t.textMuted)}>
                    Configurez votre statut de vendeur, l’apparence de votre boutique et votre préférence de contact.
                  </p>
                </div>

                <form onSubmit={handleProfileSubmit} className="flex flex-col gap-4">
                  {profileError && <Alert type="error">{profileError}</Alert>}
                  {profileNotice && !profileError && <Alert type="success">{profileNotice}</Alert>}
                  <div className={cx("grid grid-cols-2 gap-3 rounded-xl border p-2", t.border)}>
                    {[
                      ["individual", "Particulier"],
                      ["professional", "Commerçant professionnel"],
                    ].map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => update("seller_type")(value)}
                        className={cx(
                          "rounded-lg px-3 py-2 text-sm font-semibold transition",
                          form.seller_type === value ? "bg-indigo-600 text-white" : t.textMuted
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <TextField label="Nom commercial de la boutique" value={form.shop_name} onChange={update("shop_name")} t={t} />
                  <label className="block">
                    <span className={cx("mb-1 block text-sm font-medium", t.textPrimary)}>Description de la boutique</span>
                    <textarea value={form.shop_description} onChange={(e) => update("shop_description")(e.target.value)} rows={3} className={inputClass} />
                  </label>
                  {[["shop_logo_url", "Logo de la boutique", "logo"], ["shop_cover_url", "Bannière de la boutique", "cover"]].map(([field, label, key]) => (
                    <label key={field} className="block">
                      <span className={cx("mb-1 block text-sm font-medium", t.textPrimary)}>{label}</span>
                      <input type="file" accept="image/*" onChange={(event) => handleShopImageChange(field, event.target.files?.[0])} className={cx("w-full rounded-xl border px-3 py-2 text-sm", t.border, t.inputBg, t.textPrimary)} />
                      {uploadingShopImage[key] && <span className={cx("mt-1 block text-xs", t.textMuted)}>Téléchargement…</span>}
                      {form[field] && <img src={form[field]} alt={`Aperçu : ${label}`} className={cx("mt-2 w-full object-cover", key === "logo" ? "h-20 w-20 rounded-full" : "h-28 rounded-lg")} />}
                    </label>
                  ))}
                  <label className={cx("flex items-start gap-3 rounded-xl border p-4 text-sm", t.border)}>
                    <input
                      type="checkbox"
                      checked={form.show_phone_on_listings}
                      onChange={(event) => update("show_phone_on_listings")(event.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-indigo-600"
                    />
                    <span>
                      <span className={cx("block font-medium", t.textPrimary)}>Autoriser le contact WhatsApp direct</span>
                      <span className={cx("mt-1 block text-xs", t.textMuted)}>Votre numéro sera visible aux acheteurs connectés sur vos annonces.</span>
                    </span>
                  </label>
                  <Button type="submit" loading={savingProfile || uploadingShopImage.logo || uploadingShopImage.cover} disabled={uploadingShopImage.logo || uploadingShopImage.cover}>
                    Enregistrer la boutique
                  </Button>
                </form>
              </section>
            )}

            {activeSection === "adresses" && (
              <section id="adresses" aria-label="Adresses de livraison" className={cx("rounded-2xl border p-5 sm:p-6", t.cardBorder, t.cardBg)}>
                <div className="mb-5 flex items-center justify-between gap-3">
                  <div>
                    <h2 className={cx("text-lg font-semibold", t.textPrimary)}>Adresses de livraison</h2>
                    <p className={cx("mt-1 text-sm", t.textMuted)}>
                      Ajoutez ou modifiez l’adresse utilisée lors de vos commandes (elle reste privée).
                    </p>
                  </div>
                  {!showAddressForm && (
                    <button
                      type="button"
                      onClick={startNewAddress}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      <Plus className="h-3.5 w-3.5" /> Ajouter
                    </button>
                  )}
                </div>

                {addressError && <Alert type="error">{addressError}</Alert>}
                {addressNotice && !addressError && <Alert type="success">{addressNotice}</Alert>}

                {addressesLoading ? (
                  <p className={cx("text-sm", t.textMuted)}>Chargement des adresses…</p>
                ) : addresses.length > 0 && (
                  <div className="mb-6 flex flex-col gap-3">
                    {addresses.map((addr) => (
                      <div
                        key={addr.id}
                        className={cx("flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-start sm:justify-between", t.border)}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <MapPin className="h-4 w-4 text-indigo-600" />
                            <span className={cx("text-sm font-semibold", t.textPrimary)}>
                              {addr.label || "Adresse de livraison"}
                            </span>
                            {addr.is_default && (
                              <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                                Par défaut
                              </span>
                            )}
                          </div>
                          <p className={cx("mt-1 text-sm", t.textPrimary)}>{addr.street_address}</p>
                          <p className={cx("mt-0.5 text-xs", t.textMuted)}>
                            {[addr.administrative_area_name, addr.country?.name].filter(Boolean).join(" · ")}
                            {addr.landmark ? ` — Repère : ${addr.landmark}` : ""}
                          </p>
                          {addr.phone_number && (
                            <p className={cx("mt-0.5 text-xs", t.textMuted)}>Tél. : {addr.phone_number}</p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => startEditAddress(addr)}
                            className={cx("inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold hover:border-indigo-400", t.border, t.textPrimary)}
                          >
                            <Pencil className="h-3.5 w-3.5" /> Modifier
                          </button>
                          {!addr.is_default && (
                            <button
                              type="button"
                              onClick={() => handleSetDefaultAddress(addr)}
                              className={cx("rounded-full border px-3 py-1.5 text-xs font-semibold hover:border-indigo-400", t.border, t.textMuted)}
                            >
                              Par défaut
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteAddress(addr.id)}
                            aria-label="Supprimer cette adresse"
                            className={cx("rounded-full border p-1.5 text-rose-600 hover:bg-rose-50", t.border)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {showAddressForm && (
                  <form onSubmit={handleAddressSubmit} className={cx("flex flex-col gap-4 rounded-2xl border p-5", t.border)}>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className={cx("text-base font-semibold", t.textPrimary)}>
                        {editingAddressId ? "Modifier l’adresse" : "Nouvelle adresse de livraison"}
                      </h3>
                      {addresses.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowAddressForm(false);
                            setEditingAddressId(null);
                            setAddressForm(EMPTY_ADDRESS);
                          }}
                          className={cx("text-xs font-semibold hover:underline", t.textMuted)}
                        >
                          Annuler
                        </button>
                      )}
                    </div>
                    <TextField
                      label="Nom de l’adresse (facultatif)"
                      value={addressForm.label}
                      onChange={(value) => updateAddressField("label", value)}
                      placeholder="Maison, travail"
                      t={t}
                    />
                    <label className="block">
                      <span className={cx("mb-1 block text-sm font-medium", t.textPrimary)}>Pays</span>
                      <select
                        value={addressForm.countryCode}
                        onChange={(event) => handleAddressCountryChange(event.target.value)}
                        required
                        className={inputClass}
                      >
                        <option value="">Sélectionner un pays</option>
                        {WORLD_COUNTRIES.map((country) => (
                          <option key={country.code} value={country.code}>{country.name}</option>
                        ))}
                      </select>
                    </label>
                    <AreaField
                      label="Province / région (facultatif)"
                      value={addressForm.areaName}
                      onChange={(value) => updateAddressField("areaName", value)}
                      areas={addressAreas}
                      placeholder="Choisir une suggestion ou saisir une région"
                      maxLength={150}
                      t={t}
                    />
                    <TextField
                      label="Adresse détaillée"
                      value={addressForm.streetAddress}
                      onChange={(value) => updateAddressField("streetAddress", value)}
                      placeholder="Avenue, numéro ou repère"
                      required
                      maxLength={255}
                      t={t}
                    />
                    <TextField
                      label="Repère (facultatif)"
                      value={addressForm.landmark}
                      onChange={(value) => updateAddressField("landmark", value)}
                      placeholder="Près du marché"
                      maxLength={255}
                      t={t}
                    />
                    <PhoneField
                      label="Téléphone (facultatif)"
                      value={addressForm.phoneNumber}
                      onChange={(value) => updateAddressField("phoneNumber", value)}
                      defaultCountryCode={addressForm.countryCode || "CD"}
                      t={t}
                    />
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={addressForm.isDefault}
                        onChange={(event) => updateAddressField("isDefault", event.target.checked)}
                        className="h-4 w-4 accent-indigo-600"
                      />
                      <span className={t.textPrimary}>Utiliser comme adresse par défaut</span>
                    </label>
                    <Button
                      type="submit"
                      loading={addressSaving}
                      disabled={addressSaving || !addressForm.countryCode || !addressForm.streetAddress.trim()}
                    >
                      {editingAddressId ? "Mettre à jour l’adresse" : "Enregistrer mon adresse"}
                    </Button>
                  </form>
                )}
              </section>
            )}

            {activeSection === "securite" && (
              <section aria-label="Mot de passe et sécurité" className={cx("rounded-2xl border p-5 sm:p-6", t.cardBorder, t.cardBg)}>
                <div className="mb-5">
                  <h2 className={cx("text-lg font-semibold", t.textPrimary)}>Mot de passe & Sécurité</h2>
                  <p className={cx("mt-1 text-sm", t.textMuted)}>
                    {user?.has_password === false
                      ? "Vous êtes connecté avec Google. Vous pouvez définir un mot de passe pour vous connecter aussi par e-mail."
                      : "Modifiez votre mot de passe pour protéger votre compte."}
                  </p>
                </div>

                <form onSubmit={handlePasswordSubmit} className="flex flex-col gap-4">
                  {passwordError && <Alert type="error">{passwordError}</Alert>}
                  {passwordNotice && !passwordError && <Alert type="success">{passwordNotice}</Alert>}
                  {user?.has_password !== false && (
                    <PasswordField label="Mot de passe actuel" value={oldPassword} onChange={setOldPassword} autoComplete="current-password" t={t} />
                  )}
                  <PasswordField label="Nouveau mot de passe" value={newPassword} onChange={setNewPassword} autoComplete="new-password" t={t} />
                  <Button type="submit" loading={savingPassword}>
                    {user?.has_password === false ? "Définir un mot de passe" : "Modifier le mot de passe"}
                  </Button>
                </form>
              </section>
            )}
          </div>
        </div>
      </div>

      <SiteFooter t={t} />
    </div>
  );
}
