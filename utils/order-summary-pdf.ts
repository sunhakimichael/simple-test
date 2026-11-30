import type { OrderLine, OrderSummaryTotals } from '../test-data/order-item';

/**
 * Hasil penguraian PDF halaman "Checkout: Overview" Sauce Demo.
 *
 * Teks PDF Chromium TIDAK keluar dalam urutan visual. Untuk halaman ini urutannya:
 *   QTYDescription / <qty per item> / Payment Information ... / Item total / Tax / Total
 *   ... / <nama> / <deskripsi, bisa terpotong ke beberapa baris> / <harga>  (per item)
 * Karena itu qty dibaca dari kolom QTY (urut item), sedangkan nama, deskripsi,
 * dan harga dibaca per blok item.
 */
export interface OrderSummaryPdf {
  lines: OrderLine[];
  totals: OrderSummaryTotals;
}

export class OrderSummaryPdfParseError extends Error {
  constructor(message: string, pdfText: string) {
    super(`${message}\n--- Teks PDF ---\n${pdfText}`);
    this.name = 'OrderSummaryPdfParseError';
  }
}

/**
 * Menggabungkan baris teks PDF menjadi satu paragraf. Baris yang berakhir dengan
 * "-" disambung tanpa spasi, karena browser memotong kata seperti "Water-resistant"
 * tepat setelah tanda hubung.
 */
const unwrap = (text: string): string =>
  text
    .replace(/-\n/g, '-')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * Mengurai PDF ringkasan pesanan.
 * @param itemNames nama item sesuai urutan di halaman Overview; dipakai untuk
 *   menemukan blok setiap item. Urutan item di PDF wajib sama.
 */
export function parseOrderSummaryPdf(pdfText: string, itemNames: readonly string[]): OrderSummaryPdf {
  const fail = (message: string): never => {
    throw new OrderSummaryPdfParseError(message, pdfText);
  };

  // Qty: angka yang berdiri sendiri di antara header kolom dan "Payment Information:".
  const qtyColumn = /QTY\s*Description\n([\s\S]*?)\nPayment Information:/.exec(pdfText);
  if (!qtyColumn) fail('Kolom QTY tidak ditemukan di PDF.');
  const quantities = qtyColumn![1]
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^\d+$/.test(l))
    .map(Number);
  if (quantities.length !== itemNames.length) {
    fail(`PDF berisi ${quantities.length} qty, padahal ada ${itemNames.length} item.`);
  }

  const flat = unwrap(pdfText);
  let cursor = 0;
  const lines: OrderLine[] = itemNames.map((name, i) => {
    const start = flat.indexOf(name, cursor);
    if (start < 0) fail(`Item "${name}" tidak ditemukan di PDF (atau urutannya berbeda dari Overview).`);
    const afterName = start + name.length;
    const block = /^\s*(.*?)\s*(\$\d+\.\d{2})/.exec(flat.slice(afterName));
    if (!block) fail(`Harga untuk item "${name}" tidak ditemukan di PDF.`);
    cursor = afterName + block![0].length;
    return { quantity: quantities[i], name, description: block![1], price: block![2] };
  });

  const amount = (label: string): string => {
    const match = new RegExp(`${label}: \\$(\\d+\\.\\d{2})`).exec(flat);
    if (!match) fail(`"${label}" tidak ditemukan di PDF.`);
    return match![1];
  };

  return {
    lines,
    totals: { subtotal: amount('Item total'), tax: amount('Tax'), total: amount('Total') },
  };
}
