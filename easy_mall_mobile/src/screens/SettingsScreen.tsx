import React, { useEffect, useState } from "react";
import { Alert, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { changePasswordApi } from "../api/auth";
import {
  createPrivateAddress,
  deletePrivateAddress,
  fetchCountries,
  fetchPrivateAddresses,
  updatePrivateAddress,
} from "../api/localization";
import {
  ChipSelector,
  ErrorBanner,
  InputField,
  PrimaryButton,
  SectionHeader,
} from "../components/FormControls";
import { useAuth } from "../context/AuthContext";
import { getApiBaseOrigin, setApiBaseOrigin } from "../lib/apiClient";
import { getCountryAlpha2, WORLD_COUNTRIES } from "../lib/countries";
import { uploadImageAsset } from "../lib/cloudinary";
import { useTheme } from "../theme/ThemeContext";
import type { Country, PrivateAddress } from "../types";

type SettingsSection = "profil" | "boutique" | "adresses" | "securite" | "app";

export function SettingsScreen() {
  const { t, theme, setTheme } = useTheme();
  const { user, isAuthenticated, updateMe, refreshProfile } = useAuth();
  const [activeSection, setActiveSection] = useState<SettingsSection>(
    isAuthenticated ? "profil" : "app"
  );

  const [firstName, setFirstName] = useState(user?.first_name || "");
  const [lastName, setLastName] = useState(user?.last_name || "");
  const [phone, setPhone] = useState(user?.phone_number || "");
  const [city, setCity] = useState(user?.city || "");
  const [bio, setBio] = useState(user?.bio || "");
  const [sellerType, setSellerType] = useState<"individual" | "professional">(
    user?.seller_type === "professional" ? "professional" : "individual"
  );
  const [shopName, setShopName] = useState(user?.shop_name || "");
  const [shopDesc, setShopDesc] = useState(user?.shop_description || "");
  const [showPhone, setShowPhone] = useState(Boolean(user?.show_phone_on_listings));
  const [savingProfile, setSavingProfile] = useState(false);

  const [addresses, setAddresses] = useState<PrivateAddress[]>([]);
  const [countries, setCountries] = useState<Country[]>([]);
  const [editingAddressId, setEditingAddressId] = useState<string | null>(null);
  const [addrLabel, setAddrLabel] = useState("Domicile");
  const [addrCountryCode, setAddrCountryCode] = useState("CD");
  const [addrAreaName, setAddrAreaName] = useState("Kinshasa");
  const [addrStreet, setAddrStreet] = useState("");
  const [addrLandmark, setAddrLandmark] = useState("");
  const [addrPhone, setAddrPhone] = useState("");
  const [savingAddress, setSavingAddress] = useState(false);

  const [oldPwd, setOldPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [savingPwd, setSavingPwd] = useState(false);

  const [apiUrl, setApiUrl] = useState(getApiBaseOrigin());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchCountries().then(setCountries).catch(() => {});
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    fetchPrivateAddresses()
      .then((list) => setAddresses(Array.isArray(list) ? list : []))
      .catch(() => {});
  }, [isAuthenticated]);

  function startEditAddress(addr: PrivateAddress) {
    const rawCode = addr.country?.code || "";
    const alpha2 = rawCode ? getCountryAlpha2(rawCode) : "CD";
    setEditingAddressId(addr.id);
    setAddrLabel(addr.label || "");
    setAddrCountryCode(alpha2 || "CD");
    setAddrAreaName(addr.administrative_area_name || addr.administrative_area?.name || "");
    setAddrStreet(addr.street_address || "");
    setAddrLandmark(addr.landmark || "");
    setAddrPhone(addr.phone_number || "");
  }

  function resetAddressForm() {
    setEditingAddressId(null);
    setAddrLabel("Domicile");
    setAddrCountryCode("CD");
    setAddrAreaName("Kinshasa");
    setAddrStreet("");
    setAddrLandmark("");
    setAddrPhone("");
  }

  async function handleSaveAddress() {
    if (!addrStreet.trim()) {
      Alert.alert("Validation", "Veuillez saisir votre adresse détaillée.");
      return;
    }
    setSavingAddress(true);
    setError(null);
    const countryObj = WORLD_COUNTRIES.find((c: { code: string; name: string }) => c.code === addrCountryCode);
    const savedCountry = countries.find((c) => getCountryAlpha2(c.code) === addrCountryCode);
    const payload = {
      label: addrLabel.trim(),
      country_id: savedCountry?.id || null,
      country_code: addrCountryCode,
      country_name: countryObj?.name || "RDC",
      administrative_area_name: addrAreaName.trim(),
      street_address: addrStreet.trim(),
      landmark: addrLandmark.trim(),
      phone_number: addrPhone.trim(),
      is_default: true,
    };
    try {
      if (editingAddressId) {
        const updated = await updatePrivateAddress(editingAddressId, payload);
        setAddresses((prev) => prev.map((item) => (item.id === updated.id ? updated : { ...item, is_default: false })));
        Alert.alert("Adresse modifiée", "Votre adresse de livraison a été mise à jour.");
      } else {
        const created = await createPrivateAddress(payload);
        setAddresses((prev) => [created, ...prev.map((item) => ({ ...item, is_default: false }))]);
        Alert.alert("Adresse ajoutée", "Votre adresse de livraison a été enregistrée.");
      }
      resetAddressForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Enregistrement impossible.");
    } finally {
      setSavingAddress(false);
    }
  }

  async function handleDeleteAddress(id: string) {
    try {
      await deletePrivateAddress(id);
      setAddresses((prev) => prev.filter((item) => item.id !== id));
      if (editingAddressId === id) resetAddressForm();
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Suppression impossible.");
    }
  }

  async function handleSaveProfile() {
    if (!isAuthenticated) return;
    setSavingProfile(true);
    setError(null);
    try {
      await updateMe({
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        phone_number: phone.trim(),
        city: city.trim(),
        bio: bio.trim(),
        seller_type: sellerType,
        shop_name: shopName.trim(),
        shop_description: shopDesc.trim(),
        show_phone_on_listings: showPhone,
        theme_preference: theme,
      });
      Alert.alert("Enregistré", "Votre profil a été mis à jour.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Mise à jour impossible.");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleUploadField(field: "avatar_url" | "shop_logo_url" | "shop_cover_url") {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.75,
      base64: true,
    });
    if (res.canceled || !res.assets[0]) return;
    try {
      const url = await uploadImageAsset(res.assets[0]);
      await updateMe({ [field]: url });
      Alert.alert("Image mise à jour", "Votre photo a été enregistrée.");
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Upload impossible.");
    }
  }

  async function handleChangePassword() {
    if ((user?.has_password !== false && !oldPwd) || newPwd.length < 8) {
      Alert.alert("Validation", "Le nouveau mot de passe doit contenir au moins 8 caractères.");
      return;
    }
    setSavingPwd(true);
    try {
      await changePasswordApi({ old_password: oldPwd, new_password: newPwd });
      await refreshProfile();
      setOldPwd("");
      setNewPwd("");
      Alert.alert(
        "Succès",
        user?.has_password === false ? "Mot de passe défini." : "Mot de passe modifié."
      );
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Modification impossible.");
    } finally {
      setSavingPwd(false);
    }
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.pageBg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
    >
      <SectionHeader
        eyebrow="Configuration"
        title="Paramètres"
        subtitle="Sélectionnez une rubrique pour modifier uniquement la section souhaitée."
      />
      <ErrorBanner message={error} />

      <View style={{ marginBottom: 14 }}>
        <ChipSelector<SettingsSection>
          value={activeSection}
          onChange={setActiveSection}
          options={
            isAuthenticated
              ? [
                  { value: "profil", label: "Profil" },
                  { value: "boutique", label: "Boutique" },
                  { value: "adresses", label: "Adresses" },
                  { value: "securite", label: "Sécurité" },
                  { value: "app", label: "App & API" },
                ]
              : [{ value: "app", label: "App & API" }]
          }
        />
      </View>

      {/* Profile Section */}
      {isAuthenticated && activeSection === "profil" ? (
        <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
          <Text style={[styles.title, { color: t.textPrimary }]}>Profil personnel</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
            <PrimaryButton
              title="Photo de profil"
              variant="outline"
              small
              onPress={() => handleUploadField("avatar_url")}
            />
          </View>

          <InputField label="Prénom" value={firstName} onChangeText={setFirstName} />
          <InputField label="Nom" value={lastName} onChangeText={setLastName} />
          <InputField label="Téléphone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          <InputField label="Ville" value={city} onChangeText={setCity} />
          <InputField label="Bio" value={bio} onChangeText={setBio} multiline />

          <View style={{ marginTop: 12 }}>
            <PrimaryButton
              title="Enregistrer le profil"
              loading={savingProfile}
              onPress={handleSaveProfile}
            />
          </View>
        </View>
      ) : null}

      {/* Boutique Section */}
      {isAuthenticated && activeSection === "boutique" ? (
        <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
          <Text style={[styles.title, { color: t.textPrimary }]}>Boutique & Vendeur</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
            <PrimaryButton
              title="Logo boutique"
              variant="outline"
              small
              onPress={() => handleUploadField("shop_logo_url")}
            />
            <PrimaryButton
              title="Bannière"
              variant="outline"
              small
              onPress={() => handleUploadField("shop_cover_url")}
            />
          </View>

          <Text style={{ fontSize: 13, fontWeight: "600", color: t.textPrimary, marginBottom: 6 }}>
            Statut vendeur
          </Text>
          <ChipSelector
            value={sellerType}
            onChange={setSellerType}
            options={[
              { value: "individual", label: "Particulier" },
              { value: "professional", label: "Professionnel" },
            ]}
          />

          <View style={{ marginTop: 12 }}>
            <InputField label="Nom de la boutique" value={shopName} onChangeText={setShopName} />
            <InputField label="Description boutique" value={shopDesc} onChangeText={setShopDesc} multiline />
          </View>

          <View style={styles.switchRow}>
            <Text style={{ color: t.textPrimary, fontSize: 13, fontWeight: "600", flex: 1 }}>
              Afficher mon téléphone sur mes annonces (WhatsApp)
            </Text>
            <Switch
              value={showPhone}
              onValueChange={setShowPhone}
              trackColor={{ true: t.accent, false: t.borderStrong }}
            />
          </View>

          <View style={{ marginTop: 12 }}>
            <PrimaryButton
              title="Enregistrer la boutique"
              loading={savingProfile}
              onPress={handleSaveProfile}
            />
          </View>
        </View>
      ) : null}

      {/* Private Delivery Addresses Section */}
      {isAuthenticated && activeSection === "adresses" ? (
        <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
          <Text style={[styles.title, { color: t.textPrimary }]}>Adresses de livraison</Text>
          {addresses.map((addr) => (
            <View
              key={addr.id}
              style={[styles.addressRow, { borderColor: t.border, backgroundColor: t.pageBg }]}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 13, fontWeight: "700", color: t.textPrimary }}>
                  {addr.label || "Adresse"} {addr.is_default ? "· Par défaut" : ""}
                </Text>
                <Text style={{ fontSize: 12, color: t.textPrimary, marginTop: 2 }}>
                  {addr.street_address}
                </Text>
                <Text style={{ fontSize: 11, color: t.textMuted, marginTop: 2 }}>
                  {[addr.administrative_area_name, addr.country?.name].filter(Boolean).join(" · ")}
                </Text>
              </View>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <TouchableOpacity onPress={() => startEditAddress(addr)}>
                  <Text style={{ fontSize: 12, fontWeight: "700", color: t.accent }}>Modifier</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => handleDeleteAddress(addr.id)}>
                  <Text style={{ fontSize: 12, fontWeight: "700", color: t.danger }}>Supprimer</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}

          <Text style={{ fontSize: 13, fontWeight: "700", color: t.textPrimary, marginBottom: 8, marginTop: 4 }}>
            {editingAddressId ? "Modifier l'adresse" : "Ajouter une adresse de livraison"}
          </Text>
          <InputField label="Libellé (ex. Maison, Bureau)" value={addrLabel} onChangeText={setAddrLabel} />
          <ChipSelector
            value={addrCountryCode}
            onChange={setAddrCountryCode}
            options={[
              { value: "CD", label: "RD Congo" },
              { value: "CG", label: "Congo-Brazzaville" },
              { value: "RW", label: "Rwanda" },
              { value: "FR", label: "France" },
              { value: "BE", label: "Belgique" },
            ]}
          />
          <View style={{ marginTop: 10 }}>
            <InputField label="Province / Ville" value={addrAreaName} onChangeText={setAddrAreaName} />
            <InputField label="Adresse détaillée" value={addrStreet} onChangeText={setAddrStreet} placeholder="Commune, avenue, numéro..." required />
            <InputField label="Repère (facultatif)" value={addrLandmark} onChangeText={setAddrLandmark} placeholder="Près du rond-point..." />
            <InputField label="Téléphone de livraison" value={addrPhone} onChangeText={setAddrPhone} keyboardType="phone-pad" />
          </View>
          <PrimaryButton
            title={editingAddressId ? "Mettre à jour l'adresse" : "Enregistrer mon adresse"}
            loading={savingAddress}
            onPress={handleSaveAddress}
          />
          {editingAddressId ? (
            <View style={{ marginTop: 8 }}>
              <PrimaryButton title="Annuler la modification" variant="outline" small onPress={resetAddressForm} />
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Security / Password Section */}
      {isAuthenticated && activeSection === "securite" ? (
        <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
          <Text style={[styles.title, { color: t.textPrimary }]}>Mot de passe & Sécurité</Text>
          {user?.has_password !== false ? (
            <InputField label="Mot de passe actuel" value={oldPwd} onChangeText={setOldPwd} secureTextEntry />
          ) : null}
          <InputField label="Nouveau mot de passe" value={newPwd} onChangeText={setNewPwd} secureTextEntry />
          <PrimaryButton
            title={user?.has_password === false ? "Définir un mot de passe" : "Changer le mot de passe"}
            variant="secondary"
            loading={savingPwd}
            onPress={handleChangePassword}
          />
        </View>
      ) : null}

      {/* App Appearance & Backend API URL Section */}
      {(!isAuthenticated || activeSection === "app") ? (
        <>
          <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
            <Text style={[styles.title, { color: t.textPrimary }]}>Apparence</Text>
            <ChipSelector
              value={theme}
              onChange={async (mode) => {
                setTheme(mode);
                if (isAuthenticated) {
                  await updateMe({ theme_preference: mode }).catch(() => {});
                }
              }}
              options={[
                { value: "light", label: "Clair" },
                { value: "dark", label: "Sombre" },
              ]}
            />
          </View>

          <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
            <Text style={[styles.title, { color: t.textPrimary }]}>Serveur Backend API</Text>
            <InputField
              label="URL du backend"
              value={apiUrl}
              onChangeText={setApiUrl}
              autoCapitalize="none"
              helperText="Ex. https://...run.app ou http://10.0.2.2:3000 (émulateur Android)"
            />
            <View style={{ flexDirection: "row", gap: 8 }}>
              <View style={{ flex: 1 }}>
                <PrimaryButton
                  title="Appliquer"
                  small
                  onPress={async () => {
                    const updated = await setApiBaseOrigin(apiUrl);
                    setApiUrl(updated);
                    Alert.alert("Serveur mis à jour", updated);
                  }}
                />
              </View>
              <View style={{ flex: 1 }}>
                <PrimaryButton
                  title="Par défaut"
                  variant="outline"
                  small
                  onPress={async () => {
                    const updated = await setApiBaseOrigin("");
                    setApiUrl(updated);
                    Alert.alert("Réinitialisé", updated);
                  }}
                />
              </View>
            </View>
          </View>
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: { padding: 15, borderRadius: 16, borderWidth: 1, marginBottom: 14 },
  title: { fontSize: 16, fontWeight: "800", marginBottom: 10 },
  addressRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 10,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingVertical: 10,
  },
});
