import assert from "node:assert/strict";
import crypto from "node:crypto";
import net from "node:net";
import { spawn } from "node:child_process";
import express from "express";

import { createStore, createUuid } from "../server/store.js";
import { deriveSubkey, issueTokens, verifyJwt } from "../server/auth.js";
import {
  appleIapProvider,
  isSimulationAllowed,
} from "../server/paymentProviders.js";
import { computeCheckoutQuote } from "../server/serializers.js";
import { registerSubscriptionRoutes } from "../server/subscriptions.js";

function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
    srv.on("error", reject);
  });
}

async function waitForServer(url, timeoutMs = 10_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/v1/accounts/auth-config/`);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`Server did not become ready at ${url} within ${timeoutMs}ms`);
}

function makeFakeJwt(header, payload, signature = "sig") {
  const enc = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
  return `${enc(header)}.${enc(payload)}.${signature}`;
}

async function runUnitSecurityTests() {
  // 1. Key derivation separation
  const k1 = deriveSubkey("attachment-hmac");
  const k2 = deriveSubkey("webhook-hmac");
  assert.notEqual(k1, k2, "Derived subkeys must differ per purpose");
  assert.equal(k1, deriveSubkey("attachment-hmac"), "Derived subkey must be deterministic");

  // 2. JWT algorithm & claim hardening
  const noneToken = makeFakeJwt(
    { alg: "none", typ: "JWT" },
    { user_id: "u1", token_type: "access", iss: "mall-marketplace", aud: "mall-api", exp: Math.floor(Date.now() / 1000) + 3600 },
    ""
  );
  assert.equal(verifyJwt(noneToken), null, "verifyJwt must reject alg:none");

  const hs512Token = makeFakeJwt(
    { alg: "HS512", typ: "JWT" },
    { user_id: "u1", token_type: "access", iss: "mall-marketplace", aud: "mall-api", exp: Math.floor(Date.now() / 1000) + 3600 },
    "abc"
  );
  assert.equal(verifyJwt(hs512Token), null, "verifyJwt must reject non-HS256 algorithms");

  const validSample = issueTokens({ id: "u_test", is_staff: false, token_version: 1 });
  const parts = validSample.access.split(".");
  assert.equal(parts.length, 3);
  const decoded = verifyJwt(validSample.access);
  assert.equal(decoded?.iss, "mall-marketplace");
  assert.equal(decoded?.aud, "mall-api");

  // 3. Staff tokens have shorter lifetime than standard users
  const staffTokens = issueTokens({ id: "u_staff", is_staff: true, token_version: 1 });
  const userDecoded = verifyJwt(validSample.access);
  const staffDecoded = verifyJwt(staffTokens.access);
  assert.ok(
    staffDecoded.exp - staffDecoded.iat < userDecoded.exp - userDecoded.iat,
    "Staff access token TTL must be shorter than regular user TTL"
  );

  // 4. Simulation disabled by default & blocked in production
  const prevNodeEnv = process.env.NODE_ENV;
  const prevSim = process.env.SUBSCRIPTIONS_SIMULATION_ENABLED;
  try {
    delete process.env.SUBSCRIPTIONS_SIMULATION_ENABLED;
    process.env.NODE_ENV = "test";
    assert.equal(isSimulationAllowed(), false, "Simulation must be disabled when env var is unset");

    process.env.SUBSCRIPTIONS_SIMULATION_ENABLED = "true";
    process.env.NODE_ENV = "production";
    assert.equal(isSimulationAllowed(), false, "Simulation must be disabled in production");
  } finally {
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevSim === undefined) delete process.env.SUBSCRIPTIONS_SIMULATION_ENABLED;
    else process.env.SUBSCRIPTIONS_SIMULATION_ENABLED = prevSim;
  }

  // 5. Apple IAP webhook fails closed (503) without verified X.509 signature
  let appleStatus = 0;
  try {
    await appleIapProvider.parseWebhook({
      rawBody: JSON.stringify({ signedPayload: "unsigned.payload.here" }),
      headers: {},
    });
  } catch (err) {
    appleStatus = err.statusCode;
  }
  assert.equal(appleStatus, 503, "Apple IAP webhook must fail closed with 503 until X.509 verification is wired");

  // 6. computeCheckoutQuote rejects missing product (no client price fallback)
  const store = createStore();
  const buyer = store.users.find((u) => !u.is_staff);
  let quoteErr = null;
  try {
    computeCheckoutQuote(store, buyer, [
      { product_id: "non-existent-id", quantity: 1, unit_price: 0.01, shipping_cost: 0 },
    ]);
  } catch (err) {
    quoteErr = err;
  }
  assert.ok(quoteErr && quoteErr.statusCode === 400, "computeCheckoutQuote must reject unknown product_id");

  // 7. Subscription security: duplicate purchase_token IDOR, CSV injection, RTDN 202, admin bounds
  const users = store.users.filter((u) => !u.is_staff);
  const sellerA = users[0];
  const sellerB = users[1];
  const admin = store.users.find((u) => u.is_staff);
  assert.ok(sellerA && sellerB && admin, "Expected seeded users for subscription security tests");

  const app = express();
  app.use(
    express.json({
      verify: (req, _res, buf) => {
        req.rawBody = buf.toString("utf8");
      },
    })
  );
  const requireAuth = (req, res, next) => {
    const role = req.headers["x-test-role"] || "sellerA";
    req.user = role === "admin" ? admin : role === "sellerB" ? sellerB : sellerA;
    next();
  };
  const requireStaff = (req, res, next) => {
    if (req.headers["x-test-role"] !== "admin") return res.status(403).end();
    req.user = admin;
    next();
  };
  const api = express.Router();
  registerSubscriptionRoutes(api, { store, requireAuth, requireStaff, createNotification: () => {} });
  app.use("/api/v1", api);

  const subSrv = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const subUrl = `http://127.0.0.1:${subSrv.address().port}/api/v1`;
  try {
    // 7a. CSV formula injection neutralization (stats-export reads store.orderItems)
    store.orderItems.push({
      id: createUuid(),
      order_id: createUuid(),
      seller_id: sellerA.id,
      product_title: "=HYPERLINK(\"http://evil.example\",\"click\")",
      quantity: 1,
      unit_price: "10.00",
      currency: "USD",
      status: "delivered",
      created_at: new Date().toISOString(),
    });
    store.userSubscriptions.push({
      id: createUuid(),
      user_id: sellerA.id,
      plan_code: "premium",
      channel: "manual",
      status: "active",
      current_period_start: new Date().toISOString(),
      current_period_end: new Date(Date.now() + 30 * 86_400_000).toISOString(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    const csvRes = await fetch(`${subUrl}/subscriptions/stats-export/`, {
      headers: { "x-test-role": "sellerA" },
    });
    assert.equal(csvRes.status, 200);
    assert.equal(csvRes.headers.get("x-content-type-options"), "nosniff");
    const csvText = await csvRes.text();
    assert.ok(
      csvText.includes("'=HYPERLINK"),
      "CSV export must neutralize formula-starting cells with a leading apostrophe"
    );

    // 7b. Duplicate purchase_token IDOR protection (409 for another user)
    const prevNodeEnv2 = process.env.NODE_ENV;
    const prevSim2 = process.env.SUBSCRIPTIONS_SIMULATION_ENABLED;
    const prevSimSec2 = process.env.SIMULATION_WEBHOOK_SECRET;
    process.env.NODE_ENV = "test";
    process.env.SUBSCRIPTIONS_SIMULATION_ENABLED = "true";
    process.env.SIMULATION_WEBHOOK_SECRET = "sim_test_secret_for_idor_check";
    try {
      store.subscriptionTransactions.push({
        id: createUuid(),
        user_id: sellerA.id,
        item_type: "plan",
        item_code: "plus",
        billing_cycle: "monthly",
        channel: "simulation",
        provider_reference: "tok_owned_by_seller_a",
        status: "succeeded",
        amount: "9.99",
        currency: "USD",
        created_at: new Date().toISOString(),
      });
      const idorStoreRes = await fetch(`${subUrl}/subscriptions/verify-store-purchase/`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-test-role": "sellerB" },
        body: JSON.stringify({
          channel: "simulation",
          purchase_token: "tok_owned_by_seller_a",
          product_id: "mall_plus_monthly",
          item_code: "plus",
        }),
      });
      assert.equal(idorStoreRes.status, 409, "Another user replaying purchase_token must get 409");
    } finally {
      if (prevNodeEnv2 === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = prevNodeEnv2;
      if (prevSim2 === undefined) delete process.env.SUBSCRIPTIONS_SIMULATION_ENABLED;
      else process.env.SUBSCRIPTIONS_SIMULATION_ENABLED = prevSim2;
      if (prevSimSec2 === undefined) delete process.env.SIMULATION_WEBHOOK_SECRET;
      else process.env.SIMULATION_WEBHOOK_SECRET = prevSimSec2;
    }

    // 7c. Admin bounds validation on plan patch
    const badPlanRes = await fetch(`${subUrl}/admin/subscriptions/plans/plus/`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-test-role": "admin" },
      body: JSON.stringify({ price_usd_monthly: -5 }),
    });
    assert.equal(badPlanRes.status, 400, "Admin plan patch must reject negative price");
    const badLimitRes = await fetch(`${subUrl}/admin/subscriptions/plans/plus/`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "x-test-role": "admin" },
      body: JSON.stringify({ max_photos_per_listing: "not-a-number" }),
    });
    assert.equal(badLimitRes.status, 400, "Admin plan patch must reject invalid numeric limit");

    // 7d. Mobile Money webhook rejects missing amount/currency when secret configured
    const prevMmSecret = process.env.MOBILE_MONEY_WEBHOOK_SECRET;
    process.env.MOBILE_MONEY_WEBHOOK_SECRET = "mm_test_secret_123456";
    try {
      const mmBody = JSON.stringify({
        event_id: "evt_mm_missing_amt",
        event_type: "succeeded",
        reference: "ref_nonexistent",
      });
      const sig = crypto
        .createHmac("sha256", process.env.MOBILE_MONEY_WEBHOOK_SECRET)
        .update(mmBody)
        .digest("hex");
      const mmRes = await fetch(`${subUrl}/webhooks/payments/mobile_money`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-webhook-signature": sig,
        },
        body: mmBody,
      });
      assert.ok(mmRes.status >= 400 && mmRes.status < 500, "Mobile Money webhook must reject missing amount/currency");
    } finally {
      if (prevMmSecret === undefined) delete process.env.MOBILE_MONEY_WEBHOOK_SECRET;
      else process.env.MOBILE_MONEY_WEBHOOK_SECRET = prevMmSecret;
    }

    // 7e. Google Play RTDN webhook returns 202 without mutating subscription
    const prevRtdn = process.env.GOOGLE_PLAY_RTDN_TOKEN;
    process.env.GOOGLE_PLAY_RTDN_TOKEN = "rtdn_test_token_12345";
    try {
      const rtdnTx = {
        id: createUuid(),
        user_id: sellerA.id,
        item_type: "plan",
        item_code: "plus",
        billing_cycle: "monthly",
        channel: "google_play",
        provider_reference: "tok_unverified_rtdn",
        status: "pending",
        amount: "9.99",
        currency: "USD",
        created_at: new Date().toISOString(),
      };
      store.subscriptionTransactions.push(rtdnTx);
      const beforeCount = store.userSubscriptions.length;
      const pubsubPayload = Buffer.from(
        JSON.stringify({
          subscriptionNotification: {
            notificationType: 2,
            purchaseToken: "tok_unverified_rtdn",
            subscriptionId: "mall_plus_monthly",
          },
        })
      ).toString("base64");
      const rtdnBadRes = await fetch(`${subUrl}/webhooks/payments/google_play`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: { data: pubsubPayload, messageId: "msg_rtdn_0" } }),
      });
      assert.equal(rtdnBadRes.status, 401, "Google Play RTDN without x-rtdn-token must return 401");

      const rtdnRes = await fetch(`${subUrl}/webhooks/payments/google_play`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-rtdn-token": "rtdn_test_token_12345",
        },
        body: JSON.stringify({ message: { data: pubsubPayload, messageId: "msg_rtdn_1" } }),
      });
      assert.equal(rtdnRes.status, 202, "Google Play RTDN must return 202 pending verification");
      assert.equal(rtdnTx.status, "pending", "RTDN must leave transaction pending before Play API verification");
      assert.equal(store.userSubscriptions.length, beforeCount, "RTDN must not mutate subscriptions before Play API verification");
    } finally {
      if (prevRtdn === undefined) delete process.env.GOOGLE_PLAY_RTDN_TOKEN;
      else process.env.GOOGLE_PLAY_RTDN_TOKEN = prevRtdn;
    }
  } finally {
    await new Promise((r) => subSrv.close(r));
  }
}

async function runHttpSecurityTests() {
  const port = await findFreePort();
  const baseOrigin = `http://127.0.0.1:${port}`;
  const baseUrl = `${baseOrigin}/api/v1`;
  const testJwtSecret = crypto.randomBytes(32).toString("hex");
  const testSeedPassword = crypto.randomBytes(12).toString("base64url");

  const child = spawn(process.execPath, ["server.js"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: "test",
      PORT: String(port),
      JWT_SECRET: testJwtSecret,
      SUBSCRIPTIONS_SIMULATION_ENABLED: "false",
      ALLOW_DEMO_SEED: "true",
      DEMO_SEED_PASSWORD: testSeedPassword,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  const api = async (path, { method = "GET", body, token, headers = {} } = {}) => {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, headers: res.headers, data };
  };

  try {
    await waitForServer(baseOrigin);

    // 1. Security headers & auth-config hides email_provider
    const cfgRes = await api("/accounts/auth-config/");
    assert.equal(cfgRes.status, 200);
    assert.equal(cfgRes.headers.get("x-powered-by"), null, "X-Powered-By must be disabled");
    assert.equal(cfgRes.headers.get("x-content-type-options"), "nosniff");
    assert.equal(cfgRes.headers.get("x-frame-options"), "DENY");
    assert.equal(cfgRes.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
    assert.equal("email_provider" in cfgRes.data, false, "auth-config must not leak email_provider");

    // 2. Unauthenticated visual search rejected (401)
    const vsUnauth = await api("/visual-search/search/", { method: "POST" });
    assert.equal(vsUnauth.status, 401, "Visual search must require authentication");

    // 3. Login with seeded user & test refresh rotation + reuse detection
    const testUserEmail = "amina@mall.cd";
    const loginRes = await api("/accounts/login/", {
      method: "POST",
      body: { email: testUserEmail, password: testSeedPassword },
    });
    assert.equal(loginRes.status, 200, "Seeded user login should succeed with runtime DEMO_SEED_PASSWORD");
    const firstAccess = loginRes.data.access;
    const firstRefresh = loginRes.data.refresh;

    // Rotate refresh token once
    const refresh1 = await api("/accounts/login/refresh/", {
      method: "POST",
      body: { refresh: firstRefresh },
    });
    assert.equal(refresh1.status, 200);
    assert.ok(refresh1.data.refresh && refresh1.data.refresh !== firstRefresh, "Refresh token must rotate");

    // Reusing the OLD refresh token must fail AND revoke the active session
    const replay = await api("/accounts/login/refresh/", {
      method: "POST",
      body: { refresh: firstRefresh },
    });
    assert.equal(replay.status, 401, "Reused rotated refresh token must be rejected");
    const meAfterReplay = await api("/accounts/me/", { token: refresh1.data.access });
    assert.equal(meAfterReplay.status, 401, "Replay detection must revoke active access tokens via token_version++");

    // Log back in for subsequent tests
    const reLogin = await api("/accounts/login/", {
      method: "POST",
      body: { email: testUserEmail, password: testSeedPassword },
    });
    const userToken = reLogin.data.access;
    const userNewRefresh = reLogin.data.refresh;
    assert.ok(userToken && firstAccess);

    // 4. Logout-all revokes existing tokens
    const logoutAll = await api("/accounts/logout-all/", { method: "POST", token: userToken });
    assert.equal(logoutAll.status, 200);
    const afterLogoutAll = await api("/accounts/me/", { token: userToken });
    assert.equal(afterLogoutAll.status, 401, "logout-all must invalidate active access token");
    const refreshAfterLogoutAll = await api("/accounts/login/refresh/", {
      method: "POST",
      body: { refresh: userNewRefresh },
    });
    assert.equal(refreshAfterLogoutAll.status, 401, "logout-all must invalidate active refresh token");

    // Fresh token
    const login2 = await api("/accounts/login/", {
      method: "POST",
      body: { email: testUserEmail, password: testSeedPassword },
    });
    const aliceToken2 = login2.data.access;

    // 5. Static demo OTP code "123456" must be rejected
    const badVerify = await api("/accounts/email/verify/", {
      method: "POST",
      body: { email: testUserEmail, code: "123456" },
    });
    assert.equal(badVerify.status, 400, "Static fallback OTP code must be rejected");

    const badResetVerify = await api("/accounts/password/reset/verify/", {
      method: "POST",
      body: { email: testUserEmail, code: "123456" },
    });
    assert.equal(badResetVerify.status, 400, "Static fallback password reset OTP must be rejected");

    // 6. Mass assignment blocked on seller location preferences
    const prefRes = await api("/localization/seller-location/preferences/", {
      method: "PATCH",
      token: aliceToken2,
      body: {
        show_country: false,
        is_staff: true,
        is_suspended: false,
        injected_field: "pwned",
      },
    });
    assert.equal(prefRes.status, 200);
    assert.equal(prefRes.data.show_country, false);
    assert.equal("is_staff" in prefRes.data, false, "Mass-assigned is_staff must not be persisted");
    assert.equal("injected_field" in prefRes.data, false, "Unknown fields must be ignored");

    // 7. Review without delivered order_id rejected
    const reviewRes = await api("/reviews/reviews/", {
      method: "POST",
      token: aliceToken2,
      body: { reviewed_username: "david_tech", rating: 5, comment: "Fake review" },
    });
    assert.equal(reviewRes.status, 400, "Review without delivered order_id must be rejected");

    // 8. Order validation: fractional qty & non-existent product rejected
    const badQtyOrder = await api("/orders/orders/", {
      method: "POST",
      token: aliceToken2,
      body: { items: [{ product_id: "fake", quantity: 0.5 }] },
    });
    assert.equal(badQtyOrder.status, 400, "Order with invalid product/fractional qty must be rejected");

    // 9. Message delete & message report IDOR check against non-participant conversation
    const fakeConvId = createUuid();
    const idorDelete = await api(`/messaging/conversations/${fakeConvId}/messages/`, {
      method: "DELETE",
      token: aliceToken2,
      body: { scope: "everyone", message_ids: [createUuid()] },
    });
    assert.ok(idorDelete.status === 403 || idorDelete.status === 404, "Non-participant delete message must be rejected");

    const idorReport = await api("/moderation/message-reports/", {
      method: "POST",
      token: aliceToken2,
      body: { conversation_id: fakeConvId, message_id: createUuid(), reason: "spam" },
    });
    assert.ok(idorReport.status === 403 || idorReport.status === 404, "Non-participant message report must be rejected");

    // 10. Password reset anti-enumeration returns uniform message
    const resetUnknown = await api("/accounts/password/reset/request/", {
      method: "POST",
      body: { email: "nobody-here-9999@example.invalid" },
    });
    assert.equal(resetUnknown.status, 200);
    assert.ok(resetUnknown.data.detail?.includes("Si cet e-mail existe"), "Reset request must return generic message");
  } finally {
    child.kill("SIGTERM");
  }
}

runUnitSecurityTests()
  .then(() => runHttpSecurityTests())
  .then(() => {
    console.log("ALL_SECURITY_TESTS_PASSED");
  })
  .catch((err) => {
    console.error("SECURITY_TESTS_FAILED:", err);
    process.exit(1);
  });
