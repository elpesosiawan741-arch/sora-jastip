import { useSyncExternalStore } from 'react';

/** One cart line. Name, photo and price are a display snapshot; the server re-prices everything at checkout. */
export interface CartItem {
  productId: string;
  variantId: string;
  quantity: number;
  slug: string;
  name: string;
  variantLabel: string;
  imagePath: string | null;
  priceIdr: number;
}

const KEY = 'sora.cart.v1';
const listeners = new Set<() => void>();
let cache: CartItem[] | null = null;

function read(): CartItem[] {
  if (cache) return cache;
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    cache = Array.isArray(parsed) ? parsed.filter((x) => x && typeof x.productId === 'string' && x.quantity > 0) : [];
  } catch {
    cache = [];
  }
  return cache!;
}

function write(items: CartItem[]) {
  cache = items;
  localStorage.setItem(KEY, JSON.stringify(items));
  listeners.forEach((l) => l());
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) {
      cache = null;
      listeners.forEach((l) => l());
    }
  });
}

export const MAX_QTY = 20;

export const cart = {
  add(item: CartItem) {
    const items = read();
    const i = items.findIndex((x) => x.productId === item.productId && x.variantId === item.variantId);
    if (i >= 0) {
      const next = [...items];
      next[i] = { ...item, quantity: Math.min(MAX_QTY, items[i]!.quantity + item.quantity) };
      write(next);
    } else {
      write([...items, { ...item, quantity: Math.min(MAX_QTY, item.quantity) }]);
    }
  },
  setQuantity(productId: string, variantId: string, quantity: number) {
    write(
      read()
        .map((x) => (x.productId === productId && x.variantId === variantId ? { ...x, quantity: Math.max(0, Math.min(MAX_QTY, quantity)) } : x))
        .filter((x) => x.quantity > 0),
    );
  },
  remove(productId: string, variantId: string) {
    write(read().filter((x) => !(x.productId === productId && x.variantId === variantId)));
  },
  clear() {
    write([]);
  },
};

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useCart(): CartItem[] {
  return useSyncExternalStore(subscribe, read, () => []);
}

export function useCartCount(): number {
  return useCart().reduce((s, x) => s + x.quantity, 0);
}
