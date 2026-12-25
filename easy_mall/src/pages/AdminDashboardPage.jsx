import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import {
  BadgeCheck,
  Crown,
  FolderTree,
  LayoutDashboard,
  Package,
  RefreshCw,
  Settings2,
  ShieldAlert,
  ShoppingBag,
  Users,
} from "lucide-react";
import { SiteHeader } from "../components/layout/SiteHeader";
import { SiteFooter } from "../components/layout/SiteFooter";
import { ErrorBlock, LoadingBlock } from "../components/ui/StatusBlocks";
import { useAuth } from "../features/auth/AuthContext";
import { useTheme } from "../features/theme/ThemeContext";
import {
  decideReport,
  fetchDisputes,
  fetchMessageReports,
  fetchReports,
  moderateAccount,
  reviewDispute,
  reviewMessageReport,
} from "../features/moderation/api";
import {
  downloadVerificationDocument,
  fetchAdminVerificationRequests,
  reviewAdminVerificationRequest,
} from "../features/seller/verificationApi";
import {
  createAdminCategory,
  deleteAdminCategory,
  fetchAdminAuditLogs,
  fetchAdminCategories,
  fetchAdminOrders,
  fetchAdminOverview,
  fetchAdminProducts,
  fetchAdminSettings,
  fetchAdminUsers,
  moderateAdminOrder,
  moderateAdminProduct,
  revokeAdminUserSessions,
  updateAdminSettings,
  updateAdminUserRole,
} from "../features/admin/api";
import { AdminActionModal } from "../features/admin/AdminActionModal";
import { AdminOverviewSection } from "../features/admin/AdminOverviewSection";
import { AdminModerationSection } from "../features/admin/AdminModerationSection";
import {
  AdminCategoriesSection,
  AdminGovernanceSection,
  AdminOrdersSection,
  AdminProductsSection,
  AdminUsersSection,
} from "../features/admin/AdminOperationsSections";
import { AdminSubscriptionsPanel } from "../components/admin/AdminSubscriptionsPanel";
import { cx } from "../styles/theme";

const VALID_SECTIONS = new Set([
  "overview",
  "moderation",
  "verifications",
  "products",
  "users",
  "orders",
  "categories",
  "subscriptions",
  "governance",
]);

export default function AdminDashboardPage({ initialSection = "overview" }) {
  const { t } = useTheme();
  const { user, isAuthenticated, bootstrapping } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const requestedSection = searchParams.get("section");
  const resolvedInitial = VALID_SECTIONS.has(requestedSection)
    ? requestedSection
    : VALID_SECTIONS.has(initialSection)
    ? initialSection
    : "overview";

  const [section, setSection] = useState(resolvedInitial);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [downloadBusy, setDownloadBusy] = useState(null);
  const [bannerError, setBannerError] = useState(null);
  const [bannerSuccess, setBannerSuccess] = useState(null);

  const [overview, setOverview] = useState(null);
  const [reports, setReports] = useState([]);
  const [disputes, setDisputes] = useState([]);
  const [messageReports, setMessageReports] = useState([]);
  const [verificationRequests, setVerificationRequests] = useState([]);
  const [usersList, setUsersList] = useState([]);
  const [productsList, setProductsList] = useState([]);
  const [ordersList, setOrdersList] = useState([]);
  const [categories, setCategories] = useState([]);
  const [settings, setSettings] = useState(null);
  const [auditLogs, setAuditLogs] = useState([]);

  const [userFilters, setUserFilters] = useState({ search: "", role: "all", status: "all" });
  const [productFilters, setProductFilters] = useState({ search: "", moderation: "all", item_type: "all" });
  const [orderFilters, setOrderFilters] = useState({ search: "", status: "all" });
  const [auditFilter, setAuditFilter] = useState({ search: "", target_type: "all" });

  const [modalState, setModalState] = useState({ open: false });

  useEffect(() => {
    if (requestedSection && VALID_SECTIONS.has(requestedSection)) {
      setSection(requestedSection);
    }
  }, [requestedSection]);

  const navigateSection = useCallback(
    (nextSection) => {
      setSection(nextSection);
      setBannerError(null);
      setBannerSuccess(null);
      setSearchParams({ section: nextSection }, { replace: true });
    },
    [setSearchParams]
  );

  const loadCoreData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    setBannerError(null);
    try {
      const [ov, rep, disp, mRep, ver, cats, cfg, logs] = await Promise.all([
        fetchAdminOverview(),
        fetchReports(),
        fetchDisputes(),
        fetchMessageReports(),
        fetchAdminVerificationRequests(),
        fetchAdminCategories(),
        fetchAdminSettings(),
        fetchAdminAuditLogs({ limit: 100 }),
      ]);
      setOverview(ov);
      setReports(rep);
      setDisputes(disp);
      setMessageReports(mRep);
      setVerificationRequests(ver);
      setCategories(cats);
      setSettings(cfg);
      setAuditLogs(logs);
    } catch (err) {
      setBannerError(err.message || "Impossible de charger les données d'administration.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated || !user?.is_staff) return;
    loadCoreData(false);
  }, [isAuthenticated, user?.is_staff, loadCoreData]);

  const loadUsers = useCallback(async () => {
    if (!isAuthenticated || !user?.is_staff) return;
    try {
      const data = await fetchAdminUsers(userFilters);
      setUsersList(data);
    } catch (err) {
      setBannerError(err.message);
    }
  }, [isAuthenticated, user?.is_staff, userFilters]);

  const loadProducts = useCallback(async () => {
    if (!isAuthenticated || !user?.is_staff) return;
    try {
      const data = await fetchAdminProducts(productFilters);
      setProductsList(data);
    } catch (err) {
      setBannerError(err.message);
    }
  }, [isAuthenticated, user?.is_staff, productFilters]);

  const loadOrders = useCallback(async () => {
    if (!isAuthenticated || !user?.is_staff) return;
    try {
      const data = await fetchAdminOrders(orderFilters);
      setOrdersList(data);
    } catch (err) {
      setBannerError(err.message);
    }
  }, [isAuthenticated, user?.is_staff, orderFilters]);

  const loadAuditLogs = useCallback(async () => {
    if (!isAuthenticated || !user?.is_staff) return;
    try {
      const data = await fetchAdminAuditLogs({ ...auditFilter, limit: 120 });
      setAuditLogs(data);
    } catch (err) {
      setBannerError(err.message);
    }
  }, [isAuthenticated, user?.is_staff, auditFilter]);

  useEffect(() => {
    if (isAuthenticated && user?.is_staff) loadUsers();
  }, [isAuthenticated, user?.is_staff, loadUsers]);

  useEffect(() => {
    if (isAuthenticated && user?.is_staff) loadProducts();
  }, [isAuthenticated, user?.is_staff, loadProducts]);

  useEffect(() => {
    if (isAuthenticated && user?.is_staff) loadOrders();
  }, [isAuthenticated, user?.is_staff, loadOrders]);

  useEffect(() => {
    if (isAuthenticated && user?.is_staff) loadAuditLogs();
  }, [isAuthenticated, user?.is_staff, loadAuditLogs]);

  const queueCounts = useMemo(() => {
    const modCount =
      reports.filter((r) => ["new", "under_review"].includes(r.status)).length +
      disputes.filter((d) => ["open", "waiting_seller", "waiting_buyer", "under_review"].includes(d.status)).length +
      messageReports.filter((r) => ["new", "under_review"].includes(r.status)).length;
    const verCount = verificationRequests.filter((r) =>
      ["pending", "under_review", "needs_more_info"].includes(r.status)
    ).length;
    return { modCount, verCount };
  }, [reports, disputes, messageReports, verificationRequests]);

  if (!bootstrapping && (!isAuthenticated || !user?.is_staff)) {
    return <Navigate to="/" replace />;
  }

  async function refreshSummaryAndAudit() {
    const [ov, logs] = await Promise.all([
      fetchAdminOverview().catch(() => overview),
      fetchAdminAuditLogs({ ...auditFilter, limit: 120 }).catch(() => auditLogs),
    ]);
    if (ov) setOverview(ov);
    if (logs) setAuditLogs(logs);
  }

  function openSuspensionModal(accountId, username, isSuspended) {
    setModalState({
      open: true,
      title: isSuspended ? `Réactiver @${username}` : `Suspendre @${username}`,
      description: isSuspended
        ? "Le compte retrouvera l'accès complet à ses annonces et conversations."
        : "La suspension révoque immédiatement tous les jetons d'accès et ferme les connexions WebSocket actives.",
      confirmLabel: isSuspended ? "Réactiver le compte" : "Suspendre immédiatement",
      tone: isSuspended ? "primary" : "danger",
      requireReason: !isSuspended,
      defaultReason: isSuspended ? "Compte vérifié et réactivé" : "",
      onConfirm: async (reason) => {
        setActionBusy(true);
        setBannerError(null);
        try {
          const result = await moderateAccount(accountId, { suspended: !isSuspended, reason });
          const nextState = result.account.is_suspended;
          setReports((items) =>
            items.map((r) => (String(r.seller) === String(accountId) ? { ...r, seller_is_suspended: nextState } : r))
          );
          setDisputes((items) =>
            items.map((d) => ({
              ...d,
              ...(String(d.seller) === String(accountId) ? { seller_is_suspended: nextState } : {}),
              ...(String(d.raised_by) === String(accountId) ? { raised_by_is_suspended: nextState } : {}),
            }))
          );
          setMessageReports((items) =>
            items.map((r) =>
              String(r.reported_user_id) === String(accountId) ? { ...r, reported_user_is_suspended: nextState } : r
            )
          );
          await Promise.all([loadUsers(), refreshSummaryAndAudit()]);
          setModalState({ open: false });
          setBannerSuccess(`Compte @${username} ${nextState ? "suspendu" : "réactivé"}.`);
        } catch (err) {
          setBannerError(err.message);
        } finally {
          setActionBusy(false);
        }
      },
    });
  }

  function openStaffRoleModal(targetUser) {
    const promote = !targetUser.is_staff;
    setModalState({
      open: true,
      title: promote ? `Nommer @${targetUser.username} administrateur` : `Retirer l'accès admin à @${targetUser.username}`,
      description: promote
        ? "Cet utilisateur aura accès au centre d'administration, à la modération et aux justificatifs KYC."
        : "Les droits administrateur seront révoqués immédiatement avec invalidation des sessions actives.",
      confirmLabel: promote ? "Accorder les droits admin" : "Retirer les droits admin",
      tone: promote ? "primary" : "danger",
      requireReason: true,
      onConfirm: async (reason) => {
        setActionBusy(true);
        setBannerError(null);
        try {
          await updateAdminUserRole(targetUser.id, { is_staff: promote, reason });
          await Promise.all([loadUsers(), refreshSummaryAndAudit()]);
          setModalState({ open: false });
          setBannerSuccess(`Rôle mis à jour pour @${targetUser.username}.`);
        } catch (err) {
          setBannerError(err.message);
        } finally {
          setActionBusy(false);
        }
      },
    });
  }

  function openRevokeSessionsModal(targetUser) {
    setModalState({
      open: true,
      title: `Révoquer les sessions de @${targetUser.username}`,
      description: "Déconnecte immédiatement tous les appareils Web, iOS et Android connectés à ce compte.",
      confirmLabel: "Déconnecter partout",
      tone: "danger",
      requireReason: false,
      defaultReason: "Déconnexion préventive de sécurité",
      onConfirm: async (reason) => {
        setActionBusy(true);
        setBannerError(null);
        try {
          const res = await revokeAdminUserSessions(targetUser.id, { reason });
          await refreshSummaryAndAudit();
          setModalState({ open: false });
          setBannerSuccess(res.detail || `Sessions révoquées pour @${targetUser.username}.`);
        } catch (err) {
          setBannerError(err.message);
        } finally {
          setActionBusy(false);
        }
      },
    });
  }

  async function executeProductModeration(product, action, reason) {
    setActionBusy(true);
    setBannerError(null);
    try {
      const updated = await moderateAdminProduct(product.id, { action, reason });
      setProductsList((curr) => curr.map((item) => (item.id === product.id ? { ...item, ...updated } : item)));
      await refreshSummaryAndAudit();
      setBannerSuccess(`Annonce « ${product.title} » mise à jour.`);
    } catch (err) {
      setBannerError(err.message);
    } finally {
      setActionBusy(false);
    }
  }

  function handleModerateProduct(product, action) {
    if (action === "approve" || action === "unsuspend") {
      executeProductModeration(product, action, "Validée par l'équipe de modération");
      return;
    }
    setModalState({
      open: true,
      title: action === "reject" ? `Refuser « ${product.title} »` : `Suspendre « ${product.title} »`,
      description: "Le vendeur recevra une notification avec le motif indiqué ci-dessous.",
      confirmLabel: action === "reject" ? "Refuser l'annonce" : "Suspendre l'annonce",
      tone: "danger",
      requireReason: true,
      onConfirm: async (reason) => {
        await executeProductModeration(product, action, reason);
        setModalState({ open: false });
      },
    });
  }

  async function executeOrderModeration(order, action, reason) {
    setActionBusy(true);
    setBannerError(null);
    try {
      const updated = await moderateAdminOrder(order.id, { action, reason });
      setOrdersList((curr) => curr.map((item) => (item.id === order.id ? { ...item, ...updated } : item)));
      await Promise.all([loadProducts(), refreshSummaryAndAudit()]);
      setBannerSuccess(`Commande #${order.id.slice(0, 8)} mise à jour.`);
    } catch (err) {
      setBannerError(err.message);
    } finally {
      setActionBusy(false);
    }
  }

  function handleModerateOrder(order, action) {
    if (action === "refund" || action === "cancel") {
      setModalState({
        open: true,
        title: action === "refund" ? `Rembourser #${order.id.slice(0, 8)}` : `Annuler #${order.id.slice(0, 8)}`,
        description: "Cette action ajuste les stocks et notifie l'acheteur ainsi que le vendeur.",
        confirmLabel: action === "refund" ? "Confirmer le remboursement" : "Confirmer l'annulation",
        tone: "danger",
        requireReason: true,
        onConfirm: async (reason) => {
          await executeOrderModeration(order, action, reason);
          setModalState({ open: false });
        },
      });
      return;
    }
    executeOrderModeration(order, action, "");
  }

  async function handleReportDecision(reportId, decision, reason) {
    setActionBusy(true);
    setBannerError(null);
    try {
      const updated = await decideReport(reportId, { decision, reason });
      setReports((items) => items.map((item) => (item.id === reportId ? updated : item)));
      await Promise.all([loadProducts(), refreshSummaryAndAudit()]);
      setBannerSuccess("Signalement traité.");
    } catch (err) {
      setBannerError(err.message);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleDisputeReview(disputeId, payload) {
    setActionBusy(true);
    setBannerError(null);
    try {
      const updated = await reviewDispute(disputeId, payload);
      setDisputes((items) => items.map((item) => (item.id === disputeId ? updated : item)));
      await Promise.all([loadOrders(), refreshSummaryAndAudit()]);
      setBannerSuccess("Arbitrage du litige enregistré.");
    } catch (err) {
      setBannerError(err.message);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleMessageReportReview(reportId, payload) {
    setActionBusy(true);
    setBannerError(null);
    try {
      const updated = await reviewMessageReport(reportId, payload);
      setMessageReports((items) => items.map((item) => (item.id === reportId ? updated : item)));
      await refreshSummaryAndAudit();
      setBannerSuccess("Décision de modération enregistrée.");
    } catch (err) {
      setBannerError(err.message);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleVerificationReview(request, decision, message) {
    setActionBusy(true);
    setBannerError(null);
    try {
      const payload = { decision, notes: message };
      if (decision === "reject") payload.rejection_reason = message;
      if (decision === "request_more_info") payload.seller_message = message;
      const updated = await reviewAdminVerificationRequest(request.id, payload);
      setVerificationRequests((items) => items.map((item) => (item.id === request.id ? updated : item)));
      await Promise.all([loadUsers(), refreshSummaryAndAudit()]);
      setBannerSuccess("Décision KYC enregistrée.");
    } catch (err) {
      setBannerError(err.message);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleDocumentDownload(documentItem) {
    setDownloadBusy(documentItem.id);
    setBannerError(null);
    try {
      const file = await downloadVerificationDocument(documentItem.id);
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = `justificatif-${documentItem.id}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setBannerError(err.message);
    } finally {
      setDownloadBusy(null);
    }
  }

  async function handleCreateCategory(payload) {
    setActionBusy(true);
    setBannerError(null);
    try {
      const created = await createAdminCategory(payload);
      setCategories((curr) => [...curr, created]);
      await refreshSummaryAndAudit();
      setBannerSuccess(`Catégorie « ${created.name} » créée.`);
    } catch (err) {
      setBannerError(err.message);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleDeleteCategory(categoryId) {
    setActionBusy(true);
    setBannerError(null);
    try {
      await deleteAdminCategory(categoryId);
      setCategories((curr) => curr.filter((c) => c.id !== categoryId));
      await refreshSummaryAndAudit();
      setBannerSuccess("Catégorie supprimée.");
    } catch (err) {
      setBannerError(err.message);
    } finally {
      setActionBusy(false);
    }
  }

  async function handleSaveSettings(payload) {
    setActionBusy(true);
    setBannerError(null);
    try {
      const updated = await updateAdminSettings(payload);
      setSettings(updated);
      await refreshSummaryAndAudit();
      setBannerSuccess("Règles plateforme mises à jour.");
    } catch (err) {
      setBannerError(err.message);
    } finally {
      setActionBusy(false);
    }
  }

  const navItems = [
    { id: "overview", label: "Vue d'ensemble", icon: LayoutDashboard },
    { id: "moderation", label: "Modération & Litiges", icon: ShieldAlert, count: queueCounts.modCount },
    { id: "verifications", label: "Vérifications KYC", icon: BadgeCheck, count: queueCounts.verCount },
    { id: "products", label: "Annonces", icon: Package },
    { id: "users", label: "Utilisateurs", icon: Users },
    { id: "orders", label: "Commandes", icon: ShoppingBag },
    { id: "categories", label: "Catégories", icon: FolderTree },
    { id: "subscriptions", label: "Abonnements", icon: Crown },
    { id: "governance", label: "Règles & Audit", icon: Settings2 },
  ];

  const activeNav = navItems.find((n) => n.id === section) || navItems[0];

  return (
    <div className={cx("min-h-screen transition-colors duration-300", t.pageBg, t.textPrimary)}>
      <SiteHeader />

      <div className="mx-auto max-w-[90rem] px-4 py-8 sm:px-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">Centre d'administration</p>
            <h1 className={cx("text-2xl font-bold tracking-tight", t.textPrimary)}>{activeNav.label}</h1>
          </div>
          <button
            type="button"
            disabled={loading || refreshing}
            onClick={() => {
              loadCoreData(true);
              loadUsers();
              loadProducts();
              loadOrders();
            }}
            className={cx(
              "inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition hover:border-indigo-400 disabled:opacity-60",
              t.border,
              t.cardBg,
              t.textPrimary
            )}
          >
            <RefreshCw className={cx("h-3.5 w-3.5", refreshing && "animate-spin")} />
            Actualiser
          </button>
        </div>

        <div className="mb-6 flex gap-2 overflow-x-auto pb-1 lg:hidden">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateSection(item.id)}
                className={cx(
                  "inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold whitespace-nowrap shrink-0",
                  active
                    ? "border-indigo-600 bg-indigo-600 text-white"
                    : cx(t.border, t.cardBg, t.textPrimary)
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
                {item.count > 0 && <span className="font-mono tabular-nums">({item.count})</span>}
              </button>
            );
          })}
        </div>

        <div className="flex items-start gap-6">
          <aside
            className={cx(
              "hidden w-64 shrink-0 rounded-xl border p-2 lg:block sticky top-24",
              t.cardBorder,
              t.cardBg
            )}
          >
            <nav className="flex flex-col gap-1" aria-label="Navigation administration">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateSection(item.id)}
                    className={cx(
                      "flex items-center justify-between rounded-lg px-3 py-2.5 text-left text-sm font-medium transition",
                      active
                        ? "bg-indigo-600 text-white"
                        : cx(t.textMuted, "hover:bg-slate-100/70 dark:hover:bg-slate-800/60")
                    )}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.count > 0 && (
                      <span
                        className={cx(
                          "ml-2 font-mono text-xs font-semibold tabular-nums",
                          active ? "text-indigo-100" : "text-amber-600"
                        )}
                      >
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </aside>

          <main className="min-w-0 flex-1">
            {bannerError && (
              <div className="mb-4">
                <ErrorBlock message={bannerError} t={t} />
              </div>
            )}
            {bannerSuccess && (
              <div className="mb-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm font-medium text-emerald-600">
                {bannerSuccess}
              </div>
            )}

            {loading ? (
              <LoadingBlock t={t} />
            ) : (
              <>
                {section === "overview" && (
                  <AdminOverviewSection overview={overview} onNavigateSection={navigateSection} t={t} />
                )}

                {section === "moderation" && (
                  <AdminModerationSection
                    mode="moderation"
                    reports={reports}
                    disputes={disputes}
                    messageReports={messageReports}
                    verificationRequests={verificationRequests}
                    actionBusy={actionBusy}
                    downloadBusy={downloadBusy}
                    onReportDecision={handleReportDecision}
                    onDisputeReview={handleDisputeReview}
                    onMessageReportReview={handleMessageReportReview}
                    onToggleSuspension={openSuspensionModal}
                    onVerificationReview={handleVerificationReview}
                    onDownloadDocument={handleDocumentDownload}
                    t={t}
                  />
                )}

                {section === "verifications" && (
                  <AdminModerationSection
                    mode="verifications"
                    reports={reports}
                    disputes={disputes}
                    messageReports={messageReports}
                    verificationRequests={verificationRequests}
                    actionBusy={actionBusy}
                    downloadBusy={downloadBusy}
                    onReportDecision={handleReportDecision}
                    onDisputeReview={handleDisputeReview}
                    onMessageReportReview={handleMessageReportReview}
                    onToggleSuspension={openSuspensionModal}
                    onVerificationReview={handleVerificationReview}
                    onDownloadDocument={handleDocumentDownload}
                    t={t}
                  />
                )}

                {section === "products" && (
                  <AdminProductsSection
                    products={productsList}
                    filters={productFilters}
                    onFilterChange={setProductFilters}
                    onModerateProduct={handleModerateProduct}
                    actionBusy={actionBusy}
                    t={t}
                  />
                )}

                {section === "users" && (
                  <AdminUsersSection
                    users={usersList}
                    currentUserId={user?.id}
                    filters={userFilters}
                    onFilterChange={setUserFilters}
                    onToggleSuspension={openSuspensionModal}
                    onToggleStaffRole={openStaffRoleModal}
                    onRevokeSessions={openRevokeSessionsModal}
                    actionBusy={actionBusy}
                    t={t}
                  />
                )}

                {section === "orders" && (
                  <AdminOrdersSection
                    orders={ordersList}
                    filters={orderFilters}
                    onFilterChange={setOrderFilters}
                    onModerateOrder={handleModerateOrder}
                    actionBusy={actionBusy}
                    t={t}
                  />
                )}

                {section === "categories" && (
                  <AdminCategoriesSection
                    categories={categories}
                    onCreateCategory={handleCreateCategory}
                    onDeleteCategory={handleDeleteCategory}
                    actionBusy={actionBusy}
                    t={t}
                  />
                )}

                {section === "subscriptions" && (
                  <AdminSubscriptionsPanel
                    t={t}
                    onNotify={({ error, success }) => {
                      if (error) setBannerError(error);
                      if (success) setBannerSuccess(success);
                    }}
                  />
                )}

                {section === "governance" && (
                  <AdminGovernanceSection
                    settings={settings}
                    auditLogs={auditLogs}
                    auditFilter={auditFilter}
                    onAuditFilterChange={setAuditFilter}
                    onSaveSettings={handleSaveSettings}
                    actionBusy={actionBusy}
                    t={t}
                  />
                )}
              </>
            )}
          </main>
        </div>
      </div>

      <AdminActionModal
        open={Boolean(modalState.open)}
        title={modalState.title}
        description={modalState.description}
        confirmLabel={modalState.confirmLabel}
        tone={modalState.tone}
        requireReason={modalState.requireReason}
        defaultReason={modalState.defaultReason || ""}
        busy={actionBusy}
        onClose={() => setModalState({ open: false })}
        onConfirm={(reason) => modalState.onConfirm?.(reason)}
        t={t}
      />

      <SiteFooter t={t} />
    </div>
  );
}
