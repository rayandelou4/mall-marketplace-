import assert from "node:assert/strict";
import express from "express";
import { createStore } from "../server/store.js";
import {
  checkListingPublishQuota,
  checkPhotoQuota,
  registerSubscriptionRoutes,
  syncSubscriptionLifecycle,
} from "../server/subscriptions.js";
import { computeSimulationWebhookSignature } from "../server/paymentProviders.js";

process.env.SUBSCRIPTIONS_SIMULATION_ENABLED = "true";
process.env.SIMULATION_WEBHOOK_SECRET = "test_sim_secret_key_for_ci_12345";

function createTestServer() {
  const store = createStore();
  const notifications = [];
  const createNotification = (userId, type, title, body, link) => {
    notifications.push({ userId, type, title, body, link });
  };

  const seller = store.users.find((u) => !u.is_staff);
  const admin = store.users.find((u) => u.is_staff);

  const app = express();
  app.use(
    express.json({
      verify: (req, _res, buf) => {
        req.rawBody = buf.toString("utf8");
      },
    })
  );

  // Simple test auth switcher via header
  const requireAuth = (req, res, next) => {
    const role = req.headers["x-test-role"] || "seller";
    req.user = role === "admin" ? admin : seller;
    if (!req.user) return res.status(401).json({ detail: "Non authentifié." });
    return next();
  };
  const requireStaff = (req, res, next) => {
    if (req.headers["x-test-role"] !== "admin") {
      return res.status(403).json({ detail: "Admin requis." });
    }
    req.user = admin;
    return next();
  };

  const api = express.Router();
  registerSubscriptionRoutes(api, { store, requireAuth, requireStaff, createNotification });
  app.use("/api/v1", api);

  return { store, app, seller, admin, notifications, createNotification };
}

async function runTests() {
  const { store, app, seller, notifications, createNotification } = createTestServer();
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  const reqJson = async (path, { method = "GET", body, role = "seller", headers = {} } = {}) => {
    const raw = body !== undefined ? JSON.stringify(body) : undefined;
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        "Content-Type": "application/json",
        "x-test-role": role,
        ...headers,
      },
      body: raw,
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  };

  try {
    // 1. Default plans & mobile compliance (no web prices on Android/iOS)
    const webCatalog = await reqJson("/subscriptions/plans/?platform=web");
    assert.equal(webCatalog.status, 200);
    assert.equal(webCatalog.data.plans.length, 3);
    assert.equal(webCatalog.data.addons.find((a) => a.code === "buyer_plus")?.is_enabled, undefined, "Mall+ Acheteur must be disabled by default");

    const iosCatalog = await reqJson("/subscriptions/plans/?platform=ios");
    assert.equal(iosCatalog.status, 200);
    assert.equal(iosCatalog.data.plans.find((p) => p.code === "plus").price_usd_monthly, null, "Mobile API must NOT expose web prices");
    assert.ok(!iosCatalog.data.channels.some((c) => c.code === "mobile_money"), "Mobile API must NOT expose Mobile Money channel");

    // 2. Initiate simulation checkout for Mall Plus (USD monthly)
    const checkout = await reqJson("/subscriptions/checkout/", {
      method: "POST",
      body: {
        item_type: "plan",
        item_code: "plus",
        billing_cycle: "monthly",
        currency: "USD",
        channel: "simulation",
      },
    });
    assert.equal(checkout.status, 201);
    const tx = checkout.data.transaction;
    assert.equal(tx.status, "pending");
    assert.equal(Number(tx.amount), 9.99);

    // 3. Reject invalid HMAC signature
    const badSigBody = JSON.stringify({
      event_id: "evt_bad_sig",
      event_type: "succeeded",
      reference: tx.provider_reference,
      amount: 9.99,
      currency: "USD",
    });
    const badSigRes = await fetch(`${baseUrl}/webhooks/payments/simulation`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-webhook-signature": "deadbeef",
      },
      body: badSigBody,
    });
    assert.equal(badSigRes.status, 401, "Invalid HMAC signature must return 401");

    // 4. Reject tampered amount
    const tamperedBody = JSON.stringify({
      event_id: "evt_tampered_amount",
      event_type: "succeeded",
      reference: tx.provider_reference,
      amount: 0.01,
      currency: "USD",
    });
    const tamperedRes = await fetch(`${baseUrl}/webhooks/payments/simulation`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-webhook-signature": computeSimulationWebhookSignature(tamperedBody, process.env.SIMULATION_WEBHOOK_SECRET),
      },
      body: tamperedBody,
    });
    assert.ok([400, 422].includes(tamperedRes.status), `Tampered amount must be rejected, got ${tamperedRes.status}`);

    // 5. Reject tampered currency
    const tamperedCurBody = JSON.stringify({
      event_id: "evt_tampered_currency",
      event_type: "succeeded",
      reference: tx.provider_reference,
      amount: 9.99,
      currency: "CDF",
    });
    const tamperedCurRes = await fetch(`${baseUrl}/webhooks/payments/simulation`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-webhook-signature": computeSimulationWebhookSignature(tamperedCurBody, process.env.SIMULATION_WEBHOOK_SECRET),
      },
      body: tamperedCurBody,
    });
    assert.ok([400, 422].includes(tamperedCurRes.status), `Tampered currency must be rejected, got ${tamperedCurRes.status}`);

    // 6. Valid HMAC webhook activates Mall Plus
    const okBody = JSON.stringify({
      event_id: "evt_ok_001",
      event_type: "succeeded",
      reference: tx.provider_reference,
      amount: 9.99,
      currency: "USD",
    });
    const okSig = computeSimulationWebhookSignature(okBody, process.env.SIMULATION_WEBHOOK_SECRET);
    const okRes = await fetch(`${baseUrl}/webhooks/payments/simulation`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-webhook-signature": okSig },
      body: okBody,
    });
    assert.equal(okRes.status, 200);
    const meAfterPay = await reqJson("/subscriptions/me/");
    assert.equal(meAfterPay.data.effective_plan.code, "plus");

    // 7. Duplicate webhook idempotency (must only act once)
    const dupRes = await fetch(`${baseUrl}/webhooks/payments/simulation`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-webhook-signature": okSig },
      body: okBody,
    });
    assert.equal(dupRes.status, 200);
    const dupJson = await dupRes.json();
    assert.equal(dupJson.status, "duplicate", "Duplicate webhook event_id must return status: duplicate");
    assert.equal(dupJson.ignored, true, "Duplicate webhook event_id must be ignored");

    // 8. Prevent double-paying same active period on another channel
    const mmChannel = store.paymentChannels.find((c) => c.code === "mobile_money");
    if (mmChannel) mmChannel.is_enabled = true;
    const prevAgg = process.env.MOBILE_MONEY_API_URL;
    const prevKey = process.env.MOBILE_MONEY_API_KEY;
    const prevSec = process.env.MOBILE_MONEY_WEBHOOK_SECRET;
    process.env.MOBILE_MONEY_API_URL = "https://example.test/mm";
    process.env.MOBILE_MONEY_API_KEY = "test_key";
    process.env.MOBILE_MONEY_WEBHOOK_SECRET = "test_mm_secret";
    const doublePay = await reqJson("/subscriptions/checkout/", {
      method: "POST",
      body: {
        item_type: "plan",
        item_code: "plus",
        billing_cycle: "monthly",
        currency: "USD",
        channel: "mobile_money",
        network: "mpesa",
        phone_number: "+243812345678",
      },
    });
    assert.equal(doublePay.status, 409, "Cross-channel double payment must return 409");
    if (prevAgg === undefined) delete process.env.MOBILE_MONEY_API_URL;
    else process.env.MOBILE_MONEY_API_URL = prevAgg;
    if (prevKey === undefined) delete process.env.MOBILE_MONEY_API_KEY;
    else process.env.MOBILE_MONEY_API_KEY = prevKey;
    if (prevSec === undefined) delete process.env.MOBILE_MONEY_WEBHOOK_SECRET;
    else process.env.MOBILE_MONEY_WEBHOOK_SECRET = prevSec;

    // 9. Admin price update does NOT alter already-paid subscription + writes audit log
    const priceUpdate = await reqJson("/admin/subscriptions/plans/plus/", {
      method: "PATCH",
      role: "admin",
      body: { price_usd_monthly: 14.99, reason: "Ajustement tarifaire" },
    });
    assert.equal(priceUpdate.status, 200);
    const activeSub = store.userSubscriptions.find((s) => s.user_id === seller.id);
    assert.equal(Number(activeSub.paid_amount), 9.99, "Paid period amount must stay immutable after price change");
    assert.ok(store.subscriptionAuditLogs.length >= 1, "Audit log must record admin changes");

    // 10. Mobile Money reminders J-7, J-3, J-1 + 3-day grace + revert to Free & hide over-quota listings (never delete)
    // Add 7 published listings for seller (Mall Plus allows 50, Free allows 5)
    const now = Date.now();
    store.products = store.products.filter((p) => p.seller_id !== seller.id);
    for (let i = 0; i < 7; i += 1) {
      store.products.push({
        id: `test-prod-${i}`,
        seller_id: seller.id,
        category_id: store.categories[0].id,
        item_type: "product",
        title: `Produit test ${i}`,
        description: "Test",
        price: "10.00",
        currency: "USD",
        status: "published",
        moderation_status: "approved",
        is_suspended: false,
        hidden_by_quota: false,
        created_at: new Date(now - i * 1000).toISOString(),
      });
    }
    assert.equal(checkPhotoQuota(store, seller.id, 5).allowed, true, "Mall Plus allows 5 photos");
    assert.equal(checkListingPublishQuota(store, seller.id, { isNew: true }).allowed, true);

    activeSub.channel = "mobile_money";
    activeSub.current_period_end = new Date(now + 6.5 * 86400_000).toISOString();
    activeSub.reminders_sent = [];
    syncSubscriptionLifecycle(store, { createNotification, nowMs: now });
    assert.ok(notifications.some((n) => n.type === "subscription_reminder"), "J-7 reminder should fire");

    // Advance past end into grace period (1 day after end)
    activeSub.current_period_end = new Date(now - 1 * 86400_000).toISOString();
    syncSubscriptionLifecycle(store, { createNotification, nowMs: now });
    assert.equal(activeSub.status, "grace", "Expired sub should enter 3-day grace period");

    // Advance past 3-day grace period (4 days after end)
    activeSub.current_period_end = new Date(now - 4 * 86400_000).toISOString();
    activeSub.grace_period_end = new Date(now - 1 * 86400_000).toISOString();
    syncSubscriptionLifecycle(store, { createNotification, nowMs: now });
    assert.equal(activeSub.status, "expired", "Sub should expire after grace period");

    const sellerProducts = store.products.filter((p) => p.seller_id === seller.id);
    assert.equal(sellerProducts.length, 7, "Over-quota listings must NEVER be deleted");
    assert.equal(sellerProducts.filter((p) => !p.hidden_by_quota).length, 5, "Only 5 listings visible on Free plan");
    assert.equal(sellerProducts.filter((p) => p.hidden_by_quota).length, 2, "2 listings must be hidden_by_quota");
    assert.equal(checkPhotoQuota(store, seller.id, 4).allowed, false, "Free plan rejects 4 photos");

    // 11. Refund webhook revokes an active subscription
    const checkout2 = await reqJson("/subscriptions/checkout/", {
      method: "POST",
      body: {
        item_type: "plan",
        item_code: "premium",
        billing_cycle: "monthly",
        currency: "USD",
        channel: "simulation",
      },
    });
    const tx2 = checkout2.data.transaction;
    const pay2 = JSON.stringify({
      event_id: "evt_pay2",
      event_type: "succeeded",
      reference: tx2.provider_reference,
      amount: tx2.amount,
      currency: "USD",
    });
    await fetch(`${baseUrl}/webhooks/payments/simulation`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-webhook-signature": computeSimulationWebhookSignature(pay2, process.env.SIMULATION_WEBHOOK_SECRET),
      },
      body: pay2,
    });
    assert.equal((await reqJson("/subscriptions/me/")).data.effective_plan.code, "premium");

    const refund2 = JSON.stringify({
      event_id: "evt_refund2",
      event_type: "refunded",
      reference: tx2.provider_reference,
      amount: tx2.amount,
      currency: "USD",
    });
    const refRes = await fetch(`${baseUrl}/webhooks/payments/simulation`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-webhook-signature": computeSimulationWebhookSignature(refund2, process.env.SIMULATION_WEBHOOK_SECRET),
      },
      body: refund2,
    });
    assert.equal(refRes.status, 200);
    assert.equal((await reqJson("/subscriptions/me/")).data.effective_plan.code, "free", "Refund must revert plan to free");

    console.log("ALL_SUBSCRIPTION_TESTS_PASSED (11/11)");
  } finally {
    server.close();
  }
}

runTests().catch((err) => {
  console.error("TEST_FAILED:", err);
  process.exit(1);
});
