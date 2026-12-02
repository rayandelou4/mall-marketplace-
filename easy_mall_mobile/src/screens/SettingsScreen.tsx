import React, { useState } from "react";
import { Alert, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { changePasswordApi } from "../api/auth";
import {
  ChipSelector,
  ErrorBanner,
  InputField,
  PrimaryButton,
  SectionHeader,
} from "../components/FormControls";
import { useAuth } from "../context/AuthContext";
import { getApiBaseOrigin, setApiBaseOrigin } from "../lib/apiClient";
import { uploadImageAsset } from "../lib/cloudinary";
import { useTheme } from "../theme/ThemeContext";

export function SettingsScreen() {
  const { t, theme, setTheme } = useTheme();
  const { user, isAuthenticated, updateMe } = useAuth();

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

  const [oldPwd, setOldPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [savingPwd, setSavingPwd] = useState(false);

  const [apiUrl, setApiUrl] = useState(getApiBaseOrigin());
  const [error, setError] = useState<string | null>(null);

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
    if (!oldPwd || newPwd.length < 8) {
      Alert.alert("Validation", "Le nouveau mot de passe doit contenir au moins 8 caractères.");
      return;
    }
    setSavingPwd(true);
    try {
      await changePasswordApi({ old_password: oldPwd, new_password: newPwd });
      setOldPwd("");
      setNewPwd("");
      Alert.alert("Succès", "Mot de passe modifié.");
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
      <SectionHeader eyebrow="Configuration" title="Paramètres" />
      <ErrorBanner message={error} />

      {/* Theme */}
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

      {/* Profile Settings */}
      {isAuthenticated ? (
        <>
          <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
            <Text style={[styles.title, { color: t.textPrimary }]}>Profil & Boutique</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
              <PrimaryButton
                title="Photo profil"
                variant="outline"
                small
                onPress={() => handleUploadField("avatar_url")}
              />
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

            <InputField label="Prénom" value={firstName} onChangeText={setFirstName} />
            <InputField label="Nom" value={lastName} onChangeText={setLastName} />
            <InputField label="Téléphone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
            <InputField label="Ville" value={city} onChangeText={setCity} />
            <InputField label="Bio" value={bio} onChangeText={setBio} multiline />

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

            {sellerType === "professional" ? (
              <View style={{ marginTop: 12 }}>
                <InputField label="Nom de la boutique" value={shopName} onChangeText={setShopName} />
                <InputField label="Description boutique" value={shopDesc} onChangeText={setShopDesc} multiline />
              </View>
            ) : null}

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
                title="Enregistrer le profil"
                loading={savingProfile}
                onPress={handleSaveProfile}
              />
            </View>
          </View>

          <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
            <Text style={[styles.title, { color: t.textPrimary }]}>Sécurité</Text>
            <InputField label="Mot de passe actuel" value={oldPwd} onChangeText={setOldPwd} secureTextEntry />
            <InputField label="Nouveau mot de passe" value={newPwd} onChangeText={setNewPwd} secureTextEntry />
            <PrimaryButton
              title="Changer le mot de passe"
              variant="secondary"
              loading={savingPwd}
              onPress={handleChangePassword}
            />
          </View>
        </>
      ) : null}

      {/* Backend API URL Configuration */}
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
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: { padding: 15, borderRadius: 16, borderWidth: 1, marginBottom: 14 },
  title: { fontSize: 16, fontWeight: "800", marginBottom: 10 },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingVertical: 10,
  },
});
