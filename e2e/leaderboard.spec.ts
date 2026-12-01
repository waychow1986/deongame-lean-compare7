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
