import { Link } from 'react-router';
import { useCartCount } from '../store/cart';

/** Cart icon with item count, used in the site header and the account header. */
export function CartButton() {
  const cartCount = useCartCount();
  return (
    <Link to="/keranjang" className="relative rounded-lg p-2 text-ink-700 hover:bg-ink-100" aria-label={`Keranjang, ${cartCount} barang`}>
      <svg className="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M3 4h2l2.2 10.2a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.8L20 8H6.2" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="9" cy="19" r="1.4" />
        <circle cx="17" cy="19" r="1.4" />
      </svg>
      {cartCount > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-sakura-500 px-1 text-[11px] font-bold text-white">
          {cartCount}
        </span>
      )}
    </Link>
  );
}
