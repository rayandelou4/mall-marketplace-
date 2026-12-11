import React, { useCallback, useEffect, useState } from "react";
import {
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useRoute, type RouteProp } from "@react-navigation/native";
import {
  createAdminCategory,
  deleteAdminCategory,
  fetchAdminAuditLogs,
  fetchAdminCategories,
  fetchAdminOrders,
  fetchAdminProducts,
  fetchAdminSettings,
  fetchAdminUsers,
  fetchAuthorizedDocumentPreview,
  moderateAdminOrder,
  moderateAdminProduct,
  revokeAdminUserSessions,
  updateAdminSettings,
  updateAdminUserRole,
} from "../api/admin";
import {
  decideProductReport,
  fetchDisputes,
  fetchMessageReports,
  fetchProductReports,
  reviewDispute,
  reviewMessageReport,
  toggleAccountSuspension,
} from "../api/moderation";
import { fetchAdminVerificationRequests, reviewVerificationRequest } from "../api/seller";
import { AdminReasonModal } from "../components/AdminReasonModal";
import {
  ChipSelector,
  EmptyState,
  ErrorBanner,
  LoadingState,
  PrimaryButton,
  SectionHeader,
  StatusBadge,
} from "../components/FormControls";
import { useAuth } from "../context/AuthContext";
import { formatPrice } from "../lib/format";
import type { RootStackParamList } from "../navigation/types";
import { useTheme } from "../theme/ThemeContext";
import type {
  AdminAuditLog,
  AdminCategoryRecord,
  AdminOrderRecord,
  AdminProductRecord,
  AdminUserRecord,
  Dispute,
  MessageReport,
  PlatformSettings,
  ProductReport,
  VerificationRequest,
} from "../types";

type ModTab =
  | "reports"
  | "disputes"
  | "messages"
  | "verifications"
  | "products"
  | "users"
  | "orders"
  | "governance";

interface ModalConfig {
  visible: boolean;
  title: string;
  subtitle?: string;
  confirmLabel?: string;
  danger?: boolean;
  requireReason?: boolean;
  defaultReason?: string;
  onConfirm: (reason: string) => Promise<void>;
}

interface DocPreviewState {
  visible: boolean;
  title: string;
  contentType: string;
  dataUri: string | null;
  byteLength: number;
}

const ORDER_STATUS_LABELS: Record<string, string> = {
  pending: "En attente",
  paid: "Payée",
  shipped: "Expédiée",
  delivered: "Livrée",
  cancelled: "Annulée",
  disputed: "En litige",
  refunded: "Remboursée",
};

export function AdminModerationScreen() {
  const { t } = useTheme();
  const { user } = useAuth();
  const route = useRoute<RouteProp<RootStackParamList, "AdminModeration">>();
  const initialTab = route.params?.initialTab || "reports";

  const [tab, setTab] = useState<ModTab>(initialTab);
  const [reports, setReports] = useState<ProductReport[]>([]);
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const [msgReports, setMsgReports] = useState<MessageReport[]>([]);
  const [verifs, setVerifs] = useState<VerificationRequest[]>([]);
  const [products, setProducts] = useState<AdminProductRecord[]>([]);
  const [users, setUsers] = useState<AdminUserRecord[]>([]);
  const [orders, setOrders] = useState<AdminOrderRecord[]>([]);
  const [categories, setCategories] = useState<AdminCategoryRecord[]>([]);
  const [settings, setSettings] = useState<PlatformSettings>({
    commission_rate_percent: 5,
    auto_approve_listings: true,
    negotiation_floor_percent: 60,
    negotiation_max_offers_per_day: 15,
    loyalty_max_redemption_percent: 20,
    maintenance_banner: "",
  });
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);

  const [userSearch, setUserSearch] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [orderSearch, setOrderSearch] = useState("");
  const [auditSearch, setAuditSearch] = useState("");
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryType, setNewCategoryType] = useState<"product" | "service">("product");

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [modalCfg, setModalCfg] = useState<ModalConfig>({
    visible: false,
    title: "",
    onConfirm: async () => {},
  });
  const [docPreview, setDocPreview] = useState<DocPreviewState>({
    visible: false,
    title: "",
    contentType: "",
    dataUri: null,
    byteLength: 0,
  });

  useEffect(() => {
    if (route.params?.initialTab) {
      setTab(route.params.initialTab);
    }
  }, [route.params?.initialTab]);

  const loadAll = useCallback(async () => {
    setError(null);
    try {
      const [rep, disp, mRep, ver, prods, usrs, ords, cats, cfg, logs] = await Promise.all([
        fetchProductReports(),
        fetchDisputes(),
        fetchMessageReports(),
        fetchAdminVerificationRequests(),
        fetchAdminProducts({ search: productSearch }),
        fetchAdminUsers({ search: userSearch }),
        fetchAdminOrders({ search: orderSearch }),
        fetchAdminCategories(),
        fetchAdminSettings(),
        fetchAdminAuditLogs({ search: auditSearch, limit: 80 }),
      ]);
      setReports(rep);
      setDisputes(disp);
      setMsgReports(mRep);
      setVerifs(ver);
      setProducts(prods);
      setUsers(usrs);
      setOrders(ords);
      setCategories(cats);
      setSettings(cfg);
      setAuditLogs(logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Accès réservé aux administrateurs.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [productSearch, userSearch, orderSearch, auditSearch]);

  useEffect(() => {
    if (user?.is_staff) {
      loadAll();
    } else {
      setLoading(false);
    }
  }, [loadAll, user?.is_staff]);

  if (!user?.is_staff) {
    return (
      <View style={[styles.guardWrap, { backgroundColor: t.pageBg }]}>
        <ErrorBanner message="Accès restreint : privilèges administrateur requis." />
      </View>
    );
  }

  function closeModal() {
    setModalCfg((prev) => ({ ...prev, visible: false }));
  }

  function promptAction(cfg: Omit<ModalConfig, "visible">) {
    setModalCfg({ ...cfg, visible: true });
  }

  async function runBusy(fn: () => Promise<void>, successMessage: string) {
    setActionBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
      setNotice(successMessage);
      closeModal();
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action refusée.");
    } finally {
      setActionBusy(false);
    }
  }

  async function openKycDocument(documentId: string, label: string) {
    setActionBusy(true);
    setError(null);
    try {
      const preview = await fetchAuthorizedDocumentPreview(documentId);
      setDocPreview({
        visible: true,
        title: label,
        contentType: preview.contentType,
        dataUri: preview.dataUri,
        byteLength: preview.byteLength,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible d'ouvrir le justificatif.");
    } finally {
      setActionBusy(false);
    }
  }

  return (
    <View style={{ flex: 1, backgroundColor: t.pageBg }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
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
          eyebrow="Administration"
          title="Centre de modération & opérations"
        />

        <ChipSelector
          value={tab}
          onChange={(val) => {
            setTab(val);
            setError(null);
            setNotice(null);
          }}
          options={[
            { value: "reports", label: `Signalements (${reports.length})` },
            { value: "disputes", label: `Litiges (${disputes.length})` },
            { value: "messages", label: `Messages (${msgReports.length})` },
            { value: "verifications", label: `KYC (${verifs.length})` },
            { value: "products", label: `Annonces (${products.length})` },
            { value: "users", label: `Utilisateurs (${users.length})` },
            { value: "orders", label: `Commandes (${orders.length})` },
            { value: "governance", label: "Règles & Audit" },
          ]}
        />

        <ErrorBanner message={error} />
        {notice ? (
          <View style={[styles.noticeBanner, { backgroundColor: t.successBg, borderColor: t.success }]}>
            <Text style={{ color: t.success, fontSize: 13, fontWeight: "700" }}>{notice}</Text>
          </View>
        ) : null}

        {loading ? <LoadingState /> : null}

        {!loading && tab === "reports" ? (
          <View style={{ marginTop: 12 }}>
            {reports.length === 0 ? (
              <EmptyState title="Aucun signalement d'annonce" />
            ) : (
              reports.map((r) => (
                <View key={r.id} style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.cardHeading, { color: t.textPrimary }]}>{r.product_id}</Text>
                    <StatusBadge
                      label={r.status_display || r.status}
                      tone={r.status === "valid" ? "success" : r.status === "rejected" ? "danger" : "warning"}
                    />
                  </View>
                  <Text style={{ color: t.textSecondary, fontSize: 13, marginTop: 4 }}>
                    Motif : {r.reason} · par @{r.reporter_username}
                  </Text>
                  <Text style={{ color: t.textMuted, fontSize: 12, marginTop: 2 }}>
                    Vendeur : @{r.seller_username} {r.seller_is_suspended ? "(suspendu)" : ""}
                  </Text>
                  {r.description ? (
                    <Text style={{ color: t.textMuted, fontSize: 12, marginTop: 4 }}>{r.description}</Text>
                  ) : null}
                  <View style={styles.actions}>
                    <PrimaryButton
                      title="Valider & Suspendre"
                      variant="danger"
                      small
                      disabled={actionBusy}
                      onPress={() =>
                        promptAction({
                          title: "Valider le signalement",
                          subtitle: "L'annonce sera immédiatement suspendue.",
                          confirmLabel: "Suspendre l'annonce",
                          danger: true,
                          defaultReason: "Signalement confirmé par la modération",
                          onConfirm: (reason) =>
                            runBusy(
                              () => decideProductReport(r.id, "valid", reason).then(() => undefined),
                              "Signalement validé et annonce suspendue."
                            ),
                        })
                      }
                    />
                    <PrimaryButton
                      title="Rejeter"
                      variant="outline"
                      small
                      disabled={actionBusy}
                      onPress={() =>
                        runBusy(
                          () => decideProductReport(r.id, "reject", "Signalement non fondé").then(() => undefined),
                          "Signalement rejeté."
                        )
                      }
                    />
                    {r.seller ? (
                      <PrimaryButton
                        title={r.seller_is_suspended ? "Réactiver vendeur" : "Suspendre vendeur"}
                        variant={r.seller_is_suspended ? "secondary" : "danger"}
                        small
                        disabled={actionBusy}
                        onPress={() =>
                          promptAction({
                            title: r.seller_is_suspended
                              ? `Réactiver @${r.seller_username}`
                              : `Suspendre @${r.seller_username}`,
                            confirmLabel: r.seller_is_suspended ? "Réactiver" : "Suspendre",
                            danger: !r.seller_is_suspended,
                            requireReason: !r.seller_is_suspended,
                            defaultReason: r.seller_is_suspended ? "Compte réactivé après contrôle" : "",
                            onConfirm: (reason) =>
                              runBusy(
                                () =>
                                  toggleAccountSuspension(r.seller!, !r.seller_is_suspended, reason).then(
                                    () => undefined
                                  ),
                                `Statut du compte @${r.seller_username} mis à jour.`
                              ),
                          })
                        }
                      />
                    ) : null}
                  </View>
                </View>
              ))
            )}
          </View>
        ) : null}

        {!loading && tab === "disputes" ? (
          <View style={{ marginTop: 12 }}>
            {disputes.length === 0 ? (
              <EmptyState title="Aucun litige" />
            ) : (
              disputes.map((d) => (
                <View key={d.id} style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.cardHeading, { color: t.textPrimary }]}>
                      #{d.order.slice(0, 8)} · @{d.raised_by_username} vs @{d.seller_username}
                    </Text>
                    <StatusBadge label={d.status} tone={d.status === "resolved" ? "success" : "accent"} />
                  </View>
                  <Text style={{ color: t.textSecondary, fontSize: 13, marginTop: 4 }}>{d.description}</Text>
                  <View style={styles.actions}>
                    <PrimaryButton
                      title="Résoudre + Rembourser"
                      small
                      disabled={actionBusy}
                      onPress={() =>
                        promptAction({
                          title: `Rembourser & résoudre #${d.order.slice(0, 8)}`,
                          subtitle: "La commande passera en statut remboursée.",
                          confirmLabel: "Rembourser intégralement",
                          danger: true,
                          defaultReason: "Remboursement intégral accordé à l'acheteur après examen.",
                          onConfirm: (reason) =>
                            runBusy(
                              () =>
                                reviewDispute(d.id, {
                                  status: "resolved",
                                  resolution: reason,
                                  refund_action: "full",
                                }).then(() => undefined),
                              "Litige résolu avec remboursement intégral."
                            ),
                        })
                      }
                    />
                    <PrimaryButton
                      title="Résoudre"
                      variant="secondary"
                      small
                      disabled={actionBusy}
                      onPress={() =>
                        promptAction({
                          title: `Clore le litige #${d.order.slice(0, 8)}`,
                          confirmLabel: "Enregistrer la résolution",
                          defaultReason: "Litige clôturé après arbitrage entre les parties.",
                          onConfirm: (reason) =>
                            runBusy(
                              () =>
                                reviewDispute(d.id, {
                                  status: "resolved",
                                  resolution: reason,
                                  refund_action: "none",
                                }).then(() => undefined),
                              "Litige marqué comme résolu."
                            ),
                        })
                      }
                    />
                    <PrimaryButton
                      title="Rejeter"
                      variant="outline"
                      small
                      disabled={actionBusy}
                      onPress={() =>
                        promptAction({
                          title: `Rejeter le litige #${d.order.slice(0, 8)}`,
                          confirmLabel: "Rejeter le litige",
                          danger: true,
                          defaultReason: "Preuves insuffisantes pour valider la réclamation.",
                          onConfirm: (reason) =>
                            runBusy(
                              () =>
                                reviewDispute(d.id, {
                                  status: "rejected",
                                  resolution: reason,
                                }).then(() => undefined),
                              "Litige rejeté."
                            ),
                        })
                      }
                    />
                  </View>
                </View>
              ))
            )}
          </View>
        ) : null}

        {!loading && tab === "messages" ? (
          <View style={{ marginTop: 12 }}>
            {msgReports.length === 0 ? (
              <EmptyState title="Aucun signalement de message" />
            ) : (
              msgReports.map((m) => (
                <View key={m.id} style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.cardHeading, { color: t.textPrimary }]}>
                      @{m.reported_username}
                    </Text>
                    <StatusBadge label={m.status} tone="warning" />
                  </View>
                  <Text style={{ color: t.textSecondary, fontSize: 13, marginTop: 4 }}>
                    « {m.message_data?.content || m.description} »
                  </Text>
                  <View style={styles.actions}>
                    <PrimaryButton
                      title="Masquer message"
                      variant="danger"
                      small
                      disabled={actionBusy}
                      onPress={() =>
                        promptAction({
                          title: "Valider & masquer ce message",
                          subtitle: "Le message sera retiré de la conversation pour tous les participants.",
                          confirmLabel: "Masquer le message",
                          danger: true,
                          defaultReason: "Message non conforme masqué par la modération",
                          onConfirm: (reason) =>
                            runBusy(
                              () =>
                                reviewMessageReport(m.id, {
                                  status: "valid",
                                  review_notes: reason,
                                  delete_message: true,
                                }).then(() => undefined),
                              "Message masqué et signalement traité."
                            ),
                        })
                      }
                    />
                    <PrimaryButton
                      title="Rejeter"
                      variant="outline"
                      small
                      disabled={actionBusy}
                      onPress={() =>
                        runBusy(
                          () =>
                            reviewMessageReport(m.id, {
                              status: "rejected",
                              review_notes: "Aucune infraction constatée",
                            }).then(() => undefined),
                          "Signalement de message rejeté."
                        )
                      }
                    />
                    {m.reported_user_id ? (
                      <PrimaryButton
                        title={m.reported_user_is_suspended ? "Réactiver compte" : "Suspendre compte"}
                        variant={m.reported_user_is_suspended ? "secondary" : "danger"}
                        small
                        disabled={actionBusy}
                        onPress={() =>
                          promptAction({
                            title: m.reported_user_is_suspended
                              ? `Réactiver @${m.reported_username}`
                              : `Suspendre @${m.reported_username}`,
                            confirmLabel: m.reported_user_is_suspended ? "Réactiver" : "Suspendre",
                            danger: !m.reported_user_is_suspended,
                            requireReason: !m.reported_user_is_suspended,
                            onConfirm: (reason) =>
                              runBusy(
                                () =>
                                  toggleAccountSuspension(
                                    m.reported_user_id!,
                                    !m.reported_user_is_suspended,
                                    reason
                                  ).then(() => undefined),
                                "Statut du compte mis à jour."
                              ),
                          })
                        }
                      />
                    ) : null}
                  </View>
                </View>
              ))
            )}
          </View>
        ) : null}

        {!loading && tab === "verifications" ? (
          <View style={{ marginTop: 12 }}>
            {verifs.length === 0 ? (
              <EmptyState title="Aucune demande KYC" />
            ) : (
              verifs.map((v) => (
                <View key={v.id} style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.cardHeading, { color: t.textPrimary }]}>
                      {v.user_display_name} · {v.target_level_display}
                    </Text>
                    <StatusBadge
                      label={v.status}
                      tone={v.status === "approved" ? "success" : v.status === "rejected" ? "danger" : "accent"}
                    />
                  </View>
                  <Text style={{ color: t.textSecondary, fontSize: 12, marginTop: 4 }}>
                    {v.verification_type_display} · {v.documents?.length || 0} justificatif(s)
                  </Text>
                  {v.documents && v.documents.length > 0 ? (
                    <View style={[styles.actions, { marginTop: 8 }]}>
                      {v.documents.map((doc) => (
                        <PrimaryButton
                          key={doc.id}
                          title={`Justificatif (${doc.document_type})`}
                          icon="document-outline"
                          variant="outline"
                          small
                          disabled={actionBusy}
                          onPress={() =>
                            openKycDocument(doc.id, `${v.user_display_name || ""} · ${doc.document_type}`)
                          }
                        />
                      ))}
                    </View>
                  ) : null}
                  {["pending", "under_review", "needs_more_info"].includes(v.status) ? (
                    <View style={styles.actions}>
                      <PrimaryButton
                        title="Approuver"
                        small
                        disabled={actionBusy}
                        onPress={() =>
                          runBusy(
                            () => reviewVerificationRequest(v.id, { decision: "approve" }).then(() => undefined),
                            "Certification vendeur approuvée."
                          )
                        }
                      />
                      <PrimaryButton
                        title="Complément"
                        variant="secondary"
                        small
                        disabled={actionBusy}
                        onPress={() =>
                          promptAction({
                            title: "Demander un complément KYC",
                            confirmLabel: "Envoyer la demande",
                            defaultReason: "Merci de transmettre une pièce plus lisible.",
                            onConfirm: (reason) =>
                              runBusy(
                                () =>
                                  reviewVerificationRequest(v.id, {
                                    decision: "request_more_info",
                                    seller_message: reason,
                                  }).then(() => undefined),
                                "Demande de complément envoyée au vendeur."
                              ),
                          })
                        }
                      />
                      <PrimaryButton
                        title="Refuser"
                        variant="danger"
                        small
                        disabled={actionBusy}
                        onPress={() =>
                          promptAction({
                            title: "Refuser la certification",
                            confirmLabel: "Confirmer le refus",
                            danger: true,
                            onConfirm: (reason) =>
                              runBusy(
                                () =>
                                  reviewVerificationRequest(v.id, {
                                    decision: "reject",
                                    rejection_reason: reason,
                                  }).then(() => undefined),
                                "Demande de vérification refusée."
                              ),
                          })
                        }
                      />
                    </View>
                  ) : null}
                </View>
              ))
            )}
          </View>
        ) : null}

        {!loading && tab === "products" ? (
          <View style={{ marginTop: 12 }}>
            <TextInput
              value={productSearch}
              onChangeText={setProductSearch}
              placeholder="Rechercher annonce, ville ou @vendeur…"
              placeholderTextColor={t.textMuted}
              style={[styles.searchInput, { backgroundColor: t.inputBg, borderColor: t.borderStrong, color: t.textPrimary }]}
            />
            {products.length === 0 ? (
              <EmptyState title="Aucune annonce trouvée" />
            ) : (
              products.map((p) => (
                <View key={p.id} style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.cardHeading, { color: t.textPrimary }]}>{p.title}</Text>
                    <StatusBadge
                      label={p.is_suspended ? "Suspendue" : p.moderation_status || "approved"}
                      tone={p.is_suspended ? "danger" : p.moderation_status === "pending" ? "warning" : "success"}
                    />
                  </View>
                  <Text style={{ color: t.textSecondary, fontSize: 12, marginTop: 3 }}>
                    @{p.seller_username} · {formatPrice(p.price, p.currency)} · {p.city}
                  </Text>
                  <View style={styles.actions}>
                    {(p.is_suspended || p.moderation_status !== "approved") ? (
                      <PrimaryButton
                        title={p.is_suspended ? "Rétablir" : "Approuver"}
                        small
                        disabled={actionBusy}
                        onPress={() =>
                          runBusy(
                            () =>
                              moderateAdminProduct(p.id, {
                                action: p.is_suspended ? "unsuspend" : "approve",
                                reason: "Annonce validée par l'administration",
                              }).then(() => undefined),
                            `Annonce « ${p.title} » rétablie.`
                          )
                        }
                      />
                    ) : null}
                    {!p.is_suspended ? (
                      <PrimaryButton
                        title="Suspendre"
                        variant="danger"
                        small
                        disabled={actionBusy}
                        onPress={() =>
                          promptAction({
                            title: `Suspendre « ${p.title} »`,
                            confirmLabel: "Suspendre",
                            danger: true,
                            onConfirm: (reason) =>
                              runBusy(
                                () =>
                                  moderateAdminProduct(p.id, { action: "suspend", reason }).then(
                                    () => undefined
                                  ),
                                `Annonce « ${p.title} » suspendue.`
                              ),
                          })
                        }
                      />
                    ) : null}
                  </View>
                </View>
              ))
            )}
          </View>
        ) : null}

        {!loading && tab === "users" ? (
          <View style={{ marginTop: 12 }}>
            <TextInput
              value={userSearch}
              onChangeText={setUserSearch}
              placeholder="Rechercher @pseudo, e-mail, boutique…"
              placeholderTextColor={t.textMuted}
              style={[styles.searchInput, { backgroundColor: t.inputBg, borderColor: t.borderStrong, color: t.textPrimary }]}
            />
            {users.length === 0 ? (
              <EmptyState title="Aucun utilisateur trouvé" />
            ) : (
              users.map((u) => {
                const isSelf = String(u.id) === String(user.id);
                return (
                  <View key={u.id} style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
                    <View style={styles.rowBetween}>
                      <Text style={[styles.cardHeading, { color: t.textPrimary }]}>
                        @{u.username} {isSelf ? "(vous)" : ""}
                      </Text>
                      <StatusBadge
                        label={u.is_suspended ? "Suspendu" : u.is_staff ? "Admin" : "Actif"}
                        tone={u.is_suspended ? "danger" : u.is_staff ? "accent" : "success"}
                      />
                    </View>
                    <Text style={{ color: t.textSecondary, fontSize: 12, marginTop: 3 }}>
                      {u.email} · {u.listings_count} ann. · {u.orders_count} cmd
                    </Text>
                    <View style={styles.actions}>
                      <PrimaryButton
                        title="Déconnecter sessions"
                        variant="outline"
                        small
                        disabled={actionBusy}
                        onPress={() =>
                          promptAction({
                            title: `Révoquer les sessions de @${u.username}`,
                            subtitle: "Déconnexion immédiate de tous les appareils.",
                            confirmLabel: "Déconnecter",
                            danger: true,
                            requireReason: false,
                            defaultReason: "Déconnexion préventive de sécurité",
                            onConfirm: (reason) =>
                              runBusy(
                                () => revokeAdminUserSessions(u.id, reason).then(() => undefined),
                                `Sessions révoquées pour @${u.username}.`
                              ),
                          })
                        }
                      />
                      {!isSelf ? (
                        <PrimaryButton
                          title={u.is_staff ? "Retirer admin" : "Nommer admin"}
                          variant="secondary"
                          small
                          disabled={actionBusy}
                          onPress={() =>
                            promptAction({
                              title: u.is_staff
                                ? `Retirer les droits admin à @${u.username}`
                                : `Nommer @${u.username} administrateur`,
                              confirmLabel: u.is_staff ? "Retirer" : "Promouvoir",
                              danger: u.is_staff,
                              onConfirm: (reason) =>
                                runBusy(
                                  () =>
                                    updateAdminUserRole(u.id, {
                                      is_staff: !u.is_staff,
                                      reason,
                                    }).then(() => undefined),
                                  `Rôle mis à jour pour @${u.username}.`
                                ),
                            })
                          }
                        />
                      ) : null}
                      {!isSelf && !u.is_staff ? (
                        <PrimaryButton
                          title={u.is_suspended ? "Réactiver" : "Suspendre"}
                          variant={u.is_suspended ? "secondary" : "danger"}
                          small
                          disabled={actionBusy}
                          onPress={() =>
                            promptAction({
                              title: u.is_suspended
                                ? `Réactiver @${u.username}`
                                : `Suspendre @${u.username}`,
                              confirmLabel: u.is_suspended ? "Réactiver" : "Suspendre",
                              danger: !u.is_suspended,
                              requireReason: !u.is_suspended,
                              onConfirm: (reason) =>
                                runBusy(
                                  () =>
                                    toggleAccountSuspension(u.id, !u.is_suspended, reason).then(
                                      () => undefined
                                    ),
                                  `Compte @${u.username} mis à jour.`
                                ),
                            })
                          }
                        />
                      ) : null}
                    </View>
                  </View>
                );
              })
            )}
          </View>
        ) : null}

        {!loading && tab === "orders" ? (
          <View style={{ marginTop: 12 }}>
            <TextInput
              value={orderSearch}
              onChangeText={setOrderSearch}
              placeholder="Rechercher n° commande, acheteur ou vendeur…"
              placeholderTextColor={t.textMuted}
              style={[styles.searchInput, { backgroundColor: t.inputBg, borderColor: t.borderStrong, color: t.textPrimary }]}
            />
            {orders.length === 0 ? (
              <EmptyState title="Aucune commande trouvée" />
            ) : (
              orders.map((o) => (
                <View key={o.id} style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.cardHeading, { color: t.textPrimary }]}>
                      #{o.id.slice(0, 8)} · @{o.buyer_username || "acheteur"}
                    </Text>
                    <StatusBadge
                      label={ORDER_STATUS_LABELS[o.status] || o.status}
                      tone={
                        ["cancelled", "refunded", "disputed"].includes(o.status)
                          ? "danger"
                          : o.status === "delivered"
                          ? "success"
                          : "warning"
                      }
                    />
                  </View>
                  <Text style={{ color: t.textSecondary, fontSize: 13, marginTop: 3, fontVariant: ["tabular-nums"] }}>
                    Total : {formatPrice(o.total_amount, o.currency)} · {o.items.length} article(s)
                  </Text>
                  <View style={styles.actions}>
                    {o.status === "pending" ? (
                      <PrimaryButton
                        title="Marquer payée"
                        variant="outline"
                        small
                        disabled={actionBusy}
                        onPress={() =>
                          runBusy(
                            () => moderateAdminOrder(o.id, { action: "mark_paid" }).then(() => undefined),
                            `Commande #${o.id.slice(0, 8)} marquée payée.`
                          )
                        }
                      />
                    ) : null}
                    {["pending", "paid", "shipped", "disputed"].includes(o.status) ? (
                      <PrimaryButton
                        title="Clore livrée"
                        variant="secondary"
                        small
                        disabled={actionBusy}
                        onPress={() =>
                          runBusy(
                            () =>
                              moderateAdminOrder(o.id, { action: "mark_delivered" }).then(() => undefined),
                            `Commande #${o.id.slice(0, 8)} clôturée livrée.`
                          )
                        }
                      />
                    ) : null}
                    {!["cancelled", "refunded"].includes(o.status) ? (
                      <PrimaryButton
                        title="Rembourser"
                        variant="danger"
                        small
                        disabled={actionBusy}
                        onPress={() =>
                          promptAction({
                            title: `Rembourser #${o.id.slice(0, 8)}`,
                            subtitle: "Restaure les stocks et notifie acheteur et vendeur.",
                            confirmLabel: "Rembourser",
                            danger: true,
                            onConfirm: (reason) =>
                              runBusy(
                                () =>
                                  moderateAdminOrder(o.id, { action: "refund", reason }).then(
                                    () => undefined
                                  ),
                                `Commande #${o.id.slice(0, 8)} remboursée.`
                              ),
                          })
                        }
                      />
                    ) : null}
                  </View>
                </View>
              ))
            )}
          </View>
        ) : null}

        {!loading && tab === "governance" ? (
          <View style={{ marginTop: 12, gap: 14 }}>
            <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
              <Text style={[styles.sectionSubTitle, { color: t.textPrimary }]}>
                Règles commerciales & sécurité
              </Text>
              <View style={styles.govGrid}>
                <View style={styles.govField}>
                  <Text style={[styles.govLabel, { color: t.textMuted }]}>Commission (%)</Text>
                  <TextInput
                    keyboardType="numeric"
                    value={String(settings.commission_rate_percent)}
                    onChangeText={(v) =>
                      setSettings((s) => ({ ...s, commission_rate_percent: Number(v) || 0 }))
                    }
                    style={[styles.searchInput, { backgroundColor: t.inputBg, borderColor: t.borderStrong, color: t.textPrimary, marginBottom: 0 }]}
                  />
                </View>
                <View style={styles.govField}>
                  <Text style={[styles.govLabel, { color: t.textMuted }]}>Plancher négo (%)</Text>
                  <TextInput
                    keyboardType="numeric"
                    value={String(settings.negotiation_floor_percent)}
                    onChangeText={(v) =>
                      setSettings((s) => ({ ...s, negotiation_floor_percent: Number(v) || 30 }))
                    }
                    style={[styles.searchInput, { backgroundColor: t.inputBg, borderColor: t.borderStrong, color: t.textPrimary, marginBottom: 0 }]}
                  />
                </View>
              </View>
              <View style={styles.switchRow}>
                <Text style={{ color: t.textPrimary, fontSize: 13, flex: 1 }}>
                  Publication automatique des nouvelles annonces
                </Text>
                <Switch
                  value={settings.auto_approve_listings}
                  onValueChange={(val) => setSettings((s) => ({ ...s, auto_approve_listings: val }))}
                  trackColor={{ true: t.accent, false: t.borderStrong }}
                />
              </View>
              <PrimaryButton
                title="Enregistrer les paramètres"
                loading={actionBusy}
                onPress={() =>
                  runBusy(
                    () => updateAdminSettings(settings).then(() => undefined),
                    "Paramètres plateforme enregistrés."
                  )
                }
              />
            </View>

            <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
              <Text style={[styles.sectionSubTitle, { color: t.textPrimary }]}>
                Catégories ({categories.length})
              </Text>
              <View style={{ flexDirection: "row", gap: 8, marginBottom: 10 }}>
                <TextInput
                  value={newCategoryName}
                  onChangeText={setNewCategoryName}
                  placeholder="Nouvelle catégorie…"
                  placeholderTextColor={t.textMuted}
                  style={[styles.searchInput, { flex: 1, backgroundColor: t.inputBg, borderColor: t.borderStrong, color: t.textPrimary, marginBottom: 0 }]}
                />
                <TouchableOpacity
                  onPress={() =>
                    setNewCategoryType((curr) => (curr === "product" ? "service" : "product"))
                  }
                  style={[styles.typeToggle, { borderColor: t.borderStrong, backgroundColor: t.cardAltBg }]}
                >
                  <Text style={{ color: t.textPrimary, fontSize: 12, fontWeight: "700" }}>
                    {newCategoryType === "product" ? "Produit" : "Service"}
                  </Text>
                </TouchableOpacity>
              </View>
              <PrimaryButton
                title="Ajouter la catégorie"
                small
                disabled={actionBusy || newCategoryName.trim().length < 2}
                onPress={() =>
                  runBusy(async () => {
                    await createAdminCategory({
                      name: newCategoryName.trim(),
                      category_type: newCategoryType,
                    });
                    setNewCategoryName("");
                  }, "Catégorie ajoutée.")
                }
              />
              <View style={{ marginTop: 10 }}>
                {categories.map((c) => (
                  <View
                    key={c.id}
                    style={[styles.catRow, { borderBottomColor: t.border }]}
                  >
                    <Text style={{ color: t.textPrimary, fontSize: 13, fontWeight: "600" }}>
                      {c.name} ({c.product_count ?? 0})
                    </Text>
                    {(c.product_count ?? 0) === 0 ? (
                      <TouchableOpacity
                        disabled={actionBusy}
                        onPress={() =>
                          runBusy(
                            () => deleteAdminCategory(c.id),
                            `Catégorie « ${c.name} » supprimée.`
                          )
                        }
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Text style={{ color: t.danger, fontSize: 12, fontWeight: "700" }}>
                          Supprimer
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                ))}
              </View>
            </View>

            <View style={[styles.card, { backgroundColor: t.cardBg, borderColor: t.border }]}>
              <Text style={[styles.sectionSubTitle, { color: t.textPrimary }]}>
                Journal d'audit sécurité
              </Text>
              <TextInput
                value={auditSearch}
                onChangeText={setAuditSearch}
                placeholder="Filtrer @admin, action, cible…"
                placeholderTextColor={t.textMuted}
                style={[styles.searchInput, { backgroundColor: t.inputBg, borderColor: t.borderStrong, color: t.textPrimary }]}
              />
              {auditLogs.length === 0 ? (
                <Text style={{ color: t.textMuted, fontSize: 13 }}>Aucune entrée d'audit.</Text>
              ) : (
                auditLogs.slice(0, 25).map((log) => (
                  <View
                    key={log.id}
                    style={{
                      paddingVertical: 8,
                      borderBottomWidth: StyleSheet.hairlineWidth,
                      borderBottomColor: t.border,
                    }}
                  >
                    <Text style={{ color: t.textPrimary, fontSize: 12, fontWeight: "800" }}>
                      @{log.actor_username} · {log.action}
                    </Text>
                    <Text style={{ color: t.textSecondary, fontSize: 12 }}>
                      {log.target_label || log.target_id}
                    </Text>
                    {log.reason ? (
                      <Text style={{ color: t.textMuted, fontSize: 11 }}>{log.reason}</Text>
                    ) : null}
                  </View>
                ))
              )}
            </View>
          </View>
        ) : null}
      </ScrollView>

      <AdminReasonModal
        visible={modalCfg.visible}
        title={modalCfg.title}
        subtitle={modalCfg.subtitle}
        confirmLabel={modalCfg.confirmLabel}
        danger={modalCfg.danger}
        requireReason={modalCfg.requireReason}
        defaultReason={modalCfg.defaultReason}
        busy={actionBusy}
        onCancel={closeModal}
        onConfirm={(reason) => modalCfg.onConfirm(reason)}
      />

      <Modal
        visible={docPreview.visible}
        transparent
        animationType="fade"
        onRequestClose={() => setDocPreview((p) => ({ ...p, visible: false }))}
      >
        <View style={[styles.previewBackdrop, { backgroundColor: t.overlayBg }]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setDocPreview((p) => ({ ...p, visible: false }))}
          />
          <View style={[styles.previewBox, { backgroundColor: t.cardBg, borderColor: t.border }]}>
            <Text style={[styles.cardHeading, { color: t.textPrimary }]}>{docPreview.title}</Text>
            <Text style={{ color: t.textMuted, fontSize: 12, marginTop: 4 }}>
              {docPreview.contentType} · {Math.max(1, Math.round(docPreview.byteLength / 1024))} Ko
            </Text>
            {docPreview.dataUri ? (
              <Image
                source={{ uri: docPreview.dataUri }}
                resizeMode="contain"
                style={styles.previewImage}
              />
            ) : (
              <Text style={{ color: t.textSecondary, fontSize: 13, marginVertical: 20 }}>
                Justificatif authentifié reçu ({docPreview.contentType}).
              </Text>
            )}
            <PrimaryButton
              title="Fermer"
              onPress={() => setDocPreview((p) => ({ ...p, visible: false }))}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  guardWrap: { flex: 1, padding: 16, justifyContent: "center" },
  card: { padding: 14, borderRadius: 14, borderWidth: 1, marginBottom: 12 },
  cardHeading: { fontSize: 14, fontWeight: "800", flex: 1 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  noticeBanner: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 10,
    marginBottom: 4,
  },
  searchInput: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 14,
    marginBottom: 12,
  },
  sectionSubTitle: { fontSize: 15, fontWeight: "800", marginBottom: 10 },
  govGrid: { flexDirection: "row", gap: 10, marginBottom: 10 },
  govField: { flex: 1 },
  govLabel: { fontSize: 12, fontWeight: "600", marginBottom: 4 },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginVertical: 10,
  },
  typeToggle: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  catRow: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  previewBackdrop: { flex: 1, justifyContent: "center", padding: 20 },
  previewBox: { borderRadius: 16, borderWidth: 1, padding: 16 },
  previewImage: { width: "100%", height: 280, marginVertical: 14, borderRadius: 10 },
});
