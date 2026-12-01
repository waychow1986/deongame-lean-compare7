# DeonGame V1 独立测试报告（第 9 步 · verify · 第 2 轮 · recheck）

- 测试环境：`AIDH_SERVICE_WEB_URL`（服务 `web`，候选提交 `6a994a16`），`/healthz` 返回 200。
- 依据：意图第 3 版（AC1～AC16）、规格 `spec.md`（AC-001～AC-025、LF-001～LF-018、FR / A-xx）、已批准原型 `prototype/`、编码计划 `plan.md` 第 6 节接口契约与第 8 节可测性约定；实现报告“核验退回修复”。
- 方法：Playwright（Chromium）临时脚本放在仓库外 `/tmp/vt2/`，每名玩家一个独立浏览器上下文；纯数据规则经公开接口 `/api/*` 验证并保存返回；特定局面用可测性约定 6.7 的造数入口（令牌来自 `AIDH_SECRET_E2E_HOOKS_TOKEN`，未写入任何文件）。本轮测试账号前缀 `vr`，每条使用自己注册的账号。
- 本轮证据文件名以 `r2-` 开头；第 1 轮的证据保留在 `evidence/` 中，仅在沿用的条目里引用。

## 本轮要判定的条目（recheck）

recheck 第 2 轮共 20 项：第 1 轮的 4 项不达标（AC-024、LF-013、LF-016、LF-017），以及意图验收标准 AC1～AC16（第 1 轮报告以规格编号 AC-001～AC-016 “=ACn” 给出结论，结果信封未按意图编号列出，平台按无法验证列出；本轮在新候选上按意图编号逐条重新亲手验证）。其余条目（AC-017～AC-023、AC-025，LF-001～LF-012、LF-014、LF-015、LF-018）沿用第 1 轮结论（见文末“沿用第 1 轮的结论”）。

| 编号 | 考什么 | 风险 | 预期结果（出处） |
|---|---|---|---|
| AC1 | 注册、登录、错误密码被拒、用户名不能重复 | 高 | 注册后进入大厅；正确密码登录进入大厅；错误密码 / 不存在用户提示“用户名或密码错误”且留在登录页；重复用户名提示“该用户名已被注册”且不覆盖原账号（意图 AC1、FR-001～FR-004） |
| AC2 | 开房、他人看到并加入、满员不能加入 | 高 | 开房后另一人不刷新即在列表看到并能加入；象棋 2/2、德州 9 人在座后第 3 / 第 10 人被拒（ROOM_FULL），列表显示“已满”（意图 AC2、FR-010～FR-013） |
| AC3 | 联机对局对方不刷新即看到这步棋 | 高 | 一方走棋后另一方页面不刷新显示新局面与“轮到你走棋”（意图 AC3） |
| AC4 | 不等人和电脑下盲棋，电脑每步合法 | 高 | 点“和电脑下一局”立即开局；电脑自动走棋；每步都在走前局面的合法走法集合内（意图 AC4、FR-040～FR-042） |
| AC5 | 开局将帅明放、15 盖子、随机且多局不同 | 高 | e0/e9 帅将明放；每方 15 个盖子在标准位、外观相同、身份不可见（type=null）；多局翻开身份序列不同、颜色只属本方（意图 AC5、FR-021） |
| AC6 | 盖子首步按位置类型走，不符被拒 | 高 | 马位按车走、仕位直走、兵位横走 / 两格、车位斜走等被拒（422 pattern，棋盘不变）；按位置类型走成功（意图 AC6、FR-022、FR-023） |
| AC7 | 首步后立即翻开，之后按真实身份走 | 高 | 落点立即显示真实身份，双方可见；之后按真实身份走法（如炮位实为马，之后按马走、直走被拒）（意图 AC7、FR-024、FR-025） |
| AC8 | 翻开的相、仕可过河并在对方半场继续走 | 高 | 相走田过河、在对方半场再走田；仕斜走出九宫过河、继续斜走（意图 AC8、FR-025） |
| AC9 | 胜 +10 负 −10 和 0；和电脑同样；可负；自己的信息可见 | 高 | 认输 / 将死 / 超时 / 掉线：胜 +10、负 −10；同意和棋双方不变；和电脑同样计分、可减到负数；顶部栏与“我的”显示新积分（意图 AC9、FR-050～FR-052） |
| AC10 | 德州 2～9 真人、正常一手、牌型比较、平分 | 高 | 盲注 5/10，各自只见自己底牌；四轮下注；可弃 / 过 / 跟 / 加 / 全下；摊牌大者赢，相同平分（意图 AC10、FR-061～FR-063） |
| AC11 | 余额 1000 且独立；入座带 1000；全下上限；每手计入余额 | 高 | 新号余额 1000、积分 0；入座桌上 1000、余额不变；全下额 = 桌上筹码；每手后余额 = 原 + 输赢（意图 AC11、FR-064～FR-066） |
| AC12 | 余额 ≤0 仍可入座带 1000，可继续变负 | 高 | 余额 0 / 负数入座不被阻止、桌上 1000；再输余额继续下降（意图 AC12、FR-067、FR-071） |
| AC13 | 被吃盖子双方都看到身份 | 高 | 吃掉盖子后双方“被吃的棋子”显示真实身份带“盖”（意图 AC13、FR-026） |
| AC14 | 排行榜按积分高到低，结算后变化 | 中 | 降序、并列名次；结算后积分与名次变化（意图 AC14、FR-080、FR-081） |
| AC15 | 象棋超时或掉线判负并结算 | 高 | 60 秒不走 → 超时判负 ±10；掉线 60 秒未回 → 判负 ±10；60 秒内回来继续（意图 AC15、假设 8） |
| AC16 | 德州超时或掉线自动过牌 / 弃牌 | 高 | 30 秒不行动：能过牌则自动过牌，否则自动弃牌，记录标“系统自动”，牌局继续（意图 AC16、FR-069） |
| AC-024 | 排行榜前 100 名、并列、自己的名次固定在底部 | 中 | 前 100 行；并列名次；“我的名次”在列表可见区域底部、打开即可见、滚动列表仍可见；在前 100 名内时所在行高亮（FR-080、原型 `leaderboard.html`） |
| LF-013 | 德州牌桌布局与座位信息 | 中 | 每个座位可见玩家名、桌上筹码、本轮下注、庄家 / 小盲 / 大盲标记与状态，长用户名（16 字符）、自己座位“（我）”时标记仍可见；1440 与 390 宽（规格 LF-013、FR-072、原型 `poker.html`） |
| LF-016 | 一手结束时的结果显示 | 高 | 单一赢家“X 以「牌型」赢得底池 N”；真正平分时“平分底池”；有边池、各池赢家不同时不得写成“平分底池”，显示与实际分配一致（规格 LF-016） |
| LF-017 | 排行榜页 | 中 | 标题、说明、领奖台、表格列、自己的行高亮并固定在列表底部、刚结算后“积分 原 → 新，名次 原 → 新”带升降标记（规格 LF-017） |

## 逐条结论（第 2 轮）

### AC1 注册、登录、错误密码被拒、用户名不能重复 —— 达标

- 操作（1440 宽，新浏览器上下文，未登录）：访问 `/lobby` 被带到 `/login`；“注册”页签填用户名 / 密码 / 确认密码 → “注册并进入大厅” → 进入 `/lobby`，顶部栏显示用户名、象棋积分 0、德州筹码 1,000。“我的” → “退出登录” → 回到 `/login`，再访问 `/lobby` 仍被带到 `/login`。
- 错误密码：同一用户名 + 错误密码 → 留在 `/login`，表单上方“用户名或密码错误”（接口 401 `INVALID_CREDENTIALS`）；不存在的用户名同样提示。
- 重复用户名：用同一用户名再注册 → 留在 `/login`，用户名下“该用户名已被注册”（接口 409 `USERNAME_TAKEN`）；用这次填的新密码登录返回 401，原账号未被覆盖。
- 正确密码登录 → 进入 `/lobby`。390 宽登录页无横向滚动。
- 证据：`evidence/r2-ac1-steps.txt`、`evidence/r2-ac1-api.json`、`evidence/r2-ac1-01-after-register-lobby-1440.png`、`evidence/r2-ac1-02-wrong-password-1440.png`、`evidence/r2-ac1-03-duplicate-username-1440.png`、`evidence/r2-ac1-04-login-ok-lobby-1440.png`、`evidence/r2-ac1-05-login-page-390.png`

### AC-024 排行榜前 100 名、积分相同并列、自己的名次固定在底部 —— 达标

- 造数：经公开接口注册 108 名玩家，12 对联机对局（一方认输）得到 12 人 +10、12 人 −10；W 和电脑认输两次为 −20；P 积分 0。共 119 名玩家。
- 接口：`top` 恰好 100 行，按积分降序，名次 = 1 + 积分更高的人数（`10:1`、`0:13` 并列），W 的 `me` 为第 118 名 −20。
- 不在前 100 名（W）：1440×900、1366×768、390×844 三种窗口打开页面不滚动，“我的名次”行“118 W（我）· 未进入前 100 名 −20”完整在视口内（1440：y 823～871 / 900；1366：691～739 / 768；390：788～828 / 844），命中测试落在该行内；该行在列表滚动区之外（`containsMyRank=false`）；把列表滚到中部与末尾后位置不变、仍可见；表头滚动时固定。390 宽无横向滚动（`scrollWidth=390`）。与原型 `leaderboard.html` 一致（列表在上方滚动，“我的”一行固定在卡片底部）。
- 在前 100 名内（P）：P 联机赢一局后积分 10、第 1 名；列表中 P 所在行高亮（`aria-current=true`“1 P（我）10”），底部固定行同时显示“1 P（我）10”，1440 与 390 均可见。
- 证据：`evidence/r2-ac024-steps.txt`、`evidence/r2-ac024-leaderboard-api-W.json`、`evidence/r2-ac024-my-rank-measure.json`、`evidence/r2-ac024-W-open-1440.png`、`evidence/r2-ac024-W-listmid-1440.png`、`evidence/r2-ac024-W-open-1366.png`、`evidence/r2-ac024-W-open-390.png`、`evidence/r2-ac024-W-listmid-390.png`、`evidence/r2-ac024-W-windowbottom-390.png`、`evidence/r2-ac024-P-highlight-row-1440.png`、`evidence/r2-ac024-P-in-top-390.png`、`evidence/r2-ac14-leaderboard-after.json`、`evidence/r2-xq-online-steps-part2.txt`

### AC3 两人在各自设备联机对局，对方走棋不刷新即显示 —— 达标

- 操作（两个独立浏览器上下文，1440 宽）：P 在大厅“中国象棋 · 盲棋”卡片点“开房间” → 弹窗“开房间” → 进入 `/xiangqi/{id}`；Q 加入同一房间，双方各点“准备” → 开局（本局 Q 红、P 黑）。红方在页面上点 b2 盖子、再点 b4；黑方页面未刷新，b4 显示“红马”、b2 为“空”，提示变为“轮到你走棋”，走棋记录出现“第 1 步 红：盖子（炮位）b2→b4，翻开为「马」”。此后 14 步双方交替进行，每步对方页面都随之更新（见截图中的走棋记录）。
- 证据：`evidence/r2-xq-online-steps.txt`、`evidence/r2-ac3-01-black-sees-move-1440.png`、`evidence/r2-ac7-01-red-after-reveal-1440.png`、`evidence/r2-ac13-02-black-view-captured-1440.png`

### AC6 盖子第一步按所在位置的棋子类型走，不符合被拒 —— 达标

- 界面：红方选中 b0（马位）盖子 → 提示“这枚棋子还盖着，第一步按它所在位置的「马」走，走完翻开”；点 b1（按车直走）→ 提示“不能这样走：不符合这枚棋子的走法”，接口 `version` 5→5 不变，b0 仍为盖子（`positionType=horse`）、b1 为空、仍轮到红方、走棋记录为空。本局 b0 的真实身份是炮（造数排列），按炮的直走仍被拒——第一步只看位置类型。
- 接口逐类（全部 422 `ILLEGAL_MOVE` `pattern`）：马位直走 b0→b1、马位跳到 d1（蹩马腿）、兵位横走 a3→b3、兵位一次两格 a3→a5、车位斜走 a0→b1、相位直走 c0→c1、仕位斜出九宫 d0→c1；b2→c3 被拒 `own-piece-at-target`。合法对照：炮位 b2→b4、兵位 a3→a4 / e3→e4 成功。
- 证据：`evidence/r2-xq-online-steps.txt`、`evidence/r2-ac6-illegal-first-moves.json`、`evidence/r2-ac6-01-illegal-rejected-1440.png`

### AC7 走完第一步立即翻开，之后按真实身份走 —— 达标

- 造数排列：红方炮位 b2 实为马。b2→b4（按炮直走）后立即在 b4 翻开为“马”：红方提示“翻开了：「马」，此后按「马」的走法走”，黑方页面同时显示“红马”，接口 `moves[0]={piece:cannon, revealed:horse}`。此后 b4→b5（直走，炮 / 车可、马不可）被拒 422 `pattern`；b4→a6（马的走法）成功。
- 证据：`evidence/r2-xq-online-steps.txt`、`evidence/r2-ac7-ac8-ac13-moves.json`、`evidence/r2-ac7-01-red-after-reveal-1440.png`、`evidence/r2-ac3-01-black-sees-move-1440.png`

### AC8 翻开的象、士可过河并在对方半场继续移动 —— 达标

- 造数排列：红方 a3 实为相、e3 实为仕。a3→a4 翻开“相”（提示“…按「相」的走法走，可以过河”）；a4→c6 走田过河并吃掉黑方 c6 盖子；c6→e8 在对方半场继续走田。e3→e4 翻开“仕”；e4→d5 斜走出九宫并过河；d5→c6 在对方半场继续斜走。全部成功（`version` 每步 +1），终局红方在黑方半场的棋子为 马@a6、仕@c6、相@e8。
- 证据：`evidence/r2-xq-online-steps.txt`、`evidence/r2-ac7-ac8-ac13-moves.json`、`evidence/r2-ac8-01-red-view-1440.png`、`evidence/r2-ac8-02-black-view-1440.png`

### AC13 盲棋中被吃掉的盖子双方都看到真实身份 —— 达标

- 造数排列：黑方 c6（卒位）实为象。红马 b4→a6 吃掉 a6 盖子后接口 `captured.black=[{type:pawn,wasCovered:true}]`；红相 a4→c6 吃掉 c6 盖子后追加 `{type:elephant,wasCovered:true}`。红方（Q）与黑方（P）两个页面的“黑方被吃的棋子”都显示“卒（盖） 象（盖）”，走棋记录写“吃 黑方盖子（是「卒」）”“吃 黑方盖子（是「象」）”。
- 证据：`evidence/r2-xq-online-steps.txt`、`evidence/r2-ac13-01-red-view-captured-1440.png`、`evidence/r2-ac13-02-black-view-captured-1440.png`、`evidence/r2-ac7-ac8-ac13-moves.json`

### AC15 象棋超时或掉线判负并按 AC9 结算 —— 达标

- 依据意图假设 8：每步 60 秒，掉线 60 秒内未回来按超时处理。
- 超时（T1）：开局时 `turnDeadline` 距服务器时间 59.5 秒；30 秒时页面步时“30秒”、仍 `playing`；57 秒时仍 `playing`；63 秒时 `ended`、`reason=timeout`；双方结果“红方超过 60 秒未走棋，超时判负”，红 0 → −10、黑 0 → +10，`/api/me` 一致。
- 掉线（T2）：黑方关闭页面，5 秒后红方页面对手信息下“● 已掉线，60 秒内未回来判负 55”（接口 `connected=false`、`disconnectDeadline` 距 55 秒）；红方在第 25 秒走一步（使黑方步时截止晚于掉线截止）；58 秒时仍 `playing`，63 秒时 `reason=disconnect`，红方结果“胜利 / 黑方掉线超过 60 秒未回来，判负 / 积分 0 → 10（+10）”，黑方 0 → −10。
- 60 秒内回来（T3）：黑方关闭页面（`connected=false`），23 秒后重新打开同一房间 → `playing`、`connected=true`、`disconnectDeadline=null`，提示“轮到你走棋”，继续走棋 200；掉线 70 秒后对局仍在进行、无结果。
- 证据：`evidence/r2-ac15-steps.txt`、`evidence/r2-ac15-T1-state.json`、`evidence/r2-ac15-T2-state.json`、`evidence/r2-ac15-01-T1-30s-1440.png`、`evidence/r2-ac15-02-T1-timeout-red-1440.png`、`evidence/r2-ac15-03-T1-timeout-black-1440.png`、`evidence/r2-ac15-04-T2-opponent-disconnected-1440.png`、`evidence/r2-ac15-05-T2-disconnect-result-1440.png`、`evidence/r2-ac15-06-T3-reconnected-black-1440.png`

### AC16 德州轮到的玩家超时或掉线时自动过牌 / 弃牌，牌局不卡住 —— 达标

- 依据意图假设 8：每次行动 30 秒。
- 能过牌（超时）：两人桌第 1 手小盲跟注后大盲不操作，大盲页面倒计时“⏱ 25 秒”；30.4 秒后进入翻牌，大盲 `lastAction={type:check,auto:true}`，牌局记录“系统自动：… 超时，自动过牌”（橙色）。
- 不能过牌（掉线）：第 2 手两人页面都关闭（`connected=false`），面对大盲的小盲 `canCheck=false`；29.9 秒后“系统自动：… 超时，自动弃牌”，对手“赢得底池 15（其他人都已弃牌）”；再 5.0 秒后第 3 手自动开始，掉线座位显示“⚠ … 掉线中”。
- 证据：`evidence/r2-ac16-steps.txt`、`evidence/r2-ac16-state-after-autofold.json`、`evidence/r2-ac16-01-BB-turn-timer-1440.png`、`evidence/r2-ac16-02-auto-check-log-A-1440.png`、`evidence/r2-ac16-03-auto-fold-log-1440.png`

### LF-013 德州牌桌布局与座位信息 —— 达标

- 预期：每个座位可见玩家名、桌上筹码、本轮下注、庄家 / 小盲 / 大盲标记与状态，用户名长到上限 16 字符、自己座位带“（我）”时标记也要看得到；1440 与 390 宽。
- 两人桌（两个 16 字符用户名）：接口 1 号座 `isDealer=isSmallBlind=true`、5 号座 `isBigBlind=true`；A、B 两方视角在 1440 与 390 宽下，1 号座都显示“D”“小盲”，5 号座“大盲”。逐个标记检查：在视口内、不被任何裁剪容器截掉、中心点命中标记本身（`clipped=false, hitOk=true`）。标记在用户名下方单独一行；名字过长时用户名以省略号截断（如 390 宽“vr…（我）”），完整名字在悬停提示（`title`）中。
- 三人桌（三个 16 字符用户名）：庄家 4 号、小盲 7 号、大盲 1 号，三个视角（C、D 1440，E 390）全部可见、未被截掉。
- 其余（与第 1 轮一致）：椭圆桌面、9 座环绕，中间公共牌与底池；座位显示筹码、“盲注 5 / 10”、状态（“掉线中”“过牌”等），轮到者有进度条与倒计时；页头“无限注 · 盲注 5 / 10 · 每次行动限时 30 秒 · 第 N 手”与“离开牌桌”；右侧“我的筹码”“牌局记录”（系统自动操作橙色）、“本桌规则”。
- 390 宽等待提示：“等待其他玩家入座，至少 2 人入座自动开始”y 350～381，“底池 0”y 391～420，不再重叠（`overlapsPot=false`）；无横向滚动（`scrollWidth=390`）。
- 证据：`evidence/r2-lf013-badges-hand1.json`、`evidence/r2-lf013-badges-3players.json`、`evidence/r2-lf013-390-waiting-overlap.json`、`evidence/r2-lf013-01-waiting-A-1440.png`、`evidence/r2-lf013-02-waiting-A-390.png`、`evidence/r2-lf013-03-hand1-A-1440.png`、`evidence/r2-lf013-04-hand1-B-1440.png`、`evidence/r2-lf013-05-hand1-A-390.png`、`evidence/r2-lf013-06-hand1-B-390.png`、`evidence/r2-lf013-07-3players-C-1440.png`、`evidence/r2-lf013-08-3players-E-390.png`、`evidence/r2-ac16-03-auto-fold-log-1440.png`、`evidence/r2-pk1-steps.txt`、`evidence/r2-pk3-sidepot-steps.txt`

### LF-016 一手结束时的结果显示 —— 达标

- 单一赢家（两人桌第 2 手摊牌）：桌面“B 以「一对 A」赢得底池 60”，赢家座位绿色高亮，两名摊牌玩家显示“一对 A”“高牌 K”；操作栏“本手你 +30，账号筹码余额 1,005 → 1,035”/“本手你 −30，账号筹码余额 995 → 965”及“N 秒后开始下一手”，与 `/api/me` 一致。
- 真正平分（第 3 手公共牌皇家同花顺）：“平分底池：B 10（皇家同花顺）、A 10（皇家同花顺）”，双方余额不变。
- 有退回（第 4 手两人全下，筹码 1030 对 965）：“A 以「三条 A」赢得底池 1,930；退回 B 未被跟注的 70”，没有写成平分，B 座位不标为赢家。
- 主池 + 边池 + 退回（三人全下，筹码 995 / 1000 / 1005，造数牌序）：预期主池 995×3 = 2985 归 D（四条 A），边池 (1000−995)×2 = 10 归 C（葫芦 7 带 A），E 多出的 5 无人跟注退回。三个视角（含 390）桌面均显示“主池 2,985：D 以「四条 A」赢得；边池1 10：C 以「葫芦 7 带 A」赢得；退回 E 未被跟注的 5”，页面无“平分”字样；底池标签“底池 2,995（主池 2,985 · 边池1 10）”；赢家高亮只在 D、C 座位；余额 D 995 → 2,985（+1,990）、C 1,000 → 10（−990）、E 1,005 → 5（−1,000），与预期完全一致，与操作栏显示一致。
- 输光：“下一手自动带入 1000，余额不另扣”见 AC12。
- 证据：`evidence/r2-pk1-steps.txt`、`evidence/r2-pk3-sidepot-steps.txt`、`evidence/r2-lf016-sidepot-result.json`、`evidence/r2-lf016-01-single-winner-SB-1440.png`、`evidence/r2-lf016-02-single-winner-BB-1440.png`、`evidence/r2-lf016-03-single-winner-SB-390.png`、`evidence/r2-lf016-04-split-A-1440.png`、`evidence/r2-lf016-05-split-B-390.png`、`evidence/r2-ac12-01-B-lost-all-1440.png`、`evidence/r2-lf016-06-sidepot-C-1440.png`、`evidence/r2-lf016-07-sidepot-D-1440.png`、`evidence/r2-lf016-08-sidepot-E-390.png`

### AC2 开房、他人看到未满员房间并加入、满员不能加入 —— 达标

- 象棋（三个独立浏览器上下文 P、Q、C）：P 在“中国象棋 · 盲棋”卡片点“开房间” → 弹窗“开房间” → 进入 `/xiangqi/{id}`；Q 已打开的大厅页面未刷新，25 ms 内出现“P的房间 / 1 / 2 / 等待对手 / 加入”；Q 点“加入 P的房间” → 进入同一房间。C 的大厅该行变为“2 / 2 已满”，按钮“已满”禁用；C 经接口加入返回 409 `ROOM_FULL`“该房间刚刚满员，无法加入”。
- 德州 9 人：一人开德州房（自动坐 1 号），8 人依次加入并入座 2～9 号。8 人在座时 `players=8, status=poker-playing, joinable=true`；9 人在座时 `players=9, status=full, joinable=false`；第 10 人加入返回 409 `ROOM_FULL`；第 10 人大厅该行“9 / 9 已满”、按钮“已满”禁用。9 个座位都是注册的真人账号。
- 证据：`evidence/r2-xq-online-steps.txt`、`evidence/r2-ac2-01-open-room-dialog-1440.png`、`evidence/r2-ac2-02-Q-sees-room-1440.png`、`evidence/r2-ac2-03-C-sees-full-1440.png`、`evidence/r2-ac2-C-join-full.json`、`evidence/r2-ac2-poker-full-steps.txt`、`evidence/r2-ac2-poker-9-full.json`、`evidence/r2-ac2-04-poker-9of9-full-1440.png`

### AC4 不等人直接和电脑下盲棋，电脑每步符合盲棋规则 —— 达标

- 操作：大厅点“和电脑下一局” → 67 ms 进入 `/xiangqi/{id}`，`kind=computer, status=playing`，对手“电脑”（`isComputer=true`），不出现在房间列表；红黑随机（第 1、2 局玩家执黑，第 3 局执红）；电脑在轮到它时自动走棋。第 2、3 局由结果面板“再来一局”直接开新局。
- 合法性核对：我在仓库外独立编写盲棋走法生成器（只用公开快照：盖子按位置类型且受原位规则限制，翻开的相 / 仕不受河界与九宫限制，蹩马腿、塞象眼、炮隔子，走后不被将，将帅不对脸）。先验证生成器：玩家方 85 个回合，生成器结果与服务端 `legalMoves` 完全一致（不一致 0 次）。再对电脑每步走前的快照生成合法集合：3 局共 85 步电脑走棋（含 19 次翻开、30 次吃子）全部在集合内（不合法 0 步）。第 2、3 局电脑将死玩家（“黑方被将死”“红方被将死”）。
- 证据：`evidence/r2-ac4-steps.txt`、`evidence/r2-ac4-computer-moves-check.json`、`evidence/r2-ac4-01-game-start-1440.png`、`evidence/r2-ac4-01-midgame-1440.png`、`evidence/r2-ac4-01-result-1440.png`、`evidence/r2-ac4-02-result-1440.png`、`evidence/r2-ac4-03-result-1440.png`

### AC5 开局将帅明放、其余 15 枚盖着且随机打乱、多局不同 —— 达标

- 开局（红方视角页面）：e0“红帅”、e9“黑将”正面；其余每方 15 个棋子在标准开局位置，按钮名称只有“红方盖子（车位 / 马位 / 相位 / 仕位 / 炮位 / 兵位）”，画面统一为“?”背面；接口中所有盖子 `type=null`（共 30 枚，非 null 0 枚）。
- 随机（无造数，同一对玩家连开 3 局，每局双方各走 a、c、g、i 列兵卒位的 4 枚盖子）：翻开序列 第 1 局 红 炮、仕、兵、仕 / 黑 炮、象、炮、卒；第 2 局 红 车、仕、马、相 / 黑 象、卒、卒、车；第 3 局 红 仕、相、兵、相 / 黑 炮、卒、马、卒——三局互不相同；翻开的棋子颜色都属于本方（只在本方之间打乱）。
- 证据：`evidence/r2-xq-online-steps.txt`、`evidence/r2-ac5-opening-red-view.json`、`evidence/r2-ac5-01-opening-red-1440.png`、`evidence/r2-ac5-02-opening-black-1440.png`、`evidence/r2-xq-misc-steps.txt`、`evidence/r2-ac5-three-games-reveals.json`

### AC9 胜 +10、负 −10、和棋不变；和电脑同样计分；可为负；自己的信息看到新积分 —— 达标

- 认输（联机）：Q 认输 → P“胜利 / 红方认输 / 积分 0 → 10（+10）”，Q“失败 / 积分 0 → -10（−10）”；`/api/me` P 10、Q −10；顶部栏“象棋积分”P 10、Q −10；Q 的“我的”页“象棋积分 -10 / 排行榜第 107 名”。
- 超时、掉线：见 AC15（±10）。
- 将死：和电脑第 2、3 局电脑将死玩家，结果“黑方被将死”“红方被将死”，各 −10（AC4）。
- 同意和棋：G 点“提和” → H 弹窗“G 提议和棋 / 同意后本局以和棋结束，双方积分不变 / 30 秒内不回应视为拒绝” → “同意和棋”；结果“和棋 / 双方同意和棋 / 积分 -10 → -10（不变）”，`/api/me` 双方前后都是 −10 / 10。
- 和电脑同样计分并可为负：和电脑认输一次、被将死两次，积分 0 → −10 → −20 → −30，每次结果中只有玩家一方变化；顶部栏 −30。
- 困毙：第 1 轮已按造数排列重放判为“黑方无子可走（困毙）”并 ±10；本轮未重跑（随机对局中未出现），沿用第 1 轮证据。
- 证据：`evidence/r2-xq-online-steps-part2.txt`、`evidence/r2-ac9-01-P-win-1440.png`、`evidence/r2-ac9-02-Q-lose-1440.png`、`evidence/r2-ac9-03-Q-me-page-1440.png`、`evidence/r2-xq-misc-steps.txt`、`evidence/r2-ac9-04-draw-offer-H-1440.png`、`evidence/r2-ac9-05-draw-result-G-1440.png`、`evidence/r2-ac4-steps.txt`、`evidence/r2-ac4-02-result-1440.png`、`evidence/r2-ac15-steps.txt`、`evidence/ac009-stalemate-replay.json`、`evidence/ac009-06-stalemate-black-view-1440.png`

### AC10 德州 2～9 名真人联机、正常一手流程、牌型大者赢、相同平分 —— 达标

- 预期：盲注 5 / 10，单挑庄家下小盲；每人两张底牌只自己可见；四轮下注；弃牌 / 过牌 / 跟注 / 加注 / 全下可用；摊牌大者赢底池，相同平分。
- 第 1 手（两人，A 开房自动入座，B 经大厅加入、点“入座 5 号座”确认）：第 2 人入座后自动开始；1 号座庄家 + 小盲 5、5 号座大盲 10、底池 15；A 视图只有自己的 Kc 6d（对方 `holeCards=null`），B 视图只有自己的 6c 5c。小盲在页面点“弃牌” → 大盲赢 15，余额 A 995、B 1,005。
- 第 2 手（造数牌序）：小盲页面操作按钮“弃牌 / 跟注 5 / 加注 / 全下 1000”；小盲点“跟注 5”，大盲点“过牌” → 翻牌 Kh 9s 4c，大盲先行动；过牌、小盲加注到 20、大盲跟注 → 转牌 3h → 河牌 Jd 双方过牌 → 摊牌：As Ad“一对 A”赢 7c 2d“高牌 K”，底池 60；余额 +30 / −30（1,005 → 1,035，995 → 965），与预期一致。
- 第 3 手（平分）：公共牌 Ts Js Qs Ks As，双方“皇家同花顺”，底池 20 各得 10，余额不变。
- 全下：第 4 手小盲“全下 1030”、大盲跟注（只需 955），赢家“三条 A”。三人全下与边池见 LF-016。
- 9 人在座见 AC2；所有座位都是注册的真人账号，房间中没有电脑玩家。
- 证据：`evidence/r2-pk1-steps.txt`、`evidence/r2-ac10-hand1-views.json`、`evidence/r2-lf013-03-hand1-A-1440.png`、`evidence/r2-ac10-01-hand2-SB-turn-1440.png`、`evidence/r2-lf016-01-single-winner-SB-1440.png`、`evidence/r2-lf016-04-split-A-1440.png`、`evidence/r2-lf016-sidepot-result.json`

### AC11 新账号余额 1000 且与积分独立；入座带入 1000；全下以桌上筹码为上限；每手输赢计入余额 —— 达标

- 新账号 `/api/me`：`score 0, chipBalance 1000`（“我的”页两张卡分开显示）。入座弹窗“入座 5 号座，将带入 1000 筹码上桌。你的账号筹码余额为 1,000…”，入座后桌上 1000、余额不变；开房者自动坐 1 号、桌上 1000。
- 全下上限：第 4 手小盲桌上 1030，`allInAmount=1030`、按钮“全下 1030”，点后桌上 0、`all-in`；对手桌上只有 965，跟注额被限为 955（加小盲已下 10 共 965），多出的 70 退回。
- 每手结算到余额：每手后余额 = 原余额 + 本手输赢（如 995 → 965 −30、965 → 1,930 +965、1,035 → 70 −965），操作栏“本手你 ±N，账号筹码余额 原 → 新”与 `/api/me` 一致；德州输赢期间象棋积分不变（AC12 中玩家“我的”页积分 0、余额 −5）。
- 证据：`evidence/r2-pk1-steps.txt`、`evidence/r2-ac11-01-sit-dialog-B-1440.png`、`evidence/r2-ac11-02-allin-button-1440.png`、`evidence/r2-ac12-01-B-lost-all-1440.png`、`evidence/r2-lf016-01-single-winner-SB-1440.png`、`evidence/r2-ac12-09-X-me-negative-1440.png`

### AC12 余额为 0 或负数仍可入座带入 1000，余额可一直减为更低的负数 —— 达标

- 过程（X、Y 两人桌，造数牌序让 X 输）：X 余额 1000 → 990（第 1 手）→ 第 2 手全下输光 990 → 余额 0，操作栏“本手你 −990，账号筹码余额 990 → 0。下一手自动带入 1000，余额不另扣” → 第 3 手开始桌上自动为 1000、余额仍 0（记录“桌上筹码输光，自动带入 1000（余额不另扣）”）→ 全下再输 1000 → 余额 −1,000 → 第 4 手再次自动带入 1000、余额仍 −1,000 → X 在手中点“离开牌桌” → 弹窗“离开将视为本手弃牌，已下注的筹码计入本手输赢” → “弃牌并离开” → 余额 −1,005。X 回到牌桌点“入座 6 号座”：弹窗“你的账号筹码余额为 -1,005。余额为 0 或负数也可以照常入座、照常带入 1000…”，确认后桌上 1000、余额仍 −1,005，下一手正常参与。另一张桌上 B 余额 0 时同样入座带入 1000、输 5 后 −5。全过程没有任何因余额不足的阻止。
- 证据：`evidence/r2-pk2-negative-steps.txt`、`evidence/r2-ac12-05-X-lost-all-balance0-1440.png`、`evidence/r2-ac12-06-X-lost-again-negative-1440.png`、`evidence/r2-ac12-07-X-refilled-hand4-1440.png`、`evidence/r2-ac12-08-sit-dialog-negative-1440.png`、`evidence/r2-ac12-09-X-me-negative-1440.png`、`evidence/r2-pk1-steps.txt`、`evidence/r2-ac12-03-sit-negative-1440.png`、`evidence/r2-ac12-04-B-me-negative-1440.png`

### AC14 排行榜按积分从高到低，对局结算后积分与名次变化 —— 达标

- 排序与并列：119 名玩家时接口 `top` 100 行降序，名次 = 1 + 积分更高的人数（见 AC-024）；页面表格同序。
- 结算后变化：P 联机胜前 `me={rank:13, score:0}`，胜后 `{rank:1, score:10}`，页面中 P 的行出现在第 1 名并列组中并高亮；Q 由第 13 名 0 分变为第 107 名 −10。G 联机胜前 `{rank:131, score:-10}`，在同一标签页从结果面板“返回大厅”→“排行榜”：上方“你刚赢了一局：积分 -10 → 0，名次 第 131 名 → 第 17 名 ↑114”，底部“我的名次”同步为 17 / 0。
- 证据：`evidence/r2-xq-online-steps-part2.txt`、`evidence/r2-ac14-leaderboard-after.json`、`evidence/r2-ac14-01-P-after-win-1440.png`、`evidence/r2-ac024-P-highlight-row-1440.png`、`evidence/r2-xq-misc-steps-part2.txt`、`evidence/r2-lf017-01-after-settle-banner-1440.png`、`evidence/r2-ac024-leaderboard-api-W.json`

### LF-017 排行榜页 —— 达标

- 看到：标题“积分排行榜 · 中国象棋（盲棋）”，说明“按象棋积分从高到低排列，每局结算后实时更新。显示前 100 名；积分相同名次并列。”；前三名领奖台（🥈🥇🥉，第一名居中突出）；表格列“名次 / 玩家 / 象棋积分”，表头滚动时固定；自己的行在列表中高亮（`aria-current`），并在列表卡片底部单独固定一行“我的名次”，滚动列表时不动（详见 AC-024）；刚结算后上方绿色提示“你刚赢了一局：积分 -10 → 0，名次 第 131 名 → 第 17 名 ↑114”，名次变化带升降标记，“我的名次”行也带“↑114”。390 宽无横向滚动，领奖台三列、表格可读。
- 与原型对照：`leaderboard.html` 的“正常 / 对局结算后”两个状态逐项一致；“我的”一行固定在列表卡片底部（原型为滚动区内 `position: sticky; bottom: 0`，产品为滚动区外的独立行，视觉位置相同）。
- 证据：`evidence/r2-lf017-01-after-settle-banner-1440.png`、`evidence/r2-lf017-02-after-settle-banner-390.png`、`evidence/r2-xq-misc-steps-part2.txt`、`evidence/r2-ac024-W-open-1440.png`、`evidence/r2-ac024-W-listmid-390.png`、`evidence/r2-ac024-P-highlight-row-1440.png`、`evidence/r2-lf017-proto-after-game-1440.png`、`evidence/r2-lf017-proto-normal-1440.png`、`evidence/r2-lf017-prototype-my-row-position.json`

## 未申报的自定事项

未发现。本轮看到的新行为（庄家 / 盲注标记移到用户名下方单独一行；结果文字“主池 N：…；边池1 N：…；退回 X 未被跟注的 N”；只拿回退回部分的座位不标为赢家；一手结束后“底池”标签不含退回部分；排行榜列表可见高度随窗口收缩、表头固定、“我的名次”在滚动区外）均已在实现报告“实现中自定的事项（核验退回修复）”中列出。

## 观察（不判达标与否）

- 排行榜在积分相同的玩家跨过第 100 行时，被截在 100 行之外的并列玩家（例如第 13 名并列 106 人、本人排在第 100 行之后）在“我的名次”行显示“13 P（我）· 未进入前 100 名 0”——名次 13 在 100 以内，却写“未进入前 100 名”。接口契约 `top ≤ 100` 行，规格没有规定并列跨过第 100 名时怎么截取与怎么措辞，因此不判；建议产品负责人决定措辞（如“不在前 100 行中”）或并列时是否多显示。（`evidence/r2-ac024-P-open-1440.png`、`evidence/r2-xq-misc-steps-part2.txt`）
- 刚结算后打开排行榜，上方的“原 → 新”提示把列表卡片往下推，1440×900 下“我的名次”行一半在首屏之外、390×844 下整行在首屏之外，滚动页面约 50～200 px 可见（列表本身不用滚）。已批准原型 `leaderboard.html` 在同样窗口中“我的”一行也在首屏之外（正常状态 1440 下 y 908～955，结算后 966～1012），产品与原型一致，不判。（`evidence/r2-lf017-01-after-settle-banner-1440.png`、`evidence/r2-lf017-02-after-settle-banner-390.png`、`evidence/r2-lf017-prototype-my-row-position.json`）
- 390 宽德州牌桌上，16 字符的用户名在座位上截断显示（如“vrM6toi…”，自己座位因带“（我）”只显示“vr…（我）”），完整名字在悬停提示中；牌局记录与结果文字里是完整名字。（`evidence/r2-lf013-05-hand1-A-390.png`、`evidence/r2-pk3-sidepot-steps.txt`）
- 象棋“认输”按钮点击即认输、不弹确认（规格只要求“离开房间”确认，第 1 轮已记录）。

## 冒烟的挑选与确认

- 本次端到端用例为一条命令 `npm ci --no-audit --no-fund && npm run test:e2e`（全量含 30～60 秒真实等待的限时用例，不适合整条作冒烟）。按编码计划第 11 节与实现报告的用例文件，挑选覆盖主路径、单独运行用时短的两条（与第 1 轮相同）：
  1. 账号注册登录：`npm ci --no-audit --no-fund && npx playwright test e2e/auth.spec.ts`
  2. 象棋盲棋联机对局主路径（开房、加入、准备、走棋同步、翻开）：`npm ci --no-audit --no-fund && npx playwright test e2e/xiangqi-online.spec.ts`
- 实现报告“冒烟用例更新”与“冒烟用例更新（核验退回修复）”均为“无”（项目还没有冒烟集），没有需要确认的更新或去掉的用例。

## 汇总

- 本轮 recheck 20 项全部达标：意图验收标准 AC1～AC16（16 项）与 AC-024、LF-013、LF-016、LF-017。
- 第 1 轮的 4 项产品缺陷均已修复并复验：排行榜“我的名次”固定在列表卡片底部、打开即可见（AC-024、LF-017）；16 字符用户名与“（我）”时庄家 / 小盲 / 大盲标记在 1440 与 390 宽下都可见，390 宽等待提示不再压住“底池”（LF-013）；主池 / 边池 / 退回分别说明，不再写成“平分底池”，余额与预期完全一致（LF-016）。
- 沿用第 1 轮（本轮不在 recheck 中）：AC-017～AC-023、AC-025 达标；LF-001～LF-012、LF-014、LF-015、LF-018 达标。规格的 AC-001～AC-016 与意图 AC1～AC16 一一对应（规格追溯表“AC-0nn（=ACn）”），以本轮意图编号的结论为准。
- 不达标 0 项，无法验证 0 项。
- 测试数据：本轮注册的 141 个测试账号（前缀 `vr`）已经造数入口 `DELETE /api/test/users/{username}` 全部删除，排行榜中已无 `vr` 前缀玩家。

## 沿用第 1 轮的结论（第 1 轮原文，候选 `38dfb23`）

以下为第 1 轮逐条结论原文，供本轮未重验的条目沿用（AC-017～AC-023、AC-025，LF-001～LF-012、LF-014、LF-015、LF-018）。其中 AC-001～AC-016（=AC1～AC16）、AC-024、LF-013、LF-016、LF-017 已由本轮结论取代。


#### AC-001（=AC1）注册、登录、错误密码被拒、用户名不能重复 —— 达标

- 操作（浏览器 1440 宽）：未登录打开 `/lobby` → 被带到 `/login`；“注册”页签填合法用户名与密码 → 进入 `/lobby`，顶部栏积分 0、筹码 1,000；“我的”→“退出登录” → 回到 `/login`，再开 `/lobby` 仍被带到 `/login`；错误密码登录 → 表单上方 `alert`“用户名或密码错误”，留在 `/login`；不存在的用户名 → 同一句提示；用已注册的用户名再注册 → 用户名下方“该用户名已被注册”，留在注册页；正确密码登录 → 进入 `/lobby`。密码输入框 `type=password`。
- 接口：重复注册返回 409 且该号原密码仍可登录（见 AC-017 证据中“大小写”与重复条目）；被拒的注册之后用同一用户名登录返回 401（未建号）。
- 证据：`evidence/ac001-steps.txt`、`evidence/ac001-01-login-page-1440.png`、`evidence/ac001-02-after-register-lobby-1440.png`、`evidence/ac001-03-wrong-password-1440.png`、`evidence/ac001-04-duplicate-username-1440.png`、`evidence/ac001-05-login-ok-lobby-1440.png`、`evidence/ac017-api-boundaries.json`

#### AC-017 用户名 / 密码格式边界、注册后自动进入大厅 —— 达标

- 预期：用户名 2～16 字符（中文、英文字母、数字、下划线），密码 6～20 位，确认一致；不符合时被拒、在对应输入项说明、不建号。
- 实测（`POST /api/auth/register`，随后用同一用户名 / 密码登录核对是否建号）：1 字符 400、2 字符 201、16 字符 201、17 字符 400；中文 201、下划线 201；连字符 / 空格 / emoji 400；密码 5 位 400、6 位 201、20 位 201、21 位 400；确认不一致 400（`details.fields.confirmPassword`“两次输入的密码不一致”）。所有 400 之后登录均 401（未建号）。A-01：仅大小写不同的用户名可以注册（201）。
- 界面：用户名“a”、密码 5 位、确认不一致一次提交 → 三个输入项下方分别显示红色原因，URL 仍为 `/login`。注册成功后自动进入 `/lobby`（AC-001 截图）。
- 证据：`evidence/ac017-api-boundaries.json`、`evidence/ac017-01-register-invalid-1440.png`、`evidence/ac001-02-after-register-lobby-1440.png`

#### LF-001 登录 / 注册页左右两栏 —— 达标

- 看到：左栏“DeonGame”、介绍“对战游戏大厅 · 联机对战，赢积分上排行榜”、两张游戏简介卡、“积分与筹码均为娱乐用虚拟数值，不能充值或兑换。”；右栏“登录 / 注册”页签表单；与原型 `index.html` 一致（左栏两张简介卡在产品中并排、原型中上下排列，内容一致，不影响使用）。390 宽改为上下单列，`scrollWidth`=390，无横向滚动。
- 证据：`evidence/ac001-01-login-page-1440.png`、`evidence/lf001-login-390.png`

#### LF-002 注册表单三项、格式说明、字段级与表单级错误 —— 达标

- 看到：用户名、密码、确认密码三项；用户名下“2～16 位，可用中英文、数字、下划线”，密码下“6～20 位”；格式不符、用户名已被注册的错误显示在对应输入项下；登录失败在表单上方显示“用户名或密码错误”。页面说明“本期不提供找回密码与第三方登录。”（FR-006）。
- 证据：`evidence/ac017-01-register-invalid-1440.png`、`evidence/ac001-04-duplicate-username-1440.png`、`evidence/ac001-03-wrong-password-1440.png`、`evidence/lf002-register-390.png`

#### AC-002（=AC2）开房、他人看到未满员房间并加入、满员不能加入 —— 达标

- 操作（三个独立浏览器上下文 A、B、C，1440 宽）：A 在“中国象棋 · 盲棋”卡片点“开房间” → 弹窗“开一个象棋盲棋房间”，房间名称“自动生成，不需填写” → 进入 `/xiangqi/{id}` 等待对手；B 未刷新页面，房间“A的房间”出现在列表中；B 点“加入 A的房间” → 进入同一房间；C 的列表该行变为“2 / 2 已满”，按钮“已满”禁用；“只看可加入”下该行消失；C 经接口加入返回 409 `ROOM_FULL`“该房间刚刚满员，无法加入”。开局后该行状态为“对局中”。
- 加入时恰好满员（FR-013）：C 的页面停止接收大厅推送（列表仍显示“1 / 2 等待对手 / 加入”），B 经接口加入后 C 点“加入” → 留在 `/lobby`，上方提示“该房间刚刚满员，无法加入。请选择其他房间或自己开一个。”，与原型“加入时已满员”状态一致。
- 德州 9 人：C 开德州房（自动坐 1 号），另 8 名玩家依次加入并入座 2～9 号；8 人在座时 `status=poker-playing, joinable=true`；9 人在座时 `players=9, status=full, joinable=false`；第 10 人加入返回 409 `ROOM_FULL`，界面该行“9 / 9 已满”、按钮禁用。
- 证据：`evidence/ac002-steps.txt`、`evidence/ac002-01-B-sees-room-1440.png`、`evidence/ac002-02-C-sees-full-1440.png`、`evidence/ac002-03-C-filter-joinable-1440.png`、`evidence/ac002-04-C-sees-playing-1440.png`、`evidence/ac002-C-join-full-response.json`、`evidence/ac002-race-steps.txt`、`evidence/ac002-06-join-just-full-alert-1440.png`、`evidence/ac002-poker-steps.txt`、`evidence/ac002-poker-9-full.json`、`evidence/ac002-05-poker-9of9-full-1440.png`

#### AC-018 一人一房 —— 达标

- 操作：C 开德州房后回到大厅 → 上方提示条“你正在「C的房间」（德州扑克）中，同一时间只能在一个房间。回到对局”；点“和电脑下一局” → 留在 `/lobby`，提示同上；接口：开象棋房、和电脑、加入 D 的等待房间均返回 409 `ALREADY_IN_ROOM`；点“回到对局” → 回到 `/poker/{id}`。（“和电脑对局中”的一人一房另见 AC-020。）
- 证据：`evidence/ac002-steps.txt`、`evidence/ac018-01-lobby-already-in-room-1440.png`、`evidence/ac018-02-computer-rejected-1440.png`、`evidence/ac018-api-rejections.json`

#### AC-019 双方都准备后才开局；等待中开房者离开则解散 —— 达标

- 操作：B 加入后 A 的画面显示“对手已到齐：A vs B”、双方“未准备”与“准备”按钮；只有 A 点“准备”后 `status=ready`（未开局，`ready=true,false`）；B 也点“准备”后 `status=playing`、`turn=red`，红黑随机（本次 A 黑、B 红）。D 开象棋房等待对手时离开：离开前房间在列表中，`leave` 204 后列表中不再有该房间。
- 证据：`evidence/ac002-steps.txt`、`evidence/ac019-01-xiangqi-waiting-1440.png`、`evidence/ac019-02-opponent-joined-1440.png`、`evidence/ac019-03-one-ready-B-view-1440.png`、`evidence/ac019-dissolve.json`

#### AC-003（=AC3）两人在各自设备联机对局，对方走棋不刷新即显示 —— 达标

- 操作：A、B 两个独立浏览器上下文进入同一象棋房间并各自点“准备” → 开局（本局 A 红）。红方在自己页面选中 b2 盖子、点 b4；黑方页面未刷新，24 ms 内 b4 显示“红马”、b2 变为“空”，走棋记录出现“第 1 步 红：盖子（炮位）b2→b4，翻开为「马」”，提示变为“轮到你走棋”。
- 只有轮到的一方能走（FR-032）：黑方在红方回合走棋 → 409 `NOT_YOUR_TURN`“还没轮到你”；红方走黑方棋子 → 422 `not-own-piece`“不能这样走：这不是你的棋子”。
- 证据：`evidence/ac003-ac006-ac007-ac008-ac013-steps.txt`、`evidence/ac003-01-black-sees-red-move-1440.png`、`evidence/ac007-01-red-after-reveal-1440.png`、`evidence/ac006-turn-and-ownership.json`

#### AC-005（=AC5）将帅明放、15 枚盖子随机打乱、多局不同 —— 达标

- 开局画面（红、黑两方视角）：e0 帅、e9 将正面显示，其余每方 15 枚在标准开局位置、统一显示为“?”背面，互相无法区分；页面数据中盖子 `type` 均为 null。
- 随机性：同一对玩家连开 3 局，每局双方各走 a、c、g、i 列的 4 枚兵卒位盖子，翻开序列分别为：第 1 局 兵/卒、车、炮、马、象…；第 2 局 相、士、兵、卒、马、士、兵、车；第 3 局 车、炮、相、士、炮、象、马、卒——三局互不相同，兵卒位上出现车、马、炮、相、士等其他身份；翻开的棋子颜色始终属于本方（只在本方之间打乱）。
- 证据：`evidence/ac005-01-opening-red-view-1440.png`、`evidence/ac005-02-opening-black-view-1440.png`、`evidence/ac005-three-games-reveals.json`

#### AC-006（=AC6）盖子第一步按位置类型走，不符合被拒 —— 达标

- 界面：选中 b0（马位）盖子 → 提示“这枚棋子还盖着，第一步按它所在位置的「马」走，走完翻开”；点 b1（按车直走）→ 提示“不能这样走：不符合这枚棋子的走法”，b0 仍为盖子、b1 为空、仍轮到红方、走棋记录为空。选中 b2 → 提示按「炮」走，b2→b4 成功。
- 接口逐类拒绝（全部 422 `ILLEGAL_MOVE`，之后 `version` 不变、棋盘完全不变）：马位直走、马位蹩马腿 b0→d1、炮位斜走、炮位无炮架吃子 b2→b7、兵位未过河横走、兵位一次两格、车位斜走、车位越过己子（`blocked`）、相位直走、仕位第一步斜出九宫 d0→c1、仕位直走；合法对照：相位 c0→e2 在合法走法中，炮位 b2→b4、兵位 a3→a4、车位 a9→a8 / i9→i8 成功。
- 证据：`evidence/ac006-01-select-horse-cover-hint-1440.png`、`evidence/ac006-02-illegal-rejected-1440.png`、`evidence/ac006-illegal-first-moves.json`、`evidence/ac003-ac006-ac007-ac008-ac013-steps.txt`

#### AC-007（=AC7）走完第一步立即翻开，之后按真实身份走 —— 达标

- 造数排列：红方炮位 b2 的真实身份为马。b2→b4（按炮走）后立即在 b4 翻开为“马”，红方提示“翻开了：「马」，此后按「马」的走法走”，黑方同时看到“红马”。此后 b4→b5（炮/车可走、马不可走）被拒 `pattern`；b4→a6（马的走法）成功并吃子。另：黑方车位 a9 实为马，a9→a8 后翻开为“马”（`revealed: horse`）。
- 证据：`evidence/ac007-01-red-after-reveal-1440.png`、`evidence/ac003-01-black-sees-red-move-1440.png`、`evidence/ac007-ac008-ac013-move-sequence.json`

#### AC-008（=AC8）翻开的象、士可过河并在对方半场继续移动 —— 达标

- 造数排列：红方 a3 实为相、e3 实为仕。a3→a4 翻开“相”；a4→c6 走田过河（并吃黑方 c6 盖子）；c6→e8 在对方半场继续走田。e3→e4 翻开“仕”；e4→d5 斜走出九宫并过河；d5→c6 在对方半场继续斜走。全部 200 成功，终局画面中红“相”在 e8、红“仕”在 c6。
- 证据：`evidence/ac007-ac008-ac013-move-sequence.json`、`evidence/ac008-01-red-view-elephant-advisor-crossed-1440.png`、`evidence/ac008-02-black-view-1440.png`、`evidence/ac008-final-state-black-view.json`

#### AC-013（=AC13）被吃的盖子双方都看到身份 —— 达标

- 造数排列：黑方 c6（卒位）实为象。红相 a4→c6 吃掉该盖子后，红方与黑方两个页面的“黑方被吃的棋子”都显示“象（盖）”（棋子图上带“盖”角标）；走棋记录“吃 黑方盖子（是「象」）”；接口 `captured.black=[{type:elephant,wasCovered:true}]`。随后红马 b4→a6 吃掉 a6 盖子，双方看到“卒（盖）”。
- 证据：`evidence/ac013-01-red-view-captured-cover-1440.png`、`evidence/ac013-02-black-view-captured-cover-1440.png`、`evidence/ac007-ac008-ac013-move-sequence.json`

#### LF-009 盖子背面统一、将帅正面、选子与翻开提示 —— 达标

- 看到：盖子统一为“?”背面（红方红边、黑方黑边，同色之间无法区分），将帅正面；选中自己的盖子提示“第一步按它所在位置的「马」走，走完翻开”；翻开后提示“翻开了：「马」…”。
- 证据：`evidence/ac005-01-opening-red-view-1440.png`、`evidence/ac006-01-select-horse-cover-hint-1440.png`、`evidence/ac007-01-red-after-reveal-1440.png`

#### AC-004（=AC4）不等人直接和电脑下盲棋，电脑每步合法 —— 达标

- 操作：大厅点“和电脑下一局” → 65 ms 进入 `/xiangqi/{id}`，页头“…和电脑的对局 · 中国象棋（盲棋）”“和电脑”，对手为“电脑 · 一个难度”，对局已开始（本局玩家执红；第 3 局玩家执黑，红黑随机）。电脑在轮到它时自动走棋，第一步约 1 秒内完成。
- 合法性核对：我用仓库外独立编写的盲棋走法生成器（只用公开信息：盖子按位置类型、翻开的相仕不受河界与九宫限制、将帅九宫、蹩马腿 / 塞象眼 / 炮隔子、走后不被将、将帅不对脸）对电脑每步之前的公开快照生成合法走法集合。先验证生成器：玩家方每一回合生成器的集合与服务端 `legalMoves` 完全一致（共 0 次不一致）。三局共 40 步电脑走棋（含 11 次翻开、8 次吃子），全部在合法集合内；第 2 局电脑将死玩家，结果“红方被将死”。
- 证据：`evidence/ac004-steps.txt`、`evidence/ac004-steps-games2-3.txt`、`evidence/ac004-computer-moves-check.json`、`evidence/ac004-computer-moves-check-games2-3.json`、`evidence/ac004-01-computer-game-start-1440.png`、`evidence/ac004-02-computer-game-midgame-1440.png`、`evidence/ac004-03-game2-1440.png`、`evidence/ac004-04-game3-1440.png`

#### AC-020 和电脑对局不在房间列表、不能提和、可以认输 —— 达标

- 另一名玩家取房间列表，不含该局（`listContainsGame=false`）；页面没有“提和”按钮（数量 0），只有“认输”；提和接口返回 409 `NOT_ALLOWED_VS_COMPUTER`“和电脑对局不能提和”；点“认输” → 结果弹窗“失败 / 红方认输 / 积分 0 → -10（−10）/ 排行榜名次已同步更新”，`/api/me` 积分 −10。“再来一局”直接开新局（A-03）。
- 证据：`evidence/ac004-steps.txt`、`evidence/ac004-computer-moves-check.json`、`evidence/ac020-02-resign-result-1440.png`

#### AC-021 对局中离开经确认判负；提和每方每局最多 3 次；30 秒不回应视为拒绝 —— 达标

- 离开：黑方对局中点“离开房间” → 弹窗“离开房间？对局还在进行中，离开即视为认输，本局判负，积分 −10。”按钮“继续下棋 / 认输并离开”；点“继续下棋” → 对局仍为 `playing`，留在房间；再点“认输并离开” → 回到 `/lobby`，黑方积分 10 → 0（−10），红方 −10 → 0（+10），红方看到“胜利 / 黑方认输 / 积分 -10 → 0（+10）”。
- 提和次数：同一局红方第 1、2 次提和被对方拒绝（红方提示“对方拒绝了和棋，对局继续”）；第 3 次提和对方不回应：约 29 秒时 `drawOffer` 仍在，约 33 秒时 `drawOffer=null`、`lastDrawRejectedBy=black`、对局仍 `playing`，红方提示“对方拒绝了和棋，对局继续”，随后红方正常走棋 200；第 4 次提和 → 409 `DRAW_LIMIT`“本局提和次数已用完”，页面“提和”按钮禁用并显示“还剩 0 次”。
- 证据：`evidence/ac009-ac021-steps.txt`、`evidence/ac021-draw-offers.json`、`evidence/ac021-01-draw-rejected-red-view-1440.png`、`evidence/ac021-02-third-offer-countdown-1440.png`、`evidence/ac021-03-after-30s-no-response-1440.png`、`evidence/lf011-02-leave-confirm-1440.png`、`evidence/ac021-04-opponent-left-result-1440.png`

#### LF-011 提和弹窗与离开确认弹窗 —— 达标

- 看到：对方提和时弹窗“{用户名} 提议和棋 / 同意后本局以和棋结束，双方积分不变。/ 30 秒内不回应视为拒绝（剩余 29 秒）/ 拒绝 · 同意和棋”；离开确认弹窗“离开即视为认输，本局判负，积分 −10。”按钮“继续下棋 / 认输并离开”。与原型“对方提和”“离开确认”一致。
- 证据：`evidence/lf011-01-draw-offer-dialog-1440.png`、`evidence/lf011-02-leave-confirm-1440.png`

#### LF-012 结果面板 —— 达标

- 看到：大字“胜利 / 失败 / 和棋”，原因（“黑方认输”“红方被将死”“双方同意和棋”），“积分 0 → 10（+10）”“积分 -10 → -10（不变）”，“排行榜名次已同步更新”，按钮“返回大厅 / 查看棋盘 / 再来一局”；“查看棋盘”关闭面板后显示终局棋盘，右侧显示“再来一局 / 返回大厅”。
- 证据：`evidence/ac009-01-A-resign-lose-1440.png`、`evidence/ac009-02-B-win-1440.png`、`evidence/ac009-03-draw-result-1440.png`、`evidence/ac004-03-game2-1440.png`、`evidence/lf012-view-board-after-close-1440.png`


#### AC-010（=AC10）德州 2～9 名真人、无电脑、正常一手流程、牌型比较与平分 —— 达标

- 预期（FR-061～FR-063、A-09～A-11）：盲注 5/10；单挑庄家下小盲；每人两张底牌只自己可见；四轮下注；可弃牌、过牌、跟注、加注、全下；摊牌牌型大者赢，相同平分；全下筹码不等时设边池；只有真人。
- 第 1 手（两人，造数牌序）：A 为庄 + 小盲 5，B 大盲 10；A 只看到自己的 As Ad，B 只看到自己的 7c 2d。B 抢先过牌 → 409 `NOT_YOUR_TURN`；A 翻牌前过牌 → 422 `cannot-check`；A 跟注 → B 过牌 → 翻牌 Kh 9s 4c，大盲先行动；B 过牌、A 下注到 15、B 加注到 30、A 跟注 → 转牌 3h 双方过牌 → 河牌 Jd 双方过牌 → 摊牌：A“一对 A”赢 80，B“高牌 K”；预期底池 5+5（盲）+10（跟）… = 80，A +40、B −40，实际一致。
- 第 2 手（平分）：公共牌 Ts Js Qs Ks As，双方都打公共牌的“皇家同花顺”，底池 200 平分 100 / 100，双方本手 0。
- 三人边池（第 2 手，造数牌序，起始筹码 990 / 1010 / 1000，三人全下）：预期主池 2970（三人）归“四条 A”，边池 20（两人）归“葫芦 7 带 A”，余 10 只有一人有资格退回；实际 `winners` 2970 / 20 / 10 与预期一致，三人余额变化 +1980 / −1000 / −980，与预期完全一致，之和 0。
- 房间中只有真人座位，没有电脑玩家。（界面上“平分底池”的文字问题见 LF-016。）
- 证据：`evidence/pk1-steps.txt`、`evidence/ac025-poker-hand1-views-preflop.json`、`evidence/ac010-01-preflop-BB-view-1440.png`、`evidence/lf016-01-showdown-A-1440.png`、`evidence/lf016-03-split-pot-A-1440.png`、`evidence/pk4-steps.txt`、`evidence/ac010-side-pot-hand2.json`、`evidence/ac010-03-side-pot-result-D-1440.png`

#### AC-011（=AC11）余额 1000 且与积分独立；入座带 1000；全下上限为桌上筹码；每手输赢计入余额 —— 达标

- 新账号 `/api/me`：`score 0`、`chipBalance 1000`。入座弹窗“将带入 1000 筹码上桌”，入座后桌上 1000、余额不变。全下金额：小盲后操作栏“全下 995”（`allInAmount=995`，即桌上剩余筹码），第 3 手 X 只能全下 950（其桌上筹码），全下后桌上为 0。每手结算：第 1 手后操作栏“本手你 +40，账号筹码余额 1,000 → 1,040”/“本手你 −40，账号筹码余额 1,000 → 960”，与 `/api/me` 一致；象棋积分始终 0 不受影响（“我的”页两张卡分开）。
- 证据：`evidence/pk1-steps.txt`、`evidence/lf015-02-sit-dialog-1440.png`、`evidence/lf014-01-my-turn-preflop-SB-1440.png`、`evidence/lf014-03-X-allin-button-1440.png`、`evidence/lf016-01-showdown-A-1440.png`、`evidence/lf016-02-showdown-B-1440.png`、`evidence/lf018-negative-balance-me-1440.png`

#### AC-012（=AC12）余额 0 或负数仍可入座带入 1000，余额可一直变负 —— 达标

- 过程：X 余额 1000 → 960（第 1 手）→ 第 3 手全下输光 960 → 余额 0、操作栏“下一手自动带入 1000，余额不另扣”→ 第 4 手开始时桌上自动补到 1000（记录“桌上筹码输光，自动带入 1000（余额不另扣）”），余额仍 0 → 全下输掉 1000 → 余额 −1000。X 离开牌桌后重新进入并点空座：入座弹窗“你的账号筹码余额为 -1,000。余额为 0 或负数也可以照常入座、照常带入 1000…”，确认后桌上 1000、余额仍 −1000；之后一手中离开输掉 10 → −1010（“我的”页与顶部栏 −1,010 以警示红色显示）。全过程没有任何因余额不足的阻止。
- 证据：`evidence/pk1-steps.txt`、`evidence/pk2-steps.txt`、`evidence/ac012-01-X-lost-all-1440.png`、`evidence/ac023-01-refill-hand4-1440.png`、`evidence/ac012-02-X-negative-1440.png`、`evidence/ac012-03-sit-dialog-negative-1440.png`、`evidence/lf018-negative-balance-me-1440.png`

#### AC-016（=AC16）德州超时或掉线自动过牌 / 弃牌，牌局不卡住 —— 达标

- 不行动可过牌：第 9 手小盲跟注后大盲不操作，30 秒后进入翻牌，记录“系统自动：… 超时，自动过牌”，`lastAction.auto=true`；页面倒计时“⏱ 27 秒”。
- 不能过牌：双方页面都关闭后（`connected=false`），面对大盲的小盲在约 30 秒后“系统自动：… 超时，自动弃牌”，5 秒后自动开始下一手，连续多手照常进行。
- 掉线：三人桌中 F 关闭页面，其他人看到 F 座位“⚠ … 掉线中”；轮到 F 时每次在前一事件后整 30.0 秒被“自动过牌”，该手一直进行到结束并开下一手。
- 证据：`evidence/pk2-steps.txt`、`evidence/lf014-04-bb-turn-can-check-1440.png`、`evidence/ac016-01-auto-check-log-A-1440.png`、`evidence/ac016-pk1-disconnected-autoplay-observation.json`、`evidence/ac016-pk1-disconnected-autoplay-state.json`、`evidence/ac016-02-F-disconnected-D-view-1440.png`、`evidence/ac016-03-auto-action-log-D-1440.png`、`evidence/ac016-pk4-auto-action-timing.json`

#### AC-022 盲注 5/10；至少 2 人自动开始；5 秒后下一手；中途入座下一手参与不补盲 —— 达标

- 一人在座时显示“等待其他玩家入座，至少 2 人入座自动开始”；第 2 人确认入座后 29 ms 内开始第 1 手（小盲 5、大盲 10）。第 1 手结束到第 2 手开始 4996 ms（结果栏“5 秒后开始下一手”）。F 在一手进行中入座：弹窗注明“本手正在进行，你将从下一手开始参与，不需补盲注。”，状态 `sitting-out-until-next-hand`、无底牌；下一手 F 为庄家位，状态 `active`，下注 0（没有补盲）。
- 证据：`evidence/pk1-steps.txt`、`evidence/pk4-steps.txt`、`evidence/lf015-04-sit-mid-hand-dialog-390.png`、`evidence/ac022-01-F-sitting-out-390.png`、`evidence/ac010-side-pot-hand2.json`

#### AC-023 手中离座视为弃牌、已下注计入输赢；输光下一手补 1000 且余额不另扣 —— 达标

- 手中离开：X 已下 10（大盲后过牌）时点“离开牌桌” → 弹窗“离开将视为本手弃牌，已下注的筹码计入本手输赢（结算到账号余额）”，“留下”后仍在座（`active`）；再点“弃牌并离开” → 回到大厅，记录“X 弃牌”“对手赢得底池 70（其他人都已弃牌）”，X 余额 −1000 → −1010（−10，即已下注筹码），对手 +10。手与手之间离开不弹窗、余额不变（−1000 → −1000）。
- 补码：见 AC-012（第 3 手输光后余额 0，第 4 手补到 1000，余额仍 0）。
- 证据：`evidence/pk2-steps.txt`、`evidence/ac023-02-leave-mid-hand-dialog-1440.png`、`evidence/ac023-03-after-X-left-A-view-1440.png`、`evidence/pk1-steps.txt`、`evidence/ac023-01-refill-hand4-1440.png`

#### LF-013 德州牌桌布局与座位信息 —— 不达标（产品缺陷）

- 符合的部分：椭圆桌面、9 个座位环绕，中间公共牌与底池；座位显示玩家名、桌上筹码、本轮下注、状态文字（“掉线中”“过牌”“跟注 5”等），轮到者有进度条与倒计时；页头“无限注 · 盲注 5 / 10 · 每次行动限时 30 秒 · 第 N 手”与“离开牌桌”；右侧“我的筹码”（桌上筹码、账号筹码余额）、“牌局记录”（系统自动操作以橙色单独样式列出）、“本桌规则”。
- 不符：**庄家 / 小盲 / 大盲标记在玩家名被截断时看不到**。标记排在玩家名之后、与名字同在一个截断的容器中；用户名 10～11 个字符（允许到 16 个）就会被挤出可见区域。实测：两人桌接口 `isDealer/isSmallBlind=true` 的 10 字符玩家座位上看不到“D”“小盲”，11 字符玩家看不到“大盲”（DOM 中元素中心点被遮挡，`elementFromPoint` 不命中，被类名 `nm` 的容器裁掉）；自己的座位因带“（我）”更容易被截断，如第 1 手自己是庄 + 小盲却没有任何标记；手机宽 390 下几乎所有座位都看不到。玩家因此无法从牌桌上看出谁是庄家、谁下盲注（FR-072 要求显示庄家、盲注位）。短名字（如“vt7e18zoh7r”在对手座位、“vtlvv10eocp”）时可以看到“D”“大盲”。
- 另见：手机宽 390 下“等待其他玩家入座 / 点击任意空座位入座”提示块压在“底池”标签上半部。
- 证据：`evidence/lf013-badges-A-1440.png`、`evidence/lf013-badges-B-1440.png`、`evidence/lf013-badges-A-390.png`、`evidence/lf013-badges-B-390.png`、`evidence/lf016-01-showdown-A-1440.png`、`evidence/ac016-02-F-disconnected-D-view-1440.png`、`evidence/lf013-01-table-A-1440.png`、`evidence/lf013-02-table-B-1440.png`、`evidence/lf013-03-table-390.png`、`evidence/lf015-03-spectator-390.png`

#### LF-014 轮到自己时的操作栏 —— 达标

- 看到：“弃牌”“跟注 5”（可过牌时“过牌”）、“加注到”滑块与数字框、“加注”、“全下 995”（N 为当前桌上筹码）、“⏱ 27 秒”。
- 证据：`evidence/lf014-01-my-turn-preflop-SB-1440.png`、`evidence/lf014-02-facing-raise-1440.png`、`evidence/lf014-03-X-allin-button-1440.png`、`evidence/lf014-04-bb-turn-can-check-1440.png`

#### LF-015 旁观入座、入座弹窗与离开弹窗 —— 达标

- 看到：不在座时操作栏“点击任意空座位入座，带入 1000 筹码”，空座显示“＋ 入座 N 号”（390 宽下 7 个空座按钮中心都可点击、都在视口内）；入座弹窗“将带入 1000 筹码上桌”、当前余额、“余额为 0 或负数也可以照常入座…”，手中入座另注明“从下一手开始参与，不需补盲注”；手中离开弹窗“离开将视为本手弃牌，已下注的筹码计入本手输赢”，按钮“留下 / 弃牌并离开”。
- 证据：`evidence/lf015-01-spectator-before-sit-1440.png`、`evidence/lf015-02-sit-dialog-1440.png`、`evidence/lf015-03-spectator-390.png`、`evidence/lf015-390-seat-buttons-clickability.json`、`evidence/lf015-04-sit-mid-hand-dialog-390.png`、`evidence/ac012-03-sit-dialog-negative-1440.png`、`evidence/ac023-02-leave-mid-hand-dialog-1440.png`

#### LF-016 一手结束时的结果显示 —— 不达标（产品缺陷）

- 符合的部分：单一赢家时桌面显示“vtnoxd213oq 以「一对 A」赢得底池 80”，赢家座位绿色高亮，摊牌玩家显示牌型；操作栏“本手你 +40，账号筹码余额 1,000 → 1,040”与“5 秒后开始下一手”；输光时“下一手自动带入 1000，余额不另扣”；真正平分时“平分底池：A 100（皇家同花顺）、B 100（皇家同花顺）”。
- 不符：**有边池、各池赢家不同时，桌面结果也写成“平分底池：…”**。三人全下（主池 2970 归“四条 A”，边池 20 归“葫芦 7 带 A”，余 10 退回）时显示“平分底池：vtxkzporai8 2,970（四条 A）、vtdyf5w0pd3 10（两对 A、K）、vtlvv10eocp 20（葫芦 7 带 A）”；实际没有任何平分，“两对 A、K”的 10 是没人跟的部分退回。显示与实际状态不符。
- 证据：`evidence/ac010-03-side-pot-result-D-1440.png`、`evidence/ac010-02-side-pot-result-F-390.png`、`evidence/ac010-side-pot-hand2.json`、`evidence/lf016-01-showdown-A-1440.png`、`evidence/lf016-02-showdown-B-1440.png`、`evidence/lf016-03-split-pot-A-1440.png`、`evidence/ac012-01-X-lost-all-1440.png`


#### AC-009（=AC9）将死 / 困毙 / 认输 / 超时 / 掉线判负并计分；和棋不变；和电脑同样；可为负；我的信息可见 —— 达标

- 预期：赢 +10、输 −10，同意和棋双方不变；和电脑只有玩家变化；积分可为负；顶部栏、我的信息看到新积分。
- 实测（每种结束方式均为联机或和电脑真实对局）：
  - 认输：A −10（0 → −10）、B +10（0 → 10），双方结果弹窗与顶部栏一致；“我的”页显示新积分与名次。
  - 同意和棋：结果“和棋 / 双方同意和棋 / 积分 -10 → -10（不变）”，`/api/me` 双方不变。
  - 将死：和电脑第 2 局电脑将死玩家，“红方被将死”，积分 −10 → −20。
  - 困毙：造数标准排列（两方均为标准身份），按我离线搜索得到的 75 步走法在服务端逐步重放（全部 200），终局黑方只剩将且不被将、没有合法走法，服务端判“黑方无子可走（困毙）”，红 0 → 10、黑 0 → −10。
  - 超时、掉线：见 AC-015（±10）。
  - 和电脑同样计分并可为负：和电脑认输两次 + 被将死一次，积分 0 → −10 → −20 → −30，结果中只有玩家一方 `scoreChanges`。
  - 对局中离开确认后判负 −10：见 AC-021。
- 证据：`evidence/ac009-ac021-steps.txt`、`evidence/ac009-01-A-resign-lose-1440.png`、`evidence/ac009-02-B-win-1440.png`、`evidence/ac009-03-draw-result-1440.png`、`evidence/ac009-04-me-page-1440.png`、`evidence/ac004-03-game2-1440.png`、`evidence/ac004-steps-games2-3.txt`、`evidence/ac009-stalemate-replay.json`、`evidence/ac009-06-stalemate-black-view-1440.png`、`evidence/ac009-07-stalemate-red-view-1440.png`、`evidence/ac015-steps.txt`

#### AC-015（=AC15）象棋超时或掉线判负并结算 —— 达标

- 超时：开局后红方不走，开局时 `turnDeadline` 距服务器当前 58.5 秒；30 秒时页面步时“29秒”；开局 59 秒后对局结束 `reason=timeout`，双方结果“红方超过 60 秒未走棋，超时判负”，红 0 → −10、黑 0 → +10。
- 掉线：黑方关闭页面，5 秒后红方页面对手信息下“● 已掉线，60 秒内未回来判负 56”，接口 `connected=false`；红方在第 25 秒走棋（让黑方的步时截止晚于掉线截止）；掉线 60 秒后 `reason=disconnect`，结果“黑方掉线超过 60 秒未回来，判负”，红 +10、黑 −10。和电脑对局中玩家从未连接，60 秒后 `reason=disconnect`、玩家 −10。
- 60 秒内回来：黑方走完一步后关闭页面（`connected=false`），21 秒后重新打开同一房间 → `status=playing`、`connected=true`、`disconnectDeadline=null`，页面显示当前 3 步局面与“轮到你走棋”，继续走棋 200；掉线发生 71 秒后对局仍在进行（未因掉线判负）。
- 证据：`evidence/ac015-steps.txt`、`evidence/ac015-01-T1-30s-timer-1440.png`、`evidence/ac015-02-T1-timeout-result-A-1440.png`、`evidence/ac015-03-T1-timeout-result-B-1440.png`、`evidence/lf010-01-opponent-disconnected-1440.png`、`evidence/ac015-04-T2-disconnect-result-1440.png`、`evidence/ac015-computer-disconnected.json`、`evidence/ac015-05-T3-reconnected-black-1440.png`、`evidence/ac015-06-T3-red-sees-reconnected-1440.png`

#### LF-010 等待对手、对手已加入、对方掉线 —— 达标

- 看到：等待时棋盘上“等待对手加入… / 房间已出现在大厅列表中，其他玩家可以加入。/ 开房者离开时房间解散”；对手到齐后“对手已到齐：A vs B”、双方“未准备 / 已准备”标签与“准备”按钮；对方掉线时对手信息卡下“● 已掉线，60 秒内未回来判负 55”倒计时。与原型对应状态一致。
- 证据：`evidence/ac019-01-xiangqi-waiting-1440.png`、`evidence/ac019-02-opponent-joined-1440.png`、`evidence/ac019-03-one-ready-B-view-1440.png`、`evidence/lf010-01-opponent-disconnected-1440.png`


#### AC-014（=AC14）排行榜按积分从高到低，结算后积分与名次变化 —— 达标

- 结算前（P 视角）：`1 T 10 / 2 P 0 / 3 Q -10`，页面表格同序，P 行带“（我）”。P 与 Q 联机对局、Q 认输后，P 在同一标签页从结果面板“返回大厅”再点“排行榜”：`1 P 10 / 1 T 10 / 3 Q -20`（积分相同并列第 1，Q 变为 −20），页面上方“你刚赢了一局：积分 0 → 10，名次 第 2 名 → 第 1 名 ↑1”，“我的名次”行也带“↑1”。110 人数据下全部 100 行按积分降序、名次 = 1 + 积分更高的人数（并列规则）成立，负分排在最后（W −20 为第 108 名）。
- 证据：`evidence/ac014-ac024-steps.txt`、`evidence/ac014-01-before-P-1440.png`、`evidence/ac014-02-after-P-1440.png`、`evidence/ac024-leaderboard-W-view.json`

#### AC-024 排行榜前 100 名、积分相同并列、自己的名次固定在底部 —— 不达标（产品缺陷）

- 符合的部分：110 名玩家时接口 `top` 恰好 100 行、页面表格 100 行 + 表头 + 我的行；并列名次正确（1、1、3、3…）；不在前 100 名的 W 在“我的名次”中显示“108 W（我）· 未进入前 100 名 −20”；在前 100 名内时自己的行高亮（`aria-current=true`）。
- 不符：**“我的名次”行没有固定在可见区域底部**。排行榜表格放在一个高 558 px、内容 4682 px 的内部滚动区里，“我的名次”行（`position: static`）排在第 100 行之后；打开页面时它不可见（列表滚动区顶部与中部时都不可见），只有把列表一直滚到最后才出现。原型 `leaderboard.html` 中“43 李华（我）”行固定在列表可见区域底部、列表在其后滚动；FR-080 要求“玩家自己的名次与积分始终显示在列表底部”。
- 证据：`evidence/ac024-01-W-outside-top100-1440.png`、`evidence/ac024-02-W-scrolled-1440.png`、`evidence/ac024-04-my-rank-1440-top.png`、`evidence/ac024-05-my-rank-1440-scrolled.png`、`evidence/ac024-04-my-rank-390-top.png`、`evidence/ac024-05-my-rank-390-scrolled.png`、`evidence/ac024-my-rank-position.json`、`evidence/ac024-my-rank-container.json`、`evidence/ac024-06-my-rank-after-scrolling-list-to-end-1440.png`、`evidence/ac024-03-P-in-top-highlight-1440.png`、`evidence/ac024-leaderboard-W-view.json`

#### LF-017 排行榜页 —— 不达标（产品缺陷）

- 符合的部分：标题“积分排行榜 · 中国象棋（盲棋）”，说明“按象棋积分从高到低排列…显示前 100 名；积分相同名次并列。”；前三名领奖台；表格列“名次 / 玩家 / 象棋积分”；自己的行高亮；刚结算后上方“积分 0 → 10，名次 第 2 名 → 第 1 名 ↑1”带升降标记。390 宽无横向滚动。
- 不符：自己的行没有“固定在列表底部”，玩家多于一屏时打开页面看不到自己的名次（同 AC-024）。
- 证据：`evidence/ac014-02-after-P-1440.png`、`evidence/lf017-390.png`、`evidence/ac024-01-W-outside-top100-1440.png`、`evidence/ac024-06-my-rank-after-scrolling-list-to-end-1440.png`、`evidence/ac024-my-rank-container.json`


#### AC-025 盖子身份、他人底牌在规定公开之前不能被任何玩家看到或获取 —— 达标

- 象棋：两名玩家页面在一局中收到的 39 帧 `room` 推送中，所有 `covered=true` 的棋子 `type` 均为 null，棋子字段只有 `at,color,covered,type,positionType`；造数排列已知时（如 b2 实为马），翻开前任何快照、推送、页面标签（“b2 红方盖子（炮位）”）都只出现位置类型，不出现真实身份；三局开局快照 `coveredTypeNonNull=0`。不合法走法的拒绝原因只依赖位置类型（马位按车走被拒，原因 `pattern`），不暴露真实身份。
- 德州：第 1 手翻牌前 A 的视图中只有自己的 As Ad，B 的视图中只有自己的 7c 2d（对方 `holeCards=null`，页面显示牌背）；旁观者 F 看不到任何人的底牌；扫描两名玩家 78 帧与旁观者 12 帧推送：别人的底牌只在 `showdown` / `between-hands` 阶段、且属于仍争夺底池的玩家时出现，违规 0 次；有人弃牌结束的一手（无摊牌）中弃牌者的底牌从未出现。
- 证据：`evidence/ac025-xiangqi-ws-frames.jsonl`、`evidence/ac005-three-games-reveals.json`、`evidence/ac006-illegal-first-moves.json`、`evidence/ac025-poker-hand1-views-preflop.json`、`evidence/ac025-poker-spectator-view.json`、`evidence/ac025-poker-ws-frames-pk1.jsonl`、`evidence/ac025-poker-spectator-ws-frames.jsonl`、`evidence/ac025-poker-frames-scan.json`、`evidence/ac010-01-preflop-BB-view-1440.png`

#### LF-003 顶部栏 —— 达标

- 看到：“DeonGame 对战游戏大厅”、导航“大厅 / 排行榜 / 我的”、象棋积分与德州筹码余额（负数红色警示：积分 −10 / −20，筹码 −1,000 / −1,010）、头像 + 用户名的个人菜单（展开：用户名、积分与名次、余额、“我的信息 / 积分排行榜 / 退出登录”）；390 宽只显示头像，点开菜单相同，点“积分排行榜”进入 `/leaderboard`。
- 证据：`evidence/lf003-user-menu-1440.png`、`evidence/lf003-user-menu-390.png`、`evidence/lf006-negative-balance-lobby-1440.png`、`evidence/ac004-03-game2-1440.png`、`evidence/lf003-lf008-steps.txt`

#### LF-004 大厅游戏卡片 —— 达标

- 看到：两张并排卡片；“中国象棋 · 盲棋”有“开房间”“和电脑下一局”，“德州扑克”有“开房间”；各自规则说明含限时（每步限时 60 秒 / 每次行动限时 30 秒）与“N 桌对局中 / N 桌进行中”；选中的卡片有金色边框突出。390 宽上下排列，无横向滚动。
- 证据：`evidence/lf004-lf005-lobby-xiangqi-1440.png`、`evidence/lf004-lf005-lobby-poker-1440.png`、`evidence/lf004-lf005-lobby-xiangqi-390.png`、`evidence/lf004-lf005-lobby-poker-390.png`

#### LF-005 房间列表 —— 达标

- 看到：表格列“房间 / 房主（积分）/ 人数 / 状态 / 加入”（德州为“房主”无积分）；人数“1 / 2”“2 / 9”“9 / 9”；状态标签“等待对手 / 对局中 / 已满 / 等待开局 / 进行中 · 下一手可加入”；不可加入的行灰显、按钮“已满”禁用；“全部 / 只看可加入”切换与“列表自动刷新 · 按创建时间从新到旧”；按创建时间从新到旧（接口 `createdAt` 降序，页面同序）；空列表“现在还没有房间”+“开一个房间”（象棋另有“先和电脑下一局”，德州只有“开一个房间”）。390 宽无横向滚动，表格文字换行较多但可读、按钮可点（见观察）。
- 证据：`evidence/lf004-lf005-lobby-xiangqi-1440.png`、`evidence/lf004-lf005-lobby-poker-1440.png`、`evidence/lf005-room-lists.json`、`evidence/lf005-empty-xiangqi-1440.png`、`evidence/lf005-empty-poker-1440.png`、`evidence/lf005-empty-xiangqi-390.png`、`evidence/lf005-empty-poker-390.png`、`evidence/ac002-02-C-sees-full-1440.png`、`evidence/ac002-05-poker-9of9-full-1440.png`、`evidence/lf003-lf008-steps.txt`

#### LF-006 大厅右侧栏 —— 达标

- 看到：“我的信息”（用户名、排行榜第 N 名、象棋积分、德州筹码余额；余额为负时“余额为 0 或负数也可以照常入座德州扑克。”）与“积分排行榜”前 5 名摘要和“全部 ›”。
- 证据：`evidence/lf006-negative-balance-lobby-1440.png`、`evidence/lf003-user-menu-1440.png`、`evidence/lf004-lf005-lobby-xiangqi-390.png`

#### LF-007 开房间弹窗与大厅提示条 —— 达标

- 看到：弹窗可选游戏，“房间名称 · 自动生成，不需填写”，象棋说明“开房后等待另一位玩家加入；两人都点「准备」后开局，执红执黑随机决定。”，德州说明“开房后你自动入座并带入 1000 筹码；盲注 小盲 5 / 大盲 10；至少 2 人入座即自动开始。”；“加入时已满员”为页面上方提示条，“已在其他房间”提示条带“回到对局”。
- 证据：`evidence/lf007-open-room-dialog-xiangqi-1440.png`、`evidence/lf007-open-room-dialog-poker-1440.png`、`evidence/ac002-06-join-just-full-alert-1440.png`、`evidence/ac018-01-lobby-already-in-room-1440.png`

#### LF-008 象棋房间布局 —— 达标

- 看到：页头房间名、模式标签“联机对战 / 和电脑”、“离开房间”；中间棋盘（执黑时翻转，本方在下）；对手信息（名字、红黑、积分、步时）与自己的信息（含“提和”“认输”）按原型分列棋盘两侧，390 宽时对手在棋盘上方、自己在下方；双方“被吃的棋子”（带“盖”角标）、“盲棋规则”、“走棋记录”（列表可滚动）；棋盘下方提示行“轮到你走棋”“等待对方走棋…”“被将军！轮到你走棋”“不能这样走：不符合这枚棋子的走法”。390 宽无横向滚动。
- 证据：`evidence/ac005-01-opening-red-view-1440.png`、`evidence/ac008-01-red-view-elephant-advisor-crossed-1440.png`、`evidence/lf008-in-check-black-1440.png`、`evidence/lf008-in-check-black-390.png`、`evidence/lf008-xiangqi-390.png`、`evidence/lf008-move-list-scrolled-1440.png`、`evidence/ac006-02-illegal-rejected-1440.png`、`evidence/ac004-01-computer-game-start-1440.png`

#### LF-018 我的信息页 —— 达标

- 看到：头像、用户名、“退出登录”；两张并列卡片“象棋积分”（大号数字、“排行榜第 N 名 · 查看排行榜”、计分规则“赢 +10 · 输 −10 · 和棋 0；和电脑对局同样计分；积分可以为负。”）与“德州扑克筹码余额”（大号数字、“与象棋积分相互独立…余额为负也可以继续玩。”）；余额为负时数字红色警示（−1,010）；新号显示 0 与 1,000。390 宽两卡上下排列、无横向滚动。
- 证据：`evidence/ac009-04-me-page-1440.png`、`evidence/lf018-negative-balance-me-1440.png`、`evidence/lf018-me-390.png`、`evidence/lf018-new-account-1440.png`、`evidence/lf018-new-account-390.png`

<!-- PROGRESS-START -->
## 进度

- 已验：本轮 recheck 20 项全部判完——AC1～AC16、AC-024、LF-013、LF-016、LF-017 均达标；其余条目沿用第 1 轮结论。
- 剩余：无。
- 下一步：无（提交结果信封）。
<!-- PROGRESS-END -->
