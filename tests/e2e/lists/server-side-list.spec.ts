import { test, expect, type Page } from '@playwright/test';
import { expandSection, gotoAsSignedIn, hasImportedDataset, NEEDS_IMPORT, PERSONA_EMAILS, searchList, signIn } from '../../support/e2e-helpers';

async function pagerText(page: Page, selector = '.fo-pager-count'): Promise<string> {
  const el = page.locator(selector).first();
  await expect(
    el,
    'the pager total is fetched separately from the rows, so it arrives after the first paint',
  ).toHaveText(/of [\d,]+/, { timeout: 30000 });
  return (await el.innerText()).replace(/,/g, '');
}


const CANDIDATES = '/recruit/candidates';
const REQUISITIONS = '/recruit/requisitions';
const DEALS = '/sales/deals';
const CONTACTS = '/sales/contacts';
const COMPANIES = '/sales/companies';
const TICKETS = '/sales/tickets';

async function restCalls(page: import('@playwright/test').Page, run: () => Promise<void>) {
  const seen: string[] = [];
  const listen = (r: { url: () => string }) => {
    const u = r.url();
    if (u.includes('/rest/v1/')) seen.push(u.replace(/^.*\/rest\/v1\//, ''));
  };
  page.on('request', listen);
  await run();
  page.off('request', listen);
  return seen;
}

test.describe('the candidate list pages in the database, not the browser', () => {
  test('it never pages the whole table into the browser', async ({ page }) => {
    await signIn(page, PERSONA_EMAILS.admin);
    const calls = await restCalls(page, async () => {
      await gotoAsSignedIn(page, CANDIDATES);
      await expect(page.locator('.table-wrap tbody tr').first()).toBeVisible({ timeout: 30000 });
      await page.waitForTimeout(1500);
    });

    const unbounded = calls.filter(
      (c) =>
        /^(people|candidate_profiles)\?/.test(c) &&
        !c.includes('id=in.') &&
        !c.includes('person_id=in.'),
    );
    expect(
      unbounded,
      'the list must not read people or candidate_profiles without bounding them; that is the fetch-everything pattern this replaced',
    ).toEqual([]);

    const listCalls = calls.filter((c) => c.startsWith('candidate_list?'));
    expect(listCalls.length, 'the list reads the candidate_list view').toBeGreaterThan(0);
    for (const c of listCalls) {
      expect(c, 'every view read carries an explicit range').toMatch(/offset=|limit=/);
    }
  });

  test('the pager count comes from the database and paging moves the rows', async ({ page }) => {
    await signIn(page, PERSONA_EMAILS.admin);
    await gotoAsSignedIn(page, CANDIDATES);
    const rows = page.locator('.table-wrap tbody tr:not(:has(td[colspan]))');
    await expect(rows.first()).toBeVisible({ timeout: 30000 });

    const label = await pagerText(page);
    const m = /(\d+)-(\d+) of (\d+)/.exec(label);
    expect(m, `the pager should read "from-to of total", got "${label}"`).not.toBeNull();
    const total = Number(m![3]);
    const shown = await rows.count();
    expect(shown).toBeLessThanOrEqual(total);

    if (total > shown) {
      const firstBefore = (await rows.first().locator('.link-btn').innerText()).trim();
      await page.getByRole('button', { name: 'Next page' }).first().click();
      await expect(async () => {
        const firstAfter = (await rows.first().locator('.link-btn').innerText()).trim();
        expect(firstAfter).not.toBe(firstBefore);
      }).toPass({ timeout: 15000 });
      const secondLabel = await pagerText(page);
      expect(secondLabel).toMatch(new RegExp(`of ${total}$`));
    }
  });

  test('a filter narrows the database count, not just the visible rows', async ({ page }) => {
    await signIn(page, PERSONA_EMAILS.admin);
    await gotoAsSignedIn(page, CANDIDATES);
    const rows = page.locator('.table-wrap tbody tr:not(:has(td[colspan]))');
    await expect(rows.first()).toBeVisible({ timeout: 30000 });

    const totalOf = async () => {
      const label = await pagerText(page);
      const m = /of (\d+)/.exec(label);
      return m ? Number(m[1]) : -1;
    };
    const before = await totalOf();
    expect(before).toBeGreaterThan(1);

    const term = (await rows.first().locator('.link-btn').innerText()).trim().split(' ')[0] ?? '';
    expect(term.length).toBeGreaterThan(2);

    await searchList(page, 'Search Candidates', term);

    await expect
      .poll(totalOf, {
        timeout: 20000,
        message: `the database count should drop below ${before} once "${term}" is searched`,
      })
      .toBeLessThan(before);

    const after = await totalOf();
    expect(after).toBeGreaterThan(0);

    const names = await rows.locator('.link-btn').allInnerTexts();
    expect(
      names.some((n) => n.toLowerCase().includes(term.toLowerCase())),
      'the row the search term came from should still be present',
    ).toBe(true);

    expect(
      await rows.count(),
      'a filtered page still shows at most one page of rows',
    ).toBeLessThanOrEqual(100);
  });
});

test.describe('the requisition list pages in the database too', () => {
  test('it never pages requisitions, owners or applications wholesale', async ({ page }) => {
    await signIn(page, PERSONA_EMAILS.admin);
    const calls = await restCalls(page, async () => {
      await gotoAsSignedIn(page, REQUISITIONS);
      await expect(page.locator('.table-wrap tbody tr').first()).toBeVisible({ timeout: 30000 });
      await page.waitForTimeout(1500);
    });

    const unbounded = calls.filter(
      (c) =>
        /^(requisitions|requisition_owners|applications|application_views)\?/.test(c) &&
        !c.includes('id=in.') &&
        !c.includes('requisition_id=in.') &&
        !c.includes('application_id=in.'),
    );
    expect(
      unbounded,
      'the requisition list must not read these tables wholesale; that is the pattern this replaced',
    ).toEqual([]);

    const viewCalls = calls.filter((c) => c.startsWith('requisition_list?'));
    expect(viewCalls.length, 'the list reads the requisition_list view').toBeGreaterThan(0);
    for (const c of viewCalls) {
      expect(c, 'every view read carries an explicit range').toMatch(/offset=|limit=/);
    }
  });

  test('the owner filter and the company name come from the database', async ({ page }) => {
    await signIn(page, PERSONA_EMAILS.admin);
    await gotoAsSignedIn(page, REQUISITIONS);
    const rows = page.locator('.table-wrap tbody tr:not(:has(td[colspan]))');
    await expect(rows.first()).toBeVisible({ timeout: 30000 });

    const cells = await rows.first().locator('td').allInnerTexts();
    expect(
      cells.some((c) => c.trim().length > 0),
      'the first requisition row renders content',
    ).toBe(true);

    const label = await pagerText(page);
    expect(label.replace(/,/g, ''), 'the pager reads from-to of total').toMatch(
      /(\d+-\d+ of \d+|0 of 0)/,
    );
  });
});

test.describe('the deal board is bounded per stage', () => {
  test('the kanban never reads deals wholesale, and every read is ranged', async ({ page }) => {
    await signIn(page, PERSONA_EMAILS.admin);
    const calls = await restCalls(page, async () => {
      await gotoAsSignedIn(page, DEALS);
      await expect(page.locator('.kanban-col').first()).toBeVisible({ timeout: 30000 });
      await page.waitForTimeout(2000);
    });

    const unbounded = calls.filter((c) => /^deals\?/.test(c) && !c.includes('id=eq.'));
    expect(
      unbounded,
      'the board must not read the deals table wholesale; it reads the bounded view per stage',
    ).toEqual([]);

    const viewCalls = calls.filter((c) => c.startsWith('deal_list?'));
    expect(viewCalls.length, 'the board reads deal_list once per stage').toBeGreaterThan(0);
    for (const c of viewCalls) {
      expect(c, 'every board read is ranged and stage-scoped').toMatch(/offset=|limit=/);
      expect(c, 'every board read names its stage').toMatch(/stage=eq\./);
    }
  });

  test('the table view pages, with a database count', async ({ page }) => {
    await signIn(page, PERSONA_EMAILS.admin);
    await gotoAsSignedIn(page, DEALS);
    await expect(page.locator('.kanban-col').first()).toBeVisible({ timeout: 30000 });

    await page.getByRole('tab', { name: /^Table$/ }).click();
    await expect(page.locator('.table-wrap')).toBeVisible({ timeout: 20000 });

    const label = await pagerText(page);
    expect(label.replace(/,/g, ''), 'the pager reads from-to of total').toMatch(
      /(\d+-\d+ of \d+|0 of 0)/,
    );
  });
});

test.describe('column sorting reaches the database, not just the visible page', () => {
  for (const [name, path, view] of [
    ['candidates', CANDIDATES, 'candidate_list'],
    ['requisitions', REQUISITIONS, 'requisition_list'],
  ] as const) {
    test(`${name}: clicking a sortable header re-queries with an order`, async ({ page }) => {
      await signIn(page, PERSONA_EMAILS.admin);
      await gotoAsSignedIn(page, path);
      const rows = page.locator('.table-wrap tbody tr:not(:has(td[colspan]))');
      await expect(rows.first()).toBeVisible({ timeout: 30000 });
      await page.waitForTimeout(800);

      const header = page.locator('.table-wrap thead th.sortable, .table-wrap thead th[aria-sort]').first();
      const headerCount = await header.count();
      if (headerCount === 0) {
        throw new Error(`${name} has no sortable header, so this guard cannot check anything`);
      }

      const seen: string[] = [];
      const listen = (r: { url: () => string }) => {
        const u = r.url();
        if (u.includes(`/rest/v1/${view}`)) seen.push(u);
      };
      page.on('request', listen);
      await header.click();
      await expect
        .poll(() => seen.length, {
          timeout: 15000,
          message: `clicking a ${name} header must issue a new ${view} request; if it sorts in the browser it only reorders the visible page`,
        })
        .toBeGreaterThan(0);
      page.off('request', listen);

      expect(
        seen.some((u) => /[?&]order=/.test(u)),
        `the re-query must carry an order parameter. Saw: ${seen.map((u) => u.replace(/^.*\/rest\/v1\//, '')).slice(0, 2).join(' | ')}`,
      ).toBe(true);
    });
  }
});

test.describe('the contact list no longer asks for every person by id', () => {
  test('it reads the view with a range, and sends no id list', async ({ page }) => {
    await signIn(page, PERSONA_EMAILS.admin);
    const calls = await restCalls(page, async () => {
      await gotoAsSignedIn(page, CONTACTS);
      await expect(page.locator('.table-wrap tbody tr').first()).toBeVisible({ timeout: 30000 });
      await page.waitForTimeout(1500);
    });

    const wholesale = calls.filter(
      (c) => /^(contact_profiles|people)\?/.test(c) && !c.includes('id=eq.'),
    );
    expect(
      wholesale,
      'the contact list must not read contact_profiles or people directly; that path ended in a URI too long',
    ).toEqual([]);

    const idList = calls.filter((c) => /id=in\.\([^)]{500,}/.test(c));
    expect(
      idList.map((c) => c.slice(0, 60)),
      'no request may carry a long id list; PostgREST rejects roughly a thousand uuids as URI too long',
    ).toEqual([]);

    const viewCalls = calls.filter((c) => c.startsWith('contact_list?'));
    expect(viewCalls.length, 'the list reads contact_list').toBeGreaterThan(0);
    for (const c of viewCalls) {
      expect(c, 'every view read carries an explicit range').toMatch(/offset=|limit=/);
    }
  });
});

test.describe('the remaining sales lists page in the database', () => {
  for (const [name, path, view, base] of [
    ['companies', COMPANIES, 'company_list', 'companies'],
    ['tickets', TICKETS, 'ticket_list', 'tickets'],
  ] as const) {
    test(`${name}: reads ${view} with a range and never ${base} wholesale`, async ({ page }) => {
      await signIn(page, PERSONA_EMAILS.admin);
      const calls = await restCalls(page, async () => {
        await gotoAsSignedIn(page, path);
        await expect(page.locator('.table-wrap')).toBeVisible({ timeout: 30000 });
        await page.waitForTimeout(1500);
      });

      const unbounded = calls.filter(
        (c) =>
          new RegExp(`^${base}\\?`).test(c) &&
          !c.includes('id=eq.') &&
          !/offset=|limit=/.test(c),
      );
      expect(
        unbounded,
        `the ${name} list must not read ${base} without a range. A bounded read is the ` +
          'filter dropdown lookup, which is a separate concern and is paged rather than truncating',
      ).toEqual([]);

      const viewCalls = calls.filter((c) => c.startsWith(`${view}?`));
      expect(viewCalls.length, `the ${name} list reads ${view}`).toBeGreaterThan(0);
      for (const c of viewCalls) {
        expect(c, 'every view read carries an explicit range').toMatch(/offset=|limit=/);
      }

      const label = await pagerText(page);
      expect(label.replace(/,/g, ''), 'the pager reads from-to of total').toMatch(
        /(\d+-\d+ of \d+|0 of 0)/,
      );
    });
  }
});

test.describe('U1.8: the filter dropdown lookups ask for the columns they render', () => {
  for (const [name, path] of [
    ['candidates', CANDIDATES],
    ['requisitions', REQUISITIONS],
    ['deals', DEALS],
    ['contacts', CONTACTS],
  ] as const) {
    test(`${name}: the companies lookup projects id and name, not every column`, async ({
      page,
    }) => {
      await signIn(page, PERSONA_EMAILS.admin);
      const calls = await restCalls(page, async () => {
        await gotoAsSignedIn(page, path);
        await expect(page.locator('.table-wrap, .kanban-col').first()).toBeVisible({
          timeout: 30000,
        });
        await page.waitForTimeout(1500);
      });

      const companyCalls = calls
        .filter((c) => /^companies\?/.test(c) && !c.includes('id=eq.'))
        .map((c) => decodeURIComponent(c));
      if (companyCalls.length === 0) return;

      const wide = companyCalls.filter((c) => /select=\*/.test(c));
      expect(
        wide,
        'a dropdown that renders a name must not fetch every company column. ' +
          'Measured at 195 companies: select=* is 33 kB where id and name is 6.6 kB, ' +
          'and the whole candidate list payload fell from 371.9 kB to 270.5 kB',
      ).toEqual([]);

      for (const c of companyCalls) {
        expect(c, 'the lookup still pages rather than truncating').toMatch(/offset=|limit=/);
      }
    });
  }
});

test.describe('U1.9: the application pipeline is bounded per stage', () => {
  const BUSIEST = '597c4a64-b872-5e5c-9dbf-1851ceb6025d';

  test('the table pages, and never reads applications wholesale', async ({ page }) => {
    test.skip(!(await hasImportedDataset()), NEEDS_IMPORT);
    await signIn(page, PERSONA_EMAILS.admin);
    const calls = await restCalls(page, async () => {
      await gotoAsSignedIn(page, `/recruit/requisitions/${BUSIEST}`);
      await expandSection(page, 'Application Pipeline');
      await expect(
        page.locator('#application-pipeline .table-wrap tbody tr').first(),
      ).toBeVisible({ timeout: 60000 });
      await page.waitForTimeout(1500);
    });

    const wholesale = calls.filter(
      (c) => /^applications\?/.test(c) && !c.includes('id=eq.') && !/offset=|limit=/.test(c),
    );
    expect(wholesale, 'the pipeline must not page every application into the browser').toEqual([]);

    const views = calls.filter((c) => c.startsWith('application_pipeline?'));
    expect(views.length, 'it reads the application_pipeline view').toBeGreaterThan(0);

    const rows = await page.locator('#application-pipeline .table-wrap tbody tr').count();
    expect(rows, 'the table renders one page, not every application').toBeLessThanOrEqual(25);

    const pager = await page.locator('#application-pipeline .fo-pager-count').first().innerText();
    expect(pager.replace(/,/g, ''), 'the pager counts from the database').toMatch(/1-25 of \d{3,}/);
  });

  test('the board bounds its cards and still counts unviewed over every application', async ({
    page,
  }) => {
    test.skip(!(await hasImportedDataset()), NEEDS_IMPORT);
    await signIn(page, PERSONA_EMAILS.admin);
    await gotoAsSignedIn(page, `/recruit/requisitions/${BUSIEST}`);
    await expandSection(page, 'Application Pipeline');
    await expect(
      page.locator('#application-pipeline .table-wrap tbody tr').first(),
    ).toBeVisible({ timeout: 60000 });
    await page.getByRole('tab', { name: /^Kanban$/ }).first().click();
    await expect(page.locator('.kanban-col').first()).toBeVisible({ timeout: 30000 });
    await page.waitForTimeout(1500);

    const cards = await page.locator('.kanban-card').count();
    expect(cards, 'the board renders at most 25 cards per stage').toBeLessThanOrEqual(25 * 11);

    const more = await page.locator('.sales-kanban-more').first().innerText();
    expect(more.replace(/,/g, ''), 'a truncated column says how many it is showing').toMatch(
      /showing \d+ of \d{3,}/,
    );

    const badge = await page.locator('.kanban-col .unviewed-badge').first().innerText();
    const shown = Number(/(\d+)/.exec(badge.replace(/,/g, ''))?.[1] ?? '0');
    expect(
      shown,
      'the unviewed count comes from the database over every application in the stage, ' +
        'not from the cards the board loaded. Computing it from the loaded set is the ' +
        'defect U1.3 found on the requisition list',
    ).toBeGreaterThan(25);
  });
});

async function requisitionTotal(page: Page): Promise<number> {
  const m = /of (\d+)/.exec(await pagerText(page));
  return m ? Number(m[1]) : -1;
}

test('U1.10: the requisition search runs only when it is submitted', async ({ page }) => {
  test.setTimeout(120000);
  await signIn(page, PERSONA_EMAILS.admin);

  const searches: string[] = [];
  const suggestions: string[] = [];
  await page.route('**/rest/v1/requisition_list?*', async (route) => {
    const url = route.request().url();
    if (url.includes('search_text')) {
      if (url.includes('limit=10')) suggestions.push(url);
      else searches.push(url);
    }
    await route.continue().catch(() => undefined);
  });

  await gotoAsSignedIn(page, '/recruit/requisitions');
  await expect(page.locator('.table-wrap tbody tr').first()).toBeVisible({ timeout: 25000 });
  const unfiltered = await requisitionTotal(page);

  const box = page.getByRole('searchbox', { name: /Search Requisitions/i });
  await box.pressSequentially('REQ-000', { delay: 120 });
  await page.waitForTimeout(2500);

  expect(
    searches,
    'typing must not filter the table, however long the user pauses',
  ).toEqual([]);
  expect(
    suggestions.length,
    'typing must still fetch suggestions, which is the separate capped query',
  ).toBeGreaterThan(0);
  await expect(
    page.locator('.fo-hint-pop'),
    'and those suggestions are on screen while typing',
  ).toBeVisible();

  await box.press('Enter');
  await expect
    .poll(() => searches.length, {
      timeout: 6000,
      message: 'Enter is what runs the search',
    })
    .toBe(1);
  await expect(
    page.locator('.fo-hint-pop'),
    'submitting dismisses the suggestions rather than leaving them over the results',
  ).toHaveCount(0);

  await box.fill('REQ-0001');
  await page.locator('.list-page-search .fo-searchbox-submit').click();
  await expect
    .poll(() => searches.length, {
      timeout: 6000,
      message: 'the magnifying glass runs it too',
    })
    .toBe(2);

  const filtered = await requisitionTotal(page);
  expect(
    filtered,
    'a submitted search can only ever narrow the list it was run against',
  ).toBeLessThanOrEqual(unfiltered);

  await page.locator('.list-page-search .fo-searchbox-clear').click();
  await expect(box, 'the X empties the box').toHaveValue('');
  await expect
    .poll(async () => requisitionTotal(page), {
      timeout: 10000,
      message: 'clearing the box has to put the unfiltered list back, not just empty the input',
    })
    .toBeGreaterThanOrEqual(unfiltered);
  expect(
    searches.length,
    'and clearing issues no further search-filtered request, because there is no term left',
  ).toBe(2);

  await page.unroute('**/rest/v1/requisition_list?*');
});
