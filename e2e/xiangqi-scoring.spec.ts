import { test, expect, startOnlineGame, STANDARD, type Player } from './helpers';

async function move(p: Player, roomId: string, from: string, to: string) {
  const r = await p.api('POST', `/api/rooms/${roomId}/xiangqi/move`, { from, to });
  expect(r.status, `${from}→${to}`).toBe(200);
}
const result = (p: Player) => p.page.getByRole('dialog', { name: '对局结果' });

test.describe('象棋积分（AC9、AC-021）', () => {
  test('认输：双方看到结果，赢 +10 / 输 −10，“我的”中积分变化', async ({ makePlayer }) => {
    const [a, b] = [await makePlayer(), await makePlayer()];
    const { red, black } = await startOnlineGame(a, b);
    await red.page.getByRole('button', { name: '认输' }).click();
    await expect(result(red)).toContainText('失败');
    await expect(result(red)).toContainText('红方认输');
    await expect(result(red)).toContainText('积分 0 → -10');
    await expect(result(black)).toContainText('胜利');
    await expect(result(black)).toContainText('积分 0 → 10');
    await expect(red.page.getByRole('status', { name: '象棋积分' })).toHaveText('-10');
    await black.page.goto('/me');
    await expect(black.page.getByRole('region', { name: '象棋积分' })).toContainText('10');
  });

  test('提和：对方同意即和棋，积分不变', async ({ makePlayer }) => {
    const [a, b] = [await makePlayer(), await makePlayer()];
    const { red, black } = await startOnlineGame(a, b);
    await red.page.getByRole('button', { name: '提和' }).click();
    const dlg = black.page.getByRole('dialog', { name: '提议和棋' });
    await expect(dlg).toContainText('同意后本局以和棋结束');
    await dlg.getByRole('button', { name: '同意和棋' }).click();
    for (const p of [red, black]) {
      await expect(result(p)).toContainText('和棋');
      await expect(result(p)).toContainText('积分 0 → 0（不变）');
    }
    expect((await red.me()).score).toBe(0);
  });

  test('每方每局最多提和 3 次，第 4 次被拒绝', async ({ makePlayer }) => {
    const [a, b] = [await makePlayer(), await makePlayer()];
    const { roomId, red, black } = await startOnlineGame(a, b);
    for (let i = 0; i < 3; i++) {
      await red.page.getByRole('button', { name: '提和' }).click();
      await black.page.getByRole('dialog', { name: '提议和棋' }).getByRole('button', { name: '拒绝' }).click();
      await expect(red.page.getByRole('status', { name: '对局提示' })).toHaveText('对方拒绝了和棋，对局继续');
    }
    await expect(red.page.getByRole('button', { name: '提和' })).toBeDisabled();
    const r = await red.api<{ error: { code: string; message: string } }>('POST', `/api/rooms/${roomId}/xiangqi/draw-offer`);
    expect(r.body.error).toMatchObject({ code: 'DRAW_LIMIT', message: '本局提和次数已用完' });
  });

  test('提和后对方 30 秒不回应视为拒绝，对局继续', async ({ makePlayer }) => {
    const [a, b] = [await makePlayer(), await makePlayer()];
    const { roomId, red, black } = await startOnlineGame(a, b);
    await move(red, roomId, 'a3', 'a4'); // 轮到黑方，避免红方步时先到
    await black.page.getByRole('button', { name: '提和' }).click();
    await expect(red.page.getByRole('dialog', { name: '提议和棋' })).toBeVisible();
    await expect(black.page.getByRole('status', { name: '对局提示' })).toHaveText('对方拒绝了和棋，对局继续', { timeout: 40_000 });
    await expect(red.page.getByRole('dialog', { name: '提议和棋' })).toHaveCount(0);
    expect((await red.xq(roomId)).status).toBe('playing');
  });

  test('对局中离开房间需确认，确认后判负 −10', async ({ makePlayer }) => {
    const [a, b] = [await makePlayer(), await makePlayer()];
    const { red, black } = await startOnlineGame(a, b);
    await red.page.getByRole('button', { name: '离开房间' }).click();
    const dlg = red.page.getByRole('dialog', { name: '离开房间' });
    await expect(dlg).toContainText('离开即视为认输，本局判负，积分 −10');
    await dlg.getByRole('button', { name: '继续下棋' }).click();
    await expect(dlg).toHaveCount(0);
    await red.page.getByRole('button', { name: '离开房间' }).click();
    await red.page.getByRole('dialog', { name: '离开房间' }).getByRole('button', { name: '认输并离开' }).click();
    await expect(red.page).toHaveURL(/\/lobby$/);
    await expect(result(black)).toContainText('胜利');
    await expect.poll(async () => (await red.me()).score).toBe(-10);
  });

  test('将死：用造数排列与双方配合走出将死，结果原因为将死', async ({ makePlayer }) => {
    const [a, b] = [await makePlayer(), await makePlayer()];
    const { roomId, red, black } = await startOnlineGame(a, b, { layout: { red: STANDARD, black: STANDARD } });
    await move(red, roomId, 'b2', 'b4');
    await move(black, roomId, 'a6', 'a5');
    await move(red, roomId, 'b4', 'c4');
    await move(black, roomId, 'f9', 'e8');
    await move(red, roomId, 'c4', 'c9');
    await expect(result(black)).toContainText('失败');
    await expect(result(black)).toContainText('黑方被将死');
    await expect(result(red)).toContainText('积分 0 → 10');
    expect((await red.xq(roomId)).result).toMatchObject({ winner: 'red', reason: 'checkmate' });
  });

  test('和电脑对局同样计分，积分可以为负：认输两次为 −20', async ({ makePlayer }) => {
    const p = await makePlayer();
    await p.page.goto('/lobby');
    await p.page.getByRole('button', { name: '和电脑下一局' }).click();
    await expect(p.page).toHaveURL(/\/xiangqi\//);
    await p.page.getByRole('button', { name: '认输' }).click();
    await expect(result(p)).toContainText('积分 0 → -10');
    await result(p).getByRole('button', { name: '再来一局' }).click();
    await expect(p.page.getByRole('button', { name: '认输' })).toBeVisible();
    await p.page.getByRole('button', { name: '认输' }).click();
    await expect(result(p)).toContainText('积分 -10 → -20');
    await result(p).getByRole('button', { name: '查看棋盘' }).click();
    await p.page.getByRole('link', { name: '我的' }).click();
    await expect(p.page.getByRole('region', { name: '象棋积分' })).toContainText('-20');
  });
});
