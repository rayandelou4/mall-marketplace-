import React, { useEffect, useState } from "react";
import { Alert, Modal, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from "react-native";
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
import {
  SHOP_CATEGORIES,
  SHOP_PAYMENT_METHODS,
  SHOP_PREPARATION_TIMES,
} from "../lib/shopConstants";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useTheme } from "../theme/ThemeContext";
import type { RootStackParamList } from "../navigation/types";
import type { Country, PrivateAddress } from "../types";

type SettingsSection = "profil" | "boutique" | "adresses" | "securite" | "app";

export function SettingsScreen() {
  const { t, theme, setTheme } = useTheme();
  const { user, isAuthenticated, updateMe, refreshProfile, deleteAccount } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [activeSection, setActiveSection] = useState<SettingsSection>(
    isAuthenticated ? "profil" : "app"
  );

  // Personal profile
  const [firstName, setFirstName] = useState(user?.first_name || "");
  const [lastName, setLastName] = useState(user?.last_name || "");
  const [phone, setPhone] = useState(user?.phone_number || "");
  const [city, setCity] = useState(user?.city || "");
  const [bio, setBio] = useState(user?.bio || "");
  const [savingProfile, setSavingProfile] = useState(false);

  // Seller / Boutique
  const [sellerType, setSellerType] = useState<"individual" | "professional">(
    user?.seller_type === "professional" ? "professional" : "individual"
  );
  const [shopName, setShopName] = useState(user?.shop_name || "");
  const [shopCategory, setShopCategory] = useState(user?.shop_category || "");
  const [shopAddress, setShopAddress] = useState(user?.shop_address || "");
  const [shopEmail, setShopEmail] = useState(user?.shop_email || "");
  const [shopWhatsapp, setShopWhatsapp] = useState(user?.shop_whatsapp || "");
  const [shopRccm, setShopRccm] = useState(user?.shop_rccm || "");
  const [profileHours, setProfileHours] = useState(user?.profile_hours || "");
  const [shopDesc, setShopDesc] = useState(user?.shop_description || "");
  const [prepTime, setPrepTime] = useState(user?.shop_policies?.preparation_time || "");
  const [returnPolicy, setReturnPolicy] = useState(user?.shop_policies?.return_policy || "");
  const [warrantyInfo, setWarrantyInfo] = useState(user?.shop_policies?.warranty_info || "");
  const [languages, setLanguages] = useState(user?.shop_policies?.languages || "");
  const [paymentMethods, setPaymentMethods] = useState<string[]>(
    Array.isArray(user?.shop_policies?.payment_methods) ? user.shop_policies.payment_methods : []
  );
  const [showPhone, setShowPhone] = useState(Boolean(user?.show_phone_on_listings));
  const [savingBoutique, setSavingBoutique] = useState(false);

  // Delivery addresses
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

  // Security & App
  const [oldPwd, setOldPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [savingPwd, setSavingPwd] = useState(false);

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletingAccount, setDeletingAccount] = useState(false);

  const [apiUrl, setApiUrl] = useState(getApiBaseOrigin());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setFirstName(user.first_name || "");
    setLastName(user.last_name || "");
    setPhone(user.phone_number || "");
    setCity(user.city || "");
    setBio(user.bio || "");
    setSellerType(user.seller_type === "professional" ? "professional" : "individual");
    setShopName(user.shop_name || "");
    setShopCategory(user.shop_category || "");
    setShopAddress(user.shop_address || "");
    setShopEmail(user.shop_email || "");
    setShopWhatsapp(user.shop_whatsapp || "");
    setShopRccm(user.shop_rccm || "");
    setProfileHours(user.profile_hours || "");
    setShopDesc(user.shop_description || "");
    setPrepTime(user.shop_policies?.preparation_time || "");
    setReturnPolicy(user.shop_policies?.return_policy || "");
    setWarrantyInfo(user.shop_policies?.warranty_info || "");
    setLanguages(user.shop_policies?.languages || "");
    setPaymentMethods(
      Array.isArray(user.shop_policies?.payment_methods) ? user.shop_policies.payment_methods : []
    );
    setShowPhone(Boolean(user.show_phone_on_listings));
  }, [user]);

  useEffect(() => {
    fetchCountries().then(setCountries).catch(() => {});
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    fetchPrivateAddresses()
      .then((list) => setAddresses(Array.isArray(list) ? list : []))
      .catch(() => {});
  }, [isAuthenticated]);

  function togglePaymentMethod(method: string) {
    setPaymentMethods((prev) =>
      prev.includes(method) ? prev.filter((item) => item !== method) : [...prev, method]
    );
  }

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
    setAddrAreaName(user?.city || "Kinshasa");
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
      phone_number: addrPhone.trim() || user?.phone_number || "",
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
    const trimmedPhone = phone.trim();
    if (trimmedPhone && trimmedPhone.replace(/\D/g, "").length < 6) {
      setError("Veuillez saisir un numéro de téléphone valide.");
      return;
    }
    setSavingProfile(true);
    setError(null);
    try {
      await updateMe({
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        phone_number: trimmedPhone,
        city: city.trim(),
        bio: bio.trim(),
        theme_preference: theme,
      });
      Alert.alert("Enregistré", "Votre profil personnel a été mis à jour.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Mise à jour impossible.");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleSaveBoutique() {
    if (!isAuthenticated) return;
    if (sellerType === "professional" && !shopName.trim()) {
      setError("Veuillez indiquer le nom commercial de votre boutique.");
      return;
    }
    setSavingBoutique(true);
    setError(null);
    try {
      const payload =
        sellerType === "professional"
          ? {
              seller_type: "professional" as const,
              show_phone_on_listings: showPhone,
              shop_name: shopName.trim(),
              shop_category: shopCategory,
              shop_address: shopAddress.trim(),
              shop_email: shopEmail.trim(),
              shop_whatsapp: shopWhatsapp.trim(),
              shop_rccm: shopRccm.trim(),
              profile_hours: profileHours.trim(),
              shop_description: shopDesc.trim(),
              shop_policies: {
                preparation_time: prepTime,
                return_policy: returnPolicy.trim(),
                warranty_info: warrantyInfo.trim(),
                languages: languages.trim(),
                payment_methods: paymentMethods,
              },
            }
          : {
              seller_type: "individual" as const,
              show_phone_on_listings: showPhone,
            };
      await updateMe(payload);
      Alert.alert(
        "Enregistré",
        sellerType === "professional"
          ? "Votre boutique professionnelle a été mise à jour."
          : "Vos préférences vendeur particulier ont été enregistrées."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Mise à jour impossible.");
    } finally {
      setSavingBoutique(false);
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

  async function handleConfirmDeleteAccount() {
    setDeleteError(null);
    if (user?.has_password !== false && !deletePassword) {
      setDeleteError("Veuillez saisir votre mot de passe actuel.");
      return;
    }
    if (user?.has_password === false && deleteConfirmation.trim().toUpperCase() !== "SUPPRIMER") {
      setDeleteError("Saisissez SUPPRIMER pour confirmer.");
      return;
    }
    setDeletingAccount(true);
    try {
      await deleteAccount(
        user?.has_password !== false
          ? { password: deletePassword }
          : { confirmation: deleteConfirmation.trim() }
      );
      setDeleteModalOpen(false);
      Alert.alert("Compte supprimé", "Votre compte a été supprimé définitivement.");
      navigation.reset({
        index: 0,
        routes: [{ name: "MainTabs" }],
      });
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Suppression impossible.");
    } finally {
      setDeletingAccount(false);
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
          onChange={(v) => {
            setError(null);
            setActiveSection(v);
          }}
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
          <InputField
            label="Téléphone principal"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            placeholder="+243..."
            helperText="Enregistré sur votre compte pour vos commandes et annonces."
          />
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

      {/* Boutique vs Particulier Section */}
      {isAuthenticated && activeSection === "boutique" ? (
        <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
          <Text style={[styles.title, { color: t.textPrimary }]}>Mode vendeur & Boutique</Text>
          <View style={{ flexDirection: "row", gap: 10, marginBottom: 14 }}>
            {[
              {
                value: "individual" as const,
                title: "Vendeur particulier",
                desc: "Ventes occasionnelles avec profil simple",
              },
              {
                value: "professional" as const,
                title: "Boutique pro",
                desc: "Vitrine complète, contact dédié & garanties",
              },
            ].map((opt) => {
              const active = sellerType === opt.value;
              return (
                <TouchableOpacity
                  key={opt.value}
                  onPress={() => setSellerType(opt.value)}
                  style={[
                    styles.modeCard,
                    {
                      borderColor: active ? t.accent : t.border,
                      backgroundColor: active ? t.accentSoft : t.pageBg,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 13.5, fontWeight: "800", color: t.textPrimary }}>
                    {opt.title}
                  </Text>
                  <Text style={{ fontSize: 11.5, color: t.textMuted, marginTop: 3 }}>
                    {opt.desc}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {sellerType === "individual" ? (
            <>
              <View style={[styles.infoPanel, { borderColor: t.border, backgroundColor: t.pageBg }]}>
                <Text style={{ color: t.textPrimary, fontSize: 13.5, fontWeight: "700" }}>
                  Mode Particulier activé
                </Text>
                <Text style={{ color: t.textMuted, fontSize: 12.5, marginTop: 4, lineHeight: 18 }}>
                  Votre page publique reste légère : prénom, ville, bio, avis et annonces. Passez en
                  Boutique pro si vous souhaitez un logo, une spécialité, des horaires, une adresse
                  physique et vos conditions commerciales.
                </Text>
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
            </>
          ) : (
            <>
              <Text style={[styles.subGroupTitle, { color: t.textMuted }]}>
                1. IDENTITÉ & IMAGE DE MARQUE
              </Text>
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
                {user?.username ? (
                  <PrimaryButton
                    title="Personnaliser ma vitrine"
                    icon="color-palette-outline"
                    variant="outline"
                    small
                    onPress={() =>
                      navigation.navigate("PublicProfile", {
                        username: user.username,
                        openCustomizer: true,
                      })
                    }
                  />
                ) : null}
              </View>

              <InputField
                label="Nom commercial de la boutique"
                value={shopName}
                onChangeText={setShopName}
                placeholder="Ex. Maison Kinshasa Mode"
                required
              />
              <Text style={{ fontSize: 13, fontWeight: "600", color: t.textPrimary, marginBottom: 6 }}>
                Catégorie principale
              </Text>
              <View style={{ marginBottom: 12 }}>
                <ChipSelector
                  value={shopCategory}
                  onChange={setShopCategory}
                  options={SHOP_CATEGORIES.map((c) => ({ value: c, label: c }))}
                />
              </View>
              <InputField
                label="Présentation de la boutique"
                value={shopDesc}
                onChangeText={setShopDesc}
                multiline
                placeholder="Votre histoire, vos spécialités, votre engagement qualité..."
              />

              <Text style={[styles.subGroupTitle, { color: t.textMuted, marginTop: 8 }]}>
                2. POINT DE VENTE & CONTACT PRO
              </Text>
              <InputField
                label="Adresse physique / Point de retrait"
                value={shopAddress}
                onChangeText={setShopAddress}
                placeholder="Ex. 12 Av. du Commerce, Gombe"
              />
              <InputField
                label="Horaires d'ouverture"
                value={profileHours}
                onChangeText={setProfileHours}
                placeholder="Ex. Lun–Sam · 8h30–18h30"
              />
              <InputField
                label="E-mail professionnel"
                value={shopEmail}
                onChangeText={setShopEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                placeholder="contact@maboutique.cd"
              />
              <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <InputField
                    label="WhatsApp boutique"
                    value={shopWhatsapp}
                    onChangeText={setShopWhatsapp}
                    keyboardType="phone-pad"
                    placeholder={user?.phone_number || "+243..."}
                  />
                </View>
                {user?.phone_number ? (
                  <View style={{ marginBottom: 12 }}>
                    <PrimaryButton
                      title="Mon n°"
                      variant="outline"
                      small
                      onPress={() => setShopWhatsapp(user.phone_number || "")}
                    />
                  </View>
                ) : null}
              </View>
              <InputField
                label="N° RCCM / Identification nationale (facultatif)"
                value={shopRccm}
                onChangeText={setShopRccm}
                placeholder="CD/KIN/RCCM/..."
              />

              <View style={styles.switchRow}>
                <Text style={{ color: t.textPrimary, fontSize: 13, fontWeight: "600", flex: 1 }}>
                  Afficher le contact WhatsApp sur la vitrine et mes annonces
                </Text>
                <Switch
                  value={showPhone}
                  onValueChange={setShowPhone}
                  trackColor={{ true: t.accent, false: t.borderStrong }}
                />
              </View>

              <Text style={[styles.subGroupTitle, { color: t.textMuted, marginTop: 10 }]}>
                3. ENGAGEMENTS & CONDITIONS COMMERCIALES
              </Text>
              <Text style={{ fontSize: 13, fontWeight: "600", color: t.textPrimary, marginBottom: 6 }}>
                Délai de préparation
              </Text>
              <View style={{ marginBottom: 12 }}>
                <ChipSelector
                  value={prepTime}
                  onChange={setPrepTime}
                  options={SHOP_PREPARATION_TIMES.map((p) => ({ value: p, label: p }))}
                />
              </View>
              <InputField
                label="Politique de retour et échange"
                value={returnPolicy}
                onChangeText={setReturnPolicy}
                placeholder="Ex. Échange possible sous 7 jours dans l'emballage d'origine"
              />
              <InputField
                label="Garantie & SAV"
                value={warrantyInfo}
                onChangeText={setWarrantyInfo}
                placeholder="Ex. Garantie 6 mois, service après-vente sur place"
              />
              <InputField
                label="Langues d'accueil"
                value={languages}
                onChangeText={setLanguages}
                placeholder="Ex. Français, Lingala, Anglais"
              />
              <Text style={{ fontSize: 13, fontWeight: "600", color: t.textPrimary, marginBottom: 8 }}>
                Moyens de paiement acceptés
              </Text>
              <View style={styles.paymentWrap}>
                {SHOP_PAYMENT_METHODS.map((method) => {
                  const picked = paymentMethods.includes(method);
                  return (
                    <TouchableOpacity
                      key={method}
                      onPress={() => togglePaymentMethod(method)}
                      style={[
                        styles.paymentChip,
                        {
                          borderColor: picked ? t.accent : t.border,
                          backgroundColor: picked ? t.accent : t.cardAltBg,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: "700",
                          color: picked ? "#FFFFFF" : t.textPrimary,
                        }}
                      >
                        {picked ? "✓ " : ""}
                        {method}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </>
          )}

          <View style={{ marginTop: 14 }}>
            <PrimaryButton
              title={
                sellerType === "professional"
                  ? "Enregistrer la boutique"
                  : "Enregistrer le mode vendeur"
              }
              loading={savingBoutique}
              onPress={handleSaveBoutique}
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
                  {[addr.administrative_area_name, addr.country?.name, addr.phone_number]
                    .filter(Boolean)
                    .join(" · ")}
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
            <InputField
              label="Téléphone de livraison"
              value={addrPhone}
              onChangeText={setAddrPhone}
              keyboardType="phone-pad"
              placeholder={user?.phone_number || "+243..."}
              helperText={
                user?.phone_number && !addrPhone.trim()
                  ? `Vide = votre numéro principal (${user.phone_number}) sera utilisé.`
                  : undefined
              }
            />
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

      {/* Security / Password & Permanent Account Deletion Section */}
      {isAuthenticated && activeSection === "securite" ? (
        <>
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

          <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.danger }]}>
            <Text style={[styles.title, { color: t.danger }]}>Suppression définitive du compte</Text>
            <Text style={{ color: t.textMuted, fontSize: 13, lineHeight: 19, marginBottom: 14 }}>
              Cette action supprime définitivement votre profil, vos annonces de produits et services, vos favoris et vos adresses enregistrées.
            </Text>
            <PrimaryButton
              title="Supprimer mon compte définitivement"
              variant="danger"
              icon="trash-outline"
              onPress={() => {
                setDeletePassword("");
                setDeleteConfirmation("");
                setDeleteError(null);
                setDeleteModalOpen(true);
              }}
            />
          </View>
        </>
      ) : null}

      <Modal
        visible={deleteModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => !deletingAccount && setDeleteModalOpen(false)}
      >
        <View style={[styles.modalBackdrop, { backgroundColor: t.overlayBg }]}>
          <View style={[styles.modalCard, { backgroundColor: t.cardBg, borderColor: t.border }]}>
            <Text style={[styles.title, { color: t.danger }]}>Confirmer la suppression</Text>
            <Text style={{ color: t.textMuted, fontSize: 13, lineHeight: 19, marginBottom: 12 }}>
              Votre compte @{user?.username} et toutes vos annonces seront supprimés de façon irréversible.
            </Text>
            <ErrorBanner message={deleteError} />
            {user?.has_password !== false ? (
              <InputField
                label="Mot de passe actuel"
                value={deletePassword}
                onChangeText={setDeletePassword}
                secureTextEntry
                required
              />
            ) : (
              <InputField
                label="Tapez SUPPRIMER pour confirmer"
                value={deleteConfirmation}
                onChangeText={setDeleteConfirmation}
                placeholder="SUPPRIMER"
                required
              />
            )}
            <View style={{ flexDirection: "row", gap: 10, marginTop: 6 }}>
              <View style={{ flex: 1 }}>
                <PrimaryButton
                  title="Annuler"
                  variant="outline"
                  disabled={deletingAccount}
                  onPress={() => setDeleteModalOpen(false)}
                />
              </View>
              <View style={{ flex: 1 }}>
                <PrimaryButton
                  title="Supprimer"
                  variant="danger"
                  loading={deletingAccount}
                  onPress={handleConfirmDeleteAccount}
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>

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

          {isAuthenticated ? (
            <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
              <Text style={[styles.title, { color: t.textPrimary }]}>Notifications push</Text>
              <Text style={{ color: t.textMuted, fontSize: 13, marginBottom: 12, lineHeight: 19 }}>
                Activez les alertes mobiles pour recevoir vos nouveaux messages, commandes, livraisons et négociations en temps réel.
              </Text>
              <PrimaryButton
                title="Gérer les notifications push"
                variant="outline"
                small
                onPress={() => navigation.navigate("Notifications")}
              />
            </View>
          ) : null}

          {__DEV__ ? (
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
          ) : null}
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: { padding: 15, borderRadius: 16, borderWidth: 1, marginBottom: 14 },
  title: { fontSize: 16, fontWeight: "800", marginBottom: 10 },
  subGroupTitle: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.7,
    marginBottom: 10,
  },
  modeCard: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  infoPanel: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
  },
  paymentWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 8,
  },
  paymentChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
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
  modalBackdrop: {
    flex: 1,
    justifyContent: "center",
    padding: 20,
  },
  modalCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 18,
  },
});
