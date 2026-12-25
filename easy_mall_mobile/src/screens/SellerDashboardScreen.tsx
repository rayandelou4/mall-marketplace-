import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import * as DocumentPicker from "expo-document-picker";
import { Ionicons } from "@expo/vector-icons";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { deleteProduct, fetchMyProducts, fetchStockHistory } from "../api/catalog";
import { activateBoostOnListing } from "../api/subscriptions";
import {
  createDeliveryOption,
  createPickupLocation,
  deleteDeliveryOption,
  deletePickupLocation,
  fetchCountries,
  fetchDeliveryOptions,
  fetchPickupLocations,
  saveMySellerLocation,
} from "../api/localization";
import { fetchMySales, hideSale, markSaleShipped } from "../api/orders";
import { createPromotion, deletePromotion, fetchMyPromotions } from "../api/promotions";
import {
  createVerificationRequest,
  fetchSellerAnalytics,
  fetchVerificationLevels,
  fetchVerificationStatus,
  submitVerificationRequest,
  uploadVerificationDocument,
} from "../api/seller";
import {
  ChipSelector,
  EmptyState,
  ErrorBanner,
  InputField,
  LoadingState,
  PrimaryButton,
  SectionHeader,
  StatusBadge,
} from "../components/FormControls";
import { formatDateTime, formatPrice } from "../lib/format";
import { useTheme } from "../theme/ThemeContext";
import type { RootStackParamList } from "../navigation/types";
import type {
  DeliveryOption,
  OrderItem,
  PickupLocation,
  Product,
  Promotion,
  SellerAnalytics,
  StockMovement,
  VerificationLevel,
  VerificationStatus,
} from "../types";

type DashTab = "overview" | "listings" | "sales" | "verification" | "localization" | "promotions";

export function SellerDashboardScreen() {
  const { t } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, "SellerDashboard">>();

  const [tab, setTab] = useState<DashTab>(
    (route.params?.initialSection as DashTab) || "listings"
  );
  const [period, setPeriod] = useState<"daily" | "weekly" | "monthly" | "yearly">("weekly");
  const [analytics, setAnalytics] = useState<SellerAnalytics | null>(null);
  const [listings, setListings] = useState<Product[]>([]);
  const [sales, setSales] = useState<OrderItem[]>([]);
  const [verifStatus, setVerifStatus] = useState<VerificationStatus | null>(null);
  const [verifLevels, setVerifLevels] = useState<VerificationLevel[]>([]);
  const [deliveryOpts, setDeliveryOpts] = useState<DeliveryOption[]>([]);
  const [pickupLocs, setPickupLocs] = useState<PickupLocation[]>([]);
  const [promotions, setPromotions] = useState<Promotion[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [stockModalItems, setStockModalItems] = useState<StockMovement[] | null>(null);

  // Forms inside tabs
  const [locCity, setLocCity] = useState("Kinshasa");
  const [locNote, setLocNote] = useState("");
  const [pickupName, setPickupName] = useState("");
  const [delivFees, setDelivFees] = useState("5");
  const [promoName, setPromoName] = useState("");
  const [promoValue, setPromoValue] = useState("10");

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const [ana, myProd, mySal, vStat, vLvl, dOpts, pLocs, promos] = await Promise.all([
        fetchSellerAnalytics(period),
        fetchMyProducts(),
        fetchMySales(),
        fetchVerificationStatus(),
        fetchVerificationLevels(),
        fetchDeliveryOptions(),
        fetchPickupLocations(),
        fetchMyPromotions(),
      ]);
      setAnalytics(ana);
      setListings(myProd);
      setSales(mySal);
      setVerifStatus(vStat);
      setVerifLevels(vLvl.levels || []);
      setDeliveryOpts(dOpts);
      setPickupLocs(pLocs);
      setPromotions(promos);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chargement impossible.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [period]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleOpenStockHistory(productId: string) {
    try {
      const hist = await fetchStockHistory(productId);
      setStockModalItems(hist);
    } catch {
      Alert.alert("Erreur", "Historique indisponible.");
    }
  }

  async function handleStartVerification(type: "identity" | "business_registration") {
    try {
      const req = await createVerificationRequest({
        verification_type: type,
        target_level: type === "identity" ? "level_2" : "level_3",
        description: `Demande ${type} depuis l'app mobile`,
      });
      const picked = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
      if (!picked.canceled && picked.assets[0]) {
        const asset = picked.assets[0];
        const fd = new FormData();
        fd.append("document_type", type);
        fd.append("file", {
          uri: asset.uri,
          name: asset.name || "justificatif.pdf",
          type: asset.mimeType || "application/octet-stream",
        } as unknown as Blob);
        await uploadVerificationDocument(req.id, fd);
      }
      await submitVerificationRequest(req.id);
      Alert.alert("Demande soumise", "Votre dossier est en attente d'examen.");
      loadAll();
    } catch (err) {
      Alert.alert("Erreur", err instanceof Error ? err.message : "Soumission impossible.");
    }
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: t.pageBg }}
      contentContainerStyle={{ padding: 16, paddingBottom: 36 }}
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
      <SectionHeader
        eyebrow="Espace vendeur"
        title="Tableau de bord"
        actionLabel="+ Annonce"
        onAction={() => navigation.navigate("ListingForm")}
      />

      <ChipSelector
        value={tab}
        onChange={setTab}
        options={[
          { value: "listings", label: `Annonces (${listings.length})` },
          { value: "sales", label: `Ventes (${sales.length})` },
          { value: "overview", label: "Analytique" },
          { value: "verification", label: "Vérification" },
          { value: "localization", label: "Livraison" },
          { value: "promotions", label: "Promotions" },
        ]}
      />

      <ErrorBanner message={error} />

      {loading ? (
        <LoadingState />
      ) : null}

      {/* TAB: OVERVIEW */}
      {!loading && tab === "overview" && analytics ? (
        <View style={{ marginTop: 14 }}>
          <ChipSelector
            value={period}
            onChange={setPeriod}
            options={[
              { value: "daily", label: "Jour" },
              { value: "weekly", label: "Semaine" },
              { value: "monthly", label: "Mois" },
              { value: "yearly", label: "Année" },
            ]}
          />

          <View style={styles.kpiGrid}>
            <View style={[styles.kpiCard, { backgroundColor: t.cardBg, borderColor: t.border }]}>
              <Text style={{ color: t.textMuted, fontSize: 12 }}>Annonces publiées</Text>
              <Text style={[styles.kpiVal, { color: t.textPrimary }]}>
                {analytics.products.published} / {analytics.products.total}
              </Text>
            </View>
            <View style={[styles.kpiCard, { backgroundColor: t.cardBg, borderColor: t.border }]}>
              <Text style={{ color: t.textMuted, fontSize: 12 }}>Vues totales</Text>
              <Text style={[styles.kpiVal, { color: t.accent }]}>{analytics.products.views}</Text>
            </View>
            <View style={[styles.kpiCard, { backgroundColor: t.cardBg, borderColor: t.border }]}>
              <Text style={{ color: t.textMuted, fontSize: 12 }}>Commandes livrées</Text>
              <Text style={[styles.kpiVal, { color: t.success }]}>{analytics.sales.orders}</Text>
            </View>
            <View style={[styles.kpiCard, { backgroundColor: t.cardBg, borderColor: t.border }]}>
              <Text style={{ color: t.textMuted, fontSize: 12 }}>En attente</Text>
              <Text style={[styles.kpiVal, { color: t.warning }]}>
                {analytics.sales.orders_pending}
              </Text>
            </View>
          </View>

          {analytics.products.low_stock + analytics.products.low_stock_variants > 0 ? (
            <View style={[styles.alertCard, { backgroundColor: t.warningBg, borderColor: t.warning }]}>
              <Text style={{ color: t.warning, fontWeight: "700", fontSize: 13 }}>
                Stock faible sur {analytics.products.low_stock} annonce(s) et{" "}
                {analytics.products.low_stock_variants} variante(s).
              </Text>
            </View>
          ) : null}

          <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
            <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 15, marginBottom: 8 }}>
              Chiffre d'affaires encaissé
            </Text>
            {analytics.sales.revenue_by_currency.length === 0 ? (
              <Text style={{ color: t.textMuted, fontSize: 13 }}>Aucune vente livrée sur la période.</Text>
            ) : (
              analytics.sales.revenue_by_currency.map((r) => (
                <Text key={r.currency} style={{ color: t.accent, fontWeight: "900", fontSize: 18 }}>
                  {formatPrice(r.amount, r.currency)}
                </Text>
              ))
            )}
          </View>

          {analytics.sales.top_viewed.length > 0 ? (
            <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
              <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 15, marginBottom: 8 }}>
                Annonces les plus vues
              </Text>
              {analytics.sales.top_viewed.map((item) => (
                <View key={item.id} style={styles.rowBetween}>
                  <Text style={{ color: t.textSecondary, fontSize: 13, flex: 1 }} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={{ color: t.textPrimary, fontWeight: "700", fontSize: 13 }}>
                    {item.views_count} vues
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* TAB: LISTINGS */}
      {!loading && tab === "listings" ? (
        <View style={{ marginTop: 14 }}>
          {listings.length === 0 ? (
            <EmptyState
              title="Aucune annonce publiée"
              actionLabel="Créer une annonce"
              onAction={() => navigation.navigate("ListingForm")}
            />
          ) : (
            listings.map((p) => (
              <View
                key={p.id}
                style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}
              >
                <View style={styles.rowBetween}>
                  <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 15, flex: 1 }}>
                    {p.title}
                  </Text>
                  <StatusBadge
                    label={p.status || "published"}
                    tone={p.status === "published" ? "success" : "neutral"}
                  />
                </View>
                <Text style={{ color: t.accent, fontWeight: "800", marginTop: 4 }}>
                  {formatPrice(p.price, p.currency)} · Stock : {p.stock_quantity}
                </Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
                  <PrimaryButton
                    title="Modifier"
                    variant="secondary"
                    small
                    onPress={() => navigation.navigate("ListingForm", { productId: p.id })}
                  />
                  <PrimaryButton
                    title="Stock"
                    variant="outline"
                    small
                    onPress={() => handleOpenStockHistory(p.id)}
                  />
                  {p.status === "published" ? (
                    <PrimaryButton
                      title="Booster"
                      variant="primary"
                      small
                      onPress={async () => {
                        try {
                          await activateBoostOnListing(p.id, "24h");
                          Alert.alert("Boost activé", `« ${p.title} » est mis en avant pour 24 h.`);
                        } catch (err) {
                          Alert.alert(
                            "Boost indisponible",
                            err instanceof Error ? err.message : "Consultez les abonnements.",
                            [
                              { text: "Fermer", style: "cancel" },
                              { text: "Voir les formules", onPress: () => navigation.navigate("Subscriptions") },
                            ]
                          );
                        }
                      }}
                    />
                  ) : null}
                  <PrimaryButton
                    title="Supprimer"
                    variant="danger"
                    small
                    onPress={() =>
                      Alert.alert("Supprimer ?", p.title, [
                        { text: "Annuler", style: "cancel" },
                        {
                          text: "Supprimer",
                          style: "destructive",
                          onPress: async () => {
                            await deleteProduct(p.id);
                            setListings((prev) => prev.filter((x) => x.id !== p.id));
                          },
                        },
                      ])
                    }
                  />
                </View>
              </View>
            ))
          )}
        </View>
      ) : null}

      {/* TAB: SALES */}
      {!loading && tab === "sales" ? (
        <View style={{ marginTop: 14 }}>
          {sales.length === 0 ? (
            <EmptyState title="Aucune vente enregistrée" />
          ) : (
            sales.map((s) => (
              <View
                key={s.id}
                style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}
              >
                <View style={styles.rowBetween}>
                  <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 14, flex: 1 }}>
                    {s.product_title} (x{s.quantity})
                  </Text>
                  <StatusBadge label={s.order_status || "pending"} tone="accent" />
                </View>
                <Text style={{ color: t.textMuted, fontSize: 12, marginTop: 4 }}>
                  Acheteur : @{s.buyer_username} · #{s.order_number}
                </Text>
                <Text style={{ color: t.accent, fontWeight: "800", marginTop: 4 }}>
                  {formatPrice(s.subtotal, s.currency)}
                </Text>
                <View style={{ flexDirection: "row", gap: 8, marginTop: 10 }}>
                  {!s.is_shipped && s.order_status === "pending" ? (
                    <PrimaryButton
                      title="Marquer expédiée"
                      small
                      onPress={async () => {
                        const updated = await markSaleShipped(s.id);
                        setSales((prev) => prev.map((x) => (x.id === s.id ? updated : x)));
                      }}
                    />
                  ) : null}
                  {["delivered", "cancelled"].includes(s.order_status || "") ? (
                    <PrimaryButton
                      title="Retirer"
                      variant="outline"
                      small
                      onPress={async () => {
                        await hideSale(s.id);
                        setSales((prev) => prev.filter((x) => x.id !== s.id));
                      }}
                    />
                  ) : null}
                </View>
              </View>
            ))
          )}
        </View>
      ) : null}

      {/* TAB: VERIFICATION */}
      {!loading && tab === "verification" ? (
        <View style={{ marginTop: 14 }}>
          <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
            <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 15, marginBottom: 8 }}>
              Niveaux de confiance vendeur
            </Text>
            {verifLevels.map((lvl) => {
              const unlocked = verifStatus?.certifications?.some(
                (c) => c.level === lvl.level && c.is_active !== false
              );
              return (
                <View key={lvl.level} style={[styles.rowBetween, { paddingVertical: 6 }]}>
                  <Text style={{ color: t.textPrimary, fontSize: 13, fontWeight: "600" }}>
                    {lvl.level.toUpperCase()} · {lvl.title}
                  </Text>
                  <StatusBadge
                    label={unlocked ? "Validé" : "À compléter"}
                    tone={unlocked ? "success" : "neutral"}
                  />
                </View>
              );
            })}

            <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
              <View style={{ flex: 1 }}>
                <PrimaryButton
                  title="Vérifier Identité"
                  small
                  onPress={() => handleStartVerification("identity")}
                />
              </View>
              <View style={{ flex: 1 }}>
                <PrimaryButton
                  title="Badge Pro"
                  variant="secondary"
                  small
                  onPress={() => handleStartVerification("business_registration")}
                />
              </View>
            </View>
          </View>

          {(verifStatus?.requests || []).map((r) => (
            <View
              key={r.id}
              style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}
            >
              <View style={styles.rowBetween}>
                <Text style={{ color: t.textPrimary, fontWeight: "700" }}>
                  {r.verification_type_display || r.verification_type}
                </Text>
                <StatusBadge label={r.status} tone="accent" />
              </View>
              {r.rejection_reason ? (
                <Text style={{ color: t.danger, fontSize: 12, marginTop: 4 }}>
                  Motif : {r.rejection_reason}
                </Text>
              ) : null}
            </View>
          ))}
        </View>
      ) : null}

      {/* TAB: LOCALIZATION & DELIVERY */}
      {!loading && tab === "localization" ? (
        <View style={{ marginTop: 14 }}>
          <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
            <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 15, marginBottom: 8 }}>
              Zone vendeur & Livraison
            </Text>
            <InputField label="Province / Ville" value={locCity} onChangeText={setLocCity} />
            <InputField label="Note publique de remise" value={locNote} onChangeText={setLocNote} />
            <PrimaryButton
              title="Enregistrer ma zone"
              small
              onPress={async () => {
                const countries = await fetchCountries().catch(() => []);
                await saveMySellerLocation({
                  country_id: countries[0]?.id || null,
                  administrative_area_name: locCity.trim(),
                  public_note: locNote.trim(),
                });
                Alert.alert("Enregistré", "Zone vendeur mise à jour.");
              }}
            />
          </View>

          <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
            <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 15, marginBottom: 8 }}>
              Options de livraison ({deliveryOpts.length})
            </Text>
            {deliveryOpts.map((opt) => (
              <View key={opt.id} style={[styles.rowBetween, { paddingVertical: 6 }]}>
                <Text style={{ color: t.textPrimary, fontSize: 13 }}>
                  {opt.mode_display || opt.mode} · {opt.fees} USD ({opt.estimated_delivery_days}j)
                </Text>
                <TouchableOpacity
                  onPress={async () => {
                    await deleteDeliveryOption(opt.id);
                    setDeliveryOpts((prev) => prev.filter((x) => x.id !== opt.id));
                  }}
                >
                  <Ionicons name="trash-outline" size={18} color={t.danger} />
                </TouchableOpacity>
              </View>
            ))}
            <InputField label="Frais livraison domicile (USD)" value={delivFees} onChangeText={setDelivFees} keyboardType="numeric" />
            <PrimaryButton
              title="Ajouter option livraison"
              variant="secondary"
              small
              onPress={async () => {
                const created = await createDeliveryOption({
                  mode: "home_delivery",
                  fees: delivFees,
                  estimated_delivery_days: 2,
                });
                setDeliveryOpts((prev) => [...prev, created]);
              }}
            />
          </View>

          <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
            <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 15, marginBottom: 8 }}>
              Points de retrait ({pickupLocs.length})
            </Text>
            {pickupLocs.map((pl) => (
              <View key={pl.id} style={[styles.rowBetween, { paddingVertical: 6 }]}>
                <Text style={{ color: t.textPrimary, fontSize: 13 }}>{pl.name}</Text>
                <TouchableOpacity
                  onPress={async () => {
                    await deletePickupLocation(pl.id);
                    setPickupLocs((prev) => prev.filter((x) => x.id !== pl.id));
                  }}
                >
                  <Ionicons name="trash-outline" size={18} color={t.danger} />
                </TouchableOpacity>
              </View>
            ))}
            <InputField label="Nouveau point de retrait" value={pickupName} onChangeText={setPickupName} placeholder="Ex. Galerie Gombe" />
            <PrimaryButton
              title="Ajouter point de retrait"
              variant="secondary"
              small
              onPress={async () => {
                if (!pickupName.trim()) return;
                const created = await createPickupLocation({ name: pickupName.trim() });
                setPickupLocs((prev) => [...prev, created]);
                setPickupName("");
              }}
            />
          </View>
        </View>
      ) : null}

      {/* TAB: PROMOTIONS */}
      {!loading && tab === "promotions" ? (
        <View style={{ marginTop: 14 }}>
          <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
            <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 15, marginBottom: 8 }}>
              Créer une promotion
            </Text>
            <InputField label="Nom de l'offre" value={promoName} onChangeText={setPromoName} placeholder="Promo Week-end" />
            <InputField label="Réduction (%)" value={promoValue} onChangeText={setPromoValue} keyboardType="numeric" />
            <PrimaryButton
              title="Activer sur toutes mes annonces"
              small
              onPress={async () => {
                if (!promoName.trim() || listings.length === 0) {
                  Alert.alert("Requis", "Saisissez un nom et ayez au moins une annonce.");
                  return;
                }
                const created = await createPromotion({
                  name: promoName.trim(),
                  discount_type: "percentage",
                  value: promoValue,
                  products: listings.map((p) => p.id),
                });
                setPromotions((prev) => [created, ...prev]);
                setPromoName("");
              }}
            />
          </View>

          {promotions.map((pr) => (
            <View
              key={pr.id}
              style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}
            >
              <View style={styles.rowBetween}>
                <View>
                  <Text style={{ color: t.textPrimary, fontWeight: "800" }}>{pr.name}</Text>
                  <Text style={{ color: t.accent, fontWeight: "700", fontSize: 13 }}>
                    -{pr.value} ({pr.discount_type}) · {pr.products.length} annonce(s)
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={async () => {
                    await deletePromotion(pr.id);
                    setPromotions((prev) => prev.filter((x) => x.id !== pr.id));
                  }}
                >
                  <Ionicons name="trash-outline" size={20} color={t.danger} />
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {/* Stock History Modal */}
      <Modal
        visible={Boolean(stockModalItems)}
        transparent
        animationType="slide"
        onRequestClose={() => setStockModalItems(null)}
      >
        <View style={[styles.backdrop, { backgroundColor: t.overlayBg }]}>
          <View style={[styles.modalSheet, { backgroundColor: t.cardBg }]}>
            <Text style={{ color: t.textPrimary, fontWeight: "800", fontSize: 17, marginBottom: 12 }}>
              Mouvements de stock
            </Text>
            <ScrollView style={{ maxHeight: 340 }}>
              {(stockModalItems || []).map((m) => (
                <View key={m.id} style={[styles.rowBetween, { paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.border }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: t.textPrimary, fontWeight: "700", fontSize: 13 }}>
                      {m.movement_type} {m.variant_label ? `(${m.variant_label})` : ""}
                    </Text>
                    <Text style={{ color: t.textMuted, fontSize: 11 }}>
                      @{m.actor_username} · {formatDateTime(m.created_at)}
                    </Text>
                  </View>
                  <Text style={{ fontWeight: "800", color: m.quantity_delta >= 0 ? t.success : t.danger }}>
                    {m.quantity_delta >= 0 ? `+${m.quantity_delta}` : m.quantity_delta}
                  </Text>
                </View>
              ))}
            </ScrollView>
            <View style={{ marginTop: 12 }}>
              <PrimaryButton title="Fermer" onPress={() => setStockModalItems(null)} />
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  kpiGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    marginTop: 14,
  },
  kpiCard: {
    width: "48.5%",
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: 10,
  },
  kpiVal: { fontSize: 22, fontWeight: "900", marginTop: 4 },
  alertCard: { padding: 12, borderRadius: 12, borderWidth: 1, marginBottom: 12 },
  card: { padding: 14, borderRadius: 16, borderWidth: 1, marginBottom: 12 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  backdrop: { flex: 1, justifyContent: "flex-end" },
  modalSheet: { borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 18 },
});
