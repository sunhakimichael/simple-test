# PDF pesanan & konsistensi item

*Terakhir dicocokkan dengan kode: branch `claude/order-pdf-consistency` (2026-11-30)*

Skenario: beli 2 produk (Backpack + Bike Light) sampai checkout selesai, pastikan detail kedua item
**selalu sama di setiap halaman**, lalu bandingkan dengan **dua PDF**:

1. **PDF Overview**: halaman Checkout: Overview yang dicetak ke PDF oleh test, sebelum Finish.
2. **PDF Order Receipt**: file yang di-download dari tombol **Generate PDF order** di halaman Checkout Complete.

- Spec: [`tests/ui/e2e/order-pdf.spec.ts`](../../tests/ui/e2e/order-pdf.spec.ts)
- Jalankan: `npm run test:pdf` (tambahkan `-- --headed` untuk melihat browser)
- Hasil: dilampirkan di laporan HTML (`npm run report`), berupa `ringkasan-pesanan.pdf` + `teks-pdf.txt` dan
  `swag-labs-order-<tanggal>.pdf` + `teks-receipt.txt`

---

## 1. Alur dan apa yang dibandingkan

```mermaid
flowchart LR
    K["Katalog<br/>test-data/products.ts"]
    I["Inventory<br/>(acuan)"]
    D["Detail Produk"]
    C["Cart"]
    O["Checkout Overview"]
    P["PDF Overview"]
    R["PDF Order Receipt<br/>(download)"]
    F["Form checkout<br/>CUSTOMER"]
    T["calculateOrderTotals()"]

    K -- "nama, harga" --> I
    I -- "nama, deskripsi, harga" --> D
    I -- "+ qty 1" --> C
    I -- "+ qty 1" --> O
    O -- "qty, nama, deskripsi, harga, total" --> P
    O -- "nama, harga, total" --> R
    F -- "nama, kode pos" --> R
    T -- "subtotal, pajak, total" --> O
    T -- "subtotal, pajak, total" --> P
    T -- "subtotal, pajak, total" --> R
```

| Langkah | Halaman / file | Dibandingkan dengan | Field |
|---|---|---|---|
| 2 | Inventory | Katalog (`PRODUCTS`) | nama, harga. Deskripsi wajib tidak kosong |
| 3 | Detail Produk | Inventory | nama, deskripsi, harga |
| 4 | Cart | Inventory | qty, nama, deskripsi, harga, **urutan** |
| 6 | Checkout Overview | Inventory + hitungan | qty, nama, deskripsi, harga, urutan, subtotal/pajak/total |
| 7 | PDF Overview | Overview + hitungan | qty, nama, deskripsi, harga, urutan, subtotal/pajak/total, info pembayaran & pengiriman |
| 8 | Finish → Checkout Complete | Teks yang diharapkan | header & body "Thank you" |
| 9 | PDF Order Receipt | Overview + hitungan + form + waktu Finish | nama, harga, urutan, subtotal/pajak/total, *Ship To* (nama + kode pos), tanggal order (selisih ≤ 2 menit dari Finish), pesan "Thank you", pola nama file |

**Kenapa Inventory jadi acuan, bukan katalog?** Deskripsi produk tidak disimpan di katalog
(teksnya panjang dan bisa berubah). Yang diuji adalah *konsistensi*: apa pun deskripsi di halaman pertama,
halaman berikutnya dan PDF harus sama persis. Nama dan harga tetap dikunci ke katalog.

**Kenapa receipt tidak dicek deskripsi dan qty-nya?** Receipt Sauce Demo memang tidak memuatnya. Isinya hanya
satu baris `<nama> $<harga>` per item. Jumlah baris tetap harus sama dengan jumlah item di Overview.

Setiap perbandingan memakai `toEqual` pada objek utuh, jadi kalau ada selisih, laporan menampilkan diff
per field, misalnya `price: "$9.99"` vs `"$9.98"`, lengkap dengan label seperti *"Item receipt vs Overview"*.

---

## 2. Satu pembaca untuk semua halaman

Sauce Demo memakai test id yang sama (`inventory-item-name`, `inventory-item-desc`, `inventory-item-price`,
`item-quantity`) di keempat halaman. Karena itu semua Page Object memakai pembaca yang sama di
[`pages/components/item-details.ts`](../../pages/components/item-details.ts):

| Page Object | Method | Hasil |
|---|---|---|
| `InventoryPage` | `readItem(product)` | `ItemDetails` |
| `ProductDetailPage` | `readItem()` | `ItemDetails` |
| `CartPage` | `readLines()` | `OrderLine[]` |
| `CheckoutOverviewPage` | `readLines()`, `readTotals()` | `OrderLine[]`, `OrderSummaryTotals` |
| `CheckoutCompletePage` | `downloadOrderPdf()` | `Download` (file receipt) |

Tipe-tipenya ada di [`test-data/order-item.ts`](../../test-data/order-item.ts). Karena cara membacanya identik,
selisih yang muncul pasti berasal dari halaman, bukan dari cara test membaca.

---

## 3. Mendapatkan PDF

### PDF Overview (dibuat oleh test)

[`utils/pdf.ts`](../../utils/pdf.ts) → `renderPdf(page, { headless })`:

- **Headless (default, CI):** `page.pdf()` langsung dari halaman Overview yang sedang terbuka (A4, warna latar ikut).
- **`--headed` (demo):** `page.pdf()` hanya didukung Chromium headless. Halaman yang sama dibuka ulang di
  Chromium headless terpisah memakai cookie + localStorage sesi ini (Sauce Demo menyimpan sesi dan keranjang di sana).
  Sebelum dicetak, teks halaman salinan **ditunggu sampai identik** dengan halaman asli. Tanpa langkah ini PDF
  bisa kosong karena React belum selesai merender.

PDF ini dibuat **sebelum** Finish, karena setelah Finish keranjang dikosongkan.

### PDF Order Receipt (di-download dari Sauce Demo)

`CheckoutCompletePage.downloadOrderPdf()` mengklik tombol **Generate PDF order** (`getByRole('button', { name: 'Generate PDF order' })`)
dan menunggu event `download`. File disimpan dengan nama aslinya. Nama itu harus berpola
`swag-labs-order-YYYY-MM-DD_HH-mm-ss.pdf`. Receipt dibuat oleh Sauce Demo dengan react-pdf, jadi ini menguji
fitur situsnya, bukan buatan test. Cara ini sama untuk mode headless maupun `--headed`.

---

## 4. Membaca PDF

Teks kedua PDF diekstrak dengan [`pdfjs-dist`](https://www.npmjs.com/package/pdfjs-dist) 2.16.105 (pdf.js dari Mozilla,
build `legacy` untuk Node). Versi ini dipilih karena:

- `pdf-parse` 1.1.1 (pdf.js 1.10) sempat dicoba, tetapi **gagal membaca receipt** ("bad XRef entry"), padahal
  tabel xref receipt sudah dicek valid.
- pdfjs-dist 3.x membawa dependency native `canvas`, dan 4.x ke atas butuh Node 20, sedangkan CI memakai Node 18.
  Versi 2.16.105 murni JavaScript dan menyertakan tipe TypeScript.

Satu baris teks PDF menjadi satu baris teks, tetapi **urutannya mengikuti isi file, bukan tampilan visual**.

### Parser PDF Overview

[`utils/order-summary-pdf.ts`](../../utils/order-summary-pdf.ts) → `parseOrderSummaryPdf(text, namaItemDariOverview)`. Teksnya kira-kira:

```
Checkout: Overview
QTY Description
1
1
Payment Information: ... Item total: $39.98 / Tax: $3.20 / Total: $43.18
Sauce Labs Backpack
carry.allTheThings() with the sleek, ... style with
unequaled laptop and tablet protection.
$29.99
Sauce Labs Bike Light
A red light isn't ... at night. Water-
resistant with 3 lighting modes, 1 AAA battery included.
$9.99
```

1. **Qty** dibaca dari kolom QTY (angka di antara `QTY Description` dan `Payment Information:`), sesuai urutan item.
2. Baris-baris digabung. Baris yang berakhir dengan `-` disambung tanpa spasi (`Water-` + `resistant` → `Water-resistant`).
3. Per item: cari nama (harus muncul setelah item sebelumnya, jadi urutan ikut dicek). Teks sesudah nama sampai
   harga `$x.xx` pertama menjadi deskripsi, dan harga itu menjadi harga item.
4. **Total** dibaca dari `Item total: $…`, `Tax: $…`, dan `Total: $…`.

### Parser PDF Order Receipt

[`utils/order-receipt-pdf.ts`](../../utils/order-receipt-pdf.ts) → `parseOrderReceiptPdf(text)`. Teksnya:

```
Swag Labs
Order Receipt
O R D E R D E TA I L S
Order Date November 30, 2026 at 5:46 PM
S H I P TO
Jane Doe
12345
I T E M S
DESCRIPTION PRICE
Sauce Labs Backpack $29.99
Sauce Labs Bike Light $9.99
Item total $39.98
Tax $3.20
Total $43.18
Thank you for your order! It has been dispatched, ...
```

1. Judul bagian ditulis renggang (`S H I P TO`), jadi spasi diabaikan saat mencocokkan judul.
2. **Ship To** adalah dua baris di antara `SHIP TO` dan `ITEMS`, yaitu nama dan kode pos.
3. **Item** adalah setiap baris di antara `DESCRIPTION PRICE` dan `Item total`, dengan format `<nama> $<harga>`.
   Parser ini tidak memakai nama yang diharapkan, sehingga item tambahan atau nama yang salah tetap terbaca apa adanya.
4. **Tanggal** dibaca dari `Order Date …` dan diubah ke waktu lokal oleh `parseReceiptDate`. Test tidak
   mengatur `timezoneId`, jadi zona waktunya sama dengan browser.

Kalau ada yang hilang atau formatnya berbeda, kedua parser melempar error (`OrderSummaryPdfParseError` /
`OrderReceiptPdfParseError`) dengan pesan yang jelas, ditambah seluruh teks PDF untuk debugging.

Perilaku kedua parser dikunci oleh unit test tanpa browser di
[`tests/ui/pdf-parsers.spec.ts`](../../tests/ui/pdf-parsers.spec.ts). Teks sampelnya adalah hasil pdf.js dari PDF asli.

---

## 5. Batasan yang perlu diketahui

- Parser bergantung pada tata letak halaman Overview dan receipt Sauce Demo. Kalau tata letaknya berubah, unit test
  parser dan E2E akan gagal dengan pesan yang jelas, bukan lulus diam-diam.
- Deskripsi yang benar-benar mengandung `- ` (tanda hubung + spasi) lalu terpotong tepat di situ akan tergabung
  tanpa spasi. Tidak ada produk Sauce Demo yang seperti ini saat ini.
- Tanggal receipt hanya sampai menit, jadi toleransinya 2 menit dari waktu Finish.
- Test ini menyelesaikan pesanan (write), jadi di-skip di env prod seperti E2E checkout lainnya.
