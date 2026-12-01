import { test, expect, startOnlineGame } from './helpers';

test.describe('积分排行榜（AC14、AC-024）', () => {
  test('按积分从高到低；自己的行高亮、名次固定在底部；结算后积分与名次变化并显示“原 → 新”', async ({ makePlayer }) => {
    const [a, b] = [await makePlayer(), await makePlayer()];
    await a.page.goto('/leaderboard');
    await expect(a.page.getByRole('heading', { name: '积分排行榜 · 中国象棋（盲棋）' })).toBeVisible();
    const mine = a.page.getByRole('region', { name: '我的名次' });
    await expect(mine).toContainText(a.username);
    await expect(mine).toContainText('0');
    const before = (await a.api<{ me: { rank: number } }>('GET', '/api/leaderboard')).body.me.rank;
    // 积分从高到低
    const scores = await a.page.getByRole('table', { name: '积分排行榜' }).locator('tbody tr td:last-child').allTextContents();
    const nums = scores.map(Number);
    expect([...nums].sort((x, y) => y - x)).toEqual(nums);

    const { roomId, red, black } = await startOnlineGame(a, b);
    const winner = a === red ? black : red;
    const loser = winner === a ? b : a;
    void roomId;
    await loser.page.getByRole('button', { name: '认输' }).click();
    await expect.poll(async () => (await winner.me()).score).toBe(10);
    await expect(winner.page.getByRole('status', { name: '象棋积分' })).toHaveText('10');
    await winner.page.getByRole('dialog', { name: '对局结果' }).getByRole('button', { name: '查看棋盘' }).click();
    await winner.page.getByRole('link', { name: '排行榜' }).click();
    const lb = (await winner.api<{ me: { rank: number; score: number } }>('GET', '/api/leaderboard')).body.me;
    expect(lb.score).toBe(10);
    await expect(winner.page.getByRole('region', { name: '我的名次' })).toContainText(String(lb.rank));
    await expect(winner.page.getByRole('status').filter({ hasText: '积分 0 → 10' })).toContainText(`第 ${lb.rank} 名`);
    if (winner === a) expect(lb.rank).toBeLessThanOrEqual(before);
    const row = winner.page.getByRole('table', { name: '积分排行榜' }).locator('tbody tr[aria-current="true"]');
    if (lb.rank <= 100) await expect(row).toContainText(winner.username);
    await loser.page.goto('/leaderboard');
    await expect(loser.page.getByRole('region', { name: '我的名次' })).toContainText('-10');
  });
});

test.describe('排行榜“我的名次”固定在列表可见区域底部（AC-024、LF-017 核验退回）', () => {
  test('玩家多于一屏时，打开排行榜不滚动即可看到“我的名次”行', async ({ makePlayer }) => {
    // 造够一屏以上的玩家（列表可见约 12 行）
    const others = [];
    for (let i = 0; i < 14; i++) others.push(await makePlayer());
    const me = await makePlayer();
    await me.page.goto('/leaderboard');
    const table = me.page.getByRole('table', { name: '积分排行榜' });
    await expect(table.locator('tbody tr').nth(13)).toBeAttached();
    const scroller = me.page.getByTestId('leaderboard-scroll');
    const overflow = await scroller.evaluate((el) => el.scrollHeight > el.clientHeight + 10);
    expect(overflow, '列表内容应多于可见区域').toBe(true);
    const mine = me.page.getByRole('region', { name: '我的名次' });
    await expect(mine).toContainText(`${me.username}（我）`);
    await expect(mine).toBeInViewport({ ratio: 1 });
    // 在列表卡片的可见范围之内（不被内部滚动裁掉）
    const card = await me.page.getByTestId('leaderboard-card').boundingBox();
    const box = await mine.boundingBox();
    expect(box && card).toBeTruthy();
    expect(box!.y).toBeGreaterThanOrEqual(card!.y - 1);
    expect(box!.y + box!.height).toBeLessThanOrEqual(card!.y + card!.height + 1);
    // 滚动列表后仍在底部可见
    await scroller.evaluate((el) => el.scrollTo(0, el.scrollHeight / 2));
    await expect(mine).toBeInViewport({ ratio: 1 });
    // 手机宽 390：列表卡片滚到可见时，“我的名次”在卡片底部可见
    await me.page.setViewportSize({ width: 390, height: 844 });
    await me.page.reload();
    await me.page.getByTestId('leaderboard-card').evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await expect(me.page.getByRole('region', { name: '我的名次' })).toBeInViewport({ ratio: 1 });
    void others;
  });
});
