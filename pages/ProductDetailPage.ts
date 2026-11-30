import { expect, type Locator, type Page } from '@playwright/test';
import { BasePage } from './BasePage';
import { readItemDetails } from './components/item-details';
import type { ItemDetails } from '../test-data/order-item';

/** Halaman detail satu produk (dibuka dengan klik nama produk di Inventory). */
export class ProductDetailPage extends BasePage {
  protected readonly urlPattern = /\/inventory-item\.html\?id=\d+$/;

  readonly item: Locator;
  readonly addToCartButton: Locator;
  readonly removeButton: Locator;
  readonly backButton: Locator;

  constructor(page: Page) {
    super(page);
    this.item = page.getByTestId('inventory-item');
    this.addToCartButton = page.getByTestId('add-to-cart');
    this.removeButton = page.getByTestId('remove');
    this.backButton = page.getByTestId('back-to-products');
  }

  async expectLoaded(productName: string): Promise<void> {
    await this.expectToBeOnPage();
    await expect(this.item.getByTestId('inventory-item-name')).toHaveText(productName);
  }

  async readItem(): Promise<ItemDetails> {
    return readItemDetails(this.item);
  }

  async addToCart(): Promise<void> {
    await this.addToCartButton.click();
    await expect(this.removeButton).toBeVisible();
  }

  async backToProducts(): Promise<void> {
    await this.backButton.click();
  }
}
