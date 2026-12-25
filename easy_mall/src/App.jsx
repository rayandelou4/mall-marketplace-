import React, { Component, lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider, useAuth } from "./features/auth/AuthContext";
import { ThemeProvider } from "./features/theme/ThemeContext";
import { CartProvider } from "./features/cart/CartContext";
import HomePage from "./pages/HomePage";

function lazyWithRetry(importer) {
  return lazy(async () => {
    try {
      const mod = await importer();
      if (typeof window !== "undefined") {
        window.sessionStorage.removeItem("mall_chunk_retry");
      }
      return mod;
    } catch (err) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      try {
        return await importer();
      } catch (retryErr) {
        if (typeof window !== "undefined" && !window.sessionStorage.getItem("mall_chunk_retry")) {
          window.sessionStorage.setItem("mall_chunk_retry", "1");
          window.location.reload();
          return { default: () => null };
        }
        throw retryErr || err;
      }
    }
  });
}

class RouteErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center gap-3 px-4 text-center">
          <p className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            Le chargement de cette page a été interrompu.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Actualiser la page
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const AuthPage = lazyWithRetry(() => import("./pages/AuthPage"));
const CatalogPage = lazyWithRetry(() => import("./pages/CatalogPage"));
const BuyerAssistantPage = lazyWithRetry(() => import("./pages/BuyerAssistantPage"));
const ProductPage = lazyWithRetry(() => import("./pages/ProductPage"));
const CartPage = lazyWithRetry(() => import("./pages/CartPage"));
const CheckoutPage = lazyWithRetry(() => import("./pages/CheckoutPage"));
const SellerDashboardPage = lazyWithRetry(() => import("./pages/SellerDashboardPage"));
const ListingFormPage = lazyWithRetry(() => import("./pages/ListingFormPage"));
const OrdersPage = lazyWithRetry(() => import("./pages/OrdersPage"));
const DisputesPage = lazyWithRetry(() => import("./pages/DisputesPage"));
const MessagesPage = lazyWithRetry(() => import("./pages/MessagesPage"));
const AdminStatsPage = lazyWithRetry(() => import("./pages/AdminStatsPage"));
const AdminModerationPage = lazyWithRetry(() => import("./pages/AdminModerationPage"));
const AdminDashboardPage = lazyWithRetry(() => import("./pages/AdminDashboardPage"));
const ProfilePage = lazyWithRetry(() => import("./pages/ProfilePage"));
const SellerCatalogPage = lazyWithRetry(() => import("./pages/SellerCatalogPage"));
const SettingsPage = lazyWithRetry(() => import("./pages/SettingsPage"));
const FavoritesPage = lazyWithRetry(() => import("./pages/FavoritesPage"));
const NegotiationsPage = lazyWithRetry(() => import("./pages/NegotiationsPage"));
const NotificationsPage = lazyWithRetry(() => import("./pages/NotificationsPage"));
const SignupAddressPage = lazyWithRetry(() => import("./pages/SignupAddressPage"));
const HelpPage = lazyWithRetry(() => import("./pages/HelpPage"));
const TermsPage = lazyWithRetry(() => import("./pages/TermsPage"));
const SubscriptionsPage = lazyWithRetry(() => import("./pages/SubscriptionsPage"));

function AppRoutes() {
  const { bootstrapping } = useAuth();

  if (bootstrapping) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-zinc-500">
        Chargement…
      </div>
    );
  }

  return (
    <RouteErrorBoundary>
      <Suspense fallback={<div className="flex min-h-screen items-center justify-center text-sm text-zinc-500">Chargement…</div>}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/auth" element={<AuthPage />} />
          <Route path="/inscription/adresse" element={<SignupAddressPage />} />
          <Route path="/catalogue" element={<CatalogPage />} />
          <Route path="/assistant-achat" element={<BuyerAssistantPage />} />
          <Route path="/produit/:id" element={<ProductPage />} />
          <Route path="/panier" element={<CartPage />} />
          <Route path="/commande" element={<CheckoutPage />} />
          <Route path="/vendeur" element={<SellerDashboardPage />} />
          <Route path="/vendeur/annonces/nouvelle" element={<ListingFormPage />} />
          <Route path="/vendeur/annonces/:id/modifier" element={<ListingFormPage />} />
          <Route path="/mes-commandes" element={<OrdersPage />} />
          <Route path="/litiges" element={<DisputesPage />} />
          <Route path="/favoris" element={<FavoritesPage />} />
          <Route path="/negociations" element={<NegotiationsPage />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/messages" element={<MessagesPage />} />
          <Route path="/messages/:id" element={<MessagesPage />} />
          <Route path="/admin" element={<AdminDashboardPage />} />
          <Route path="/statistiques" element={<AdminStatsPage />} />
          <Route path="/moderation" element={<AdminModerationPage />} />
          <Route path="/boutique/:username" element={<ProfilePage />} />
          <Route path="/boutique/:username/catalogue" element={<SellerCatalogPage />} />
          <Route path="/vendeurs/:username" element={<ProfilePage />} />
          <Route path="/vendeurs/:username/catalogue" element={<SellerCatalogPage />} />
          <Route path="/profil/:username" element={<ProfilePage />} />
          <Route path="/profil/:username/catalogue" element={<SellerCatalogPage />} />
          <Route path="/catalogue-vendeurs" element={<SellerCatalogPage />} />
          <Route path="/parametres" element={<SettingsPage />} />
          <Route path="/abonnements" element={<SubscriptionsPage />} />
          <Route path="/aide" element={<HelpPage />} />
          <Route path="/conditions" element={<TermsPage />} />
        </Routes>
      </Suspense>
    </RouteErrorBoundary>
  );
}

function AppContent() {
  const { user } = useAuth();

  return (
    <CartProvider key={user?.id || "guest"}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </CartProvider>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </ThemeProvider>
  );
}
