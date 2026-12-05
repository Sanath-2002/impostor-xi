import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const roleCard = (page: Page) => page.getByRole('region', { name: 'Your private role' });

test('three browsers play an invited online round, restore a role and rematch', async ({ browser, baseURL }, testInfo) => {
  test.setTimeout(100_000);
  if (!baseURL) throw new Error('Expected the local frontend URL');
  const contexts = await Promise.all([
    browser.newContext({ baseURL, viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' }),
    browser.newContext({ baseURL, viewport: { width: 768, height: 900 }, reducedMotion: 'reduce' }),
    browser.newContext({ baseURL, viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' }),
  ]);
  try {
    const [host, guest, third] = await Promise.all(contexts.map((context) => context.newPage()));
    if (!host || !guest || !third) throw new Error('Expected three independent browser contexts');
    const players = [
      { page: host, name: 'Alex' },
      { page: guest, name: 'Bruno' },
      { page: third, name: 'Casey' },
    ];

    await host.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('Clipboard unavailable')) } });
    });
    await host.goto('/');
    await host.getByRole('link', { name: 'Create room' }).click();
    await host.getByRole('textbox', { name: 'Player name' }).fill('Alex');
    await host.getByLabel('Discussion time').selectOption('30');
    await host.getByRole('button', { name: 'Create room' }).click();
    await expect(heading(host)).toHaveText('Room lobby');
    await expect(host.getByRole('button', { name: 'Start round' })).toBeDisabled();

    await host.getByRole('button', { name: 'Copy invite link' }).click();
    const inviteField = host.getByRole('textbox', { name: 'Invite link', exact: true });
    await expect(inviteField).toBeFocused();
    await expect(inviteField).toHaveAccessibleDescription('Select and copy this link to invite friends.');
    const invite = await inviteField.inputValue();
    const link = new URL(invite);
    const code = link.searchParams.get('code');
    expect(link.origin).toBe(baseURL);
    expect(link.pathname).toBe('/join');
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/u);
    expect([...link.searchParams.keys()]).toEqual(['code']);

    await guest.goto(invite);
    await expect(guest.getByRole('textbox', { name: 'Room code' })).toHaveValue(code!);
    await guest.getByRole('textbox', { name: 'Player name' }).fill('Álex');
    await guest.getByRole('button', { name: 'Join room' }).click();
    await expect(guest.getByRole('alert')).toContainText('Choose a name');
    await expect(guest.getByRole('textbox', { name: 'Room code' })).toHaveValue(code!);
    await guest.getByRole('textbox', { name: 'Player name' }).fill('Bruno');
    await guest.getByRole('button', { name: 'Join room' }).click();
    await expect(heading(guest)).toHaveText('Room lobby');
    await expect(guest.getByRole('button', { name: 'Start round' })).toHaveCount(0);
    await expect(host.getByRole('button', { name: 'Start round' })).toBeDisabled();

    await third.goto(invite);
    await third.getByRole('textbox', { name: 'Player name' }).fill('Casey');
    await third.getByRole('button', { name: 'Join room' }).click();
    await expect(heading(third)).toHaveText('Room lobby');
    await expect(host.getByRole('button', { name: 'Start round' })).toBeEnabled();
    await host.getByLabel('Category').selectOption('barcelona');
    await expect(host.getByRole('button', { name: 'Start round' })).toBeDisabled();
    await host.getByRole('button', { name: 'Save settings' }).click();
    await expect(guest.getByRole('heading', { name: 'Barcelona · Easy' })).toBeVisible();
    expect(await host.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await host.screenshot({ path: testInfo.outputPath('online-lobby-mobile.png'), fullPage: true });

    await host.getByRole('button', { name: 'Start round' }).click();

    let answer = '';
    let impostor: (typeof players)[number] | undefined;
    for (const player of players) {
      await expect(heading(player.page)).toHaveText('Your role');
      await expect(roleCard(player.page)).toHaveCount(0);
      await player.page.getByRole('button', { name: 'Reveal role' }).click();
      if (await roleCard(player.page).getByText('Impostor', { exact: true }).count()) {
        expect(impostor).toBeUndefined();
        impostor = player;
        await expect(roleCard(player.page).getByRole('heading')).toHaveText('Blend in');
      } else {
        const name = await roleCard(player.page).getByRole('heading').innerText();
        if (answer) expect(name).toBe(answer);
        answer = name;
      }
    }
    expect(answer).not.toBe('');
    if (!impostor) throw new Error('Expected one impostor');
    await expect(impostor.page.getByText(answer, { exact: true })).toHaveCount(0);

    const nameBeforeRefresh = await roleCard(guest).getByRole('heading').textContent();
    await guest.context().setOffline(true);
    await expect(heading(guest)).toHaveText('Reconnecting');
    await expect(roleCard(guest)).toHaveCount(0);
    await expect(guest.getByRole('button', { name: 'Hide and confirm' })).toHaveCount(0);
    await guest.context().setOffline(false);
    await expect(heading(guest)).toHaveText('Your role');
    await guest.getByRole('button', { name: 'Reveal role' }).click();
    await expect(roleCard(guest).getByRole('heading')).toHaveText(nameBeforeRefresh!);

    await guest.reload();
    await expect(heading(guest)).toHaveText('Your role');
    await expect(roleCard(guest)).toHaveCount(0);
    await guest.getByRole('button', { name: 'Reveal role' }).click();
    await expect(roleCard(guest).getByRole('heading')).toHaveText(nameBeforeRefresh!);
    await expect(roleCard(guest).getByText(impostor.page === guest ? 'Impostor' : 'Innocent', { exact: true })).toBeVisible();
    for (const [index, { page }] of players.entries()) {
      await page.getByRole('button', { name: 'Hide and confirm' }).click();
      if (index < players.length - 1) await expect(players[index + 1]!.page.getByRole('status').filter({ hasText: `${index + 1} of 3 ready` })).toBeVisible();
    }

    const clues = ['An unstoppable finisher', null, 'A familiar face at Camp Nou'];
    for (const [index, clue] of clues.entries()) {
      async function whoseTurn() {
        const checks = await Promise.all(players.map(async ({ page }) => (await heading(page).innerText()) === 'Your clue'));
        return checks.findIndex(Boolean);
      }
      await expect.poll(whoseTurn).toBeGreaterThanOrEqual(0);
      const current = players[await whoseTurn()]!.page;
      if (clue === null) await current.getByRole('button', { name: 'Pass', exact: true }).click();
      else {
        const input = current.getByRole('textbox', { name: 'Clue', exact: true });
        if (index === 0) {
          await input.fill(answer);
          await current.getByRole('button', { name: 'Send clue' }).click();
          await expect(current.getByRole('alert')).toContainText('Use a different clue or pass');
        }
        await input.fill(clue);
        await current.getByRole('button', { name: 'Send clue' }).click();
      }
      await expect(heading(current)).not.toHaveText('Your clue');
    }

    await expect(heading(host)).toHaveText('Discuss together');
    await expect(host.getByRole('region', { name: 'Submitted clues' })).toContainText('Passed');
    await expect(host.getByRole('region', { name: 'Submitted clues' })).toContainText('An unstoppable finisher');
    await expect(heading(host)).toHaveText('Vote in secret', { timeout: 35_000 });

    for (const [index, player] of players.entries()) {
      const { page, name } = player;
      await expect(heading(page)).toHaveText('Vote in secret');
      await expect(page.getByRole('radio', { name: `Vote for ${name}`, exact: true })).toHaveCount(0);
      await expect(page.getByRole('radio', { checked: true })).toHaveCount(0);
      const vote = player === impostor ? 'Abstain from voting' : `Vote for ${impostor.name}`;
      await page.getByRole('radio', { name: vote, exact: true }).check();
      await page.getByRole('button', { name: 'Confirm vote' }).click();
      if (index < players.length - 1) await expect(players[index + 1]!.page.getByRole('status').filter({ hasText: `${index + 1} of 3 voted` })).toBeVisible();
    }

    for (const { page } of players) await expect(heading(page)).toHaveText('Final guess');
    for (const player of players.filter((player) => player !== impostor)) {
      await expect(player.page.getByRole('textbox', { name: 'Footballer name' })).toHaveCount(0);
      await expect(player.page.getByText('The impostor has one chance to guess the footballer.')).toBeVisible();
    }
    await impostor.page.getByRole('textbox', { name: 'Footballer name' }).fill(answer.toUpperCase());
    await impostor.page.getByRole('button', { name: 'Submit guess' }).click();
    for (const { page } of players) {
      await expect(heading(page)).toHaveText('Impostor wins');
      await expect(page.getByRole('heading', { name: answer })).toBeVisible();
      await expect(page.getByRole('table', { name: 'Scoreboard' }).getByRole('row', { name: `${impostor.name} +2 2` })).toBeVisible();
    }

    await expect(guest.getByRole('button', { name: 'Rematch' })).toHaveCount(0);
    await host.getByRole('button', { name: 'Rematch' }).click();
    await expect(heading(host)).toHaveText('Room lobby');
    await expect(heading(guest)).toHaveText('Room lobby');
    await guest.getByRole('button', { name: 'Leave room' }).click();
    await guest.getByRole('dialog', { name: 'Leave this room?' }).getByRole('button', { name: 'Keep playing' }).click();
    await expect(heading(guest)).toHaveText('Room lobby');
    await guest.getByRole('button', { name: 'Leave room' }).click();
    await guest.getByRole('dialog', { name: 'Leave this room?' }).getByRole('button', { name: 'Leave room' }).click();
    await expect(heading(guest)).toHaveText('Impostor XI');
    await expect(host.getByRole('region', { name: 'Room players' })).not.toContainText('Bruno');
    await expect(host.getByRole('button', { name: 'Start round' })).toBeDisabled();
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});

test('an invalid code stays in the form, with Pass & Play available while the server is unreachable', async ({ page }) => {
  await page.goto('/join?code=IIIIII');
  await page.getByRole('textbox', { name: 'Player name' }).fill('Jamie');
  await page.getByRole('button', { name: 'Join room' }).click();
  await expect(page.getByText('Enter the six-character code from your invite.')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Room code' })).toBeFocused();

  await page.route('**/socket.io/**', (route) => route.abort());
  await page.getByRole('textbox', { name: 'Room code' }).fill('ABC234');
  await page.getByRole('button', { name: 'Join room' }).click();
  await expect(page.getByRole('status')).toContainText('wake up');
  await page.getByRole('link', { name: 'Pass & Play' }).click();
  await expect(heading(page)).toHaveText('Pass & Play');
});

test('a former session returns home with a create-room option', async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('impostor-xi-room-session', JSON.stringify({ code: 'ABC234', token: 'expired_token' }));
  });
  await page.goto('/room');
  await expect(heading(page)).toHaveText('Impostor XI');
  await expect(page.getByRole('alert')).toContainText('This session has expired');
  await expect(page.getByRole('alert')).toBeFocused();
  await expect(page.getByRole('link', { name: 'Create room' })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('impostor-xi-room-session'))).toBeNull();
  expect(new URL(page.url()).pathname).toBe('/');
});

test('a disconnected host resumes as a guest after the lobby transfers control', async ({ page, browser, baseURL }) => {
  if (!baseURL) throw new Error('Expected a local frontend URL');
  const context = await browser.newContext({ baseURL });
  try {
    const guest = await context.newPage();
    await page.goto('/create');
    await page.getByRole('textbox', { name: 'Player name' }).fill('Original captain');
    await page.getByRole('button', { name: 'Create room' }).click();
    await expect(heading(page)).toHaveText('Room lobby');
    const code = await page.getByRole('region', { name: 'Room invite' }).locator('.room-code').innerText();
    await guest.goto(`/join?code=${code}`);
    await guest.getByRole('textbox', { name: 'Player name' }).fill('New captain');
    await guest.getByRole('button', { name: 'Join room' }).click();
    await expect(heading(guest)).toHaveText('Room lobby');
    await expect(guest.getByRole('button', { name: 'Start round' })).toHaveCount(0);

    await page.context().setOffline(true);
    await expect(heading(page)).toHaveText('Reconnecting');
    const guestRow = guest.getByRole('listitem').filter({ hasText: 'New captain' });
    await expect(guestRow.getByText('Host', { exact: true })).toBeVisible();
    await expect(guest.getByRole('button', { name: 'Start round' })).toBeDisabled();

    await page.context().setOffline(false);
    await expect(heading(page)).toHaveText('Room lobby');
    await expect(page.getByRole('button', { name: 'Start round' })).toHaveCount(0);
    await expect(page.getByRole('listitem').filter({ hasText: 'New captain' }).getByText('Host', { exact: true })).toBeVisible();
  } finally {
    await context.close();
  }
});
