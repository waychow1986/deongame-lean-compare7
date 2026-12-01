import type { PieceType } from '../server/src/contract';
import { test, expect, startOnlineGame, point, clickMove, layoutWith, STANDARD, type Player } from './helpers';

async function move(p: Player, roomId: string, from: string, to: string) {
  const r = await p.api('POST', `/api/rooms/${roomId}/xiangqi/move`, { from, to });
  expect(r.status, `${from}→${to}`).toBe(200);
}

test.describe('象棋盲棋联机（AC3、AC5、AC6、AC7、AC-019）', () => {
  test('双方准备后开局；盖子外观相同、将帅正面；一方走棋后对方不刷新即看到这步与翻开的身份', async ({ makePlayer }) => {
    const [a, b] = [await makePlayer(), await makePlayer()];
    const room = await a.createRoom('xiangqi');
    await b.api('POST', `/api/rooms/${room.id}/join`);
    await a.page.goto(`/xiangqi/${room.id}`);
    await b.page.goto(`/xiangqi/${room.id}`);
    await expect(a.page.getByRole('heading', { name: /对手已到齐/ })).toBeVisible();
    await a.page.getByRole('button', { name: '准备', exact: true }).click();
    await expect(b.page.getByText(`${a.username} 已准备`)).toBeVisible();
    await expect((await a.xq(room.id)).status).toBe('ready'); // 只有一方准备时不开局
    await b.page.getByRole('button', { name: '准备', exact: true }).click();
    for (const p of [a, b]) {
      const board = p.page.getByRole('group', { name: '棋盘' });
      await expect(board.getByRole('button', { name: /盖子/ })).toHaveCount(30);
      await expect(point(p.page, 'e0')).toHaveAccessibleName('e0 红帅');
      await expect(point(p.page, 'e9')).toHaveAccessibleName('e9 黑将');
      await expect(point(p.page, 'b0')).toHaveAccessibleName('b0 红方盖子（马位）');
    }
    const v = await a.xq(room.id);
    const red = v.me.color === 'red' ? a : b;
    const black = red === a ? b : a;
    await expect(red.page.getByRole('status', { name: '对局提示' })).toHaveText('轮到你走棋');
    await clickMove(red.page, 'a3', 'a4');
    // 对方画面（不刷新）
    await expect(point(black.page, 'a4')).toHaveAccessibleName(/^a4 红(车|马|相|仕|炮|兵)$/);
    await expect(point(black.page, 'a3')).toHaveAccessibleName('a3 空');
    await expect(black.page.getByRole('list', { name: '走棋记录' })).toContainText('第 1 步 红：盖子（兵卒位）a3→a4，翻开为');
    await expect(black.page.getByRole('status', { name: '对局提示' })).toHaveText('轮到你走棋');
    await expect(black.page.getByRole('group', { name: '棋盘' }).getByRole('button', { name: /盖子/ })).toHaveCount(29);
  });

  test('等待对手时开房者离开，房间解散并从列表消失', async ({ makePlayer }) => {
    const [a, b] = [await makePlayer(), await makePlayer()];
    await b.page.goto('/lobby');
    const room = await a.createRoom('xiangqi');
    await expect(b.page.getByRole('row').filter({ hasText: room.name })).toBeVisible();
    await a.page.goto(`/xiangqi/${room.id}`);
    await expect(a.page.getByText('开房者离开时房间解散')).toBeVisible();
    await a.page.getByRole('button', { name: '离开房间' }).click();
    await expect(a.page).toHaveURL(/\/lobby$/);
    await expect(b.page.getByRole('row').filter({ hasText: room.name })).toHaveCount(0);
  });

  test('盖子身份每局随机：同一对玩家连开两局，翻开的 8 枚兵卒位盖子身份序列不同', async ({ makePlayer }) => {
    const [a, b] = [await makePlayer(), await makePlayer()];
    const room = await a.createRoom('xiangqi');
    await b.api('POST', `/api/rooms/${room.id}/join`);
    const seqs: string[] = [];
    for (let game = 0; game < 2; game++) {
      await a.api('POST', `/api/rooms/${room.id}/xiangqi/ready`);
      await b.api('POST', `/api/rooms/${room.id}/xiangqi/ready`);
      const v = await a.xq(room.id);
      const red = v.me.color === 'red' ? a : b;
      const black = red === a ? b : a;
      for (const f of ['a', 'c', 'g', 'i']) {
        await move(red, room.id, `${f}3`, `${f}4`);
        await move(black, room.id, `${f}6`, `${f}5`);
      }
      const after = await a.xq(room.id);
      seqs.push(after.moves.map((m) => m.revealed).join(','));
      expect(after.moves.every((m) => m.revealed !== null)).toBe(true);
      await red.api('POST', `/api/rooms/${room.id}/xiangqi/resign`);
      await expect.poll(async () => (await a.xq(room.id)).status).toBe('ended');
      await a.api('POST', `/api/rooms/${room.id}/xiangqi/rematch`);
    }
    expect(seqs[0]).not.toBe(seqs[1]);
  });

  test('盖子第一步只能按位置类型走：马位盖子提示按“马”走，按车的走法被拒、棋盘不变，按马走成功', async ({ makePlayer }) => {
    const [a, b] = [await makePlayer(), await makePlayer()];
    const { roomId, red } = await startOnlineGame(a, b);
    const page = red.page;
    await point(page, 'b0').click();
    await expect(page.getByRole('status', { name: '对局提示' })).toContainText('第一步按它所在位置的「马」走，走完翻开');
    await point(page, 'b1').click();
    await expect(page.getByRole('status', { name: '对局提示' })).toContainText('不能这样走：');
    await expect(point(page, 'b0')).toHaveAccessibleName('b0 红方盖子（马位）');
    await expect(point(page, 'b1')).toHaveAccessibleName('b1 空');
    expect((await red.xq(roomId)).moves).toHaveLength(0);
    await clickMove(page, 'b0', 'c2');
    await expect(point(page, 'c2')).toHaveAccessibleName(/^c2 红/);
    expect((await red.xq(roomId)).moves[0]).toMatchObject({ from: 'b0', to: 'c2', piece: 'horse' });
  });

  test('走完第一步立即翻开（双方可见），之后按真实身份走：炮位盖子实为车，翻开后横走多格', async ({ makePlayer }) => {
    const [a, b] = [await makePlayer(), await makePlayer()];
    const red: PieceType[] = layoutWith({ 8: 'rook' }); // b2 实为车
    const g = await startOnlineGame(a, b, { layout: { red, black: STANDARD } });
    await clickMove(g.red.page, 'b2', 'b4');
    await expect(g.red.page.getByRole('status', { name: '对局提示' })).toContainText('翻开了：「车」');
    for (const p of [g.red, g.black]) await expect(point(p.page, 'b4')).toHaveAccessibleName('b4 红车');
    await move(g.black, g.roomId, 'a6', 'a5');
    await clickMove(g.red.page, 'b4', 'f4');
    await expect(point(g.black.page, 'f4')).toHaveAccessibleName('f4 红车');
    expect((await g.red.xq(g.roomId)).moves[2]).toMatchObject({ from: 'b4', to: 'f4', piece: 'rook', revealed: null });
  });
});
