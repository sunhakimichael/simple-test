import { test, expect } from '@playwright/test';
import { parseOrderSummaryPdf, OrderSummaryPdfParseError } from '../../utils/order-summary-pdf';
import { parseOrderReceiptPdf, parseReceiptDate, OrderReceiptPdfParseError } from '../../utils/order-receipt-pdf';

/**
 * Unit test parser PDF (tanpa browser, tanpa jaringan).
 * Teks sampel adalah hasil ekstraksi pdf.js dari PDF asli Sauce Demo untuk
 * Backpack + Bike Light, sehingga perilaku parser terkunci pada format nyata.
 */

// PDF halaman Checkout: Overview (dibuat dengan page.pdf()).
const OVERVIEW_SAMPLE = [
  'Checkout: Overview',
  'QTY Description',
  '1',
  '1',
  'Payment Information:',
  'SauceCard #31337',
  'Shipping Information:',
  'Free Pony Express Delivery!',
  'Price Total',
  'Item total: $39.98',
  'Tax: $3.20',
  'Total: $43.18',
  'Swag Labs 2',
  'Sauce Labs Backpack',
  'carry.allTheThings() with the sleek, streamlined Sly Pack that melds uncompromising style with',
  'unequaled laptop and tablet protection.',
  '$29.99',
  'Sauce Labs Bike Light',
  "A red light isn't the desired state in testing but it sure helps when riding your bike at night. Water-",
  'resistant with 3 lighting modes, 1 AAA battery included.',
  '$9.99',
  'Finish',
  'Cancel',
  '© 2026 Sauce Labs. All Rights Reserved. Terms of Service | Privacy Policy',
].join('\n');

// PDF "Order Receipt" hasil tombol Generate PDF order (dibuat Sauce Demo dengan react-pdf).
const RECEIPT_SAMPLE = [
  'Swag Labs',
  'Order Receipt',
  'O R D E R D E TA I L S',
  'Order Date November 30, 2026 at 5:46 PM',
  'S H I P TO',
  'Jane Doe',
  '12345',
  'I T E M S',
  'DESCRIPTION PRICE',
  'Sauce Labs Backpack $29.99',
  'Sauce Labs Bike Light $9.99',
  'Item total $39.98',
  'Tax $3.20',
  'Total $43.18',
  'Thank you for your order! It has been dispatched, and will arrive just as fast as the pony can get there.',
].join('\n');

const NAMES = ['Sauce Labs Backpack', 'Sauce Labs Bike Light'];

test.describe('Parser PDF ringkasan pesanan (Overview)', () => {
  test('mengurai qty, nama, deskripsi utuh, harga, dan total', () => {
    expect(parseOrderSummaryPdf(OVERVIEW_SAMPLE, NAMES)).toEqual({
      lines: [
        {
          quantity: 1,
          name: 'Sauce Labs Backpack',
          description:
            'carry.allTheThings() with the sleek, streamlined Sly Pack that melds uncompromising style with unequaled laptop and tablet protection.',
          price: '$29.99',
        },
        {
          quantity: 1,
          name: 'Sauce Labs Bike Light',
          description:
            "A red light isn't the desired state in testing but it sure helps when riding your bike at night. Water-resistant with 3 lighting modes, 1 AAA battery included.",
          price: '$9.99',
        },
      ],
      totals: { subtotal: '39.98', tax: '3.20', total: '43.18' },
    });
  });

  test('harga yang berbeda di PDF ikut terbaca berbeda (tidak disamakan diam-diam)', () => {
    const parsed = parseOrderSummaryPdf(OVERVIEW_SAMPLE.replace('$9.99', '$9.98'), NAMES);
    expect(parsed.lines[1].price).toBe('$9.98');
  });

  test('gagal jelas bila item tidak ada di PDF', () => {
    expect(() => parseOrderSummaryPdf(OVERVIEW_SAMPLE, [NAMES[0], 'Sauce Labs Onesie'])).toThrow(
      OrderSummaryPdfParseError,
    );
  });

  test('gagal jelas bila urutan item di PDF berbeda dari Overview', () => {
    expect(() => parseOrderSummaryPdf(OVERVIEW_SAMPLE, [...NAMES].reverse())).toThrow(/urutannya berbeda/);
  });

  test('gagal jelas bila jumlah qty tidak sama dengan jumlah item', () => {
    expect(() => parseOrderSummaryPdf(OVERVIEW_SAMPLE.replace('1\n1\nPayment', '1\nPayment'), NAMES)).toThrow(
      /1 qty, padahal ada 2 item/,
    );
  });

  test('gagal jelas bila total tidak ada di PDF', () => {
    expect(() => parseOrderSummaryPdf(OVERVIEW_SAMPLE.replace('Tax: $3.20', ''), NAMES)).toThrow(
      /"Tax" tidak ditemukan/,
    );
  });
});

test.describe('Parser PDF Order Receipt (Generate PDF order)', () => {
  test('mengurai tanggal, ship to, item, total, dan pesan', () => {
    expect(parseOrderReceiptPdf(RECEIPT_SAMPLE)).toEqual({
      orderDate: 'November 30, 2026 at 5:46 PM',
      shipTo: { name: 'Jane Doe', postalCode: '12345' },
      items: [
        { name: 'Sauce Labs Backpack', price: '$29.99' },
        { name: 'Sauce Labs Bike Light', price: '$9.99' },
      ],
      totals: { subtotal: '39.98', tax: '3.20', total: '43.18' },
      message:
        'Thank you for your order! It has been dispatched, and will arrive just as fast as the pony can get there.',
    });
  });

  test('tanggal order dibaca sebagai waktu lokal', () => {
    expect(parseReceiptDate('November 30, 2026 at 5:46 PM')).toEqual(new Date(2026, 10, 30, 17, 46));
  });

  test('harga atau nama yang berbeda ikut terbaca berbeda', () => {
    const parsed = parseOrderReceiptPdf(
      RECEIPT_SAMPLE.replace('Bike Light $9.99', 'Bike Lite $9.98'),
    );
    expect(parsed.items[1]).toEqual({ name: 'Sauce Labs Bike Lite', price: '$9.98' });
  });

  test('gagal jelas bila baris item tidak punya harga', () => {
    expect(() => parseOrderReceiptPdf(RECEIPT_SAMPLE.replace('Backpack $29.99', 'Backpack'))).toThrow(
      /Baris item tidak berformat/,
    );
  });

  test('gagal jelas bila bagian SHIP TO tidak lengkap', () => {
    expect(() => parseOrderReceiptPdf(RECEIPT_SAMPLE.replace('12345\n', ''))).toThrow(OrderReceiptPdfParseError);
  });

  test('gagal jelas bila total tidak ada', () => {
    expect(() => parseOrderReceiptPdf(RECEIPT_SAMPLE.replace('Tax $3.20\n', ''))).toThrow(/"Tax" tidak ditemukan/);
  });
});
