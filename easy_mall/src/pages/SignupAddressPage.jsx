import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { SiteHeader } from "../components/layout/SiteHeader";
import { SiteFooter } from "../components/layout/SiteFooter";
import { AreaField, PhoneField, Button, TextField } from "../components/ui/FormControls";
import { SectionHeading } from "../components/ui/StatusBlocks";
import { useAuth } from "../features/auth/AuthContext";
import { useTheme } from "../features/theme/ThemeContext";
import { createPrivateAddress, fetchAreas, fetchCountries } from "../features/localization/api";
import { getCountryAlpha2, WORLD_COUNTRIES } from "../features/localization/countries";
import { cx } from "../styles/theme";

const EMPTY_ADDRESS = {
  label: "",
  countryId: "",
  countryCode: "CD",
  countryName: "République démocratique du Congo",
  areaName: "",
  streetAddress: "",
  landmark: "",
  phoneNumber: "",
};

export default function SignupAddressPage() {
  const { t } = useTheme();
  const { isAuthenticated, user, bootstrapping, updateUser } = useAuth();
  const navigate = useNavigate();
  const [address, setAddress] = useState(EMPTY_ADDRESS);
  const [useAccountPhone, setUseAccountPhone] = useState(Boolean(user?.phone_number));
  const [countries, setCountries] = useState([]);
  const [areas, setAreas] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const inputClass = cx("w-full rounded-xl border px-4 py-2.5 text-sm outline-none focus:border-indigo-500", t.inputBg, t.border, t.textPrimary);

  useEffect(() => {
    if (!bootstrapping && (!isAuthenticated || !user?.is_email_verified)) {
      navigate("/auth", { replace: true });
    }
  }, [bootstrapping, isAuthenticated, navigate, user?.is_email_verified]);

  useEffect(() => {
    if (!user) return;
    setAddress((current) => ({
      ...current,
      areaName: current.areaName || user.city || "",
      phoneNumber: current.phoneNumber || user.phone_number || "",
    }));
    if (user.phone_number) {
      setUseAccountPhone(true);
    }
  }, [user]);

  useEffect(() => {
    fetchCountries().then(setCountries).catch(() => setCountries([]));
  }, []);

  useEffect(() => {
    if (!address.countryId) {
      setAreas([]);
      return;
    }
    fetchAreas({ country: address.countryId, level: "province" })
      .then(setAreas)
      .catch(() => setAreas([]));
  }, [address.countryId]);

  function update(field, value) {
    setAddress((current) => ({ ...current, [field]: value }));
  }

  function handleCountryChange(countryCode) {
    const country = WORLD_COUNTRIES.find((item) => item.code === countryCode);
    const savedCountry = countries.find((item) => getCountryAlpha2(item.code) === countryCode);
    setAddress((current) => ({
      ...current,
      countryId: savedCountry?.id || "",
      countryCode: country?.code || "",
      countryName: country?.name || "",
      areaName: "",
    }));
  }

  function handleSkip() {
    navigate("/", { replace: true });
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    const resolvedPhone = useAccountPhone && user?.phone_number
      ? user.phone_number
      : address.phoneNumber;
    try {
      const created = await createPrivateAddress({
        label: address.label,
        ...(address.countryId
          ? { country_id: address.countryId }
          : { country_code: address.countryCode, country_name: address.countryName }),
        administrative_area_id: null,
        administrative_area_name: address.areaName,
        street_address: address.streetAddress,
        landmark: address.landmark,
        phone_number: resolvedPhone,
        is_default: true,
      });
      if (!user?.phone_number && created?.phone_number) {
        updateUser({ phone_number: created.phone_number });
      }
      navigate("/", { replace: true });
    } catch (requestError) {
      setError(requestError.message || "Impossible d’enregistrer cette adresse.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className={cx("min-h-screen transition-colors duration-300", t.pageBg, t.textPrimary)}>
      <SiteHeader />
      <main className="mx-auto max-w-xl px-4 py-10 sm:px-6">
        <div className="mb-2 flex items-start justify-between gap-4">
          <div className="flex-1">
            <SectionHeading
              title="Votre adresse de livraison"
              subtitle="Étape facultative : ajoutez une adresse maintenant ou renseignez-la plus tard depuis votre profil."
              t={t}
            />
          </div>
          <button
            type="button"
            onClick={handleSkip}
            className={cx("shrink-0 rounded-full border px-4 py-2 text-xs font-semibold transition hover:border-indigo-400 hover:text-indigo-600", t.border, t.textPrimary)}
          >
            Passer cette étape
          </button>
        </div>
        <form onSubmit={handleSubmit} className={cx("flex flex-col gap-4 rounded-2xl border p-5", t.cardBorder, t.cardBg)}>
          {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
          <TextField label="Nom de l’adresse (facultatif)" value={address.label} onChange={(value) => update("label", value)} placeholder="Maison, travail" t={t} />
          <label className="block">
            <span className={cx("mb-1 block text-sm font-medium", t.textPrimary)}>Pays</span>
            <select value={address.countryCode} onChange={(event) => handleCountryChange(event.target.value)} required className={inputClass}>
              <option value="">Sélectionner un pays</option>
              {WORLD_COUNTRIES.map((country) => <option key={country.code} value={country.code}>{country.name}</option>)}
            </select>
          </label>
          <AreaField
            label="Province / région (facultatif)"
            value={address.areaName}
            onChange={(value) => update("areaName", value)}
            areas={areas}
            placeholder="Choisir une suggestion ou saisir une région"
            maxLength={150}
            t={t}
          />
          <TextField label="Adresse détaillée" value={address.streetAddress} onChange={(value) => update("streetAddress", value)} placeholder="Avenue, numéro ou repère" required maxLength={255} t={t} />
          <TextField label="Repère (facultatif)" value={address.landmark} onChange={(value) => update("landmark", value)} placeholder="Près du marché" maxLength={255} t={t} />

          {user?.phone_number ? (
            <div className={cx("rounded-xl border p-3.5 text-sm", t.border)}>
              <label className="flex items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={useAccountPhone}
                  onChange={(e) => setUseAccountPhone(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-indigo-600"
                />
                <span>
                  <span className={cx("block font-medium", t.textPrimary)}>
                    Utiliser votre numéro enregistré ({user.phone_number})
                  </span>
                  <span className={cx("block text-xs", t.textMuted)}>
                    Déjà sauvegardé à l’inscription. Décochez uniquement pour indiquer un autre numéro de réception.
                  </span>
                </span>
              </label>
              {!useAccountPhone && (
                <div className="mt-3">
                  <PhoneField
                    label="Autre numéro pour la livraison"
                    value={address.phoneNumber}
                    onChange={(value) => update("phoneNumber", value)}
                    defaultCountryCode={address.countryCode || "CD"}
                    t={t}
                  />
                </div>
              )}
            </div>
          ) : (
            <PhoneField
              label="Téléphone de contact (facultatif)"
              value={address.phoneNumber}
              onChange={(value) => update("phoneNumber", value)}
              defaultCountryCode={address.countryCode || "CD"}
              hint="Sera également enregistré sur votre profil pour vos livraisons."
              t={t}
            />
          )}

          <Button type="submit" loading={loading} disabled={loading || !address.countryCode || !address.streetAddress.trim()}>
            Enregistrer mon adresse
          </Button>
          <Button type="button" variant="secondary" onClick={handleSkip}>
            Passer cette étape (ajouter plus tard)
          </Button>
        </form>
      </main>
      <SiteFooter t={t} />
    </div>
  );
}