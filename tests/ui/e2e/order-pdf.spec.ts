import { readFile, writeFile } from 'fs/promises';
import { test, expect } from '../../../fixtures/pages.fixture';
import { USERS } from '../../../test-data/users';
import { PRODUCTS, INVENTORY_SIZE } from '../../../test-data/products';
import { CUSTOMER, EXPECTED_TEXT } from '../../../test-data/checkout';
import { calculateOrderTotals } from '../../../test-data/order-calculator';
import { catalogView, type ItemDetails, type OrderLine } from '../../../test-data/order-item';
import { renderPdf, readPdf } from '../../../utils/pdf';
import { parseOrderSummaryPdf } from '../../../utils/order-summary-pdf';
import { parseOrderReceiptPdf, parseReceiptDate } from '../../../utils/order-receipt-pdf';
import { ENV } from '../../../config/env';
import { WRITE_SKIP_REASON } from '../../../config/write-guard';

/** Nama file receipt dari Sauce Demo, contoh "swag-labs-order-2026-11-30_10-46-07.pdf". */
const RECEIPT_FILE_NAME = /^swag-labs-order-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}\.pdf$/;

/**
 * Pembelian 2 produk sampai checkout selesai, dengan dua bukti PDF.
 *
 * Detail setiap item (nama, deskripsi, harga, qty) dibaca dari SETIAP halaman
 * yang menampilkannya, lalu dibandingkan dengan detail di halaman pertama (Inventory):
 *   Inventory -> Detail Produk -> Cart -> Checkout Overview -> PDF Overview
 *   -> Finish -> PDF "Order Receipt" yang di-download dari tombol Generate PDF order
 * Nama dan harga juga dicocokkan dengan katalog di test-data, dan total di
 * Overview maupun kedua PDF dicocokkan dengan hasil hitung `calculateOrderTotals`.
 */
test.describe('E2E: Pembelian 2 produk + PDF ringkasan pesanan', () => {
  // Menyelesaikan pesanan (write), jadi di-skip di env read-only (prod).
  test.skip(!ENV.allowWrite, WRITE_SKIP_REASON);

  const products = [PRODUCTS.backpack, PRODUCTS.bikeLight];
  const expectedTotals = calculateOrderTotals(products);

  test('detail item konsisten di setiap halaman, PDF Overview, dan PDF receipt', async ({
    loginPage,
    inventoryPage,
    productDetailPage,
    cartPage,
    checkoutInfoPage,
    checkoutOverviewPage,
    checkoutCompletePage,
    page,
    headless,
  }, testInfo) => {
    /** Detail acuan per item, diambil dari halaman Inventory. */
    const reference: ItemDetails[] = [];
    /** Baris pesanan acuan untuk Cart, Overview, dan PDF (qty 1 per item). */
    const referenceLines = (): OrderLine[] => reference.map((item) => ({ quantity: 1, ...item }));

    await test.step('1. Login', async () => {
      await loginPage.goto();
      await loginPage.login(USERS.standard);
      await inventoryPage.expectLoaded(INVENTORY_SIZE);
    });

    await test.step('2. Inventory: catat detail acuan tiap item', async () => {
      for (const product of products) {
        const item = await inventoryPage.readItem(product);
        expect(item, `Inventory vs katalog: ${product.name}`).toMatchObject(catalogView(product));
        expect(item.description, `Deskripsi ${product.name} kosong`).not.toBe('');
        reference.push(item);
      }
    });

    await test.step('3. Detail Produk: detail sama dengan Inventory, lalu Add to cart', async () => {
      for (const [i, product] of products.entries()) {
        await inventoryPage.openProductDetails(product);
        await productDetailPage.expectLoaded(product.name);
        expect(await productDetailPage.readItem(), `Detail Produk vs Inventory: ${product.name}`).toEqual(
          reference[i],
        );
        await productDetailPage.addToCart();
        await productDetailPage.backToProducts();
        await inventoryPage.expectLoaded(INVENTORY_SIZE);
      }
      await inventoryPage.expectCartBadgeCount(products.length);
    });

    await test.step('4. Cart: baris pesanan sama dengan Inventory', async () => {
      await inventoryPage.openCart();
      await cartPage.expectContainsExactly(products);
      expect(await cartPage.readLines(), 'Cart vs Inventory').toEqual(referenceLines());
      await cartPage.proceedToCheckout();
    });

    await test.step('5. Isi data pengiriman', async () => {
      await checkoutInfoPage.expectLoaded();
      await checkoutInfoPage.fillForm(CUSTOMER);
      await checkoutInfoPage.submit();
    });

    const overview = await test.step('6. Overview: baris pesanan dan total', async () => {
      await checkoutOverviewPage.expectOrderItems(products);
      await checkoutOverviewPage.expectTotals(expectedTotals);
      const lines = await checkoutOverviewPage.readLines();
      expect(lines, 'Overview vs Inventory').toEqual(referenceLines());
      return { lines, totals: await checkoutOverviewPage.readTotals() };
    });

    await test.step('7. PDF: generate dari Overview, lalu bandingkan isinya', async () => {
      const pdfFile = testInfo.outputPath('ringkasan-pesanan.pdf');
      const pdfBuffer = await renderPdf(page, { headless: headless !== false }); // undefined = default Playwright (headless)
      await writeFile(pdfFile, pdfBuffer);
      await testInfo.attach('ringkasan-pesanan.pdf', { path: pdfFile, contentType: 'application/pdf' });

      const pdf = await readPdf(pdfBuffer);
      await testInfo.attach('teks-pdf.txt', { body: pdf.text, contentType: 'text/plain' });

      const parsed = parseOrderSummaryPdf(
        pdf.text,
        overview.lines.map((line) => line.name),
      );
      expect(parsed.lines, 'PDF vs Overview').toEqual(overview.lines);
      expect(parsed.totals, 'Total PDF vs Overview').toEqual(overview.totals);
      expect(parsed.totals, 'Total PDF vs hitungan').toEqual(expectedTotals);
      expect(pdf.text).toContain(EXPECTED_TEXT.paymentInfo);
      expect(pdf.text).toContain(EXPECTED_TEXT.shippingInfo);
    });

    const finishedAt = await test.step('8. Finish dan konfirmasi pesanan', async () => {
      await checkoutOverviewPage.finishOrder();
      const time = new Date();
      await checkoutCompletePage.expectOrderConfirmed(
        EXPECTED_TEXT.confirmationHeader,
        EXPECTED_TEXT.confirmationBody,
      );
      return time;
    });

    await test.step('9. Generate PDF order: download receipt, lalu bandingkan isinya', async () => {
      const download = await checkoutCompletePage.downloadOrderPdf();
      expect(download.suggestedFilename()).toMatch(RECEIPT_FILE_NAME);
      const receiptFile = testInfo.outputPath(download.suggestedFilename());
      await download.saveAs(receiptFile);
      await testInfo.attach(download.suggestedFilename(), { path: receiptFile, contentType: 'application/pdf' });

      const pdf = await readPdf(await readFile(receiptFile));
      await testInfo.attach('teks-receipt.txt', { body: pdf.text, contentType: 'text/plain' });
      const receipt = parseOrderReceiptPdf(pdf.text);

      // Receipt hanya memuat nama + harga per item (tanpa deskripsi & qty), satu baris per item.
      expect(receipt.items, 'Item receipt vs Overview').toEqual(
        overview.lines.map(({ name, price }) => ({ name, price })),
      );
      expect(receipt.totals, 'Total receipt vs Overview').toEqual(overview.totals);
      expect(receipt.totals, 'Total receipt vs hitungan').toEqual(expectedTotals);
      expect(receipt.shipTo, 'Ship To receipt vs form checkout').toEqual({
        name: `${CUSTOMER.firstName} ${CUSTOMER.lastName}`,
        postalCode: CUSTOMER.postalCode,
      });
      expect(receipt.message).toContain(EXPECTED_TEXT.confirmationHeader);

      // Tanggal order (resolusi menit) harus sama dengan waktu Finish, toleransi 2 menit.
      const minutesApart = Math.abs(parseReceiptDate(receipt.orderDate).getTime() - finishedAt.getTime()) / 60_000;
      expect(minutesApart, `Order Date "${receipt.orderDate}" vs waktu Finish ${finishedAt.toString()}`).toBeLessThanOrEqual(2);
    });
  });
});
