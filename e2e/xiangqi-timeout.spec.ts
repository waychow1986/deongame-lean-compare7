import { test, expect, startOnlineGame } from './helpers';

test.describe('象棋限时与掉线（AC15）', () => {
  test('轮到的一方 60 秒不走棋，判超时负并 ±10', async ({ makePlayer }) => {
    const [a, b] = [await makePlayer(), await makePlayer()];
    const { roomId, red, black } = await startOnlineGame(a, b);
    await expect(red.page.getByRole('timer', { name: '我的步时' })).toContainText(/\d+/);
    await expect(black.page.getByRole('timer', { name: '对手步时' })).not.toContainText('等待');
    await expect.poll(async () => (await black.xq(roomId)).status, { timeout: 80_000, intervals: [2000] }).toBe('ended');
    const v = await black.xq(roomId);
    expect(v.result).toMatchObject({ winner: 'black', reason: 'timeout' });
    await expect(red.page.getByRole('dialog', { name: '对局结果' })).toContainText('超时判负');
    await expect.poll(async () => (await red.me()).score).toBe(-10);
    expect((await black.me()).score).toBe(10);
  });

  test('一方关闭页面：对方看到“已掉线”倒计时，60 秒未回来判负', async ({ makePlayer }) => {
    const [a, b] = [await makePlayer(), await makePlayer()];
    const { roomId, red, black } = await startOnlineGame(a, b);
    await black.page.close(); // 轮到红方时黑方掉线
    await expect(red.page.getByRole('status', { name: '对手连接状态' })).toContainText('已掉线，60 秒内未回来判负');
    const mv = (await red.xq(roomId)).legalMoves.find((m) => m.from === 'a3')!;
    await red.api('POST', `/api/rooms/${roomId}/xiangqi/move`, mv);
    await expect.poll(async () => (await red.xq(roomId)).status, { timeout: 80_000, intervals: [2000] }).toBe('ended');
    expect((await red.xq(roomId)).result).toMatchObject({ winner: 'red', reason: 'disconnect' });
    await expect(red.page.getByRole('dialog', { name: '对局结果' })).toContainText('掉线');
    await expect.poll(async () => (await black.me()).score).toBe(-10);
  });

  test('掉线方 60 秒内重新打开页面，回到原局面继续对局', async ({ makePlayer }) => {
    const [a, b] = [await makePlayer(), await makePlayer()];
    const { roomId, red, black } = await startOnlineGame(a, b);
    await red.api('POST', `/api/rooms/${roomId}/xiangqi/move`, { from: 'a3', to: 'a4' });
    await black.page.close();
    await expect(red.page.getByRole('status', { name: '对手连接状态' })).toBeVisible();
    await red.page.waitForTimeout(3000);
    const page = await black.ctx.newPage();
    await page.goto(`/xiangqi/${roomId}`);
    await expect(page.getByRole('group', { name: '棋盘' }).getByRole('button', { name: /^a4 红/ })).toBeVisible();
    await expect(red.page.getByRole('status', { name: '对手连接状态' })).toHaveCount(0);
    const v = await black.xq(roomId);
    expect(v.players.find((p) => p.color === 'black')).toMatchObject({ connected: true, disconnectDeadline: null });
    const mv = v.legalMoves.find((m) => m.from === 'a6')!;
    expect((await black.api('POST', `/api/rooms/${roomId}/xiangqi/move`, mv)).status).toBe(200);
  });
});
