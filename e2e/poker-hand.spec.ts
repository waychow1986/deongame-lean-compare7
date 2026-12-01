import { test, expect, deck } from './helpers';
import { headsUp, act, AA_SB } from './poker-helpers';

test.describe('德州扑克牌局（AC10、AC-022、AC-025）', () => {
  test('两人入座自动开局，盲注 5/10，各自只看到自己的底牌；四轮下注到摊牌，牌型大的赢得底池', async ({ makePlayer }) => {
    const [a, b] = [await makePlayer(), await makePlayer()];
    const { roomId, sb, bb } = await headsUp(a, b, AA_SB);
    const sbSeat = (await sb.pk(roomId)).me.seat!;
    const bbSeat = (await bb.pk(roomId)).me.seat!;
    // 底牌：只看到自己的
    await expect(sb.page.getByRole('group', { name: `座位 ${sbSeat}` })).toContainText('红桃A');
    await expect(sb.page.getByRole('group', { name: `座位 ${bbSeat}` })).not.toContainText(/梅花7|方块2/);
    await expect(bb.page.getByRole('group', { name: `座位 ${bbSeat}` })).toContainText('梅花7');
    await expect(bb.page.getByRole('group', { name: `座位 ${sbSeat}` })).not.toContainText('红桃A');
    await expect(sb.page.getByRole('group', { name: `座位 ${sbSeat}` })).toContainText('盲注 5');
    await expect(sb.page.getByRole('group', { name: `座位 ${bbSeat}` })).toContainText('盲注 10');
    await expect(sb.page.getByRole('status', { name: '底池' })).toHaveText('底池 15');
    await expect(sb.page.getByRole('timer', { name: '行动倒计时' })).toBeVisible();

    await sb.page.getByRole('button', { name: '跟注 5' }).click();
    await bb.page.getByRole('button', { name: '过牌' }).click();
    await expect(sb.page.getByRole('list', { name: '公共牌' }).getByRole('listitem')).toHaveText(['红桃9', '梅花J', '方块4']);
    await bb.page.getByRole('button', { name: '过牌' }).click();
    await sb.page.getByRole('spinbutton', { name: '加注到' }).fill('40');
    await sb.page.getByRole('button', { name: '加注', exact: true }).click();
    await bb.page.getByRole('button', { name: '跟注 40' }).click();
    await expect(bb.page.getByRole('list', { name: '公共牌' }).getByRole('listitem')).toHaveCount(4);
    await bb.page.getByRole('button', { name: '过牌' }).click();
    await sb.page.getByRole('button', { name: '过牌' }).click();
    await expect(bb.page.getByRole('list', { name: '公共牌' }).getByRole('listitem')).toHaveCount(5);
    await bb.page.getByRole('button', { name: '过牌' }).click();
    await sb.page.getByRole('button', { name: '过牌' }).click();
    // 摊牌：双方底牌公开，牌型大的赢
    await expect(bb.page.getByText(`${sb.username} 以「一对 A」赢得底池 100`)).toBeVisible();
    await expect(bb.page.getByRole('group', { name: `座位 ${sbSeat}` })).toContainText('红桃A');
    await expect(sb.page.getByRole('status', { name: '本手结果' })).toContainText('本手你 +50，账号筹码余额 1,000 → 1,050');
    await expect(bb.page.getByRole('status', { name: '本手结果' })).toContainText('本手你 −50，账号筹码余额 1,000 → 950');
    await expect(bb.page.getByRole('list', { name: '牌局记录' })).toContainText('加注到 40');
  });

  test('牌型相同时平分底池', async ({ makePlayer }) => {
    const [a, b] = [await makePlayer(), await makePlayer()];
    const { roomId, sb, bb } = await headsUp(a, b, deck(['2c', '3d', '4c', '5d', '8h', 'As', 'Ks', 'Qs', '9h', 'Js', '9d', 'Ts']));
    await act(sb, roomId, 'call');
    await act(bb, roomId, 'check');
    for (let i = 0; i < 3; i++) {
      await act(bb, roomId, 'check');
      await act(sb, roomId, 'check');
    }
    for (const p of [sb, bb]) {
      await expect(p.page.getByText(/平分底池/)).toBeVisible();
      await expect(p.page.getByRole('status', { name: '本手结果' })).toContainText('本手你 0，账号筹码余额 1,000 → 1,000');
    }
  });

  test('一手中入座者下一手才参与；三人全下且筹码不等时分设边池', async ({ makePlayer }) => {
    const [a, b, c] = [await makePlayer(), await makePlayer(), await makePlayer()];
    const { roomId, sb, bb } = await headsUp(a, b);
    await c.api('POST', `/api/rooms/${roomId}/join`);
    await c.page.goto(`/poker/${roomId}`);
    await c.page.getByRole('button', { name: '入座 5 号座' }).click();
    await expect(c.page.getByRole('dialog', { name: '入座' })).toContainText('从下一手开始参与，不需补盲注');
    await c.page.getByRole('button', { name: /确认入座/ }).click();
    await expect(c.page.getByRole('group', { name: '座位 5' })).toContainText('下一手开始参与');
    expect((await c.pk(roomId)).seats[4].holeCards).toBeNull();
    await act(sb, roomId, 'fold'); // 第 1 手：大盲赢 5 → 桌上筹码 995 / 1005 / 1000
    await expect.poll(async () => (await c.pk(roomId)).handNo, { timeout: 15_000 }).toBe(2);
    const v2 = await c.pk(roomId);
    expect(v2.seats[4].status).toBe('active');
    expect(v2.seats[4].holeCards).toHaveLength(2);
    const players = [a, b, c];
    const before = await Promise.all(players.map((p) => p.me().then((m) => m.chipBalance)));
    for (let i = 0; i < 3; i++) {
      const v = await a.pk(roomId);
      if (!v.toActSeat) break;
      const who = players.find((p) => v.seats[v.toActSeat! - 1].username === p.username)!;
      expect((await act(who, roomId, 'allin')).status).toBe(200);
    }
    await expect.poll(async () => (await a.pk(roomId)).stage, { timeout: 10_000 }).toBe('showdown');
    const done = await a.pk(roomId);
    expect(done.pots.length).toBeGreaterThanOrEqual(2);
    expect(done.pots[0].eligibleSeats).toHaveLength(3);
    await expect(a.page.getByRole('status', { name: '底池' })).toContainText('边池');
    await expect.poll(async () => (await Promise.all(players.map((p) => p.me().then((m) => m.chipBalance)))).reduce((x, y) => x + y, 0)).toBe(
      before.reduce((x, y) => x + y, 0),
    );
    void bb;
  });
});
