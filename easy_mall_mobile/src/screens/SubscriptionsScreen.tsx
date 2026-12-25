import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import {
  fetchMobileSubscriptionPlans,
  fetchMySubscription,
  restoreStoreSubscriptions,
  verifyStorePurchase,
  type MySubscriptionSummary,
  type PlansCatalogResponse,
  type SubscriptionAddon,
  type SubscriptionPlan,
} from "../api/subscriptions";
import {
  fetchStoreProductPrices,
  getNativeStoreChannel,
  getStoreDisplayName,
  startNativePurchase,
  triggerNativeRestorePurchases,
  type StoreProductPrice,
} from "../services/iapService";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../theme/ThemeContext";
import type { RootStackParamList } from "../navigation/types";

const STATUS_LABELS: Record<string, string> = {
  pending: "En attente",
  succeeded: "Réussi",
  failed: "Échoué",
  expired: "Expiré",
  refunded: "Remboursé",
  active: "Actif",
  grace: "Délai de grâce",
  cancelled: "Résilié",
};

export function SubscriptionsScreen() {
  const { t, theme } = useTheme();
  const { isAuthenticated } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const isIOS = Platform.OS === "ios";
  const storeName = getStoreDisplayName();
  const nativeChannel = getNativeStoreChannel();

  const [catalog, setCatalog] = useState<PlansCatalogResponse | null>(null);
  const [me, setMe] = useState<MySubscriptionSummary | null>(null);
  const [storePrices, setStorePrices] = useState<Record<string, StoreProductPrice>>({});
  const [cycle, setCycle] = useState<"monthly" | "quarterly">("monthly");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: "success" | "error" | "info"; text: string } | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const cat = await fetchMobileSubscriptionPlans();
      setCatalog(cat);

      const productIds: string[] = [];
      for (const p of cat.plans) {
        if (isIOS) {
          if (p.apple_product_id_monthly) productIds.push(p.apple_product_id_monthly);
          if (p.apple_product_id_quarterly) productIds.push(p.apple_product_id_quarterly);
        } else {
          if (p.google_product_id_monthly) productIds.push(p.google_product_id_monthly);
          if (p.google_product_id_quarterly) productIds.push(p.google_product_id_quarterly);
        }
      }
      for (const a of cat.addons) {
        const pid = isIOS ? a.apple_product_id : a.google_product_id;
        if (pid) productIds.push(pid);
      }
      const prices = await fetchStoreProductPrices(productIds);
      setStorePrices(prices);

      if (isAuthenticated) {
        const sub = await fetchMySubscription();
        setMe(sub);
      } else {
        setMe(null);
      }
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Impossible de charger les abonnements.",
      });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isAuthenticated, isIOS]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const nativeChannelReady = Boolean(
    catalog?.channels?.find((c) => c.code === nativeChannel && c.is_enabled && c.configured)
  );
  const simulationReady = Boolean(
    catalog?.simulation_allowed &&
      catalog?.channels?.find((c) => c.code === "simulation" && c.is_enabled && c.configured)
  );

  function getProductIdForPlan(plan: SubscriptionPlan): string {
    if (isIOS) {
      return cycle === "quarterly" ? plan.apple_product_id_quarterly : plan.apple_product_id_monthly;
    }
    return cycle === "quarterly" ? plan.google_product_id_quarterly : plan.google_product_id_monthly;
  }

  function getProductIdForAddon(addon: SubscriptionAddon): string {
    return isIOS ? addon.apple_product_id : addon.google_product_id;
  }

  async function handleSubscribePlan(plan: SubscriptionPlan) {
    if (!isAuthenticated) {
      navigation.navigate("Auth", { initialTab: "login" });
      return;
    }
    setFeedback(null);
    setBusyCode(plan.code);
    try {
      const productId = getProductIdForPlan(plan);
      if (nativeChannelReady) {
        const purchase = await startNativePurchase(productId);
        if (!purchase.ok) {
          setFeedback({ type: "info", text: purchase.errorMessage || "Paiement bientôt disponible." });
          return;
        }
        const res = await verifyStorePurchase({
          channel: nativeChannel,
          item_type: "plan",
          item_code: plan.code,
          billing_cycle: cycle,
          product_id: productId,
          purchase_token: purchase.purchaseToken,
          signed_transaction: purchase.signedTransaction,
        });
        setMe(res.summary);
        setFeedback({ type: "success", text: `Abonnement ${plan.name} activé sur votre compte Mall.` });
        return;
      }

      if (simulationReady) {
        const res = await verifyStorePurchase({
          channel: "simulation",
          item_type: "plan",
          item_code: plan.code,
          billing_cycle: cycle,
          product_id: productId || `sim_${plan.code}_${cycle}`,
        });
        setMe(res.summary);
        setFeedback({ type: "success", text: `Test validé : ${plan.name} actif sur votre compte.` });
        return;
      }

      setFeedback({ type: "info", text: "Paiement bientôt disponible." });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Achat impossible pour le moment.",
      });
    } finally {
      setBusyCode(null);
    }
  }

  async function handleBuyAddon(addon: SubscriptionAddon) {
    if (!isAuthenticated) {
      navigation.navigate("Auth", { initialTab: "login" });
      return;
    }
    setFeedback(null);
    setBusyCode(addon.code);
    try {
      const productId = getProductIdForAddon(addon);
      if (nativeChannelReady) {
        const purchase = await startNativePurchase(productId);
        if (!purchase.ok) {
          setFeedback({ type: "info", text: purchase.errorMessage || "Paiement bientôt disponible." });
          return;
        }
        const res = await verifyStorePurchase({
          channel: nativeChannel,
          item_type: "addon",
          item_code: addon.code,
          billing_cycle: "one_time",
          product_id: productId,
          purchase_token: purchase.purchaseToken,
          signed_transaction: purchase.signedTransaction,
        });
        setMe(res.summary);
        setFeedback({ type: "success", text: `Option ${addon.name} ajoutée à votre compte.` });
        return;
      }

      if (simulationReady) {
        const res = await verifyStorePurchase({
          channel: "simulation",
          item_type: "addon",
          item_code: addon.code,
          billing_cycle: "one_time",
          product_id: productId || `sim_${addon.code}`,
        });
        setMe(res.summary);
        setFeedback({ type: "success", text: `Option test ${addon.name} ajoutée.` });
        return;
      }

      setFeedback({ type: "info", text: "Paiement bientôt disponible." });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Achat impossible pour le moment.",
      });
    } finally {
      setBusyCode(null);
    }
  }

  async function handleRestorePurchases() {
    if (!isAuthenticated) {
      navigation.navigate("Auth", { initialTab: "login" });
      return;
    }
    setFeedback(null);
    setBusyCode("restore");
    try {
      await triggerNativeRestorePurchases();
      const res = await restoreStoreSubscriptions();
      setMe(res.summary);
      setFeedback({ type: res.restored ? "success" : "info", text: res.detail });
    } catch (err) {
      setFeedback({
        type: "error",
        text: err instanceof Error ? err.message : "Restauration impossible pour le moment.",
      });
    } finally {
      setBusyCode(null);
    }
  }

  const currentPlanCode = me?.effective_plan?.code || "free";
  const isDark = theme === "dark";

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: t.pageBg }]}>
        <ActivityIndicator size="large" color={t.accent} />
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.pageBg }}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            loadAll();
          }}
          tintColor={t.accent}
        />
      }
    >
      {/* Header card */}
      <View
        style={[
          styles.hero,
          {
            backgroundColor: isDark ? "#1E293B" : "#1D4ED8",
            borderColor: isDark ? "#334155" : "#2563EB",
          },
        ]}
      >
        <View style={styles.heroBadgeRow}>
          <Ionicons name="diamond" size={15} color="#FCD34D" />
          <Text style={styles.heroEyebrow}>ABONNEMENTS MALL</Text>
        </View>
        <Text style={styles.heroTitle}>Développez votre activité sur Mall</Text>
        <Text style={styles.heroSub}>
          Votre formule est liée à votre compte Mall et synchronisée automatiquement sur tous vos appareils. Paiement sécurisé via {storeName}.
        </Text>
      </View>

      {feedback ? (
        <View
          style={[
            styles.feedbackBox,
            {
              backgroundColor:
                feedback.type === "success"
                  ? isDark
                    ? "rgba(16,185,129,0.16)"
                    : "#ECFDF5"
                  : feedback.type === "error"
                    ? isDark
                      ? "rgba(244,63,94,0.16)"
                      : "#FFF1F2"
                    : t.accentSoft,
              borderColor:
                feedback.type === "success"
                  ? "#10B981"
                  : feedback.type === "error"
                    ? "#F43F5E"
                    : t.accent,
            },
          ]}
        >
          <Text
            style={{
              color:
                feedback.type === "success"
                  ? isDark
                    ? "#6EE7B7"
                    : "#047857"
                  : feedback.type === "error"
                    ? isDark
                      ? "#FDA4AF"
                      : "#BE123C"
                    : t.textPrimary,
              fontSize: 13,
              fontWeight: "600",
            }}
          >
            {feedback.text}
          </Text>
        </View>
      ) : null}

      {/* Current Plan & Remaining Quotas */}
      {isAuthenticated && me ? (
        <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
          <Text style={[styles.sectionEyebrow, { color: t.textMuted }]}>FORMULE ACTUELLE</Text>
          <View style={styles.currentHeader}>
            <Text style={[styles.currentPlanName, { color: t.textPrimary }]}>{me.effective_plan.name}</Text>
            {me.subscription ? (
              <View style={[styles.statusPill, { backgroundColor: t.accentSoft }]}>
                <Text style={{ color: t.accent, fontSize: 11, fontWeight: "700" }}>
                  {STATUS_LABELS[me.subscription.status] || me.subscription.status}
                </Text>
              </View>
            ) : null}
          </View>
          {me.subscription ? (
            <Text style={[styles.metaText, { color: t.textMuted }]}>
              Valable jusqu'au {me.subscription.current_period_end?.slice(0, 10)}
              {me.subscription.status === "grace" && me.subscription.grace_period_end
                ? ` · Grâce jusqu'au ${me.subscription.grace_period_end.slice(0, 10)}`
                : ""}
            </Text>
          ) : (
            <Text style={[styles.metaText, { color: t.textMuted }]}>Formule Particulier sans limite de durée.</Text>
          )}

          <View style={styles.quotaGrid}>
            <QuotaItem
              label="Annonces actives"
              value={
                me.quotas.active_listings_limit === -1
                  ? `${me.quotas.active_listings_used} / Illimité`
                  : `${me.quotas.active_listings_used} / ${me.quotas.active_listings_limit}`
              }
              t={t}
            />
            <QuotaItem label="Photos / annonce" value={`Max ${me.quotas.photos_per_listing_limit}`} t={t} />
            <QuotaItem
              label="Recherches photo"
              value={
                me.quotas.visual_searches_limit === -1
                  ? `${me.quotas.visual_searches_used} / Illimité`
                  : `${me.quotas.visual_searches_used} / ${me.quotas.visual_searches_limit}`
              }
              t={t}
            />
            <QuotaItem
              label="Boosts inclus"
              value={`${me.quotas.boosts_used} / ${me.quotas.boosts_included_limit}`}
              t={t}
            />
          </View>
        </View>
      ) : null}

      {/* Billing Cycle Toggle */}
      <View style={[styles.cycleWrap, { backgroundColor: t.cardBg, borderColor: t.border }]}>
        {(["monthly", "quarterly"] as const).map((opt) => {
          const active = cycle === opt;
          return (
            <TouchableOpacity
              key={opt}
              onPress={() => setCycle(opt)}
              style={[styles.cycleBtn, active && { backgroundColor: t.accent }]}
            >
              <Text style={{ color: active ? "#FFFFFF" : t.textSecondary, fontSize: 13, fontWeight: "700" }}>
                {opt === "monthly" ? "Mensuel (1 mois)" : "Trimestriel (3 mois)"}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Comparative Plan Cards */}
      {(catalog?.plans || []).map((plan) => {
        const isCurrent = currentPlanCode === plan.code;
        const isPremium = plan.code === "premium";
        const isPlus = plan.code === "plus";
        const productId = getProductIdForPlan(plan);
        const storePrice = storePrices[productId]?.localizedPrice;
        const priceLabel =
          plan.code === "free"
            ? "Gratuit"
            : storePrice
              ? `${storePrice} / ${cycle === "quarterly" ? "3 mois" : "mois"}`
              : "Paiement bientôt disponible";

        return (
          <View
            key={plan.code}
            style={[
              styles.card,
              {
                backgroundColor: t.cardBg,
                borderColor: isPremium ? "#F59E0B" : isPlus ? t.accent : t.border,
                borderWidth: isPremium || isPlus ? 1.5 : 1,
              },
            ]}
          >
            <View style={styles.planTopRow}>
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.planSubtitle,
                    { color: isPremium ? "#F59E0B" : isPlus ? t.accent : t.textMuted },
                  ]}
                >
                  {plan.subtitle}
                </Text>
                <Text style={[styles.planName, { color: t.textPrimary }]}>{plan.name}</Text>
              </View>
              {isCurrent ? (
                <View style={[styles.statusPill, { backgroundColor: "rgba(16,185,129,0.16)" }]}>
                  <Text style={{ color: "#10B981", fontSize: 11, fontWeight: "800" }}>Actuelle</Text>
                </View>
              ) : null}
            </View>

            <Text style={[styles.planTagline, { color: t.textMuted }]}>{plan.tagline}</Text>
            <Text style={[styles.planPrice, { color: t.textPrimary }]}>{priceLabel}</Text>

            <View style={styles.highlightsWrap}>
              {(plan.highlights || []).map((h, i) => (
                <View key={i} style={styles.highlightRow}>
                  <Ionicons name="checkmark-circle" size={16} color="#10B981" />
                  <Text style={[styles.highlightText, { color: t.textSecondary }]}>{h}</Text>
                </View>
              ))}
            </View>

            {plan.code === "free" ? (
              <View style={[styles.btnDisabled, { borderColor: t.border }]}>
                <Text style={{ color: t.textMuted, fontSize: 13, fontWeight: "700" }}>
                  {isCurrent ? "Formule active" : "Incluse par défaut"}
                </Text>
              </View>
            ) : !nativeChannelReady && !simulationReady ? (
              <View style={[styles.btnDisabled, { borderColor: t.border }]}>
                <Text style={{ color: t.textMuted, fontSize: 13, fontWeight: "700" }}>
                  Paiement bientôt disponible
                </Text>
              </View>
            ) : (
              <TouchableOpacity
                disabled={busyCode === plan.code}
                onPress={() => handleSubscribePlan(plan)}
                style={[
                  styles.btnPrimary,
                  { backgroundColor: isPremium ? "#D97706" : t.accent, opacity: busyCode === plan.code ? 0.7 : 1 },
                ]}
              >
                {busyCode === plan.code ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.btnPrimaryText}>
                    {isCurrent ? `Renouveler via ${storeName}` : `Choisir ${plan.name}`}
                  </Text>
                )}
              </TouchableOpacity>
            )}
          </View>
        );
      })}

      {/* Consumable Boosts / Add-ons */}
      {(catalog?.addons || []).length > 0 ? (
        <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
          <Text style={[styles.sectionEyebrow, { color: t.textMuted }]}>OPTIONS À L'UNITÉ</Text>
          <Text style={[styles.sectionTitle, { color: t.textPrimary }]}>Boosts d'annonces</Text>
          {(catalog?.addons || []).map((addon) => {
            const pid = getProductIdForAddon(addon);
            const localized = storePrices[pid]?.localizedPrice;
            return (
              <View key={addon.code} style={[styles.addonRow, { borderTopColor: t.border }]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[styles.addonName, { color: t.textPrimary }]}>{addon.name}</Text>
                  <Text style={[styles.metaText, { color: t.textMuted }]}>{addon.description}</Text>
                </View>
                <TouchableOpacity
                  disabled={(!nativeChannelReady && !simulationReady) || busyCode === addon.code}
                  onPress={() => handleBuyAddon(addon)}
                  style={[
                    styles.addonBtn,
                    {
                      backgroundColor: nativeChannelReady || simulationReady ? t.accent : t.cardAltBg,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: nativeChannelReady || simulationReady ? "#FFFFFF" : t.textMuted,
                      fontSize: 12,
                      fontWeight: "700",
                    }}
                  >
                    {localized || (nativeChannelReady || simulationReady ? "Activer" : "Bientôt")}
                  </Text>
                </TouchableOpacity>
              </View>
            );
          })}
        </View>
      ) : null}

      {/* Mandatory iOS Restore Purchases Button */}
      {isIOS ? (
        <TouchableOpacity
          onPress={handleRestorePurchases}
          disabled={busyCode === "restore"}
          style={[styles.restoreBtn, { borderColor: t.accent, backgroundColor: t.cardBg }]}
        >
          {busyCode === "restore" ? (
            <ActivityIndicator size="small" color={t.accent} />
          ) : (
            <Ionicons name="refresh-circle-outline" size={18} color={t.accent} />
          )}
          <Text style={{ color: t.accent, fontSize: 14, fontWeight: "700" }}>Restaurer les achats</Text>
        </TouchableOpacity>
      ) : null}

      {/* Subscription History */}
      {isAuthenticated && me && me.transactions.length > 0 ? (
        <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
          <Text style={[styles.sectionEyebrow, { color: t.textMuted }]}>HISTORIQUE</Text>
          {me.transactions.slice(0, 10).map((tx) => (
            <View key={tx.id} style={[styles.txRow, { borderTopColor: t.border }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.addonName, { color: t.textPrimary }]}>{tx.item_name}</Text>
                <Text style={[styles.metaText, { color: t.textMuted }]}>
                  {tx.created_at?.slice(0, 10)} · {tx.channel}
                </Text>
              </View>
              <Text style={{ color: t.accent, fontSize: 12, fontWeight: "700" }}>
                {STATUS_LABELS[tx.status] || tx.status}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      {/* Mandatory Store Terms & Cancellation Notice */}
      <View style={[styles.legalBox, { backgroundColor: t.cardBg, borderColor: t.border }]}>
        <Text style={[styles.legalText, { color: t.textMuted }]}>
          Abonnements gérés et renouvelés automatiquement via {storeName} sauf résiliation au moins 24 h avant la fin de la période en cours dans les réglages de votre compte {storeName}. Les boosts à l'unité sont des achats consommables. Les boosts mensuels inclus ne sont pas reportables.
        </Text>
        <View style={styles.legalLinks}>
          <TouchableOpacity onPress={() => navigation.navigate("HelpAndTerms", { tab: "terms" })}>
            <Text style={[styles.legalLink, { color: t.accent }]}>Conditions d'utilisation</Text>
          </TouchableOpacity>
          <Text style={{ color: t.textMuted }}>·</Text>
          <TouchableOpacity onPress={() => navigation.navigate("HelpAndTerms", { tab: "terms" })}>
            <Text style={[styles.legalLink, { color: t.accent }]}>Confidentialité</Text>
          </TouchableOpacity>
          <Text style={{ color: t.textMuted }}>·</Text>
          <TouchableOpacity onPress={() => navigation.navigate("HelpAndTerms", { tab: "help" })}>
            <Text style={[styles.legalLink, { color: t.accent }]}>Aide</Text>
          </TouchableOpacity>
        </View>
      </View>
    </ScrollView>
  );
}

function QuotaItem({ label, value, t }: { label: string; value: string; t: any }) {
  return (
    <View style={[styles.quotaItem, { backgroundColor: t.cardAltBg, borderColor: t.border }]}>
      <Text style={{ color: t.textMuted, fontSize: 11 }}>{label}</Text>
      <Text style={{ color: t.textPrimary, fontSize: 14, fontWeight: "800", marginTop: 2 }}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  content: { padding: 16, paddingBottom: 40, gap: 14 },
  hero: { borderRadius: 20, borderWidth: 1, padding: 18, gap: 6 },
  heroBadgeRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  heroEyebrow: { color: "#FDE68A", fontSize: 11, fontWeight: "800", letterSpacing: 0.8 },
  heroTitle: { color: "#FFFFFF", fontSize: 22, fontWeight: "900", lineHeight: 28 },
  heroSub: { color: "rgba(255,255,255,0.9)", fontSize: 13, lineHeight: 19 },
  feedbackBox: { borderRadius: 12, borderWidth: 1, padding: 12 },
  card: { borderRadius: 18, borderWidth: 1, padding: 16, gap: 10 },
  sectionEyebrow: { fontSize: 10, fontWeight: "800", letterSpacing: 0.8 },
  sectionTitle: { fontSize: 16, fontWeight: "800" },
  currentHeader: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  currentPlanName: { fontSize: 20, fontWeight: "900" },
  statusPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  metaText: { fontSize: 12, lineHeight: 17 },
  quotaGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  quotaItem: { width: "48%", borderRadius: 12, borderWidth: 1, padding: 10 },
  cycleWrap: { flexDirection: "row", borderRadius: 14, borderWidth: 1, padding: 4, gap: 4 },
  cycleBtn: { flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: 10 },
  planTopRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 8 },
  planSubtitle: { fontSize: 11, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.6 },
  planName: { fontSize: 21, fontWeight: "900", marginTop: 2 },
  planTagline: { fontSize: 13, lineHeight: 18 },
  planPrice: { fontSize: 20, fontWeight: "900", marginTop: 2 },
  highlightsWrap: { gap: 7, marginTop: 4 },
  highlightRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  highlightText: { flex: 1, fontSize: 13, lineHeight: 18 },
  btnPrimary: { marginTop: 6, borderRadius: 12, paddingVertical: 13, alignItems: "center" },
  btnPrimaryText: { color: "#FFFFFF", fontSize: 14, fontWeight: "800" },
  btnDisabled: { marginTop: 6, borderRadius: 12, borderWidth: 1, paddingVertical: 12, alignItems: "center" },
  addonRow: { borderTopWidth: 1, paddingTop: 10, flexDirection: "row", alignItems: "center", gap: 10 },
  addonName: { fontSize: 14, fontWeight: "700" },
  addonBtn: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
  restoreBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderWidth: 1.5,
    borderRadius: 14,
    paddingVertical: 13,
  },
  txRow: { borderTopWidth: 1, paddingTop: 10, flexDirection: "row", alignItems: "center", gap: 10 },
  legalBox: { borderRadius: 16, borderWidth: 1, padding: 14, gap: 10 },
  legalText: { fontSize: 11, lineHeight: 16 },
  legalLinks: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  legalLink: { fontSize: 12, fontWeight: "700", textDecorationLine: "underline" },
});
