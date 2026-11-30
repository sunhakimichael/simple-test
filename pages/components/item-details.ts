import type { Locator } from '@playwright/test';
import type { ItemDetails, OrderLine } from '../../test-data/order-item';

/**
 * Sauce Demo memakai test id yang sama untuk detail produk di Inventory, Detail Produk,
 * Cart, dan Checkout Overview. Pembaca di sini dipakai bersama oleh Page Object tersebut
 * supaya keempat halaman dibaca dengan cara yang persis sama.
 */
const text = async (locator: Locator): Promise<string> => ((await locator.textContent()) ?? '').trim();

/** Membaca nama, deskripsi, dan harga dari satu kartu/baris produk. */
export async function readItemDetails(container: Locator): Promise<ItemDetails> {
  return {
    name: await text(container.getByTestId('inventory-item-name')),
    description: await text(container.getByTestId('inventory-item-desc')),
    price: await text(container.getByTestId('inventory-item-price')),
  };
}

/** Membaca semua baris pesanan (urut sesuai tampilan) beserta qty-nya. */
export async function readOrderLines(rows: Locator): Promise<OrderLine[]> {
  const lines: OrderLine[] = [];
  const count = await rows.count();
  for (let i = 0; i < count; i++) {
    const row = rows.nth(i);
    lines.push({
      quantity: Number(await text(row.getByTestId('item-quantity'))),
      ...(await readItemDetails(row)),
    });
  }
  return lines;
}
