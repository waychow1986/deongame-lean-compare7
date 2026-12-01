# 系统现状

本文只记录仓库代码中已有的事实，每条注明出处（仓库相对路径与行号）。依据：交付 DLV-20261201-A938F589D9ED V1（Feature 目录 `.ai-delivery/features/001-v1`）发布时的分支代码。本次交付之前仓库中没有任何已有系统，下文内容全部由本次交付新建。

## 1. 系统概览

- 系统名为 DeonGame「对战游戏大厅」，是一个网页应用：玩家注册、登录后进入大厅，可以玩中国象棋盲棋（揭棋，可联机或和电脑下）和德州扑克（多人联机）。出处：`web/index.html:6`、`server/src/lobby/routes.ts:9`、`docs/deployment.json:6`。
- 架构是单体服务：一个 Node.js 进程同时提供网页前端静态文件、REST 接口 `/api/*` 和实时推送 WebSocket `/api/ws`。出处：`server/src/app.ts:74-138`、`docs/deployment.json:6`。
- 持久数据存放在 PostgreSQL（依赖名 `game-db`）。**房间和进行中的对局只保存在进程内存中，不写库**，因此服务只能单实例运行，进程重启后房间和对局会丢失。出处：`server/src/lobby/rooms.ts:4`、`docs/dependencies.json:7`、`docs/deployment.json:6`。

## 2. 技术栈与版本

| 部分 | 技术与版本 | 出处 |
| --- | --- | --- |
| 运行时 | Node.js `>=22`；容器镜像基于 `node:22-alpine` | `package.json:6`、`Dockerfile:1,8` |
| 语言 | TypeScript `^5.9.0`，开启 strict；服务端按 ES2022 + NodeNext 编译 | `package.json:39`、`tsconfig.server.json` |
| 服务端框架 | fastify `^5.6.0`，插件 @fastify/cookie `^11.0.2`、@fastify/static `^8.2.0`、@fastify/websocket `^11.2.0` | `package.json:18-21` |
| 数据库驱动 | pg `^8.16.0`（连接池上限 10） | `package.json:22`、`server/src/db/pool.ts:17` |
| 日志 | pino `^9.9.0`，每行一条 JSON | `package.json:23`、`server/src/log.ts` |
| 前端 | React `^19.1.0`、react-router `^7.9.0`（都放在 devDependencies，构建时打包进前端产物），用 Vite `^7.1.0`（@vitejs/plugin-react `^5.0.0`）构建 | `package.json:33,35-37,41`、`vite.config.ts` |
| 测试 | vitest `^3.2.0`（分 unit、integration 两个 project）；@playwright/test `1.65.1`（端到端） | `package.json:27,42`、`vitest.config.ts`、`playwright.config.ts` |
| 静态检查 | eslint `^9.35.0` + typescript-eslint `^8.43.0` | `package.json:26,34,40`、`eslint.config.js` |
| 数据库 | PostgreSQL；建议以容器 `postgres:16-alpine` 运行 | `docs/dependencies.json:5,23` |

## 3. 目录与模块

| 路径 | 作用 | 出处 |
| --- | --- | --- |
| `server/src/main.ts` | 进程入口：读取配置，建立连接池，执行迁移，启动监听，收到 SIGTERM/SIGINT 时优雅退出 | `server/src/main.ts:7-28` |
| `server/src/app.ts` | 组装 Fastify 应用：统一错误处理、`/healthz`、WebSocket、各业务路由，托管前端静态文件并提供 SPA 回退 | `server/src/app.ts:35-146` |
| `server/src/config.ts` | 只从环境变量读取配置 | `server/src/config.ts:1` |
| `server/src/contract.ts` | 前后端共用的接口契约类型（错误码、视图、WebSocket 消息）；前端从这里直接引用 | `server/src/contract.ts:1`、`web/src/api.ts:1` |
| `server/src/errors.ts` | `ApiError` 类，以及错误码到 HTTP 状态码的映射 | `server/src/errors.ts` |
| `server/src/db/` | 连接池、迁移执行器，以及 `migrations/*.sql` 迁移脚本 | `server/src/db/pool.ts`、`server/src/db/migrate.ts` |
| `server/src/auth/` | 注册、登录、退出；密码散列；会话；输入校验 | `server/src/auth/*.ts` |
| `server/src/users/` | 账号数据访问、排行榜查询、象棋和德州的结算事务；`/api/me` 和 `/api/leaderboard` 接口 | `server/src/users/repo.ts`、`server/src/users/routes.ts` |
| `server/src/lobby/` | 进程内的房间注册表（保证一人同时只在一个房间）；开房、加入、和电脑对局、离开、读取房间状态等接口 | `server/src/lobby/rooms.ts`、`server/src/lobby/routes.ts` |
| `server/src/realtime/hub.ts` | WebSocket 推送中枢：订阅频道、心跳、在线状态，按观看者分别生成并推送快照 | `server/src/realtime/hub.ts` |
| `server/src/xiangqi/` | 盲棋：棋盘表示（`board.ts`）、开局排列（`setup.ts`）、走子规则（`rules.ts`）、电脑对手（`ai.ts`）、房间状态机（`room.ts`）、操作接口（`routes.ts`） | `server/src/xiangqi/*.ts` |
| `server/src/poker/` | 德州：牌与洗牌（`cards.ts`）、牌型评估（`evaluator.ts`）、单手牌状态机（`hand.ts`）、牌桌房间（`table.ts`）、结果文字（`result-text.ts`）、操作接口（`routes.ts`） | `server/src/poker/*.ts` |
| `server/src/testhooks/routes.ts` | 测试环境的造数入口 `/api/test/*`，只有配置了令牌摘要时才注册 | `server/src/testhooks/routes.ts:9`、`server/src/app.ts:118` |
| `web/src/` | React 单页前端：路由（`App.tsx`）、登录态（`auth.tsx`）、REST 封装（`api.ts`）、WebSocket 封装（`ws.ts`）、页面（`pages/`）、组件（`components/`）、样式（`styles.css`） | `web/src/*` |
| `server/test/unit/`、`server/test/integration/` | vitest 单元测试和集成测试 | `vitest.config.ts:6,10` |
| `e2e/` | Playwright 端到端用例 | `playwright.config.ts:5` |
| `deploy/probes/game-db.sh` | 数据库依赖的探测脚本，检查可达性和认证 | `deploy/probes/game-db.sh:2`、`docs/dependencies.json:21` |
| `docs/dependencies.json`、`docs/deployment.json` | 依赖声明与部署声明 | 文件本身 |
| `scripts/copy-migrations.mjs` | 构建时把迁移 SQL 复制到 `dist/server/db/migrations` | `scripts/copy-migrations.mjs` |

## 4. 命令

| 命令 | 内容 | 出处 |
| --- | --- | --- |
| `npm ci --no-audit --no-fund` | 安装依赖 | `.ai-delivery/features/001-v1/runtime/deployment.json:3` |
| `npm run lint` | 先运行 eslint，再分别对前端、服务端、测试、e2e 四套 tsconfig 做 `tsc --noEmit` 类型检查 | `package.json:8` |
| `npm run build` | 编译服务端到 `dist/server`，复制迁移 SQL，然后用 vite 构建前端到 `dist/web` | `package.json:9`、`vite.config.ts:7` |
| `npm start` | `node dist/server/main.js` | `package.json:10` |
| `npm run dev:server` / `npm run dev:web` | 开发模式：tsx watch 启动服务端；vite 开发服务器把 `/api`（含 ws）代理到 `localhost:8080` | `package.json:11-12`、`vite.config.ts:8` |
| `npm run test:unit` | vitest unit project（`server/test/unit/**/*.test.ts`） | `package.json:13`、`vitest.config.ts:6` |
| `npm run test:integration` | vitest integration project，需要真实 PostgreSQL；每次运行在临时 schema `it_<随机>` 中迁移和执行，结束后删除该 schema | `package.json:14`、`server/test/integration/harness.ts:15-40` |
| `npm run test:e2e` | Playwright 测试，目标地址取 `AIDH_SERVICE_WEB_URL`，未设置时用 `http://localhost:8080`；4 个 worker，Chromium | `package.json:15`、`playwright.config.ts:6-20` |
| 容器构建 | 多阶段 Dockerfile：先 `npm ci` 和 `npm run build`，再 `npm prune --omit=dev`；运行阶段以 UID 10001 运行，暴露 8080 端口 | `Dockerfile` |

## 5. 配置与依赖

### 5.1 环境变量

服务只从环境变量读取配置。出处：`server/src/config.ts:1`。

| 变量 | 含义 | 出处 |
| --- | --- | --- |
| `PORT` | 监听端口，默认 8080；监听地址为 `0.0.0.0` | `server/src/config.ts:32`、`server/src/main.ts:14` |
| `LOG_LEVEL` | 日志级别，默认 `info` | `server/src/config.ts:35` |
| `AIDH_DEP_GAME_DB_ADDRESS` | 数据库地址，格式为 `主机:端口`，不写端口时用 5432；必填 | `server/src/config.ts:10-14` |
| `AIDH_DEP_GAME_DB_DATABASE`、`AIDH_DEP_GAME_DB_USER` | 库名、用户名；必填 | `server/src/config.ts:19-20` |
| `AIDH_DEP_GAME_DB_PASSWORD` | 口令，未设置时按空串处理 | `server/src/config.ts:21` |
| `AIDH_DEP_GAME_DB_SSLMODE` | `disable`（默认）时不加密；其他值启用 TLS，且不校验服务端证书（`rejectUnauthorized: false`） | `server/src/config.ts:15,22`、`server/src/db/pool.ts:16` |
| `AIDH_DEP_GAME_DB_AUTH_MODE` | 只支持 `credential`（默认）；设成其他值时启动失败 | `server/src/config.ts:6-9` |
| `AIDH_SECRET_TEST_HOOKS_TOKEN_SHA256` | 测试造数令牌的 SHA-256 摘要，必须是 64 位十六进制；配置后才注册 `/api/test/*`，未配置时这些路径按不存在处理 | `server/src/config.ts:27-30`、`server/src/app.ts:118` |
| `AIDH_SERVICE_WEB_URL`、`AIDH_SECRET_E2E_HOOKS_TOKEN` | 仅端到端测试使用：被测地址和造数令牌 | `e2e/helpers.ts:4-5`、`playwright.config.ts:13` |
| `IT_LOG_LEVEL` | 仅集成测试使用：日志级别，默认 `silent` | `server/test/integration/harness.ts:25` |

### 5.2 外部依赖与机密

- `game-db`（PostgreSQL）：用来保存账号、会话、象棋对局结算记录和德州每手结算记录。接入字段为 ADDRESS、DATABASE、USER、PASSWORD（机密）、SSLMODE。建议以容器 `docker.io/library/postgres:16-alpine` 运行，存储 2Gi，口令由平台生成。开发和测试环境都使用真实实例。数据库用户需要有建 schema 和建表的权限。出处：`docs/dependencies.json:3-45`。
- 应用机密 `TEST_HOOKS_TOKEN_SHA256` 只在测试环境提供，生产环境不得提供。出处：`docs/dependencies.json:46-53`。
- 测试身份 `E2E_HOOKS_TOKEN`：放在请求头 `X-Test-Hooks-Token` 中，用来调用造数入口。出处：`docs/deployment.json:14-19`。

### 5.3 部署

- 只有一个服务 `web`：用 `Dockerfile` 构建，端口 8080，健康检查路径 `/healthz`，对外暴露。出处：`docs/deployment.json:3-12`。
- `/healthz` 会执行 `SELECT 1`，成功返回 `{status:"ok"}`，失败返回 503 和 `{status:"unavailable"}`。出处：`server/src/app.ts:74-81`。
- 运维错误日志规则：结构化字段 `level` 为 `error` 或 `fatal` 时，以及未捕获异常输出匹配 `^…Error: ` 时，都按 high 级别处理。出处：`docs/deployment.json:20-36`。
- 启动时会在 PostgreSQL advisory lock `727001` 保护下，按文件名顺序执行尚未执行的 `migrations/*.sql`，每个文件放在一个事务里，并把执行记录写入 `schema_migrations`。出处：`server/src/db/migrate.ts:9-36`、`server/src/main.ts:11`。

## 6. 数据模型

### 6.1 数据库表（`server/src/db/migrations/001_init.sql`）

| 表 | 字段与约束 | 出处 |
| --- | --- | --- |
| `users` | `id` bigserial 主键；`username` text 唯一；`password_hash` text；`score` integer 默认 0（象棋积分，可以为负）；`chip_balance` bigint 默认 1000（德州筹码余额，可以为负）；`created_at`。索引 `users_score_idx (score DESC, id)` | `001_init.sql:1-9` |
| `sessions` | `token_sha256` bytea 主键（库中只存令牌的 SHA-256，不存令牌本身）；`user_id` 引用 users，删除账号时级联删除；`created_at`；`expires_at`。索引 `sessions_user_idx` | `001_init.sql:11-17`、`server/src/auth/sessions.ts:9` |
| `xiangqi_games` | `game_id` uuid 主键（同一局只能结算一次）；`mode` 取 `online`/`computer`；`red_user_id`、`black_user_id`（删除账号时置空）；`winner` 取 `red`/`black`，和棋时为 NULL；`reason` 取 checkmate/stalemate/resign/timeout/disconnect/draw-agreed；`move_count`；`ended_at` | `001_init.sql:19-28` |
| `poker_hand_results` | 主键 (`hand_id` uuid, `user_id`)；`delta`（本手输赢）；`balance_after`（结算后余额）；`ended_at` | `001_init.sql:30-37` |
| `schema_migrations` | 迁移执行记录，由迁移器自动建立 | `server/src/db/migrate.ts:14` |

- bigint 列在读取时按 JS number 解析。出处：`server/src/db/pool.ts:4-5`。

### 6.2 内存状态（不持久化）

- `RoomRegistry`：保存房间 ID 到房间对象、用户到房间的映射，用来保证一人同时只在一个房间。房间 ID 为 10 位随机字符，取自 `[0-9A-Za-z]`。出处：`server/src/lobby/rooms.ts:35-91`。
- 测试造数队列：`pendingLayouts`（按用户保存下一局盲棋的排列）和 `pendingDecks`（按房间保存下一手德州的牌序）。出处：`server/src/context.ts:9-13`、`server/src/app.ts:49`。
- 象棋房间和德州牌桌的完整状态（棋盘、牌堆、计时器、牌局记录最多 50 条）都在内存中。出处：`server/src/xiangqi/room.ts:47-60`、`server/src/poker/table.ts:16,41-63`。

### 6.3 前端本地存储

- `sessionStorage` 中保存大厅最后选择的游戏（键 `deongame:lobbyGame`），以及登录态模块使用的结算提示键。出处：`web/src/pages/LobbyPage.tsx:35,45`、`web/src/auth.tsx:14,29,50`。

## 7. 接口

### 7.1 通用约定

- 错误响应体统一为 `{ error: { code, message, details } }`。错误码与 HTTP 状态码的对应：VALIDATION_FAILED 400、USERNAME_TAKEN 409、INVALID_CREDENTIALS 401、UNAUTHENTICATED 401、ALREADY_IN_ROOM 409、ROOM_NOT_FOUND 404、ROOM_FULL 409、NOT_IN_ROOM 403、INVALID_STATE 409、NOT_YOUR_TURN 409、ILLEGAL_MOVE 422、DRAW_LIMIT 409、NOT_ALLOWED_VS_COMPUTER 409、SEAT_TAKEN 409、ALREADY_SEATED 409、ILLEGAL_ACTION 422、TEST_HOOKS_DISABLED 404。出处：`server/src/errors.ts:3-21,47-49`、`server/src/contract.ts:8-27`。
- 框架抛出的其他 4xx 一律改写为 400 VALIDATION_FAILED，415 保持原状态码；未处理的异常返回 500 INTERNAL，并记一条 error 日志。`/api/*` 下不存在的路径返回 404 NOT_FOUND。出处：`server/src/app.ts:58-72,133-138`。
- 请求体上限为 64KB，WebSocket 单条消息上限为 4096 字节；Fastify 设置了 `trustProxy: true`。出处：`server/src/app.ts:36-41,56`。
- 认证方式：HttpOnly Cookie `sid`，`SameSite=Lax`；请求经 HTTPS 时加 `Secure`；有效期 30 天。令牌为 32 字节随机数（base64url）。除注册、登录、退出和 `/healthz` 外，接口都需要登录，未登录返回 401 UNAUTHENTICATED。出处：`server/src/auth/sessions.ts:4-24`、`server/src/auth/routes.ts:10-18`、`server/src/context.ts:26-30`。

### 7.2 REST 接口

| 方法与路径 | 说明 | 出处 |
| --- | --- | --- |
| `POST /api/auth/register` | 请求体 `{username, password, confirmPassword}`。用户名 2～16 个字符，只能是中文、英文字母、数字或下划线；密码 6～20 个字符；两次密码必须一致。校验不通过返回 400，`details.fields` 中给出逐字段原因；用户名已存在返回 409 USERNAME_TAKEN。成功后直接登录，返回 201 和 `Me` | `server/src/auth/routes.ts:21-31`、`server/src/auth/validate.ts` |
| `POST /api/auth/login` | 成功返回 200 和 `Me` 并设置 Cookie。用户名不存在和密码错误都返回 401 INVALID_CREDENTIALS；用户不存在时也会做一次同样耗时的散列计算 | `server/src/auth/routes.ts:33-42`、`server/src/auth/password.ts:33-34` |
| `POST /api/auth/logout` | 删除会话、清除 Cookie，返回 204 | `server/src/auth/routes.ts:44-48` |
| `GET /api/me` | 返回 `Me`：`{id, username, score, chipBalance, rank, currentRoom}`，其中 `rank` = 1 + 积分严格高于本人的人数 | `server/src/users/routes.ts:21-26`、`server/src/users/repo.ts:26-30`、`server/src/contract.ts:31-38` |
| `GET /api/leaderboard` | 返回 `{top, me}`。`top` 按积分从高到低取前 100 名，同分时按 id 排序，名次用 `RANK()`（同分同名次） | `server/src/users/routes.ts:28-33`、`server/src/users/repo.ts:32-38` |
| `GET /api/rooms?game=xiangqi\|poker` | 列出该游戏的联机房间（不含和电脑的对局），按创建时间倒序 | `server/src/lobby/routes.ts:35-40`、`server/src/lobby/rooms.ts:76-81` |
| `POST /api/rooms` | 请求体 `{game}`，开房间，返回 201 和 `RoomSummary`；已经在其他房间中时返回 409 ALREADY_IN_ROOM（`details.currentRoom` 给出所在房间） | `server/src/lobby/routes.ts:17-25,42-56` |
| `POST /api/rooms/:roomId/join` | 加入联机房间；已经是成员时直接返回摘要；房间满员或不在等待状态时返回 409 ROOM_FULL | `server/src/lobby/routes.ts:58-70` |
| `POST /api/computer-games` | 新建并立即开始一局和电脑的盲棋，返回 201 | `server/src/lobby/routes.ts:72-83` |
| `POST /api/rooms/:roomId/leave` | 离开当前房间，返回 204 | `server/src/lobby/routes.ts:85-92` |
| `GET /api/rooms/:roomId/state` | 返回成员视角的房间视图（`XiangqiView` 或 `PokerView`）；不是成员时返回 403 | `server/src/lobby/routes.ts:94-97` |
| `POST /api/rooms/:id/xiangqi/ready` | 准备（联机房间处于 ready 状态时可用），双方都准备后开局 | `server/src/xiangqi/routes.ts:17-21`、`server/src/xiangqi/room.ts:208-214` |
| `POST /api/rooms/:id/xiangqi/move` | 请求体 `{from, to}`，使用 ICCS 坐标（如 `b0`）；返回最新视图。走法不合法时返回 422 ILLEGAL_MOVE，`details.reason` 为 not-own-piece、no-piece、pattern、blocked、self-check、kings-facing 或 own-piece-at-target | `server/src/xiangqi/routes.ts:22-27`、`server/src/contract.ts:58-65` |
| `POST /api/rooms/:id/xiangqi/resign` | 认输 | `server/src/xiangqi/routes.ts:28-32` |
| `POST /api/rooms/:id/xiangqi/draw-offer` / `draw-response {accept}` | 提和、回应提和。和电脑对局时不能提和，返回 409 NOT_ALLOWED_VS_COMPUTER | `server/src/xiangqi/routes.ts:33-42`、`server/src/xiangqi/room.ts:232-260` |
| `POST /api/rooms/:id/xiangqi/rematch` | 终局后再来一局：和电脑的对局立即重开；联机对局回到准备状态 | `server/src/xiangqi/routes.ts:43-47`、`server/src/xiangqi/room.ts:262-273` |
| `POST /api/rooms/:id/poker/sit` | 请求体 `{seat: 1..9}`，入座；座位已有人返回 409 SEAT_TAKEN，本人已在座返回 409 ALREADY_SEATED | `server/src/poker/routes.ts:16-20`、`server/src/poker/table.ts:162-173` |
| `POST /api/rooms/:id/poker/action` | 请求体 `{type: fold\|check\|call\|raise\|allin, amount?}`，`raise` 时 `amount` 表示本轮加注到的总额。不合法时返回 422 ILLEGAL_ACTION，`reason` 为 cannot-check、nothing-to-call、raise-too-small、raise-exceeds-stack 或 betting-closed | `server/src/poker/routes.ts:21-25`、`server/src/poker/table.ts:174-196`、`server/src/poker/hand.ts:6` |
| `GET /healthz` | 健康检查（见 5.3） | `server/src/app.ts:74-81` |

### 7.3 测试造数接口（只有配置了令牌摘要时才存在）

所有请求必须带请求头 `X-Test-Hooks-Token`，服务端用其 SHA-256 与配置的摘要做常量时间比较；不符时返回 404。出处：`server/src/testhooks/routes.ts:9-18`。

- `POST /api/test/xiangqi/next-layout {username, red[15], black[15]}`：指定该用户下一局盲棋的盖子排列，只生效一次。出处：`server/src/testhooks/routes.ts:20-30`、`server/src/xiangqi/room.ts:302-312`。
- `POST /api/test/poker/next-deck {roomId, cards[52]}`：指定该房间下一手的牌序。出处：`server/src/testhooks/routes.ts:32-40`、`server/src/poker/table.ts:243-244`。
- `DELETE /api/test/users/:username`：先让该用户离开房间，再删除账号。出处：`server/src/testhooks/routes.ts:42-55`。

### 7.4 WebSocket `/api/ws`

- 建立连接时检查 `Origin`：如果带了该请求头，其 host 必须等于 `X-Forwarded-Host` 或 `Host`，否则以 4403 关闭；用 Cookie 认证，失败时以 4401 关闭。认证完成之前收到的消息会先缓存，认证后再处理。出处：`server/src/app.ts:84-111`。
- 客户端消息：`{type:"subscribe", channel:"lobby", game}` 或 `{type:"subscribe", channel:"room", roomId}`。每条连接同一时间只订阅一个频道。出处：`server/src/contract.ts:182-184`、`server/src/realtime/hub.ts:6,74-90`。
- 服务端消息：`lobby`（房间列表）、`room`（按观看者裁剪后的完整房间快照）、`me`（积分或余额变化后推送）、`room-closed`（原因 `dissolved` 或 `closed`）。出处：`server/src/contract.ts:186-190`、`server/src/realtime/hub.ts:128-166`。
- 心跳：服务端每 15 秒发送一次 ping，上一轮没有回应的连接会被终止。某用户对某房间的订阅连接数从 0 变为非 0（或反之）时，视为在线状态变化，并通知房间。出处：`server/src/realtime/hub.ts:22-26,59-72,100-116`。
- 前端断线后按 1、2、5 秒……的间隔重连，并重新订阅。出处：`web/src/ws.ts:6`。

## 8. 业务规则（按代码实现）

### 8.1 账号与积分

- 密码用 scrypt 散列（N=16384，r=8，p=1，32 字节，16 字节随机盐），存储格式为 `scrypt$N$r$p$salt$hash`；比对时使用 `timingSafeEqual`。出处：`server/src/auth/password.ts:3-31`。
- 新账号的象棋积分为 0，德州筹码余额为 1000，两者是独立的列。出处：`server/src/db/migrations/001_init.sql:5-6`。
- 象棋结算在一个事务里完成：先写入 `xiangqi_games`，主键冲突时视为已结算，直接跳过；然后胜方 +10、负方 −10，和棋双方都为 0。电脑一方没有账号，不结算；积分没有下限。出处：`server/src/users/repo.ts:54-87`。
- 德州每手结束后，在一个事务里把每位本手参与者的输赢（`delta = 赢得 − 投入`）计入 `chip_balance`，并写入 `poker_hand_results`；余额没有下限。出处：`server/src/users/repo.ts:89-122`、`server/src/poker/hand.ts:399`。
- 结算完成后推送 `me` 消息和房间快照。出处：`server/src/xiangqi/room.ts:445-470`、`server/src/poker/table.ts:385-404`。

### 8.2 房间与大厅

- 每个用户同一时间只能在一个房间（含和电脑的对局）中。出处：`server/src/lobby/rooms.ts:4`、`server/src/lobby/routes.ts:17-25`。
- 象棋房间容量为 2，只有状态为 `waiting` 且不足 2 人时可以加入；德州房间容量为 9，入座人数不足 9 时可以加入（加入后先作为成员观看，需要再入座）。出处：`server/src/xiangqi/room.ts:86-101,139-145`、`server/src/poker/table.ts:86-107`。
- 象棋房间状态依次为 `waiting`、`ready`、`playing`、`ended`；德州房间在列表中的状态为 `poker-waiting`、`poker-playing` 或 `full`。出处：`server/src/contract.ts:43`、`server/src/poker/table.ts:102`。
- 象棋：开房者在 `waiting` 或 `ready` 状态下离开时，房间解散，并向其他成员推送 `room-closed: dissolved`；其他情况下离开时，留下的人成为房主，房间回到 `waiting`。对局进行中离开按认输处理。和电脑的对局在玩家离开时直接移除。出处：`server/src/xiangqi/room.ts:147-187`。
- 德州：开房者自动坐 1 号座。房主离开后，由下一位在座玩家（没有在座玩家时取其他成员）接任；最后一人离开时房间移除。出处：`server/src/poker/table.ts:74-75,112-140`。

### 8.3 中国象棋盲棋（揭棋）

- 坐标使用 ICCS：file 为 a～i，rank 为 0～9，红方在 0～4 行；棋盘是 90 格数组。出处：`server/src/xiangqi/board.ts:1`。
- 开局：将帅明放在 e0/e9。双方各 15 枚暗子放在标准开局的 15 个位置上（`XIANGQI_COVER_SQUARES_RED/BLACK`），真实身份为 2 车 2 马 2 象 2 士 2 炮 5 兵，用 `crypto.randomInt` 对每方各自做一次 Fisher–Yates 洗牌。出处：`server/src/xiangqi/setup.ts:9-56`、`server/src/contract.ts:192-193`。
- 每局开局时随机决定双方红黑，红方先走。出处：`server/src/xiangqi/room.ts:298-301,316`。
- 走法：暗子按所在格的开局棋子类型（`positionType`）走，明子按真实类型走。暗子走完第一步后在落点翻开。出处：`server/src/xiangqi/board.ts:87-91`、`server/src/xiangqi/rules.ts:181-206`。
- 翻开后的象（相）不受河界限制，但仍检查塞象眼；翻开后的士（仕）不受九宫限制。暗子按士走第一步时只能在本方九宫内。兵是否已过河按当前位置判断，过河后可以横走。将帅只能在九宫内走。出处：`server/src/xiangqi/rules.ts:55-70`。
- 合法性检查还包括：蹩马腿、炮架、直线阻挡、落点有己方棋子、走后己方被将军、将帅对脸。没有合法走法时，被将军判为 checkmate，否则判为 stalemate（困毙）。出处：`server/src/xiangqi/rules.ts:29-206`、`server/src/contract.ts:58-65`。
- 信息可见性：发给玩家的视图中，暗子的 `type` 为 null，只给出 `positionType`。被吃掉的棋子记录真实身份和 `wasCovered`，双方都能看到。出处：`server/src/xiangqi/board.ts:97-117`、`server/src/xiangqi/rules.ts:201`、`server/src/xiangqi/room.ts:126-132`。
- 限时：每步 60 秒，超时判负（`timeout`）。对局中掉线（该用户对该房间没有任何订阅连接）超过 60 秒判负（`disconnect`），期间回来则取消计时。出处：`server/src/xiangqi/room.ts:12-13,335-348,395-405,189-199`。
- 提和：只能在联机对局中提出，每方每局 3 次，30 秒内没有回应视为拒绝；同一时间只能有一个提和在等待回应。出处：`server/src/xiangqi/room.ts:14-15,232-260,386-393`。
- 电脑对手：使用迭代加深的 alpha-beta 搜索（`maxDepth: 3`，`timeMs: 1000`），只读取公开棋盘，暗子按身份池的平均价值估值。落子前至少等待 `computerDelayMs`（默认 800 毫秒）。只有一个难度档位。出处：`server/src/xiangqi/ai.ts:1-125`、`server/src/xiangqi/room.ts:350-361`、`server/src/app.ts:50`。

### 8.4 德州扑克

- 无限注玩法；小盲 5、大盲 10；最多 9 个座位，至少 2 人在座时自动开始一手。出处：`server/src/poker/table.ts:10-15,213-216`、`server/src/poker/hand.ts:34-37`。
- 入座时带入 `BUY_IN = 1000` 作为桌上筹码，不检查、也不扣减账号余额；一手进行中入座的玩家从下一手开始参与。出处：`server/src/poker/table.ts:206-212`。
- 每手开始时，桌上筹码为 0 的在座玩家自动补到 1000，**余额不另扣**（代码注释与牌局记录文字都写明“余额不另扣”）。账号余额只按每手的输赢变化。出处：`server/src/poker/table.ts:222-233`、`server/src/users/repo.ts:89-122`。
- 首手庄家随机，之后按顺时针轮转。牌堆用 `crypto.randomInt` 做 Fisher–Yates 洗牌，测试环境可以指定牌序。出处：`server/src/poker/table.ts:239-244`、`server/src/poker/cards.ts:31-41`。
- 每手依次经过翻牌前、翻牌、转牌、河牌和摊牌；可以弃牌、过牌、跟注、加注、全下；全下以桌上筹码为上限。系统计算主池和边池，从 7 张牌中枚举出最好的 5 张比较牌型；平分底池时，多出的零头按庄家之后的顺时针顺序分配；没人跟注的超出部分退回（结果中标为 `refund`）。出处：`server/src/poker/hand.ts`、`server/src/poker/evaluator.ts:53-54`、`server/src/poker/hand.ts:354-386`、`server/src/poker/table.ts:349-354`。
- 限时：每次行动 30 秒，超时后能过牌就自动过牌，否则自动弃牌。掉线只影响显示，不单独计时，同样按 30 秒行动限时处理。一手进行中离开牌桌按本手弃牌处理。两手之间间隔 5 秒。出处：`server/src/poker/table.ts:13-14,117-123,143-146,272-298`、`server/src/poker/hand.ts:200-212`。
- 底牌只对本人可见；摊牌时，仍在争夺底池的玩家底牌公开。出处：`server/src/poker/table.ts:441-447`。

## 9. 前端页面

| 路由 | 页面 | 出处 |
| --- | --- | --- |
| `/` | 根据是否登录跳转到 `/lobby` 或 `/login` | `web/src/App.tsx:35-39,46` |
| `/login` | 登录和注册（标签页切换） | `web/src/App.tsx:47`、`web/src/pages/LoginPage.tsx:104` |
| `/lobby` | 大厅：切换游戏、房间列表（可以只看可加入的房间）、开房间、加入房间、和电脑下一局；通过 WebSocket 订阅 lobby 频道实时刷新 | `web/src/pages/LobbyPage.tsx:57,164-246,305-332` |
| `/xiangqi/:roomId` | 盲棋对局：棋盘、双方信息、倒计时、对手连接状态、提和、认输、再来一局 | `web/src/pages/XiangqiPage.tsx` |
| `/poker/:roomId` | 德州牌桌：座位、公共牌、底池（分主池和边池）、行动倒计时、桌上筹码与账号余额、牌局记录、本手结果 | `web/src/pages/PokerPage.tsx:40,173-329` |
| `/leaderboard` | 积分排行榜（按象棋积分）：前三名领奖台、榜单、我的名次 | `web/src/pages/LeaderboardPage.tsx:20-76` |
| `/me` | 个人信息：象棋积分、德州筹码余额及计分说明 | `web/src/pages/ProfilePage.tsx` |

- 除 `/` 和 `/login` 外的页面都需要登录，未登录时跳转到 `/login`；页面顶部栏显示导航、象棋积分和德州筹码余额（负数用 `neg` 样式显示）。出处：`web/src/App.tsx:21-33,48-52`、`web/src/components/TopBar.tsx:44-57`。
- 接口返回 401 UNAUTHENTICATED 时，前端派发 `deongame:unauthenticated` 事件。出处：`web/src/api.ts:30`。
- 棋子显示用字：红方为车马相仕帅炮兵，黑方为車馬象士将砲卒。出处：`web/src/components/pieces.ts:3-5`。
- 页面语言为 zh-CN。出处：`web/index.html:2`。

## 10. 安全、日志与约定

- 日志每行一条 JSON，`level` 以文字输出。以下字段会被脱敏为 `[redacted]`：Cookie、Authorization、`x-test-hooks-token` 请求头，以及 `password`、`confirmPassword`。出处：`server/src/log.ts:3-14`。
- 业务事件日志包括 `user_registered`、`room_created`、`settlement_failed`、`unhandled_error`、`startup_failed` 等，只记录 ID 和代码，不记录口令。出处：`server/src/auth/routes.ts:29`、`server/src/lobby/routes.ts:54`、`server/src/xiangqi/room.ts:468`、`server/src/poker/table.ts:401`、`server/src/app.ts:70`、`server/src/main.ts:32`。
- 所有对局判定（走子合法性、发牌、计时、结算）都在服务端完成；客户端看到的是按观看者裁剪后的快照（暗子身份和他人底牌不下发）。出处：`server/src/realtime/hub.ts:6`、`server/src/xiangqi/board.ts:97-117`、`server/src/poker/table.ts:441-447`。
- 前端类型直接从 `server/src/contract.ts` 引用，与服务端共用同一份接口契约。出处：`web/src/api.ts:1`、`web/src/ws.ts:2`。
- 代码注释中用 FR-xxx、A-xx、LF-xxx、SEC-xxx 编号指向规格中的条目，用“编码计划 x.y”指向编码计划中的章节。出处：如 `server/src/poker/table.ts:29,170,443`、`server/src/config.ts:1`。

## 11. 测试

- 单元测试（`server/test/unit/`）覆盖：注册校验、盲棋开局排列、走子规则、电脑对手、象棋计时、象棋离开房间、德州牌与洗牌、牌型评估、单手牌状态机、德州计时、结果文字。出处：`server/test/unit/*.test.ts`。
- 集成测试（`server/test/integration/`）在进程内用随机端口启动应用，连接真实 PostgreSQL 的临时 schema，覆盖认证、大厅、象棋、德州。出处：`server/test/integration/harness.ts:15-40`、`server/test/integration/*.test.ts`。
- 端到端测试（`e2e/`）覆盖认证、大厅、排行榜、德州筹码、单手牌、牌桌显示、德州超时、象棋和电脑对局、联机对局、规则、计分、象棋超时，通过造数入口固定盲棋排列和牌序。出处：`e2e/*.spec.ts`、`e2e/helpers.ts:4-5`。

## 12. 已知限制（代码现状）

- 房间和对局只在单个进程的内存中：服务重启后所有房间和进行中的对局都会丢失，未结束的对局不会结算；服务不能水平扩展为多实例。出处：`server/src/lobby/rooms.ts:4`、`docs/deployment.json:6`。
- 没有找回密码、修改密码和第三方登录；会话过期后的记录不会被清理（代码中没有删除过期会话的逻辑，只在退出登录时删除会话）。出处：`server/src/auth/routes.ts`、`server/src/auth/sessions.ts:20-29`。
- 德州扑克没有电脑玩家；象棋电脑对手只有一个难度档位。出处：`server/src/poker/table.ts`、`server/src/xiangqi/room.ts:357`。
- 数据库 TLS 连接不校验服务端证书。出处：`server/src/db/pool.ts:16`。
