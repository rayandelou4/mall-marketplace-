import crypto from "node:crypto";
import { CONDITION_LABELS, PRICE_UNIT_LABELS } from "./store.js";
import { getPublicLocationDisplay } from "./auth.js";
import { getSellerBadgeMeta, isProductBoosted, isSellerSponsored } from "./subscriptions.js";

export function paginate(items, pageParam = 1, pageSize = 20, reqUrl = "") {
  const page = Math.max(1, Number(pageParam) || 1);
  const size = Math.max(1, Math.min(100, Number(pageSize) || 20));
  const start = (page - 1) * size;
  const results = items.slice(start, start + size);
  const totalPages = Math.ceil(items.length / size);

  const buildPageUrl = (targetPage) => {
    if (!reqUrl) return `?page=${targetPage}`;
    const url = new URL(reqUrl, "http://localhost");
    url.searchParams.set("page", String(targetPage));
    return `${url.pathname}${url.search}`;
  };

  return {
    count: items.length,
    next: page < totalPages ? buildPageUrl(page + 1) : null,
    previous: page > 1 ? buildPageUrl(page - 1) : null,
    results,
  };
}

export function getComparisonStats(store, product) {
  if (!product.comparison_identity_id) {
    return { offerCount: 0, sellerCount: 0, lowestPrice: null };
  }
  const matches = store.products.filter(
    (p) =>
      p.comparison_identity_id === product.comparison_identity_id &&
      p.currency === product.currency &&
      p.status === "published" &&
      p.moderation_status === "approved" &&
      !p.is_suspended
  );
  if (!matches.length) {
    return { offerCount: 0, sellerCount: 0, lowestPrice: null };
  }
  const sellers = new Set(matches.map((p) => p.seller_id));
  const lowest = Math.min(...matches.map((p) => Number(p.price)));
  return {
    offerCount: matches.length,
    sellerCount: sellers.size,
    lowestPrice: lowest.toFixed(2),
  };
}

export function isProductAvailable(product) {
  if (product.status !== "published" || product.moderation_status !== "approved" || product.is_suspended) {
    return false;
  }
  if (product.item_type === "service") return true;
  if (product.variants?.length) {
    return product.variants.some((v) => Number(v.stock_quantity) > 0);
  }
  return Number(product.stock_quantity) > 0;
}

export function serializeProductList(store, product) {
  const seller = store.users.find((u) => u.id === product.seller_id);
  const category = store.categories.find((c) => c.id === product.category_id);
  const stats = getComparisonStats(store, product);
  const primary = product.images?.find((i) => i.is_primary)?.image_url || product.images?.[0]?.image_url || null;
  const totalStock = product.variants?.length
    ? product.variants.reduce((sum, v) => sum + Number(v.stock_quantity || 0), 0)
    : Number(product.stock_quantity ?? 1);

  return {
    id: product.id,
    item_type: product.item_type || "product",
    title: product.title,
    price: String(product.price),
    currency: product.currency || "USD",
    price_unit: product.price_unit || "fixed",
    price_unit_display: PRICE_UNIT_LABELS[product.price_unit || "fixed"] || "Forfait",
    condition: product.condition || "",
    condition_display: product.condition ? CONDITION_LABELS[product.condition] || product.condition : "",
    category: product.category_id,
    category_name: category?.name || "",
    stock_quantity: totalStock,
    pending_expiration_hours: product.pending_expiration_hours || 48,
    variants: product.variants || [],
    sale_method: product.sale_method || "delivery",
    city: product.city || "",
    seller_location_display: getPublicLocationDisplay(store, seller),
    primary_image: primary,
    views_count: product.views_count || 0,
    favorites_count: product.favorites_count || 0,
    seller_username: seller?.username || "",
    seller_avatar_url: seller?.avatar_url || "",
    seller_rating: seller?.average_rating ?? "0.00",
    comparison_identity: product.comparison_identity_id || null,
    comparison_offer_count: stats.offerCount,
    comparison_seller_count: stats.sellerCount,
    comparison_lowest_price: stats.lowestPrice,
    is_negotiable: (product.item_type || "product") === "product" && product.is_negotiable !== false,
    min_allowed_offer:
      (product.item_type || "product") === "product" && product.is_negotiable !== false
        ? Number(product.price) > 1
          ? Number((Number(product.price) * 0.6).toFixed(2))
          : 0.01
        : null,
    status: product.status,
    moderation_status: product.moderation_status,
    hidden_by_quota: Boolean(product.hidden_by_quota),
    is_boosted: isProductBoosted(store, product.id),
    is_sponsored: isProductBoosted(store, product.id) || isSellerSponsored(store, product.seller_id),
    seller_badge: getSellerBadgeMeta(store, product.seller_id),
    created_at: product.created_at,
  };
}

export function serializeProductDetail(store, product, viewer) {
  const base = serializeProductList(store, product);
  const seller = store.users.find((u) => u.id === product.seller_id);
  const isOwnerOrStaff = Boolean(viewer && (viewer.id === product.seller_id || viewer.is_staff));
  return {
    ...base,
    description: product.description || "",
    country: product.country || "",
    shipping_cost: String(product.shipping_cost ?? "0.00"),
    is_available: isProductAvailable(product),
    images: product.images || [],
    seller_phone_number:
      viewer && seller?.show_phone_on_listings ? seller.phone_number || null : null,
    seller_total_sales: seller?.total_sales ?? 0,
    ...(isOwnerOrStaff
      ? {
          min_offer_price: product.min_offer_price ?? null,
          auto_accept_price: product.auto_accept_price ?? null,
        }
      : {}),
    updated_at: product.updated_at,
  };
}

export function serializeOrderItem(store, item) {
  const order = store.orders.find((o) => o.id === item.order_id);
  const buyer = order ? store.users.find((u) => u.id === order.buyer_id) : null;
  const seller = store.users.find((u) => u.id === item.seller_id);
  const buyerFullName = buyer
    ? [buyer.first_name, buyer.last_name].filter(Boolean).join(" ").trim() || buyer.username
    : "";

  return {
    id: item.id,
    order: item.order_id,
    order_number: item.order_id.slice(0, 8),
    product: item.product_id,
    product_title: item.product_title,
    variant_label: item.variant_label || "",
    quantity: item.quantity,
    unit_price: String(item.unit_price),
    shipping_cost: String(item.shipping_cost ?? "0.00"),
    merchandise_amount: (Number(item.unit_price) * item.quantity).toFixed(2),
    subtotal: Number(item.subtotal).toFixed(2),
    currency: item.currency,
    seller_username: seller?.username || item.seller_username || "",
    buyer_name: buyerFullName,
    buyer_username: buyer?.username || "",
    shipping_address: order?.shipping_address || "",
    order_status: order?.status || "pending",
    payment_method: order?.payment_method || "cash",
    sale_method: item.sale_method || "delivery",
    is_shipped: Boolean(item.is_shipped),
    order_created_at: order?.created_at || item.created_at,
  };
}

export function serializeOrder(store, order) {
  const items = store.orderItems
    .filter((i) => i.order_id === order.id)
    .map((i) => serializeOrderItem(store, i));
  const sellers = [...new Set(items.map((i) => i.seller_username).filter(Boolean))];
  return {
    id: order.id,
    status: order.status,
    payment_method: order.payment_method || "cash",
    items_count: items.reduce((s, i) => s + i.quantity, 0),
    total_amount: Number(order.total_amount).toFixed(2),
    currency: order.currency,
    has_delivery: items.some((i) => i.sale_method !== "pickup"),
    shipping_address: order.shipping_address || "",
    sellers,
    items,
    created_at: order.created_at,
  };
}

export function computeCheckoutQuote(store, user, rawItems = [], pointsToRedeem = 0) {
  const now = Date.now();
  const userPurchases = store.orders.filter((o) => o.buyer_id === user.id && o.status === "delivered").length;
  let totalDiscount = 0;
  let totalBeforeLoyalty = 0;
  let currency = "USD";

  const quotedItems = rawItems.map((raw) => {
    const product = store.products.find((p) => p.id === raw.product_id);
    const variant = product?.variants?.find((v) => v.id === raw.variant_id) || null;
    const rawNeg = raw.negotiation_id
      ? store.negotiations.find((n) => n.id === raw.negotiation_id)
      : null;
    if (rawNeg) syncNegotiationExpiration(rawNeg);
    const negotiation =
      rawNeg &&
      rawNeg.status === "accepted" &&
      rawNeg.buyer_id === user.id &&
      rawNeg.product_id === raw.product_id &&
      (rawNeg.variant_id || null) === (variant?.id || null) &&
      (!rawNeg.reserved_until || new Date(rawNeg.reserved_until).getTime() >= now)
        ? rawNeg
        : null;

    const rawQty = Number(raw.quantity);
    const quantity = Number.isInteger(rawQty) && rawQty >= 1 ? Math.min(rawQty, 9999) : 1;
    if (!product) {
      throw Object.assign(new Error("Un article du panier est introuvable."), { statusCode: 400 });
    }
    const baseUnitPrice = negotiation ? Number(negotiation.accepted_price) : Number(product.price || 0);
    const baseShipping = product.sale_method === "pickup" ? 0 : Number(product.shipping_cost || 0);
    if (product.currency) currency = product.currency;

    let appliedPromo = null;
    let bestUnitPrice = baseUnitPrice;
    let bestShipping = baseShipping;
    let maxSavings = 0;

    if (product && !negotiation) {
      for (const promo of store.promotions) {
        if (!promo.is_active) continue;
        if (promo.starts_at && new Date(promo.starts_at).getTime() > now) continue;
        if (promo.ends_at && new Date(promo.ends_at).getTime() < now) continue;
        if (!promo.products.includes(product.id)) continue;
        if (quantity < (promo.min_quantity || 1)) continue;
        if (userPurchases < (promo.min_customer_purchases || 0)) continue;

        let candidateUnit = baseUnitPrice;
        if (promo.discount_type === "percentage") {
          candidateUnit = Math.max(0, baseUnitPrice * (1 - Number(promo.value) / 100));
        } else if (promo.discount_type === "fixed") {
          candidateUnit = Math.max(0, baseUnitPrice - Number(promo.value));
        } else if (promo.discount_type === "sale_price") {
          candidateUnit = Math.min(baseUnitPrice, Number(promo.value));
        }
        const candidateShipping = promo.free_shipping ? 0 : baseShipping;
        const savings = (baseUnitPrice - candidateUnit) * quantity + (baseShipping - candidateShipping);
        if (savings > maxSavings) {
          maxSavings = savings;
          appliedPromo = promo;
          bestUnitPrice = candidateUnit;
          bestShipping = candidateShipping;
        }
      }
    }

    const lineSubtotal = bestUnitPrice * quantity + bestShipping;
    totalBeforeLoyalty += lineSubtotal;
    totalDiscount += (baseUnitPrice - bestUnitPrice) * quantity;

    return {
      product_id: raw.product_id,
      variant_id: variant?.id || null,
      negotiation_id: negotiation?.id || null,
      quantity,
      original_unit_price: Number(baseUnitPrice.toFixed(2)),
      unit_price: Number(bestUnitPrice.toFixed(2)),
      original_shipping_cost: Number(baseShipping.toFixed(2)),
      shipping_cost: Number(bestShipping.toFixed(2)),
      promotion_name: appliedPromo?.name || null,
      promotion_discount: Number(((baseUnitPrice - bestUnitPrice) * quantity).toFixed(2)),
      loyalty_discount: 0,
    };
  });

  const loyaltyAccount = store.loyaltyAccounts.get(user.id) || {
    points_balance: 0,
    is_active: true,
    max_redemption_percent: 20,
  };
  let requestedPoints = Math.max(0, Math.floor(Number(pointsToRedeem) || 0));
  requestedPoints = Math.min(requestedPoints, loyaltyAccount.points_balance);
  const maxDiscount = totalBeforeLoyalty * ((loyaltyAccount.max_redemption_percent || 20) / 100);
  // 1 point = 0.01 USD (or 25 CDF)
  const pointValue = currency === "CDF" ? 25 : 0.01;
  const maxPointsByCap = Math.floor(maxDiscount / pointValue);
  const pointsRedeemed = Math.min(requestedPoints, maxPointsByCap);
  const loyaltyDiscount = Number((pointsRedeemed * pointValue).toFixed(2));

  if (loyaltyDiscount > 0 && totalBeforeLoyalty > 0) {
    let remaining = loyaltyDiscount;
    quotedItems.forEach((line, idx) => {
      if (idx === quotedItems.length - 1) {
        line.loyalty_discount = Number(remaining.toFixed(2));
      } else {
        const lineTotal = line.unit_price * line.quantity + line.shipping_cost;
        const share = Number(((lineTotal / totalBeforeLoyalty) * loyaltyDiscount).toFixed(2));
        line.loyalty_discount = share;
        remaining -= share;
      }
    });
  }

  return {
    items: quotedItems,
    currency,
    promotion_discount: Number(totalDiscount.toFixed(2)),
    loyalty_discount: loyaltyDiscount,
    points_redeemed: pointsRedeemed,
    total: Number(Math.max(0, totalBeforeLoyalty - loyaltyDiscount).toFixed(2)),
  };
}

export function serializeMessage(store, msg) {
  const sender = store.users.find((u) => u.id === msg.sender_id);
  const replyTarget = msg.reply_to_id ? store.messages.find((m) => m.id === msg.reply_to_id) : null;
  const replySender = replyTarget ? store.users.find((u) => u.id === replyTarget.sender_id) : null;

  return {
    id: msg.id,
    conversation: msg.conversation_id,
    sender_username: sender?.username || msg.sender_username || "",
    content: msg.is_deleted_for_all ? "Ce message a été supprimé" : msg.content || "",
    image_url: msg.is_deleted_for_all ? null : msg.image_url || null,
    voice_url: msg.is_deleted_for_all ? null : msg.voice_url || null,
    document_url: msg.is_deleted_for_all ? null : msg.document_url || null,
    document_name: msg.is_deleted_for_all ? null : msg.document_name || null,
    document_mime: msg.is_deleted_for_all ? null : msg.document_mime || null,
    document_size: msg.is_deleted_for_all ? null : msg.document_size ?? null,
    location_lat: msg.is_deleted_for_all ? null : msg.location_lat ?? null,
    location_lng: msg.is_deleted_for_all ? null : msg.location_lng ?? null,
    is_read: Boolean(msg.is_read),
    is_deleted_for_all: Boolean(msg.is_deleted_for_all),
    edited_at: msg.edited_at || null,
    reply_to: msg.reply_to_id || null,
    reply_to_sender_username: replySender?.username || null,
    reply_to_content: replyTarget
      ? replyTarget.is_deleted_for_all
        ? "Ce message a été supprimé"
        : replyTarget.content
          || (replyTarget.document_name ? `Document : ${replyTarget.document_name}` : "")
          || (replyTarget.image_url ? "Image" : "")
          || (replyTarget.voice_url ? "Message vocal" : "")
          || "Pièce jointe"
      : null,
    created_at: msg.created_at,
  };
}

export function serializeConversation(store, conv, currentUser) {
  const otherId = conv.participant_ids.find((id) => id !== currentUser.id) || conv.participant_ids[0];
  const other = store.users.find((u) => u.id === otherId);
  const visibleMessages = store.messages.filter(
    (m) => m.conversation_id === conv.id && !(m.hidden_for_user_ids || []).includes(currentUser.id)
  );
  const lastMsg = visibleMessages.at(-1) || null;
  const unreadCount = visibleMessages.filter(
    (m) => m.sender_id !== currentUser.id && !m.is_read && !m.is_deleted_for_all
  ).length;
  const productObjs = (conv.product_ids || [])
    .map((pid) => store.products.find((p) => p.id === pid))
    .filter(Boolean)
    .map((p) => ({ id: p.id, title: p.title }));

  return {
    id: conv.id,
    other_username: other?.username || "",
    other_avatar_url: other?.avatar_url || "",
    other_phone_number: other?.show_phone_on_listings ? other.phone_number || null : null,
    product: productObjs[0]?.id || null,
    product_title: productObjs[0]?.title || null,
    products: productObjs,
    unread_count: unreadCount,
    last_message: lastMsg
      ? {
          content: lastMsg.is_deleted_for_all
            ? "Ce message a été supprimé"
            : lastMsg.content
              || (lastMsg.document_name ? `Document : ${lastMsg.document_name}` : "")
              || (lastMsg.image_url ? "Photo" : "")
              || (lastMsg.voice_url ? "Message vocal" : "Message"),
          created_at: lastMsg.created_at,
          sender_username: store.users.find((u) => u.id === lastMsg.sender_id)?.username || "",
        }
      : null,
    updated_at: conv.updated_at,
    created_at: conv.created_at,
  };
}

export function syncNegotiationExpiration(neg) {
  if (!neg) return neg;
  const nowMs = Date.now();
  if (neg.status === "open" && neg.expires_at && new Date(neg.expires_at).getTime() < nowMs) {
    neg.status = "expired";
    neg.events = neg.events || [];
    neg.events.push({
      id: crypto.randomUUID(),
      kind: "expired",
      actor_username: "Système",
      amount: null,
      note: "Délai de réponse de 48 h dépassé.",
      created_at: new Date().toISOString(),
    });
  } else if (
    neg.status === "accepted" &&
    neg.reserved_until &&
    new Date(neg.reserved_until).getTime() < nowMs
  ) {
    neg.status = "expired";
    neg.events = neg.events || [];
    neg.events.push({
      id: crypto.randomUUID(),
      kind: "expired",
      actor_username: "Système",
      amount: null,
      note: "Réservation de 24 h expirée sans commande finalisée.",
      created_at: new Date().toISOString(),
    });
  }
  return neg;
}

export function serializeNegotiation(store, neg) {
  syncNegotiationExpiration(neg);
  const product = store.products.find((p) => p.id === neg.product_id);
  const variant = product?.variants?.find((v) => v.id === neg.variant_id) || null;
  const buyer = store.users.find((u) => u.id === neg.buyer_id);
  const seller = store.users.find((u) => u.id === neg.seller_id);
  const primaryImg =
    product?.images?.find((i) => i.is_primary)?.image_url ||
    product?.images?.[0]?.image_url ||
    neg.product_image ||
    null;
  const askingPrice = Number(neg.asking_price ?? product?.price ?? 0);
  const shippingCost =
    product?.sale_method === "pickup"
      ? 0
      : Number(neg.shipping_cost ?? product?.shipping_cost ?? 0);
  const proposals = (neg.events || []).filter((e) =>
    ["proposal", "counter_proposal"].includes(e.kind)
  );
  const latestProposal = proposals.at(-1) || null;
  const turnUsername =
    neg.status === "open" && latestProposal
      ? latestProposal.actor_username === buyer?.username
        ? seller?.username || ""
        : buyer?.username || ""
      : null;
  const referenceAmount = Number(neg.accepted_price ?? latestProposal?.amount ?? askingPrice);
  const savingsPercent =
    askingPrice > 0 && referenceAmount < askingPrice
      ? Math.round(((askingPrice - referenceAmount) / askingPrice) * 100)
      : 0;

  return {
    id: neg.id,
    product: neg.product_id,
    product_title: product?.title || neg.product_title || "",
    product_image: primaryImg,
    asking_price: askingPrice.toFixed(2),
    shipping_cost: shippingCost.toFixed(2),
    quantity: neg.quantity || 1,
    variant: neg.variant_id || null,
    variant_label: variant?.label || neg.variant_label || "",
    currency: neg.currency || product?.currency || "USD",
    buyer_username: buyer?.username || "",
    seller_username: seller?.username || "",
    turn_username: turnUsername,
    latest_offer_amount: latestProposal?.amount || null,
    savings_percent: savingsPercent,
    min_allowed_offer: askingPrice > 1 ? Number((askingPrice * 0.6).toFixed(2)) : 0.01,
    auto_accepted: Boolean(neg.auto_accepted),
    status: neg.status,
    accepted_price: neg.accepted_price,
    proposal_count: neg.proposal_count,
    max_proposals: neg.max_proposals || 5,
    expires_at: neg.expires_at,
    reserved_until: neg.reserved_until,
    events: neg.events || [],
    created_at: neg.created_at,
  };
}

const REPORT_STATUS_LABELS = {
  new: "Nouveau",
  under_review: "En cours d'examen",
  valid: "Fondé",
  rejected: "Rejeté",
};

export function serializeProductReport(store, r) {
  const product = store.products.find((p) => p.id === r.product_id);
  const reporter = store.users.find((u) => u.id === r.reporter_id);
  const seller = product ? store.users.find((u) => u.id === product.seller_id) : null;
  return {
    id: r.id,
    product: r.product_id,
    product_id: product?.title || r.product_id,
    reporter_username: reporter?.username || "",
    seller: seller?.id || null,
    seller_username: seller?.username || "",
    seller_is_suspended: Boolean(seller?.is_suspended),
    reason: r.reason,
    description: r.description || "",
    status: r.status,
    status_display: REPORT_STATUS_LABELS[r.status] || r.status,
    created_at: r.created_at,
  };
}

export function serializeDispute(store, d) {
  const order = store.orders.find((o) => o.id === d.order_id);
  const buyer = store.users.find((u) => u.id === d.raised_by_id);
  const seller = store.users.find((u) => u.id === d.seller_id);
  return {
    id: d.id,
    order: d.order_id,
    order_currency: order?.currency || "USD",
    raised_by: d.raised_by_id,
    raised_by_username: buyer?.username || "",
    raised_by_is_suspended: Boolean(buyer?.is_suspended),
    seller: d.seller_id,
    seller_username: seller?.username || "",
    seller_is_suspended: Boolean(seller?.is_suspended),
    reason: d.reason,
    reason_display: d.reason,
    description: d.description || "",
    status: d.status,
    resolution: d.resolution || "",
    review_notes: d.review_notes || "",
    refund_status: d.refund_status || "not_applicable",
    refund_amount: d.refund_amount ?? null,
    refund_reference: d.refund_reference || "",
    evidence_view: d.evidence_view || [],
    messages: d.messages || [],
    appeal_allowed: Boolean(d.appeal_allowed),
    appeal_deadline: d.appeal_deadline || null,
    created_at: d.created_at,
  };
}

export function serializeMessageReport(store, r) {
  const reporter = store.users.find((u) => u.id === r.reporter_id);
  const reported = store.users.find((u) => u.id === r.reported_user_id);
  const msg = store.messages.find((m) => m.id === r.message_id);
  return {
    id: r.id,
    message_id: r.message_id,
    reporter_username: reporter?.username || "",
    reported_user_id: reported?.id || null,
    reported_username: reported?.username || "",
    reported_user_is_suspended: Boolean(reported?.is_suspended),
    reason: r.reason,
    description: r.description || "",
    status: r.status,
    review_notes: r.review_notes || "",
    message_data: msg ? serializeMessage(store, msg) : null,
    created_at: r.created_at,
  };
}

const VERIFICATION_TYPE_LABELS = {
  identity: "Identité",
  business_registration: "Commerçant professionnel",
};

const LEVEL_LABELS = {
  level_0: "Profil créé",
  level_1: "E-mail vérifié",
  level_2: "Identité examinée",
  level_3: "Commerçant vérifié",
  level_4: "Historique commercial",
};

export function serializeVerificationRequest(store, reqItem) {
  const user = store.users.find((u) => u.id === reqItem.user_id);
  const docs = store.verificationDocuments
    .filter((d) => d.request_id === reqItem.id)
    .map((d) => ({
      id: d.id,
      document_type: d.document_type,
      description: d.description || "",
      file_size_mb: d.file_size_mb,
      is_valid_format: d.is_valid_format,
      download_url: `/api/v1/seller-verification/documents/${d.id}/download/`,
    }));
  const displayName = user
    ? [user.first_name, user.last_name].filter(Boolean).join(" ").trim() || user.username
    : "";

  return {
    id: reqItem.id,
    user: reqItem.user_id,
    user_display_name: displayName,
    verification_type: reqItem.verification_type,
    verification_type_display: VERIFICATION_TYPE_LABELS[reqItem.verification_type] || reqItem.verification_type,
    target_level: reqItem.target_level,
    target_level_display: LEVEL_LABELS[reqItem.target_level] || reqItem.target_level,
    status: reqItem.status,
    description: reqItem.description || "",
    seller_message: reqItem.seller_message || "",
    rejection_reason: reqItem.rejection_reason || "",
    documents: docs,
    submitted_at: reqItem.submitted_at || null,
    created_at: reqItem.created_at,
  };
}
