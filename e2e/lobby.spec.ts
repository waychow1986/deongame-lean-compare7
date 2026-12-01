import { test, expect } from './helpers';

test.describe('大厅与房间（AC2、AC-018）', () => {
  test('A 开象棋房，B 不刷新即看到并加入；C 看到“已满”且不能加入', async ({ makePlayer }) => {
    const [a, b, c] = [await makePlayer(), await makePlayer(), await makePlayer()];
    await b.page.goto('/lobby');
    await c.page.goto('/lobby');
    await expect(b.page.getByRole('heading', { name: /房间列表/ })).toBeVisible();
    await a.page.goto('/lobby');
    await a.page.getByRole('region', { name: '中国象棋 · 盲棋' }).getByRole('button', { name: '开房间' }).click();
    const dlg = a.page.getByRole('dialog', { name: '开一个象棋盲棋房间' });
    await expect(dlg).toContainText('自动生成，不需填写');
    await dlg.getByRole('button', { name: '开房间' }).click();
    await expect(a.page).toHaveURL(/\/xiangqi\//);
    await expect(a.page.getByRole('heading', { name: '等待对手加入…' })).toBeVisible();
    const roomName = `${a.username}的房间`;
    const row = b.page.getByRole('table', { name: '房间列表' }).getByRole('row').filter({ hasText: roomName });
    await expect(row).toContainText('等待对手');
    await expect(row).toContainText('1 / 2');
    await row.getByRole('button', { name: `加入 ${roomName}` }).click();
    await expect(b.page).toHaveURL(/\/xiangqi\//);
    const crow = c.page.getByRole('table', { name: '房间列表' }).getByRole('row').filter({ hasText: roomName });
    await expect(crow.getByRole('button', { name: '已满' })).toBeDisabled();
    await expect(crow).toContainText('2 / 2');
  });

  test('加入时刚好满员：提示“该房间刚刚满员，无法加入”后留在大厅', async ({ makePlayer }) => {
    const [a, b, c] = [await makePlayer(), await makePlayer(), await makePlayer()];
    const room = await a.createRoom('xiangqi');
    // C 的页面不接收实时推送（模拟列表尚未刷新时就点了加入）
    await c.page.routeWebSocket('**/api/ws', () => undefined);
    await c.page.goto('/lobby');
    const row = c.page.getByRole('row').filter({ hasText: room.name });
    await expect(row.getByRole('button', { name: `加入 ${room.name}` })).toBeEnabled();
    await b.api('POST', `/api/rooms/${room.id}/join`);
    await row.getByRole('button', { name: `加入 ${room.name}` }).click();
    await expect(c.page.getByRole('alert').filter({ hasText: '该房间刚刚满员，无法加入' })).toBeVisible();
    await expect(c.page).toHaveURL(/\/lobby$/);
  });

  test('德州：A 开房自动入座，B 能加入；已在房间的玩家开房 / 和电脑被拒并出现“回到对局”', async ({ makePlayer }) => {
    const [a, b] = [await makePlayer(), await makePlayer()];
    await a.page.goto('/lobby');
    await a.page.getByRole('tab', { name: '德州扑克' }).click();
    await a.page.getByRole('region', { name: '德州扑克' }).getByRole('button', { name: '开房间' }).click();
    await a.page.getByRole('dialog', { name: '开一个德州扑克房间' }).getByRole('button', { name: '开房间' }).click();
    await expect(a.page).toHaveURL(/\/poker\//);
    await expect(a.page.getByRole('status', { name: '桌上筹码' })).toHaveText('1,000');
    await b.page.goto('/lobby');
    await b.page.getByRole('tab', { name: '德州扑克' }).click();
    const name = `${a.username}的房间`;
    await b.page.getByRole('button', { name: `加入 ${name}` }).click();
    await expect(b.page).toHaveURL(/\/poker\//);
    // B 已在房间：回大厅开象棋房 / 和电脑被拒
    await b.page.getByRole('link', { name: '大厅' }).click();
    await expect(b.page.getByRole('alert').filter({ hasText: '同一时间只能在一个房间' })).toBeVisible();
    await b.page.getByRole('region', { name: '中国象棋 · 盲棋' }).getByRole('button', { name: '和电脑下一局' }).click();
    await expect(b.page).toHaveURL(/\/lobby$/);
    await b.page.getByRole('link', { name: '回到对局' }).click();
    await expect(b.page).toHaveURL(/\/poker\//);
  });

  test('德州 9 人坐满后第 10 人看到“已满”', async ({ makePlayer }) => {
    const ps = [];
    for (let i = 0; i < 10; i++) ps.push(await makePlayer());
    const room = await ps[0].createRoom('poker');
    for (let i = 1; i < 9; i++) {
      expect((await ps[i].api('POST', `/api/rooms/${room.id}/join`)).status).toBe(200);
      expect((await ps[i].api('POST', `/api/rooms/${room.id}/poker/sit`, { seat: i + 1 })).status).toBe(200);
    }
    const page = ps[9].page;
    await page.goto('/lobby');
    await page.getByRole('tab', { name: '德州扑克' }).click();
    const row = page.getByRole('row').filter({ hasText: room.name });
    await expect(row).toContainText('9 / 9');
    await expect(row.getByRole('button', { name: '已满' })).toBeDisabled();
    expect((await ps[9].api('POST', `/api/rooms/${room.id}/join`)).status).toBe(409);
  });
});
