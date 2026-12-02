import React, { createContext, useContext, useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth } from "./AuthContext";
import type { CartItem, Negotiation, Product, ProductVariant } from "../types";

interface CartContextValue {
  items: CartItem[];
  totalItems: number;
  totalsByCurrency: Record<string, number>;
  addItem: (
    product: Product,
    quantity?: number,
    visitorId?: string | null,
    variant?: ProductVariant | null,
    negotiation?: Negotiation | null
  ) => void;
  updateQuantity: (
    productId: string,
    quantity: number,
    variantId?: string | null,
    negotiationId?: string | null
  ) => void;
  removeItem: (
    productId: string,
    variantId?: string | null,
    negotiationId?: string | null
  ) => void;
  clear: () => void;
  clearCurrency: (currency: string) => void;
}

const CartContext = createContext<CartContextValue | null>(null);

function getStockLimit(product: Product, variant: ProductVariant | null = null): number {
  const stock = Number(variant ? variant.stock_quantity : product.stock_quantity);
  return Number.isFinite(stock) ? Math.max(0, Math.floor(stock)) : Infinity;
}

function isSameEntry(
  item: CartItem,
  productId: string,
  variantId?: string | null,
  negotiationId?: string | null
) {
  return (
    item.product.id === productId &&
    (item.variant?.id || null) === (variantId || null) &&
    (item.negotiation?.id || null) === (negotiationId || null)
  );
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const storageKey = `mall_cart:${user?.id || "guest"}`;
  const [items, setItems] = useState<CartItem[]>([]);
  const [hydratedKey, setHydratedKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(storageKey)
      .then((raw) => {
        if (!active) return;
        setItems(raw ? JSON.parse(raw) : []);
        setHydratedKey(storageKey);
      })
      .catch(() => {
        if (active) {
          setItems([]);
          setHydratedKey(storageKey);
        }
      });
    return () => {
      active = false;
    };
  }, [storageKey]);

  useEffect(() => {
    if (hydratedKey !== storageKey) return;
    AsyncStorage.setItem(storageKey, JSON.stringify(items)).catch(() => {});
  }, [items, storageKey, hydratedKey]);

  function addItem(
    product: Product,
    quantity = 1,
    visitorId: string | null = null,
    variant: ProductVariant | null = null,
    negotiation: Negotiation | null = null
  ) {
    setItems((prev) => {
      const maxQty = getStockLimit(product, variant);
      const requestedQuantity = Math.max(1, Math.floor(Number(quantity) || 1));
      if (maxQty < 1) return prev;
      const existing = prev.find((item) =>
        isSameEntry(item, product.id, variant?.id, negotiation?.id)
      );
      if (existing) {
        return prev.map((i) =>
          isSameEntry(i, product.id, variant?.id, negotiation?.id)
            ? {
                ...i,
                product,
                variant,
                negotiation,
                visitorId: visitorId || i.visitorId,
                quantity: Math.min(i.quantity + requestedQuantity, maxQty),
              }
            : i
        );
      }
      return [
        ...prev,
        {
          product,
          variant,
          negotiation,
          quantity: Math.min(requestedQuantity, maxQty),
          visitorId,
        },
      ];
    });
  }

  function updateQuantity(
    productId: string,
    quantity: number,
    variantId: string | null = null,
    negotiationId: string | null = null
  ) {
    setItems((prev) =>
      quantity <= 0
        ? prev.filter((item) => !isSameEntry(item, productId, variantId, negotiationId))
        : prev.map((i) => {
            if (!isSameEntry(i, productId, variantId, negotiationId)) return i;
            const requestedQuantity = Math.floor(Number(quantity));
            if (!Number.isFinite(requestedQuantity)) return i;
            return {
              ...i,
              quantity: Math.min(
                Math.max(1, requestedQuantity),
                Math.max(1, getStockLimit(i.product, i.variant))
              ),
            };
          })
    );
  }

  function removeItem(
    productId: string,
    variantId: string | null = null,
    negotiationId: string | null = null
  ) {
    setItems((prev) =>
      prev.filter((item) => !isSameEntry(item, productId, variantId, negotiationId))
    );
  }

  function clear() {
    setItems([]);
  }

  function clearCurrency(currency: string) {
    setItems((prev) => prev.filter((item) => item.product.currency !== currency));
  }

  const totalItems = items.reduce((sum, i) => sum + i.quantity, 0);
  const totalsByCurrency = items.reduce<Record<string, number>>((totals, i) => {
    const key = i.product.currency || "USD";
    totals[key] =
      (totals[key] || 0) +
      Number(i.negotiation?.accepted_price ?? i.product.price) * i.quantity +
      (i.product.sale_method === "pickup" ? 0 : Number(i.product.shipping_cost || 0));
    return totals;
  }, {});

  return (
    <CartContext.Provider
      value={{
        items,
        totalItems,
        totalsByCurrency,
        addItem,
        updateQuantity,
        removeItem,
        clear,
        clearCurrency,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart() must be used inside <CartProvider>.");
  return ctx;
}
