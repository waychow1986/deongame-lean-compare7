import { test, expect } from './helpers';
import { headsUp, act } from './poker-helpers';

test.describe('德州限时与掉线（AC16）', () => {
  test('轮到者 30 秒不行动且需跟注：系统自动弃牌，记录注明“系统自动”，下一手照常开始', async ({ makePlayer }) => {
    const [a, b] = [await makePlayer(), await makePlayer()];
    const { roomId, sb, bb } = await headsUp(a, b);
    const sbSeat = (await sb.pk(roomId)).me.seat!;
    await expect.poll(async () => (await bb.pk(roomId)).handNo, { timeout: 50_000, intervals: [2000] }).toBe(2);
    await expect(bb.page.getByRole('list', { name: '牌局记录' })).toContainText(`系统自动：${sb.username} 超时，自动弃牌`);
    const v = await bb.pk(roomId);
    expect(v.log.some((l) => l.kind === 'auto-fold' && l.seat === sbSeat)).toBe(true);
  });

  test('轮到者 30 秒不行动且可以过牌：系统自动过牌，牌局继续', async ({ makePlayer }) => {
    const [a, b] = [await makePlayer(), await makePlayer()];
    const { roomId, sb, bb } = await headsUp(a, b);
    await act(sb, roomId, 'call');
    await expect(sb.page.getByRole('group', { name: `座位 ${(await bb.pk(roomId)).me.seat}` })).toContainText('盲注 10');
    await expect.poll(async () => (await sb.pk(roomId)).stage, { timeout: 45_000, intervals: [2000] }).toBe('flop');
    await expect(sb.page.getByRole('list', { name: '牌局记录' })).toContainText(`系统自动：${bb.username} 超时，自动过牌`);
  });

  test('掉线的玩家轮到时同样在 30 秒后被自动处理，牌局不卡住', async ({ makePlayer }) => {
    const [a, b] = [await makePlayer(), await makePlayer()];
    const { roomId, sb, bb } = await headsUp(a, b);
    const bbSeat = (await bb.pk(roomId)).me.seat!;
    await bb.page.close();
    await expect(sb.page.getByRole('group', { name: `座位 ${bbSeat}` })).toContainText('掉线中');
    await act(sb, roomId, 'raise', 30); // 大盲需要跟注 → 30 秒后自动弃牌
    await expect.poll(async () => (await sb.pk(roomId)).handNo, { timeout: 50_000, intervals: [2000] }).toBe(2);
    const v = await sb.pk(roomId);
    expect(v.log.some((l) => l.kind === 'auto-fold' && l.seat === bbSeat)).toBe(true);
    expect(v.seats[bbSeat - 1].username).toBe(bb.username); // 保留座位
  });
});
