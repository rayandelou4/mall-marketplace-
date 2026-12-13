import React, { useEffect, useState } from "react";
import {
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import {
  confirmPasswordResetApi,
  fetchAuthConfigApi,
  requestPasswordResetApi,
  verifyPasswordResetApi,
} from "../api/auth";
import {
  ChipSelector,
  ErrorBanner,
  InputField,
  PrimaryButton,
  SectionHeader,
} from "../components/FormControls";
import { GoogleSignInButton, type GoogleAuthCredentials } from "../components/GoogleSignInButton";
import { useAuth } from "../context/AuthContext";
import { optimizedImageUrl, uploadImageAsset } from "../lib/cloudinary";
import { SHOP_CATEGORIES, SHOP_PREPARATION_TIMES } from "../lib/shopConstants";
import { useTheme } from "../theme/ThemeContext";
import type { RootStackParamList } from "../navigation/types";

type AuthTab = "login" | "register" | "verify" | "forgot";

const DEMO_ACCOUNTS = [
  { label: "Amina (Pro Kinshasa)", email: "amina@mall.cd" },
  { label: "David (Pro Tech)", email: "david@mall.cd" },
  { label: "Grace (Services)", email: "grace@mall.cd" },
  { label: "Admin (Staff)", email: "admin@mall.cd" },
];

export function AuthScreen() {
  const { t } = useTheme();
  const { login, loginWithGoogle, register, verifyEmail, resendVerification } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, "Auth">>();

  const [tab, setTab] = useState<AuthTab>(route.params?.initialTab || "login");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Login
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");

  // Register
  const [username, setUsername] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPassword, setRegPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("Kinshasa");
  const [sellerType, setSellerType] = useState<"individual" | "professional">("individual");
  const [shopName, setShopName] = useState("");
  const [shopCategory, setShopCategory] = useState("");
  const [shopAddress, setShopAddress] = useState("");
  const [shopDescription, setShopDescription] = useState("");
  const [shopLogoUrl, setShopLogoUrl] = useState("");
  const [profileHours, setProfileHours] = useState("");
  const [preparationTime, setPreparationTime] = useState("");
  const [reusePhoneForShop, setReusePhoneForShop] = useState(true);
  const [avatarUrl, setAvatarUrl] = useState("");
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [pendingPassword, setPendingPassword] = useState("");

  // Verify Email
  const [verifyEmailAddr, setVerifyEmailAddr] = useState("");
  const [verifyCode, setVerifyCode] = useState("");
  const [cooldown, setCooldown] = useState(0);

  // Forgot Password
  const [forgotStep, setForgotStep] = useState<1 | 2 | 3>(1);
  const [resetEmail, setResetEmail] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [newResetPassword, setNewResetPassword] = useState("");
  const [realEmailEnabled, setRealEmailEnabled] = useState(false);
  const [googleConfig, setGoogleConfig] = useState({
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID || "",
    iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || "",
    androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID || "",
  });

  useEffect(() => {
    fetchAuthConfigApi()
      .then((cfg) => {
        setRealEmailEnabled(Boolean(cfg?.real_email_enabled));
        setGoogleConfig((prev) => ({
          webClientId: cfg?.google_client_id || prev.webClientId,
          iosClientId: cfg?.google_ios_client_id || prev.iosClientId,
          androidClientId: cfg?.google_android_client_id || prev.androidClientId,
        }));
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  async function handlePickAvatar() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      quality: 0.75,
      base64: true,
    });
    if (res.canceled || !res.assets[0]) return;
    setUploadingAvatar(true);
    setError(null);
    try {
      const url = await uploadImageAsset(res.assets[0], { purpose: "signup_avatar" });
      setAvatarUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload photo impossible.");
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handlePickShopLogo() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      quality: 0.75,
      base64: true,
    });
    if (res.canceled || !res.assets[0]) return;
    setUploadingLogo(true);
    setError(null);
    try {
      const url = await uploadImageAsset(res.assets[0], { purpose: "signup_avatar" });
      setShopLogoUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload du logo impossible.");
    } finally {
      setUploadingLogo(false);
    }
  }

  async function handleGoogleCredential(payload: GoogleAuthCredentials) {
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const data = await loginWithGoogle(payload);
      if (data?.is_new_user) {
        navigation.replace("SignupAddress");
      } else if (navigation.canGoBack()) {
        navigation.goBack();
      } else {
        navigation.navigate("MainTabs");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Connexion Google impossible.");
    } finally {
      setLoading(false);
    }
  }

  async function handleLogin() {
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      await login(identifier.trim(), password);
      if (navigation.canGoBack()) navigation.goBack();
      else navigation.navigate("MainTabs");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Connexion impossible.";
      if (msg.toLowerCase().includes("vérifier")) {
        setVerifyEmailAddr(identifier.trim());
        setTab("verify");
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister() {
    setError(null);
    setInfo(null);
    const phoneDigits = phone.replace(/\D/g, "");
    if (phoneDigits.length < 6) {
      setError("Veuillez saisir un numéro de téléphone valide.");
      return;
    }
    if (sellerType === "professional" && !shopName.trim()) {
      setError("Veuillez indiquer le nom commercial de votre boutique.");
      return;
    }
    setLoading(true);
    try {
      await register({
        username: username.trim(),
        email: regEmail.trim(),
        password: regPassword,
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        phone_number: phone.trim(),
        city: city.trim(),
        seller_type: sellerType,
        avatar_url: avatarUrl,
        show_phone_on_listings: sellerType === "professional" && reusePhoneForShop,
        ...(sellerType === "professional"
          ? {
              shop_name: shopName.trim(),
              shop_category: shopCategory,
              shop_address: shopAddress.trim(),
              shop_description: shopDescription.trim(),
              shop_logo_url: shopLogoUrl,
              profile_hours: profileHours.trim(),
              shop_whatsapp: reusePhoneForShop ? phone.trim() : "",
              shop_policies: preparationTime ? { preparation_time: preparationTime } : undefined,
            }
          : { shop_name: "" }),
      });
      setVerifyEmailAddr(regEmail.trim());
      setPendingPassword(regPassword);
      setInfo(
        realEmailEnabled
          ? "Compte créé ! Saisissez le code à 6 chiffres reçu par e-mail."
          : "Compte créé ! Saisissez le code reçu (ou 123456 en démo)."
      );
      setTab("verify");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Inscription impossible.");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyEmail() {
    setError(null);
    setLoading(true);
    try {
      await verifyEmail(verifyEmailAddr.trim(), verifyCode.trim());
      if (pendingPassword) {
        await login(verifyEmailAddr.trim(), pendingPassword);
        navigation.replace("SignupAddress");
      } else {
        setInfo("E-mail vérifié ! Vous pouvez maintenant vous connecter.");
        setIdentifier(verifyEmailAddr.trim());
        setTab("login");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Code invalide.");
    } finally {
      setLoading(false);
    }
  }

  async function handleForgotStep() {
    setError(null);
    setLoading(true);
    try {
      if (forgotStep === 1) {
        await requestPasswordResetApi(resetEmail.trim());
        setForgotStep(2);
        setInfo(
          realEmailEnabled
            ? "Un code de réinitialisation a été envoyé à votre adresse e-mail."
            : "Code envoyé (utilisez 123456 en mode démo)."
        );
      } else if (forgotStep === 2) {
        await verifyPasswordResetApi(resetEmail.trim(), resetCode.trim());
        setForgotStep(3);
      } else {
        await confirmPasswordResetApi({
          email: resetEmail.trim(),
          code: resetCode.trim(),
          new_password: newResetPassword,
        });
        Alert.alert("Succès", "Mot de passe réinitialisé.");
        setTab("login");
        setForgotStep(1);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action impossible.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.pageBg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
      keyboardShouldPersistTaps="handled"
    >
      <SectionHeader
        eyebrow="Compte Mall"
        title={
          tab === "login"
            ? "Connexion"
            : tab === "register"
            ? "Créer un compte"
            : tab === "verify"
            ? "Vérifier votre e-mail"
            : "Mot de passe oublié"
        }
      />

      <ChipSelector
        value={tab}
        onChange={(v) => {
          setError(null);
          setInfo(null);
          setTab(v);
        }}
        options={[
          { value: "login", label: "Connexion" },
          { value: "register", label: "Inscription" },
          { value: "verify", label: "Vérif. e-mail" },
          { value: "forgot", label: "Oublié" },
        ]}
      />

      <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
        <ErrorBanner message={error} />
        {info ? (
          <View style={[styles.infoBanner, { backgroundColor: t.successBg }]}>
            <Text style={{ color: t.success, fontSize: 13, fontWeight: "600" }}>{info}</Text>
          </View>
        ) : null}

        {tab === "login" ? (
          <>
            <InputField
              label="E-mail ou nom d'utilisateur"
              value={identifier}
              onChangeText={setIdentifier}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="amina@mall.cd"
              required
            />
            <InputField
              label="Mot de passe"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              placeholder="Votre mot de passe"
              required
            />
            <PrimaryButton title="Se connecter" loading={loading} onPress={handleLogin} />

            <GoogleSignInButton
              webClientId={googleConfig.webClientId}
              iosClientId={googleConfig.iosClientId}
              androidClientId={googleConfig.androidClientId}
              loading={loading}
              onCredential={handleGoogleCredential}
              onError={setError}
            />

            <Text style={[styles.demoLabel, { color: t.textMuted }]}>
              Remplissage rapide (comptes démo · mot de passe MallDemo2026!) :
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {DEMO_ACCOUNTS.map((acc) => (
                <TouchableOpacity
                  key={acc.email}
                  onPress={() => {
                    setIdentifier(acc.email);
                    setPassword("MallDemo2026!");
                  }}
                  style={[styles.demoChip, { borderColor: t.border, backgroundColor: t.cardAltBg }]}
                >
                  <Text style={{ fontSize: 12, fontWeight: "600", color: t.textPrimary }}>
                    {acc.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </>
        ) : null}

        {tab === "register" ? (
          <>
            <TouchableOpacity onPress={handlePickAvatar} disabled={uploadingAvatar} style={styles.avatarRow}>
              {avatarUrl ? (
                <Image source={{ uri: optimizedImageUrl(avatarUrl, 200) || avatarUrl }} style={styles.avatarImg} />
              ) : (
                <View style={[styles.avatarPlaceholder, { backgroundColor: t.cardAltBg, borderColor: t.border }]}>
                  <Text style={{ color: t.accent, fontWeight: "700", fontSize: 12 }}>
                    {uploadingAvatar ? "..." : "+ Photo"}
                  </Text>
                </View>
              )}
              <Text style={{ color: t.textSecondary, fontSize: 13 }}>
                {uploadingAvatar ? "Téléchargement de la photo…" : "Photo de profil (facultatif)"}
              </Text>
            </TouchableOpacity>

            <InputField label="Nom d'utilisateur" value={username} onChangeText={setUsername} autoCapitalize="none" required />
            <InputField label="E-mail" value={regEmail} onChangeText={setRegEmail} autoCapitalize="none" keyboardType="email-address" required />
            <InputField label="Mot de passe (8 car. min)" value={regPassword} onChangeText={setRegPassword} secureTextEntry required />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <InputField label="Prénom" value={firstName} onChangeText={setFirstName} />
              </View>
              <View style={{ flex: 1 }}>
                <InputField label="Nom" value={lastName} onChangeText={setLastName} />
              </View>
            </View>
            <InputField
              label="Téléphone principal"
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              placeholder="+243 812 345 678"
              helperText="Saisi une seule fois : utilisé pour vos livraisons et votre contact."
              required
            />
            <InputField label="Ville" value={city} onChangeText={setCity} />
            <Text style={{ fontSize: 13, fontWeight: "600", color: t.textPrimary, marginBottom: 8 }}>
              Type de compte
            </Text>
            <View style={{ flexDirection: "row", gap: 10, marginBottom: 10 }}>
              {[
                {
                  value: "individual" as const,
                  title: "Particulier",
                  desc: "Simple et rapide pour vendre ou acheter",
                },
                {
                  value: "professional" as const,
                  title: "Boutique pro",
                  desc: "Vitrine, logo, horaires, adresse & garanties",
                },
              ].map((opt) => {
                const active = sellerType === opt.value;
                return (
                  <TouchableOpacity
                    key={opt.value}
                    onPress={() => setSellerType(opt.value)}
                    style={[
                      styles.accountTypeCard,
                      {
                        borderColor: active ? t.accent : t.border,
                        backgroundColor: active ? t.accentSoft : t.cardAltBg,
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

            {sellerType === "professional" ? (
              <View style={[styles.shopBox, { borderColor: t.border, backgroundColor: t.pageBg }]}>
                <Text style={{ fontSize: 13.5, fontWeight: "800", color: t.textPrimary, marginBottom: 10 }}>
                  Configuration de votre boutique
                </Text>

                <TouchableOpacity onPress={handlePickShopLogo} disabled={uploadingLogo} style={styles.avatarRow}>
                  {shopLogoUrl ? (
                    <Image
                      source={{ uri: optimizedImageUrl(shopLogoUrl, 200) || shopLogoUrl }}
                      style={styles.avatarImg}
                    />
                  ) : (
                    <View style={[styles.avatarPlaceholder, { backgroundColor: t.cardAltBg, borderColor: t.border }]}>
                      <Text style={{ color: t.accent, fontWeight: "700", fontSize: 11 }}>
                        {uploadingLogo ? "..." : "+ Logo"}
                      </Text>
                    </View>
                  )}
                  <Text style={{ color: t.textSecondary, fontSize: 12.5, flex: 1 }}>
                    {uploadingLogo ? "Téléchargement du logo…" : "Logo commercial de la boutique (facultatif)"}
                  </Text>
                </TouchableOpacity>

                <InputField
                  label="Nom commercial de la boutique"
                  value={shopName}
                  onChangeText={setShopName}
                  placeholder="Ex. Maison Kinshasa Mode"
                  required
                />

                <Text style={{ fontSize: 12.5, fontWeight: "600", color: t.textPrimary, marginBottom: 6 }}>
                  Secteur / Spécialité
                </Text>
                <View style={{ marginBottom: 12 }}>
                  <ChipSelector
                    value={shopCategory}
                    onChange={setShopCategory}
                    options={SHOP_CATEGORIES.map((c) => ({ value: c, label: c }))}
                  />
                </View>

                <Text style={{ fontSize: 12.5, fontWeight: "600", color: t.textPrimary, marginBottom: 6 }}>
                  Délai de préparation habituel
                </Text>
                <View style={{ marginBottom: 12 }}>
                  <ChipSelector
                    value={preparationTime}
                    onChange={setPreparationTime}
                    options={SHOP_PREPARATION_TIMES.map((p) => ({ value: p, label: p }))}
                  />
                </View>

                <InputField
                  label="Adresse du point de vente / retrait"
                  value={shopAddress}
                  onChangeText={setShopAddress}
                  placeholder="Ex. Galerie du 30 Juin, Gombe"
                />
                <InputField
                  label="Horaires d'ouverture"
                  value={profileHours}
                  onChangeText={setProfileHours}
                  placeholder="Ex. Lun–Sam · 8h30–18h"
                />
                <InputField
                  label="Présentation de la boutique"
                  value={shopDescription}
                  onChangeText={setShopDescription}
                  placeholder="Ce que vous proposez, vos garanties..."
                  multiline
                />

                <View style={styles.switchRow}>
                  <Text style={{ color: t.textPrimary, fontSize: 12.5, fontWeight: "600", flex: 1 }}>
                    Utiliser mon téléphone principal comme contact WhatsApp de la boutique
                  </Text>
                  <Switch
                    value={reusePhoneForShop}
                    onValueChange={setReusePhoneForShop}
                    trackColor={{ true: t.accent, false: t.borderStrong }}
                  />
                </View>
              </View>
            ) : null}

            <View style={{ marginTop: 14 }}>
              <PrimaryButton
                title="Créer mon compte"
                loading={loading || uploadingAvatar || uploadingLogo}
                disabled={uploadingAvatar || uploadingLogo}
                onPress={handleRegister}
              />
            </View>
            <GoogleSignInButton
              webClientId={googleConfig.webClientId}
              iosClientId={googleConfig.iosClientId}
              androidClientId={googleConfig.androidClientId}
              loading={loading}
              onCredential={handleGoogleCredential}
              onError={setError}
            />
          </>
        ) : null}

        {tab === "verify" ? (
          <>
            <InputField
              label="Adresse e-mail"
              value={verifyEmailAddr}
              onChangeText={setVerifyEmailAddr}
              autoCapitalize="none"
              keyboardType="email-address"
              required
            />
            <InputField
              label={realEmailEnabled ? "Code à 6 chiffres" : "Code à 6 chiffres (démo: 123456)"}
              value={verifyCode}
              onChangeText={setVerifyCode}
              keyboardType="numeric"
              required
            />
            <PrimaryButton title="Valider mon e-mail" loading={loading} onPress={handleVerifyEmail} />
            <View style={{ marginTop: 10 }}>
              <PrimaryButton
                title={cooldown > 0 ? `Renvoyer (${cooldown}s)` : "Renvoyer le code"}
                variant="outline"
                disabled={cooldown > 0}
                onPress={async () => {
                  await resendVerification(verifyEmailAddr.trim()).catch(() => {});
                  setCooldown(60);
                  setInfo("Nouveau code envoyé.");
                }}
              />
            </View>
          </>
        ) : null}

        {tab === "forgot" ? (
          <>
            {forgotStep === 1 ? (
              <InputField
                label="Votre adresse e-mail"
                value={resetEmail}
                onChangeText={setResetEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                required
              />
            ) : null}
            {forgotStep === 2 ? (
              <InputField
                label={realEmailEnabled ? "Code de réinitialisation" : "Code de réinitialisation (démo: 123456)"}
                value={resetCode}
                onChangeText={setResetCode}
                keyboardType="numeric"
                required
              />
            ) : null}
            {forgotStep === 3 ? (
              <InputField
                label="Nouveau mot de passe"
                value={newResetPassword}
                onChangeText={setNewResetPassword}
                secureTextEntry
                required
              />
            ) : null}
            <PrimaryButton
              title={
                forgotStep === 1
                  ? "Envoyer le code"
                  : forgotStep === 2
                  ? "Vérifier le code"
                  : "Enregistrer le mot de passe"
              }
              loading={loading}
              onPress={handleForgotStep}
            />
          </>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 14,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
  },
  infoBanner: {
    padding: 12,
    borderRadius: 10,
    marginBottom: 12,
  },
  demoLabel: {
    fontSize: 12,
    fontWeight: "600",
    marginTop: 18,
    marginBottom: 8,
  },
  demoChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
    borderWidth: 1,
  },
  avatarRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 14,
  },
  avatarImg: { width: 52, height: 52, borderRadius: 26 },
  avatarPlaceholder: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  accountTypeCard: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  shopBox: {
    borderWidth: 1,
    borderRadius: 14,
    padding: 12,
    marginTop: 4,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingTop: 6,
  },
});
