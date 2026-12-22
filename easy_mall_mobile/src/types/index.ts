export type Currency = "USD" | "CDF" | string;
export type ItemType = "product" | "service";
export type SellerType = "individual" | "professional";

export type ProfileThemeId = "indigo" | "emerald" | "amber" | "slate" | "rose";
export type ProfileLayoutMode = "grid" | "editorial" | "compact";

export interface ProfileSectionsConfig {
  show_stats?: boolean;
  show_bio?: boolean;
  show_delivery?: boolean;
  show_reviews?: boolean;
}

export interface ProfileLinksConfig {
  website?: string;
  instagram?: string;
  facebook?: string;
  tiktok?: string;
}

export interface ShopPolicies {
  preparation_time?: string;
  return_policy?: string;
  warranty_info?: string;
  payment_methods?: string[];
  languages?: string;
}

export interface User {
  id: string;
  username: string;
  email?: string;
  first_name?: string;
  last_name?: string;
  phone_number?: string;
  avatar_url?: string;
  bio?: string;
  city?: string;
  country?: string;
  seller_type?: SellerType;
  seller_type_display?: string;
  shop_name?: string;
  shop_description?: string;
  shop_logo_url?: string;
  shop_cover_url?: string;
  shop_category?: string;
  shop_address?: string;
  shop_email?: string;
  shop_whatsapp?: string;
  shop_rccm?: string;
  shop_policies?: ShopPolicies;
  average_rating?: string;
  total_sales?: number;
  total_purchases?: number;
  theme_preference?: "light" | "dark";
  is_staff?: boolean;
  is_email_verified?: boolean;
  has_password?: boolean;
  show_phone_on_listings?: boolean;
  public_whatsapp?: string | null;
  is_suspended?: boolean;
  date_joined?: string;
  location_display?: string;
  public_location_display?: string;
  verification_badges?: Array<{ level: string; label?: string; meaning?: string }>;
  certifications?: Array<{ level: string; is_active?: boolean; granted_at?: string }>;
  delivery_modes?: string[];
  delivery_options?: Array<{
    id: string;
    mode: string;
    mode_label?: string;
    conditions?: string;
    fees?: string;
    estimated_delivery_days?: number | null;
  }>;
  profile_theme?: ProfileThemeId;
  profile_layout?: ProfileLayoutMode;
  profile_tagline?: string;
  profile_hours?: string;
  profile_featured_ids?: string[];
  profile_sections?: ProfileSectionsConfig;
  profile_links?: ProfileLinksConfig;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  category_type?: "product" | "service" | "both";
  order?: number;
}

export interface ProductVariant {
  id: string;
  label: string;
  attributes?: Record<string, string>;
  stock_quantity: number;
}

export interface ProductImage {
  id: string;
  image_url: string;
  order?: number;
  is_primary?: boolean;
}

export interface Product {
  id: string;
  item_type: ItemType;
  title: string;
  description?: string;
  price: string;
  currency: Currency;
  price_unit?: string;
  price_unit_display?: string;
  condition?: string;
  condition_display?: string;
  category: string;
  category_name?: string;
  stock_quantity: number;
  pending_expiration_hours?: number;
  variants?: ProductVariant[];
  sale_method?: "delivery" | "pickup";
  shipping_cost?: string;
  city?: string;
  country?: string;
  seller_location_display?: string;
  primary_image?: string | null;
  images?: ProductImage[];
  is_available?: boolean;
  views_count?: number;
  favorites_count?: number;
  seller_username: string;
  seller_avatar_url?: string;
  seller_rating?: string;
  seller_phone_number?: string | null;
  seller_total_sales?: number;
  comparison_identity?: string | null;
  comparison_offer_count?: number;
  comparison_seller_count?: number;
  comparison_lowest_price?: string | null;
  is_negotiable?: boolean;
  min_allowed_offer?: number | null;
  min_offer_price?: string | null;
  auto_accept_price?: string | null;
  status?: "draft" | "published" | "archived" | "sold";
  moderation_status?: string;
  created_at?: string;
  updated_at?: string;
}

export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface StockMovement {
  id: string;
  product_id: string;
  product_title: string;
  variant_label?: string;
  actor_username: string;
  order?: string | null;
  movement_type: string;
  quantity_delta: number;
  created_at: string;
}

export interface Favorite {
  id: string;
  product: string;
  target_price: string | null;
  product_detail: Product;
  created_at: string;
}

export interface SellerFavorite {
  id: string;
  seller: string;
  seller_username: string;
  seller_full_name?: string;
  seller_avatar_url?: string;
  city?: string;
  country?: string;
  average_rating?: string;
  created_at: string;
}

export interface SavedSearch {
  id: string;
  name: string;
  query_params: Record<string, unknown>;
  created_at: string;
}

export interface NegotiationEvent {
  id: string;
  kind: string;
  actor_username: string;
  amount?: string | null;
  note?: string;
  created_at: string;
}

export interface Negotiation {
  id: string;
  product: string;
  product_title: string;
  product_image?: string | null;
  asking_price?: string;
  shipping_cost?: string;
  quantity?: number;
  variant?: string | null;
  variant_label?: string;
  currency: Currency;
  buyer_username: string;
  seller_username: string;
  turn_username?: string | null;
  latest_offer_amount?: string | null;
  savings_percent?: number;
  min_allowed_offer?: number;
  auto_accepted?: boolean;
  status: "open" | "accepted" | "rejected" | "expired" | "withdrawn" | "completed";
  accepted_price?: string | null;
  proposal_count: number;
  max_proposals: number;
  expires_at?: string;
  reserved_until?: string | null;
  events: NegotiationEvent[];
  created_at: string;
}

export interface CartItem {
  product: Product;
  variant: ProductVariant | null;
  negotiation: Negotiation | null;
  quantity: number;
  visitorId?: string | null;
}

export interface OrderItem {
  id: string;
  order: string;
  order_number?: string;
  product: string;
  product_title: string;
  variant_label?: string;
  quantity: number;
  unit_price: string;
  shipping_cost?: string;
  merchandise_amount?: string;
  subtotal: string;
  currency: Currency;
  seller_username?: string;
  buyer_name?: string;
  buyer_username?: string;
  shipping_address?: string;
  order_status?: string;
  payment_method?: string;
  sale_method?: string;
  is_shipped?: boolean;
  order_created_at?: string;
}

export interface Order {
  id: string;
  status: "pending" | "paid" | "shipped" | "delivered" | "cancelled" | "disputed";
  payment_method?: string;
  items_count?: number;
  total_amount: string;
  currency: Currency;
  has_delivery?: boolean;
  shipping_address?: string;
  sellers?: string[];
  items: OrderItem[];
  created_at: string;
}

export interface CheckoutQuoteItem {
  product_id: string;
  variant_id?: string | null;
  negotiation_id?: string | null;
  quantity: number;
  original_unit_price: number;
  unit_price: number;
  original_shipping_cost: number;
  shipping_cost: number;
  promotion_name?: string | null;
  promotion_discount: number;
  loyalty_discount: number;
}

export interface CheckoutQuote {
  items: CheckoutQuoteItem[];
  currency: Currency;
  promotion_discount: number;
  loyalty_discount: number;
  points_redeemed: number;
  total: number;
}

export interface LoyaltyAccount {
  points_balance: number;
  is_active: boolean;
  max_redemption_percent: number;
}

export interface Country {
  id: string;
  code: string;
  name: string;
  local_name?: string;
  phone_code?: string;
}

export interface AdministrativeArea {
  id: string;
  country: string;
  parent?: string | null;
  level: string;
  level_label?: string;
  name: string;
}

export interface PrivateAddress {
  id: string;
  label?: string;
  country?: { id?: string | null; name: string; code?: string } | null;
  administrative_area?: { id?: string | null; name: string } | null;
  administrative_area_name?: string;
  locality?: string | null;
  street_address: string;
  landmark?: string;
  phone_number?: string;
  is_default: boolean;
}

export interface DeliveryOption {
  id: string;
  mode: string;
  mode_display?: string;
  conditions?: string;
  fees?: string;
  estimated_delivery_days?: number;
  is_active?: boolean;
}

export interface PickupLocation {
  id: string;
  name: string;
  location_type?: string;
  description?: string;
  instructions?: string;
  is_active?: boolean;
}

export interface SellerLocation {
  id?: string;
  country?: Country | null;
  administrative_area?: AdministrativeArea | null;
  locality?: AdministrativeArea | null;
  precision?: string;
  public_note?: string;
  is_active?: boolean;
}

export interface LocationPreferences {
  show_country: boolean;
  show_admin_area: boolean;
  show_locality: boolean;
  show_public_note: boolean;
}

export interface Promotion {
  id: string;
  name: string;
  discount_type: "percentage" | "fixed" | "sale_price";
  value: string;
  currency?: string;
  min_quantity: number;
  min_customer_purchases: number;
  free_shipping: boolean;
  starts_at?: string | null;
  ends_at?: string | null;
  products: string[];
  is_active: boolean;
}

export interface Review {
  id: string;
  reviewer_username: string;
  reviewed_username: string;
  order?: string | null;
  rating: number;
  comment: string;
  created_at: string;
}

export interface Conversation {
  id: string;
  other_username: string;
  other_avatar_url?: string;
  other_phone_number?: string | null;
  product?: string | null;
  product_title?: string | null;
  products?: Array<{ id: string; title: string }>;
  unread_count: number;
  last_message?: {
    content: string;
    created_at: string;
    sender_username: string;
  } | null;
  updated_at: string;
  created_at: string;
}

export interface ChatMessage {
  id: string;
  conversation: string;
  sender_username: string;
  content: string;
  image_url?: string | null;
  voice_url?: string | null;
  document_url?: string | null;
  document_name?: string | null;
  document_mime?: string | null;
  document_size?: number | null;
  location_lat?: number | null;
  location_lng?: number | null;
  is_read: boolean;
  is_deleted_for_all: boolean;
  edited_at?: string | null;
  reply_to?: string | null;
  reply_to_sender_username?: string | null;
  reply_to_content?: string | null;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  notification_type: string;
  title: string;
  body: string;
  link_path?: string;
  is_read: boolean;
  created_at: string;
}

export interface NotificationPreferences {
  price_drop_alerts: boolean;
  saved_search_alerts: boolean;
  push_enabled?: boolean;
  push_messages?: boolean;
  push_orders?: boolean;
  push_negotiations?: boolean;
}

export interface PushTokenStatus {
  push_enabled: boolean;
  registered_count: number;
  devices: Array<{
    platform: string;
    device_name: string;
    token_preview: string;
    updated_at: string;
  }>;
}

export interface DisputeMessage {
  id: string;
  kind: string;
  kind_display?: string;
  author_username: string;
  body: string;
  evidence?: Array<{ image_url: string }>;
  created_at: string;
}

export interface Dispute {
  id: string;
  order: string;
  order_currency?: Currency;
  raised_by?: string;
  raised_by_username?: string;
  raised_by_is_suspended?: boolean;
  seller?: string;
  seller_username?: string;
  seller_is_suspended?: boolean;
  reason: string;
  reason_display?: string;
  description: string;
  status: string;
  resolution?: string;
  review_notes?: string;
  refund_status?: string;
  refund_amount?: string | null;
  refund_reference?: string;
  evidence_view?: Array<{ message?: string; source?: string }>;
  messages?: DisputeMessage[];
  appeal_allowed?: boolean;
  appeal_deadline?: string | null;
  created_at: string;
}

export interface ProductReport {
  id: string;
  product: string;
  product_id?: string;
  reporter_username: string;
  seller?: string | null;
  seller_username?: string;
  seller_is_suspended?: boolean;
  reason: string;
  description: string;
  status: string;
  status_display?: string;
  created_at: string;
}

export interface MessageReport {
  id: string;
  message_id: string;
  reporter_username: string;
  reported_user_id?: string | null;
  reported_username?: string;
  reported_user_is_suspended?: boolean;
  reason: string;
  description: string;
  status: string;
  review_notes?: string;
  message_data?: ChatMessage | null;
  created_at: string;
}

export interface VerificationLevel {
  level: string;
  title: string;
  requires_transaction_count?: number;
  requires_account_age_days?: number;
  requires_minimum_rating?: string;
  max_cancellation_rate?: number;
}

export interface VerificationDocument {
  id: string;
  document_type: string;
  description?: string;
  file_size_mb?: string;
  is_valid_format?: boolean;
  download_url?: string;
}

export interface VerificationRequest {
  id: string;
  user?: string;
  user_display_name?: string;
  verification_type: string;
  verification_type_display?: string;
  target_level: string;
  target_level_display?: string;
  status: string;
  description?: string;
  seller_message?: string;
  rejection_reason?: string;
  documents?: VerificationDocument[];
  submitted_at?: string | null;
  created_at: string;
}

export interface VerificationStatus {
  is_email_verified: boolean;
  certifications: Array<{ id?: string; level: string; is_active?: boolean; granted_at?: string }>;
  pending_requests: VerificationRequest[];
  requests: VerificationRequest[];
  eligible_levels: Array<{ level: string; is_achieved: boolean }>;
}

export interface SellerAnalytics {
  products: {
    total: number;
    published: number;
    views: number;
    favorites: number;
    cart_adds: number;
    low_stock: number;
    low_stock_variants: number;
  };
  period_sales: {
    products_sold: number;
    units: number;
    orders_received: number;
    revenue_by_currency: Array<{ currency: string; amount: string }>;
  };
  sales: {
    orders: number;
    orders_pending: number;
    revenue_by_currency: Array<{ currency: string; amount: string }>;
    series: Array<{ date: string; units: number; orders: number }>;
    revenue_series: Array<{ date: string; currency: string; revenue: string }>;
    top_viewed: Array<{ id: string; title: string; views_count: number }>;
    top_products: Array<{ product_id: string; product_title: string; units: number }>;
  };
  reviews: {
    average: number;
    count: number;
  };
  transactions: {
    successful: number;
    pending: number;
    pending_by_currency: Array<{ currency: string; amount: string }>;
  };
  conversion_rate: number | null;
}

export interface AdminAuditLog {
  id: string;
  actor_id?: string;
  actor_username: string;
  action: string;
  target_type: string;
  target_id: string;
  target_label?: string;
  reason?: string;
  ip?: string;
  created_at: string;
}

export interface AdminStats {
  users: {
    total: number;
    new_last_7_days?: number;
    new_last_30_days: number;
    staff_count?: number;
    verified_email_count?: number;
  };
  sellers: { total: number; individual: number; professional: number };
  products: {
    total?: number;
    published: number;
    active_listings: number;
    pending_moderation: number;
    rejected_moderation?: number;
    suspended_listings?: number;
    services_count?: number;
    sold: number;
  };
  verification: { pending: number };
  orders: { total: number; recent_7_days?: number; by_status: Record<string, number> };
  negotiations?: { total: number; open: number; accepted: number };
  moderation: {
    open_disputes: number;
    open_product_reports: number;
    open_message_reports: number;
    high_risk_product_reports: number;
    suspended_accounts: number;
  };
  reviews: { total: number };
  revenue: {
    commission_rate_percent?: number;
    gmv_by_currency: Record<string, number>;
    commissions_by_currency: Record<string, number>;
  };
  top_categories: Array<{ category__name: string; count: number }>;
  recent_audits?: AdminAuditLog[];
}

export interface AdminUserRecord {
  id: string;
  username: string;
  email: string;
  first_name?: string;
  last_name?: string;
  city?: string;
  country?: string;
  seller_type?: SellerType;
  shop_name?: string;
  is_staff: boolean;
  is_active: boolean;
  is_email_verified: boolean;
  is_suspended: boolean;
  suspension_reason?: string;
  listings_count: number;
  orders_count: number;
  open_disputes_count: number;
  certifications?: string[];
  date_joined: string;
}

export interface AdminProductRecord extends Product {
  moderation_reason?: string;
  is_suspended?: boolean;
}

export interface AdminOrderRecord extends Order {
  buyer_username?: string;
  has_dispute?: boolean;
  admin_note?: string;
}

export interface AdminCategoryRecord extends Category {
  product_count?: number;
}

export interface PlatformSettings {
  commission_rate_percent: number;
  auto_approve_listings: boolean;
  negotiation_floor_percent: number;
  negotiation_max_offers_per_day: number;
  loyalty_max_redemption_percent: number;
  maintenance_banner: string;
}
