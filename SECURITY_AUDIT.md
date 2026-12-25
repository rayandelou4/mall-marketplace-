# Audit de Sécurité Pré-Production — Mall Marketplace

> **Date** : 25 décembre 2026  
> **Portée** : Audit statique, durcissement applicatif (Phase 2) et tests de non-régression locaux uniquement (aucun test contre la production ou un service tiers, aucun déploiement).  
> **Statut** : Phases 0, 1 et 2 (correctifs applicatifs et tests) **terminées**. Des chantiers d'infrastructure et d'actions externes restent requis avant la mise en production (voir §9.3).

---

## 1. Résumé exécutif

L'application possède déjà des bases utiles (vérification `idToken` Google côté serveur, protection HMAC des pièces jointes de messagerie, détection de magic bytes sur `/media/upload/`, séparation `is_staff`, `token_version` lors de la suspension/rétrogradation admin, contrôle `if (__DEV__)` sur l'URL API mobile, séparation `PaymentProvider`).

Toutefois, **elle n'est pas prête pour la mise en production en l'état** en raison de plusieurs failles **Critiques** et **Élevées** :
- **Prise de compte** via le code OTP de secours codé en dur (`server.js`) lorsque l'envoi d'e-mail réel est absent, combiné à la journalisation des OTP en clair (`server/email.js`) et à un mot de passe de démonstration codé en dur pour les comptes pré-remplis dont un compte administrateur (`server/store.js`).
- **Fraude paiement / abonnement** : le webhook Apple IAP ne vérifie aucune signature cryptographique JWS (`server/paymentProviders.js`), le flux `google_play` fait confiance au payload RTDN sans interroger l'API Google Play, la simulation est activable hors `NODE_ENV=production`, et une fuite IDOR existe sur la détection de doublon `purchase_token` (`server/subscriptions.js`).
- **Biais multi-devises et intégrité commandes** (critique pour la RDC USD/CDF) : addition de paniers multi-devises USD+CDF, attribution de points de fidélité basée sur le nombre brut sans conversion de devise (10 000 CDF ≈ 1 000 points), absence de vérification de propriété produit lors de la création de promotions, `Object.assign(..., req.body)` (mass assignment), et faux avis sans preuve d'achat.
- **IDOR / contrôle d'accès** : suppression personnelle (`scope=me`) de messages dans une conversation non membre, signalement de messages hors conversation, accès non authentifié et non limité en débit aux endpoints IA payants (`/buyer-assistant/search/`, `/visual-search/search/`).
- **Absence d'infrastructure de persistance réelle et d'en-têtes HTTP de sécurité** : stockage **en mémoire** (pas PostgreSQL connecté), aucun `helmet`/CSP/HSTS/CORS allowlist/`trust proxy`, `localStorage`/`AsyncStorage` pour le jeton `refresh`.

**Comptage des constats** : **6 Critiques**, **14 Élevées**, **12 Moyennes**, **5 Faibles** (37 constats).

---

## 2. Phase 0 : Cartographie réelle du dépôt

### 2.1 Écarts entre l'architecture annoncée et le code réel

| Composant | Annoncé | Réalité constatée dans le dépôt |
| --- | --- | --- |
| Backend | Node.js / TypeScript | **Node.js + Express 4.21.2 (JavaScript ESM, pas TypeScript)** (`server.js`, `server/*.js`) |
| Base de données | PostgreSQL | **Store en mémoire (`server/store.js`)**. Un seul fichier DDL SQL existe (`server/migrations/001_subscriptions.sql`), non branché au runtime |
| Frontend Web | React, TypeScript, Vite | **React 19.1.1 + JavaScript/JSX (pas TypeScript)** + `rolldown-vite@7.1.14` + Tailwind CSS 4.3.3 (`easy_mall/`) |
| Application Mobile | React Native, Expo, Android et iOS | **React Native 0.76.9 + Expo ~52.0.0 + TypeScript ~5.3.3** (`easy_mall_mobile/`) |
| Contrôle de version | Dépôt Git | **Aucun dossier `.git` présent** (`fatal: not a git repository`). L'analyse d'historique Git pour recherche de secrets n'a pas pu être effectuée |
| Fichiers d'environnement | Variables serveur | `.env` et `easy_mall_mobile/.env` présents localement (clés vérifiées **sans afficher aucune valeur**) ; `.env.example` présent et vide de secrets |

### 2.2 Points d'entrée, rôles, données sensibles et services externes

- **Points d'entrée** :
  - API REST : `/api/v1/*` (`server.js`, `server/adminRoutes.js`, `server/subscriptions.js`)
  - WebSockets : `/ws/messaging/:conversationId/` et `/ws/negotiations/` (`server.js:4396-4477`)
  - Web SPA : `easy_mall/src/` (port Vite / build servi depuis `easy_mall/dist`)
  - Mobile : `easy_mall_mobile/src/` (cible par défaut : `https://mall-marketplace.ai.studio`)
- **Rôles** :
  - Visiteur non authentifié (lecture catalogue, recherche IA actuellement ouverte, upload `signup_avatar`)
  - Utilisateur authentifié (`req.user` — acheteur et vendeur dans un seul type de compte)
  - Administrateur / Staff (`req.user.is_staff === true`) — **aucun MFA ni séparation super-admin / modérateur / finance**
- **Données sensibles manipulées** :
  - Identifiants & sessions (`password_hash`, JWT `access`/`refresh`, codes OTP e-mail & reset, jetons Expo Push)
  - Données personnelles (nom, prénom, e-mail, téléphone, adresses privées, géolocalisation vendeur/messages)
  - Pièces justificatives KYC vendeur (cartes d'identité, RCCM stockés en mémoire dans `store.verificationDocuments`)
  - Messagerie privée, pièces jointes, litiges, preuves
  - Commandes, négociations, abonnements et transactions financières
- **Services externes détectés** :
  - Google OAuth (`google-auth-library` / `oauth2/v3/tokeninfo` / `userinfo`)
  - Resend / SMTP (`server/email.js`)
  - Gemini API (`server/ai.js`, clé `GEMINI_API_KEY` côté serveur)
  - Cloudinary (preset non signé `easy_mall_unsigned` côté client)
  - Expo Push Service (`server/push.js`)
  - Paiements abonnements : Mobile Money RDC, Google Play Billing, Apple IAP (connecteurs prêts/partiels dans `server/paymentProviders.js`)

### 2.3 État de départ (baseline avant toute modification)

| Vérification | Commande | Résultat |
| --- | --- | --- |
| Tests abonnements | `node tests/subscriptions.test.mjs` | ✅ `ALL_SUBSCRIPTION_TESTS_PASSED (11/11)` |
| Lint Web | `npm run lint` | ✅ 0 erreur, 1 warning (`ListingFormPage.jsx:147`, `react-hooks/exhaustive-deps`) |
| Build Web | `npm run build` | ✅ Succès (`built in 9.30s`), warning chunk > 500 kB (`index` 615.98 kB) |
| Typecheck Mobile | `npm --prefix easy_mall_mobile run typecheck` | ✅ `tsc --noEmit` — 0 erreur |
| Audit deps Racine | `npm audit --omit=dev` | ⚠️ 1 vulnérabilité **modérée** (`axios 1.0.0 - 1.21.1`, `GHSA-26pv-57r2-4g6r`, correctif sans rupture via `npm audit fix`) |
| Audit deps Web (`easy_mall/`) | `npm --prefix easy_mall audit --omit=dev` | ℹ️ `ENOLOCK` (pas de `package-lock.json` dédié dans `easy_mall/`, dépendances partagées/gérées au niveau racine) |
| Audit deps Mobile | `npm --prefix easy_mall_mobile audit --omit=dev` | ⚠️ **28 vulnérabilités** : **1 critique** (`tar`), **5 élevées** (`@expo/cli`, `@xmldom/xmldom`, `cacache`, `image-size`, `postcss`), **22 modérées**. `npm audit fix --force` proposerait Expo 58 (changement majeur — **non exécuté**) |

**Variables présentes dans `.env` locaux (noms uniquement, valeurs jamais affichées)** :
- `/.env` : `GEMINI_API_KEY`, `RESEND_API_KEY`, `EMAIL_FROM`, `GOOGLE_CLIENT_ID` (toutes définies).
- `/easy_mall_mobile/.env` : `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME`, `EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET` (définies) ; identifiants Google OAuth mobile vides.
- Note : `JWT_SECRET` n'est **pas** défini dans `/.env` local → fallback aléatoire généré à chaque démarrage (`server/auth.js:5`, `server.js:2978`).

### 2.4 Référentiels vérifiés (sans sous-identifiants inventés)

- **OWASP ASVS v5.0.0** (publié le 30 mai 2025, 17 chapitres, niveaux L1/L2/L3).
- **OWASP Top 10:2025** : `A01:2025 Broken Access Control` (inclut SSRF), `A02:2025 Security Misconfiguration`, `A03:2025 Software Supply Chain Failures`, `A04:2025 Cryptographic Failures`, `A05:2025 Injection`, `A06:2025 Insecure Design`, `A07:2025 Authentication Failures`, `A08:2025 Software or Data Integrity Failures`, `A09:2025 Security Logging and Alerting Failures`, `A10:2025 Mishandling of Exceptional Conditions`.
- **OWASP API Security Top 10 (2023)** (catégories `API1` à `API10`).
- **OWASP MASVS v2.1** (`MASVS-STORAGE`, `MASVS-CRYPTO`, `MASVS-AUTH`, `MASVS-NETWORK`, `MASVS-PLATFORM`, `MASVS-CODE`, `MASVS-RESILIENCE`, `MASVS-PRIVACY`).

---

## 3. Matrice d'autorisation (endpoints REST & WebSockets)

| Domaine / Endpoint | Méthode | Auth | Vérification de propriété / rôle | Observation sécurité |
| --- | --- | --- | --- | --- |
| `/media/upload/` | POST | Mixte | Auth OU `?purpose=signup_avatar` | ⚠️ Upload anonyme 3 Mo + éviction globale des 200 images (DoS) |
| `/media/:id/` | GET | Public | Aucune | OK (UUID), mais pas de suppression EXIF |
| `/accounts/auth-config/` | GET | Public | Aucune | ⚠️ Expose `email_provider` & `real_email_enabled` |
| `/accounts/google/` | POST | Public | Rate limit IP | ⚠️ Lier compte par email sans vérifier conflit `google_sub` |
| `/accounts/login/` | POST | Public | Rate limit IP | ⚠️ Rate limit en mémoire, contournable/CGNAT RDC |
| `/accounts/login/refresh/` | POST | Public (refresh) | Jeton refresh | ⚠️ Pas de rotation ni de détection de réutilisation, pas de rate limit |
| `/accounts/register/` | POST | Public | Aucune | ⚠️ Pas de rate limit + énumération e-mail/username |
| `/accounts/email/verify/`, `/email/resend/` | POST | Public | Aucune | 🔴 OTP fixe de secours si e-mail non réel ; pas de rate limit ; 404 énumère e-mail |
| `/accounts/password/reset/{request,verify,confirm}/` | POST | Public | Aucune | 🔴 OTP fixe de secours ; pas de rate limit ; reset ne révoque pas les sessions |
| `/accounts/password/change/` | POST | `requireAuth` | `req.user` | ⚠️ Ne révoque pas les autres sessions (`token_version++` manquant) |
| `/accounts/logout/` | POST | Public | Aucune | ⚠️ Blackliste seulement `refresh` (access JWT reste valide 1h) |
| `/accounts/me/` | GET/PATCH/DELETE | `requireAuth` | `req.user` | ⚠️ DELETE ne ferme pas immédiatement les WebSockets actifs |
| `/accounts/me/delete/` | POST | `requireAuth` | `req.user` | Idem |
| `/accounts/users/:username/` | GET | Public | Champs publics uniquement | OK (`serializeUser(..., false)`) |
| `/catalog/categories/`, `/catalog/products/`, `/catalog/products/:id/` | GET | Public | Filtre brouillons/suspendus/quota pour non-propriétaire/non-staff | OK |
| `/catalog/products/mine/` | GET | `requireAuth` | `req.user.id` | OK |
| `/catalog/products/` | POST | `requireAuth` | Quota abonnement | À vérifier : assainissement champs & EXIF |
| `/catalog/products/:id/` | PATCH/DELETE | `requireAuth` | Propriétaire / staff | OK |
| `/catalog/products/:id/track_activity/` | POST | Public | Aucune | ⚠️ Inflation artificielle des vues sans auth ni rate limit |
| `/catalog/products/:id/comparisons/` | GET | Public | Produit public | OK |
| `/catalog/products/:id/stock_history/` | GET | `requireAuth` | Propriétaire / staff | OK |
| `/catalog/products/:id/toggle_favorite/` | POST | `requireAuth` | `req.user.id` | ⚠️ Ne vérifie pas si le produit est publié/approuvé |
| `/catalog/{favorites,seller-favorites,saved-searches}/` | GET/POST/PATCH/DELETE | `requireAuth` | `user_id === req.user.id` | OK |
| `/localization/{countries,areas}/` | GET/POST | Public | Lecture | OK |
| `/localization/seller-location/{me,preferences}/` | GET/PUT/PATCH | `requireAuth` | `req.user.id` | 🟠 `PATCH preferences` fait `{ ...cur, ...req.body }` (mass assignment) |
| `/localization/delivery-options/`, `/:id/` | GET/POST/PATCH/DELETE | `requireAuth` | `seller_id === req.user.id` | 🔴 `PATCH` fait `Object.assign(item, req.body)` (mass assignment : peut écraser `seller_id`, `id`) |
| `/localization/pickup-locations/`, `/:id/` | GET/POST/PATCH/DELETE | `requireAuth` | `seller_id === req.user.id` | 🔴 `PATCH` fait `Object.assign(item, req.body)` |
| `/localization/addresses/`, `/:id/` | GET/POST/PATCH/DELETE | `requireAuth` | `user_id === req.user.id` | OK |
| `/promotions/mine/` | GET/POST | `requireAuth` | Entitlement + `seller_id` | 🔴 `POST` ne vérifie PAS que les `products[]` appartiennent à `req.user.id` |
| `/promotions/mine/:id/` | PATCH/DELETE | `requireAuth` | `seller_id === req.user.id` | 🔴 `PATCH` fait `Object.assign(promo, req.body)` |
| `/promotions/checkout-quote/` | POST | `requireAuth` | Calcul panier | 🟠 Fallback sur `raw.unit_price` / `raw.shipping_cost` client si produit absent |
| `/promotions/loyalty/me/` | GET | `requireAuth` | `req.user.id` | OK |
| `/orders/orders/` | GET/POST | `requireAuth` | `buyer_id === req.user.id` | 🔴 Multi-devises USD/CDF mélangés, qty fractionnelle, doublons non agrégés, pas d'idempotency key |
| `/orders/orders/:id/` | GET/DELETE | `requireAuth` | Buyer (ou staff sur GET) | OK |
| `/orders/orders/:id/cancel/` | POST | `requireAuth` | Buyer, `pending` | 🟠 Restaure variante par `variant_label` au lieu de `variant_id` |
| `/orders/orders/:id/confirm_receipt/` | POST | `requireAuth` | Buyer | 🟠 Autorise `pending → delivered` directement + points fidélité calculés sans devise |
| `/orders/my-sales/*` | GET/POST/DELETE | `requireAuth` | `seller_id` | OK (à vérifier transition stricte) |
| `/payments/config/`, `/payments/wallet/` | GET | Public / `requireAuth` | Lecture | OK |
| `/negotiations/` et actions (`accept`, `reject`, `withdraw`, `counter`) | GET/POST | `requireAuth` | Buyer / Seller | OK sur propriété ; à vérifier plancher sur `counter` |
| `/messaging/conversations/`, `/start/`, `/:id/hide/`, `/:id/messages/` | GET/POST/DELETE | `requireAuth` | `participant_ids.includes(req.user.id)` | ⚠️ Pas de limite de longueur sur `content` ; `reply_to_id` non vérifié |
| `/messaging/conversations/:id/messages/` (`DELETE`) | DELETE | `requireAuth` | **Manquant pour `scope=me` !** | 🔴 **IDOR** : tout utilisateur connecté peut masquer un message d'une conversation tierce |
| `/messaging/conversations/:id/messages/:messageId/` | PATCH | `requireAuth` | `sender_id === req.user.id`, 5 min | ⚠️ Pas de limite de longueur `content` |
| `/messaging/conversations/:id/messages/clear/` | POST | `requireAuth` | Participant | OK |
| `/messaging/attachments/:id/` | GET | Sig HMAC ou Participant | `verifyAttachmentSig` / participant | ⚠️ Secret HMAC retombe sur `JWT_SECRET` (pas de séparation de clé) |
| `/reviews/reviews/` | GET/POST | Public / `requireAuth` | Auto-évaluation bloquée uniquement | 🔴 Aucune vérification de commande/livraison réelle → faux avis illimités |
| `/notifications/*`, `/push-tokens/*` | GET/POST/PATCH/DELETE | `requireAuth` | `user_id === req.user.id` | OK (rate limit sur `/test/` seulement) |
| `/moderation/reports/` (`GET`), `/:id/decide/`, `/message-reports/` (`GET`), `/:id/review/`, `/accounts/:id/suspension/` | GET/POST | `requireStaff` | Staff | ⚠️ Pas de MFA admin ; transitions non strictes |
| `/moderation/reports/` (`POST`) | POST | `requireAuth` | Utilisateur | OK (à rate-limiter) |
| `/moderation/message-reports/` (`POST`) | POST | `requireAuth` | **Manquant !** | 🟠 **IDOR** : permet de signaler/sonder n'importe quel `message_id` hors conversation |
| `/moderation/disputes/` (`GET`/`POST`), `/:id/reply/`, `/:id/appeal/` | GET/POST | `requireAuth` | Buyer/Seller/Staff | 🟠 `appeal` ignore `appeal_allowed` / délai ; `POST` ne bloque pas les doublons sur commande annulée |
| `/moderation/disputes/:id/review/` | POST | `requireStaff` | Staff | OK |
| `/seller-verification/{levels,status,requests}` | GET/POST | Public / `requireAuth` | Propriétaire | 🟠 `target_level` non validé, `submit` accepte brouillon vide |
| `/seller-verification/requests/:id/documents/` | POST | `requireAuth` | Propriétaire | 🔴 **Aucune validation MIME/extension/magic bytes** ; stockage mémoire non borné |
| `/seller-verification/documents/:id/download/` | GET | `requireAuth` | Propriétaire / staff | OK accès, mais renvoie `doc.mimetype` fourni par le client |
| `/seller-verification/admin/verification-requests/*` | GET/POST | `requireStaff` | Staff | OK |
| `/analytics/stats/` | GET | `requireStaff` | Staff | OK |
| `/analytics/seller/` | GET | `requireAuth` | Vendeur | OK |
| `/buyer-assistant/search/` | POST | **Public (aucun auth)** | **Aucun rate limit** | 🔴 Abus de quota Gemini API / déni financier |
| `/visual-search/search/` | POST | **Public (aucun auth)** | Quota seulement si `req.user` | 🔴 Contournement total du quota mensuel en se déconnectant + abus Gemini API |
| `/seller-assistant/suggestions/` | POST | `requireAuth` | Entitlement vendeur | ⚠️ Pas de rate limit |
| `/subscriptions/{plans,poster}/` | GET | Public | Lecture | OK |
| `/subscriptions/{me,checkout,restore,boosts/activate}/` | GET/POST | `requireAuth` | `req.user.id` | OK propriété (voir validation simulation) |
| `/subscriptions/verify-store-purchase/` | POST | `requireAuth` | `req.user.id` | 🔴 Fuite IDOR d'une transaction tierce si doublon `purchase_token` ; simulation active hors prod |
| `/subscriptions/stats-export/` | GET | `requireAuth` | Entitlement Premium | 🟠 **Injection de formule CSV** sur `product_title` |
| `/subscriptions/simulate-event/` | POST | `requireAuth` | `tx.user_id === req.user.id` | 🟠 Activé automatiquement dès que `NODE_ENV !== "production"` |
| `/webhooks/payments/:provider` | POST | Signature | Par fournisseur | 🔴 **Apple JWS non vérifié**, Google RTDN sans appel API Store, simulation sans secret si env absent |
| `/admin/*` (`server/adminRoutes.js`) | GET/POST/PATCH/DELETE | `requireStaff` | Staff + `adminWriteLimiter` sur writes | ⚠️ Pas de MFA ; transitions commande libres ; restauration stock par `variant_label` |
| `/admin/subscriptions/*` | GET/PATCH/POST | `requireStaff` | Staff | 🟠 Prix/quotas/montants non validés (valeurs négatives ou types invalides acceptés) |
| **WS `/ws/negotiations/`** | Upgrade | JWT `?token=` | `token_version` + `user_id` | 🟠 Token dans l'URL (fuite logs/proxy), pas de vérif `Origin` (CSWSH), pas de rate limit |
| **WS `/ws/messaging/:id/`** | Upgrade | JWT `?token=` | `token_version` + participant | Idem |

---

## 4. Scénarios de menace prioritaires

1. **Prise de contrôle de n'importe quel compte (y compris admin)** : un attaquant vérifie `/accounts/auth-config/` pour savoir si `real_email_enabled` est `false`, déclenche `/accounts/password/reset/request/` sur l'adresse d'un compte cible et soumet le code de secours statique (`server.js:795-798, 814-817`) → réinitialisation du mot de passe et accès complet.
2. **Activation gratuite frauduleuse d'abonnements Mall Premium** : envoi d'un faux JWS non signé à `POST /api/v1/webhooks/payments/apple_iap` avec un `originalTransactionId` cible (`server/paymentProviders.js:363-379`), ou utilisation de `channel: "simulation"` si `NODE_ENV` n'est pas strictement `production`.
3. **Sabotage commercial et fraude multi-devises USD/CDF** : un vendeur A crée une promotion à 100 % visant les IDs de produits du vendeur B (`server.js:2056-2096`) ; un acheteur combine un produit USD et un produit CDF dans une même commande ou ferme une commande `pending` en `delivered` pour accumuler des points de fidélité gonflés par le montant CDF brut (`server.js:2218, 2375`).
4. **Usurpation de réputation & abus de stockage KYC** : création de faux avis 5★/1★ sans commande livrée (`server.js:3324-3349`) ; upload massif de fichiers arbitraires (exécutables/HTML) de 15 Mo dans `/seller-verification/requests/:id/documents/` jusqu'à épuisement de la RAM (`server.js:3867-3893`).
5. **Drain financier API Gemini** : appels anonymes répétés à `/api/v1/buyer-assistant/search/` et `/api/v1/visual-search/search/` sans authentification ni rate limiting (`server.js:4214-4290`).
6. **Abus admin sans MFA / persistance en mémoire** : compromission d'un seul mot de passe admin (pré-rempli faiblement dans `server/store.js` ou sans 2FA) donnant accès aux KYC, suspensions et remboursements manuels.

---

## 5. Constats détaillés

### 5.1 Tableau récapitulatif

| ID | Gravité | Confiance | Catégorie OWASP | Emplacement | Titre court |
| --- | --- | --- | --- | --- | --- |
| SEC-01 | **Critique** | Confirmé | Top 10:2025 A07 / ASVS 5.0 | `server.js:737-740, 795-798, 814-817` | Code OTP de secours statique (prise de compte universelle) |
| SEC-02 | **Critique** | Confirmé | Top 10:2025 A04, A08 / API8 | `server/paymentProviders.js:356-403` | Webhook Apple IAP : JWS décodé sans vérification cryptographique ES256 |
| SEC-03 | **Critique** | Confirmé | Top 10:2025 A07 / A02 | `server/store.js:87, 94, 135, 176, 204, 221` | Mot de passe de démonstration codé en dur (dont compte admin) + bcrypt coût 8 |
| SEC-04 | **Critique** | Confirmé | Top 10:2025 A01 / API1, API3 | `server.js:2056-2103, 1857, 1888, 1923` | Mass assignment (`Object.assign`) et création de promos sur produits d'autrui |
| SEC-05 | **Critique** | Confirmé | Top 10:2025 A01 / A06 / API6 | `server/subscriptions.js:1049-1129`, `server/paymentProviders.js:240-318, 439-450` | Paiements stores non vérifiés, fuite IDOR doublon `purchase_token` et simulation permissive |
| SEC-06 | **Critique** | Confirmé | Top 10:2025 A06 / API4 | `server.js:4214-4290` | Endpoints IA (texte & vision) accessibles sans authentification ni rate limiting |
| SEC-07 | **Élevée** | Confirmé | Top 10:2025 A01 / API1 | `server.js:3240-3278` | IDOR sur `DELETE /messaging/conversations/:id/messages/` (`scope=me`) |
| SEC-08 | **Élevée** | Confirmé | Top 10:2025 A06 / A08 | `server.js:2131-2380`, `server/serializers.js:219-220` | Failles d'intégrité commandes : multi-devises USD/CDF, qty fractionnelle, doublons stock, points fidélité faussés, `confirm_receipt` depuis `pending` |
| SEC-09 | **Élevée** | Confirmé | Top 10:2025 A05 / A08 | `server.js:3867-3893, 3991` | Upload KYC sans validation de format/contenu et sans limite globale de mémoire |
| SEC-10 | **Élevée** | Confirmé | Top 10:2025 A07 / A09 | `server/email.js:169, 188` | Journalisation en clair des codes OTP de vérification et de réinitialisation |
| SEC-11 | **Élevée** | Confirmé | Top 10:2025 A07 / ASVS 5.0 | `server/auth.js:5, 178-214`, `server.js:588-605, 805-846` | JWT sans vérif `alg`/`iss`/`aud`, pas de rotation refresh, sessions non révoquées au reset/changement mdp, secret aléatoire si env absent |
| SEC-12 | **Élevée** | Confirmé | Top 10:2025 A07 / API4 | `server.js:607-826`, `server/adminRoutes.js:5-24` | Absence de rate limit sur inscription/OTP/reset/refresh + rate limiter mémoire contournable (et risque CGNAT RDC) |
| SEC-13 | **Élevée** | Confirmé | Top 10:2025 A07 | `server/auth.js`, `server/adminRoutes.js` | Aucun MFA pour les comptes administrateurs (`is_staff`) |
| SEC-14 | **Élevée** | Confirmé | Top 10:2025 A01 / A06 | `server.js:3324-3349` | Faux avis illimités sans vérification de commande réelle |
| SEC-15 | **Élevée** | Confirmé | Top 10:2025 A01 / A10 | `server.js:382-457` | Upload anonyme `signup_avatar` + éviction globale des 200 images (DoS) |
| SEC-16 | **Élevée** | Confirmé | Top 10:2025 A02 | `server.js:1-102, 4393-4483` | Absence d'en-têtes HTTP de sécurité (`helmet`, CSP, HSTS), CORS allowlist et `trust proxy` |
| SEC-17 | **Élevée** | Confirmé | MASVS-STORAGE / Top 10:2025 A04 | `easy_mall_mobile/src/lib/apiClient.ts:23, 70`, `easy_mall/src/lib/apiClient.js` | Jeton `refresh` stocké en clair dans `AsyncStorage` (mobile) et `localStorage` (web) |
| SEC-18 | **Élevée** | Confirmé | Top 10:2025 A03 | `easy_mall_mobile/package-lock.json` | 1 vulnérabilité critique (`tar`) et 5 élevées (`@expo/cli`, `@xmldom/xmldom`, `cacache`, `image-size`, `postcss`) côté mobile |
| SEC-19 | **Élevée** | Confirmé | Top 10:2025 A06 / A02 | `server/store.js`, `server.js:86` | Persistance uniquement en mémoire vive (aucune transaction DB ACID, perte totale au redémarrage) |
| SEC-20 | **Élevée** | Confirmé | Top 10:2025 A01 (SSRF) | `server/ai.js:64-90` | Protection SSRF incomplète (pas de résolution DNS, pas d'IPv6 mappé `::ffff:`, redirections suivies) |
| SEC-21 | **Moyenne** | Confirmé | Top 10:2025 A01 / API1 | `server.js:3713-3729` | Signalement de message sans vérifier la participation à la conversation (IDOR/oracle) |
| SEC-22 | **Moyenne** | Confirmé | Top 10:2025 A05 | `server/subscriptions.js:1185-1205` | Injection de formule CSV dans l'export des statistiques vendeur |
| SEC-23 | **Moyenne** | Confirmé | Top 10:2025 A06 / API3 | `server/subscriptions.js:1334-1476` | Admin abonnements : absence de validation de bornes/types sur prix, quotas et montants manuels |
| SEC-24 | **Moyenne** | Confirmé | Top 10:2025 A06 / A01 | `server.js:3533-3583, 3687-3707` | Litiges : doublons possibles, appel autorisé même si `appeal_allowed=false` |
| SEC-25 | **Moyenne** | Confirmé | Top 10:2025 A06 | `server.js:3850-3901` | Vérification vendeur : `target_level` non validé, soumission de brouillon vide possible |
| SEC-26 | **Moyenne** | Confirmé | Top 10:2025 A01 / A07 | `server.js:4396-4477` | WebSockets : JWT dans l'URL (`?token=`), absence de vérification `Origin` (CSWSH) et de rate limit |
| SEC-27 | **Moyenne** | Confirmé | Top 10:2025 A07 | `server.js:460-473, 617-622, 734` | Divulgation d'état interne (`email_provider`, `real_email_enabled`) et énumération de comptes |
| SEC-28 | **Moyenne** | Confirmé | Top 10:2025 A07 | `server.js:481-540` | Google OAuth : rapprochement par e-mail sans verrouillage strict du `google_sub` existant |
| SEC-29 | **Moyenne** | Confirmé | Top 10:2025 A01 | `server.js:301-309, 2864, 3192-3198, 3233, 3335` | Absence de bornes de longueur sur messages/avis, `reply_to_id` et coordonnées GPS non validés, `data:image` jusqu'à 2,5 Mo |
| SEC-30 | **Moyenne** | Confirmé | MASVS-PRIVACY / Top 10:2025 A04 | `server/push.js:220-238` | Contenu sensible (messages, litiges) envoyé intégralement dans le texte des notifications push |
| SEC-31 | **Moyenne** | Confirmé | Top 10:2025 A04 | `server.js:2978` | Réutilisation de `JWT_SECRET` comme secret HMAC des pièces jointes de messagerie |
| SEC-32 | **Moyenne** | Confirmé | Top 10:2025 A02 | `server/auth.js:57, 63`, `easy_mall/src/lib/cloudinary.js:4-6`, `easy_mall_mobile/app.config.js:50-52` | Cloud name et preset Cloudinary non signé codés en dur (risque d'abus de quota stockage) |
| SEC-33 | **Faible** | Confirmé | Top 10:2025 A03 | `package.json` (`axios`) | Dépendance `axios` modérément vulnérable (`GHSA-26pv-57r2-4g6r`) |
| SEC-34 | **Faible** | Confirmé | Top 10:2025 A01 | `server.js:1598-1618` | `toggle_favorite` accepte des IDs de produits non publiés/suspendus |
| SEC-35 | **Faible** | Confirmé | Top 10:2025 A06 | `server.js:1511-1530` | `track_activity` public sans rate limit (biais analytique) |
| SEC-36 | **Faible** | Confirmé | Top 10:2025 A04 / MASVS-CODE | `easy_mall/src/pages/AuthPage.jsx:71` | Usage de `containerRef.current.innerHTML = ""` (sans entrée utilisateur directe, bonne hygiène : utiliser `replaceChildren()`) |
| SEC-37 | **Faible** | Confirmé | Top 10:2025 A09 | `server.js:219-239, 972-1041` | Journal d'audit admin en mémoire (plafonné à 500 entrées, perdu au redémarrage) et suppression de compte ne fermant pas les WebSockets actifs |

---

### 5.2 Fiches détaillées des constats Critiques et Élevés

#### SEC-01 — Code OTP de secours statique (Critique, Confirmé)
- **Fichier** : `server.js:737-740, 795-798, 814-817` (et logique côté client `easy_mall/src/pages/AuthPage.jsx`).
- **Scénario** : Lorsque `!isRealEmailConfigured()`, n'importe quel compte (y compris administrateur) peut valider son e-mail ou réinitialiser son mot de passe via un code statique fixe à 6 chiffres.
- **Correction** : Supprimer totalement le code statique de secours dans le code serveur. En développement local uniquement, exiger un flag explicite `ALLOW_DEV_OTP_CONSOLE=true` hors production, jamais un code fixe.
- **Risque de régression** : Moyen (les tests locaux devront lire le code généré ou mocker l'envoi d'e-mail).

#### SEC-02 — Webhook Apple IAP sans vérification JWS (Critique, Confirmé)
- **Fichier** : `server/paymentProviders.js:356-403` et `server/subscriptions.js:1223-1301`.
- **Scénario** : `parseWebhook` découpe le JWS par `.` et fait un `base64url` decode de `parts[1]` sans vérifier ni l'en-tête `x5c`, ni la signature ES256, ni la chaîne jusqu'à Apple Root CA G3. Un attaquant peut forger une notification `SUBSCRIBED` / `DID_RENEW`.
- **Correction** : Rejeter (`503`/`401`) tout webhook Apple tant que la vérification cryptographique X.509/ES256 (chaîne `x5c` + Apple Root CA G3 + `bundleId`) n'est pas implémentée (ex. via la bibliothèque officielle `@apple/app-store-server-library` ou vérification Node `crypto`). Exiger également `amount` non nul sur les webhooks Mobile Money.
- **Risque de régression** : Faible (les webhooks Apple prod ne sont pas encore actifs).

#### SEC-03 — Mot de passe de démonstration codé en dur + bcrypt coût 8 (Critique, Confirmé)
- **Fichier** : `server/store.js:87, 94, 135, 176, 204, 221` *(valeur non affichée conformément aux règles)*.
- **Type de secret** : Mot de passe de démonstration partagé en clair dans le code source, utilisé pour les comptes pré-remplis dont un compte `is_staff: true`.
- **Action immédiate demandée** : Considérer tout mot de passe de démonstration comme compromis, ne jamais réutiliser ce mot de passe ailleurs, et ne pas pré-seeder de compte administrateur avec mot de passe codé en dur en production.
- **Correction** : Conditionner le seed démo à `NODE_ENV !== "production"` avec un mot de passe généré aléatoirement ou issu de l'environnement (`DEMO_SEED_PASSWORD`). Porter le facteur de coût `bcrypt` de `8` à `12`.
- **Risque de régression** : Faible (documenter la création de compte admin via variable/CLI hors code).

#### SEC-04 — Mass assignment & promos sur produits d'autrui (Critique, Confirmé)
- **Fichier** : `server.js:1857, 1888, 1923, 2056-2103`.
- **Scénario** :
  - `PATCH /localization/delivery-options/:id/`, `/pickup-locations/:id/` et `/promotions/mine/:id/` appellent `Object.assign(item, req.body)` permettant d'écraser `id`, `seller_id`, `is_active`, etc.
  - `POST /promotions/mine/` accepte des `products[]` arbitraires sans vérifier `product.seller_id === req.user.id` ni borner `value` (remise > 100 % ou négative) ni valider `discount_type`.
- **Correction** : Whitelist stricte de champs sur chaque `PATCH`, vérification `product.seller_id === req.user.id` sur chaque ID de `products[]`, validation stricte des enums (`discount_type`) et des bornes numériques (`percentage` dans `]0, 90]` ou selon règle métier).
- **Risque de régression** : Faible.

#### SEC-05 — Paiements stores, fuite IDOR doublon `purchase_token` et simulation (Critique, Confirmé)
- **Fichier** : `server/subscriptions.js:1049-1129, 1208-1220`, `server/paymentProviders.js:83-88, 240-318, 439-450`.
- **Scénario** :
  - En cas de `purchase_token` déjà vu, `verify-store-purchase` retourne `transaction: existing` **sans vérifier `existing.user_id === req.user.id`** (fuite de métadonnées d'un autre client).
  - `isSimulationAllowed()` retourne `true` automatiquement dès que `NODE_ENV !== "production"` (un oubli de `NODE_ENV=production` en déploiement rend les abonnements gratuits).
  - `googlePlayProvider.parseWebhook` retourne `mustFetchFromStoreApi: true` au lieu d'interroger effectivement l'API Google Play Developer côté serveur.
  - `simulationProvider.parseWebhook` ignore la signature si `SIMULATION_WEBHOOK_SECRET` est vide.
- **Correction** : Ne jamais retourner `existing` si `existing.user_id !== req.user.id` (renvoyer `409`). Passer `isSimulationAllowed()` à **false par défaut** (activable uniquement avec `SUBSCRIPTIONS_SIMULATION_ENABLED=true` ET `NODE_ENV !== "production"`). Exiger `SIMULATION_WEBHOOK_SECRET` si webhook simulation activé. Ne pas valider Google Play tant que la vérification OIDC + appel API `androidpublisher` n'est pas réel.
- **Risque de régression** : Faible (les tests `subscriptions.test.mjs` devront passer explicitement le flag simulation).

#### SEC-06 — Endpoints IA ouverts sans authentification ni rate limit (Critique, Confirmé)
- **Fichier** : `server.js:4214-4290`.
- **Scénario** : `POST /buyer-assistant/search/` et `POST /visual-search/search/` invoquent `GEMINI_API_KEY` sans `requireAuth` et sans rate limiter. De plus, un utilisateur peut contourner le quota mensuel de recherche visuelle simplement en ne transmettant pas de jeton Bearer.
- **Correction** : Imposer `requireAuth` (au minimum sur `/visual-search/search/` pour faire respecter le quota mensuel) ou rate limiting strict + budget/plafond quotidien par utilisateur et par IP, plus validation des magic bytes sur l'image uploadée à `/visual-search/search/` et cap de longueur sur `message`.
- **Risque de régression** : Moyen (si l'assistant d'achat invité doit rester public, conserver un accès rate-limité strict côté serveur).

#### SEC-07 — IDOR sur suppression personnelle de messages (Élevée, Confirmé)
- **Fichier** : `server.js:3240-3278`.
- **Scénario** : Sur `DELETE /messaging/conversations/:id/messages/` sans `scope=all`, aucune vérification `conv.participant_ids.includes(req.user.id)` n'est effectuée. Tout utilisateur authentifié connaissant un `conversation_id` et un `message_id` peut masquer ce message et diffuser un événement `messages_hidden` dans le WebSocket de la conversation.
- **Correction** : Charger d'abord `conv` avec `participant_ids.includes(req.user.id)` et retourner `404` sinon.
- **Risque de régression** : Nul.

#### SEC-08 — Intégrité commandes, multi-devises USD/CDF et fidélité (Élevée, Confirmé)
- **Fichier** : `server.js:2131-2380`, `server/serializers.js:219-220`, `server/adminRoutes.js:575-577`.
- **Scénario** :
  - `qty` autorise des décimaux (`1.5`) ou `Infinity`.
  - Plusieurs lignes du même `product_id`/`variant_id` ne sont pas agrégées avant le contrôle de stock → stock négatif possible.
  - Les lignes d'un même vendeur ayant des devises différentes (USD et CDF) sont additionnées sous `lines[0].product.currency` (`server.js:2218`), et `grandTotal` somme USD + CDF (`server.js:2305`).
  - `computeCheckoutQuote` (`server/serializers.js:219-220`) retombe sur `raw.unit_price` / `raw.shipping_cost` envoyés par le client si le produit est introuvable.
  - `confirm_receipt` autorise `pending → delivered` directement et attribue `Math.floor(total_amount / 10)` points sans tenir compte de la devise (USD vs CDF).
  - Restauration de stock par `variant_label` au lieu de `variant_id`.
  - Arithmétique flottante et absence de clé d'idempotence (`idempotency_key`).
- **Correction** : Imposer `Number.isInteger(qty) && qty >= 1`, agréger les quantités par `(product_id, variant_id)`, rejeter les paniers/commandes multi-devises mélangées, supprimer tout fallback sur les prix clients, calculer en centimes/entiers, exiger `shipped` avant `confirm_receipt` (ou mode remise en main propre validé par code), calculer les points fidélité selon la devise (taux configurable par devise), restaurer par `variant_id`, ajouter `Idempotency-Key`.
- **Risque de régression** : Moyen (vérifier les écrans panier/checkout web et mobile).

#### SEC-09 — Upload KYC sans validation de fichier ni borne mémoire (Élevée, Confirmé)
- **Fichier** : `server.js:3867-3893, 3991`.
- **Scénario** : Acceptation de tout fichier jusqu'à 15 Mo (`.html`, `.exe`, scripts, fichiers corrompus), confiance dans `req.file.mimetype`/`originalname`, stockage en mémoire vive sans quota global ni expiration, et restitution du `doc.mimetype` fourni par le client au téléchargement.
- **Correction** : Réutiliser `detectRasterImageMime` + détection magic bytes PDF (`%PDF-`), whitelist stricte d'extensions/MIME, plafond de fichiers par demande (ex. 5 max) et par utilisateur, stockage chiffré hors mémoire (objet privé S3/R2 en production avec URL signée courte durée), suppression EXIF/GPS sur images. Note : **aucun antivirus** n'est intégré dans ce dépôt (à prévoir avant la mise en production KYC).
- **Risque de régression** : Faible.

#### SEC-10 — Journalisation d'OTP en clair (Élevée, Confirmé)
- **Fichier** : `server/email.js:169, 188`.
- **Scénario** : `console.info` écrit l'adresse e-mail et le code OTP complet en clair dans les logs serveur.
- **Correction** : Supprimer l'affichage des codes OTP en clair dans les logs (journaliser uniquement un événement masqué : type d'envoi, provider, hash/domaine).
- **Risque de régression** : Nul.

#### SEC-11 — Faiblesses JWT & gestion des sessions (Élevée, Confirmé)
- **Fichier** : `server/auth.js:5, 178-214`, `server.js:588-605, 805-846`.
- **Scénario** :
  - `verifyJwt` ne vérifie pas l'en-tête `alg === "HS256"`, `iss` ni `aud`.
  - `/accounts/login/refresh/` ne fait pas de rotation de refresh token et ne détecte pas la réutilisation d'un jeton révoqué.
  - La réinitialisation ou le changement de mot de passe n'incrémente pas `token_version` (les sessions déjà compromises restent actives).
  - `/accounts/logout/` ne révoque que le `refresh` (pas `token_version++` ni fermeture WebSocket).
  - En production, si `JWT_SECRET` est absent, un secret aléatoire est généré à chaque boot.
- **Correction** : Exiger `JWT_SECRET` en production (refuser de démarrer sinon), valider `alg`/`iss`/`aud`, implémenter rotation des refresh tokens avec famille de jetons, incrémenter `token_version` + fermer WebSockets lors du reset/changement mdp et proposer « déconnecter tous mes appareils ».
- **Risque de régression** : Moyen (les clients web/mobile devront bien sauvegarder le nouveau `refresh` retourné lors de la rotation).

#### SEC-12 — Rate limiting manquant et fragile (Élevée, Confirmé)
- **Fichier** : `server.js:607-826`, `server/adminRoutes.js:5-24`.
- **Scénario** : Pas de rate limit sur `/register/`, `/email/verify/`, `/email/resend/`, `/password/reset/*`, `/login/refresh/`. Le limiteur mémoire de `adminRoutes.js` évince les plus anciens buckets dès 2 000 entrées (contournable) et se base uniquement sur `req.ip` (problématique en RDC derrière CGNAT mobile Vodacom/Orange/Airtel où de nombreux utilisateurs légitimes partagent une IP).
- **Correction** : Combiner clé par **compte/e-mail + IP** avec backoff progressif, plafond de tentatives par code OTP (ex. 5 max puis invalidation du code), et migration vers Redis/PostgreSQL dès la mise en production multi-instances.
- **Risque de régression** : Faible.

#### SEC-13 — Absence de MFA administrateur (Élevée, Confirmé)
- **Fichier** : `server/auth.js`, `server/adminRoutes.js`.
- **Correction** : Implémenter TOTP (2FA) obligatoire pour les comptes `is_staff`, durées de session admin plus courtes, ré-authentification sur actions sensibles (promotion staff, remboursement, activation manuelle d'abonnement), et séparation des rôles (modérateur / support / finance / super-admin).
- **Risque de régression** : Moyen (nécessite UI d'enrôlement TOTP web).

#### SEC-14 — Faux avis sans preuve d'achat (Élevée, Confirmé)
- **Fichier** : `server.js:3324-3349`.
- **Correction** : Exiger un `order_id` valide appartenant à `req.user.id` en tant qu'acheteur (avec statut `delivered` et vendeur correspondant), empêcher les doublons d'avis par commande, forcer `rating` entier entre 1 et 5.
- **Risque de régression** : Faible.

#### SEC-15 — Upload anonyme `signup_avatar` + éviction globale (Élevée, Confirmé)
- **Fichier** : `server.js:382-457`.
- **Scénario** : Un attaquant peut uploader 200 images anonymes de 3 Mo pour évincer toutes les images légitimes des annonces existantes.
- **Correction** : Séparer les buckets (`signup_avatars` temporaires avec TTL court vs médias authentifiés), ne jamais évincer les images déjà référencées par une annonce ou un utilisateur, supprimer les métadonnées EXIF/GPS.
- **Risque de régression** : Faible.

#### SEC-16 — En-têtes HTTP, CORS et `trust proxy` absents (Élevée, Confirmé)
- **Fichier** : `server.js:1-102, 4393-4483`.
- **Correction** : Configurer `trust proxy` explicitement selon le reverse proxy réel, ajouter les en-têtes de sécurité (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Strict-Transport-Security` en HTTPS, `Content-Security-Policy` stricte), et restreindre CORS à une allowlist d'origines explicite (`APP_PUBLIC_URL`, web prod).
- **Risque de régression** : Moyen (tester la CSP avec Google Sign-In et Cloudinary).

#### SEC-17 — Stockage des jetons de session (Web & Mobile) (Élevée, Confirmé)
- **Fichier** : `easy_mall_mobile/src/lib/apiClient.ts:23, 70`, `easy_mall/src/lib/apiClient.js`.
- **Correction** :
  - Mobile : installer `expo-secure-store` (compatible Expo 52) pour stocker le jeton `refresh` (Keychain iOS / Keystore Android) au lieu d'`AsyncStorage`.
  - Web : migrer le jeton `refresh` vers un cookie `HttpOnly`, `Secure`, `SameSite=Lax/Strict` (avec protection CSRF appropriée).
- **Risque de régression** : Moyen (à tester sur Web, Android et iOS).

#### SEC-18 — Vulnérabilités de dépendances (Élevée, Confirmé)
- **Constat** : `easy_mall_mobile` présente 1 vulnérabilité critique (`tar`) et 5 élevées (`@expo/cli`, `@xmldom/xmldom`, `cacache`, `image-size`, `postcss`), essentiellement dans la chaîne de build Expo CLI / prebuild. Racine a 1 modérée (`axios`).
- **Correction** : Mettre à jour `axios` côté racine (mineur/patch sans `--force`). Planifier la montée de version mineure/majeure Expo 52 → version corrigée avec tests complets (non appliquée automatiquement car changement majeur).
- **Risque de régression** : Élevé pour la montée Expo majeure (à tester sur branche dédiée).

#### SEC-19 — Persistance en mémoire vive (Élevée, Confirmé)
- **Fichier** : `server/store.js`, `server.js:86`.
- **Constat** : Toutes les données (utilisateurs, commandes, paiements, KYC, journaux d'audit, idempotence webhooks) sont stockées en mémoire vive Node.js et perdues à chaque redémarrage, sans transactions ni verrous atomiques (`SELECT FOR UPDATE` sur stocks et paiements).
- **Correction** : Connecter PostgreSQL (avec migrations réversibles versionnées) avant toute mise en production, en incluant `orders`, `stock_movements`, `subscriptions`, `subscription_transactions`, `webhook_events` (contrainte `UNIQUE(provider, event_id)`), `audit_logs` et `refresh_tokens`.
- **Risque de régression** : Élevé (chantier d'infrastructure majeur).

#### SEC-20 — Durcissement SSRF sur `fetchSafeHttpsImagePart` (Élevée, Confirmé)
- **Fichier** : `server/ai.js:64-90`.
- **Correction** : Résoudre l'IP via DNS avant `fetch`, bloquer plages privées/loopback/link-local/metadata IPv4 **et** IPv6 (`::1`, `fc00::/7`, `fe80::/10`, `::ffff:*`), passer `redirect: "error"` et restreindre si possible à une allowlist de domaines (ex. `res.cloudinary.com`).
- **Risque de régression** : Faible.

*(Les constats Moyens SEC-21 à SEC-32 et Faibles SEC-33 à SEC-37 sont tous tracés dans le tableau récapitulatif ci-dessus et seront corrigés de manière ciblée dans les lots correspondants.)*

---

## 6. Points à vérifier juridiquement (Code du numérique RDC — *ordonnance-loi n° 23/010 du 13 mars 2023*)

> **Avertissement important** : cet audit est exclusivement technique et **ne constitue pas une déclaration de conformité légale**. Les points ci-dessous doivent être revus par un conseil juridique qualifié en RDC (et selon les pays ciblés à l'international).

- **Base légale, finalité et consentement** : vérifier les mentions d'information lors de l'inscription, de la géolocalisation, de l'envoi de pièces KYC et de la recherche par image (traitement IA externe via Gemini).
- **Minimisation et durées de conservation** : définir une durée de rétention et une purge automatique des pièces d'identité KYC après vérification, des logs IP et des conversations/commandes après suppression de compte (actuellement `DELETE /accounts/me/` laisse subsister `orders`, `messages`, `reviews` en mémoire).
- **Droits des personnes** : prévoir un mécanisme d'export de données personnelles (portabilité / accès), de rectification et d'effacement traçable (à aligner avec les obligations comptables pour les commandes).
- **Transferts transfrontaliers** : les données transitent actuellement par des services hors RDC (hébergement app, Gemini, Resend, Cloudinary, Expo Push). Vérifier les autorisations/garanties requises.
- **Notification de violation de données & sécurité** : formaliser la procédure interne de notification et la journalisation d'accès aux documents KYC.
- **Contrats commerciaux & paiements** : vérifier les conditions générales (CGU/CGV), mentions légales, politique de remboursement/médiation litiges et conformité fiscale/agrément de l'agrégateur Mobile Money retenu.

---

## 7. Checklist infrastructure hors dépôt (à vérifier par vos soins)

Ces éléments ne figurent pas dans ce dépôt et n'ont **pas** pu être vérifiés :
- Base de données PostgreSQL : non exposée publiquement (réseau privé uniquement), chiffrement TLS en transit, comptes applicatifs à moindre privilège (pas de superuser).
- Sauvegardes chiffrées automatiques + **test de restauration régulier**.
- TLS / HTTPS strict (redirection HTTP→HTTPS, renouvellement certificats automatique, HSTS).
- Reverse proxy (Nginx / Caddy / Cloudflare) : configuration fidèle de `X-Forwarded-For` alignée avec `trust proxy`, limites de taille de corps et de débit réseau.
- Pare-feu serveur (ports 80/443 seuls ouverts), accès SSH par clé uniquement (pas de mot de passe root), fail2ban / alertes.
- Rotation et stockage des secrets dans un gestionnaire dédié (jamais dans Git ni en variables publiques `VITE_`/`EXPO_PUBLIC_`).
- Politique de monitoring/alerting sur pics 401/403/429, erreurs webhook paiement et accès admin.
- Antivirus / analyse de fichiers asynchrone avant exposition interne des justificatifs KYC téléversés.

---

## 8. Plan de correction proposé pour la Phase 2 (7 lots)

Chaque lot suivra la boucle : **test de reproduction qui échoue → correctif minimal → tests de non-régression + lint + typecheck + build → mise à jour de `SECURITY_AUDIT.md`**.

1. **Lot 1 — Secrets exposés** : suppression du fallback OTP statique (`SEC-01`), suppression des OTP dans les logs (`SEC-10`), retrait du mot de passe démo en dur hors dev + bcrypt coût 12 (`SEC-03`), séparation de `ATTACHMENT_SECRET` (`SEC-31`), exigence `JWT_SECRET` strict en production (`SEC-11` partiel).
2. **Lot 2 — Autorisations (IDOR / mass assignment)** : whitelists strictes sur `delivery-options`, `pickup-locations`, `promotions/mine`, `seller-location/preferences` (`SEC-04`), ownership `products[]` dans les promos (`SEC-04`), contrôle participant sur `DELETE messages` (`SEC-07`), `message-reports` (`SEC-21`), `toggle_favorite` (`SEC-34`), vérification `purchase_token` sur doublon (`SEC-05` partiel).
3. **Lot 3 — Authentification et sessions** : validation `alg`/`iss`/`aud` JWT, rotation refresh tokens, révocation `token_version++` + fermeture WS sur reset/changement mdp/logout-all/suppression compte (`SEC-11`, `SEC-37`), rate limiting durci compte+IP sur auth/OTP/reset/refresh (`SEC-12`), anti-énumération (`SEC-27`), verrouillage `google_sub` OAuth (`SEC-28`), plan/fondations TOTP admin (`SEC-13`).
4. **Lot 4 — Argent, abonnements et commandes** : blocage strict des webhooks Apple non vérifiés & simulation off par défaut (`SEC-02`, `SEC-05`), validation bornes admin abonnements (`SEC-23`), correctifs panier/commandes multi-devises USD/CDF, quantités entières, agrégation stock, retrait fallback prix client, `confirm_receipt`, fidélité par devise, `variant_id`, idempotency key (`SEC-08`), preuves d'achat sur avis (`SEC-14`), validation litiges (`SEC-24`).
5. **Lot 5 — Entrées, IA et fichiers** : auth/rate limit + magic bytes sur endpoints IA (`SEC-06`), validation stricte magic bytes PDF/image & bornes sur KYC (`SEC-09`, `SEC-25`), séparation buckets/éviction médias (`SEC-15`), durcissement SSRF DNS/IPv6/redirect (`SEC-20`), assainissement CSV formula injection (`SEC-22`), bornes longueurs messages/avis & `reply_to_id` (`SEC-29`).
6. **Lot 6 — Web et mobile** : `expo-secure-store` pour refresh token mobile (`SEC-17`), hygiène `innerHTML` → `replaceChildren` (`SEC-36`), masquage données sensibles dans notifications push (`SEC-30`), stratégie cookie `HttpOnly` web (`SEC-17` option selon topologie de déploiement), mise à jour mineure `axios` (`SEC-33`).
7. **Lot 7 — Journaux, en-têtes et infrastructure** : en-têtes de sécurité (`helmet`/CSP/HSTS), CORS allowlist, `trust proxy` (`SEC-16`), durcissement WebSocket `Origin` + rate limit (`SEC-26`), plan de migration PostgreSQL réversible (`SEC-19`) et documentation de rotation de secrets & déploiement.

---

## 9. Rapport d'exécution Phase 2 & Vérification finale

### 9.1 Statut par constat (`SEC-01` à `SEC-37`)

| ID | Statut | Synthèse de la mesure appliquée |
| --- | --- | --- |
| SEC-01 | ✅ Corrigé | Code OTP de secours statique supprimé côté serveur (`server.js`) et messages/placeholders démo retirés sur Web (`AuthPage.jsx`) et Mobile (`AuthScreen.tsx`). |
| SEC-02 | ✅ Bloqué (fail-closed) | `appleIapProvider.parseWebhook()` renvoie `503` tant que la vérification X.509/ES256 Apple Root CA G3 n'est pas intégrée ; webhook Mobile Money exige `amount` et `currency`. |
| SEC-03 | ✅ Corrigé | Mot de passe de démonstration codé en dur retiré de `server/store.js` (`DEMO_SEED_PASSWORD` ou `crypto.randomBytes()`), `bcrypt` passé au coût `12`. |
| SEC-04 | ✅ Corrigé | Whitelists strictes sur `PATCH` (`seller-location/preferences`, `delivery-options`, `pickup-locations`, `promotions/mine`), contrôle de propriété sur `products[]`, enums et bornes de remise. |
| SEC-05 | ✅ Corrigé (live store API à brancher) | `isSimulationAllowed()` à `false` par défaut (et toujours `false` en `production`), secret obligatoire sur webhook simulation, `409` sur doublon `purchase_token` appartenant à un autre compte, RTDN Google Play renvoie `202 pending_store_verification` sans activer l'abonnement. |
| SEC-06 | ✅ Corrigé | `requireAuth` sur `/visual-search/search/` + magic bytes, `aiSearchRateLimiter` sur les 3 endpoints IA, plafond de longueur sur `message`. |
| SEC-07 | ✅ Corrigé | Vérification de participation (`participant_ids.includes(req.user.id)`) ajoutée avant toute suppression/masquage sur `DELETE /messaging/conversations/:id/messages/`. |
| SEC-08 | ✅ Corrigé | `Idempotency-Key`, quantités entières strictes, agrégation stock par SKU/variante, refus des commandes multi-devises USD/CDF mélangées, retrait du fallback prix client (`computeCheckoutQuote`), calcul en centimes, `confirm_receipt` restreint, fidélité convertie selon devise (`CDF/2800`), restauration stock par `variant_id`. |
| SEC-09 | ⚠️ Partiel (antivirus externe requis) | Détection magic bytes PDF/images raster sur uploads KYC, plafond par demande (5) et global (100). Antivirus asynchrone hors dépôt requis avant prod. |
| SEC-10 | ✅ Corrigé | Journalisation en clair des OTP retirée de `server/email.js` (log optionnel uniquement si `NODE_ENV !== "production"` et `ALLOW_DEV_OTP_CONSOLE=true`). |
| SEC-11 | ✅ Corrigé | `JWT_SECRET` obligatoire (min. 32 car.) en production, validation `alg=HS256`/`typ`/`iss`/`aud`/`exp`, rotation des refresh tokens avec détection de réutilisation (`token_version++`), révocation + fermeture WS au reset/changement mdp, ajout `POST /accounts/logout-all/`, durée de session staff réduite (`30m`/`24h`). Clients Web & Mobile sauvegardent le `refresh` tourné. |
| SEC-12 | ⚠️ Partiel (Redis/DB multi-instance à prévoir) | Rate limiters ajoutés sur inscription/refresh/OTP/IA/`track_activity`, clé IP+e-mail (adapté CGNAT RDC), `Retry-After`, purge sûre des buckets expirés, max 5 tentatives par OTP. |
| SEC-13 | ⏳ Restant (architecture UI) | Durée de session staff réduite ; l'enrôlement et la vérification TOTP (2FA) admin restent à implémenter avec l'interface dédiée. |
| SEC-14 | ✅ Corrigé | `POST /reviews/reviews/` exige désormais un `order_id` livré appartenant à l'acheteur avec le bon vendeur, note entière `1..5`, anti-doublon. |
| SEC-15 | ✅ Corrigé | Séparation du bucket `signupAvatarAssets` (max 50, TTL 30 min) des médias authentifiés (`store.mediaAssets`, max 300). |
| SEC-16 | ✅ Corrigé | `x-powered-by` désactivé, `TRUST_PROXY` configurable, `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `COOP`, `HSTS`, `CSP` en production, CORS restrictif (`APP_PUBLIC_URL`, `ALLOWED_ORIGINS`). |
| SEC-17 | ⏳ Restant (cookies / rebuild mobile) | Mobile force HTTPS en prod sur `setApiBaseOrigin` et persiste la rotation du refresh token ; la migration vers `expo-secure-store` (rebuild natif) et vers des cookies `HttpOnly` côté Web reste à planifier. |
| SEC-18 | ⚠️ Partiel (montée Expo majeure différée) | `axios` racine mis à jour en `1.23.0` (`SEC-33`). La montée de version Expo 52 → majeure corrigée n'a pas été forcée afin d'éviter une rupture native. |
| SEC-19 | ⏳ Restant (infra) | Migration du store mémoire vers PostgreSQL avec transactions ACID et contraintes d'unicité webhook à exécuter avant lancement. |
| SEC-20 | ✅ Corrigé | Résolution DNS (`all: true`), blocage IPv4 privées/loopback/link-local/CGNAT/multicast et IPv6 (`::1`, ULA, link-local, `::ffff:` mappé), `redirect: "error"`, allowlist MIME image dans `server/ai.js`. |
| SEC-21 | ✅ Corrigé | Vérification de participation à la conversation avant `POST /moderation/message-reports/`. |
| SEC-22 | ✅ Corrigé | Neutralisation des formules CSV (`=`, `+`, `-`, `@`, `\t`, `\r` préfixés par `'`) + `X-Content-Type-Options: nosniff` dans `/subscriptions/stats-export/`. |
| SEC-23 | ✅ Corrigé | Validation de types, enums et bornes non négatives sur les routes admin `PATCH /plans/:code/`, `PATCH /addons/:code/` et `POST /manual-activate/`. |
| SEC-24 | ✅ Corrigé | `POST /moderation/disputes/` bloque commandes annulées/remboursées/doublons ; `appeal` respecte `appeal_allowed` et le délai. |
| SEC-25 | ✅ Corrigé | Validation des enums `target_level`/`verification_type`, max 5 demandes ouvertes, soumission bloquée sur brouillon vide. |
| SEC-26 | ✅ Corrigé | Vérification `Origin` (allowlist) sur les upgrades WebSocket et plafond de 10 connexions par utilisateur (`token_version` déjà vérifié). |
| SEC-27 | ✅ Corrigé | `email_provider` retiré de `/accounts/auth-config/`, messages uniformes anti-énumération sur reset/resend. |
| SEC-28 | ✅ Corrigé | Branche `else` restaurée dans `POST /accounts/google/` avec verrouillage strict du conflit `google_sub`. |
| SEC-29 | ✅ Corrigé | Plafond de longueur (messages 4 000 car., avis 1 000 car.), validation URL, `reply_to_id` vérifié dans la conversation, bornes lat/lng. |
| SEC-30 | ✅ Corrigé | Aperçus sensibles masqués dans les notifications push sur écran verrouillé (`new_message`, `dispute_update`, `verification`). |
| SEC-31 | ✅ Corrigé | Secret HMAC pièces jointes dérivé séparément via `deriveSubkey("attachment-hmac")` (`ATTACHMENT_SECRET` optionnel dans `.env.example`). |
| SEC-32 | ⏳ Action externe | Restreindre les presets Cloudinary côté console Cloudinary (taille/format/dossiers) ou migrer vers des uploads signés serveur. |
| SEC-33 | ✅ Corrigé | `axios` mis à jour vers `1.23.0` dans `package.json` et `node_modules` (corrige `GHSA-26pv-57r2-4g6r`). |
| SEC-34 | ✅ Corrigé | `toggle_favorite` refuse les produits non publiés/suspendus. |
| SEC-35 | ✅ Corrigé | `track_activityRateLimiter` appliqué sur `/catalog/products/:id/track_activity/`. |
| SEC-36 | ✅ Corrigé | `containerRef.current.innerHTML = ""` remplacé par `replaceChildren()` dans `easy_mall/src/pages/AuthPage.jsx`. |
| SEC-37 | ✅ Corrigé (audit persistant avec DB) | `closeUserWebSockets(uid)` appelé lors de la suppression de compte ; la persistance durable des logs d'audit suivra la migration PostgreSQL (`SEC-19`). |

### 9.2 Résultats de vérification post-correctifs

| Vérification | Commande | Résultat |
| --- | --- | --- |
| Syntaxe backend | `node --check server.js server/*.js` | ✅ `SYNTAX_OK` |
| Tests sécurité (nouveau) | `node tests/security.test.mjs` | ✅ `ALL_SECURITY_TESTS_PASSED` (JWT `alg:none`/claims, subkeys, simulation off/prod, Apple `503`, fallback prix, CSV injection, IDOR `purchase_token` `409`, admin bounds, Mobile Money montant requis, RTDN `401`/`202`, en-têtes HTTP, visual search `401`, rotation refresh + replay revocation, `logout-all`, OTP fixe refusé, mass assignment, avis sans commande, quantité fractionnelle, IDOR message delete/report, anti-énumération) |
| Tests abonnements | `node tests/subscriptions.test.mjs` | ✅ `ALL_SUBSCRIPTION_TESTS_PASSED (11/11)` |
| Build Web | `compile_applet` (`vite build easy_mall`) | ✅ Succès |
| Lint Web | `lint_applet` (`eslint`) | ✅ 0 erreur, 1 warning préexistant (`ListingFormPage.jsx:147`) |
| Typecheck Mobile | `npm --prefix easy_mall_mobile run typecheck` | ✅ 0 erreur |
| Serveur de dev | `restart_dev_server` | ✅ Redémarré avec succès |

### 9.3 Actions restantes avant mise en production

1. **Secrets & environnement** : définir `JWT_SECRET` (≥ 32 car. aléatoires), `ATTACHMENT_SECRET`, `ALLOWED_ORIGINS`, `TRUST_PROXY` et `APP_PUBLIC_URL` dans l'environnement de production ; ne jamais réutiliser l'ancien mot de passe de démonstration ailleurs et ne pas activer `ALLOW_DEMO_SEED` en production.
2. **Base de données & stockage** : migrer du store mémoire vers PostgreSQL (`SEC-19`), stocker les médias/KYC hors mémoire (stockage objet privé + scan antivirus asynchrone `SEC-09`).
3. **Comptes admin & sessions** : implémenter la 2FA TOTP obligatoire pour les administrateurs (`SEC-13`), envisager cookies `HttpOnly` sur Web et `expo-secure-store` sur Mobile (`SEC-17`), et planifier la montée Expo (`SEC-18`).
4. **Paiements en production** : intégrer la vérification cryptographique réelle Apple JWS (`@apple/app-store-server-library`) et l'appel OAuth2 Google Play `androidpublisher` avant d'ouvrir les paiements mobiles.
5. **Cloudinary & Légal** : sécuriser/signer les uploads Cloudinary (`SEC-32`), initialiser un dépôt Git si absent pour le suivi des versions, et faire valider les mentions légales / transferts transfrontaliers au regard du Code du numérique RDC (§6).

