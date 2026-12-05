import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const roster = ['Alex', 'Bruno', 'Casey'];
const title = (page: Page) => page.getByRole('heading', { level: 1 });
const privateCard = (page: Page) => page.getByRole('region', { name: 'Your private role' });

async function begin(page: Page) {
  for (const [index, player] of roster.entries()) {
    const input = page.getByRole('textbox', { name: 'Player ' + (index + 1) });
    await input.fill(player);
    await expect(input).toHaveValue(player);
  }
  await page.getByRole('button', { name: 'Start round' }).click();
  await expect(title(page)).toHaveText(/^Pass to /u);
}

async function revealRoles(page: Page) {
  let footballer = '';
  let impostor = '';
  for (let index = 0; index < roster.length; index++) {
    const receiver = (await title(page).innerText()).replace(/^Pass to /u, '');
    expect(roster).toContain(receiver);
    await expect(privateCard(page)).toHaveCount(0);
    if (footballer) await expect(page.getByText(footballer, { exact: true })).toHaveCount(0);

    await page.getByRole('button', { name: 'Reveal role' }).click();
    await expect(title(page)).toBeFocused();
    if (await privateCard(page).getByText('Impostor', { exact: true }).isVisible()) {
      expect(impostor).toBe('');
      impostor = receiver;
      await expect(privateCard(page).getByRole('heading')).toHaveText('Blend in');
    } else {
      await expect(privateCard(page).getByText('Innocent', { exact: true })).toBeVisible();
      const answer = await privateCard(page).getByRole('heading').innerText();
      if (footballer) expect(answer).toBe(footballer);
      footballer = answer;
    }
    await page.getByRole('button', { name: 'Hide and pass' }).click();
  }
  expect(footballer).not.toBe('');
  expect(impostor).not.toBe('');
  await expect(privateCard(page)).toHaveCount(0);
  return { footballer, impostor };
}

async function advanceToVoting(page: Page) {
  for (let index = 0; index < roster.length; index++) {
    await page.getByRole('button', { name: 'Finish turn' }).click();
  }
  await expect(title(page)).toHaveText('Discuss together');
  await page.getByRole('button', { name: 'Start voting' }).click();
}

async function vote(page: Page, getChoice: (receiver: string) => string) {
  const receiver = (await title(page).innerText()).replace(/^Pass to /u, '');
  await expect(page.getByRole('radio')).toHaveCount(0);
  await page.getByRole('button', { name: 'Open ballot' }).click();
  await expect(page.getByRole('radio', { name: `Vote for ${receiver}`, exact: true })).toHaveCount(0);
  await expect(page.getByRole('radio', { checked: true })).toHaveCount(0);
  await page.getByRole('radio', { name: getChoice(receiver), exact: true }).check();
  await page.getByRole('button', { name: 'Confirm vote' }).click();
  await expect(page.getByRole('radio')).toHaveCount(0);
}

test('plays a full private round and rematch with backend requests blocked and the browser offline', async ({ page, baseURL }) => {
  const attemptedBackendRequests: string[] = [];
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route((url) => url.origin !== baseURL, (route) => {
    attemptedBackendRequests.push(new URL(route.request().url()).origin);
    return route.abort();
  });
  await page.goto('/');
  await page.getByRole('link', { name: 'Pass & Play' }).focus();
  await page.keyboard.press('Enter');
  await expect(title(page)).toHaveText('Pass & Play');
  await page.getByLabel('Category').selectOption('world-cup');
  await expect(page.getByLabel('Category')).toHaveValue('world-cup');

  await page.getByRole('textbox', { name: 'Player 1' }).fill('Alex');
  await page.getByRole('textbox', { name: 'Player 2' }).fill('Álex');
  await page.getByRole('textbox', { name: 'Player 3' }).fill('Casey');
  await page.getByRole('button', { name: 'Start round' }).click();
  await expect(page.getByText('Choose a name different from the other players.')).toHaveCount(2);
  await expect(page.getByRole('textbox', { name: 'Player 1' })).toBeFocused();

  await page.context().setOffline(true);
  await begin(page);
  const first = await revealRoles(page);
  await advanceToVoting(page);
  for (let index = 0; index < roster.length; index++) {
    await vote(page, (receiver) => receiver === first.impostor ? 'Abstain from voting' : `Vote for ${first.impostor}`);
  }

  await expect(title(page)).toHaveText('Pass to the impostor');
  await expect(page.getByRole('textbox', { name: 'Footballer name' })).toHaveCount(0);
  await expect(page.getByText(first.footballer, { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Open guess' }).click();
  await page.getByRole('textbox', { name: 'Footballer name' }).fill('Private draft');
  await page.getByRole('button', { name: 'Hide guess' }).click();
  await expect(page.getByRole('textbox', { name: 'Footballer name' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Open guess' }).click();
  await expect(page.getByRole('textbox', { name: 'Footballer name' })).toHaveValue('');
  await page.getByRole('textbox', { name: 'Footballer name' }).fill(first.footballer.toUpperCase());
  await page.getByRole('button', { name: 'Submit guess' }).click();

  await expect(title(page)).toHaveText('Impostor wins');
  await expect(page.getByRole('heading', { name: first.footballer })).toBeVisible();
  await expect(page.getByText(new RegExp(`^${first.impostor} was the impostor`, 'u'))).toBeVisible();
  const board = page.getByRole('table', { name: 'Scoreboard' });
  await expect(board.getByRole('row', { name: `${first.impostor} +2 2` })).toBeVisible();

  await page.getByRole('button', { name: 'Rematch' }).click();
  await expect(title(page)).toHaveText('Ready for a rematch?');
  await page.getByRole('button', { name: 'Start next round' }).click();
  const second = await revealRoles(page);
  expect(second.footballer).not.toBe(first.footballer);
  await advanceToVoting(page);
  for (let index = 0; index < roster.length; index++) await vote(page, () => 'Abstain from voting');
  await expect(title(page)).toHaveText('Impostor wins');
  await expect(page.getByText('Nobody cast a vote against a player.', { exact: false })).toBeVisible();
  const secondTotal = first.impostor === second.impostor ? 4 : 2;
  await expect(board.getByRole('row', { name: `${second.impostor} +2 ${secondTotal}` })).toBeVisible();
  if (first.impostor !== second.impostor) {
    await expect(board.getByRole('row', { name: `${first.impostor} 0 2` })).toBeVisible();
  }
  expect(attemptedBackendRequests).toEqual([]);
});

test('conceals roles through navigation, confirms leaving and resets after a refresh', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('link', { name: 'Pass & Play' }).click();
  await begin(page);
  await page.getByRole('button', { name: 'Reveal role' }).click();
  await expect(privateCard(page)).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
  await expect(privateCard(page)).toHaveCount(0);
  await expect(title(page)).toHaveText(/^Pass to /u);

  await page.getByRole('link', { name: 'Impostor XI home' }).click();
  await expect(page.getByRole('dialog', { name: 'Leave this game?' })).toBeVisible();
  await page.getByRole('button', { name: 'Keep playing' }).click();
  await expect(title(page)).toHaveText(/^Pass to /u);

  await page.getByRole('button', { name: 'Reveal role' }).click();
  await expect(privateCard(page)).toBeVisible();
  expect(await page.evaluate(() => ({
    persistent: Object.keys(localStorage),
    session: Object.keys(sessionStorage),
  }))).toEqual({ persistent: ['impostor-xi-reduced-motion'], session: [] });
  await page.goBack();
  await expect(title(page)).toHaveText('Impostor XI');
  await page.goForward();
  await expect(title(page)).toHaveText(/^(Pass & Play|Pass to .+)$/u);
  await expect(privateCard(page)).toHaveCount(0);
  await page.reload();
  await expect(title(page)).toHaveText('Pass & Play');
  await expect(page.getByRole('status').filter({ hasText: 'The page was refreshed' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Player 1' })).toHaveValue('');
  await expect(privateCard(page)).toHaveCount(0);
});

test('uses only the verbal timers and advances on their real deadlines', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install();
  await page.goto('/local');
  await page.getByRole('checkbox', { name: /Timed clues and discussion/u }).check();
  await page.getByLabel('Time per clue').selectOption('15');
  await page.getByLabel('Discussion time').selectOption('30');
  await begin(page);
  await page.clock.fastForward(90_000);
  await expect(title(page)).toHaveText(/^Pass to /u);
  await revealRoles(page);

  for (let index = 0; index < roster.length; index++) {
    await expect(page.getByRole('timer')).toHaveText(/^1\ds$/u);
    await page.clock.fastForward(15_100);
  }
  await expect(title(page)).toHaveText('Discuss together');
  await expect(page.getByRole('timer')).toBeVisible();
  await page.clock.fastForward(30_100);
  await expect(page.getByRole('button', { name: 'Open ballot' })).toBeVisible();
  await page.getByRole('button', { name: 'Open ballot' }).click();
  await page.clock.fastForward(120_000);
  await expect(title(page)).toHaveText('Private vote');
  await expect(page.getByRole('timer')).toHaveCount(0);
});

test('enforces the 12-player setup limit and respects the motion preference', async ({ page }) => {
  await page.goto('/local');
  const add = page.getByRole('button', { name: 'Add player' });
  await add.focus();
  await page.keyboard.press('Enter');
  const fourth = page.getByRole('textbox', { name: 'Player 4' });
  await expect(fourth).toBeFocused();
  await expect(fourth).toHaveCSS('outline-style', 'solid');
  for (let index = 4; index < 12; index++) await add.click();
  await expect(add).toBeDisabled();
  await expect(page.getByRole('textbox', { name: /^Player /u })).toHaveCount(12);
  await page.getByRole('button', { name: 'Remove player 12' }).click();
  await expect(add).toBeEnabled();
  await expect(page.getByRole('textbox', { name: 'Player 11' })).toBeFocused();

  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('checkbox', { name: /Reduce motion/u }).check();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.screen')).toHaveCSS('animation-duration', '0s');
  await page.reload();
  await expect(page.locator('.screen')).toHaveCSS('animation-duration', '0s');
});

for (const width of [320, 390, 768, 1440]) {
  test(`home and local setup fit at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const start = page.getByRole('link', { name: 'Pass & Play' });
    await expect(title(page)).toHaveText('Impostor XI');
    await expect(start).toBeVisible();
    expect((await start.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const contrast = await page.getByRole('link', { name: 'Create room' }).evaluate((element) => {
      function luminance(color: string) {
        const srgb = (color.match(/\d+/gu) ?? []).map((component) => Number(component) / 255);
        const linear = srgb.map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
        return 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!;
      }
      const style = getComputedStyle(element);
      const foreground = luminance(style.color);
      const background = luminance(style.backgroundColor);
      return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
    });
    expect(contrast).toBeGreaterThanOrEqual(4.5);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: testInfo.outputPath('home.png'), fullPage: true });

    await start.click();
    await expect(title(page)).toHaveText('Pass & Play');
    await expect(title(page)).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.screenshot({ path: testInfo.outputPath('setup.png'), fullPage: true });
  });
}
