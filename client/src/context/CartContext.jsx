// Week 7 - Cart state for the shop the buyer is looking at.
// The cart lives on the server (one per shop). This context keeps the current shop's cart in memory
// so the header badge, product cards and cart page all show the same numbers.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { cartApi } from '../api';
import { cartSessionId, errorMessage } from '../api/client';
import { useAuth } from './AuthContext';
import { toItem, track } from '../lib/analytics';
import { useToast } from '../components/Toast';

const CartContext = createContext(null);
const EMPTY = { items: [], itemCount: 0, subtotal: 0, hasWarnings: false, canCheckout: false };

export function CartProvider({ children }) {
  const { user } = useAuth();
  const toast = useToast();
  const [slug, setSlug] = useState(null); // shop whose cart is loaded
  const [cart, setCart] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const mergedFor = useRef(null);

  const load = useCallback(async (shopSlug) => {
    if (!shopSlug) return;
    setSlug(shopSlug);
    try {
      const d = await cartApi.view(shopSlug);
      setCart(d.cart);
    } catch {
      setCart(EMPTY);
    }
  }, []);

  // When a buyer logs in, move the guest cart into their account (once per login)
  useEffect(() => {
    if (user?.role === 'buyer' && mergedFor.current !== user.id) {
      mergedFor.current = user.id;
      cartApi
        .merge(cartSessionId())
        .then(() => slug && load(slug))
        .catch(() => {});
    }
    if (!user) mergedFor.current = null;
  }, [user, slug, load]);

  // Run a cart action, update the cart from the server's answer, show errors as toasts
  const act = async (fn, successMessage, after) => {
    setBusy(true);
    try {
      const res = await fn();
      setCart(res.data.cart);
      after?.(res.data.cart);
      if (successMessage) toast.success(successMessage === true ? res.message : successMessage);
      return true;
    } catch (err) {
      toast.error(errorMessage(err));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const value = {
    slug,
    cart,
    busy,
    load,
    // shopSlug is optional: pages that mix shops (home, all products) pass the product's shop.
    // The header cart then switches to that shop's cart (each shop has its own cart).
    add: (productId, qty = 1, shopSlug) => {
      const target = shopSlug || slug;
      if (target !== slug) setSlug(target);
      // Analytics: add_to_cart with the product details from the updated cart
      return act(() => cartApi.add(target, productId, qty), true, (c) => {
        const item = c.items?.find((i) => i.productId === productId);
        if (item) track('add_to_cart', { currency: 'NZD', value: Number(item.unitPrice || item.price || 0) * qty, items: [toItem(item, qty)] });
      });
    },
    update: (itemId, qty) => act(() => cartApi.update(slug, itemId, qty)),
    remove: (itemId) => {
      const item = cart.items?.find((i) => i.id === itemId);
      if (item) track('remove_from_cart', { currency: 'NZD', items: [toItem(item, item.quantity)] });
      return act(() => cartApi.remove(slug, itemId));
    },
    clear: () => act(() => cartApi.clear(slug), 'Cart cleared'),
    reset: () => setCart(EMPTY), // after an order is placed
  };
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export const useCart = () => useContext(CartContext);
