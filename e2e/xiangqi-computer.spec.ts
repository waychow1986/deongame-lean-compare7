import type { XiangqiView } from '../server/src/contract';
import { boardFromView } from '../server/src/xiangqi/board';
import { legalMoves } from '../server/src/xiangqi/rules';
import { test, expect } from './helpers';

test.describe('和电脑下盲棋（AC4、AC-020）', () => {
  test('不用等人立即开局；电脑自动走棋，每步都在公开局面下的合法走法中；不能提和；不出现在房间列表', async ({ makePlayer }) => {
    const p = await makePlayer();
    await p.page.goto('/lobby');
    await p.page.getByRole('button', { name: '和电脑下一局' }).click();
    await expect(p.page).toHaveURL(/\/xiangqi\//);
    const roomId = p.page.url().split('/').pop()!;
    await expect(p.page.getByText('和电脑', { exact: true })).toBeVisible();
    await expect(p.page.getByRole('button', { name: '认输' })).toBeVisible();
    await expect(p.page.getByRole('button', { name: '提和' })).toHaveCount(0);
    const list = await p.api<{ rooms: Array<{ id: string }> }>('GET', '/api/rooms?game=xiangqi');
    expect(list.body.rooms.map((r) => r.id)).not.toContain(roomId);

    let v = await p.xq(roomId);
    expect(v.status).toBe('playing');
    const mine = v.me.color!;
    const comp = mine === 'red' ? 'black' : 'red';
    let checked = 0;
    let before: XiangqiView | null = v.turn === comp ? v : null;
    for (let i = 0; i < 80 && checked < 4; i++) {
      v = await p.xq(roomId);
      if (v.status !== 'playing') break;
      const last = v.moves[v.moves.length - 1];
      if (before && last && last.color === comp && last.n === before.moves.length + 1) {
        // 电脑这一步：在走之前的公开局面上重新生成合法走法核对
        const legal = legalMoves(boardFromView(before.board), comp);
        expect(legal, `电脑第 ${last.n} 步 ${last.from}→${last.to}`).toContainEqual({ from: last.from, to: last.to });
        checked++;
        before = null;
      }
      if (v.turn === mine) {
        const mv = v.legalMoves.find((m) => !m.from.startsWith('e')) ?? v.legalMoves[0];
        const r = await p.api<XiangqiView>('POST', `/api/rooms/${roomId}/xiangqi/move`, mv);
        expect(r.status).toBe(200);
        before = r.body.turn === comp ? r.body : null;
      } else {
        await p.page.waitForTimeout(150);
      }
    }
    expect(checked).toBeGreaterThanOrEqual(3);
    // 电脑的每一步都出现在走棋记录与棋盘上
    const log = p.page.getByRole('list', { name: '走棋记录' });
    await expect(log.getByRole('listitem').filter({ hasText: `${comp === 'red' ? '红' : '黑'}：` }).first()).toBeVisible();
    const final = await p.xq(roomId);
    const lastComp = [...final.moves].reverse().find((m) => m.color === comp)!;
    const at = final.board.find((x) => x.at === lastComp.to);
    expect(at?.color).toBe(comp);
  });
});
