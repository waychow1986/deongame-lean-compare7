# DeonGame V1 独立测试报告（第 9 步 · verify · 第 3 轮 · 全量）

- 测试环境：`AIDH_SERVICE_WEB_URL`（服务 `web`，候选提交 `c6503f5`），`/healthz` 返回 200 `{"status":"ok"}`。
- 依据：意图第 3 版（AC1～AC16）、规格 `spec.md`（AC-017～AC-025、LF-001～LF-018、FR / SEC / A-xx；规格 AC-001～AC-016 即意图 AC1～AC16）、已批准原型 `prototype/`、编码计划 `plan.md` 第 6 节接口契约与第 8 节可测性约定；实现报告最新一节“AI 评审退回修复：象棋房间两人并发离开”。
- 本轮范围：提示 `recheck` 第 3 轮、`items` 为空，`verificationScope` 为 `full`，因此在新候选上**全部条目重新亲手验证**，不沿用前两轮的结论。另对本次修复涉及的“对局结束后两人同时离开象棋房间”做了针对性验证（记在 AC-019 下）。
- 方法：Playwright（Chromium）临时脚本放在仓库外 `/tmp/vt3/`，每名玩家一个独立浏览器上下文；纯数据规则经公开接口 `/api/*` 验证并保存返回；特定局面用可测性约定 6.7 的造数入口（令牌取自 `AIDH_SECRET_E2E_HOOKS_TOKEN`，没有写入任何文件）。本轮测试账号前缀 `v3`，每条用自己注册的账号，测完经 `DELETE /api/test/users/{username}` 删除。
- 本轮证据文件名以 `r3-` 开头；前两轮的证据仍留在 `evidence/` 中，本轮结论只引用 `r3-` 证据。

## 要判定的条目

| 编号 | 考什么 | 风险 | 预期结果（出处） |
|---|---|---|---|
| AC1 | 注册、登录、错误密码被拒、用户名不能重复 | 高 | 注册后进入大厅；正确密码登录进入大厅；错误密码 / 不存在的用户都提示“用户名或密码错误”，留在登录页；重复用户名提示“该用户名已被注册”，原账号不被覆盖（意图 AC1，FR-001～FR-005） |
| AC2 | 开房、他人看到并加入、满员不能加入 | 高 | 开房后另一人不刷新就在列表看到并能加入；象棋 2/2、德州 9 人在座后第 3 / 第 10 人被拒（`ROOM_FULL`），列表显示“已满”（意图 AC2，FR-010～FR-013） |
| AC3 | 联机对局，对方不刷新即看到这步棋 | 高 | 一方走棋后另一方页面不刷新就显示新局面与“轮到你走棋”；不轮到的一方、走对方棋子被拒（意图 AC3，FR-031、FR-032） |
| AC4 | 不等人和电脑下盲棋，电脑每步合法 | 高 | 点“和电脑下一局”立即开局；电脑自动走棋；每步都在走前局面的合法走法集合内（意图 AC4，FR-040～FR-042） |
| AC5 | 开局将帅明放、15 盖子、随机、多局不同 | 高 | e0/e9 帅将明放；每方 15 个盖子在标准位、外观相同、`type=null`；多局翻开序列不同、颜色只属本方（意图 AC5，FR-021、FR-022） |
| AC6 | 盖子首步按位置类型走，不符被拒 | 高 | 马位直走、蹩马腿，兵位横走 / 两格，车位斜走，相位直走，仕位斜出九宫等被拒（422，棋盘不变）；按位置类型走成功（意图 AC6，FR-023） |
| AC7 | 首步后立即翻开，之后按真实身份走 | 高 | 落点立即显示真实身份，双方可见；之后按真实身份走（炮位实为马：直走被拒、走日成功）（意图 AC7，FR-024） |
| AC8 | 翻开的相、仕可过河并在对方半场继续走 | 高 | 相走田过河、在对方半场再走田；仕斜走出九宫过河、继续斜走（意图 AC8，FR-025） |
| AC9 | 胜 +10 负 −10 和 0；和电脑同样；可负；自己的信息可见 | 高 | 认输 / 将死 / 困毙 / 超时 / 掉线：胜 +10、负 −10；同意和棋双方不变；和电脑只有玩家变化、可减到负数；顶部栏、“我的”显示新积分（意图 AC9，FR-050～FR-052） |
| AC10 | 德州 2～9 真人、正常一手、牌型比较、平分 | 高 | 盲注 5/10，各自只见自己底牌；四轮下注；弃 / 过 / 跟 / 加 / 全下；摊牌大者赢、相同平分；边池按投入分层（意图 AC10，FR-060～FR-063） |
| AC11 | 余额 1000 且独立；入座带 1000；全下上限；每手计入余额 | 高 | 新号余额 1000、积分 0；入座桌上 1000、余额不变；全下额 = 桌上筹码；每手后余额 = 原 + 输赢（意图 AC11，FR-064～FR-066） |
| AC12 | 余额 ≤0 仍可入座带 1000，可继续变负 | 高 | 余额 0 / 负数入座不被阻止、桌上 1000；再输余额继续下降（意图 AC12，FR-067、FR-068） |
| AC13 | 被吃盖子双方都看到身份 | 高 | 吃掉盖子后双方“被吃的棋子”显示真实身份并带“盖”（意图 AC13，FR-026） |
| AC14 | 排行榜按积分高到低，结算后变化 | 中 | 降序、并列名次；结算后积分与名次变化（意图 AC14，FR-080、FR-081） |
| AC15 | 象棋超时或掉线判负并结算 | 高 | 60 秒不走 → 超时判负 ±10；掉线 60 秒未回 → 判负 ±10；60 秒内回来继续（意图 AC15，假设 8，FR-053～FR-055） |
| AC16 | 德州超时或掉线自动过牌 / 弃牌 | 高 | 30 秒不行动：能过牌则自动过牌，否则自动弃牌，记录标“系统自动”，牌局继续（意图 AC16，假设 8，FR-069） |
| AC-017 | 用户名 / 密码格式边界，注册后进大厅 | 高 | 用户名 2～16（中英文数字下划线）、密码 6～20、确认一致；不符被拒、对应输入项说明、不建号（FR-001、FR-003） |
| AC-018 | 一人一房 | 中 | 已在房间（含和电脑）时开房 / 加入 / 和电脑被拒 `ALREADY_IN_ROOM`，提示条带“回到对局”（FR-014） |
| AC-019 | 双方准备后开局；等待中开房者离开解散 | 中 | 只一方准备不开局；双方准备开局、红黑随机；等待时开房者离开房间从列表消失（FR-030、FR-015、A-02、A-03） |
| AC-020 | 和电脑不在列表、不能提和、可认输 | 中 | 列表无此局；无“提和”，接口 `NOT_ALLOWED_VS_COMPUTER`；认输 −10（FR-040、FR-042） |
| AC-021 | 对局中离开确认后判负；提和 3 次；30 秒不回应视为拒绝 | 高 | 离开弹窗“继续下棋 / 认输并离开”，确认后 −10 / +10；第 4 次提和 `DRAW_LIMIT`；30 秒不回应视为拒绝、对局继续（FR-033、FR-034） |
| AC-022 | 盲注 5/10；2 人自动开始；5 秒后下一手；中途入座下一手参与不补盲 | 高 | 同左（FR-061、FR-062） |
| AC-023 | 手中离座视为弃牌、已下注计入输赢；输光下一手补 1000 余额不另扣 | 高 | 同左（FR-068、FR-070） |
| AC-024 | 排行榜前 100 名、并列、自己的名次固定在底部 | 中 | `top` 100 行；并列名次；“我的名次”打开即可见、滚动列表仍可见；在前 100 内时行高亮（FR-080，原型 `leaderboard.html`） |
| AC-025 | 盖子身份、他人底牌规定公开前不可见、不可获取 | 高 | 页面、接口返回、推送中都没有盖子身份与他人底牌（摊牌仍争夺底池者除外）（SEC-001） |
| LF-001～LF-018 | 规格中的观感检查点 | 中 | 见规格“观感检查点”各条，与原型 `prototype/` 对应状态逐屏对照，1440 与 390 宽各看一次 |

## 逐条结论（第 3 轮）

### AC1 注册、登录、错误密码被拒、用户名不能重复 —— 达标

- 操作（1440 宽，新浏览器上下文，未登录）：访问 `/lobby` 被带到 `/login`；“注册”页签填用户名 / 密码 / 确认密码，点“注册并进入大厅” → 进入 `/lobby`，顶部栏“象棋积分 0”“德州筹码 1,000”。“我的” → “退出登录” → 回到 `/login`；再访问 `/lobby` 仍被带到 `/login`。
- 错误密码：同一用户名 + 错误密码 → 留在 `/login`，表单上方 `alert`“用户名或密码错误”（接口 401 `INVALID_CREDENTIALS`）；不存在的用户名提示同一句。
- 重复用户名：同一用户名再注册 → 留在 `/login`，用户名输入框下“该用户名已被注册”（接口 409 `USERNAME_TAKEN`）；用这次填的新密码登录返回 401，原密码仍可登录，原账号没有被覆盖。
- 正确密码登录 → 进入 `/lobby`。未登录调 `/api/me` 返回 401。密码输入框为 `type=password`。
- 证据：`evidence/r3-auth-steps.txt`、`evidence/r3-ac1-api.json`、`evidence/r3-ac1-01-after-register-lobby-1440.png`、`evidence/r3-ac1-02-wrong-password-1440.png`、`evidence/r3-ac1-03-duplicate-username-1440.png`、`evidence/r3-ac1-04-login-ok-lobby-1440.png`

### AC-017 用户名 / 密码格式边界，注册后自动进入大厅 —— 达标

- 预期：用户名 2～16 个字符（中文、英文字母、数字、下划线），密码 6～20 位，确认一致；不符被拒、在对应输入项说明、不建号（FR-001）；注册成功自动进入大厅（FR-003）。
- 接口（每次注册后再用同一用户名、密码登录，核对是否建号）：用户名 1 字符 400、2 字符 201、16 字符 201、17 字符 400；中文 201、16 个汉字 201、17 个汉字 400；下划线 201；连字符、空格、emoji、全角字母均 400；密码 5 位 400、6 位 201、20 位 201、21 位 400；确认不一致 400（`details.fields.confirmPassword`“两次输入的密码不一致”）。所有 400 之后登录都是 401（没有建号），201 之后登录 200。A-01：只差大小写的用户名可以注册（201）。
- 界面：用户名“a”、密码 5 位、确认不一致一次提交 → 三个输入项下分别显示“用户名需为 2～16 位，只能包含中文、英文字母、数字和下划线”“密码需为 6～20 位”“两次输入的密码不一致”，URL 仍为 `/login`；390 宽同样显示。注册成功直接进入 `/lobby`（AC1）。
- 证据：`evidence/r3-ac017-api-boundaries.json`、`evidence/r3-auth-steps.txt`、`evidence/r3-ac017-01-register-invalid-1440.png`、`evidence/r3-ac017-02-register-invalid-390.png`、`evidence/r3-ac1-01-after-register-lobby-1440.png`

### LF-001 登录 / 注册页左右两栏 —— 达标

- 看到：左栏“DeonGame”、“对战游戏大厅 · 联机对战，赢积分上排行榜”、“中国象棋 · 盲棋”“德州扑克”两张简介卡、“积分与筹码均为娱乐用虚拟数值，不能充值或兑换。”；右栏“登录 / 注册”页签表单。与原型 `index.html` 对应。1440 宽无横向滚动；390 宽改为上下单列，`scrollWidth=390`，无横向滚动，内容完整。
- 证据：`evidence/r3-lf001-01-login-page-1440.png`、`evidence/r3-lf001-02-login-page-390.png`、`evidence/r3-auth-steps.txt`

### LF-002 注册表单三项、格式说明、字段级与表单级错误 —— 达标

- 看到：用户名、密码、确认密码三项；用户名下“2～16 位，可用中英文、数字、下划线”，密码下“6～20 位”；格式不符、用户名已被注册的错误显示在对应输入项下（红框 + 红字）；登录失败在表单上方显示“用户名或密码错误”；页面注明“本期不提供找回密码与第三方登录。”。1440 与 390 宽都看过。
- 证据：`evidence/r3-lf002-01-register-form-1440.png`、`evidence/r3-lf002-02-register-390.png`、`evidence/r3-ac017-01-register-invalid-1440.png`、`evidence/r3-ac1-03-duplicate-username-1440.png`、`evidence/r3-ac1-02-wrong-password-1440.png`

### AC15 象棋超时或掉线判负并按 AC9 结算 —— 达标

- 依据意图假设 8：每步 60 秒，掉线 60 秒内没回来按判负处理。四个场景同时进行，各用自己的两名新账号（积分起点 0）。
- 超时（T1）：开局时 `turnDeadline` 距服务器时间 59,996 ms；第 30 秒红方页面“我的步时”显示“30秒”，仍为 `playing`；第 57 秒仍 `playing`；第 63 秒 `ended`、`reason=timeout`、黑胜；双方结果面板“红方超过 60 秒未走棋，超时判负”，红方“失败 / 积分 0 → -10（−10）”，黑方“胜利 / 积分 0 → 10（+10）”；`/api/me` 红 −10、黑 10，顶部栏红方显示 −10。
- 掉线（T2）：开局后黑方关闭页面；第 5 秒接口 `connected=false`、`disconnectDeadline` 距 54,997 ms，红方页面对手信息下“● 已掉线，60 秒内未回来判负 55”；红方第 25 秒走一步（使黑方步时截止晚于掉线截止）；第 58 秒仍 `playing`；第 63 秒 `reason=disconnect`，红方结果“胜利 / 黑方掉线超过 60 秒未回来，判负 / 积分 0 → 10（+10）”，黑方 −10。
- 60 秒内回来（T3）：黑方关闭页面（`connected=false`），第 25 秒重新打开同一房间 → `playing`、`connected=true`、`disconnectDeadline=null`，页面显示当前局面（含红方第 1 步翻开的“相”）与“轮到你走棋”，继续走棋 200；掉线后第 85 秒对局仍为 `playing`、没有结果。
- 和电脑（T4）：玩家关闭页面后不再回来，第 66 秒对局结束、玩家 −10（本局玩家执红，步时与掉线时限同时到期，结果原因为 `timeout`）。
- 证据：`evidence/r3-ac15-steps.txt`、`evidence/r3-ac15-results.json`、`evidence/r3-ac15-01-T1-30s-1440.png`、`evidence/r3-ac15-02-T1-timeout-red-1440.png`、`evidence/r3-ac15-03-T1-timeout-black-1440.png`、`evidence/r3-ac15-04-T2-opponent-disconnected-1440.png`、`evidence/r3-ac15-05-T2-disconnect-result-1440.png`、`evidence/r3-ac15-06-T3-reconnected-black-1440.png`

### AC2 开房、他人看到未满员房间并加入、满员不能加入 —— 达标

- 象棋（三个独立浏览器上下文 P、Q、C，1440 宽）：P 在“中国象棋 · 盲棋”卡片点“开房间” → 弹窗 → “开房间” → 进入 `/xiangqi/{id}`；Q 已打开的大厅页面没有刷新，66 ms 内出现一行“P的房间 / P (0) / 1 / 2 / 等待对手 / 加入”；Q 点“加入 P的房间” → 进入同一房间。C 的大厅（没有刷新）该行变为“2 / 2 已满”，按钮“已满”禁用；切到“只看可加入”后该行不显示；C 经接口加入返回 409 `ROOM_FULL`“该房间刚刚满员，无法加入”。开局后该行状态为“对局中”。
- 点加入时恰好满员：F 的大厅页面在 D 开房后停止接收大厅推送（仍显示“1 / 2 等待对手 / 加入”），E 经接口加入后 F 点“加入” → 留在 `/lobby`，页面上方提示“该房间刚刚满员，无法加入。请选择其他房间或自己开一个。”
- 德州 9 人：一人开德州房（自动坐 1 号），8 人依次加入并入座 2～9 号。8 人在座时 `players=8, status=poker-playing, joinable=true`；9 人在座时 `players=9, status=full, joinable=false`；第 10 人加入返回 409 `ROOM_FULL`；第 10 人大厅该行“9 / 9 已满”，按钮“已满”禁用。9 个座位都是注册的真人账号。9 人都离开后房间从列表消失（FR-015）。
- 证据：`evidence/r3-lobby-steps.txt`、`evidence/r3-ac2-ac018-api.json`、`evidence/r3-ac2-01-Q-sees-room-1440.png`、`evidence/r3-ac2-02-C-sees-full-1440.png`、`evidence/r3-ac2-03-C-filter-joinable-1440.png`、`evidence/r3-ac2-04-C-sees-playing-1440.png`、`evidence/r3-ac2-05-join-just-full-alert-1440.png`、`evidence/r3-ac2-06-poker-9of9-full-1440.png`

### AC-018 一人一房 —— 达标

- 预期：已在房间（含和电脑对局）的玩家开房、加入、和电脑都被拒，提示所在房间并提供“回到对局”（FR-014）。
- 接口：P 在自己的象棋房间中开德州房、开始和电脑对局都返回 409 `ALREADY_IN_ROOM`“你正在「P的房间」（中国象棋 · 盲棋）中，同一时间只能在一个房间”，`details.currentRoom` 为所在房间。
- 界面：Q 对局中另开大厅 → 上方提示条“你正在「P的房间」（中国象棋 · 盲棋）中，同一时间只能在一个房间。回到对局”；点“和电脑下一局”、在德州卡片开房，都留在 `/lobby` 并显示提示条；房间列表中自己所在的行按钮为“回到房间”；点“回到对局” → 回到 `/xiangqi/{id}`。和电脑对局中再开房 / 加入见 AC-020。
- 证据：`evidence/r3-lobby-steps.txt`、`evidence/r3-ac2-ac018-api.json`、`evidence/r3-ac018-01-lobby-already-in-room-1440.png`

### AC-019 双方准备后开局；等待中开房者离开则解散 —— 达标

- 准备：Q 加入后 P 的画面“对手已到齐：P vs Q / 双方都点「准备」后开局，执红执黑随机决定，红方先走。/ 我 未准备 · Q 未准备 / 准备”；只有 P 点“准备”后 `status=ready`、`ready=[true,false]`、`turn=null`（未开局，大厅状态“已满”）；Q 也点“准备”后 `status=playing`、`turn=red`，本局 P 黑、Q 红。
- 解散：G 开房等待对手时离开 → 离开前房间在列表中，`leave` 204 后不在列表中。两人到齐未开局时开房者 H 离开 → 房间从列表消失，留下的 I 被带回 `/lobby`，提示“房主已离开，房间已解散”，`currentRoom=null`（A-02）。
- 对局结束后离开（A-03 与本次修复）：结束后加入者先离开 → 房间回到“等待对手”（`players=1, joinable=true`），房主为留下的人；留下的人再离开 → 房间消失。认输结算与开房者、对手两人同时 `leave` 并发重复 10 次：每次两人 `currentRoom=null`、房间不残留（0 / 10），积分只结算一次（每次 ±10）；对局中两人同时离开同样不残留。
- 证据：`evidence/r3-lobby-steps.txt`、`evidence/r3-lf010-02-opponent-joined-1440.png`、`evidence/r3-ac019-01-one-ready-Q-view-1440.png`、`evidence/r3-ac019-02-host-left-guest-notice-1440.png`、`evidence/r3-ac019-leave-probe.txt`、`evidence/r3-ac019-concurrent-leave-repeat.txt`

### LF-004 大厅游戏卡片 —— 达标

- 看到：两张并排卡片；“中国象棋 · 盲棋”有“开房间”“和电脑下一局”，规则说明“…每步限时 60 秒。”与“N 桌对局中”；“德州扑克”有“开房间”，说明“…每次行动限时 30 秒。”与“N 桌进行中”；当前选中的卡片有金色边框（切到德州后德州卡片突出）。与原型 `lobby.html` 正常状态一致。390 宽两卡上下排列，`scrollWidth=390`，无横向滚动。
- 证据：`evidence/r3-lf004-02-lobby-xiangqi-1440.png`、`evidence/r3-lf004-03-lobby-poker-1440.png`、`evidence/r3-lf004-04-lobby-xiangqi-390.png`、`evidence/r3-lf004-05-lobby-poker-390.png`、`evidence/r3-lobby-steps.txt`

### LF-005 房间列表 —— 达标

- 看到：表格列“房间 / 房主（积分）/ 人数 / 状态 / 加入”（德州为“房主”，不带积分）；人数“1 / 2”“2 / 2”“1 / 9”“9 / 9”；状态标签“等待对手 / 对局中 / 已满 / 等待开局”，德州 2～8 人进行中为 `poker-playing`（AC2 接口）；不可加入的行灰显、按钮“已满”禁用；“全部 / 只看可加入”切换与“列表自动刷新 · 按创建时间从新到旧”；接口与页面都按创建时间从新到旧；空列表“现在还没有房间”与“开一个房间”“先和电脑下一局”（象棋），德州空列表只有“开一个房间”。390 宽无横向滚动，状态标签与按钮文字竖排换行但可读、可点。
- 证据：`evidence/r3-lf005-01-empty-xiangqi-1440.png`、`evidence/r3-lf005-02-empty-poker-1440.png`、`evidence/r3-lf004-02-lobby-xiangqi-1440.png`、`evidence/r3-lf004-05-lobby-poker-390.png`、`evidence/r3-ac2-02-C-sees-full-1440.png`、`evidence/r3-ac2-06-poker-9of9-full-1440.png`、`evidence/r3-lobby-steps.txt`

### LF-007 开房间弹窗与大厅提示条 —— 达标

- 看到：弹窗标题“开一个象棋盲棋房间”，可选游戏“中国象棋 · 盲棋（2 人）/ 德州扑克（2～9 人）”，“房间名称”显示“P的房间”与“自动生成，不需填写”，象棋说明“开房后等待另一位玩家加入；两人都点「准备」后开局，执红执黑随机决定。”；切到德州后标题“开一个德州扑克房间”，说明“开房后你自动入座并带入 1000 筹码；盲注 小盲 5 / 大盲 10；至少 2 人入座即自动开始。”；按钮“取消 / 开房间”。“加入时已满员”以页面上方提示显示（AC2）；“已在其他房间”为页面上方提示条，带“回到对局”（AC-018）。
- 证据：`evidence/r3-lf007-01-open-room-dialog-xiangqi-1440.png`、`evidence/r3-lf007-02-open-room-dialog-poker-1440.png`、`evidence/r3-ac2-05-join-just-full-alert-1440.png`、`evidence/r3-ac018-01-lobby-already-in-room-1440.png`

### LF-010 等待对手、对手已加入、对方掉线 —— 达标

- 看到：等待时棋盘上“等待对手加入… / 房间已出现在大厅列表中，其他玩家可以加入。/ 开房者离开时房间解散”；对手到齐后“对手已到齐：P vs Q”、双方“未准备 / 已准备”标签与“准备”按钮；对方掉线时对手信息卡下“● 已掉线，60 秒内未回来判负 55”倒计时（AC15 T2）。与原型 `xiangqi.html` 等待对手 / 对手已加入 / 对方掉线状态对应。
- 证据：`evidence/r3-lf010-01-waiting-1440.png`、`evidence/r3-lf010-02-opponent-joined-1440.png`、`evidence/r3-ac019-01-one-ready-Q-view-1440.png`、`evidence/r3-ac15-04-T2-opponent-disconnected-1440.png`、`evidence/r3-lobby-steps.txt`

### AC3 两人在各自设备联机对局，对方走棋不刷新即显示 —— 达标

- 操作（两个独立浏览器上下文，1440 宽）：P 开房、Q 加入，双方在页面上点“准备” → 开局（本局 Q 红、P 黑）。红方在页面上点 b2 盖子、再点 b4；黑方页面没有刷新，37 ms 内 b4 显示“b4 红马”、b2 为“b2 空”，黑方提示变为“轮到你走棋”，走棋记录出现“第 1 步 红：盖子（炮位）b2→b4，翻开为「马」”。此后 15 步双方交替进行，对方页面都随之更新（截图中的走棋记录与棋盘）。
- 只有轮到的一方能走（FR-032）：黑方在红方回合走棋 → 409 `NOT_YOUR_TURN`“还没轮到你”；红方走黑方棋子 → 422 `not-own-piece`“不能这样走：这不是你的棋子”。
- 证据：`evidence/r3-xq-online-steps.txt`、`evidence/r3-ac3-01-black-sees-move-1440.png`、`evidence/r3-ac7-01-red-after-reveal-1440.png`、`evidence/r3-ac13-02-black-view-captured-1440.png`

### AC5 开局将帅明放、其余 15 枚盖着且随机打乱、多局不同 —— 达标

- 开局（红方视角页面与接口）：e0“红帅”、e9“黑将”正面；其余每方 15 个棋子在标准开局位置，按钮名称只有“红方盖子（车位 / 马位 / 相位 / 仕位 / 炮位 / 兵位）”“黑方盖子（…）”，画面统一为“?”背面（红方红边、黑方黑边）；接口中 30 个盖子 `type` 全为 null，字段只有 `at,color,covered,type,positionType`。黑方视角同样（棋盘翻转、本方在下）。
- 随机（不造数，同一对玩家连开 3 局，每局双方各走 a、c、g、i 列兵卒位的 4 个盖子）：第 1 局 红 炮、炮、兵、兵 / 黑 卒、马、卒、车；第 2 局 红 炮、兵、兵、相 / 黑 马、士、马、卒；第 3 局 红 仕、车、炮、车 / 黑 卒、马、卒、卒——三局互不相同，兵卒位上出现车、马、炮、相、仕等其他身份；翻开的棋子颜色都属于本方（只在本方之间打乱）。三局开局时盖子 `type` 非 null 的数量都是 0。
- 证据：`evidence/r3-xq-online-steps.txt`、`evidence/r3-ac5-01-opening-red-1440.png`、`evidence/r3-ac5-02-opening-black-1440.png`、`evidence/r3-xq-misc-steps.txt`、`evidence/r3-ac5-three-games-reveals.json`

### AC6 盖子第一步按所在位置的棋子类型走，不符合被拒 —— 达标

- 造数排列：红方 b0（马位）真实为炮、b2（炮位）真实为马、a3（兵位）真实为相、e3（兵位）真实为仕。
- 界面：红方选中 b0 盖子 → 提示“这枚棋子还盖着，第一步按它所在位置的「马」走，走完翻开”，并标出马的落点；点 b1（直走）→ 提示“不能这样走：不符合这枚棋子的走法”，接口 `version` 5→5 不变，b0 仍为盖子（`positionType=horse`）、b1 为空、仍轮到红方、走棋记录为空。b0 真实身份是炮，按炮的直走仍被拒——第一步只看位置类型。
- 接口逐类（都返回 422 `ILLEGAL_MOVE`，`version` 不变）：马位直走 b0→b1、马位蹩马腿 b0→d1、兵位未过河横走 a3→b3、兵位一次两格 a3→a5、车位斜走 a0→b1、相位直走 c0→c1、仕位斜出九宫 d0→c1、仕位直走 d0→d1、炮位无炮架吃子 b2→b7（均为 `pattern`）；车位越过己子 a0→a4（`blocked`“路线被挡住了”）；b2→c3（`own-piece-at-target`）。合法对照：马位 b0→c2、炮位 h2→h5 在服务端合法走法中；炮位 b2→b4、兵位 a3→a4、e3→e4 实际走成功。
- 证据：`evidence/r3-xq-online-steps.txt`、`evidence/r3-ac6-01-select-horse-cover-1440.png`、`evidence/r3-ac6-02-illegal-rejected-1440.png`

### AC7 走完第一步立即翻开，之后按真实身份走 —— 达标

- 红方在页面上走 b2→b4（按炮直走）后立即在 b4 翻开为“马”：红方提示“翻开了：「马」，此后按「马」的走法走”，黑方页面同时显示“红马”，接口 `moves[0]={piece:cannon, revealed:horse}`、b4 `covered=false, type=horse`。此后 b4→b5（直走，炮 / 车可以、马不可以）被拒 422 `pattern`；b4→a6（马走日）成功。黑方盖子同样在第一步后翻开（g6→g5 翻开为“卒”、a9→a8 翻开为“車”）。
- 证据：`evidence/r3-xq-online-steps.txt`、`evidence/r3-ac7-01-red-after-reveal-1440.png`、`evidence/r3-ac3-01-black-sees-move-1440.png`

### AC8 翻开的象、士可过河并在对方半场继续移动 —— 达标

- 红方在页面上走 a3→a4，翻开“相”（提示“翻开了：「相」，此后按「相」的走法走，可以过河”）；a4→c6 走田过河并吃掉黑方 c6 盖子；c6→e8 在对方半场继续走田。页面上走 e3→e4，翻开“仕”（提示“…按「仕」的走法走，可以过河”）；e4→d5 斜走出九宫并过河；d5→c6 在对方半场继续斜走。全部 200，终局红方在黑方半场的棋子有马@a6、仕@c6、相@e8，红黑两方页面一致。
- 证据：`evidence/r3-xq-online-steps.txt`、`evidence/r3-ac8-final-state-black-view.json`、`evidence/r3-ac8-01-red-view-1440.png`、`evidence/r3-ac8-02-black-view-1440.png`

### AC13 盲棋中被吃掉的盖子双方都看到真实身份 —— 达标

- 造数排列：黑方 a6（卒位）真实为卒、c6（卒位）真实为象。红马 b4→a6 吃掉 a6 盖子后接口 `captured.black=[{type:pawn,wasCovered:true}]`；红相 a4→c6 吃掉 c6 盖子后追加 `{type:elephant,wasCovered:true}`。红方与黑方两个页面的“黑方被吃的棋子”都显示“卒（盖） 象（盖）”（棋子图上带“盖”角标），走棋记录写“吃 黑方盖子（是「卒」）”“吃 黑方盖子（是「象」）”。黑方 g4→g3 吃掉红方 g3 盖子后，红方页面“红方被吃的棋子”显示“兵（盖）”。困毙重放局中双方被吃的盖子也都公开身份。
- 证据：`evidence/r3-xq-online-steps.txt`、`evidence/r3-ac13-01-red-view-captured-1440.png`、`evidence/r3-ac13-02-black-view-captured-1440.png`、`evidence/r3-ac021-04-draw-limit-1440.png`

### AC-021 对局中离开经确认判负；提和每方每局最多 3 次；30 秒不回应视为拒绝 —— 达标

- 提和次数：同一局红方第 1、2 次在页面点“提和”，黑方弹窗“{红方} 提议和棋 / 同意后本局以和棋结束，双方积分不变。/ 30 秒内不回应视为拒绝（剩余 30 秒）/ 拒绝 · 同意和棋”，黑方点“拒绝”后红方提示“对方拒绝了和棋，对局继续”，对局仍 `playing`；第 3 次提和黑方不回应（期间黑方照常走棋）：约 28 秒时 `drawOffer` 仍在，约 33 秒时 `drawOffer=null`、`lastDrawRejectedBy=black`、对局 `playing`，红方提示“对方拒绝了和棋，对局继续”，红方随后走棋 200；第 4 次提和 → 409 `DRAW_LIMIT`“本局提和次数已用完”，红方“提和”按钮禁用，说明“每局最多提和 3 次（还剩 0 次）”。
- 离开：对局中黑方点“离开房间” → 弹窗“离开房间？/ 对局还在进行中，离开即视为认输，本局判负，积分 −10。/ 继续下棋 · 认输并离开”；点“继续下棋” → 留在房间，对局 `playing`；再点“认输并离开” → 回到 `/lobby`，黑方 0 → −10，红方 0 → +10，红方结果“胜利 / 黑方认输 / 积分 0 → 10（+10）”；留下的红方成为房主，房间回到“等待对手”（A-03）。
- 证据：`evidence/r3-xq-online-steps.txt`、`evidence/r3-xq-online-steps-part2.txt`、`evidence/r3-lf011-01-draw-offer-dialog-1440.png`、`evidence/r3-ac021-01-draw-rejected-red-1440.png`、`evidence/r3-ac021-02-third-offer-countdown-1440.png`、`evidence/r3-ac021-03-after-30s-no-response-1440.png`、`evidence/r3-ac021-04-draw-limit-1440.png`、`evidence/r3-lf011-02-leave-confirm-1440.png`、`evidence/r3-ac021-05-opponent-left-result-1440.png`

### LF-009 盖子背面统一、将帅正面、选子与翻开提示 —— 达标

- 看到：盖子统一为“?”背面（红方红边、黑方黑边，同色之间无法区分），将帅正面；选中自己的盖子时提示“这枚棋子还盖着，第一步按它所在位置的「马」走，走完翻开”；翻开后提示“翻开了：「马」，此后按「马」的走法走”。与原型 `xiangqi.html` 开局状态一致。
- 证据：`evidence/r3-ac5-01-opening-red-1440.png`、`evidence/r3-ac6-01-select-horse-cover-1440.png`、`evidence/r3-ac7-01-red-after-reveal-1440.png`

### LF-011 提和弹窗与离开确认弹窗 —— 达标

- 看到：对方提和时弹窗“{用户名} 提议和棋 / 同意后本局以和棋结束，双方积分不变。/ 30 秒内不回应视为拒绝（剩余 30 秒）/ 拒绝 · 同意和棋”；对局中离开时弹窗“离开房间？/ 对局还在进行中，离开即视为认输，本局判负，积分 −10。/ 继续下棋 · 认输并离开”。与原型“对方提和”“离开确认”一致。
- 证据：`evidence/r3-lf011-01-draw-offer-dialog-1440.png`、`evidence/r3-ac9-03-draw-offer-1440.png`、`evidence/r3-lf011-02-leave-confirm-1440.png`

### AC4 不等人直接和电脑下盲棋，电脑每步符合盲棋规则 —— 达标

- 操作：大厅点“和电脑下一局” → 78 ms 进入 `/xiangqi/{id}`，页头“{我}和电脑的对局 · 中国象棋（盲棋）”“和电脑”，对手“电脑 · 一个难度”（`isComputer=true`），对局已经开始；红黑随机（第 1 局玩家执红，第 2、3 局执黑）；电脑在轮到它时自动走棋。第 2、3 局由结果面板“再来一局”直接开新局。
- 合法性核对：我在仓库外独立编写盲棋走法生成器（只用公开快照：盖子按位置类型且受原位规则限制，翻开的相 / 仕不受河界与九宫限制，蹩马腿、塞象眼、炮隔子，走后不被将，将帅不对脸）。先验证生成器：玩家方 80 个回合，生成器结果与服务端 `legalMoves` 完全一致（不一致 0 次）。再对电脑每步走前的快照生成合法集合：3 局共 79 步电脑走棋（含 16 次翻开、41 次吃子）全部在集合内（不合法 0 步）。第 1 局电脑将死玩家（“红方被将死”），第 2 局玩家被困毙（“黑方无子可走（困毙）”）。
- 证据：`evidence/r3-ac4-steps.txt`、`evidence/r3-ac4-computer-moves-check.json`、`evidence/r3-ac4-01-game-start-1440.png`、`evidence/r3-ac4-02-midgame-1440.png`、`evidence/r3-ac4-03-game1-result-1440.png`、`evidence/r3-ac4-04-game2-result-1440.png`、`evidence/r3-ac4-05-game3-result-1440.png`

### AC-020 和电脑对局不在房间列表、不能提和、可以认输 —— 达标

- 另一名玩家取房间列表，不含这局（列表共 0 个）；页面没有“提和”按钮（数量 0），只有“认输”；提和接口返回 409 `NOT_ALLOWED_VS_COMPUTER`“和电脑对局不能提和”；第 3 局玩家认输 → 结果“失败 / 黑方认输 / 积分 -20 → -30（−10）”。和电脑对局中开房、再开和电脑、加入他人房间都返回 409 `ALREADY_IN_ROOM`（“你正在「…和电脑的对局」（中国象棋 · 和电脑）中…”）。
- 证据：`evidence/r3-ac4-steps.txt`、`evidence/r3-ac4-01-game-start-1440.png`、`evidence/r3-ac4-05-game3-result-1440.png`

### AC9 胜 +10、负 −10、和棋不变；和电脑同样计分；可为负；自己的信息看到新积分 —— 达标

- 认输（联机）：黑方点“认输” → 黑方“失败 / 黑方认输 / 积分 0 → -10（−10）”，红方“胜利 / 黑方认输 / 积分 0 → 10（+10）”；`/api/me` 红 10、黑 −10；顶部栏“象棋积分”红 10、黑 −10。
- 离开确认后认输：黑 0 → −10、红 0 → +10（AC-021）；离开者“我的”页“象棋积分 -10 / 排行榜第 10 名”，顶部栏 −10。
- 超时、掉线：±10（AC15）。
- 将死：和电脑第 1 局电脑将死玩家，“红方被将死”，玩家 0 → −10。
- 困毙：双方标准排列（造数），按第 1 轮离线搜索的 75 步在本候选上逐步重放（全部 200），终局黑方只剩将、未被将军、合法走法 0 个，服务端判 `stalemate`，结果“黑方无子可走（困毙）”，红 0 → +10、黑 0 → −10。和电脑第 2 局玩家也被困毙（−10）。
- 同意和棋：黑方提和、红方点“同意和棋” → 双方结果“和棋 / 双方同意和棋 / 积分 0 → 0（不变）”，`/api/me` 双方 0 → 0。
- 和电脑同样计分并可为负：和电脑被将死、被困毙、认输，积分 0 → −10 → −20 → −30，每次 `scoreChanges` 只有玩家一方；顶部栏 −30。
- 证据：`evidence/r3-xq-online-steps.txt`、`evidence/r3-ac9-01-red-win-1440.png`、`evidence/r3-ac9-02-black-lose-1440.png`、`evidence/r3-xq-online-steps-part2.txt`、`evidence/r3-ac9-03-draw-offer-1440.png`、`evidence/r3-ac9-04-draw-result-1440.png`、`evidence/r3-ac9-05-me-page-1440.png`、`evidence/r3-xq-misc-steps.txt`、`evidence/r3-ac9-stalemate-final.json`、`evidence/r3-ac9-06-stalemate-black-1440.png`、`evidence/r3-ac9-07-stalemate-red-1440.png`、`evidence/r3-ac4-steps.txt`、`evidence/r3-ac4-03-game1-result-1440.png`、`evidence/r3-ac15-steps.txt`

### LF-008 象棋房间布局 —— 达标

- 看到：页头房间名“… · 中国象棋（盲棋）”、模式标签“联机对战 / 和电脑”、“离开房间”；中间棋盘（执黑时翻转，本方在下）；对手信息（名字、红黑、积分、步时）与自己的信息（含“提和”“认输”）按原型分列棋盘两侧，390 宽时对手在棋盘上方、自己在下方；双方“被吃的棋子”（带“盖”角标）、“盲棋规则”、“走棋记录”；棋盘下方提示行“轮到你走棋”“等待对方走棋…”“被将军！轮到你走棋”“不能这样走：不符合这枚棋子的走法”。与原型 `xiangqi.html` 联机对局状态一致。390 宽 `scrollWidth=390`，无横向滚动。
- 证据：`evidence/r3-ac5-01-opening-red-1440.png`、`evidence/r3-ac8-01-red-view-1440.png`、`evidence/r3-lf008-02-in-check-1440.png`、`evidence/r3-lf008-01-xiangqi-red-390.png`、`evidence/r3-ac6-02-illegal-rejected-1440.png`、`evidence/r3-ac4-01-game-start-1440.png`

### LF-012 结果面板 —— 达标

- 看到：大字“胜利 / 失败 / 和棋”，原因（“黑方认输”“红方被将死”“黑方无子可走（困毙）”“红方超过 60 秒未走棋，超时判负”“双方同意和棋”），“积分 0 → 10（+10）”“积分 0 → 0（不变）”，“排行榜名次已同步更新”，按钮“返回大厅 / 查看棋盘 / 再来一局”；“查看棋盘”关闭面板后显示终局棋盘，右侧“再来一局 / 返回大厅”；一方点“再来一局”后另一方的面板关闭、回到“等待双方准备”；对方已离开时面板只有“返回大厅 / 查看棋盘”，点“返回大厅”回到 `/lobby`。
- 证据：`evidence/r3-ac9-01-red-win-1440.png`、`evidence/r3-ac9-02-black-lose-1440.png`、`evidence/r3-ac9-04-draw-result-1440.png`、`evidence/r3-ac9-06-stalemate-black-1440.png`、`evidence/r3-ac15-02-T1-timeout-red-1440.png`、`evidence/r3-lf012-01-view-board-after-close-1440.png`、`evidence/r3-lf012-02-after-rematch-other-side-1440.png`、`evidence/r3-ac021-05-opponent-left-result-1440.png`、`evidence/r3-xq-online-steps-part2.txt`

### AC10 德州 2～9 名真人联机、正常一手流程、牌型大者赢、相同平分 —— 达标

- 预期：盲注 5 / 10，单挑时庄家下小盲；每人两张底牌只有自己看得到；四轮下注；弃牌 / 过牌 / 跟注 / 加注 / 全下可用；摊牌大者赢底池，相同平分；全下筹码不等时按投入分主池、边池，多出部分退回。
- 第 1 手（两人，A 开房自动坐 1 号，B 经大厅加入、点“入座 5 号座”确认）：第 2 人入座后 52 ms 自动开始；1 号座庄家 + 小盲 5、5 号座大盲 10、底池 15；A 视图只有自己的 3c Qd（对方 `holeCards=null`），B 视图只有自己的 4c 5s，旁观者两人都是 null。大盲抢先过牌 → 409 `NOT_YOUR_TURN`；小盲翻牌前过牌 → 422 `cannot-check`。小盲在页面点“弃牌” → 大盲赢 15，余额 A 995、B 1,005。
- 第 3 手（造数牌序）：小盲页面点“跟注 5”，大盲点“过牌” → 翻牌 Kh 9s 4c，大盲先行动：过牌；小盲在“加注到”填 20 点“加注”；大盲页面按钮变为“弃牌 / 跟注 20 / 加注 / 全下 990”，点“跟注 20” → 转牌 3h、河牌 Jd 双方过牌 → 摊牌：As Ad“一对 A”赢 7c 2d“高牌 K”，底池 60（预期 10+10+20+20=60）；余额 +30 / −30（1,000 → 1,030，1,000 → 970），与预期一致。
- 平分（第 6 手，公共牌 Ts Js Qs Ks As）：双方“皇家同花顺”，底池 20 各得 10，余额不变。
- 三人全下（造数牌序，起始 995 / 1000 / 1005）：预期主池 995×3 = 2985 归“四条 A”，边池 (1000−995)×2 = 10 归“葫芦 7 带 A”，1005 一方多出的 5 退回；实际 `pots` 为 main 2985 / side 10 / refund 5，余额变化 +1,990 / −990 / −1,000，之和 0，与预期完全一致。
- 9 人在座见 AC2；所有座位都是注册的真人账号，房间中没有电脑玩家。
- 证据：`evidence/r3-pk1-steps.txt`、`evidence/r3-pk1-data.json`、`evidence/r3-lf013-03-hand1-A-1440.png`、`evidence/r3-lf014-02-facing-raise-1440.png`、`evidence/r3-lf016-01-single-winner-SB-1440.png`、`evidence/r3-lf016-03-split-A-1440.png`、`evidence/r3-pk3-sidepot-steps.txt`、`evidence/r3-lf016-sidepot-result.json`、`evidence/r3-lf016-07-sidepot-D-1440.png`

### AC11 新账号余额 1000 且与积分独立；入座带入 1000；全下以桌上筹码为上限；每手输赢计入余额 —— 达标

- 新账号 `/api/me`：`score 0, chipBalance 1000`（“我的”页两张卡分开显示）。入座弹窗“入座 5 号座，将带入 1000 筹码上桌。/ 你的账号筹码余额为 1,000…”，入座后桌上 1000（下大盲后 990）、余额仍 1000；开房者自动坐 1 号、桌上 1000。
- 全下上限：第 8 手小盲桌上 995，`allInAmount=995`、按钮“全下 995”，点后桌上 0；对手（大盲已下 10）跟注额 990。三人桌全下金额分别为 995 / 1000 / 1005，即各自桌上筹码。
- 每手结算到余额：每手后余额 = 原余额 + 本手输赢（1,000 → 1,030 +30、1,000 → 970 −30、1,000 → 0 −1,000、1,000 → 10 −990、995 → 2,985 +1,990），操作栏“本手你 ±N，账号筹码余额 原 → 新”与 `/api/me` 一致；德州输赢期间象棋积分始终 0（“我的”页、顶部栏）。
- 证据：`evidence/r3-pk1-steps.txt`、`evidence/r3-lf015-02-sit-dialog-1440.png`、`evidence/r3-ac11-01-allin-button-1440.png`、`evidence/r3-lf016-01-single-winner-SB-1440.png`、`evidence/r3-ac12-01-lost-all-1440.png`、`evidence/r3-pk3-sidepot-steps.txt`、`evidence/r3-lf018-06-negative-balance-me-after-leave-1440.png`

### AC12 余额为 0 或负数仍可入座带入 1000，余额可一直减为更低的负数 —— 达标

- 过程（X、Y 两人桌，造数牌序让 X 输）：X 余额 1000 → 995（第 1 手小盲弃牌）→ 第 2 手全下输光 995 → 余额 0，操作栏“本手你 −995，账号筹码余额 995 → 0。下一手自动带入 1000，余额不另扣” → 第 3 手开始桌上自动为 1000、余额仍 0 → 第 3 手小盲弃牌，余额 −5 → 第 4 手全下再输 995 → 余额 −1,000（“-5 → -1,000”）。X 离开牌桌后重新进入、点空座：入座弹窗“你的账号筹码余额为 -1,000。余额为 0 或负数也可以照常入座、照常带入 1000；输掉的筹码会继续从余额中扣除。”，确认后桌上 1000、余额仍 −1,000；之后一手中离开输掉已下的 10 → −1,010。全过程没有任何因余额不足的阻止。另一桌 B 余额 0 时下一手照样补到 1000 上桌。
- 证据：`evidence/r3-pk2-negative-steps.txt`、`evidence/r3-ac12-02-X-balance-zero-1440.png`、`evidence/r3-ac12-03-X-negative-1440.png`、`evidence/r3-ac12-04-sit-dialog-negative-1440.png`、`evidence/r3-ac12-01-lost-all-1440.png`、`evidence/r3-lf018-06-negative-balance-me-after-leave-1440.png`

### AC16 德州轮到的玩家超时或掉线时自动过牌 / 弃牌，牌局不卡住 —— 达标

- 依据意图假设 8：每次行动 30 秒。
- 能过牌（超时）：两人桌第 1 手小盲跟注后大盲不操作，`actDeadline` 距 29,997 ms；第 5 秒大盲页面“⏱ 25 秒”，小盲页面看到同一倒计时；30.1 秒后进入翻牌，大盲 `lastAction={type:check,auto:true}`，牌局记录“系统自动：… 超时，自动过牌”（橙色，区别于普通记录）。
- 不能过牌（掉线）：第 2 手两人页面都关闭（`connected=false`），面对大盲的小盲 `canCheck=false`；30.0 秒后“系统自动：… 超时，自动弃牌”，对手“赢得底池 15（其他人都已弃牌）”；再 4.9 秒后第 3 手自动开始，掉线座位显示“⚠ … 掉线中”。
- 证据：`evidence/r3-ac16-steps.txt`、`evidence/r3-ac16-state-after-autofold.json`、`evidence/r3-ac16-01-BB-turn-timer-1440.png`、`evidence/r3-ac16-02-SB-sees-timer-1440.png`、`evidence/r3-ac16-03-auto-check-log-1440.png`、`evidence/r3-ac16-04-auto-fold-log-1440.png`

### AC-022 盲注 5/10；至少 2 人自动开始；每手结束 5 秒后下一手；中途入座下一手参与且不补盲 —— 达标

- 一人在座时显示“等待其他玩家入座，至少 2 人入座自动开始”、页头“第 0 手”；第 2 人确认入座后 52 ms 内开始第 1 手（小盲 5、大盲 10）。第 1 手结束到第 2 手开始 4,973 ms（含轮询），第 2 手结束到第 3 手开始 4.9 秒（AC16），结果栏“5 秒后开始下一手”。
- F 在第 3 手进行中点“入座 8 号座”：弹窗注明“本手正在进行，你将从下一手开始参与，不需补盲注。”；入座后状态 `sitting-out-until-next-hand`、没有底牌、下注 0，座位显示“下一手开始参与”；第 4 手 F 为 `active`，按顺时针轮转正好轮到小盲位（庄 5 → 小盲 8 → 大盲 1），只下了正常的小盲 5，没有另外补盲。
- 证据：`evidence/r3-pk1-steps.txt`、`evidence/r3-lf013-01-waiting-A-1440.png`、`evidence/r3-lf015-03-sit-mid-hand-390.png`、`evidence/r3-ac022-01-F-sitting-out-390.png`、`evidence/r3-lf016-01-single-winner-SB-1440.png`、`evidence/r3-ac16-steps.txt`

### AC-023 德州一手中离座视为弃牌、已下注计入输赢；输光后下一手补到 1000、余额不另扣 —— 达标

- 手中离开：第 5 手 X 小盲跟注（已下 10）后点“离开牌桌” → 弹窗“离开牌桌？/ 你在本手中还没有弃牌。离开将视为本手弃牌，已下注的筹码计入本手输赢（结算到账号余额）。/ 留下 · 弃牌并离开”；点“留下”仍在座（`active`）；再点“弃牌并离开” → 回到 `/lobby`，余额 X −1,000 → −1,010（−10，即已下注筹码）、Y 3,000 → 3,010。手与手之间离开不弹窗、余额不变（−1,000 → −1,000）；F 手与手之间离开 990 → 990。
- 补码：B 第 8 手输光（余额 1,000 → 0，“下一手自动带入 1000，余额不另扣”），第 9 手开始桌上 1000、余额仍 0，记录“… 桌上筹码输光，自动带入 1000（余额不另扣）”；X 同样（AC12）。
- 证据：`evidence/r3-pk2-negative-steps.txt`、`evidence/r3-ac023-02-leave-mid-hand-dialog-1440.png`、`evidence/r3-ac023-03-after-X-left-Y-view-1440.png`、`evidence/r3-pk1-steps.txt`、`evidence/r3-ac12-01-lost-all-1440.png`、`evidence/r3-ac023-01-refill-1440.png`

### LF-013 德州牌桌布局与座位信息 —— 达标

- 看到：椭圆桌面、9 个座位环绕，中间公共牌与底池；页头“{房间名} · 德州扑克 / 无限注 · 盲注 5 / 10 · 每次行动限时 30 秒 · 第 N 手”与“离开牌桌”；每个座位显示玩家名、桌上筹码、本轮下注（“盲注 5”“跟注 5”及筹码圆片）、庄家 D / 小盲 / 大盲标记与状态文字（“掉线中”“下一手开始参与”“等待开局”、牌型），轮到者有进度条与倒计时；右侧“我的筹码”（桌上筹码、账号筹码余额）、“牌局记录”（“系统自动：…”橙色单独样式）、“本桌规则”。与原型 `poker.html` 对应。
- 标记可见性（16 字符用户名）：两人桌 A、B 两个视角在 1440 与 390 宽下，1 号座“D”“小盲”、5 号座“大盲”逐个检查都在视口内、不被裁剪、中心点命中标记本身；三人桌（三个 16 字符用户名）C、D（1440）与 E（390）三个视角，庄 / 小盲 / 大盲标记全部可见。名字过长时用户名以省略号截断，标记在名字下方单独一行。
- 390 宽：等待提示 y 350～381、“底池” y 391～420，不重叠；`scrollWidth=390`，无横向滚动。
- 证据：`evidence/r3-pk1-steps.txt`、`evidence/r3-pk1-data.json`、`evidence/r3-pk3-sidepot-steps.txt`、`evidence/r3-lf013-01-waiting-A-1440.png`、`evidence/r3-lf013-02-waiting-A-390.png`、`evidence/r3-lf013-03-hand1-A-1440.png`、`evidence/r3-lf013-04-hand1-B-1440.png`、`evidence/r3-lf013-05-hand1-A-390.png`、`evidence/r3-lf013-06-hand1-B-390.png`、`evidence/r3-lf013-07-3players-C-1440.png`、`evidence/r3-lf013-08-3players-E-390.png`、`evidence/r3-ac16-04-auto-fold-log-1440.png`

### LF-014 轮到自己时的操作栏 —— 达标

- 看到：小盲翻牌前“弃牌”“跟注 5”“加注到”滑块与数字框（默认 20）、“加注”、“全下 995”（N 为当前桌上筹码）、“⏱ 26 秒”；面对加注时“跟注 20”“全下 990”；能过牌时“过牌”（大盲）。与原型“轮到我”状态一致。390 宽操作栏换成两行，按钮都在视口内。
- 证据：`evidence/r3-lf014-01-my-turn-SB-1440.png`、`evidence/r3-lf014-02-facing-raise-1440.png`、`evidence/r3-ac11-01-allin-button-1440.png`、`evidence/r3-lf013-05-hand1-A-390.png`、`evidence/r3-ac16-01-BB-turn-timer-1440.png`

### LF-015 旁观入座、入座弹窗与离开弹窗 —— 达标

- 看到：不在座时操作栏“点击任意空座位入座，带入 1000 筹码”，空座显示“＋ 入座 N 号”，“我的筹码”中桌上筹码“未入座”；入座弹窗“入座 N 号座，将带入 1000 筹码上桌。”、当前余额与“余额为 0 或负数也可以照常入座、照常带入 1000…”，手中入座另注明“本手正在进行，你将从下一手开始参与，不需补盲注。”；手中离开弹窗“离开将视为本手弃牌，已下注的筹码计入本手输赢”，按钮“留下 / 弃牌并离开”。
- 证据：`evidence/r3-lf015-01-spectator-before-sit-1440.png`、`evidence/r3-lf015-02-sit-dialog-1440.png`、`evidence/r3-lf015-03-sit-mid-hand-390.png`、`evidence/r3-ac12-04-sit-dialog-negative-1440.png`、`evidence/r3-ac023-02-leave-mid-hand-dialog-1440.png`

### LF-016 一手结束时的结果显示 —— 达标

- 单一赢家：桌面“A 以「一对 A」赢得底池 60”，赢家座位绿色高亮，两名摊牌玩家显示“一对 A”“高牌 K”；操作栏“本手你 +30，账号筹码余额 1,000 → 1,030”/“本手你 −30，账号筹码余额 1,000 → 970”及“5 秒后开始下一手”，与 `/api/me` 一致。
- 真正平分：“平分底池：A 10（皇家同花顺）、B 10（皇家同花顺）”，“本手你 0，账号筹码余额 1,015 → 1,015”。
- 主池 + 边池 + 退回（三人全下）：三个视角（含 390）桌面都显示“主池 2,985：{E} 以「四条 A」赢得；边池1 10：{C} 以「葫芦 7 带 A」赢得；退回 {D} 未被跟注的 5”，页面没有“平分”字样；底池标签“底池 2,995（主池 2,985 · 边池1 10）”；赢家高亮只在两位赢家座位；余额与实际分配一致（AC10）。
- 输光：“本手你 −1,000，账号筹码余额 1,000 → 0。下一手自动带入 1000，余额不另扣”，桌面提示“你的桌上筹码已输光 · 下一手开始时自动补到 1000，可以继续玩”。
- 证据：`evidence/r3-lf016-01-single-winner-SB-1440.png`、`evidence/r3-lf016-02-single-winner-BB-1440.png`、`evidence/r3-lf016-03-split-A-1440.png`、`evidence/r3-lf016-04-split-B-390.png`、`evidence/r3-lf016-06-sidepot-C-1440.png`、`evidence/r3-lf016-07-sidepot-D-1440.png`、`evidence/r3-lf016-08-sidepot-E-390.png`、`evidence/r3-lf016-sidepot-result.json`、`evidence/r3-ac12-01-lost-all-1440.png`、`evidence/r3-pk1-steps.txt`

### LF-003 顶部栏 —— 达标

- 看到：“DeonGame 对战游戏大厅”、导航“大厅 / 排行榜 / 我的”、“象棋积分”与“德州筹码”数值（负数红色警示，如积分 −10 / −30、筹码 −1,000 / −1,010，颜色 rgb(192,57,43)）、头像 + 用户名的个人菜单（展开：用户名、积分与名次、余额、“我的信息 / 积分排行榜 / 退出登录”）；390 宽只显示头像，展开菜单相同，点“积分排行榜”进入 `/leaderboard`。
- 证据：`evidence/r3-lf003-01-user-menu-1440.png`、`evidence/r3-lf003-02-user-menu-390.png`、`evidence/r3-auth-steps-part2.txt`、`evidence/r3-lf006-01-negative-balance-lobby-1440.png`、`evidence/r3-ac15-02-T1-timeout-red-1440.png`、`evidence/r3-pk2-negative-steps.txt`

### LF-006 大厅右侧栏 —— 达标

- 看到：“我的信息”（用户名、排行榜第 N 名、象棋积分、德州筹码余额；余额为负时红色并注明“余额为 0 或负数也可以照常入座德州扑克。”）与“积分排行榜”前 5 名摘要、自己一行“（我）”和“全部 ›”入口。390 宽排到页面下方，内容完整。
- 证据：`evidence/r3-lf006-01-negative-balance-lobby-1440.png`、`evidence/r3-ac1-01-after-register-lobby-1440.png`、`evidence/r3-lf004-05-lobby-poker-390.png`、`evidence/r3-pk2-negative-steps.txt`

### LF-018 我的信息页 —— 达标

- 看到：头像、用户名、“退出登录”；两张并列卡片“象棋积分”（大号数字、“排行榜第 N 名 · 查看排行榜”、计分规则“赢 +10 · 输 −10 · 和棋 0；和电脑对局同样计分；积分可以为负。”）与“德州扑克筹码余额”（大号数字、“与象棋积分相互独立。每次入座带入 1000，每手输赢计入余额；余额为负也可以继续玩。”）；新号显示 0 与 1,000；余额为负时数字红色（−1,010，rgb(192,57,43)、34px），积分为负时同样（−10）。与原型 `profile.html` 正常 / 新注册账号 / 积分为负状态一致。390 宽两卡上下排列、无横向滚动。
- 证据：`evidence/r3-lf018-01-new-account-1440.png`、`evidence/r3-lf018-02-new-account-390.png`、`evidence/r3-ac9-05-me-page-1440.png`、`evidence/r3-lf018-04-negative-score-390.png`、`evidence/r3-lf018-06-negative-balance-me-after-leave-1440.png`、`evidence/r3-lf018-07-negative-me-390.png`、`evidence/r3-pk2-negative-steps.txt`

### AC14 排行榜按积分从高到低，对局结算后积分与名次变化 —— 达标

- 造数：经公开接口注册 105 名玩家，12 局联机对局（一方认输）得到 12 人 +10、12 人 −10；W 和电脑认输两次为 −20；P、Q 为 0。
- 接口：`top` 100 行按积分降序；名次 = 1 + 积分更高的人数（10 分的 12 人都是第 1 名，0 分并列第 13 名）；负分在后（W 第 116 名 −20）。页面表格 100 行与接口同序，列“名次 / 玩家 / 象棋积分”。
- 结算前后：P 结算前 `me` 第 13 名 0 分（页面截图）；P 与 Q 联机、Q 认输后，P 从结果面板“返回大厅”再点“排行榜”：页面上方“你刚赢了一局：积分 0 → 10，名次 第 13 名 → 第 1 名 ↑12”，P 在表格第一行“1 P（我）10”并高亮；接口 P 第 1 名 10 分、Q 第 103 名 −10 分。
- 证据：`evidence/r3-leaderboard-steps.txt`、`evidence/r3-leaderboard-data.json`、`evidence/r3-ac14-01-before-P-1440.png`、`evidence/r3-ac14-02-after-P-1440.png`

### AC-024 排行榜前 100 名、积分相同并列、自己的名次固定在底部 —— 达标

- 接口与页面：`top` 恰好 100 行（共 119 名以上玩家），并列名次正确（见 AC14）。
- 不在前 100 名（W 第 116 名）：1440×900、1366×768、390×844 三种窗口打开页面不滚动，“我的名次”行“116 W（我）· 未进入前 100 名 −20”完整在视口内（1440：y 823～871 / 900；1366：691～739 / 768；390：788～828 / 844），中心点命中该行；该行在列表滚动区之外；把列表滚到中部与末尾后位置不变、仍可见；表头滚动时固定。390 宽 `scrollWidth=390`。与原型 `leaderboard.html` 一致（列表滚动，“我的”一行在卡片底部）。
- 在前 100 名内（P 第 1 名）：列表中 P 所在行高亮（`aria-current=true`“1 P（我）10”），底部“我的名次”行同时显示“1 P（我）↑12 10”；390 宽打开即可见（y 788～828）。
- 证据：`evidence/r3-leaderboard-steps.txt`、`evidence/r3-leaderboard-data.json`、`evidence/r3-ac024-W-open-1440.png`、`evidence/r3-ac024-W-listmid-1440.png`、`evidence/r3-ac024-W-open-1366.png`、`evidence/r3-ac024-W-open-390.png`、`evidence/r3-ac024-W-listmid-390.png`、`evidence/r3-ac14-02-after-P-1440.png`、`evidence/r3-lf017-02-P-390.png`

### LF-017 排行榜页 —— 达标

- 看到：标题“积分排行榜 · 中国象棋（盲棋）”，说明“按象棋积分从高到低排列，每局结算后实时更新。显示前 100 名；积分相同名次并列。”；前三名领奖台（🥈🥇🥉，第一名居中突出）；表格列“名次 / 玩家 / 象棋积分”，表头固定；自己的行高亮，“我的名次”固定在列表卡片底部（AC-024）；刚结算后上方绿色提示“你刚赢了一局：积分 0 → 10，名次 第 13 名 → 第 1 名 ↑12”，名次变化带升降标记，“我的名次”行也带“↑12”。390 宽无横向滚动，领奖台三列、表格可读。与原型 `leaderboard.html` 正常 / 对局结算后两个状态逐项对应。
- 证据：`evidence/r3-lf017-01-after-settle-banner-1440.png`、`evidence/r3-lf017-02-P-390.png`、`evidence/r3-lf017-03-P-390-full.png`、`evidence/r3-ac024-W-open-1440.png`、`evidence/r3-ac024-W-listmid-390.png`、`evidence/r3-lf017-proto-after-game-1440.png`、`evidence/r3-leaderboard-steps.txt`

### AC-025 盖子身份、他人底牌在规定公开之前不能被任何玩家看到或获取 —— 达标

- 象棋：两名玩家页面在 3 局中收到的 83 帧 `room` 推送里共 1,888 个盖子条目，`type` 非 null 的 0 个，多余字段 0 个；每局开局快照盖子 `type` 全为 null；造数排列已知时（b2 实为马、b0 实为炮），翻开前快照、页面按钮名称（“b2 红方盖子（炮位）”）、选子提示都只出现位置类型；不合法走法的拒绝原因只依赖位置类型（b0 实为炮，按炮的直走仍以 `pattern` 被拒）。
- 德州：第 1 手翻牌前 A 只看到自己的底牌、B 只看到自己的底牌（对方 `holeCards=null`，页面显示牌背），旁观者 S 两人都是 null；扫描 A、B、S 三个页面共 185 帧推送：别人的底牌只在摊牌 / 一手结束阶段、属于仍争夺底池的玩家时出现（42 次，违规 0 次）；第 1、2 手以弃牌结束，任何人都没有收到对方底牌；旁观者在非摊牌阶段收到含底牌的帧 0 个。
- 接口：不在房间中的玩家读象棋 / 德州房间状态返回 403 `NOT_IN_ROOM`，未登录 401；房间列表只给房主用户名与积分，排行榜行只有名次、用户名、积分（SEC-005）。
- 证据：`evidence/r3-ac025-xiangqi-scan.json`、`evidence/r3-ac025-xiangqi-ws-frames.jsonl`、`evidence/r3-xq-misc-steps.txt`、`evidence/r3-xq-online-steps.txt`、`evidence/r3-pk1-data.json`、`evidence/r3-ac025-poker-ws-frames.jsonl`、`evidence/r3-pk1-steps.txt`、`evidence/r3-ac025-access.json`、`evidence/r3-ac025-access-steps.txt`、`evidence/r3-lf013-04-hand1-B-1440.png`

## 未申报的自定事项

未发现。本轮看到的行为都能在意图、规格（含 A-01～A-15）、编码计划接口契约或实现报告“实现中自定的事项”中找到出处（如“再来一局”一方点击后房间回到准备阶段、另一方结果面板关闭；只拿回退回部分的座位不标为赢家；“我的名次”在列表滚动区外）。

## 观察（不判达标与否）

- 排行榜 390 宽时，不在前 100 名的“我的名次”行中“· 未进入前 100 名”被省略号截断为“· 未…”；名次、用户名、积分完整可见。规格与原型没有规定这句说明在窄屏上的写法，属于没有出处的观感。（`evidence/r3-ac024-W-open-390.png`）
- 刚结算后打开排行榜，上方“你刚赢了一局…”提示把列表卡片往下推，1440×900 下“我的名次”行（y 880～928）有一部分在首屏之外，需要滚动页面约 30 px；已批准原型 `leaderboard.html` 在同样窗口中“我的”一行也在首屏之外（正常 y 908～955，结算后 966～1012），产品与原型一致，不判。（`evidence/r3-lf017-01-after-settle-banner-1440.png`、`evidence/r3-lf017-prototype-my-row-position.json`、`evidence/r3-lf017-proto-after-game-1440.png`）
- 已在象棋房间中又在大厅德州卡片开房时，提示条写“你正在「…的房间」中，同一时间只能在一个房间。回到对局”，没有像其他入口那样带“（中国象棋 · 盲棋）”；所在房间与“回到对局”都在，不影响使用。（`evidence/r3-lobby-steps.txt`）
- 一次自动化操作中，从大厅切到“我的”页后截图底部出现过“连接已断开，正在重新连接…”提示；随后专门复查（点“我的”后 0.3～8 秒）没有再出现，页面数据正常。记录为一次性现象。（`evidence/r3-lf018-01-new-account-1440.png`、`evidence/r3-auth-steps-part2.txt`）
- 390 宽德州牌桌上 16 字符用户名在座位上截断显示（自己座位因带“（我）”显示为“v…（我）”），完整名字在牌局记录与结果文字中。（`evidence/r3-lf013-05-hand1-A-390.png`）
- 象棋“认输”按钮点击即认输、不弹确认（规格只要求“离开房间”需要确认）。
- 测试过程说明：`r3-xq-online-steps.txt` 末尾的 `ERROR`（等待对方结果面板中的“再来一局”超时）来自我的脚本假设——一方点“再来一局”后房间即回到准备阶段，另一方的结果面板随之关闭（符合接口契约“联机：回到准备阶段”）；该步骤之后的同意和棋、再来一局、离开确认由 `r3-xq-online-steps-part2.txt` 用新账号重做。另外第一次执行的 AC15 脚本清理时我的造数请求带了多余的 `content-type`，删除测试账号返回 400，已改正脚本后全部删除（204），与产品无关。

## 冒烟的挑选与确认

- 本次端到端用例为一条命令 `npm ci --no-audit --no-fund && npm run test:e2e`（全量含 30～60 秒真实等待的限时用例，不适合整条作冒烟）。按编码计划第 11 节与实现报告“验收标准 → 测试”中的用例文件，挑选覆盖本次主路径、单独运行用时短的两条（与前两轮相同）：
  1. 账号注册登录：`npm ci --no-audit --no-fund && npx playwright test e2e/auth.spec.ts`
  2. 象棋盲棋联机对局主路径（开房、加入、准备、走棋同步、翻开）：`npm ci --no-audit --no-fund && npx playwright test e2e/xiangqi-online.spec.ts`
- 实现报告各节“冒烟用例更新”均为“无”（项目还没有冒烟集 `.ai-delivery/smoke/`），没有需要确认的更新或去掉的用例。

## 汇总

- 本轮在候选 `c6503f5` 上全量重验 43 项：意图验收标准 AC1～AC16（16 项）、规格补充验收标准 AC-017～AC-025（9 项）、观感检查点 LF-001～LF-018（18 项），全部达标。
- 本次修复（对局结束后开房者与对手同时离开象棋房间）专门验证：认输结算与两人同时离开并发重复 10 次，房间残留 0 次、积分只结算一次；对局中两人同时离开、结束后依次离开、删除账号时离开都不残留房间（AC-019）。
- 不达标 0 项，无法验证 0 项，未申报的自定事项 0 项。
- 测试数据：本轮注册的测试账号（前缀 `v3`）都已经造数入口 `DELETE /api/test/users/{username}` 删除，结束时排行榜与房间列表中都没有 `v3` 前缀的玩家或房间。

<!-- PROGRESS-START -->
## 进度

- 已验：全部 43 项判完（AC1～AC16、AC-017～AC-025、LF-001～LF-018 均达标），未申报事项、观察、冒烟、汇总已写，结果信封已提交
- 剩余：无
- 下一步：无
<!-- PROGRESS-END -->
