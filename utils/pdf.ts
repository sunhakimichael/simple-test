import { chromium, expect, type Page } from '@playwright/test';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.js';

export interface RenderPdfOptions {
  /** Nilai fixture `headless` dari test yang sedang berjalan. */
  headless: boolean;
}

/**
 * Menyimpan halaman yang sedang terbuka sebagai PDF (A4, dengan warna latar).
 *
 * `page.pdf()` hanya didukung Chromium headless. Saat test dijalankan dengan
 * `--headed` (mis. untuk demo), halaman yang SAMA dibuka ulang di Chromium headless
 * terpisah memakai cookie + localStorage milik sesi ini, lalu dicetak dari sana.
 * Sauce Demo menyimpan sesi dan isi keranjang di cookie/localStorage, jadi isi
 * halaman hasil buka ulang identik (dan ini dicek: teks salinan harus sama persis
 * dengan halaman asli sebelum dicetak).
 */
export async function renderPdf(page: Page, { headless }: RenderPdfOptions): Promise<Buffer> {
  const print = async (target: Page): Promise<Buffer> => {
    await target.emulateMedia({ media: 'screen' });
    return target.pdf({ format: 'A4', printBackground: true });
  };

  if (headless) return print(page);

  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ storageState: await page.context().storageState() });
    const copy = await context.newPage();
    await copy.goto(page.url());
    // Tunggu sampai salinan selesai dirender dan isinya identik dengan halaman asli.
    const originalText = await page.locator('body').innerText();
    await expect
      .poll(() => copy.locator('body').innerText(), {
        message: 'Halaman salinan untuk PDF tidak identik dengan halaman asli',
      })
      .toBe(originalText);
    return await print(copy);
  } finally {
    await browser.close();
  }
}

export interface PdfContent {
  numPages: number;
  /** Teks hasil ekstraksi, satu baris teks PDF per baris (urutan sesuai isi file, bukan visual). */
  text: string;
}

/**
 * Mengekstrak teks dari isi file PDF dengan pdf.js (build `legacy` untuk Node).
 * Dipakai untuk PDF buatan Chromium (`page.pdf()`) maupun PDF yang di-download dari Sauce Demo.
 */
export async function readPdf(pdf: Buffer): Promise<PdfContent> {
  const doc = await pdfjs.getDocument({ data: new Uint8Array(pdf), verbosity: 0 }).promise;
  try {
    let text = '';
    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber++) {
      const content = await (await doc.getPage(pageNumber)).getTextContent();
      for (const item of content.items) {
        if ('str' in item) text += item.str + (item.hasEOL ? '\n' : '');
      }
      text += '\n';
    }
    return { numPages: doc.numPages, text };
  } finally {
    await doc.destroy();
  }
}
