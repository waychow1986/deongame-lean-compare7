import { test, expect, setDeck, deck } from './helpers';
import { headsUp, act, AA_SB } from './poker-helpers';

test.describe('德州筹码余额（AC11、AC12、AC-023）', () => {
  test('新账号余额 1000 与积分 0 分开；入座带入 1000；全下以桌上筹码为上限；每手输赢计入余额；输光后余额为负仍可入座并带入 1000', async ({ makePlayer }) => {
    const [a, b] = [await makePlayer(), await makePlayer()];
    await a.page.goto('/me');
    await expect(a.page.getByRole('region', { name: '象棋积分' })).toContainText('0');
    await expect(a.page.getByRole('region', { name: '德州扑克筹码余额' })).toContainText('1,000');
    const { roomId, sb, bb } = await headsUp(a, b, AA_SB);
    await expect(sb.page.getByRole('region', { name: '我的筹码' }).getByRole('status', { name: '账号筹码余额' })).toHaveText('1,000');
    await expect(sb.page.getByRole('button', { name: '全下 995' })).toBeVisible(); // 已下小盲 5，桌上还剩 995
    await sb.page.getByRole('button', { name: '全下 995' }).click();
    await bb.page.getByRole('button', { name: /跟注/ }).click();
    await expect(sb.page.getByRole('status', { name: '本手结果' })).toContainText('本手你 +1,000，账号筹码余额 1,000 → 2,000');
    await expect(bb.page.getByRole('status', { name: '本手结果' })).toContainText('本手你 −1,000，账号筹码余额 1,000 → 0');
    await expect(bb.page.getByRole('status', { name: '本手结果' })).toContainText('下一手自动带入 1000，余额不另扣');
    expect((await bb.me()).chipBalance).toBe(0);
    expect((await sb.me()).score).toBe(0);

    // 下一手：输光者（现为小盲）自动补到 1000，余额不另扣；再输一手余额变为负数
    await setDeck(a, roomId, deck(['7c', 'Ah', '2d', 'Ad', '3s', '9h', 'Jc', '4d', '5s', 'Kc', '6h', 'Qs']));
    await expect.poll(async () => (await bb.pk(roomId)).handNo, { timeout: 15_000 }).toBe(2);
    await expect(bb.page.getByRole('list', { name: '牌局记录' })).toContainText('自动带入 1000（余额不另扣）');
    expect((await bb.me()).chipBalance).toBe(0);
    await expect(bb.page.getByRole('status', { name: '桌上筹码' })).toHaveText('995');
    await act(bb, roomId, 'allin');
    await act(sb, roomId, 'call');
    await expect(bb.page.getByRole('status', { name: '本手结果' })).toContainText('账号筹码余额 0 → -1,000');
    await expect(bb.page.getByRole('status', { name: '德州筹码余额' })).toHaveText('-1,000');

    // 余额为负：离座后再入座，照样带入 1000，可以继续下注
    await bb.page.getByRole('button', { name: '离开牌桌' }).click();
    await expect(bb.page).toHaveURL(/\/lobby$/);
    await bb.api('POST', `/api/rooms/${roomId}/join`);
    await bb.page.goto(`/poker/${roomId}`);
    await bb.page.getByRole('button', { name: '入座 6 号座' }).click();
    const dlg = bb.page.getByRole('dialog', { name: '入座' });
    await expect(dlg).toContainText('-1,000');
    await expect(dlg).toContainText('余额为 0 或负数也可以照常入座');
    await dlg.getByRole('button', { name: /确认入座/ }).click();
    await expect(bb.page.getByRole('status', { name: '桌上筹码' })).toHaveText(/^(1,000|995|990)$/);
    await expect.poll(async () => (await bb.pk(roomId)).stage, { timeout: 15_000 }).toBe('preflop');
    const v = await bb.pk(roomId);
    const who = v.seats[v.toActSeat! - 1].username === bb.username ? bb : sb;
    expect((await act(who, roomId, 'call')).status).toBe(200);
  });

  test('一手中离开牌桌需确认，确认后视为本手弃牌，已下注筹码计入输赢', async ({ makePlayer }) => {
    const [a, b] = [await makePlayer(), await makePlayer()];
    const { roomId, sb, bb } = await headsUp(a, b);
    await act(sb, roomId, 'raise', 40);
    await sb.page.getByRole('button', { name: '离开牌桌' }).click();
    const dlg = sb.page.getByRole('dialog', { name: '离开牌桌' });
    await expect(dlg).toContainText('离开将视为本手弃牌，已下注的筹码计入本手输赢');
    await dlg.getByRole('button', { name: '弃牌并离开' }).click();
    await expect(sb.page).toHaveURL(/\/lobby$/);
    await expect.poll(async () => (await sb.me()).chipBalance).toBe(960);
    await expect.poll(async () => (await bb.me()).chipBalance).toBe(1040);
  });
});
