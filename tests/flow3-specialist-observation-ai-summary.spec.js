import { test, expect } from '@playwright/test';

async function login(page, email) {
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill('test');
  await page.locator('button[type="submit"]').click();
}

test.describe('Flow 3 - Specialist observation and AI summary', () => {
  test('[M5][M8] Linked specialist adds dated observation, AI summary in mock mode is labelled AI-generated with source links, and child cannot see either', async ({
    page,
    browser,
  }) => {
    const uniqueId = Date.now();
    const observationContent = `E2E Uzman Gozlemi ${uniqueId}: Dikkat ve katilim yuksek.`;

    // Get today's date in DD.MM.YYYY (for M5 observation form) and YYYY-MM-DD (for M8 AI summary range)
    const { displayDate, isoDate } = await page.evaluate(() => {
      const now = new Date();
      const day = String(now.getDate()).padStart(2, '0');
      const month = String(now.getMonth() + 1).padStart(2, '0');
      const year = now.getFullYear();
      return {
        displayDate: `${day}.${month}.${year}`,
        isoDate: `${year}-${month}-${day}`,
      };
    });

    let createdObservationId;
    let childId;

    // 1. Linked specialist logs in and adds a dated observation (M5)
    await test.step('Linked specialist adds a dated observation for Deniz Yildiz', async () => {
      await login(page, 'teacher@example.com');
      await expect(page).toHaveURL(/\/specialist\/children/);

      const denizRow = page.locator('li', { hasText: 'Deniz Yildiz' });
      await expect(denizRow).toBeVisible();
      await denizRow.getByRole('button', { name: 'Programını aç' }).click();

      const obsSection = page.locator('section', {
        has: page.getByRole('heading', { name: 'Uzman Gözlemleri' }),
      });
      await expect(obsSection).toBeVisible();

      await obsSection.getByLabel(/Gözlem Tarihi/).fill(displayDate);
      await obsSection.getByLabel(/Gözlem Metni/).fill(observationContent);

      const createResponsePromise = page.waitForResponse(
        (res) =>
          res.url().includes('/observations') &&
          res.request().method() === 'POST' &&
          res.status() === 201
      );

      await obsSection.getByRole('button', { name: 'Gözlemi Kaydet' }).click();

      const createResponse = await createResponsePromise;
      const createdObs = await createResponse.json();
      createdObservationId = createdObs.id;
      childId = createdObs.child_id;

      await expect(obsSection.getByRole('status')).toContainText('Gözlem başarıyla kaydedildi.');
      await expect(obsSection.getByText(observationContent)).toBeVisible();
    });

    // 2. Parent logs in, generates the AI summary in mock mode, and verifies label + source records (M8)
    const parentContext = await browser.newContext();
    try {
      const parentPage = await parentContext.newPage();

      await test.step('Parent generates AI summary in mock mode and verifies AI-generated label and source links', async () => {
        await login(parentPage, 'parent@example.com');
        await expect(parentPage).toHaveURL(/\/parent\/dashboard/);

        await parentPage.locator('#parent-child').selectOption({ label: 'Deniz Yildiz' });
        await parentPage.getByRole('link', { name: /Haftalık AI özetini aç/ }).click();
        await expect(parentPage).toHaveURL(new RegExp(`/children/${childId}/ai-summary`));

        // Ensure date range includes the newly added observation
        await parentPage.getByLabel('Başlangıç').fill(isoDate);
        await parentPage.getByLabel('Bitiş').fill(isoDate);

        const summaryResponsePromise = parentPage.waitForResponse(
          (res) =>
            res.url().includes(`/api/children/${childId}/ai-summary`) &&
            res.request().method() === 'POST' &&
            res.status() === 200
        );

        await parentPage.getByRole('button', { name: 'Özet oluştur' }).click();

        const summaryResponse = await summaryResponsePromise;
        const summaryBody = await summaryResponse.json();

        // Verify mock mode response fields
        expect(summaryBody.generated).toBe(true);
        expect(summaryBody.label).toBe('AI-generated');
        expect(summaryBody.sources).toContain(`observation-${createdObservationId}`);

        // Verify UI renders the "AI-generated" label, mock text, and source record link/badge
        await expect(parentPage.getByText('AI-generated', { exact: true })).toBeVisible();
        await expect(parentPage.getByText(/Mock summary for parent:/i)).toBeVisible();
        await expect(
          parentPage.getByRole('heading', { name: 'Kaynak kayıtlar' })
        ).toBeVisible();
        await expect(
          parentPage.getByText(`Gözlem #${createdObservationId}`, { exact: true })
        ).toBeVisible();
      });
    } finally {
      await parentContext.close();
    }

    // 3. Child logs in and verifies they cannot see observations or the AI summary
    const childContext = await browser.newContext();
    try {
      const childPage = await childContext.newPage();

      await test.step('Child cannot see specialist observations or the AI summary', async () => {
        await login(childPage, 'child@example.com');
        await expect(childPage).toHaveURL(/\/child\/tasks/);

        // Child UI must not expose observations section, observation text, or AI summary links
        await expect(childPage.getByText('Uzman Gözlemleri')).toHaveCount(0);
        await expect(childPage.getByText(observationContent)).toHaveCount(0);
        await expect(childPage.getByText('AI-generated')).toHaveCount(0);
        await expect(childPage.locator(`a[href*="ai-summary"]`)).toHaveCount(0);

        // Navigating directly to the AI summary route redirects child to /unauthorized
        await childPage.goto(`/children/${childId}/ai-summary`);
        await expect(childPage).toHaveURL(/\/unauthorized/);

        // Direct API calls to observations and ai-summary return 403 Forbidden for child role
        const childToken = await childPage.evaluate(() => localStorage.getItem('token'));
        const obsApiRes = await childPage.request.get(
          `http://localhost:3000/api/children/${childId}/observations`,
          { headers: { Authorization: `Bearer ${childToken}` } }
        );
        expect(obsApiRes.status()).toBe(403);

        const aiApiRes = await childPage.request.post(
          `http://localhost:3000/api/children/${childId}/ai-summary?from=${isoDate}&to=${isoDate}`,
          { headers: { Authorization: `Bearer ${childToken}` } }
        );
        expect(aiApiRes.status()).toBe(403);
      });
    } finally {
      await childContext.close();
    }
  });
});
