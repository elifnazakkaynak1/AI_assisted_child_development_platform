
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

test('[M6] Linked specialist uploads, lists and downloads a document; Child cannot see documents', async ({ page, browser }) => {
  const filename = `m6-e2e-${Date.now()}.png`;

  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9WlWxlkAAAAASUVORK5CYII=',
    'base64'
  );

  // Linked specialist: Murat, linked to Deniz in seed data.
  await page.goto('/login');
  await page.locator('input[type="email"]').fill('teacher@example.com');
  await page.locator('input[type="password"]').fill('test');
  await page.locator('button[type="submit"]').click();

  await expect(page).toHaveURL(/\/specialist\/children/);

  await page.locator('li')
    .filter({ hasText: 'Deniz Yildiz' })
    .getByRole('button', { name: 'Programını aç' })
    .click();

  const documents = page.getByRole('heading', {
    name: 'Belgeler',
    exact: true
  }).locator('..');

  await expect(documents).toBeVisible();

  // Upload an image through the real UI.
  await documents.locator('input[type="file"]').setInputFiles({
    name: filename,
    mimeType: 'image/png',
    buffer: png
  });

  await documents.getByRole('button', {
    name: 'Belge Yükle'
  }).click();

  await expect(documents.getByRole('status'))
    .toContainText('Belge başarıyla yüklendi.');

  // Verify the required metadata in the document list.
  const row = documents.locator('tbody tr').filter({
    hasText: filename
  });

  await expect(row).toBeVisible();
  await expect(row.locator('td').nth(0)).toContainText(filename);
  await expect(row.locator('td').nth(1)).toHaveText('PNG');
  await expect(row.locator('td').nth(2)).toHaveText('Murat Kaya');
  await expect(row.locator('td').nth(3))
    .toHaveText(/^\d{2}\.\d{2}\.\d{4}$/);

  // Download the uploaded document.
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    row.getByRole('button', { name: 'İndir' }).click()
  ]);

  expect(download.suggestedFilename()).toBe(filename);
  expect(await download.failure()).toBeNull();
  expect(readFileSync(await download.path()).equals(png)).toBe(true);

  // Child must not see the Documents section.
  const childContext = await browser.newContext();

  try {
    const childPage = await childContext.newPage();

    await childPage.goto('/login');
    await childPage.locator('input[type="email"]')
      .fill('child@example.com');
    await childPage.locator('input[type="password"]')
      .fill('test');
    await childPage.locator('button[type="submit"]').click();

    await expect(childPage).toHaveURL(/\/child\/tasks/);
    await expect(childPage.getByRole('heading', {
      name: 'Belgeler',
      exact: true
    })).toHaveCount(0);
  } finally {
    await childContext.close();
  }
});
