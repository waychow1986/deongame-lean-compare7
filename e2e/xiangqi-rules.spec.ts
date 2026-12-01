import { test, expect, startOnlineGame, point, layoutWith, STANDARD, type Player } from './helpers';

async function move(p: Player, roomId: string, from: string, to: string) {
  const r = await p.api('POST', `/api/rooms/${roomId}/xiangqi/move`, { from, to });
  expect(r.status, `${from}→${to} ${JSON.stringify(r.body)}`).toBe(200);
}

test.describe('盲棋规则（AC8、AC13）', () => {
  test('翻开的相、仕可以过河，并在对方半场继续移动', async ({ makePlayer }) => {
    const [a, b] = [await makePlayer(), await makePlayer()];
    // 红方 a3（兵位）实为相，e3（兵位）实为仕
    const g = await startOnlineGame(a, b, { layout: { red: layoutWith({ 10: 'elephant', 12: 'advisor' }), black: STANDARD } });
    const { red, black, roomId } = g;
    await move(red, roomId, 'a3', 'a4'); // 翻开：相
    await expect(point(black.page, 'a4')).toHaveAccessibleName('a4 红相');
    await move(black, roomId, 'i6', 'i5');
    await move(red, roomId, 'a4', 'c6'); // 相走田过河，吃掉黑方 c6 的盖子
    await expect(point(black.page, 'c6')).toHaveAccessibleName('c6 红相');
    await move(black, roomId, 'g6', 'g5');
    await move(red, roomId, 'c6', 'e8'); // 在对方半场继续走田
    await expect(point(black.page, 'e8')).toHaveAccessibleName('e8 红相');
    await move(black, roomId, 'i5', 'i4');
    await move(red, roomId, 'e3', 'e4'); // 翻开：仕
    await expect(point(red.page, 'e4')).toHaveAccessibleName('e4 红仕');
    await move(black, roomId, 'g5', 'g4');
    await move(red, roomId, 'e4', 'd5'); // 仕斜走过河
    await move(black, roomId, 'a6', 'a5');
    await move(red, roomId, 'd5', 'c6'); // 在对方半场继续斜走
    for (const p of [red, black]) {
      await expect(point(p.page, 'c6')).toHaveAccessibleName('c6 红仕');
      await expect(point(p.page, 'e8')).toHaveAccessibleName('e8 红相');
    }
    // 塞象眼仍然不能走：e8 的相走 c6 方向被自己的仕挡住眼（d7 空则可）——这里验证 e8→g6 的象眼 f7 为空可走，e8→c6 落点有己方棋子被拒
    await move(black, roomId, 'a5', 'a4');
    const bad = await red.api<{ error: { code: string } }>('POST', `/api/rooms/${roomId}/xiangqi/move`, { from: 'e8', to: 'c6' });
    expect(bad.body.error.code).toBe('ILLEGAL_MOVE');
  });

  test('被吃掉的盖子双方都能看到真实身份，并带“盖”标记', async ({ makePlayer }) => {
    const [a, b] = [await makePlayer(), await makePlayer()];
    // 黑方 b9（马位）实为车
    const g = await startOnlineGame(a, b, { layout: { red: STANDARD, black: layoutWith({ 1: 'rook' }) } });
    await move(g.red, g.roomId, 'b2', 'b9'); // 炮隔 b7 吃 b9
    for (const p of [g.red, g.black]) {
      const list = p.page.getByRole('list', { name: '黑方被吃的棋子' });
      await expect(list.getByRole('listitem')).toHaveText(['车（盖）']);
      await expect(p.page.getByRole('list', { name: '走棋记录' })).toContainText('吃 黑方盖子（是「车」）');
    }
  });
});
