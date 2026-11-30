import { expect, type Locator, type Page } from '@playwright/test';
import { BasePage } from './BasePage';
import type { Product, SortOption } from '../test-data/products';
import { formatPrice, type ItemDetails } from '../test-data/order-item';
import { readItemDetails } from './components/item-details';

export class InventoryPage extends BasePage {
  protected readonly urlPattern = /\/inventory\.html$/;

  readonly title: Locator;
  readonly items: Locator;
  readonly cartLink: Locator;
  readonly cartBadge: Locator;
  readonly menuButton: Locator;
  readonly logoutLink: Locator;
  readonly sortSelect: Locator;
  readonly activeSortOption: Locator;
  readonly itemNames: Locator;
  readonly itemPrices: Locator;

  constructor(page: Page) {
    super(page);
    this.title = page.getByTestId('title');
    this.items = page.getByTestId('inventory-item');
    this.cartLink = page.getByTestId('shopping-cart-link');
    this.cartBadge = page.getByTestId('shopping-cart-badge');
    this.menuButton = page.getByRole('button', { name: 'Open Menu' });
    this.logoutLink = page.getByTestId('logout-sidebar-link');
    this.sortSelect = page.getByTestId('product-sort-container');
    this.activeSortOption = page.getByTestId('active-option');
    this.itemNames = this.items.getByTestId('inventory-item-name');
    this.itemPrices = this.items.getByTestId('inventory-item-price');
  }

  async sortBy(option: SortOption): Promise<void> {
    await this.sortSelect.selectOption(option.value);
    await this.expectActiveSort(option);
  }

  async expectActiveSort(option: SortOption): Promise<void> {
    await expect(this.sortSelect).toHaveValue(option.value);
    await expect(this.activeSortOption).toHaveText(option.label);
  }

  /**
   * Memastikan SELURUH daftar produk tampil persis sesuai urutan `expected`:
   * jumlah, nama, dan harga per posisi. Assertion array bersifat web-first
   * (auto-retry), jadi tidak butuh wait manual setelah sort.
   */
  async expectProductsInOrder(expected: readonly Product[]): Promise<void> {
    await expect(this.items).toHaveCount(expected.length);
    await expect(this.itemNames).toHaveText(expected.map((p) => p.name));
    await expect(this.itemPrices).toHaveText(expected.map((p) => formatPrice(p.price)));
  }

  private itemByName(name: string): Locator {
    return this.items.filter({ hasText: name });
  }

  async expectLoaded(expectedItemCount: number): Promise<void> {
    await this.expectToBeOnPage();
    await expect(this.title).toHaveText('Products');
    await expect(this.items).toHaveCount(expectedItemCount);
  }

  async expectProductListed(product: Product): Promise<void> {
    const item = this.itemByName(product.name);
    await expect(item).toHaveCount(1);
    await expect(item.getByTestId('inventory-item-price')).toHaveText(formatPrice(product.price));
  }

  /** Nama, deskripsi, dan harga produk seperti yang tampil di daftar produk. */
  async readItem(product: Product): Promise<ItemDetails> {
    const item = this.itemByName(product.name);
    await expect(item).toHaveCount(1);
    return readItemDetails(item);
  }

  /** Klik nama produk untuk membuka halaman detailnya. */
  async openProductDetails(product: Product): Promise<void> {
    await this.itemByName(product.name).getByTestId('inventory-item-name').click();
  }

  async addToCart(product: Product): Promise<void> {
    await this.itemByName(product.name).getByRole('button', { name: 'Add to cart' }).click();
  }

  async removeFromCart(product: Product): Promise<void> {
    await this.itemByName(product.name).getByRole('button', { name: 'Remove' }).click();
  }

  async expectProductInCart(product: Product): Promise<void> {
    await expect(this.itemByName(product.name).getByRole('button', { name: 'Remove' })).toBeVisible();
  }

  /** Jika count = 0, badge tidak boleh ada di DOM. */
  async expectCartBadgeCount(count: number): Promise<void> {
    if (count === 0) {
      await expect(this.cartBadge).toHaveCount(0);
    } else {
      await expect(this.cartBadge).toHaveText(String(count));
    }
  }

  async openCart(): Promise<void> {
    await this.cartLink.click();
  }

  async logout(): Promise<void> {
    await this.menuButton.click();
    await this.logoutLink.click();
  }
}
