import type { CatalogQuery } from "../api/catalog";

export type MainTabParamList = {
  HomeTab: undefined;
  CatalogTab: { initialQuery?: CatalogQuery; visualSearchTrigger?: number } | undefined;
  SellTab: undefined;
  MessagesTab: undefined;
  AccountTab: undefined;
};

export type RootStackParamList = {
  MainTabs: undefined;
  ProductDetail: { productId: string };
  Auth: { initialTab?: "login" | "register" | "verify" | "forgot" } | undefined;
  SignupAddress: undefined;
  Cart: undefined;
  Checkout: { currency: string };
  Orders: undefined;
  Disputes: undefined;
  Favorites: undefined;
  Negotiations: undefined;
  Notifications: undefined;
  SellerDashboard: { initialSection?: string } | undefined;
  ListingForm: { productId?: string } | undefined;
  PublicProfile: { username: string; openCustomizer?: boolean };
  SellerCatalog: { username?: string } | undefined;
  ChatThread: {
    conversationId: string;
    otherUsername: string;
    productTitle?: string | null;
    otherPhoneNumber?: string | null;
  };
  Settings: undefined;
  BuyerAssistant: undefined;
  AdminStats: undefined;
  AdminModeration:
    | {
        initialTab?:
          | "reports"
          | "disputes"
          | "messages"
          | "verifications"
          | "products"
          | "users"
          | "orders"
          | "governance";
      }
    | undefined;
  HelpAndTerms: { tab?: "help" | "terms" } | undefined;
  Subscriptions: undefined;
};
