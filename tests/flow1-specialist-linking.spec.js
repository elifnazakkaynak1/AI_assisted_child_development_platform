import { test, expect } from '@playwright/test';

// Flow 1: Specialist linking and access control (uçtan uca)
// Seed verisi: Cem Aydin (teacher2@example.com) hiçbir çocuğa bağlı değildir.
// Selin Yildiz (parent@example.com) Deniz ve Kerem'in velisidir. Tüm şifreler: test

const BASE = 'http://localhost:5173';

async function login(page, email) {
  await page.goto(`${BASE}/login`);
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', 'test');
  await page.click('button[type="submit"]');
}

test.describe('Flow 1 - Specialist linking and access control', () => {
  test('parent links a specialist, specialist gains access, unlinking removes it again', async ({ page, browser }) => {
    // Uzman ve çocuk için ayrı tarayıcı oturumları: her birinin kendi localStorage'ı olur
    const specialistContext = await browser.newContext();
    const specialistPage = await specialistContext.newPage();
    const childContext = await browser.newContext();
    const childPage = await childContext.newPage();

    await test.step('Bağlanmamış uzman henüz hiçbir çocuğu göremez', async () => {
      await login(specialistPage, 'teacher2@example.com');
      await expect(specialistPage).toHaveURL(/.*specialist\/children/);
      await expect(specialistPage.locator('body')).toContainText('Size bağlı çocuk bulunmuyor');
      await expect(specialistPage.locator('strong', { hasText: 'Deniz Yildiz' })).toHaveCount(0);
    });

    await test.step('Veli, uzmanı e-posta ile Deniz\'e bağlar', async () => {
      await login(page, 'parent@example.com');
      await expect(page).toHaveURL(/.*parent\/dashboard/);

      await page.getByRole('link', { name: /Bağlı uzmanları yönet/ }).click();
      await expect(page).toHaveURL(/.*parent\/specialists/);

      await page.selectOption('#childId', { label: 'Deniz Yildiz' });
      await page.fill('#specialistEmail', 'teacher2@example.com');
      await page.selectOption('#specialistType', 'teacher');
      await page.getByRole('button', { name: 'Uzmanı bağla' }).click();

      await expect(page.getByRole('status')).toContainText('Uzman başarıyla bağlandı.');
      await expect(page.locator('strong', { hasText: 'Cem Aydin' })).toBeVisible();
    });

    await test.step('Uzman artık Deniz\'i listesinde görür', async () => {
      await specialistPage.reload();
      await expect(specialistPage.locator('strong', { hasText: 'Deniz Yildiz' })).toBeVisible();
      await expect(specialistPage.locator('body')).not.toContainText('Size bağlı çocuk bulunmuyor');
    });

    await test.step('Veli bağlantıyı kaldırınca uzmanın erişimi kapanır', async () => {
      // Sayfa window.confirm açar; Playwright varsayılan olarak reddeder, o yüzden kabul ediyoruz
      page.once('dialog', (dialog) => dialog.accept());
      // Deniz'in birden fazla uzmanı var, bu yüzden sadece Cem Aydin'in satırındaki düğmeye basılır
      await page.locator('li', { hasText: 'Cem Aydin' }).getByRole('button', { name: 'Bağlantıyı kaldır' }).click();

      await expect(page.getByRole('status')).toContainText('Bağlantı kaldırıldı.');
      await expect(page.locator('strong', { hasText: 'Cem Aydin' })).toHaveCount(0);

      await specialistPage.reload();
      await expect(specialistPage.locator('body')).toContainText('Size bağlı çocuk bulunmuyor');
      await expect(specialistPage.locator('strong', { hasText: 'Deniz Yildiz' })).toHaveCount(0);
    });

    await test.step('Çocuk hesabı veli sayfasına giremez', async () => {
      await login(childPage, 'child@example.com');
      await expect(childPage).toHaveURL(/.*child\/tasks/);

      await childPage.goto(`${BASE}/parent/specialists`);
      await expect(childPage).toHaveURL(/.*unauthorized/);
    });

    await specialistContext.close();
    await childContext.close();
  });
});
