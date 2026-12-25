import express from "express";

const rateBuckets = new Map();

export function createRateLimiter({ keyPrefix, windowMs, max, keyFn = null }) {
  return (req, res, next) => {
    const actor = keyFn
      ? keyFn(req)
      : req.user?.id || req.ip || req.socket?.remoteAddress || "anon";
    const key = `${keyPrefix}:${String(actor || "anon").slice(0, 200)}`;
    const now = Date.now();
    const hits = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (hits.length >= max) {
      rateBuckets.set(key, hits);
      const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - hits[0])) / 1000));
      res.setHeader("Retry-After", String(retryAfterSec));
      return res.status(429).json({
        detail: "Trop de requêtes effectuées rapidement. Patientez quelques instants avant de réessayer.",
      });
    }
    hits.push(now);
    rateBuckets.set(key, hits);
    if (rateBuckets.size > 5000) {
      for (const [k, timestamps] of rateBuckets.entries()) {
        if (!timestamps.length || now - timestamps[timestamps.length - 1] > 30 * 60_000) {
          rateBuckets.delete(k);
        }
      }
      if (rateBuckets.size > 5000) {
        for (const [k, timestamps] of rateBuckets.entries()) {
          if (timestamps.length < max) {
            rateBuckets.delete(k);
            if (rateBuckets.size <= 4500) break;
          }
        }
      }
    }
    return next();
  };
}

function slugifyCategory(text) {
  const base = String(text || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return base || "categorie";
}

function serializeAdminUser(store, u) {
  const listingsCount = store.products.filter((p) => p.seller_id === u.id).length;
  const ordersCount = store.orders.filter((o) => o.buyer_id === u.id).length;
  const openDisputesCount = store.disputes.filter(
    (d) =>
      (d.raised_by_id === u.id || d.seller_id === u.id) &&
      ["open", "waiting_seller", "waiting_buyer", "under_review"].includes(d.status)
  ).length;
  const certs = store.certifications
    .filter((c) => c.user_id === u.id && c.is_active)
    .map((c) => c.level);

  return {
    id: u.id,
    username: u.username,
    email: u.email,
    first_name: u.first_name || "",
    last_name: u.last_name || "",
    avatar_url: u.avatar_url || "",
    phone_number: u.phone_number || "",
    city: u.city || "",
    country: u.country || "",
    seller_type: u.seller_type || "individual",
    shop_name: u.shop_name || "",
    is_staff: Boolean(u.is_staff),
    is_active: u.is_active !== false,
    is_email_verified: Boolean(u.is_email_verified),
    is_suspended: Boolean(u.is_suspended),
    suspension_reason: u.suspension_reason || "",
    suspended_at: u.suspended_at || null,
    suspended_by: u.suspended_by || "",
    listings_count: listingsCount,
    orders_count: ordersCount,
    open_disputes_count: openDisputesCount,
    certifications: certs,
    total_sales: u.total_sales || 0,
    total_purchases: u.total_purchases || 0,
    average_rating: u.average_rating || "0.00",
    date_joined: u.date_joined,
  };
}

export function createAdminRouter({
  store,
  createUuid,
  requireStaff,
  serializeProductList,
  serializeOrder,
  createNotification,
  closeUserWebSockets,
  recordAdminAudit,
}) {
  const router = express.Router();
  const adminWriteLimiter = createRateLimiter({
    keyPrefix: "admin_write",
    windowMs: 60_000,
    max: 60,
  });

  router.use(requireStaff);

  // --- Executive Overview ---
  router.get("/overview/", (_req, res) => {
    const now = Date.now();
    const sevenDaysAgo = now - 7 * 86400_000;
    const thirtyDaysAgo = now - 30 * 86400_000;
    const ratePct = Number(store.platformSettings?.commission_rate_percent ?? 5);

    const sellersWithListings = new Set(store.products.map((p) => p.seller_id));
    const sellerUsers = store.users.filter((u) => sellersWithListings.has(u.id));
    const byStatus = {};
    const gmvByCurrency = {};
    const commissionsByCurrency = {};

    for (const o of store.orders) {
      byStatus[o.status] = (byStatus[o.status] || 0) + 1;
      if (!["cancelled", "refunded"].includes(o.status)) {
        const amt = Number(o.total_amount || 0);
        gmvByCurrency[o.currency] = Number(((gmvByCurrency[o.currency] || 0) + amt).toFixed(2));
        commissionsByCurrency[o.currency] = Number(
          ((commissionsByCurrency[o.currency] || 0) + amt * (ratePct / 100)).toFixed(2)
        );
      }
    }

    const catCounts = new Map();
    for (const p of store.products) {
      const cat = store.categories.find((c) => c.id === p.category_id);
      const key = cat?.name || "Sans catégorie";
      catCounts.set(key, (catCounts.get(key) || 0) + 1);
    }
    const top_categories = [...catCounts.entries()]
      .map(([category__name, count]) => ({ category__name, count }))
      .sort((a, b) => b.count - a.count);

    return res.json({
      users: {
        total: store.users.length,
        new_last_7_days: store.users.filter((u) => new Date(u.date_joined).getTime() >= sevenDaysAgo).length,
        new_last_30_days: store.users.filter((u) => new Date(u.date_joined).getTime() >= thirtyDaysAgo).length,
        staff_count: store.users.filter((u) => u.is_staff && !u.is_suspended).length,
        verified_email_count: store.users.filter((u) => u.is_email_verified).length,
      },
      sellers: {
        total: sellerUsers.length,
        individual: sellerUsers.filter((u) => u.seller_type !== "professional").length,
        professional: sellerUsers.filter((u) => u.seller_type === "professional").length,
      },
      products: {
        total: store.products.length,
        published: store.products.filter((p) => p.status === "published").length,
        active_listings: store.products.filter(
          (p) => p.status === "published" && p.moderation_status === "approved" && !p.is_suspended
        ).length,
        pending_moderation: store.products.filter((p) => p.moderation_status === "pending").length,
        rejected_moderation: store.products.filter((p) => p.moderation_status === "rejected").length,
        suspended_listings: store.products.filter((p) => p.is_suspended).length,
        services_count: store.products.filter((p) => p.item_type === "service").length,
        sold: store.products.filter((p) => p.status === "sold").length,
      },
      verification: {
        pending: store.verificationRequests.filter((r) =>
          ["pending", "under_review", "needs_more_info"].includes(r.status)
        ).length,
      },
      orders: {
        total: store.orders.length,
        recent_7_days: store.orders.filter((o) => new Date(o.created_at).getTime() >= sevenDaysAgo).length,
        by_status: byStatus,
      },
      negotiations: {
        total: store.negotiations.length,
        open: store.negotiations.filter((n) => n.status === "open").length,
        accepted: store.negotiations.filter((n) => n.status === "accepted").length,
      },
      moderation: {
        open_disputes: store.disputes.filter((d) =>
          ["open", "waiting_seller", "waiting_buyer", "under_review"].includes(d.status)
        ).length,
        open_product_reports: store.productReports.filter((r) =>
          ["new", "under_review"].includes(r.status)
        ).length,
        open_message_reports: store.messageReports.filter((r) =>
          ["new", "under_review"].includes(r.status)
        ).length,
        high_risk_product_reports: store.productReports.filter(
          (r) =>
            ["new", "under_review"].includes(r.status) &&
            (r.reason === "scam_suspected" || r.reason === "counterfeit_product" || r.reason === "prohibited_product")
        ).length,
        suspended_accounts: store.users.filter((u) => u.is_suspended).length,
      },
      reviews: { total: store.reviews.length },
      revenue: {
        commission_rate_percent: ratePct,
        gmv_by_currency: gmvByCurrency,
        commissions_by_currency: commissionsByCurrency,
      },
      top_categories,
      recent_audits: store.adminAuditLogs.slice(0, 8),
    });
  });

  // --- Users & Security Management ---
  router.get("/users/", (req, res) => {
    const search = String(req.query.search || "").trim().toLowerCase();
    const role = String(req.query.role || "all");
    const status = String(req.query.status || "all");

    let list = [...store.users];
    if (search) {
      list = list.filter(
        (u) =>
          u.username.toLowerCase().includes(search) ||
          u.email.toLowerCase().includes(search) ||
          `${u.first_name || ""} ${u.last_name || ""}`.toLowerCase().includes(search) ||
          (u.shop_name || "").toLowerCase().includes(search) ||
          (u.phone_number || "").toLowerCase().includes(search)
      );
    }
    if (role === "staff") list = list.filter((u) => u.is_staff);
    else if (role === "professional") list = list.filter((u) => u.seller_type === "professional");
    else if (role === "individual") list = list.filter((u) => u.seller_type !== "professional");

    if (status === "suspended") list = list.filter((u) => u.is_suspended);
    else if (status === "active") list = list.filter((u) => !u.is_suspended);
    else if (status === "unverified") list = list.filter((u) => !u.is_email_verified);
    else if (status === "verified") list = list.filter((u) => u.is_email_verified);

    list.sort((a, b) => new Date(b.date_joined).getTime() - new Date(a.date_joined).getTime());
    return res.json(list.map((u) => serializeAdminUser(store, u)));
  });

  router.post("/users/:id/role/", adminWriteLimiter, (req, res) => {
    const target = store.users.find((u) => u.id === req.params.id);
    if (!target) return res.status(404).json({ detail: "Utilisateur introuvable." });

    const nextStaff = req.body.is_staff !== undefined ? Boolean(req.body.is_staff) : target.is_staff;
    const reason = String(req.body.reason || "").trim();

    if (target.id === req.user.id && !nextStaff) {
      return res.status(400).json({ detail: "Vous ne pouvez pas retirer vos propres droits administrateur." });
    }
    if (target.is_staff && !nextStaff) {
      const remainingAdmins = store.users.filter(
        (u) => u.id !== target.id && u.is_staff && !u.is_suspended && u.is_active !== false
      );
      if (remainingAdmins.length === 0) {
        return res.status(400).json({ detail: "Impossible de rétrograder le dernier administrateur actif." });
      }
    }
    if (!reason || reason.length < 3) {
      return res.status(400).json({ detail: "Un motif détaillé (au moins 3 caractères) est obligatoire." });
    }

    const prevStaff = Boolean(target.is_staff);
    target.is_staff = nextStaff;
    if (prevStaff && !nextStaff) {
      target.token_version = (target.token_version || 1) + 1;
      closeUserWebSockets(target.id);
    }

    recordAdminAudit(req, {
      action: nextStaff ? "user_promote_staff" : "user_demote_staff",
      target_type: "user",
      target_id: target.id,
      target_label: `@${target.username}`,
      reason,
      metadata: { previous_is_staff: prevStaff, is_staff: nextStaff },
    });

    createNotification(
      target.id,
      "account_security",
      nextStaff ? "Accès administrateur accordé" : "Accès administrateur retiré",
      `Votre rôle sur Mall a été mis à jour par l'équipe d'administration.`,
      "/parametres"
    );

    return res.json({ user: serializeAdminUser(store, target) });
  });

  router.post("/users/:id/revoke-sessions/", adminWriteLimiter, (req, res) => {
    const target = store.users.find((u) => u.id === req.params.id);
    if (!target) return res.status(404).json({ detail: "Utilisateur introuvable." });
    const reason = String(req.body.reason || "Déconnexion de sécurité déclenchée par l'administration").trim();
    target.token_version = (target.token_version || 1) + 1;
    closeUserWebSockets(target.id);

    recordAdminAudit(req, {
      action: "user_revoke_sessions",
      target_type: "user",
      target_id: target.id,
      target_label: `@${target.username}`,
      reason,
    });

    return res.json({
      detail: `Toutes les sessions actives de @${target.username} ont été révoquées.`,
      user: serializeAdminUser(store, target),
    });
  });

  // --- Catalog & Listing Moderation ---
  router.get("/products/", (req, res) => {
    const search = String(req.query.search || "").trim().toLowerCase();
    const moderation = String(req.query.moderation || "all");
    const itemType = String(req.query.item_type || "all");

    let items = [...store.products];
    if (search) {
      items = items.filter((p) => {
        const seller = store.users.find((u) => u.id === p.seller_id);
        return (
          p.title.toLowerCase().includes(search) ||
          p.city.toLowerCase().includes(search) ||
          (seller?.username || "").toLowerCase().includes(search)
        );
      });
    }
    if (itemType === "product" || itemType === "service") {
      items = items.filter((p) => p.item_type === itemType);
    }
    if (moderation === "pending") items = items.filter((p) => p.moderation_status === "pending");
    else if (moderation === "approved") items = items.filter((p) => p.moderation_status === "approved" && !p.is_suspended);
    else if (moderation === "rejected") items = items.filter((p) => p.moderation_status === "rejected");
    else if (moderation === "suspended") items = items.filter((p) => p.is_suspended);
    else if (moderation === "sold") items = items.filter((p) => p.status === "sold");

    items.sort((a, b) => new Date(b.updated_at || b.created_at).getTime() - new Date(a.updated_at || a.created_at).getTime());

    return res.json(
      items.map((p) => ({
        ...serializeProductList(store, p),
        status: p.status || "published",
        moderation_status: p.moderation_status || "approved",
        is_suspended: Boolean(p.is_suspended),
        moderation_reason: p.moderation_reason || "",
        updated_at: p.updated_at,
        created_at: p.created_at,
      }))
    );
  });

  router.post("/products/:id/moderate/", adminWriteLimiter, (req, res) => {
    const product = store.products.find((p) => p.id === req.params.id);
    if (!product) return res.status(404).json({ detail: "Annonce introuvable." });

    const action = String(req.body.action || "").trim();
    const reason = String(req.body.reason || "").trim();
    const allowed = new Set(["approve", "reject", "suspend", "unsuspend"]);
    if (!allowed.has(action)) {
      return res.status(400).json({ detail: "Action de modération invalide." });
    }
    if ((action === "reject" || action === "suspend") && reason.length < 3) {
      return res.status(400).json({ detail: "Indiquez un motif clair (min. 3 caractères) pour refuser ou suspendre." });
    }

    if (action === "approve") {
      product.moderation_status = "approved";
      product.is_suspended = false;
      product.moderation_reason = reason;
    } else if (action === "reject") {
      product.moderation_status = "rejected";
      product.moderation_reason = reason;
    } else if (action === "suspend") {
      product.is_suspended = true;
      product.moderation_reason = reason;
    } else if (action === "unsuspend") {
      product.is_suspended = false;
      if (product.moderation_status === "rejected") product.moderation_status = "approved";
      product.moderation_reason = reason;
    }
    product.updated_at = new Date().toISOString();

    recordAdminAudit(req, {
      action: `product_${action}`,
      target_type: "product",
      target_id: product.id,
      target_label: product.title,
      reason: reason || `Modération : ${action}`,
    });

    createNotification(
      product.seller_id,
      "listing_moderation",
      action === "approve" || action === "unsuspend"
        ? "Annonce validée par la modération"
        : "Action de modération sur votre annonce",
      `${product.title}${reason ? ` — ${reason}` : ""}`,
      `/produit/${product.id}`
    );

    return res.json({
      ...serializeProductList(store, product),
      status: product.status || "published",
      moderation_status: product.moderation_status || "approved",
      is_suspended: Boolean(product.is_suspended),
      moderation_reason: product.moderation_reason || "",
    });
  });

  // --- Categories CRUD ---
  router.get("/categories/", (_req, res) => {
    const list = [...store.categories]
      .sort((a, b) => (a.order || 0) - (b.order || 0))
      .map((c) => ({
        ...c,
        product_count: store.products.filter((p) => p.category_id === c.id).length,
      }));
    return res.json(list);
  });

  router.post("/categories/", adminWriteLimiter, (req, res) => {
    const name = String(req.body.name || "").trim();
    const categoryType = req.body.category_type === "service" ? "service" : "product";
    if (name.length < 2 || name.length > 60) {
      return res.status(400).json({ detail: "Le nom de catégorie doit contenir entre 2 et 60 caractères." });
    }
    const baseSlug = slugifyCategory(req.body.slug || name);
    if (store.categories.some((c) => c.slug.toLowerCase() === baseSlug.toLowerCase())) {
      return res.status(409).json({ detail: "Une catégorie avec ce slug existe déjà." });
    }
    const order =
      req.body.order !== undefined && Number.isFinite(Number(req.body.order))
        ? Number(req.body.order)
        : store.categories.length + 1;

    const cat = {
      id: createUuid(),
      name,
      slug: baseSlug,
      category_type: categoryType,
      parent: null,
      icon_url: null,
      order,
      children: [],
    };
    store.categories.push(cat);

    recordAdminAudit(req, {
      action: "category_create",
      target_type: "category",
      target_id: cat.id,
      target_label: cat.name,
      reason: `Catégorie ${categoryType} ajoutée`,
    });

    return res.status(201).json({ ...cat, product_count: 0 });
  });

  router.patch("/categories/:id/", adminWriteLimiter, (req, res) => {
    const cat = store.categories.find((c) => c.id === req.params.id);
    if (!cat) return res.status(404).json({ detail: "Catégorie introuvable." });

    if (req.body.name !== undefined) {
      const name = String(req.body.name || "").trim();
      if (name.length < 2 || name.length > 60) {
        return res.status(400).json({ detail: "Nom de catégorie invalide (2 à 60 caractères)." });
      }
      cat.name = name;
    }
    if (req.body.category_type !== undefined) {
      cat.category_type = req.body.category_type === "service" ? "service" : "product";
    }
    if (req.body.order !== undefined && Number.isFinite(Number(req.body.order))) {
      cat.order = Number(req.body.order);
    }

    recordAdminAudit(req, {
      action: "category_update",
      target_type: "category",
      target_id: cat.id,
      target_label: cat.name,
      reason: "Catégorie mise à jour",
    });

    return res.json({
      ...cat,
      product_count: store.products.filter((p) => p.category_id === cat.id).length,
    });
  });

  router.delete("/categories/:id/", adminWriteLimiter, (req, res) => {
    const idx = store.categories.findIndex((c) => c.id === req.params.id);
    if (idx === -1) return res.status(404).json({ detail: "Catégorie introuvable." });
    const cat = store.categories[idx];
    const usedCount = store.products.filter((p) => p.category_id === cat.id).length;
    if (usedCount > 0) {
      return res.status(409).json({
        detail: `Impossible de supprimer : ${usedCount} annonce(s) utilisent encore cette catégorie.`,
      });
    }
    store.categories.splice(idx, 1);

    recordAdminAudit(req, {
      action: "category_delete",
      target_type: "category",
      target_id: cat.id,
      target_label: cat.name,
      reason: "Catégorie supprimée",
    });

    return res.status(204).end();
  });

  // --- Orders Supervision ---
  router.get("/orders/", (req, res) => {
    const search = String(req.query.search || "").trim().toLowerCase();
    const status = String(req.query.status || "all");

    let list = [...store.orders];
    if (status !== "all") {
      list = list.filter((o) => o.status === status);
    }
    const serialized = list
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
      .map((o) => {
        const buyer = store.users.find((u) => u.id === o.buyer_id);
        const sOrder = serializeOrder(store, o);
        const hasDispute = store.disputes.some((d) => d.order_id === o.id);
        return {
          ...sOrder,
          buyer_username: buyer?.username || "",
          has_dispute: hasDispute,
          admin_note: o.admin_note || "",
        };
      });

    if (!search) return res.json(serialized);
    return res.json(
      serialized.filter(
        (o) =>
          o.id.toLowerCase().includes(search) ||
          o.buyer_username.toLowerCase().includes(search) ||
          o.items.some(
            (i) =>
              (i.seller_username || "").toLowerCase().includes(search) ||
              (i.product_title || "").toLowerCase().includes(search)
          )
      )
    );
  });

  router.post("/orders/:id/moderate/", adminWriteLimiter, (req, res) => {
    const order = store.orders.find((o) => o.id === req.params.id);
    if (!order) return res.status(404).json({ detail: "Commande introuvable." });

    const action = String(req.body.action || "").trim();
    const reason = String(req.body.reason || "").trim();
    const actionMap = {
      mark_paid: "paid",
      mark_shipped: "shipped",
      mark_delivered: "delivered",
      cancel: "cancelled",
      refund: "refunded",
    };
    const nextStatus = actionMap[action];
    if (!nextStatus) {
      return res.status(400).json({ detail: "Action commande invalide." });
    }
    if (["cancel", "refund"].includes(action) && reason.length < 3) {
      return res.status(400).json({ detail: "Un motif clair (min. 3 caractères) est obligatoire." });
    }

    const prevStatus = order.status;
    const wasInactiveStock = ["cancelled", "refunded"].includes(prevStatus);
    const willRestoreStock = ["cancelled", "refunded"].includes(nextStatus) && !wasInactiveStock;

    order.status = nextStatus;
    order.admin_note = reason || order.admin_note || "";

    const items = store.orderItems.filter((i) => i.order_id === order.id);
    if (willRestoreStock) {
      const now = new Date().toISOString();
      for (const item of items) {
        const product = store.products.find((p) => p.id === item.product_id);
        if (product && product.item_type === "product") {
          if ((item.variant_id || item.variant_label) && product.variants?.length) {
            const v = item.variant_id
              ? product.variants.find((vt) => vt.id === item.variant_id)
              : product.variants.find((vt) => vt.label === item.variant_label);
            if (v) v.stock_quantity += item.quantity;
            product.stock_quantity = product.variants.reduce((s, vt) => s + vt.stock_quantity, 0);
          } else {
            product.stock_quantity += item.quantity;
          }
          store.stockMovements.unshift({
            id: createUuid(),
            product_id: product.id,
            product_title: product.title,
            variant_label: item.variant_label || "",
            actor_username: req.user.username,
            order: order.id,
            movement_type: `admin_${action}`,
            quantity_delta: item.quantity,
            created_at: now,
          });
        }
      }
    }

    if (action === "refund") {
      for (const d of store.disputes.filter((disp) => disp.order_id === order.id)) {
        d.refund_status = "refunded";
        d.refund_amount = order.total_amount;
        d.status = "resolved";
        d.resolution = reason;
      }
    }

    recordAdminAudit(req, {
      action: `order_${action}`,
      target_type: "order",
      target_id: order.id,
      target_label: `#${order.id.slice(0, 8)} (${order.total_amount} ${order.currency})`,
      reason: reason || `Statut modifié : ${prevStatus} → ${nextStatus}`,
      metadata: { previous_status: prevStatus, status: nextStatus },
    });

    createNotification(
      order.buyer_id,
      "order_update",
      `Mise à jour commande #${order.id.slice(0, 8)}`,
      reason || `Nouveau statut : ${nextStatus}`,
      "/mes-commandes"
    );
    const sellerIds = new Set(items.map((i) => i.seller_id).filter(Boolean));
    for (const sid of sellerIds) {
      createNotification(
        sid,
        "order_update",
        `Commande #${order.id.slice(0, 8)} modérée`,
        reason || `Nouveau statut : ${nextStatus}`,
        "/vendeur?section=sales"
      );
    }

    const buyer = store.users.find((u) => u.id === order.buyer_id);
    return res.json({
      ...serializeOrder(store, order),
      buyer_username: buyer?.username || "",
      admin_note: order.admin_note || "",
    });
  });

  // --- Platform Rules & Governance Settings ---
  router.get("/settings/", (_req, res) => {
    return res.json({ ...store.platformSettings });
  });

  router.patch("/settings/", adminWriteLimiter, (req, res) => {
    const s = store.platformSettings;
    if (req.body.commission_rate_percent !== undefined) {
      const rate = Number(req.body.commission_rate_percent);
      if (!Number.isFinite(rate) || rate < 0 || rate > 30) {
        return res.status(400).json({ detail: "La commission doit être comprise entre 0 % et 30 %." });
      }
      s.commission_rate_percent = Number(rate.toFixed(2));
    }
    if (req.body.auto_approve_listings !== undefined) {
      s.auto_approve_listings = Boolean(req.body.auto_approve_listings);
    }
    if (req.body.negotiation_floor_percent !== undefined) {
      const floor = Number(req.body.negotiation_floor_percent);
      if (!Number.isFinite(floor) || floor < 30 || floor > 95) {
        return res.status(400).json({ detail: "Le plancher de négociation doit être entre 30 % et 95 %." });
      }
      s.negotiation_floor_percent = Math.round(floor);
    }
    if (req.body.negotiation_max_offers_per_day !== undefined) {
      const maxOffers = Number(req.body.negotiation_max_offers_per_day);
      if (!Number.isFinite(maxOffers) || maxOffers < 1 || maxOffers > 50) {
        return res.status(400).json({ detail: "Le quota d'offres par 24 h doit être entre 1 et 50." });
      }
      s.negotiation_max_offers_per_day = Math.round(maxOffers);
    }
    if (req.body.loyalty_max_redemption_percent !== undefined) {
      const maxRed = Number(req.body.loyalty_max_redemption_percent);
      if (!Number.isFinite(maxRed) || maxRed < 0 || maxRed > 50) {
        return res.status(400).json({ detail: "Le plafond de remise fidélité doit être entre 0 % et 50 %." });
      }
      s.loyalty_max_redemption_percent = Math.round(maxRed);
      for (const acc of store.loyaltyAccounts.values()) {
        acc.max_redemption_percent = s.loyalty_max_redemption_percent;
      }
    }
    if (req.body.maintenance_banner !== undefined) {
      s.maintenance_banner = String(req.body.maintenance_banner || "").trim().slice(0, 280);
    }

    recordAdminAudit(req, {
      action: "platform_settings_update",
      target_type: "settings",
      target_id: "global",
      target_label: "Règles plateforme",
      reason: String(req.body.reason || "Paramètres commerciaux et modération mis à jour").trim(),
      metadata: { ...s },
    });

    return res.json({ ...s });
  });

  // --- Immutable Security & Moderation Audit Trail ---
  router.get("/audit-logs/", (req, res) => {
    const search = String(req.query.search || "").trim().toLowerCase();
    const targetType = String(req.query.target_type || "all");
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));

    let list = [...store.adminAuditLogs];
    if (targetType !== "all") {
      list = list.filter((entry) => entry.target_type === targetType);
    }
    if (search) {
      list = list.filter(
        (entry) =>
          (entry.actor_username || "").toLowerCase().includes(search) ||
          (entry.action || "").toLowerCase().includes(search) ||
          (entry.target_label || "").toLowerCase().includes(search) ||
          (entry.reason || "").toLowerCase().includes(search)
      );
    }
    return res.json(list.slice(0, limit));
  });

  return router;
}
