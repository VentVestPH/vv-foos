import { expect, test, type Page } from '@playwright/test';
import { PERSONA_EMAILS, gotoAsSignedIn, searchList, signIn } from '../../support/e2e-helpers';

const ROWS = '.table-wrap tbody tr:not(:has(td[colspan]))';

async function names(page: Page): Promise<string[]> {
  return (await page.locator(ROWS).locator('.link-btn').allInnerTexts()).map((n) => n.trim());
}

async function searchAndOpenSecond(page: Page) {
  await gotoAsSignedIn(page, '/recruit/candidates');
  const rows = page.locator(ROWS);
  await expect(rows.first()).toBeVisible({ timeout: 30000 });
  const term = (await rows.first().locator('.link-btn').innerText()).trim().split(' ')[0] ?? '';
  expect(term.length).toBeGreaterThan(2);
  await searchList(page, 'Search Candidates', term);
  await expect(page).toHaveURL(new RegExp(`search=${encodeURIComponent(term)}`), { timeout: 20000 });
  await expect.poll(async () => (await names(page)).length, { timeout: 20000 }).toBeGreaterThan(0);
  const found = await names(page);
  await rows.nth(Math.min(1, found.length - 1)).locator('.link-btn').click();
  await expect(page).toHaveURL(/\/recruit\/candidates\/[0-9a-f-]{36}/, { timeout: 25000 });
  return { term, found };
}

async function expectSearchRestored(page: Page, term: string, found: string[]) {
  await expect(page).toHaveURL(new RegExp(`/recruit/candidates\\?.*search=${encodeURIComponent(term)}`), {
    timeout: 25000,
  });
  await expect(page.getByRole('searchbox', { name: 'Search Candidates' })).toHaveValue(term);
  await expect.poll(() => names(page), { timeout: 25000 }).toEqual(found);
}

test.describe('a candidate search survives opening a record', () => {
  test('the browser Back button brings the same search and results back', async ({ page }) => {
    await signIn(page, PERSONA_EMAILS.recruiter);
    const { term, found } = await searchAndOpenSecond(page);
    await page.goBack();
    await expectSearchRestored(page, term, found);
  });

  test('Return to search brings the same search and results back', async ({ page }) => {
    await signIn(page, PERSONA_EMAILS.recruiter);
    const { term, found } = await searchAndOpenSecond(page);
    await page.getByRole('button', { name: 'Return to search' }).click();
    await expectSearchRestored(page, term, found);
  });

  test('the search is saved in the Recently Viewed rail and reopens from it', async ({ page }) => {
    await signIn(page, PERSONA_EMAILS.recruiter);
    const { term, found } = await searchAndOpenSecond(page);
    const rail = page.locator('aside, .fo-sidebar').first();
    const saved = rail.locator('.fo-recent-item', { hasText: `Candidates: "${term}"` }).first();
    await expect(saved).toBeVisible({ timeout: 20000 });
    await saved.click();
    await expectSearchRestored(page, term, found);
  });

  test('the Candidates list has a rows-per-page selector', async ({ page }) => {
    await signIn(page, PERSONA_EMAILS.recruiter);
    await gotoAsSignedIn(page, '/recruit/candidates');
    await expect(page.locator(ROWS).first()).toBeVisible({ timeout: 30000 });
    await expect(page.getByRole('combobox', { name: 'Rows per page' }).first()).toBeVisible();
  });
});
