import type { ItemDetails, OrderSummaryTotals } from '../test-data/order-item';

/**
 * Isi PDF "Order Receipt" yang di-download dari tombol **Generate PDF order**
 * di halaman Checkout Complete Sauce Demo (dibuat dengan react-pdf).
 *
 * Contoh teks hasil ekstraksi (satu baris PDF per baris):
 *   Swag Labs / Order Receipt / O R D E R D E TA I L S
 *   Order Date November 30, 2026 at 5:46 PM
 *   S H I P TO / Jane Doe / 12345
 *   I T E M S / DESCRIPTION PRICE
 *   Sauce Labs Backpack $29.99 / Sauce Labs Bike Light $9.99
 *   Item total $39.98 / Tax $3.20 / Total $43.18
 *   Thank you for your order! It has been dispatched, ...
 *
 * Receipt TIDAK memuat deskripsi dan qty item. Setiap item tampil satu baris.
 */
export interface OrderReceipt {
  /** Teks tanggal apa adanya, contoh "November 30, 2026 at 5:46 PM". */
  orderDate: string;
  shipTo: { name: string; postalCode: string };
  items: Pick<ItemDetails, 'name' | 'price'>[];
  totals: OrderSummaryTotals;
  message: string;
}

export class OrderReceiptPdfParseError extends Error {
  constructor(message: string, pdfText: string) {
    super(`${message}\n--- Teks PDF ---\n${pdfText}`);
    this.name = 'OrderReceiptPdfParseError';
  }
}

/** Judul bagian di receipt ditulis renggang ("S H I P TO"), jadi spasi diabaikan saat dicocokkan. */
const isHeading = (line: string, heading: string): boolean =>
  line.replace(/\s+/g, '').toUpperCase() === heading.replace(/\s+/g, '').toUpperCase();

const PRICE_LINE = /^(.+?)\s+\$(\d+\.\d{2})$/;

export function parseOrderReceiptPdf(pdfText: string): OrderReceipt {
  const fail = (message: string): never => {
    throw new OrderReceiptPdfParseError(message, pdfText);
  };
  const lines = pdfText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const indexOf = (predicate: (line: string) => boolean, what: string): number => {
    const index = lines.findIndex(predicate);
    if (index < 0) fail(`${what} tidak ditemukan di PDF receipt.`);
    return index;
  };

  const dateLine = lines[indexOf((l) => l.startsWith('Order Date '), '"Order Date"')];
  const orderDate = dateLine.slice('Order Date '.length).trim();

  const shipToStart = indexOf((l) => isHeading(l, 'SHIP TO'), 'Bagian "SHIP TO"');
  const itemsStart = indexOf((l) => isHeading(l, 'ITEMS'), 'Bagian "ITEMS"');
  const shipTo = lines.slice(shipToStart + 1, itemsStart);
  if (shipTo.length !== 2) fail(`Bagian "SHIP TO" berisi ${shipTo.length} baris, seharusnya 2 (nama, kode pos).`);

  const tableStart = indexOf((l) => isHeading(l, 'DESCRIPTION PRICE'), 'Header tabel "DESCRIPTION PRICE"');
  const totalsStart = indexOf((l) => l.startsWith('Item total '), '"Item total"');
  const items = lines.slice(tableStart + 1, totalsStart).map((line) => {
    const match = PRICE_LINE.exec(line);
    if (!match) fail(`Baris item tidak berformat "<nama> $<harga>": "${line}"`);
    return { name: match![1], price: `$${match![2]}` };
  });
  if (items.length === 0) fail('Tabel item di PDF receipt kosong.');

  const amount = (label: string): string => {
    const line = lines.find((l) => l.startsWith(`${label} $`));
    if (!line) fail(`"${label}" tidak ditemukan di PDF receipt.`);
    return line!.slice(label.length + 2);
  };

  return {
    orderDate,
    shipTo: { name: shipTo[0], postalCode: shipTo[1] },
    items,
    totals: { subtotal: amount('Item total'), tax: amount('Tax'), total: amount('Total') },
    message: lines.slice(lines.findIndex((l) => l.startsWith('Total $')) + 1).join(' '),
  };
}

/**
 * Mengubah tanggal receipt ("November 30, 2026 at 5:46 PM") menjadi Date
 * di zona waktu lokal (sama dengan browser, karena test tidak mengatur `timezoneId`).
 */
export function parseReceiptDate(orderDate: string): Date {
  const parsed = new Date(orderDate.replace(' at ', ' '));
  if (Number.isNaN(parsed.getTime())) throw new Error(`Tanggal order tidak valid: "${orderDate}"`);
  return parsed;
}
