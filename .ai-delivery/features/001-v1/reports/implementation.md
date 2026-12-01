# DeonGame V1 实现报告

依据：已批准编码计划 `plan.md`（第 1～14 节）、意图第 3 版、规格 `spec.md`、已批准原型 `prototype/`、项目宪章。

## 进度

- 已完成：
  - M0 脚手架：`package.json`、`tsconfig*.json`、vite / vitest / playwright / eslint 配置、`Dockerfile`（两阶段，`USER 10001`）、配置只读环境变量、pino 单行 JSON 日志（`level` 为文字）、启动时在 advisory lock 下迁移、`/healthz`。
  - M1 账号：注册 / 登录 / 退出 / 会话（HttpOnly Cookie，库中只存令牌摘要）/ `/api/me`；登录注册页、顶部栏、我的信息页。
  - M2 大厅与房间：房间注册表与一人一房、开房 / 加入 / 离开 / 和电脑、满员拒绝、WebSocket 中枢与大厅推送；大厅页（两张游戏卡片、房间列表与筛选、开房弹窗、提示条、右侧我的信息与排行榜摘要）。
  - M3 盲棋规则引擎（开局打乱、按位置类型的首步、翻开、相仕不受河界与九宫限制、将军 / 对脸 / 将死 / 困毙）。
  - M4 象棋联机房间（准备、随机红黑、走棋、推送、提和、认输、离开、结果、再来一局、结算写库）与象棋页面。
  - M5 限时与掉线（步时 60 秒、掉线 60 秒、提和 30 秒）。
  - M6 电脑对手（只读公开快照，迭代加深 α-β，深度 3、时限 1 秒）。
  - M7 排行榜页（领奖台、并列名次、固定在底部的“我的名次”、刚结算后的“原 → 新”提示）。
  - M8 德州牌局引擎（发牌、盲注、四轮下注、最小加注、边池、7 选 5 牌型比较与平分）。
  - M9 德州牌桌（入座带入 1000、自动开局与 5 秒间隔、每手结算到余额、补码、离开即弃牌、30 秒自动过牌 / 弃牌）与德州页面。
  - M10 造数入口与端到端用例全集（34 条）；对照原型逐页截图（`reports/screenshots/LF-001.png`～`LF-018.png`）。
  - 退回修复（第 8 步 functionalTests[0] 退出码 127）：端到端运行命令改为自带安装依赖，见下文“退回修复：端到端运行命令”。
- 正在做：无。
- 剩余：无（容器镜像构建与测试环境部署由平台在准备测试环境时进行，本会话没有 Docker 守护进程，未构建镜像）。
- 关键决定：见下文“实现中自定的事项”。
- 下一步：交给第 8 步准备测试环境。

## 本次实际运行的验证（本地，Agent Pod）

| 类别 | 命令 | 结果 | 用时 |
|---|---|---|---|
| 静态检查 | `npm run lint` | 通过（eslint + 4 份 tsconfig 的类型检查） | 约 8 秒 |
| 构建 | `npm run build` | 通过 | 约 3 秒 |
| 单元测试 | `npm run test:unit` | 10 个文件、109 条通过 | 约 2 秒 |
| 集成测试 | `npm run test:integration` | 4 个文件、27 条通过（连接 dev 的 `game-db`，临时 schema 用后删除） | 约 7 秒 |
| 端到端 | `npm run test:e2e`（对着本机 `http://localhost:8080`，服务连 dev 数据库，造数令牌为本机临时生成） | 34 条全部通过，4 个 worker | 约 1.7 分钟 |
| 退回修复：端到端运行命令（修改前） | 无 `node_modules` 时 `npm run test:e2e` | 失败，退出码 127，`playwright: not found`（与平台日志相同） | 约 1 秒 |
| 退回修复：端到端运行命令（修改后） | 删除 `node_modules` 后执行新的 `functionalTests[0]`：`npm ci --no-audit --no-fund && npm run test:e2e`（对着本机服务） | 34 条全部通过，退出码 0；服务日志无 error/fatal | 约 2 分钟（含安装依赖） |
| 退回修复：回归 | `npm ci`、`npm run lint`、`npm run build`、`npm run test:unit`、`npm run test:integration` | 全部通过（109 条单元、27 条集成） | 约 24 秒 |

端到端运行期间服务日志中没有 `level=error/fatal` 的行。本地端到端用的造数令牌是本会话临时生成的随机值，不是项目机密；测试环境需由技术负责人按计划 8.4 提供 `E2E_HOOKS_TOKEN` 与其 SHA-256 摘要 `TEST_HOOKS_TOKEN_SHA256`。

未运行：容器镜像构建（本环境没有 Docker 守护进程，由平台 ACR Tasks 构建）；测试环境上的端到端与冒烟（由平台在第 8 步执行）。

## 验收标准 → 测试

| 验收标准 | 单元 / 集成 | 端到端 |
|---|---|---|
| AC1、AC-017 | `validate.test.ts`、`auth.test.ts` | `auth.spec.ts`（3 条） |
| AC2、AC-018 | `lobby.test.ts` | `lobby.spec.ts`（4 条） |
| AC3、AC-019 | `lobby.test.ts`、`xiangqi.test.ts` | `xiangqi-online.spec.ts` 第 1、2 条 |
| AC4、AC-020 | `xiangqi-ai.test.ts`、`xiangqi.test.ts` | `xiangqi-computer.spec.ts` |
| AC5、AC-025 | `xiangqi-setup.test.ts`、`xiangqi.test.ts`（快照中盖子 `type` 恒为 null） | `xiangqi-online.spec.ts` 第 1、3 条 |
| AC6 | `xiangqi-rules.test.ts` | `xiangqi-online.spec.ts` 第 4 条 |
| AC7 | `xiangqi-rules.test.ts`、`xiangqi.test.ts` | `xiangqi-online.spec.ts` 第 5 条 |
| AC8 | `xiangqi-rules.test.ts` | `xiangqi-rules.spec.ts` 第 1 条 |
| AC9、AC-021 | `xiangqi.test.ts`、`xiangqi-timers.test.ts` | `xiangqi-scoring.spec.ts`（7 条，含将死） |
| AC10、AC-022 | `poker-evaluator/hand.test.ts`、`poker.test.ts` | `poker-hand.spec.ts`（3 条） |
| AC11、AC12、AC-023 | `poker.test.ts` | `poker-chips.spec.ts`（2 条） |
| AC13 | `xiangqi.test.ts` | `xiangqi-rules.spec.ts` 第 2 条 |
| AC14、AC-024 | `xiangqi.test.ts`（排行榜顺序） | `leaderboard.spec.ts` |
| AC15 | `xiangqi-timers.test.ts`（假时钟） | `xiangqi-timeout.spec.ts`（3 条，真实等待 60 秒） |
| AC16 | `poker-timers.test.ts`（假时钟） | `poker-timeout.spec.ts`（3 条，真实等待 30 秒） |
| LF-001～LF-018 | — | 截图 `reports/screenshots/`（桌面 1366×900）；手机宽 390 与 1024 宽另行查看，无横向滚动 |

## 实现中发现并修复的缺陷

1. **WebSocket 开连即发的订阅会丢失**（大厅列表不自动刷新）。根因：`/api/ws` 处理函数先异步查会话再挂消息监听，期间到达的 `subscribe` 被丢弃。先补集成测试“a subscribe sent immediately on open is not lost”，修改前失败（5 次中第 1 次即收不到 `lobby` 推送），修改后通过；修复为认证期间缓存消息、认证后交给中枢。
2. **德州牌桌提示条挡住上方座位**，无法点击 4、5、6 号等空座入座。端到端 `poker-chips` 首条用例在修改前因“note intercepts pointer events”失败；把提示条移到桌面内部并设为不拦截点击后通过。
3. **全下后离开牌桌未视为弃牌**（FR-070）。先补单元测试“a forced fold of an all-in player forfeits…”，修改前失败（状态仍为 all-in），修改后通过；同时让全下的玩家离开时也弹出确认。
4. 规则引擎初版让**盖着的仕第一步可以走出九宫**（d0→c1），与 FR-023“按位置类型的正常走法”不符；该引擎测试也按错误行为写成 46 种开局走法。已把该测试改为标准的 44 种并断言 d0→c1 被拒（修改前失败），再修正引擎。

## 退回修复：端到端运行命令

- 症状：准备测试环境时 `functionalTests[0]`（`npm run test:e2e`）退出码 127，`sh: 1: playwright: not found`，重跑一次仍失败。
- 判断：用例本身无误，产品也无误；是运行命令的问题。平台执行 `functionalTests` 时是全新检出，不先运行 `developerSetupCommands`（`npm ci`），没有 `node_modules`，`playwright` 命令不存在。
- 复现：在没有 `node_modules` 的工作区以 `bash -euo pipefail` 执行 `npm run test:e2e`，同样退出码 127、`playwright: not found`（修改前）。
- 修改：`runtime/deployment.json` 的 `functionalTests` 改为 `npm ci --no-audit --no-fund && npm run test:e2e`；`plan.md` 第 8 节命令表同步更新（非实质偏离：依赖、用例与证明方式不变）。没有改任何用例。
- 修改后：删除 `node_modules` 后执行新命令，结果见“本次实际运行的验证”中的退回修复一条。

## 实现中自定的事项

**会影响结果的数值与规则**

- 登录会话有效期 30 天（计划第 1 节 / A-15）；同一账号可在多个浏览器同时登录，仍受一人一房约束。
- 电脑对手搜索深度 3、单步时限 1 秒（计划写 1.5 秒；缩短以减少单进程阻塞），落子前至少等 0.8 秒。
- 象棋提和弹窗在对方提和期间照常计算步时；提和被拒（含 30 秒未回应）后，提和方看到“对方拒绝了和棋，对局继续”。
- 德州：单挑时庄家下小盲；全下的玩家离开牌桌同样视为弃牌、放弃底池（FR-070 的延伸）；`全下 N` 的 N 为当前剩余的桌上筹码（已下的盲注不计在内）。
- 排行榜“刚结算后”的“积分 原 → 新，名次 原 → 新”提示：在同一浏览器标签页中、结算后 10 分钟内打开排行榜时显示。
- 和电脑对局的名称为“〈用户名〉和电脑的对局”（不出现在房间列表，只用于提示条与页头）。
- 联机房间在对局结束后一方离开时，留下的玩家成为房主，房间名改为“〈新房主〉的房间”，回到等待对手。

**按这类产品惯例做的辅助显示与操作**

- 加载中显示转圈与“加载中…”；房间列表为空时显示“现在还没有房间”（筛选后为空时显示“现在没有可加入的房间”），并提供“开一个房间”“先和电脑下一局”。
- 按钮在请求进行中禁用；不可用时为灰色（原型样式）。
- 实时连接断开 1.5 秒以上时，页面底部显示“连接已断开，正在重新连接…”，重连后自动消失。
- 大厅：自己所在的房间在列表中显示“回到房间”；游戏卡片显示进行中的桌数；排行榜摘要在自己不在前 5 名时另起一行显示自己的名次。
- 大厅中房主离开导致房间解散时，留下的玩家回到大厅并看到“房主已离开，房间已解散”的提示。
- 象棋：选中棋子后显示可落点（圆点，吃子为圆圈）；最后一步的起点与落点有标记；翻开时有翻转动画；结果弹窗关闭后可“查看棋盘”，并在右侧显示“再来一局 / 返回大厅”；对手暂时离开房间画面但对局未开始时显示“暂时离开了房间画面”。
- 德州：座位上显示庄家“D”、小盲 / 大盲标记、本轮下注筹码、最近一次操作；轮到者有倒计时进度条；底池在有边池时注明“主池 / 边池”金额；牌局记录新的在上；自己的座位始终显示在桌子下方中间。
- 窄屏（≤1180 宽）象棋页改为棋盘 + 右侧信息栏；手机宽（≤900）改为单列：对手信息在棋盘上方、自己的在下方。

**与原型不同之处**

- 原型的说明条与“已定 Rn”标记不进入产品画面（规格要求）。
- 象棋页走棋记录、德州牌局记录的条目文字由真实对局生成，与原型示例文字不同；德州牌局记录按新到旧排列（原型为旧到新），便于看到最新操作。
- 原型中“对手已加入”与“对方掉线”是象棋页的两个画面；产品中掉线显示在对手信息卡内（“已掉线，60 秒内未回来判负 N”），与原型位置一致。

**范围外记录（未做）**

- 登录接口限流（计划风险 R-6）、对局持久化（R-1）、多副本（R-2）按计划不做。

## 冒烟用例更新

无（项目还没有冒烟集，本次是全新建设）。

### 实现中自定的事项（退回修复：端到端运行命令）

- 无。仅把 `functionalTests` 的命令改为先安装依赖再运行（`npm ci --no-audit --no-fund && npm run test:e2e`），没有改动任何用例、产品行为或数值。
