import { test, expect } from '@playwright/test';

// BONUS - AI görev önerileri (uçtan uca, mock modda: CI'da AI_MODE=mock)
// Kerem Yildiz, 09.11 – 15.11.2026 haftasında 2 kayıt var (1 görev + 1 gözlem),
// bu yüzden mock modu 2 öneri döner. Atanan görev 2027 tarihli: M7 ve M8 testlerinin haftalarını bozmaz.

const BASE = 'http://localhost:5173';
const FROM = '2026-11-09';
const TO = '2026-11-15';
const ACCEPTED_TITLE = 'Mock suggestion: 5 dakika nefes egzersizi';

async function login(page, email) {
  await page.goto(`${BASE}/login`);
  await page.fill('input[type="email"]', email);
  await page.fill('input[type="password"]', 'test');
  await page.click('button[type="submit"]');
}

async function openSuggestions(page, from = FROM, to = TO) {
  const start = page.getByLabel('Başlangıç', { exact: true });
  const end = page.getByLabel('Bitiş', { exact: true });

  // Sayfa yeniden yüklenirse (Vite ilk açılışta yapabilir) alanlar sıfırlanır; değerler oturana kadar tekrar dene
  await expect(async () => {
    await start.fill(from);
    await end.fill(to);
    await expect(start).toHaveValue(from, { timeout: 1000 });
    await expect(end).toHaveValue(to, { timeout: 1000 });
  }).toPass({ timeout: 15000 });

  await page.getByRole('button', { name: 'Görev önerisi al' }).click();
}

test.describe('Bonus - AI task suggestions', () => {
  test('parent rejects one suggestion and turns another into a real task', async ({ page }) => {
    await login(page, 'parent@example.com');
    await page.selectOption('#parent-child', { label: 'Kerem Yildiz' });
    await page.getByRole('link', { name: /Haftalık AI özetini aç/ }).click();
    await expect(page).toHaveURL(/.*children\/\d+\/ai-summary/);

    await test.step('Öneriler etiketli ve dayandığı kayıtlarla gelir', async () => {
      await openSuggestions(page);

      await expect(page.getByText('AI-generated', { exact: true })).toBeVisible();
      const cards = page.getByTestId('task-suggestion');
      await expect(cards).toHaveCount(2);
      await expect(cards.nth(0)).toContainText('Mock suggestion: 10 dakika sesli okuma');
      await expect(cards.nth(0)).toContainText(/Dayandığı kayıtlar: Görev #\d+/);
      await expect(cards.nth(1)).toContainText(/Dayandığı kayıtlar: Gözlem #\d+/);
    });

    await test.step('Reddedilen öneri listeden kalkar, görev oluşmaz', async () => {
      await page.getByTestId('task-suggestion').nth(0).getByRole('button', { name: 'Reddet' }).click();
      await expect(page.getByTestId('task-suggestion')).toHaveCount(1);
      await expect(page.getByText('Mock suggestion: 10 dakika sesli okuma')).toHaveCount(0);
    });

    await test.step('Kabul edilen öneri tarih seçilerek göreve dönüşür', async () => {
      const card = page.getByTestId('task-suggestion').first();
      await expect(card).toContainText(ACCEPTED_TITLE);

      await card.getByLabel('Son tarih').fill('2027-01-04');
      await card.getByRole('button', { name: 'Göreve dönüştür' }).click();
      await expect(card.getByRole('status')).toContainText('Görev atandı.');
    });

    await test.step('Görev, veli panelindeki görev listesinde görünür', async () => {
      await page.getByRole('link', { name: /Geri dön/ }).click();
      await expect(page).toHaveURL(/.*parent\/dashboard/);
      await page.selectOption('#parent-child', { label: 'Kerem Yildiz' });

      await expect(page.getByRole('heading', { name: ACCEPTED_TITLE }).first()).toBeVisible();
    });
  });

  test('specialist can get and dismiss suggestions', async ({ page }) => {
    await login(page, 'teacher@example.com');
    await page
      .locator('li', { hasText: 'Kerem Yildiz' })
      .getByRole('link', { name: /Haftalık AI özeti/ })
      .click();
      await expect(page).toHaveURL(/.*children\/\d+\/ai-summary/);

    await openSuggestions(page);

    const cards = page.getByTestId('task-suggestion');
    await expect(cards).toHaveCount(2);

    await cards.nth(0).getByRole('button', { name: 'Reddet' }).click();
    await page.getByTestId('task-suggestion').first().getByRole('button', { name: 'Reddet' }).click();
    await expect(page.getByTestId('task-suggestion')).toHaveCount(0);
  });

  test('a period without records shows a message and no suggestions', async ({ page }) => {
    await login(page, 'parent@example.com');
    await page.selectOption('#parent-child', { label: 'Kerem Yildiz' });
    await page.getByRole('link', { name: /Haftalık AI özetini aç/ }).click();


    await expect(page).toHaveURL(/.*children\/\d+\/ai-summary/);

    await openSuggestions(page, '2026-10-05', '2026-10-11');

    await expect(page.getByText('Bu tarih aralığında öneri üretmek için kayıt bulunmuyor.')).toBeVisible();
    await expect(page.getByTestId('task-suggestion')).toHaveCount(0);
  });

  test('child and unlinked specialist cannot get suggestions', async ({ request }) => {
    const tokenOf = async (email) =>
      (await (await request.post(`${BASE}/api/auth/login`, { data: { email, password: 'test' } })).json()).token;

    const parentToken = await tokenOf('parent@example.com');
    const children = await (
      await request.get(`${BASE}/api/children`, { headers: { Authorization: `Bearer ${parentToken}` } })
    ).json();
    const kerem = children.find((child) => child.name === 'Kerem Yildiz');
    const url = `${BASE}/api/children/${kerem.id}/ai-task-suggestions?from=${FROM}&to=${TO}`;

    for (const email of ['child2@example.com', 'teacher2@example.com']) {
      const headers = { Authorization: `Bearer ${await tokenOf(email)}` };
      expect((await request.post(url, { headers })).status()).toBe(403);
    }
    expect((await request.post(url)).status()).toBe(401);
  });
});