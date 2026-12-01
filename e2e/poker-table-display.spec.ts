import type { Page } from '@playwright/test';
import { test, expect, deck, setDeck, type Player } from './helpers';
import { headsUp, act } from './poker-helpers';

/** 元素完整可见：不被任何 overflow 非 visible 的祖先裁掉，且在视口内。 */
async function fullyShown(page: Page, selector: string, seat: number): Promise<boolean> {
  return page.evaluate(
    ([sel, n]) => {
      const group = document.querySelector(`[role="group"][aria-label="座位 ${n}"]`);
      const el = group?.querySelector(sel) as HTMLElement | null;
      if (!el) return false;
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) return false;
      for (let p = el.parentElement; p; p = p.parentElement) {
        const cs = getComputedStyle(p);
        if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
          const b = p.getBoundingClientRect();
          if (r.left < b.left - 0.5 || r.right > b.right + 0.5 || r.top < b.top - 0.5 || r.bottom > b.bottom + 0.5) return false;
        }
      }
      return r.left >= 0 && r.right <= window.innerWidth;
    },
    [selector, seat] as const,
  );
}

async function expectBadgesShown(p: Player, roomId: string) {
  const v = await p.pk(roomId);
  const checks: Array<[string, number]> = [];
  for (const s of v.seats) {
    if (s.isDealer) checks.push(['[title="庄家"]', s.seat]);
    if (s.isSmallBlind) checks.push(['[title="小盲"]', s.seat]);
    if (s.isBigBlind) checks.push(['[title="大盲"]', s.seat]);
  }
  expect(checks.length).toBeGreaterThanOrEqual(3);
  for (const [sel, seat] of checks) {
    await expect.poll(() => fullyShown(p.page, sel, seat), { message: `${seat} 号座的 ${sel} 标记应完整可见` }).toBe(true);
  }
}

test.describe('德州牌桌显示（LF-013、LF-016 核验退回）', () => {
  test('庄家 D 与小盲 / 大盲标记在长用户名与“（我）”时仍完整可见（桌面 1366 与手机宽 390）', async ({ makePlayer }) => {
    const a = await makePlayer();
    const b = await makePlayer();
    const { roomId } = await headsUp(a, b);
    // 用户名 12 个字符，自己座位带“（我）”
    await expectBadgesShown(a, roomId);
    await expectBadgesShown(b, roomId);
    await a.page.setViewportSize({ width: 390, height: 844 });
    await a.page.reload();
    await expect(a.page.getByRole('status', { name: '底池' })).toBeVisible();
    await expectBadgesShown(a, roomId);
  });

  test('手机宽 390：等待提示不压住“底池”', async ({ makePlayer }) => {
    const a = await makePlayer({ viewport: { width: 390, height: 844 } });
    const room = await a.createRoom('poker');
    await a.page.goto(`/poker/${room.id}`);
    const note = a.page.getByRole('status').filter({ hasText: '等待其他玩家入座' });
    await expect(note).toBeVisible();
    const pot = a.page.getByRole('status', { name: '底池' });
    await expect(pot).toBeVisible();
    const n = (await note.boundingBox())!;
    const q = (await pot.boundingBox())!;
    const overlap = n.x < q.x + q.width && q.x < n.x + n.width && n.y < q.y + q.height && q.y < n.y + n.height;
    expect(overlap, `提示 ${JSON.stringify(n)} 与底池 ${JSON.stringify(q)} 不应重叠`).toBe(false);
  });

  test('三人全下：主池、边池与退回分别说明，不显示为“平分底池”', async ({ makePlayer }) => {
    const [a, b, c] = [await makePlayer(), await makePlayer(), await makePlayer()];
    const { roomId, sb, bb } = await headsUp(a, b);
    await c.api('POST', `/api/rooms/${roomId}/join`);
    expect((await c.api('POST', `/api/rooms/${roomId}/poker/sit`, { seat: 5 })).status).toBe(200);
    await c.page.goto(`/poker/${roomId}`);
    // 第 1 手：小盲（庄家）弃牌 → 桌上筹码 sb 995、bb 1005、c 1000
    const v1 = await a.pk(roomId);
    const d1 = v1.seats.find((s) => s.isDealer)!.seat;
    const seats = [1, 2, 5];
    const next = (n: number) => seats[(seats.indexOf(n) + 1) % seats.length];
    const d2 = next(d1);
    const order = [next(d2), next(next(d2)), d2]; // 第 2 手发牌顺序：小盲起顺时针
    const sbSeat = (await sb.pk(roomId)).me.seat!;
    const bbSeat = (await bb.pk(roomId)).me.seat!;
    // 短码（sb，995）四条 A；c（1000）葫芦 7 带 A；bb（1005）两对 A、K
    const hole: Record<number, [string, string]> = { [sbSeat]: ['Ah', 'Ad'], 5: ['7h', '7d'], [bbSeat]: ['Kh', 'Qd'] };
    const first = [...order.map((s) => hole[s][0]), ...order.map((s) => hole[s][1]), '3c', 'As', 'Ac', '7s', '4c', 'Kc', '5c', '2d'];
    await setDeck(a, roomId, deck(first));
    expect((await act(sb, roomId, 'fold')).status).toBe(200);
    await expect.poll(async () => (await a.pk(roomId)).handNo, { timeout: 15_000 }).toBe(2);
    const players = [a, b, c];
    for (let i = 0; i < 3; i++) {
      const v = await a.pk(roomId);
      if (!v.toActSeat) break;
      const who = players.find((p) => v.seats[v.toActSeat! - 1].username === p.username)!;
      expect((await act(who, roomId, 'allin')).status).toBe(200);
    }
    await expect.poll(async () => (await a.pk(roomId)).stage, { timeout: 10_000 }).toBe('showdown');
    for (const p of players) {
      await expect(p.page.getByRole('status', { name: '本手结果' })).toBeVisible();
      // 一次性读取（下一手 5 秒后开始，带重试的否定断言会在下一手时误通过）
      expect(await p.page.locator('.result-line').textContent()).not.toContain('平分');
      const line = p.page.getByText(`主池 2,985：${sb.username} 以「四条 A」赢得；边池1 10：${c.username} 以「葫芦 7 带 A」赢得；退回 ${bb.username} 未被跟注的 5`);
      await expect(line).toBeVisible();
      await expect(p.page.getByRole('status', { name: '底池' })).toHaveText('底池 2,995（主池 2,985 · 边池1 10）');
    }
    const done = await c.pk(roomId);
    expect(done.lastResult!.pots.map((p) => [p.kind, p.amount])).toEqual([
      ['main', 2985],
      ['side', 10],
      ['refund', 5],
    ]);
    // 只拿回未被跟注部分的座位不标为赢家
    await expect(c.page.getByRole('group', { name: `座位 ${bbSeat}` })).not.toHaveClass(/\bwin\b/);
    await expect(c.page.getByRole('group', { name: `座位 ${sbSeat}` })).toHaveClass(/\bwin\b/);
  });
});
