import { test, expect } from '@playwright/test';

// M7 - Weekly statistics (uçtan uca)
// Seed verisi (Kerem Yildiz, parent@example.com'un ikinci çocuğu). Görevler due_date'e göre haftaya girer:
//   09.11 – 15.11.2026: "Kısa hikâyeyi sesli anlat" (language, completed)   -> 1/1, %100
//   16.11 – 22.11.2026: "10 toplama sorusu çöz"      (academic, pending)     -> 0/1, %0
//   23.11 – 29.11.2026: görev yok                                            -> boş hafta
// Kerem seçildi çünkü diğer akış testleri genelde Deniz'in görevlerini değiştiriyor.

const BASE = 'http://localhost:5173';

async function login(page, email) {
  await page.goto(`${BASE}/login`);
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', 'test');
  await page.click('button[type="submit"]');
}

// İstatistik bölümü (sayfada başka <section>'lar da olduğu için başlığa göre bulunur)
const statisticsSection = (page) =>
  page.locator('section').filter({
    has: page.getByRole('heading', { name: 'Haftalık Gelişim İstatistikleri' }),
  });

test.describe('M7 - Weekly statistics', () => {
  test('parent sees completion rate by week and by development area', async ({ page }) => {
    await login(page, 'parent@example.com');
    await expect(page).toHaveURL(/.*parent\/dashboard/);

    await page.selectOption('#parent-child', { label: 'Kerem Yildiz' });
    const stats = statisticsSection(page);
    await expect(stats).toBeVisible();

    await test.step('Tamamlanmış görevi olan hafta: %100', async () => {
      await stats.getByLabel('İstatistik tarihi').fill('12.11.2026'); // haftanın herhangi bir günü yeter

      await expect(stats).toContainText(/09\.11\.2026\s*–\s*15\.11\.2026/);
      await expect(stats.getByText('%100', { exact: true })).toBeVisible();
      await expect(stats.getByText('1 / 1 görev tamamlandı')).toBeVisible();
      await expect(stats.getByLabel('Genel tamamlanma oranı')).toHaveJSProperty('value', 100);

      // Alan bazında: sadece Dil dolu, Akademik boş
      await expect(stats.getByLabel('Dil tamamlanma oranı')).toHaveJSProperty('value', 100);
      await expect(stats.getByLabel('Akademik tamamlanma oranı')).toHaveJSProperty('value', 0);
      await expect(stats).toContainText('%100 (1/1)');
    });

    await test.step('Sonraki hafta: görev var ama tamamlanmamış, %0', async () => {
      await stats.getByRole('button', { name: /Sonraki Hafta/ }).click();

      await expect(stats).toContainText(/16\.11\.2026\s*–\s*22\.11\.2026/);
      await expect(stats.getByText('%0', { exact: true })).toBeVisible();
      await expect(stats.getByText('0 / 1 görev tamamlandı')).toBeVisible();
      await expect(stats.getByLabel('Akademik tamamlanma oranı')).toHaveJSProperty('value', 0);
      await expect(stats).toContainText('%0 (0/1)');
    });

    await test.step('Görevi olmayan hafta: boş durum mesajı', async () => {
      await stats.getByRole('button', { name: /Sonraki Hafta/ }).click();

      await expect(stats).toContainText(/23\.11\.2026\s*–\s*29\.11\.2026/);
      await expect(stats.getByText('0 / 0 görev tamamlandı')).toBeVisible();
      await expect(stats).toContainText('Bu hafta için henüz görev bulunmuyor.');
    });

    await test.step('Önceki hafta düğmesi geri döner', async () => {
      await stats.getByRole('button', { name: /Önceki Hafta/ }).click();

      await expect(stats).toContainText(/16\.11\.2026\s*–\s*22\.11\.2026/);
      await expect(stats.getByText('0 / 1 görev tamamlandı')).toBeVisible();
    });
  });

    test('invalid date shows a validation message', async ({ page }) => {
    await login(page, 'parent@example.com');
    const stats = statisticsSection(page);
    await expect(stats).toBeVisible();

    // İlk istatistik yüklemesi bitmeden yazarsak sayfa değeri sıfırlayabilir; önce yüklenmesini bekle
    await expect(stats.getByText('Hafta:')).toBeVisible();

    const dateInput = stats.getByLabel('İstatistik tarihi');

    // Yük altında sayfa alanı sıfırlarsa yazmayı baştan dene
    await expect(async () => {
      await dateInput.fill('31.02.2026'); // takvimde olmayan tarih
      await dateInput.blur();
      await expect(stats.getByRole('alert')).toContainText('Geçerli bir tarih girin (GG.AA.YYYY).', { timeout: 1000 });
    }).toPass({ timeout: 10000 });
  });

  test('statistics are parent-only: specialist and child cannot read them', async ({ page, request }) => {
    // Çocuğun id'sini seed sırasına güvenmeden velinin çocuk listesinden bul
    const tokenOf = async (email) =>
      (await (await request.post(`${BASE}/api/auth/login`, { data: { email, password: 'test' } })).json()).token;

    const parentToken = await tokenOf('parent@example.com');
    const children = await (
      await request.get(`${BASE}/api/children`, { headers: { Authorization: `Bearer ${parentToken}` } })
    ).json();
    const kerem = children.find((child) => child.name === 'Kerem Yildiz');
    const url = `${BASE}/api/analytics/${kerem.id}?week=2026-11-12`;

    await test.step('Veli rakamları API\'den alır', async () => {
      const res = await request.get(url, { headers: { Authorization: `Bearer ${parentToken}` } });
      expect(res.status()).toBe(200);
      const body = await res.json();
      expect(body.totalTasks).toBe(1);
      expect(body.completedTasks).toBe(1);
      expect(body.completionRate).toBe(100);
    });

    await test.step('Bağlı uzman ve çocuk 403 alır', async () => {
      for (const email of ['teacher@example.com', 'child2@example.com']) {
        const token = await tokenOf(email);
        const res = await request.get(url, { headers: { Authorization: `Bearer ${token}` } });
        expect(res.status()).toBe(403);
      }
    });

    await test.step('Token olmadan 401 döner', async () => {
      expect((await request.get(url)).status()).toBe(401);
    });

    await test.step('Uzman panelinde istatistik bölümü yok', async () => {
      await login(page, 'teacher@example.com');
      await expect(page).toHaveURL(/.*specialist\/children/);
      await expect(page.getByRole('heading', { name: 'Haftalık Gelişim İstatistikleri' })).toHaveCount(0);
    });
  });
});
