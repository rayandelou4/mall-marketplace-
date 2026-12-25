import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type KeyboardTypeOptions,
  type TextInputProps,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import {
  confirmPasswordResetApi,
  fetchAuthConfigApi,
  requestPasswordResetApi,
  verifyPasswordResetApi,
} from "../api/auth";
import { ErrorBanner, PrimaryButton } from "../components/FormControls";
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

const SCREEN_COPY: Record<AuthTab, { title: string; subtitle: string }> = {
  login: {
    title: "Content de vous revoir",
    subtitle: "Connectez-vous pour acheter et vendre en toute sécurité.",
  },
  register: {
    title: "Créez votre compte",
    subtitle: "Rejoignez les acheteurs et vendeurs sur Mall.",
  },
  verify: {
    title: "Vérification de l'e-mail",
    subtitle: "Saisissez le code à 6 chiffres reçu pour activer votre compte.",
  },
  forgot: {
    title: "Mot de passe oublié ?",
    subtitle: "Récupérez l'accès à votre compte en 3 étapes simples.",
  },
};

interface AuthInputProps extends Omit<TextInputProps, "onChangeText"> {
  label: string;
  value: string;
  onChangeText: (val: string) => void;
  icon?: keyof typeof Ionicons.glyphMap;
  required?: boolean;
  helperText?: string;
  isPassword?: boolean;
  keyboardType?: KeyboardTypeOptions;
  multiline?: boolean;
}

function AuthInput({
  label,
  value,
  onChangeText,
  icon,
  required,
  helperText,
  isPassword = false,
  keyboardType,
  multiline = false,
  style,
  ...rest
}: AuthInputProps) {
  const { t } = useTheme();
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(isPassword);

  return (
    <View style={styles.fieldWrap}>
      <Text style={[styles.fieldLabel, { color: t.textPrimary }]}>
        {label}
        {required ? <Text style={{ color: t.danger }}> *</Text> : null}
      </Text>
      <View
        style={[
          styles.inputBox,
          multiline ? styles.inputBoxMultiline : null,
          {
            backgroundColor: t.inputBg,
            borderColor: focused ? t.accent : t.borderStrong,
            borderWidth: focused ? 1.5 : 1,
          },
        ]}
      >
        {icon ? (
          <Ionicons
            name={icon}
            size={18}
            color={focused ? t.accent : t.textMuted}
            style={[styles.inputLeadingIcon, multiline ? { marginTop: 2 } : null]}
          />
        ) : null}
        <TextInput
          value={value}
          onChangeText={onChangeText}
          onFocus={(e) => {
            setFocused(true);
            rest.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            rest.onBlur?.(e);
          }}
          secureTextEntry={isPassword ? hidden : false}
          keyboardType={keyboardType}
          multiline={multiline}
          textAlignVertical={multiline ? "top" : "center"}
          placeholderTextColor={t.textMuted}
          style={[
            styles.inputNative,
            multiline ? styles.inputNativeMultiline : null,
            { color: t.textPrimary },
            style,
          ]}
          {...rest}
        />
        {isPassword ? (
          <TouchableOpacity
            onPress={() => setHidden((prev) => !prev)}
            accessibilityLabel={hidden ? "Afficher le mot de passe" : "Masquer le mot de passe"}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            style={styles.eyeBtn}
          >
            <Ionicons
              name={hidden ? "eye-outline" : "eye-off-outline"}
              size={20}
              color={t.textMuted}
            />
          </TouchableOpacity>
        ) : null}
      </View>
      {helperText ? (
        <Text style={[styles.helperText, { color: t.textMuted }]}>{helperText}</Text>
      ) : null}
    </View>
  );
}

interface SelectModalFieldProps {
  label: string;
  value: string;
  placeholder: string;
  options: string[];
  onSelect: (val: string) => void;
  icon?: keyof typeof Ionicons.glyphMap;
  modalTitle: string;
  allowEmptyLabel?: string;
}

function SelectModalField({
  label,
  value,
  placeholder,
  options,
  onSelect,
  icon,
  modalTitle,
  allowEmptyLabel,
}: SelectModalFieldProps) {
  const { t } = useTheme();
  const [open, setOpen] = useState(false);

  return (
    <View style={styles.fieldWrap}>
      <Text style={[styles.fieldLabel, { color: t.textPrimary }]}>{label}</Text>
      <TouchableOpacity
        activeOpacity={0.8}
        onPress={() => setOpen(true)}
        style={[
          styles.selectTrigger,
          { backgroundColor: t.inputBg, borderColor: t.borderStrong },
        ]}
      >
        {icon ? (
          <Ionicons name={icon} size={18} color={t.textMuted} style={styles.inputLeadingIcon} />
        ) : null}
        <Text
          numberOfLines={1}
          style={[
            styles.selectValue,
            { color: value ? t.textPrimary : t.textMuted },
          ]}
        >
          {value || placeholder}
        </Text>
        <Ionicons name="chevron-down" size={18} color={t.textMuted} />
      </TouchableOpacity>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={[styles.modalBackdrop, { backgroundColor: t.overlayBg }]} onPress={() => setOpen(false)}>
          <Pressable
            onPress={() => {}}
            style={[styles.modalSheet, { backgroundColor: t.cardBg, borderColor: t.border }]}
          >
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: t.textPrimary }]}>{modalTitle}</Text>
              <TouchableOpacity
                onPress={() => setOpen(false)}
                accessibilityLabel="Fermer"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="close" size={22} color={t.textMuted} />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 360 }} showsVerticalScrollIndicator={false}>
              {allowEmptyLabel ? (
                <TouchableOpacity
                  onPress={() => {
                    onSelect("");
                    setOpen(false);
                  }}
                  style={[styles.modalOption, { borderBottomColor: t.border }]}
                >
                  <Text style={[styles.modalOptionText, { color: !value ? t.accent : t.textMuted }]}>
                    {allowEmptyLabel}
                  </Text>
                  {!value ? <Ionicons name="checkmark" size={18} color={t.accent} /> : null}
                </TouchableOpacity>
              ) : null}
              {options.map((opt) => {
                const selected = value === opt;
                return (
                  <TouchableOpacity
                    key={opt}
                    onPress={() => {
                      onSelect(opt);
                      setOpen(false);
                    }}
                    style={[
                      styles.modalOption,
                      {
                        borderBottomColor: t.border,
                        backgroundColor: selected ? t.accentSoft : "transparent",
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.modalOptionText,
                        { color: selected ? t.accent : t.textPrimary, fontWeight: selected ? "700" : "500" },
                      ]}
                    >
                      {opt}
                    </Text>
                    {selected ? <Ionicons name="checkmark" size={18} color={t.accent} /> : null}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

export function AuthScreen() {
  const { t, theme, toggleTheme } = useTheme();
  const { login, loginWithGoogle, register, verifyEmail, resendVerification } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, "Auth">>();

  const [tab, setTab] = useState<AuthTab>(route.params?.initialTab || "login");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showDemoAccounts, setShowDemoAccounts] = useState(false);

  // Login
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");

  // Register (ordered to mirror web AuthPage)
  const [avatarUrl, setAvatarUrl] = useState("");
  const [sellerType, setSellerType] = useState<"individual" | "professional">("individual");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [username, setUsername] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("Kinshasa");
  const [shopName, setShopName] = useState("");
  const [shopCategory, setShopCategory] = useState("");
  const [preparationTime, setPreparationTime] = useState("");
  const [shopAddress, setShopAddress] = useState("");
  const [profileHours, setProfileHours] = useState("");
  const [shopDescription, setShopDescription] = useState("");
  const [shopLogoUrl, setShopLogoUrl] = useState("");
  const [reusePhoneForShop, setReusePhoneForShop] = useState(true);
  const [regPassword, setRegPassword] = useState("");
  const [regPasswordConfirm, setRegPasswordConfirm] = useState("");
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
  const [newResetPasswordConfirm, setNewResetPasswordConfirm] = useState("");
  const [realEmailEnabled, setRealEmailEnabled] = useState(false);
  const [googleConfig, setGoogleConfig] = useState({
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID || "",
    iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || "",
    androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID || "",
  });

  useEffect(() => {
    if (route.params?.initialTab) {
      setTab(route.params.initialTab);
    }
  }, [route.params?.initialTab]);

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

  function switchTab(next: AuthTab) {
    setError(null);
    setInfo(null);
    if (next === "forgot") {
      setForgotStep(1);
    }
    setTab(next);
  }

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
    if (!identifier.trim() || !password) {
      setError("Veuillez saisir votre e-mail et votre mot de passe.");
      return;
    }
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
    if (!firstName.trim() || !lastName.trim()) {
      setError("Veuillez indiquer votre prénom et votre nom.");
      return;
    }
    if (!username.trim()) {
      setError("Veuillez choisir un nom d'utilisateur.");
      return;
    }
    if (!regEmail.trim()) {
      setError("Veuillez saisir votre adresse e-mail.");
      return;
    }
    const phoneDigits = phone.replace(/\D/g, "");
    if (phoneDigits.length < 6) {
      setError("Veuillez saisir un numéro de téléphone valide.");
      return;
    }
    if (sellerType === "professional" && !shopName.trim()) {
      setError("Veuillez indiquer le nom commercial de votre boutique.");
      return;
    }
    if (regPassword.length < 8) {
      setError("Le mot de passe doit contenir au moins 8 caractères.");
      return;
    }
    if (regPassword !== regPasswordConfirm) {
      setError("Les deux mots de passe ne correspondent pas.");
      return;
    }

    setLoading(true);
    try {
      await register({
        username: username.trim(),
        email: regEmail.trim(),
        password: regPassword,
        password_confirm: regPasswordConfirm,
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
          : "Compte créé ! Saisissez le code de vérification à 6 chiffres."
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
    setInfo(null);
    if (forgotStep === 3 && newResetPassword !== newResetPasswordConfirm) {
      setError("Les deux mots de passe ne correspondent pas.");
      return;
    }
    setLoading(true);
    try {
      if (forgotStep === 1) {
        await requestPasswordResetApi(resetEmail.trim());
        setForgotStep(2);
        setInfo(
          realEmailEnabled
            ? "Un code de réinitialisation a été envoyé à votre adresse e-mail."
            : "Si un compte existe, un code de réinitialisation a été généré."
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
        Alert.alert("Succès", "Votre mot de passe a été réinitialisé.");
        setIdentifier(resetEmail.trim());
        setNewResetPassword("");
        setNewResetPasswordConfirm("");
        setResetCode("");
        setForgotStep(1);
        setTab("login");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action impossible.");
    } finally {
      setLoading(false);
    }
  }

  const copy = SCREEN_COPY[tab];
  const forgotSubtitle =
    forgotStep === 1
      ? "Entrez votre e-mail pour recevoir un code à 6 chiffres."
      : forgotStep === 2
      ? "Saisissez le code reçu par e-mail pour continuer."
      : "Choisissez un nouveau mot de passe sécurisé.";

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      style={{ flex: 1, backgroundColor: t.pageBg }}
    >
      <ScrollView
        style={{ flex: 1, backgroundColor: t.pageBg }}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Brand Top Lockup */}
        <View style={styles.brandRow}>
          <View style={styles.brandIdentity}>
            <Image
              source={require("../../assets/logo.png")}
              style={styles.brandMarkImg}
              resizeMode="contain"
            />
            <View>
              <Text style={[styles.brandName, { color: t.textPrimary }]}>Mall</Text>
              <Text style={[styles.brandTag, { color: t.textMuted }]}>Marketplace locale</Text>
            </View>
          </View>
          <TouchableOpacity
            onPress={toggleTheme}
            accessibilityLabel={theme === "dark" ? "Passer en mode clair" : "Passer en mode sombre"}
            style={[styles.themeBtn, { backgroundColor: t.cardBg, borderColor: t.border }]}
          >
            <Ionicons
              name={theme === "dark" ? "sunny" : "moon"}
              size={18}
              color={theme === "dark" ? "#FBBF24" : t.textPrimary}
            />
          </TouchableOpacity>
        </View>

        {/* Screen Headline */}
        <View style={styles.headerBlock}>
          <Text style={[styles.pageTitle, { color: t.textPrimary }]}>{copy.title}</Text>
          <Text style={[styles.pageSubtitle, { color: t.textMuted }]}>
            {tab === "forgot" ? forgotSubtitle : copy.subtitle}
          </Text>
        </View>

        {/* Clean 2-option Segmented Switcher (Login / Register only) */}
        {tab === "login" || tab === "register" ? (
          <View
            style={[
              styles.segmentedTrack,
              { backgroundColor: t.cardAltBg, borderColor: t.border },
            ]}
          >
            {(
              [
                { value: "login" as const, label: "Connexion", icon: "log-in-outline" as const },
                { value: "register" as const, label: "Inscription", icon: "person-add-outline" as const },
              ] as const
            ).map((opt) => {
              const active = tab === opt.value;
              return (
                <TouchableOpacity
                  key={opt.value}
                  activeOpacity={0.85}
                  onPress={() => switchTab(opt.value)}
                  style={[
                    styles.segmentedTab,
                    active
                      ? [
                          styles.segmentedTabActive,
                          { backgroundColor: t.cardBg, borderColor: t.border },
                        ]
                      : null,
                  ]}
                >
                  <Ionicons
                    name={opt.icon}
                    size={16}
                    color={active ? t.accent : t.textMuted}
                  />
                  <Text
                    style={[
                      styles.segmentedLabel,
                      { color: active ? t.textPrimary : t.textSecondary },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : (
          <TouchableOpacity
            onPress={() => switchTab("login")}
            style={styles.backToLoginRow}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="arrow-back" size={16} color={t.accent} />
            <Text style={[styles.backToLoginText, { color: t.accent }]}>
              Retour à la connexion
            </Text>
          </TouchableOpacity>
        )}

        {/* Main Form Card */}
        <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
          <ErrorBanner message={error} />
          {info ? (
            <View
              style={[
                styles.infoBanner,
                { backgroundColor: t.successBg, borderColor: t.success },
              ]}
            >
              <Ionicons name="checkmark-circle" size={18} color={t.success} />
              <Text style={[styles.infoBannerText, { color: t.success }]}>{info}</Text>
            </View>
          ) : null}

          {/* ---------------- LOGIN ---------------- */}
          {tab === "login" ? (
            <>
              <AuthInput
                label="E-mail ou nom d'utilisateur"
                value={identifier}
                onChangeText={setIdentifier}
                icon="mail-outline"
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                textContentType="username"
                placeholder="vous@exemple.com"
                required
              />
              <AuthInput
                label="Mot de passe"
                value={password}
                onChangeText={setPassword}
                icon="lock-closed-outline"
                isPassword
                autoComplete="current-password"
                textContentType="password"
                placeholder="Votre mot de passe"
                required
              />

              <View style={styles.submitWrap}>
                <PrimaryButton
                  title="Se connecter"
                  loading={loading}
                  onPress={handleLogin}
                />
              </View>

              {/* Mot de passe oublié placé proprement sous le formulaire de connexion */}
              <TouchableOpacity
                onPress={() => switchTab("forgot")}
                style={styles.forgotBelowForm}
                hitSlop={{ top: 8, bottom: 8, left: 12, right: 12 }}
              >
                <Text style={[styles.forgotLinkText, { color: t.accent }]}>
                  Mot de passe oublié ?
                </Text>
              </TouchableOpacity>

              <GoogleSignInButton
                webClientId={googleConfig.webClientId}
                iosClientId={googleConfig.iosClientId}
                androidClientId={googleConfig.androidClientId}
                loading={loading}
                onCredential={handleGoogleCredential}
                onError={setError}
              />

              <View style={[styles.footerSwitchRow, { borderTopColor: t.border }]}>
                <Text style={[styles.footerSwitchText, { color: t.textMuted }]}>
                  Pas encore de compte ?{" "}
                </Text>
                <TouchableOpacity onPress={() => switchTab("register")}>
                  <Text style={[styles.footerSwitchLink, { color: t.accent }]}>
                    Inscrivez-vous
                  </Text>
                </TouchableOpacity>
              </View>
            </>
          ) : null}

          {/* ---------------- REGISTER (Exact Web Field Order) ---------------- */}
          {tab === "register" ? (
            <>
              {/* 1. Photo personnelle (optionnelle) */}
              <View style={styles.avatarCenter}>
                <TouchableOpacity
                  onPress={handlePickAvatar}
                  disabled={uploadingAvatar}
                  activeOpacity={0.85}
                  style={styles.avatarTouchable}
                  accessibilityLabel="Choisir une photo de profil"
                >
                  {avatarUrl ? (
                    <Image
                      source={{ uri: optimizedImageUrl(avatarUrl, 240) || avatarUrl }}
                      style={[styles.avatarCircleImg, { borderColor: t.accentSoft }]}
                    />
                  ) : (
                    <View
                      style={[
                        styles.avatarCircleEmpty,
                        { backgroundColor: t.accentSoft, borderColor: t.accent },
                      ]}
                    >
                      <Ionicons name="person-outline" size={30} color={t.accent} />
                    </View>
                  )}
                  <View
                    style={[
                      styles.avatarCameraBadge,
                      { backgroundColor: t.accent, borderColor: t.cardBg },
                    ]}
                  >
                    {uploadingAvatar ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Ionicons name="camera" size={14} color="#FFFFFF" />
                    )}
                  </View>
                </TouchableOpacity>
                <Text style={[styles.avatarCaption, { color: t.textMuted }]}>
                  {uploadingAvatar ? "Téléchargement…" : "Photo personnelle (optionnelle)"}
                </Text>
              </View>

              {/* 2. Type de compte */}
              <View style={styles.fieldWrap}>
                <Text style={[styles.fieldLabel, { color: t.textPrimary }]}>Type de compte</Text>
                <View style={styles.accountTypeRow}>
                  {(
                    [
                      {
                        value: "individual" as const,
                        title: "Particulier",
                        desc: "Acheter et vendre vos articles simplement.",
                        icon: "person-outline" as const,
                      },
                      {
                        value: "professional" as const,
                        title: "Boutique pro",
                        desc: "Vitrine, logo, horaires et garanties.",
                        icon: "storefront-outline" as const,
                      },
                    ] as const
                  ).map((opt) => {
                    const active = sellerType === opt.value;
                    return (
                      <TouchableOpacity
                        key={opt.value}
                        activeOpacity={0.85}
                        onPress={() => setSellerType(opt.value)}
                        style={[
                          styles.accountTypeCard,
                          {
                            borderColor: active ? t.accent : t.border,
                            backgroundColor: active ? t.accent : t.cardAltBg,
                          },
                        ]}
                      >
                        <View style={styles.accountTypeTop}>
                          <View
                            style={[
                              styles.accountTypeIconBox,
                              {
                                backgroundColor: active
                                  ? "rgba(255,255,255,0.2)"
                                  : t.accentSoft,
                              },
                            ]}
                          >
                            <Ionicons
                              name={opt.icon}
                              size={17}
                              color={active ? "#FFFFFF" : t.accent}
                            />
                          </View>
                          <Ionicons
                            name={active ? "checkmark-circle" : "ellipse-outline"}
                            size={18}
                            color={active ? "#FFFFFF" : t.textMuted}
                          />
                        </View>
                        <Text
                          style={[
                            styles.accountTypeTitle,
                            { color: active ? "#FFFFFF" : t.textPrimary },
                          ]}
                        >
                          {opt.title}
                        </Text>
                        <Text
                          style={[
                            styles.accountTypeDesc,
                            { color: active ? "rgba(255,255,255,0.86)" : t.textMuted },
                          ]}
                        >
                          {opt.desc}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* 3. Prénom & Nom */}
              <View style={styles.twoColRow}>
                <View style={styles.col}>
                  <AuthInput
                    label="Prénom"
                    value={firstName}
                    onChangeText={setFirstName}
                    autoComplete="given-name"
                    textContentType="givenName"
                    placeholder="Ex. Amina"
                    required
                  />
                </View>
                <View style={styles.col}>
                  <AuthInput
                    label="Nom"
                    value={lastName}
                    onChangeText={setLastName}
                    autoComplete="family-name"
                    textContentType="familyName"
                    placeholder="Ex. Kabila"
                    required
                  />
                </View>
              </View>

              {/* 4. Nom d'utilisateur */}
              <AuthInput
                label="Nom d'utilisateur"
                value={username}
                onChangeText={setUsername}
                icon="at-outline"
                autoCapitalize="none"
                autoComplete="username"
                textContentType="username"
                placeholder="ex. amina-shop"
                helperText="Lettres, chiffres et tirets uniquement."
                required
              />

              {/* 5. E-mail */}
              <AuthInput
                label="E-mail"
                value={regEmail}
                onChangeText={setRegEmail}
                icon="mail-outline"
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                textContentType="emailAddress"
                placeholder="vous@exemple.com"
                required
              />

              {/* 6. Téléphone principal & Ville */}
              <AuthInput
                label="Téléphone principal"
                value={phone}
                onChangeText={setPhone}
                icon="call-outline"
                keyboardType="phone-pad"
                autoComplete="tel"
                textContentType="telephoneNumber"
                placeholder="+243 812 345 678"
                helperText="Enregistré une seule fois pour votre compte et vos livraisons."
                required
              />
              <AuthInput
                label="Ville"
                value={city}
                onChangeText={setCity}
                icon="location-outline"
                placeholder="Kinshasa"
              />

              {/* 7. Configuration de votre boutique (Boutique pro uniquement, même ordre que Web) */}
              {sellerType === "professional" ? (
                <View
                  style={[
                    styles.shopBox,
                    { borderColor: t.border, backgroundColor: t.pageBg },
                  ]}
                >
                  <View style={styles.shopHeader}>
                    <Ionicons name="storefront-outline" size={18} color={t.accent} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.shopTitle, { color: t.textPrimary }]}>
                        Configuration de votre boutique
                      </Text>
                      <Text style={[styles.shopSubtitle, { color: t.textMuted }]}>
                        Crée votre vitrine professionnelle dès l'ouverture du compte.
                      </Text>
                    </View>
                  </View>

                  <AuthInput
                    label="Nom commercial de la boutique"
                    value={shopName}
                    onChangeText={setShopName}
                    icon="pricetag-outline"
                    placeholder="Ex. Atelier Amina Kinshasa"
                    required
                  />

                  <SelectModalField
                    label="Secteur d'activité"
                    value={shopCategory}
                    placeholder="Choisir un secteur"
                    modalTitle="Secteur d'activité"
                    options={SHOP_CATEGORIES}
                    allowEmptyLabel="Aucun secteur précisé"
                    icon="grid-outline"
                    onSelect={setShopCategory}
                  />

                  <SelectModalField
                    label="Délai d'expédition"
                    value={preparationTime}
                    placeholder="Optionnel"
                    modalTitle="Délai d'expédition habituel"
                    options={SHOP_PREPARATION_TIMES}
                    allowEmptyLabel="Non précisé"
                    icon="time-outline"
                    onSelect={setPreparationTime}
                  />

                  <AuthInput
                    label="Adresse du point de vente / Showroom (optionnelle)"
                    value={shopAddress}
                    onChangeText={setShopAddress}
                    icon="map-outline"
                    placeholder="Ex. Av. du Commerce 42, Gombe"
                  />

                  <AuthInput
                    label="Horaires d'ouverture (optionnels)"
                    value={profileHours}
                    onChangeText={setProfileHours}
                    icon="calendar-outline"
                    placeholder="Ex. Lun–Sam · 8h30–18h30"
                  />

                  <AuthInput
                    label="Description de la boutique"
                    value={shopDescription}
                    onChangeText={setShopDescription}
                    placeholder="Spécialité, garanties, zones desservies…"
                    multiline
                  />

                  <View style={styles.fieldWrap}>
                    <Text style={[styles.fieldLabel, { color: t.textPrimary }]}>
                      Logo de la boutique (optionnel)
                    </Text>
                    <TouchableOpacity
                      onPress={handlePickShopLogo}
                      disabled={uploadingLogo}
                      activeOpacity={0.85}
                      style={[
                        styles.logoPickerRow,
                        { backgroundColor: t.inputBg, borderColor: t.borderStrong },
                      ]}
                    >
                      {shopLogoUrl ? (
                        <Image
                          source={{ uri: optimizedImageUrl(shopLogoUrl, 120) || shopLogoUrl }}
                          style={styles.logoThumb}
                        />
                      ) : (
                        <View style={[styles.logoThumbPlaceholder, { backgroundColor: t.accentSoft }]}>
                          <Ionicons name="image-outline" size={18} color={t.accent} />
                        </View>
                      )}
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.logoPickerTitle, { color: t.textPrimary }]}>
                          {uploadingLogo
                            ? "Envoi du logo…"
                            : shopLogoUrl
                            ? "Modifier le logo"
                            : "Ajouter un logo"}
                        </Text>
                        <Text style={[styles.logoPickerSub, { color: t.textMuted }]}>
                          PNG ou JPG recommandé
                        </Text>
                      </View>
                      {uploadingLogo ? (
                        <ActivityIndicator size="small" color={t.accent} />
                      ) : (
                        <Ionicons name="chevron-forward" size={18} color={t.textMuted} />
                      )}
                    </TouchableOpacity>
                  </View>

                  <View style={[styles.switchRow, { borderTopColor: t.border }]}>
                    <Text style={[styles.switchLabel, { color: t.textSecondary }]}>
                      Utiliser mon téléphone principal comme numéro WhatsApp de la boutique
                    </Text>
                    <Switch
                      value={reusePhoneForShop}
                      onValueChange={setReusePhoneForShop}
                      trackColor={{ true: t.accent, false: t.borderStrong }}
                      thumbColor="#FFFFFF"
                    />
                  </View>
                </View>
              ) : null}

              {/* 8. Mot de passe & 9. Confirmer le mot de passe */}
              <AuthInput
                label="Mot de passe"
                value={regPassword}
                onChangeText={setRegPassword}
                icon="lock-closed-outline"
                isPassword
                autoComplete="new-password"
                textContentType="newPassword"
                placeholder="8 caractères minimum"
                required
              />
              <AuthInput
                label="Confirmer le mot de passe"
                value={regPasswordConfirm}
                onChangeText={setRegPasswordConfirm}
                icon="shield-checkmark-outline"
                isPassword
                autoComplete="new-password"
                textContentType="newPassword"
                placeholder="Ressaisissez votre mot de passe"
                required
              />

              <View style={styles.submitWrap}>
                <PrimaryButton
                  title={sellerType === "professional" ? "Créer ma boutique" : "Créer mon compte"}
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

              <View style={[styles.footerSwitchRow, { borderTopColor: t.border }]}>
                <Text style={[styles.footerSwitchText, { color: t.textMuted }]}>
                  Déjà un compte ?{" "}
                </Text>
                <TouchableOpacity onPress={() => switchTab("login")}>
                  <Text style={[styles.footerSwitchLink, { color: t.accent }]}>
                    Connectez-vous
                  </Text>
                </TouchableOpacity>
              </View>
            </>
          ) : null}

          {/* ---------------- VERIFY EMAIL ---------------- */}
          {tab === "verify" ? (
            <>
              <AuthInput
                label="Adresse e-mail"
                value={verifyEmailAddr}
                onChangeText={setVerifyEmailAddr}
                icon="mail-outline"
                autoCapitalize="none"
                keyboardType="email-address"
                placeholder="vous@exemple.com"
                required
              />
              <AuthInput
                label="Code à 6 chiffres"
                value={verifyCode}
                onChangeText={(val) => setVerifyCode(val.replace(/\D/g, "").slice(0, 6))}
                icon="keypad-outline"
                keyboardType="numeric"
                maxLength={6}
                placeholder="000000"
                required
              />
              <View style={styles.submitWrap}>
                <PrimaryButton
                  title="Valider mon e-mail"
                  loading={loading}
                  onPress={handleVerifyEmail}
                />
              </View>
              <View style={{ marginTop: 10 }}>
                <PrimaryButton
                  title={cooldown > 0 ? `Renvoyer le code (${cooldown}s)` : "Renvoyer le code"}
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

          {/* ---------------- FORGOT PASSWORD ---------------- */}
          {tab === "forgot" ? (
            <>
              <View style={styles.stepIndicatorRow}>
                {[1, 2, 3].map((step) => {
                  const active = forgotStep === step;
                  const done = forgotStep > step;
                  return (
                    <View key={step} style={styles.stepItem}>
                      <View
                        style={[
                          styles.stepBar,
                          { backgroundColor: active || done ? t.accent : t.border },
                        ]}
                      />
                      <Text
                        style={[
                          styles.stepCaption,
                          { color: active || done ? t.accent : t.textMuted },
                        ]}
                      >
                        {step === 1 ? "E-mail" : step === 2 ? "Code" : "Nouveau"}
                      </Text>
                    </View>
                  );
                })}
              </View>

              {forgotStep === 1 ? (
                <AuthInput
                  label="Votre adresse e-mail"
                  value={resetEmail}
                  onChangeText={setResetEmail}
                  icon="mail-outline"
                  autoCapitalize="none"
                  keyboardType="email-address"
                  placeholder="vous@exemple.com"
                  required
                />
              ) : null}

              {forgotStep === 2 ? (
                <AuthInput
                  label="Code de réinitialisation"
                  value={resetCode}
                  onChangeText={(val) => setResetCode(val.replace(/\D/g, "").slice(0, 6))}
                  icon="keypad-outline"
                  keyboardType="numeric"
                  maxLength={6}
                  placeholder="000000"
                  required
                />
              ) : null}

              {forgotStep === 3 ? (
                <>
                  <AuthInput
                    label="Nouveau mot de passe"
                    value={newResetPassword}
                    onChangeText={setNewResetPassword}
                    icon="lock-closed-outline"
                    isPassword
                    autoComplete="new-password"
                    placeholder="8 caractères minimum"
                    required
                  />
                  <AuthInput
                    label="Confirmer le mot de passe"
                    value={newResetPasswordConfirm}
                    onChangeText={setNewResetPasswordConfirm}
                    icon="shield-checkmark-outline"
                    isPassword
                    autoComplete="new-password"
                    placeholder="Ressaisissez le mot de passe"
                    required
                  />
                </>
              ) : null}

              <View style={styles.submitWrap}>
                <PrimaryButton
                  title={
                    forgotStep === 1
                      ? "Envoyer le code"
                      : forgotStep === 2
                      ? "Vérifier le code"
                      : "Changer le mot de passe"
                  }
                  loading={loading}
                  onPress={handleForgotStep}
                />
              </View>

              {forgotStep === 1 ? (
                <TouchableOpacity
                  onPress={() => {
                    setError(null);
                    setInfo(null);
                    setForgotStep(2);
                  }}
                  style={styles.forgotBelowForm}
                >
                  <Text style={[styles.forgotLinkText, { color: t.accent }]}>
                    J'ai déjà reçu un code
                  </Text>
                </TouchableOpacity>
              ) : null}
            </>
          ) : null}
        </View>

        {/* Secondary quiet utilities below the card */}
        {tab === "login" ? (
          <View style={styles.belowCardWrap}>
            <TouchableOpacity
              onPress={() => switchTab("verify")}
              style={styles.quietLinkBtn}
              hitSlop={{ top: 6, bottom: 6, left: 10, right: 10 }}
            >
              <Ionicons name="mail-open-outline" size={14} color={t.textMuted} />
              <Text style={[styles.quietLinkText, { color: t.textMuted }]}>
                Vérifier mon adresse e-mail avec un code
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setShowDemoAccounts((prev) => !prev)}
              style={styles.quietLinkBtn}
              hitSlop={{ top: 6, bottom: 6, left: 10, right: 10 }}
            >
              <Ionicons
                name={showDemoAccounts ? "chevron-up" : "chevron-down"}
                size={14}
                color={t.textMuted}
              />
              <Text style={[styles.quietLinkText, { color: t.textMuted }]}>
                Comptes de démonstration
              </Text>
            </TouchableOpacity>

            {showDemoAccounts ? (
              <View style={styles.demoWrap}>
                {DEMO_ACCOUNTS.map((acc) => (
                  <TouchableOpacity
                    key={acc.email}
                    onPress={() => {
                      setIdentifier(acc.email);
                      setPassword("MallDemo2026!");
                      setError(null);
                    }}
                    style={[
                      styles.demoChip,
                      { borderColor: t.border, backgroundColor: t.cardBg },
                    ]}
                  >
                    <Text style={{ fontSize: 12, fontWeight: "600", color: t.textPrimary }}>
                      {acc.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 42,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 20,
  },
  brandIdentity: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  brandMarkImg: {
    width: 42,
    height: 42,
    borderRadius: 11,
  },
  brandName: {
    fontSize: 19,
    fontWeight: "900",
    letterSpacing: -0.4,
    lineHeight: 21,
  },
  brandTag: {
    fontSize: 11.5,
    fontWeight: "500",
  },
  themeBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  headerBlock: {
    marginBottom: 16,
  },
  pageTitle: {
    fontSize: 25,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  pageSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    marginTop: 4,
  },
  segmentedTrack: {
    flexDirection: "row",
    borderRadius: 14,
    borderWidth: 1,
    padding: 4,
    gap: 4,
    marginBottom: 14,
  },
  segmentedTab: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  segmentedTabActive: {
    borderWidth: 1,
  },
  segmentedLabel: {
    fontSize: 14,
    fontWeight: "700",
  },
  backToLoginRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    paddingVertical: 6,
    marginBottom: 10,
  },
  backToLoginText: {
    fontSize: 13.5,
    fontWeight: "700",
  },
  card: {
    padding: 20,
    borderRadius: 20,
    borderWidth: 1,
  },
  infoBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 14,
  },
  infoBannerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: "600",
    lineHeight: 18,
  },
  fieldWrap: {
    marginBottom: 14,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 6,
  },
  inputBox: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 50,
    borderRadius: 13,
    paddingHorizontal: 13,
  },
  inputBoxMultiline: {
    alignItems: "flex-start",
    minHeight: 92,
    paddingVertical: 10,
  },
  inputLeadingIcon: {
    marginRight: 10,
  },
  inputNative: {
    flex: 1,
    fontSize: 14.5,
    paddingVertical: 10,
  },
  inputNativeMultiline: {
    minHeight: 72,
    paddingTop: 0,
  },
  eyeBtn: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
    marginRight: -6,
  },
  helperText: {
    fontSize: 12,
    lineHeight: 16,
    marginTop: 5,
  },
  twoColRow: {
    flexDirection: "row",
    gap: 10,
  },
  col: {
    flex: 1,
  },
  submitWrap: {
    marginTop: 6,
  },
  forgotBelowForm: {
    alignSelf: "center",
    paddingVertical: 12,
    paddingHorizontal: 8,
  },
  forgotLinkText: {
    fontSize: 13.5,
    fontWeight: "700",
  },
  footerSwitchRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    flexWrap: "wrap",
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 18,
    paddingTop: 16,
  },
  footerSwitchText: {
    fontSize: 13.5,
  },
  footerSwitchLink: {
    fontSize: 13.5,
    fontWeight: "700",
  },
  avatarCenter: {
    alignItems: "center",
    marginBottom: 18,
  },
  avatarTouchable: {
    position: "relative",
  },
  avatarCircleImg: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 3,
  },
  avatarCircleEmpty: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 1.5,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
  },
  avatarCameraBadge: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarCaption: {
    fontSize: 12,
    marginTop: 8,
    fontWeight: "500",
  },
  accountTypeRow: {
    flexDirection: "row",
    gap: 10,
  },
  accountTypeCard: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 14,
    padding: 13,
  },
  accountTypeTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },
  accountTypeIconBox: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  accountTypeTitle: {
    fontSize: 14,
    fontWeight: "800",
  },
  accountTypeDesc: {
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: 3,
  },
  shopBox: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 14,
    marginBottom: 14,
  },
  shopHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    marginBottom: 14,
  },
  shopTitle: {
    fontSize: 14,
    fontWeight: "800",
  },
  shopSubtitle: {
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  selectTrigger: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 50,
    borderRadius: 13,
    borderWidth: 1,
    paddingHorizontal: 13,
  },
  selectValue: {
    flex: 1,
    fontSize: 14.5,
  },
  logoPickerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderWidth: 1,
    borderRadius: 13,
    padding: 10,
  },
  logoThumb: {
    width: 44,
    height: 44,
    borderRadius: 10,
  },
  logoThumbPlaceholder: {
    width: 44,
    height: 44,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  logoPickerTitle: {
    fontSize: 13.5,
    fontWeight: "700",
  },
  logoPickerSub: {
    fontSize: 11.5,
    marginTop: 1,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
    marginTop: 2,
  },
  switchLabel: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: "500",
  },
  stepIndicatorRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 18,
  },
  stepItem: {
    flex: 1,
    gap: 5,
  },
  stepBar: {
    height: 4,
    borderRadius: 2,
  },
  stepCaption: {
    fontSize: 11,
    fontWeight: "700",
    textAlign: "center",
  },
  belowCardWrap: {
    alignItems: "center",
    marginTop: 16,
    gap: 6,
  },
  quietLinkBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  quietLinkText: {
    fontSize: 12.5,
    fontWeight: "600",
  },
  demoWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: 8,
    marginTop: 6,
  },
  demoChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: "flex-end",
  },
  modalSheet: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    borderBottomWidth: 0,
    padding: 18,
    paddingBottom: 30,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: "800",
  },
  modalOption: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 14,
    paddingHorizontal: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
  },
  modalOptionText: {
    fontSize: 15,
  },
});
