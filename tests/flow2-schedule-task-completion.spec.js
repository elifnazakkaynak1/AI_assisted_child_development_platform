
import { test, expect } from '@playwright/test';

async function login(page, email) {
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill('test');
  await page.locator('button[type="submit"]').click();
}

test('[M3][M4] Parent schedules event, assigns task, Child completes, Parent sees completed', async ({ page, browser }) => {
  const uniqueId = Date.now();
  const eventTitle = `E2E Haftalik Etkinlik ${uniqueId}`;
  const taskTitle = `E2E Gorev ${uniqueId}`;

  // Use the browser's current date so the event appears in "Bu hafta".
  const today = await page.evaluate(() => {
    const date = new Date();
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    return `${day}.${month}.${date.getFullYear()}`;
  });

  // 1. Parent logs in and selects Deniz.
  await login(page, 'parent@example.com');
  await expect(page).toHaveURL(/\/parent\/dashboard/);

  await page.locator('#parent-child').selectOption({
    label: 'Deniz Yildiz'
  });

  // 2. M3: Parent adds a weekly event.
  await page.locator('#event-title').fill(eventTitle);
  await page.locator('#event-date').fill(today);
  await page.locator('#event-start').fill('10:00');
  await page.locator('#event-end').fill('10:30');

  await page.getByRole('button', {
    name: /Etkinliği kaydet/
  }).click();

  await expect(
    page.getByText('Etkinlik başarıyla eklendi!')
  ).toBeVisible();

  // Verify the event appears in the weekly view.
  const weeklySchedule = page.getByRole('region', {
    name: 'Haftalık program'
  });

  await expect(
    weeklySchedule.getByText(eventTitle, { exact: true })
  ).toBeVisible();

  // 3. M4: Parent assigns a task to Deniz.
  const taskForm = page.getByRole('heading', {
    name: 'Görev Ata',
    exact: true
  }).locator('..');

  await taskForm.getByPlaceholder(
    'Örn. 20 dakika kitap oku'
  ).fill(taskTitle);

  await taskForm.getByRole('combobox', {
    name: /Gelişim Alanı/
  }).selectOption('academic');

  await taskForm.getByPlaceholder(
    'Örn. 20.11.2026'
  ).fill(today);

  await taskForm.getByRole('button', {
    name: 'Görev Ata',
    exact: true
  }).click();

  await expect(
    taskForm.getByText('Görev başarıyla atandı.')
  ).toBeVisible();

  // 4. Child logs in separately and completes that task.
  const childContext = await browser.newContext();

  try {
    const childPage = await childContext.newPage();

    await login(childPage, 'child@example.com');
    await expect(childPage).toHaveURL(/\/child\/tasks/);

    const childTask = childPage.locator('article').filter({
      has: childPage.getByRole('heading', {
        name: taskTitle,
        exact: true
      })
    });

    await expect(childTask).toBeVisible();

    await childTask.getByRole('button', {
      name: /işaretle|tamamla/i
    }).click();

    await expect(
      childTask.getByText('✓ Tamamlandı')
    ).toBeVisible();

  } finally {
    await childContext.close();
  }

  // 5. The assigner (Parent) sees the completed status.
  await page.getByRole('button', {
    name: 'Görevleri Yenile'
  }).click();

  const parentTask = page.locator('article').filter({
    has: page.getByRole('heading', {
      name: taskTitle,
      exact: true
    })
  });

  await expect(parentTask).toBeVisible();
  await expect(
    parentTask.getByText('✓ Tamamlandı')
  ).toBeVisible();
});
