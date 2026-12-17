import React, { useEffect, useMemo } from "react";
import { ActivityIndicator, Platform, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Constants from "expo-constants";
import * as AuthSession from "expo-auth-session";
import * as WebBrowser from "expo-web-browser";
import * as Google from "expo-auth-session/providers/google";
import { useTheme } from "../theme/ThemeContext";

WebBrowser.maybeCompleteAuthSession();

export interface GoogleAuthCredentials {
  id_token?: string;
  access_token?: string;
}

interface GoogleSignInButtonProps {
  webClientId?: string;
  iosClientId?: string;
  androidClientId?: string;
  loading?: boolean;
  onCredential: (payload: GoogleAuthCredentials) => void;
  onError: (message: string) => void;
}

function getReversedIosScheme(iosClientId?: string): string | undefined {
  if (!iosClientId) return undefined;
  const trimmed = iosClientId.trim();
  const suffix = ".apps.googleusercontent.com";
  if (!trimmed.endsWith(suffix)) return undefined;
  const prefix = trimmed.slice(0, -suffix.length);
  return prefix ? `com.googleusercontent.apps.${prefix}` : undefined;
}

function GoogleButtonChrome({
  disabled,
  loading,
  onPress,
}: {
  disabled: boolean;
  loading?: boolean;
  onPress: () => void;
}) {
  const { t } = useTheme();
  return (
    <View style={styles.wrapper}>
      <View style={styles.dividerRow}>
        <View style={[styles.dividerLine, { backgroundColor: t.border }]} />
        <Text style={[styles.dividerText, { color: t.textMuted }]}>ou</Text>
        <View style={[styles.dividerLine, { backgroundColor: t.border }]} />
      </View>

      <TouchableOpacity
        activeOpacity={0.85}
        disabled={disabled || loading}
        onPress={onPress}
        style={[
          styles.button,
          {
            borderColor: t.borderStrong,
            backgroundColor: t.cardAltBg,
            opacity: disabled || loading ? 0.6 : 1,
          },
        ]}
      >
        {loading ? (
          <ActivityIndicator size="small" color={t.accent} />
        ) : (
          <View style={styles.googleBadge}>
            <Text style={styles.googleBadgeText}>G</Text>
          </View>
        )}
        <Text style={[styles.buttonLabel, { color: t.textPrimary }]}>
          Continuer avec Google
        </Text>
      </TouchableOpacity>
    </View>
  );
}

function handleGoogleResponse(
  response: ReturnType<typeof Google.useAuthRequest>[1],
  onCredential: (payload: GoogleAuthCredentials) => void,
  onError: (message: string) => void
) {
  if (!response) return;
  if (response.type === "success") {
    const idToken =
      response.authentication?.idToken ||
      (typeof response.params?.id_token === "string" ? response.params.id_token : undefined);
    const accessToken =
      response.authentication?.accessToken ||
      (typeof response.params?.access_token === "string" ? response.params.access_token : undefined);

    if (idToken || accessToken) {
      onCredential({ id_token: idToken, access_token: accessToken });
    } else {
      onError("Jeton Google introuvable après l'autorisation.");
    }
  } else if (response.type === "error") {
    onError(
      response.error?.message ||
        "Échec de l'authentification Google. Vérifiez vos identifiants OAuth."
    );
  }
}

function NativeGoogleButton({
  webClientId,
  iosClientId,
  androidClientId,
  loading,
  onCredential,
  onError,
}: GoogleSignInButtonProps) {
  const redirectUri = useMemo(() => {
    if (Platform.OS === "ios") {
      const reversed = getReversedIosScheme(iosClientId);
      if (reversed) {
        return AuthSession.makeRedirectUri({
          native: `${reversed}:/oauthredirect`,
        });
      }
    }
    if (Platform.OS === "android") {
      return AuthSession.makeRedirectUri({
        native: "cd.mall.mobile:/oauthredirect",
      });
    }
    return undefined;
  }, [iosClientId]);

  const [request, response, promptAsync] = Google.useAuthRequest({
    webClientId: webClientId || undefined,
    iosClientId: iosClientId || undefined,
    androidClientId: androidClientId || undefined,
    redirectUri,
  });

  useEffect(() => {
    handleGoogleResponse(response, onCredential, onError);
  }, [response]);

  return (
    <GoogleButtonChrome
      disabled={!request}
      loading={loading}
      onPress={() => {
        promptAsync().catch((err) => {
          onError(err instanceof Error ? err.message : "Impossible d'ouvrir Google Sign-In.");
        });
      }}
    />
  );
}

function IdTokenGoogleButton({
  webClientId,
  iosClientId,
  androidClientId,
  loading,
  onCredential,
  onError,
}: GoogleSignInButtonProps) {
  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    clientId: webClientId,
    webClientId: webClientId || undefined,
    iosClientId: iosClientId || undefined,
    androidClientId: androidClientId || undefined,
  });

  useEffect(() => {
    handleGoogleResponse(response, onCredential, onError);
  }, [response]);

  return (
    <GoogleButtonChrome
      disabled={!request}
      loading={loading}
      onPress={() => {
        promptAsync().catch((err) => {
          onError(err instanceof Error ? err.message : "Impossible d'ouvrir Google Sign-In.");
        });
      }}
    />
  );
}

export function GoogleSignInButton(props: GoogleSignInButtonProps) {
  const { t } = useTheme();
  const isExpoGo =
    Platform.OS !== "web" && Constants.appOwnership === "expo";

  const hasNativePlatformId =
    (Platform.OS === "ios" && Boolean(props.iosClientId)) ||
    (Platform.OS === "android" && Boolean(props.androidClientId));
  const hasAnyId = hasNativePlatformId || Boolean(props.webClientId);

  if (isExpoGo) {
    return (
      <View style={styles.wrapper}>
        <View style={styles.dividerRow}>
          <View style={[styles.dividerLine, { backgroundColor: t.border }]} />
          <Text style={[styles.dividerText, { color: t.textMuted }]}>ou</Text>
          <View style={[styles.dividerLine, { backgroundColor: t.border }]} />
        </View>
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() =>
            props.onError(
              "La connexion Google sur Android/iOS nécessite un Development Build Expo (eas build --profile development) avec l'identifiant cd.mall.mobile."
            )
          }
          style={[
            styles.button,
            { borderColor: t.border, backgroundColor: t.cardAltBg, opacity: 0.75 },
          ]}
        >
          <View style={styles.googleBadge}>
            <Text style={styles.googleBadgeText}>G</Text>
          </View>
          <Text style={[styles.buttonLabel, { color: t.textSecondary }]}>
            Continuer avec Google
          </Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (!hasAnyId) {
    return (
      <View style={styles.wrapper}>
        <View style={styles.dividerRow}>
          <View style={[styles.dividerLine, { backgroundColor: t.border }]} />
          <Text style={[styles.dividerText, { color: t.textMuted }]}>ou</Text>
          <View style={[styles.dividerLine, { backgroundColor: t.border }]} />
        </View>
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() =>
            props.onError(
              "Connexion Google non configurée. Ajoutez GOOGLE_CLIENT_ID côté serveur ou EXPO_PUBLIC_GOOGLE_CLIENT_ID."
            )
          }
          style={[
            styles.button,
            { borderColor: t.border, backgroundColor: t.cardAltBg, opacity: 0.75 },
          ]}
        >
          <View style={styles.googleBadge}>
            <Text style={styles.googleBadgeText}>G</Text>
          </View>
          <Text style={[styles.buttonLabel, { color: t.textSecondary }]}>
            Continuer avec Google
          </Text>
        </TouchableOpacity>
      </View>
    );
  }

  const configKey = `${props.webClientId || ""}|${props.iosClientId || ""}|${props.androidClientId || ""}`;

  if (hasNativePlatformId) {
    return <NativeGoogleButton key={`native:${configKey}`} {...props} />;
  }

  return <IdTokenGoogleButton key={`id:${configKey}`} {...props} />;
}

const styles = StyleSheet.create({
  wrapper: {
    marginTop: 14,
  },
  dividerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 12,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerText: {
    fontSize: 12,
    fontWeight: "600",
  },
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  googleBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    alignItems: "center",
    justifyContent: "center",
  },
  googleBadgeText: {
    fontSize: 13,
    fontWeight: "800",
    color: "#4285F4",
  },
  buttonLabel: {
    fontSize: 14,
    fontWeight: "700",
  },
});
