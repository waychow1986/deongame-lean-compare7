# DeonGame V1 编码计划

依据：意图第 3 版（AC1～AC16）、规格 `spec.md`（FR / SEC / LF / A-xx、AC-017～AC-025）、已批准原型 `prototype/`（提交 1076057）、项目宪章。项目没有 `system-current.md`，仓库中除交付文档外没有任何代码，本计划全部为新建。

本计划同时写出（属于编码计划、已随本步骤提交）：

- `docs/dependencies.json`：依赖声明（`game-db`，PostgreSQL）与应用机密 `TEST_HOOKS_TOKEN_SHA256`。
- `deploy/probes/game-db.sh`：`game-db` 的探测脚本。
- `docs/deployment.json`：部署声明（服务 `web`）、测试身份 `E2E_HOOKS_TOKEN`、错误日志识别规则。
- `.ai-delivery/features/001-v1/runtime/deployment.json`：开发者命令。

实现中改动以上四个文件属于实质变化，按平台规则以 `replan` 结束。

## 1. 总体做法与理由

| 决定 | 做法 | 指回 | 理由 |
|---|---|---|---|
| 形态 | **一个服务 `web`**（Node.js 22 + TypeScript）：同一进程提供网页静态文件、REST 接口 `/api/*`、实时推送 WebSocket `/api/ws` | 意图假设 1（网页）；宪章“最简单架构” | 两个游戏都是“服务端权威 + 推送局面”，单进程最简单；没有需要拆分的独立扩展需求 |
| 房间与对局 | **只在进程内存中**（单实例），每个房间的状态变化在 Node 单线程中顺序执行 | FR-010～FR-072 | 不需要跨实例同步；对局结束才写库。代价见风险 R-1 |
| 持久数据 | PostgreSQL（依赖 `game-db`）：账号、会话、象棋结算记录、德州每手结算记录 | spec“账号数据长期保存”；FR-052、FR-065 | 账号与积分 / 余额必须长期保存；部署声明中服务没有持久卷，需要外部数据库 |
| 实时 | 一条 WebSocket `/api/ws`：客户端订阅“大厅”或“房间”频道，服务端在每次变化后推送该频道的完整快照；操作走 REST | AC3、FR-010、FR-031、FR-072 | REST 操作有明确的请求 / 响应 / 错误码，便于测试；推送只负责“不手动刷新即显示” |
| 掉线判定 | 玩家在某房间“在线”= 至少一条订阅该房间的 WebSocket 连接；服务端每 15 秒 ping，30 秒无 pong 视为断开 | FR-054、FR-069、A-07 | 关闭页面、断网都会表现为连接断开 |
| 隐藏信息 | 盖子身份与底牌只存在服务端；快照按观看者裁剪后发送；规则计算只用公开信息 | SEC-001、FR-022、FR-041、AC-025 | 前端不持有任何隐藏信息，从根本上无法泄露 |
| 规则引擎 | 象棋盲棋规则、电脑对手、德州牌局与牌型比较都只在服务端（纯函数模块，单元测试覆盖）；前端不实现规则，合法落点由快照 `legalMoves` 给出 | FR-023～FR-027、FR-063 | 只写一份规则，避免前后端不一致 |
| 前端 | React + Vite + React Router，单页应用；样式由原型 `style.css` 改写 | LF-001～LF-018 | 页面多、状态多（等待 / 准备 / 对局 / 结果 / 掉线 / 弹窗），组件化最省事 |
| 登录状态 | 随机会话令牌放在 HttpOnly Cookie `sid`（SameSite=Lax；HTTPS 下 Secure），库中只存令牌的 SHA-256；有效期 30 天 | FR-004、FR-005、A-15 | 服务重启后仍保持登录；不需要签名密钥 |
| 密码 | Node 内置 `crypto.scrypt`（N=16384, r=8, p=1, 16 字节盐），存 `scrypt$N$r$p$salt$hash` | SEC-003 | 不引入原生依赖 |
| 随机 | 洗牌、打乱盖子、随机红黑与首手庄家一律用 `crypto.randomInt` 做 Fisher–Yates | AC5、FR-021、A-09 | 公平且不可预测 |

不做：管理后台、找回密码、第三方登录、App、长将判负、掉线踢座（spec 范围外）。

## 2. 拆分建议

改动是一个完整的新产品（账号与大厅、象棋盲棋联机与电脑、德州扑克、排行榜），实现量大。**建议保持一个交付**，按第 4 节的里程碑顺序实现并逐条提交（实现会话可凭实现报告“进度”跨会话续做）。若技术负责人希望缩短单次交付周期，可拆为两个先后交付：

| 交付 | 范围 | 验收标准 |
|---|---|---|
| A（先） | 账号、大厅与房间（只开放象棋）、象棋盲棋联机与电脑、积分、限时掉线、排行榜、我的信息 | AC1～AC9、AC13～AC15、AC-017～AC-021、AC-024、AC-025（象棋部分） |
| B（后） | 德州扑克牌桌与筹码余额、大厅德州卡片 | AC2（德州部分）、AC10～AC12、AC16、AC-022、AC-023、AC-025（底牌部分） |

拆分时 B 沿用本计划第 5～7 节中德州的数据模型与接口契约，不需重新设计。

## 3. 仓库结构（全部新建）

```
package.json                 # 单一 npm 包；scripts 见第 10 节
package-lock.json
tsconfig.json                # 前端（web/）
tsconfig.server.json         # 服务端（server/）→ dist/server
vite.config.ts               # web/ → dist/web；开发时把 /api 代理到 8080
vitest.config.ts             # projects：unit（server/test/unit）、integration（server/test/integration）
playwright.config.ts         # e2e/
eslint.config.js
Dockerfile
.dockerignore
.gitignore
server/src/
  main.ts                    # 读配置、迁移、启动、优雅退出
  config.ts                  # 只从环境变量读取（见第 9 节）
  app.ts                     # createApp({ db, schema, testHooksSha256, clock })：Fastify 实例
  log.ts                     # pino：level 以文字输出（"level":"error"），脱敏 cookie / authorization / password 字段
  db/pool.ts, db/migrate.ts, db/migrations/001_init.sql
  auth/{password.ts, sessions.ts, routes.ts, validate.ts}
  users/{repo.ts, routes.ts}               # /api/me、/api/leaderboard
  lobby/{rooms.ts, routes.ts}              # 房间注册表、用户→房间映射（FR-014）
  realtime/hub.ts                          # /api/ws：认证、订阅、在线状态、推送
  xiangqi/{board.ts, rules.ts, setup.ts, ai.ts, room.ts, view.ts, settle.ts}
  poker/{cards.ts, evaluator.ts, hand.ts, table.ts, view.ts, settle.ts}
  testhooks/routes.ts                      # /api/test/*（只在配置了摘要时注册）
  errors.ts                                # ApiError(code, status, message, details)
server/test/unit/*.test.ts
server/test/integration/*.test.ts
web/index.html
web/src/
  main.tsx, App.tsx, api.ts, ws.ts, auth.tsx
  components/{TopBar.tsx, Dialog.tsx, Banner.tsx, Countdown.tsx, Card.tsx, Piece.tsx}
  pages/{LoginPage.tsx, LobbyPage.tsx, XiangqiPage.tsx, PokerPage.tsx, LeaderboardPage.tsx, ProfilePage.tsx}
  styles.css
e2e/
  helpers.ts                 # 环境变量、API 造数、注册 / 清理、两名玩家的浏览器上下文
  *.spec.ts                  # 见第 11 节
docs/dependencies.json, docs/deployment.json, deploy/probes/game-db.sh   # 本步骤已写出
```

主要依赖库（实现时取当时的稳定版，`@playwright/test` 必须精确锁定 **1.65.1**，见第 13 节实验 E-1）：`fastify`、`@fastify/websocket`、`@fastify/static`、`@fastify/cookie`、`pg`；前端 `react`、`react-dom`、`react-router`；开发 `typescript`、`vite`、`@vitejs/plugin-react`、`vitest`、`@playwright/test@1.65.1`、`eslint`、`typescript-eslint`、`tsx`、`ws`（集成测试中的 WebSocket 客户端，需要带 Cookie 头）。

## 4. 实现顺序（里程碑；每个里程碑先写测试再实现，按验收标准逐条提交）

| # | 内容 | 主要文件 | 完成时可证明 |
|---|---|---|---|
| M0 | 脚手架：package.json 与各配置、Dockerfile、`config.ts`、`log.ts`、`db/*` 与迁移、`/healthz`、空白前端外壳；四类开发者命令都能运行 | 根目录配置、`server/src/{main,config,app,log}.ts`、`db/*` | `npm run lint/build/test:unit/test:integration` 全部通过；镜像以 UID 10001 运行 |
| M1 | 账号：注册 / 登录 / 退出 / 会话 / `/api/me`；登录页、注册页、顶部栏、未登录跳转、我的信息页 | `auth/*`、`users/*`、`LoginPage`、`TopBar`、`ProfilePage` | AC1、AC-017、FR-005、FR-090、SEC-003/004 |
| M2 | 大厅与房间：房间注册表、开房 / 加入 / 离开、满员与“已在房间”拒绝、WebSocket 中枢与大厅推送；大厅页（象棋与德州卡片、房间列表、开房弹窗、提示条、右侧栏） | `lobby/*`、`realtime/hub.ts`、`LobbyPage` | AC2、AC-018、FR-010～FR-016 |
| M3 | 盲棋规则引擎：开局打乱、按位置类型的首步、翻开、相仕不受河界与九宫限制、将军 / 对脸 / 将死 / 困毙 | `xiangqi/{board,rules,setup}.ts` 单元测试先行 | AC5～AC8、AC13 的规则层 |
| M4 | 象棋联机房间：准备、随机红黑、走棋、推送、提和、认输、离开、结果、再来一局；结算写库；象棋页面 | `xiangqi/{room,view,settle}.ts`、`XiangqiPage` | AC3、AC5～AC9、AC13、AC-019、AC-021、AC-025（盖子） |
| M5 | 限时与掉线：步时 60 秒、掉线 60 秒、提和 30 秒 | `xiangqi/room.ts`、`realtime/hub.ts` | AC15 |
| M6 | 电脑对手与和电脑对局 | `xiangqi/ai.ts`、`lobby/routes.ts` | AC4、AC-020 |
| M7 | 排行榜页与大厅摘要 | `users/repo.ts`、`LeaderboardPage` | AC14、AC-024 |
| M8 | 德州牌局引擎：发牌、盲注、四轮下注、边池、牌型比较与平分 | `poker/{cards,evaluator,hand}.ts` 单元测试先行 | AC10 的规则层 |
| M9 | 德州牌桌：入座带入 1000、自动开局与间隔、每手结算到余额、补码、离开即弃牌、30 秒自动过牌 / 弃牌；德州页面 | `poker/{table,view,settle}.ts`、`PokerPage` | AC10～AC12、AC16、AC-022、AC-023、AC-025（底牌） |
| M10 | 造数入口与端到端用例全集；对照原型逐页截图核对 LF-001～LF-018 | `testhooks/routes.ts`、`e2e/*` | 第 11 节全部用例在本地通过 |

造数入口（M10）的服务端部分在 M4、M9 需要时先行实现，用例随各里程碑一起写。

## 5. 数据模型

### 5.1 数据库（`server/src/db/migrations/001_init.sql`，启动时在 `pg_advisory_lock` 下按序执行，已执行的记入 `schema_migrations`）

```sql
CREATE TABLE schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE users (
  id            bigserial PRIMARY KEY,
  username      text   NOT NULL UNIQUE,          -- 原样比较，大小写不同视为不同（A-01）
  password_hash text   NOT NULL,                 -- scrypt$N$r$p$salt$hash（base64）
  score         integer NOT NULL DEFAULT 0,      -- 象棋积分，可为负，无下限（FR-050）
  chip_balance  bigint  NOT NULL DEFAULT 1000,   -- 德州账号筹码余额，可为负，无下限（FR-067）
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX users_score_idx ON users (score DESC, id);

CREATE TABLE sessions (
  token_sha256 bytea PRIMARY KEY,                -- 只存令牌摘要
  user_id      bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz NOT NULL
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

CREATE TABLE xiangqi_games (                     -- 每局一行；主键保证积分只结算一次（FR-052）
  game_id      uuid PRIMARY KEY,
  mode         text NOT NULL CHECK (mode IN ('online','computer')),
  red_user_id  bigint REFERENCES users(id) ON DELETE SET NULL,   -- NULL = 电脑
  black_user_id bigint REFERENCES users(id) ON DELETE SET NULL,
  winner       text CHECK (winner IN ('red','black')),           -- NULL = 和棋
  reason       text NOT NULL CHECK (reason IN ('checkmate','stalemate','resign','timeout','disconnect','draw-agreed')),
  move_count   integer NOT NULL,
  ended_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE poker_hand_results (                -- 每手每名参与者一行；主键保证每手只结算一次（FR-065）
  hand_id      uuid   NOT NULL,
  user_id      bigint NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  delta        bigint NOT NULL,                  -- 本手赢得 − 本手投入；同一 hand_id 之和为 0
  balance_after bigint NOT NULL,
  ended_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (hand_id, user_id)
);
```

结算在一个事务中完成：象棋 `INSERT INTO xiangqi_games … ON CONFLICT DO NOTHING`，插入成功才 `UPDATE users SET score = score ± 10 … RETURNING score`；德州先插 `poker_hand_results` 再 `UPDATE users SET chip_balance = chip_balance + delta`。积分与余额只有这两处写入（SEC-002）。结算失败时记 `level=error`、`event=settlement_failed` 的日志（不含客户内容），房间照常继续，不重试写库。

排行榜名次为“并列名次”（1、2、2、4）：`RANK() OVER (ORDER BY score DESC)`；自己的名次为 `1 + count(*) WHERE score > 我的积分`。包含全部注册玩家（A-13）。

### 5.2 内存中的房间（`lobby/rooms.ts`）

- `Room { id(10 位 base62), game: 'xiangqi'|'poker', kind: 'online'|'computer', name, hostUserId, createdAt, members: Set<userId> }`，具体游戏状态见下；`userRoom: Map<userId, roomId>` 保证一人一房（FR-014、A-12）。
- 象棋房间：`status: 'waiting'|'ready'|'playing'|'ended'`；`players[2]`（userId 或电脑、ready、color、connected、disconnectDeadline）；`game`（棋盘、回合、步时截止、提和、走棋记录、被吃列表、结果）；`drawOffersLeft {red:3, black:3}`。
- 棋盘：10×9，坐标用 ICCS（列 `a`～`i` 自红方左手起，行 `0`～`9` 自红方底线起）。棋子 `{ color, actual: PieceType, covered: boolean, positionType?: PieceType }`；`PieceType = 'king'|'advisor'|'elephant'|'horse'|'rook'|'cannon'|'pawn'`。盖着的棋子只会在开局原位，`positionType` 由原位决定。
- 德州房间：`seats[9]`（userId、stack、status、connected、joinedDuringHand）、`dealerSeat`、`handNo`、`hand`（牌堆、底牌、公共牌、各人本轮 / 本手投入、轮到者、截止、最小加注额、记录）、`nextHandAt`、`lastResult`。
- 测试造数队列：`pendingLayouts: Map<userId, Layout>`、`pendingDecks: Map<roomId, Card[]>`（只在启用造数入口时写入）。

## 6. 接口契约

所有接口在 `/api` 下，请求与响应为 JSON（`content-type: application/json`，非 JSON 的写请求返回 415），时间为毫秒时间戳。除 `/api/auth/register`、`/api/auth/login` 外都要求登录（Cookie `sid`），未登录返回 401 `UNAUTHENTICATED`。错误响应统一为：

```json
{ "error": { "code": "ROOM_FULL", "message": "该房间刚刚满员，无法加入", "details": {} } }
```

`message` 是给玩家看的中文提示，前端直接显示。接口契约以本节为准；实现时在 `server/src/contract.ts` 中以 TypeScript 类型写出同一份定义，前端与测试从那里引用。

### 6.1 错误码

| code | HTTP | 场景 | message |
|---|---|---|---|
| `VALIDATION_FAILED` | 400 | 注册格式不符、确认密码不一致、请求体不合法 | 按字段，`details.fields` 为 `{username?, password?, confirmPassword?}` 的提示文字 |
| `USERNAME_TAKEN` | 409 | 用户名已注册（FR-002） | 该用户名已被注册（同时放在 `details.fields.username`） |
| `INVALID_CREDENTIALS` | 401 | 用户名不存在或密码错误（FR-004） | 用户名或密码错误 |
| `UNAUTHENTICATED` | 401 | 未登录或会话过期 | 请先登录 |
| `ALREADY_IN_ROOM` | 409 | 已在房间中又开房 / 加入 / 和电脑（FR-014） | 你正在「{房间名}」（{游戏}）中，同一时间只能在一个房间；`details.currentRoom` |
| `ROOM_NOT_FOUND` | 404 | 房间不存在或已解散 | 房间不存在或已解散 |
| `ROOM_FULL` | 409 | 满员或象棋已开局（FR-013） | 该房间刚刚满员，无法加入 |
| `NOT_IN_ROOM` | 403 | 对不在其中的房间操作 | 你不在这个房间中 |
| `INVALID_STATE` | 409 | 当前阶段不允许该操作（如未开局时走棋、结束后提和） | 按场景 |
| `NOT_YOUR_TURN` | 409 | 不轮到自己（FR-032、SEC-002） | 还没轮到你 |
| `ILLEGAL_MOVE` | 422 | 走法不合法（FR-023、FR-027），`details.reason` 见 6.4 | 不能这样走：{原因} |
| `DRAW_LIMIT` | 409 | 本局提和已用完 3 次（FR-034） | 本局提和次数已用完 |
| `NOT_ALLOWED_VS_COMPUTER` | 409 | 和电脑对局中提和（FR-042） | 和电脑对局不能提和 |
| `SEAT_TAKEN` | 409 | 入座的座位已有人 | 这个座位已经有人了 |
| `ALREADY_SEATED` | 409 | 已在座又入座 | 你已经在座位上了 |
| `ILLEGAL_ACTION` | 422 | 德州当前不可用的操作或金额（`details.reason`） | 按场景 |
| `TEST_HOOKS_DISABLED` | 404 | 造数入口未启用或令牌不对（与不存在的路径不可区分） | Not Found |

### 6.2 账号与玩家

| 方法与路径 | 请求 | 成功响应 | 错误 |
|---|---|---|---|
| `POST /api/auth/register` | `{username, password, confirmPassword}`：用户名 2～16 个字符，匹配 `^[\p{Script=Han}A-Za-z0-9_]+$`（按 Unicode 字符计数）；密码 6～20 个字符；两次密码一致（FR-001） | 201 `Me`，同时 `Set-Cookie: sid`（注册即登录，FR-003） | `VALIDATION_FAILED`、`USERNAME_TAKEN` |
| `POST /api/auth/login` | `{username, password}` | 200 `Me` + `Set-Cookie: sid` | `INVALID_CREDENTIALS`（不区分哪一项错） |
| `POST /api/auth/logout` | 无 | 204，删除会话并清除 Cookie | — |
| `GET /api/me` | — | 200 `Me` | `UNAUTHENTICATED` |
| `GET /api/leaderboard` | — | 200 `{ top: LeaderRow[] (≤100), me: LeaderRow }` | — |

```ts
type Me = { id: number; username: string; score: number; chipBalance: number; rank: number;
            currentRoom: { id: string; game: 'xiangqi'|'poker'; kind: 'online'|'computer'; name: string } | null };
type LeaderRow = { rank: number; username: string; score: number };   // 按 score 降序、并列同名次
```

### 6.3 大厅与房间

| 方法与路径 | 请求 | 成功响应 | 错误 |
|---|---|---|---|
| `GET /api/rooms?game=xiangqi\|poker` | — | 200 `{ rooms: RoomSummary[] }`，按 `createdAt` 降序（FR-010），不含和电脑对局 | `VALIDATION_FAILED` |
| `POST /api/rooms` | `{ game: 'xiangqi'\|'poker' }` | 201 `RoomSummary`；德州房间开房者自动坐 1 号座并带入 1000（FR-011） | `ALREADY_IN_ROOM` |
| `POST /api/rooms/{roomId}/join` | 无 | 200 `RoomSummary`（象棋：成为第二名玩家；德州：进入牌桌旁观，需再入座） | `ROOM_NOT_FOUND`、`ROOM_FULL`、`ALREADY_IN_ROOM` |
| `POST /api/computer-games` | 无 | 201 `RoomSummary`（`kind:'computer'`），立即开局、随机红黑（FR-040、FR-042） | `ALREADY_IN_ROOM` |
| `POST /api/rooms/{roomId}/leave` | 无 | 204。语义：象棋对局中 = 认输后离开（FR-033、A-05）；象棋等待中开房者离开 = 解散（FR-015、A-02）；德州手中 = 本手弃牌后离开（FR-070）；最后一人离开德州房间 = 关闭 | `NOT_IN_ROOM` |
| `GET /api/rooms/{roomId}/state` | — | 200 `XiangqiView` 或 `PokerView`（与推送相同，按观看者裁剪） | `ROOM_NOT_FOUND`、`NOT_IN_ROOM` |

```ts
type RoomSummary = { id: string; game: 'xiangqi'|'poker'; kind: 'online'|'computer'; name: string;   // name = "{开房者}的房间"
  host: { username: string; score: number }; players: number; capacity: 2|9;   // 德州 players = 在座人数（A-12）
  status: RoomStatus; joinable: boolean; createdAt: number };
type RoomStatus = 'waiting'          // 象棋：等待对手
                | 'ready'            // 象棋：两人已到、准备中（不可加入）
                | 'playing'          // 象棋：对局中（不可加入）
                | 'ended'            // 象棋：本局已结束（不可加入）
                | 'poker-waiting'    // 德州：等待开局（不足 2 人在座）
                | 'poker-playing'    // 德州：进行中 · 下一手可加入
                | 'full';            // 已满（象棋 2 人；德州 9 人在座）
```

当一方离开已结束的象棋房间时，留下的玩家成为房主，房间回到 `waiting`（A-03）。

大厅状态标签（LF-005）：`waiting`→“等待对手”，`ready`/`ended`→“已满”，`playing`→“对局中”，`poker-waiting`→“等待开局”，`poker-playing`→“进行中 · 下一手可加入”，`full`→“已满”。`joinable=false` 的行灰显、按钮为“已满”。

### 6.4 象棋房间操作（只对 `game=xiangqi` 的房间；坐标为 ICCS 字符串，如 `"b0"`）

| 方法与路径 | 请求 | 成功 | 错误 |
|---|---|---|---|
| `POST /api/rooms/{id}/xiangqi/ready` | 无 | 204；两人都准备时开局，随机红黑，红先（FR-030） | `INVALID_STATE` |
| `POST /api/rooms/{id}/xiangqi/move` | `{ from: "b2", to: "b9" }` | 200 `XiangqiView` | `NOT_YOUR_TURN`、`ILLEGAL_MOVE`、`INVALID_STATE` |
| `POST /api/rooms/{id}/xiangqi/resign` | 无 | 204（FR-033） | `INVALID_STATE` |
| `POST /api/rooms/{id}/xiangqi/draw-offer` | 无 | 204；对方 30 秒内回应，超时视为拒绝（FR-034） | `DRAW_LIMIT`、`NOT_ALLOWED_VS_COMPUTER`、`INVALID_STATE`（已有待回应的提和） |
| `POST /api/rooms/{id}/xiangqi/draw-response` | `{ accept: boolean }` | 204 | `INVALID_STATE`（没有待回应的提和或是自己提的） |
| `POST /api/rooms/{id}/xiangqi/rematch` | 无 | 204；联机：回到准备阶段（双方重新准备）；和电脑：立即开新局（A-03） | `INVALID_STATE` |

`ILLEGAL_MOVE.details.reason`：`not-own-piece`（不是自己的棋子）、`no-piece`、`pattern`（不符合该棋子 / 位置类型的走法，含蹩马腿、塞象眼、炮需隔子）、`blocked`（路线被挡）、`self-check`（走后己方被将）、`kings-facing`（将帅对脸）、`own-piece-at-target`。前端提示为“不能这样走：{中文原因}”（LF-008）。

```ts
type XiangqiView = {
  roomId: string; game: 'xiangqi'; kind: 'online'|'computer'; name: string; version: number; serverNow: number;
  status: 'waiting'|'ready'|'playing'|'ended';
  me: { color: 'red'|'black'|null; drawOffersLeft: number };
  players: Array<{ username: string; isComputer: boolean; score: number|null; color: 'red'|'black'|null;
                   ready: boolean; connected: boolean; disconnectDeadline: number|null }>;
  board: Array<{ at: string; color: 'red'|'black'; covered: boolean;
                 type: PieceType|null;            // 盖着时恒为 null（SEC-001）
                 positionType: PieceType|null }>; // 盖着时为位置类型，否则 null
  turn: 'red'|'black'|null; turnDeadline: number|null; inCheck: 'red'|'black'|null;
  legalMoves: Array<{ from: string; to: string }>;  // 只在轮到观看者时非空；电脑与对方看到 []
  captured: { red: CapturedPiece[]; black: CapturedPiece[] };   // red = 被吃掉的红方棋子
  moves: Array<{ n: number; color: 'red'|'black'; from: string; to: string; piece: PieceType; // 移动时依据的类型（盖子为位置类型）
                 revealed: PieceType|null; captured: CapturedPiece|null }>;
  drawOffer: { from: 'red'|'black'; deadline: number } | null;
  lastDrawRejectedBy: 'red'|'black'|null;
  result: null | { winner: 'red'|'black'|null; reason: 'checkmate'|'stalemate'|'resign'|'timeout'|'disconnect'|'draw-agreed';
                   scoreChanges: Array<{ username: string; before: number; after: number }> };
};
type CapturedPiece = { type: PieceType; wasCovered: boolean };   // 被吃的盖子也公开身份（FR-026）
```

### 6.5 德州房间操作（只对 `game=poker` 的房间）

| 方法与路径 | 请求 | 成功 | 错误 |
|---|---|---|---|
| `POST /api/rooms/{id}/poker/sit` | `{ seat: 1..9 }` | 200 `PokerView`；桌上筹码 1000，余额不变、余额为 0 或负数也允许（FR-060、FR-067、FR-071）；手中入座下一手参与、不补盲（FR-062） | `SEAT_TAKEN`、`ALREADY_SEATED`、`ROOM_FULL` |
| `POST /api/rooms/{id}/poker/action` | `{ type: 'fold'|'check'|'call'|'raise'|'allin', amount?: number }`；`raise` 的 `amount` 为“加注到”的本轮总额 | 200 `PokerView` | `NOT_YOUR_TURN`、`ILLEGAL_ACTION`（`details.reason`：`cannot-check`、`nothing-to-call`、`raise-too-small`、`raise-exceeds-stack`、`betting-closed`） |

离开牌桌用 `POST /api/rooms/{id}/leave`（6.3）。规则（FR-061～FR-070、A-08～A-11）：无限注，小盲 5 / 大盲 10；首手庄家随机，之后顺时针轮转；单挑时庄家下小盲；最小加注额 = 本轮上一次完整加注的增量（至少大盲）；不足最小加注额的全下不重新开放加注；按投入分层设边池；摊牌自动亮牌；平分的零头给庄家左手边起第一位赢家；桌上筹码不足盲注时按全下下盲；只有桌上筹码为 0 时下一手开始前补到 1000，余额不变；至少 2 名可参与者才开局；每手结束 5 秒后开下一手。

```ts
type Card = string;   // 点数 2-9TJQKA + 花色 shdc，如 "As"、"Td"
type PokerView = {
  roomId: string; game: 'poker'; name: string; version: number; serverNow: number;
  smallBlind: 5; bigBlind: 10; actionSeconds: 30; handNo: number;
  stage: 'waiting'|'preflop'|'flop'|'turn'|'river'|'showdown'|'between-hands';
  seats: Array<{ seat: number; username: string|null; stack: number; bet: number;   // bet = 本轮已下
                 status: 'empty'|'sitting-out-until-next-hand'|'active'|'folded'|'all-in'|'waiting';
                 connected: boolean; isDealer: boolean; isSmallBlind: boolean; isBigBlind: boolean;
                 holeCards: [Card, Card] | null;   // 只有本人，或摊牌时仍争夺底池者才非空（SEC-001）
                 handName: string|null;            // 摊牌时的牌型中文名，如“两对 A、K”
                 lastAction: { type: 'fold'|'check'|'call'|'raise'|'allin'|'blind'; amount: number; auto: boolean } | null }>;
  board: Card[]; pots: Array<{ amount: number; eligibleSeats: number[] }>; totalPot: number;
  toActSeat: number|null; actDeadline: number|null;
  me: { seat: number|null; stack: number|null; chipBalance: number;
        options: null | { canCheck: boolean; callAmount: number; minRaiseTo: number; maxRaiseTo: number; allInAmount: number } };
  log: Array<{ at: number; handNo: number; kind: 'action'|'auto-check'|'auto-fold'|'blind'|'stage'|'win'|'refill'|'join'|'leave';
               seat: number|null; username: string|null; amount: number|null; text: string }>;   // 最近 50 条
  lastResult: null | { handNo: number;
    winners: Array<{ seat: number; username: string; amount: number; handName: string|null }>;
    pots: Array<{ kind: 'main'|'side'|'refund'; amount: number;   // 实现中只增的展示字段：逐个底池的归属，refund = 无人跟注而退回
                  winners: Array<{ seat: number; username: string; amount: number; handName: string|null }> }>;
    myDelta: number|null; balanceBefore: number|null; balanceAfter: number|null;
    refillNextHand: boolean;   // 我的桌上筹码为 0，下一手自动补到 1000
    nextHandAt: number|null };
};
```

### 6.6 实时推送 `GET /api/ws`（WebSocket）

- 握手：携带 Cookie `sid` 认证；校验 `Origin` 与 `Host` 同源，否则拒绝（防跨站 WebSocket）。未登录关闭码 4401。
- 客户端 → 服务端：`{ "type": "subscribe", "channel": "lobby", "game": "xiangqi"|"poker" }` 或 `{ "type": "subscribe", "channel": "room", "roomId": "…" }`（每条连接同时只订阅一个频道，新订阅替换旧的）。
- 服务端 → 客户端：`{ "type": "lobby", "game": …, "rooms": RoomSummary[] }`；`{ "type": "room", "state": XiangqiView|PokerView }`；`{ "type": "me", "me": Me }`（结算后推给相关玩家，顶部栏随之更新）；`{ "type": "room-closed", "roomId", "reason": "dissolved"|"closed" }`（A-02 提示）。
- 每次房间状态变化后向该房间每个订阅者推送按其身份裁剪的快照；大厅列表变化后推送给订阅该游戏的连接。
- 在线状态：用户订阅了自己所在房间的连接数从 1 变 0 即“掉线”，开始 60 秒（象棋）计时；重新订阅即“回来”。德州掉线只影响 `connected` 显示，行动仍按 30 秒计时（FR-069、A-08）。
- 前端断线后 1 秒、2 秒、5 秒…（最多 5 秒）重连，重连后重新订阅并以收到的快照为准。

### 6.7 测试环境造数入口 `/api/test/*`（只在配置了 `AIDH_SECRET_TEST_HOOKS_TOKEN_SHA256` 时注册）

请求头 `X-Test-Hooks-Token: <令牌>`，服务端比较 `sha256(令牌)` 与配置的摘要（恒定时间比较）；未配置或不符一律 404 `TEST_HOOKS_DISABLED`。不需要登录 Cookie。理由：AC8（翻开的相 / 仕过河）与 AC10 的“牌型相同时平分”依赖随机出现的罕见局面，测试需要指定排列；公开接口没有删除账号，测试需要清理自己注册的账号（宪章“可独立执行的验收场景”、candidate.md“自造自清数据”）。生产环境不提供该机密，入口不存在。

| 方法与路径 | 请求 | 效果 |
|---|---|---|
| `POST /api/test/xiangqi/next-layout` | `{ username, red: PieceType[15], black: PieceType[15] }`：按位置顺序 `a0,b0,c0,d0,f0,g0,h0,i0,b2,h2,a3,c3,e3,g3,i3`（黑方为镜像 `a9,b9,c9,d9,f9,g9,h9,i9,b7,h7,a6,c6,e6,g6,i6`）给出每个盖子的真实身份；每方必须恰好是 2 车 2 马 2 相 2 仕 2 炮 5 兵 | 该玩家下一次开局（联机或和电脑）使用此排列，用一次即失效；204 |
| `POST /api/test/poker/next-deck` | `{ roomId, cards: Card[52] }`（52 张不重复） | 该房间下一手使用此牌序，用一次即失效；发牌顺序：从小盲位起顺时针每人一张、再一轮每人一张，然后烧 1 张、翻牌 3 张、烧 1、转牌 1、烧 1、河牌 1；204 |
| `DELETE /api/test/users/{username}` | 无 | 先按 `leave` 语义让该用户离开所在房间（如有），再删除账号与会话；只用于测试自己注册的账号；204，不存在也 204 |

不提供：读取盖子身份或他人底牌的入口、改积分或余额的入口、加快时钟的入口（限时用例按真实时间等待，见第 8 节）。

## 7. 关键机制

### 7.1 盲棋规则（`xiangqi/rules.ts`，纯函数）

- **开局**（FR-021、AC5）：将帅明放 `e0`/`e9`；每方 15 个盖子的真实身份 = 该方 15 枚非将棋子经 Fisher–Yates（`crypto.randomInt`）打乱后依次放到 6.7 列出的 15 个位置；有造数排列时改用该排列。
- **走法类型**：盖子按 `positionType`（原位的类型），已翻开按 `actual`。
- **走法**：车、马（蹩腿）、炮（隔一子吃）、兵（未过河只能前进；在对方半场可横走，按当前所在位置判断）按正常规则；将帅只在九宫内一步直走。**相 / 象**：走田、塞象眼不能走；**仕 / 士**：斜走一格。两者 **对已翻开的棋子不检查河界与九宫**（FR-025、AC8）；盖着的相、仕位棋子只在原位，第一步按正常相仕走法（目标点必然在本方半场，限制自然成立）。
- **合法性**：伪合法走法 → 模拟走后检查本方将帅是否被攻击、将帅是否对脸（FR-027）。攻击计算中对方盖子按其位置类型。**检查只用公开信息**：被走的盖子翻开后是什么，不影响本方是否被将（移动后的格子与身份无关），因此合法性判断不依赖隐藏身份，也就不会通过“被拒绝”泄露身份（SEC-001）。
- **翻开**（FR-024、AC7）：走子成功后，被移动的盖子 `covered=false`，记录 `revealed`；吃掉的盖子进入被吃列表并公开 `type`、`wasCovered=true`（FR-026、AC13）。
- **终局**：走子后若对方没有任何合法走法：被将 → `checkmate`，未被将 → `stalemate`，均判对方负（FR-051）。不判重复局面、不设步数上限（A-04）。
- **提示**（FR-023、LF-009）：前端选中自己的盖子时显示“第一步按它所在位置的『{positionType}』走，走完翻开”；该盖子在 `legalMoves` 中没有落点时显示“这枚棋子现在没有合法走法”。

### 7.2 电脑对手（`xiangqi/ai.ts`，一个难度档位，FR-041、A-06）

- 输入为**与玩家同样的公开快照**（不读 `actual`），从规则引擎的合法走法中选择，因此每步必然合法（AC4）。
- 迭代加深 α-β 搜索，深度上限 3 层、时间上限 1.5 秒；评估 = 子力（车 9、炮 4.5、马 4、相 2、仕 2、兵 1 / 过河 2）+ 被将惩罚；盖子的价值取该方“尚未公开的身份池”的平均值（身份池可由已翻开与已被吃的棋子推出，是公开信息）。
- 为让玩家看清，电脑在轮到它后至少等 0.8 秒再落子；总用时远小于 60 秒步时，不会超时。

### 7.3 象棋计时（`xiangqi/room.ts`）

- 步时：每次轮到一方时 `turnDeadline = now + 60s`，到期判该方 `timeout` 负（FR-053、AC15）。
- 掉线：玩家对本房间的订阅连接数变为 0 且对局进行中时 `disconnectDeadline = now + 60s`，到期判 `disconnect` 负；期间重新订阅即清除（FR-054）。步时与掉线计时各自独立，先到者生效。和电脑对局同样适用于玩家。
- 提和：`drawOffer.deadline = now + 30s`，到期视为拒绝（FR-034）；提和期间步时照常。
- 实现用 `setTimeout` 到截止时间 + 以截止时间比较（不依赖定时器精度）；时钟通过 `createApp({ clock })` 注入，单元测试用 `vi.useFakeTimers()`。
- 终局只能发生一次：`status` 从 `playing` 变为 `ended` 后清除全部计时器，再异步结算（FR-052）。

### 7.4 德州牌局（`poker/hand.ts`、`poker/table.ts`、`poker/evaluator.ts`）

- 牌型比较：7 选 5 穷举（21 种组合），按 皇家同花顺 / 同花顺 > 四条 > 葫芦 > 同花 > 顺子（含 A-2-3-4-5）> 三条 > 两对 > 一对 > 高牌 与踢脚比较；输出比较键与中文牌型名（LF-016）。
- 一手：确定参与者（在座、桌上筹码 > 0 或将在本手前补码、非“下一手才参与”者已转为参与）→ 移动庄家 → 下盲 → 发底牌 → 四轮下注 → 只剩一人或摊牌 → 边池分配 → 结算。
- 结算（FR-065、AC11）：每名参与者 `delta = 赢得 − 本手投入`，一个事务写 `poker_hand_results` 并更新 `chip_balance`；`lastResult` 中给出 `balanceBefore → balanceAfter`。中途离开者按已投入结算（FR-070）。
- 补码（FR-068、A-11）：下一手开始前桌上筹码为 0 的在座玩家补到 1000，记一条 `refill` 记录，余额不变。
- 自动行动（FR-069、AC16）：轮到者 `actDeadline = now + 30s`，到期时能过牌则 `auto-check`，否则 `auto-fold`，在记录中以单独的 `kind` 标注；掉线玩家同样等 30 秒。
- 一手中入座的人标为 `sitting-out-until-next-hand`，下一手开始时转为参与、不补盲（FR-062）。

### 7.5 前端页面（对照原型与 LF）

| 路由 | 页面 | 原型 | LF |
|---|---|---|---|
| `/login`（`/` 未登录时） | 登录 / 注册 | `index.html` | LF-001、LF-002 |
| `/lobby`（`/` 已登录时） | 大厅 | `lobby.html` | LF-003～LF-007 |
| `/xiangqi/:roomId` | 象棋房间（联机与和电脑共用） | `xiangqi.html` | LF-008～LF-012 |
| `/poker/:roomId` | 德州牌桌 | `poker.html` | LF-013～LF-016 |
| `/leaderboard` | 排行榜 | `leaderboard.html` | LF-017 |
| `/me` | 我的信息 | `profile.html` | LF-018 |

- 未登录访问其他路由时跳转 `/login`（FR-005）；登录后若 `me.currentRoom` 非空，大厅顶部显示“你正在「…」中”提示条与“回到对局”（FR-014、LF-007）。
- 棋盘以观看者一方在下方显示（执黑时翻转），坐标始终用 ICCS。
- 排行榜“刚结算后”的“积分 原 → 新，名次 原 → 新”提示（LF-017）：前端在收到结算后的 `me` 推送时记下变化前后的值（会话存储），打开排行榜时显示，不新增接口。
- 倒计时按 `deadline − serverNow` 加本地流逝时间显示，避免客户端时钟偏差。
- 原型条与“已定 Rn”标记不进入产品画面。

## 8. 可测性约定

### 8.1 接口契约位置

本计划第 6 节；代码中为 `server/src/contract.ts`（TypeScript 类型，与第 6 节一致）。第 12 步更新系统现状时以它为出处。

### 8.2 关键控件的无障碍角色与可见名称

可见文字与原型一致；只有图标或需要区分多个同名按钮时用 `aria-label`。端到端用例与核验按下表定位。

| 页面 | 控件 | 角色 | 名称 |
|---|---|---|---|
| 登录 / 注册 | 页签 | `tab` | “登录”、“注册” |
| | 输入框 | `textbox`（密码为带标签的 password 输入） | 标签“用户名”、“密码”、“确认密码” |
| | 提交 | `button` | “登录”、“注册” |
| | 表单级错误 | `alert` | 文本“用户名或密码错误” |
| | 字段级错误 | 与输入框 `aria-describedby` 关联的文本 | 如“该用户名已被注册” |
| 顶部栏 | 导航 | `link` | “大厅”、“排行榜”、“我的” |
| | 积分 / 余额 | `status` | `aria-label` 为“象棋积分”、“德州筹码余额”，文本为数值 |
| 大厅 | 游戏选择 | `tab` | “中国象棋 · 盲棋”、“德州扑克” |
| | 开房 / 和电脑 | `button` | “开房间”（每张卡片内，所在卡片为 `region` 名称同游戏名）、“和电脑下一局” |
| | 开房弹窗 | `dialog` | 标题“开一个象棋盲棋房间”/“开一个德州扑克房间”，按钮“开房间”、“取消” |
| | 筛选 | `radio` | “全部”、“只看可加入” |
| | 房间列表 | `table` | “房间列表”；每行“加入”按钮的名称为“加入 {房间名}”，不可加入时为禁用的“已满” |
| | 提示条 | `alert` | “该房间刚刚满员，无法加入…”；“你正在「…」…”带 `link`“回到对局” |
| 象棋 | 棋盘 | `group` 名称“棋盘”，每个交叉点一个 `button` | “{ICCS} {内容}”，内容为“空”、“红帅”、“黑车”、“红方盖子（马位）”等，如“b0 红方盖子（马位）” |
| | 操作提示 | `status` | “对局提示” |
| | 步时 | `timer` | “我的步时”、“对手步时” |
| | 按钮 | `button` | “准备”、“提和”、“认输”、“离开房间”、“返回大厅”、“查看棋盘”、“再来一局” |
| | 提和弹窗 | `dialog` | “提议和棋”，按钮“同意和棋”、“拒绝” |
| | 离开确认 | `dialog` | “离开房间”，按钮“认输并离开”、“继续下棋” |
| | 结果 | `dialog` | “对局结果”，含“胜利/失败/和棋”、原因与“积分 {原} → {新}” |
| | 被吃 / 记录 | `list` | “红方被吃的棋子”、“黑方被吃的棋子”（项文本如“车（盖）”）、“走棋记录” |
| | 掉线 | `status` | “对手连接状态”（如“已掉线，60 秒内未回来判负 45”） |
| 德州 | 座位 | `group` | “座位 {1-9}”；空座位内 `button`“入座 {n} 号座” |
| | 入座确认 | `dialog` | “入座”，按钮“确认入座”、“取消” |
| | 公共牌 / 底池 | `list` “公共牌”（每张牌 `listitem`，文本如“黑桃A”）；`status` “底池” |
| | 操作 | `button` | “弃牌”、“过牌”、“跟注 {n}”、“加注”、“全下 {n}”；`spinbutton`“加注到” |
| | 行动倒计时 | `timer` | “行动倒计时” |
| | 我的筹码 | `region` | “我的筹码”，含 `status`“桌上筹码”、“账号筹码余额” |
| | 本手结果 | `status` | “本手结果”，文本含“本手你 ±N，账号筹码余额 原 → 新” |
| | 记录 | `list` | “牌局记录”；自动操作项带“系统自动”前缀 |
| | 离开 | `button` “离开牌桌”；`dialog`“离开牌桌”，按钮“弃牌并离开”、“留下” |
| 排行榜 | 表格 | `table` | “积分排行榜”；自己的行 `row` 带 `aria-current="true"`，底部固定行为 `region`“我的名次” |
| 我的信息 | 退出 | `button` | “退出登录” |

### 8.3 造数与清理

- 默认经公开接口：用例用 `POST /api/auth/register` 自行注册账号（用户名 `e2e` + 9 位随机小写字母数字，共 12 个字符），用开房 / 加入 / 走棋 / 下注接口推进状态。积分、余额的变化只通过真实对局产生（例如和电脑对局认输得到 −10、德州全下输掉得到余额 0 与负数）。
- 罕见或随机状态：用 6.7 的测试环境造数入口指定下一局盖子排列（AC8、AC13 的特定局面）或下一手牌序（AC10 平分、AC11/AC12 的确定输赢）。
- 清理：每个用例在 `afterEach` 中对自己注册的账号调用 `DELETE /api/test/users/{username}`。
- 需要等很久的状态（步时 60 秒、掉线 60 秒、德州 30 秒）不另设加速入口，用例按真实时间等待（这些时限是已确认的产品行为，测试应证明真实时限）。

### 8.4 测试身份

部署声明 `testIdentities`：`E2E_HOOKS_TOKEN`（造数入口令牌，注入为 `AIDH_SECRET_E2E_HOOKS_TOKEN`）。服务端只得到其摘要 `AIDH_SECRET_TEST_HOOKS_TOKEN_SHA256`（依赖声明 `secrets`，只有 test 环境）。**技术负责人需在项目机密中为 test 环境提供这两个值，且后者 = 前者的 SHA-256 小写十六进制**（`printf %s "$TOKEN" | sha256sum`）。不需要预置测试账号。

### 8.5 公开观察点（产品有意改变行为的状态）

| 状态 | 读取位置 | 取值 |
|---|---|---|
| 房间状态 | `GET /api/rooms` / 推送 `lobby` 的 `RoomSummary.status`、`joinable`；大厅表格状态列 | 6.3 `RoomStatus` |
| 象棋对局阶段与结果 | `GET /api/rooms/{id}/state` / 推送 `room` 的 `status`、`result.reason`、`result.scoreChanges`；结果弹窗 | `waiting/ready/playing/ended`；`checkmate/stalemate/resign/timeout/disconnect/draw-agreed` |
| 盖子与翻开 | `board[].covered/type/positionType`、`moves[].revealed`、`captured.*[].wasCovered` | 6.4 |
| 掉线与计时 | `players[].connected`、`disconnectDeadline`、`turnDeadline`；德州 `seats[].connected`、`actDeadline` | 毫秒时间戳 / null |
| 德州座位与自动操作 | `seats[].status`、`seats[].lastAction.auto`、`log[].kind` | `auto-check`、`auto-fold`、`refill` 等 |
| 积分、余额与名次 | `GET /api/me`、`GET /api/leaderboard`、推送 `me` | 整数，可为负 |
| 一人一房 | `GET /api/me` 的 `currentRoom` | 对象或 null |

### 8.6 端到端用例怎么运行

- `npm run test:e2e` = `playwright test`（Chromium，`workers: 4`，`fullyParallel`，每个用例自造自清、互不依赖、可重复执行）。
- 地址：`AIDH_SERVICE_WEB_URL`（测试环境的 HTTPS 地址）；本地自测时未设置则用 `http://localhost:8080`（先 `npm run build && npm start`，本地数据库与令牌由开发者自备的环境变量提供）。不关闭 TLS 校验。
- 令牌：`AIDH_SECRET_E2E_HOOKS_TOKEN`；需要造数的用例在令牌缺失时**失败**并说明缺少该测试身份（不跳过）。
- 两名玩家用两个独立的 `browser.newContext()` 模拟两台设备（AC3）；掉线用关闭其中一个上下文模拟（A-07）。

## 9. 依赖与部署声明

### 9.1 依赖（`docs/dependencies.json`）

| 依赖 | 用途 | 推荐形态 | 接入字段 → 环境变量 | 探测 |
|---|---|---|---|---|
| `game-db`（PostgreSQL） | 账号、会话、结算记录（5.1） | `container`：`docker.io/library/postgres:16-alpine`，端口 `pg` 5432，以 UID/GID 70（镜像内 `postgres` 用户）运行，数据目录为挂载路径下的子目录 `PGDATA=/var/lib/postgresql/data/pgdata`，2 Gi，口令由平台生成（`DB_PASSWORD`） | `AIDH_DEP_GAME_DB_ADDRESS`（主机:端口）、`_DATABASE`、`_USER`、`_PASSWORD`（机密）、`_SSLMODE`（`disable`/`require`）；另有 `_AUTH_MODE`（只实现 `credential`，其他取值启动失败并给出说明） | `deploy/probes/game-db.sh`：python3 实现 PostgreSQL 启动握手（明文 / MD5 / SCRAM-SHA-256、可选 TLS）并执行 `SELECT 1`；无具名约束，`results` 为空 |

没有具名约束：客户没有对数据库提出“必须 / 不能”类要求。`realInstance` 的 dev、test 均为 true（宪章：集成与端到端针对真实服务）。没有其他外部依赖（spec“依赖”：本次没有外部系统）。

应用机密：`TEST_HOOKS_TOKEN_SHA256`（只有 test 环境，见 8.4）。服务不需要其他由人提供的值。

### 9.2 部署（`docs/deployment.json`）

- 服务 `web`：构建上下文 `.`、构建文件 `Dockerfile`，端口 8080，`healthPath` `/healthz`，对外。
- `Dockerfile`：两阶段，`node:22-alpine` 中 `npm ci && npm run build && npm prune --omit=dev`；运行阶段只复制 `dist/`（含迁移 SQL，构建脚本负责复制）、`node_modules/`、`package.json`；`USER 10001`；`CMD ["node", "dist/server/main.js"]`。
- `/healthz`：进程可用且 `SELECT 1` 成功返回 200 `{ "status": "ok" }`，否则 503；不需要登录。
- 服务从环境变量读取：`PORT`（默认 8080）、`AIDH_DEP_GAME_DB_*`、`AIDH_SECRET_TEST_HOOKS_TOKEN_SHA256`（可缺省）、`LOG_LEVEL`（默认 `info`）。不写死任何地址。Fastify `trustProxy: true`（网关终止 TLS），据 `X-Forwarded-Proto` 设置 Cookie 的 `Secure`。
- **单实例运行**：房间在内存中，服务只能有 1 个副本（见风险 R-2）。
- 日志：pino 单行 JSON 到标准输出，`level` 以文字输出（`info`/`warn`/`error`/`fatal`），`msg` 为说明；请求日志不含请求体、Cookie 与 Authorization；不记录密码、会话令牌、造数令牌、底牌与盖子身份。错误日志识别规则 `operations.errorLogRules`：`app-error-log`（`level` ∈ {`error`,`fatal`}，含结算失败 `event=settlement_failed`）与 `uncaught-crash-output`（进程崩溃时 Node 输出的非 JSON 行 `…Error: …`）。正常的业务拒绝（4xx）记 `info`，不触发规则。
- `testIdentities`：`E2E_HOOKS_TOKEN`（8.4）。

## 10. 开发者命令（`.ai-delivery/features/001-v1/runtime/deployment.json`）

| 类别 | 命令 | 内容 | 全量一次大致用时 |
|---|---|---|---|
| setup | `npm ci --no-audit --no-fund` | 安装依赖（Playwright 浏览器使用镜像预装的 `/ms-playwright`，不下载） | 约 1 分钟 |
| `staticAnalysis` | `npm run lint` | `eslint .` + `tsc --noEmit -p tsconfig.json` + `tsc --noEmit -p tsconfig.server.json` | 约 30 秒 |
| `build` | `npm run build` | `tsc -p tsconfig.server.json` + 复制迁移 SQL + `vite build` | 约 40 秒 |
| `developerTests` | `npm run test:unit` | `vitest run --project unit`：规则引擎、电脑对手、牌型、牌局、校验、计时（假时钟），不连库 | 约 20 秒 |
| `integrationTests` | `npm run test:integration` | `vitest run --project integration`：进程内启动应用（随机端口），连接 dev 的 `game-db`，在临时 schema `it_<随机>` 中迁移与运行，结束时删除该 schema；经 HTTP 与 WebSocket（`ws` 客户端）验证接口契约、推送、结算与造数入口 | 约 1～2 分钟 |
| `functionalTests` | `npm ci --no-audit --no-fund && npm run test:e2e`（平台执行 `functionalTests` 前不运行 `developerSetupCommands`，命令自带安装依赖） | `playwright test`，对着 `AIDH_SERVICE_WEB_URL`（见 8.6） | 约 6～8 分钟（含真实等待 60 秒 / 30 秒的限时用例，4 个 worker 并行） |

集成测试必须能连上 dev 数据库（不设计无依赖模式）；连不上即失败。

## 11. 怎么证明做对：验收标准 → 测试

单元测试在 `server/test/unit/`，集成测试在 `server/test/integration/`，端到端用例在 `e2e/`。每条验收标准至少有一条可独立执行的端到端用例（宪章“每项用户可见能力都必须具有可独立执行的验收场景”）；规则细节由单元测试穷举。

| 验收标准 | 单元 / 集成 | 端到端（`e2e/…spec.ts`：用例） |
|---|---|---|
| AC1、AC-017 | 单元：用户名 / 密码校验边界（1/2/16/17 字符、中文、非法字符、确认密码）。集成：注册 201 + Cookie、重复 409、错误密码与不存在用户同为 401、未登录 401 | `auth`：注册后自动进入大厅、积分 0 筹码 1000；退出后用正确密码登录进入大厅；错误密码显示“用户名或密码错误”且仍在登录页；重复用户名显示“该用户名已被注册”；格式不符在对应输入项提示；未登录访问 `/lobby` 被带到登录页 |
| AC2、AC-018 | 集成：开房、列表排序与 `joinable`、加入、满员 `ROOM_FULL`、`ALREADY_IN_ROOM`、大厅推送 | `lobby`：A 开象棋房，B 不刷新即在列表看到并加入；C 看到“已满”且加入被拒；A 开德州房后 B 能加入；D 已在房间时开房 / 和电脑被拒并出现“回到对局”。德州 9 人满员：用例经 API 注册 9 名玩家入座后，第 10 名在界面看到“已满” |
| AC3、AC-019 | 集成：两个 WS 客户端，A 走棋后 B 收到 `room` 推送；准备阶段；等待中开房者离开房间解散 | `xiangqi-online`：两个浏览器上下文，双方准备后开局，红方走一步，黑方画面不刷新即显示这步与翻开的身份；等待对手时开房者离开，房间从列表消失 |
| AC4、AC-020 | 单元：电脑在随机生成的 200 个局面中选出的走法都在合法走法集合中；只读公开快照（构造两种不同真实排列但公开信息相同的局面，电脑的选择相同） | `xiangqi-computer`：点“和电脑下一局”立即开局；电脑走棋后每步都出现在走棋记录与棋盘上；用例以玩家本人身份经 `GET /api/rooms/{id}/state` 读取每步前后的公开快照，用 `server/src/xiangqi/rules.ts` 对公开快照重新生成合法走法，核对电脑的每一步都在其中（合法性只依赖公开信息，见 7.1）；没有“提和”按钮；该局不出现在房间列表 |
| AC5、AC-025 | 单元：开局将帅明放、每方 15 盖子的身份多重集正确；1000 次打乱出现的排列互不相同的比例 > 99%。集成：任何观看者的快照与推送中，盖子的 `type` 恒为 null、JSON 中不含真实身份 | `xiangqi-online`：棋盘上 15+15 个盖子显示为相同的背面、将帅正面；同一对玩家连开两局，每局双方各走 4 枚兵卒位盖子（a、c、g、i 列，避开 e 列以免形成将军），两局翻开得到的 8 个身份序列不同 |
| AC6 | 单元：每种位置类型的首步走法（含蹩马腿、塞象眼、炮隔子）与拒绝 | `xiangqi-online`：选中马位盖子时提示“按它所在位置的『马』走”；把它按车的走法拖到不合法点被拒并显示“不能这样走：…”，棋盘不变；按马走成功 |
| AC7 | 单元：走后翻开、之后按真实身份走 | `xiangqi-online`：走完第一步后双方画面都显示翻开的真实身份；用造数排列让炮位盖子实际为“车”，翻开后能按车的走法直走多格 |
| AC8 | 单元：翻开的相走田过河、在对方半场继续走；翻开的仕斜走出九宫、过河；塞象眼仍不能走 | `xiangqi-rules`：造数让红方 `a3` 实为相、`e3` 实为仕；`a3→a4` 翻开相后 `a4→c6`（过河吃子）再在对方半场继续走田；`e3→e4` 翻开仕后 `e4→d5` 过河 |
| AC9、AC-021 | 单元：将死、困毙判定（含盖子按位置类型的攻击）。集成：结算 +10/−10、和棋 0、只结算一次（重复触发终局不重复写）、积分为负 | `xiangqi-scoring`：认输 → 双方结果弹窗与“我的”积分 ±10；提和 → 对方同意和棋积分不变；提和第 4 次被拒绝（“本局提和次数已用完”）；对方 30 秒不回应视为拒绝；对局中“离开房间”确认后判负；和电脑认输两次积分为 −20；用造数排列与双方配合走出将死，结果原因为将死 |
| AC10、AC-022 | 单元：牌型识别与比较（全部牌型、A-2-3-4-5 顺、踢脚、平分）、边池、最小加注、单挑盲注、不足最小加注的全下不重开加注 | `poker-hand`：两人入座后自动开局，盲注 5/10、各自只看到自己的底牌；用造数牌序走完翻牌前 / 翻牌 / 转牌 / 河牌四轮（过牌、跟注、加注），摊牌牌型大的赢得底池；另一手用造数牌序使双方牌型相同，底池平分；三人桌中一人全下形成边池；一手中入座者下一手才参与 |
| AC11、AC-023 | 集成：每手 `delta` 之和为 0、余额更新、补码不改余额、离开即弃牌按投入结算 | `poker-chips`：新账号余额 1000 与积分 0 分开显示；入座带入 1000；全下金额为桌上筹码；一手结束后“本手你 ±N，账号筹码余额 原 → 新”与“我的”一致；一手中离开（确认）后该手按弃牌结算 |
| AC12 | 集成：余额为负仍可入座、继续下降 | `poker-chips`：用造数牌序让 A 全下输掉（余额 0），A 仍能入座、下一手自动补到 1000、余额不另扣；再输一手后余额为负，仍可离座再入座并继续下注 |
| AC13 | 单元：被吃盖子进入被吃列表并带身份 | `xiangqi-rules`：红炮位盖子 `b2→b9` 隔子吃黑马位盖子，双方的“黑方被吃的棋子”都显示其真实身份并带“盖” |
| AC14、AC-024 | 集成：并列名次、前 100、自己固定在底部、负分排后 | `leaderboard`：两名新玩家结算前后打开排行榜，积分与名次随之变化；“我的名次”固定在底部、自己的行高亮；刚结算后显示“积分 原 → 新，名次 原 → 新” |
| AC15 | 单元（假时钟）：60 秒步时判负、掉线 60 秒判负、回来取消、先到期者生效 | `xiangqi-timeout`：轮到的一方 60 秒不走，双方看到“超时判负”并 ±10；一方关闭页面，对方看到“已掉线”倒计时，60 秒后判负；另一用例中掉线方 60 秒内重新打开页面回到原局面继续 |
| AC16 | 单元（假时钟）：30 秒自动过牌 / 弃牌、掉线同样 | `poker-timeout`：轮到者 30 秒不行动且可过牌时被自动过牌、需跟注时被自动弃牌，记录中显示“系统自动”；一名玩家关闭页面后，轮到他时 30 秒后自动处理，牌局继续到下一手 |
| 观感 LF-001～LF-018 | — | 实现时用 Playwright 在 1280×800 与 390×844 两个视口逐页截图，与原型对照（编码的视觉循环，截图不提交）；不得出现横向滚动 |

## 12. 风险

| # | 风险 | 影响 | 处理 |
|---|---|---|---|
| R-1 | 房间与进行中的对局只在内存中：服务重启或重新部署时，进行中的对局消失、不结算，玩家回到大厅 | 已完成的结算与账号不受影响；重启那一刻的对局作废 | V1 没有不停机或对局持久化的要求（spec 无此质量要求），按最简单做法；记入实现报告“实现中自定的事项”。若需要，后续交付再加持久化 |
| R-2 | 内存状态要求服务只有 1 个副本 | 多副本时同一房间的玩家可能连到不同实例，联机失效 | 部署声明没有副本数字段，按平台默认单副本运行（待验证假设 H-2）；`/healthz` 不受影响 |
| R-3 | 限时用例真实等待 30～60 秒，网络抖动可能导致偶发失败 | 端到端失败会退回实现 | 断言以服务端快照为准（不依赖页面倒计时的精确秒数），等待上限 = 时限 + 15 秒；平台失败自动重跑一次 |
| R-4 | 客户提供的数据库若用户没有建 schema / 表的权限，启动迁移与集成测试会失败 | 只在改选“客户提供”时出现 | 已写在接入字段 `USER` 的用途中；探测只验证连接与认证 |
| R-5 | Agent Pod 实际为 Node 26，平台文档写 Node 22；镜像用 `node:22-alpine` | 用了 Node 23+ 才有的 API 会在镜像中失败 | 代码只用 Node 22 已有的 API，`package.json` `engines.node` 为 `>=22`，镜像构建由平台在第 8 步验证 |
| R-6 | 登录接口没有防暴力破解（限流） | 规格未要求；娱乐产品、无真实货币 | 不做；作为范围外记录 |
| R-7 | 电脑只有一个难度、搜索深度浅，棋力弱 | 不影响验收（AC4 只要求合法与自动走棋） | 按意图假设 5 |
| R-8 | 掉线的德州玩家不被移出座位（A-08，规格范围外的建议未纳入）：全员掉线的牌桌会一直自动行动 | 只占少量内存与计时器；这些玩家回来后仍在原桌 | 按已接受规格实现，不自行扩大范围 |

规格检查：未发现与意图矛盾、缺少必须规则或做不到的条目。说明两点供批准时知悉（不改变规格）：

- AC5“连续开多局时排列不相同”：真正的随机打乱不能绝对保证不重复，但每方排列数为 15!/(2!⁵·5!) = 340 540 200，两局双方完全相同的概率约 10⁻¹⁷，不另加“与上一局不同”的强制规则。
- 意图假设 9“补码从余额中扣”与原型 R13“余额不另扣”的差异已由规格 A-14 按人的较新决定（R13）处理，本计划按 FR-068 实现。

## 13. 实验与待验证假设

已做的实验（一次性脚本在仓库外的临时目录，已删除）：

- **E-1 Playwright 版本**：Agent Pod 预装的浏览器为 `/ms-playwright/chromium-1255`；查询 `playwright-core` 各版本的 `browsers.json`，1.65.1 对应 chromium 1255（1.65.0 对应 1254）。结论：`@playwright/test` 精确锁定 `1.65.1`，setup 不下载浏览器。
- **E-2 探测脚本**：用 `embedded-postgres` 在本地临时启动 PostgreSQL（SCRAM-SHA-256 认证），运行 `deploy/probes/game-db.sh`：正确口令 → `{"reachable":true,"authenticated":true,"results":[]}`；错误口令 → `authenticated:false`（SQLSTATE 28P01）；端口不通 → `reachable:false`。

待验证假设（本环境无法验证）：

- **H-1** `postgres:16-alpine` 以 `runAs 70:70`、数据目录为挂载路径下的子目录时能正常初始化并启动（镜像的入口脚本在非 root 下会自行创建 `PGDATA` 并跳过改属主）。验证时机：第 6 步平台创建实例并运行探测。后备做法：若失败，依赖声明改用默认以非 root（UID 1001）运行的 `bitnami/postgresql` 镜像（属于依赖声明改动，回到编码计划重新批准），或由技术负责人改选客户提供。
- **H-2** 平台以单副本部署服务（R-2）。后备做法：若平台会扩到多副本，需要回到编码计划增加共享状态与粘性路由。

## 14. 自定的技术事项（不改变已确认的产品行为）

- 单服务 + 内存房间 + PostgreSQL（第 1 节）；REST 操作 + WebSocket 推送完整快照。
- 坐标用 ICCS；德州牌面字符串 `As`/`Td`；房间号 10 位 base62。
- 会话有效期 30 天（A-15“按惯例”）；同一账号可在多个浏览器同时登录，但仍受一人一房约束；同一玩家多个页面同时打开同一房间时都能操作，任一页面在线即视为在线。
- 造数入口（6.7）只在测试环境以摘要方式开启；理由见 6.7。
- 结算失败不重试、记错误日志（避免重复结算比漏结算更难恢复；有主键保证幂等）。
- 规格“辅助性的显示与操作按惯例”的具体做法（加载中、空状态文案、按钮禁用样式等）由实现在实现报告中列出。

没有需要人决定的事项。

## 15. 实现时的非实质调整（实现会话补记）

不改变范围、接口契约、数据模型、依赖与部署声明、风险判断与证明方式，只调整文件拆分与工具配置：

- 文件拆分：象棋的快照裁剪与结算并入 `xiangqi/room.ts`（结算 SQL 在 `users/repo.ts`），德州的快照与结算并入 `poker/table.ts`；新增 `server/src/context.ts`（请求上下文与造数队列）、`xiangqi/routes.ts`、`poker/routes.ts`；前端倒计时放在 `web/src/ws.ts` 的 `useCountdown`，棋子字形在 `web/src/components/pieces.ts`，牌面与棋子组件写在各页面内，未单独建 `Banner/Countdown/Card/Piece` 文件。
- 类型检查：新增 `tsconfig.test.json`（服务端测试）与 `tsconfig.e2e.json`（端到端用例，Bundler 解析）；`npm run lint` 同时检查这两份。
- 端到端：德州用例的共用步骤放在 `e2e/poker-helpers.ts`（Playwright 不允许用例文件互相引用）。
- 依赖版本：实现时取 `vite` 7、`vitest` 3（与 `@vitejs/plugin-react` 5 配套的稳定版），`@playwright/test` 按计划锁定 1.65.1。
- 截图视口：按实现规则用 1366×900 与 390×844。
- 可见文字：注册按钮沿用原型的“注册并进入大厅”（可访问名称包含“注册”）；入座确认按钮为“确认入座（带入 1000）”（包含 8.2 节的“确认入座”）；离开确认弹窗标题为原型的“离开房间？”“离开牌桌？”，可访问名称为 8.2 节的“离开房间”“离开牌桌”。
