import type { Product } from './products';

/** Detail satu produk persis seperti yang tampil di layar (atau di PDF). */
export interface ItemDetails {
  name: string;
  description: string;
  /** Teks harga apa adanya, contoh "$29.99". */
  price: string;
}

/** Satu baris pesanan di Cart / Checkout Overview / PDF ringkasan pesanan. */
export interface OrderLine extends ItemDetails {
  quantity: number;
}

/** Total pesanan dalam bentuk angka teks tanpa "$", contoh "39.98". */
export interface OrderSummaryTotals {
  subtotal: string;
  tax: string;
  total: string;
}

/** 29.99 -> "$29.99", format harga yang tampil di Sauce Demo. */
export const formatPrice = (price: number): string => `$${price.toFixed(2)}`;

/** Bagian detail yang bisa dicek terhadap katalog (deskripsi tidak ada di katalog). */
export const catalogView = (product: Product): Pick<ItemDetails, 'name' | 'price'> => ({
  name: product.name,
  price: formatPrice(product.price),
});
