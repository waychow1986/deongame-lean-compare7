import { test, expect, randomName } from './helpers';

test.describe('账号（AC1、AC-017、FR-005）', () => {
  test('注册后自动进入大厅，积分 0、筹码 1000；退出后用正确密码登录回到大厅', async ({ makePlayer }) => {
    const p = await makePlayer({ login: false });
    const { page } = p;
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);
    await page.getByRole('tab', { name: '注册' }).click();
    await page.getByLabel('用户名').fill(p.username);
    await page.getByLabel('密码', { exact: true }).fill(p.password);
    await page.getByLabel('确认密码').fill(p.password);
    await page.getByRole('button', { name: /注册/ }).click();
    await expect(page).toHaveURL(/\/lobby$/);
    await expect(page.getByRole('status', { name: '象棋积分' })).toHaveText('0');
    await expect(page.getByRole('status', { name: '德州筹码余额' })).toHaveText('1,000');

    await page.getByRole('link', { name: '我的' }).click();
    await page.getByRole('button', { name: '退出登录' }).click();
    await expect(page).toHaveURL(/\/login$/);
    await page.goto('/lobby');
    await expect(page).toHaveURL(/\/login$/);

    await page.getByLabel('用户名').fill(p.username);
    await page.getByLabel('密码', { exact: true }).fill(p.password);
    await page.getByRole('button', { name: '登录', exact: true }).click();
    await expect(page).toHaveURL(/\/lobby$/);
  });

  test('错误的密码被拒绝，提示“用户名或密码错误”且仍在登录页', async ({ makePlayer }) => {
    const p = await makePlayer();
    const other = await makePlayer({ login: false });
    const page = other.page;
    await page.goto('/login');
    await page.getByLabel('用户名').fill(p.username);
    await page.getByLabel('密码', { exact: true }).fill('wrong-password');
    await page.getByRole('button', { name: '登录', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText('用户名或密码错误');
    await expect(page).toHaveURL(/\/login$/);
    // 不存在的用户名同样提示
    await page.getByLabel('用户名').fill(randomName());
    await page.getByRole('button', { name: '登录', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText('用户名或密码错误');
  });

  test('已注册的用户名不能再次注册；格式不符在对应输入项提示', async ({ makePlayer }) => {
    const p = await makePlayer();
    const q = await makePlayer({ login: false });
    const page = q.page;
    await page.goto('/login');
    await page.getByRole('tab', { name: '注册' }).click();
    await page.getByLabel('用户名').fill(p.username);
    await page.getByLabel('密码', { exact: true }).fill('abcdef');
    await page.getByLabel('确认密码').fill('abcdef');
    await page.getByRole('button', { name: /注册/ }).click();
    await expect(page.getByLabel('用户名')).toHaveAccessibleDescription('该用户名已被注册');
    await expect(page).toHaveURL(/\/login$/);

    await page.getByLabel('用户名').fill('a');
    await page.getByLabel('密码', { exact: true }).fill('123');
    await page.getByLabel('确认密码').fill('456');
    await page.getByRole('button', { name: /注册/ }).click();
    await expect(page.getByLabel('用户名')).toHaveAccessibleDescription(/2～16 位/);
    await expect(page.getByLabel('密码', { exact: true })).toHaveAccessibleDescription(/6～20 位/);
    await expect(page.getByLabel('确认密码')).toHaveAccessibleDescription('两次输入的密码不一致');
    expect((await q.api('GET', '/api/me')).status).toBe(401);
  });
});
