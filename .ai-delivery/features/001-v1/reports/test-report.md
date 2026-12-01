# DeonGame V1 独立测试报告（第 9 步 · verify · 第 1 轮）

- 测试环境：`AIDH_SERVICE_WEB_URL`（服务 `web`，候选提交 `38dfb23`），健康检查 `/healthz` 返回 200 `{"status":"ok"}`。
- 依据：意图第 3 版（AC1～AC16）、规格 `spec.md`（AC-001～AC-025、LF-001～LF-018、FR / SEC / A-xx）、已批准原型 `prototype/`、编码计划 `plan.md` 第 6 节接口契约与第 8 节可测性约定。没有 `system-current.md`（全新建设）。
- 方法：Playwright（Chromium）临时脚本放在仓库外 `/tmp/vt/`，多名玩家用独立的浏览器上下文；纯数据规则经公开接口 `/api/*` 验证并保存接口返回；罕见局面使用可测性约定 6.7 的造数入口（只在测试环境开放，令牌来自 `AIDH_SECRET_E2E_HOOKS_TOKEN`，不写入任何文件）。每个条目使用自己注册的测试账号（前缀 `vt`）。
- 证据目录：`evidence/`，每条结论下列出文件。

## 要判定的条目与预期

| 编号 | 考什么 | 风险 | 预期结果（来自规格 / 意图） |
|---|---|---|---|
| AC-001 | 注册、登录、错误密码被拒、用户名不能重复 | 高 | 合法注册 201 并进入大厅；正确密码登录进入大厅；错误密码 / 不存在用户都显示“用户名或密码错误”且留在登录页；重复用户名显示“该用户名已被注册”且不建号；退出后再访问大厅被带到登录页 |
| AC-002 | 开房、他人看到未满员房间并加入、满员不能加入 | 高 | A 开象棋房 → B 不刷新在列表看到并加入；象棋 2/2 后 C 看到“已满”且加入被拒（ROOM_FULL “该房间刚刚满员，无法加入”）；德州 9 人在座后第 10 人不能加入 |
| AC-003 | 联机对局，对方画面不刷新即显示 | 高 | 两个上下文准备后开局，红方走一步，黑方画面无刷新显示这步、翻开身份、轮到谁 |
| AC-004 | 和电脑下盲棋，电脑每步合法 | 高 | 点“和电脑下一局”立即开局；电脑自动走棋；电脑每步都在其走前公开快照的合法走法内（用本地独立实现的盲棋走法核对） |
| AC-005 | 开局将帅明放、15 盖子随机、多局不同 | 高 | 每方 e0/e9 将帅明放，15 个原位盖子外观相同、`type` 为 null；多局翻开得到的身份序列不同 |
| AC-006 | 盖子首步按位置类型走 | 高 | 马位盖子按车走被拒（棋盘不变、提示“不能这样走：…”），按马走成功；炮、兵、车、相、仕位同理 |
| AC-007 | 首步后立即翻开，之后按真实身份走 | 高 | 走后双方看到真实身份；炮位实为车的棋子翻开后可按车直走多格 |
| AC-008 | 翻开的相、仕可过河并在对方半场走 | 高 | 翻开的相走田过河并继续在对方半场走田；翻开的仕斜走出九宫并过河 |
| AC-009 | 胜 +10 负 −10 和 0；和电脑同样；可负；我的信息可见 | 高 | 认输：胜方 +10、负方 −10；同意和棋：不变；和电脑认输 −10，两次 −20（负数）；“我的”与顶部栏显示新积分；将死判负 |
| AC-010 | 德州 2～9 真人、正常一手、牌型比较与平分 | 高 | 盲注 5/10，各看到自己底牌；四轮下注；摊牌大牌型赢；同牌型平分；边池 |
| AC-011 | 余额 1000 与积分独立；入座带 1000；全下上限为桌上筹码；每手输赢计入余额 | 高 | 新号余额 1000、积分 0；入座桌上 1000；全下额 = 桌上筹码；余额 = 原 + 本手输赢 |
| AC-012 | 余额 0 或负仍可入座，可继续变负 | 高 | 余额 0 时入座带入 1000，再输后余额为负，再入座仍可 |
| AC-013 | 被吃盖子双方都看到身份 | 高 | 吃掉盖子后双方“被吃的棋子”显示真实身份并带“盖” |
| AC-014 | 排行榜按积分高到低，结算后变化 | 中 | 排行榜降序、并列名次；结算后积分与名次变化 |
| AC-015 | 象棋超时或掉线判负 | 高 | 60 秒不走 → 超时判负 ±10；关闭页面 60 秒 → 掉线判负；60 秒内回来继续 |
| AC-016 | 德州超时或掉线自动过牌 / 弃牌 | 高 | 30 秒不行动：可过牌时自动过牌，否则自动弃牌，记录标“系统自动”；牌局继续 |
| AC-017 | 用户名 / 密码格式边界，注册后自动进大厅 | 中 | 用户名 1/17 字符、非法字符被拒，2/16 字符与中文通过；密码 5/21 被拒，6/20 通过；确认不一致被拒；在对应输入项提示 |
| AC-018 | 一人一房 | 中 | 已在房间（含和电脑）时开房 / 加入 / 和电脑被拒并提示“回到对局” |
| AC-019 | 双方准备后才开局；等待中开房者离开解散 | 中 | 一方准备不开局；双方准备开局；等待中开房者离开，房间从列表消失 |
| AC-020 | 和电脑不在列表、不能提和、可认输 | 中 | 列表无此局；无“提和”按钮且接口返回 NOT_ALLOWED_VS_COMPUTER；认输 −10 |
| AC-021 | 对局中离开确认判负；提和最多 3 次；30 秒不回应视为拒绝 | 中 | 离开弹窗“认输并离开” → −10；第 4 次提和被拒“本局提和次数已用完”；30 秒后提和失效、对局继续 |
| AC-022 | 盲注 5/10；2 人自动开始；5 秒后下一手；中途入座下一手参与不补盲 | 中 | 同左 |
| AC-023 | 手中离座视为弃牌、已下注计入输赢；输光下一手补 1000 且余额不另扣 | 高 | 同左 |
| AC-024 | 排行榜前 100、并列、自己固定在底部 | 中 | 同左 |
| AC-025 | 盖子身份与他人底牌在公开前不可获取 | 高 | 页面与 `/api/rooms/{id}/state`、WebSocket 推送中盖子 `type` 为 null；他人底牌为 null；弃牌者底牌不公开 |
| LF-001～LF-018 | 规格“观感检查点” | 中 | 按规格条文与原型对应页面，在 1440 与 390 宽度各看一次 |

## 逐条结论

### AC-001（=AC1）注册、登录、错误密码被拒、用户名不能重复 —— 达标

- 操作（浏览器 1440 宽）：未登录打开 `/lobby` → 被带到 `/login`；“注册”页签填合法用户名与密码 → 进入 `/lobby`，顶部栏积分 0、筹码 1,000；“我的”→“退出登录” → 回到 `/login`，再开 `/lobby` 仍被带到 `/login`；错误密码登录 → 表单上方 `alert`“用户名或密码错误”，留在 `/login`；不存在的用户名 → 同一句提示；用已注册的用户名再注册 → 用户名下方“该用户名已被注册”，留在注册页；正确密码登录 → 进入 `/lobby`。密码输入框 `type=password`。
- 接口：重复注册返回 409 且该号原密码仍可登录（见 AC-017 证据中“大小写”与重复条目）；被拒的注册之后用同一用户名登录返回 401（未建号）。
- 证据：`evidence/ac001-steps.txt`、`evidence/ac001-01-login-page-1440.png`、`evidence/ac001-02-after-register-lobby-1440.png`、`evidence/ac001-03-wrong-password-1440.png`、`evidence/ac001-04-duplicate-username-1440.png`、`evidence/ac001-05-login-ok-lobby-1440.png`、`evidence/ac017-api-boundaries.json`

### AC-017 用户名 / 密码格式边界、注册后自动进入大厅 —— 达标

- 预期：用户名 2～16 字符（中文、英文字母、数字、下划线），密码 6～20 位，确认一致；不符合时被拒、在对应输入项说明、不建号。
- 实测（`POST /api/auth/register`，随后用同一用户名 / 密码登录核对是否建号）：1 字符 400、2 字符 201、16 字符 201、17 字符 400；中文 201、下划线 201；连字符 / 空格 / emoji 400；密码 5 位 400、6 位 201、20 位 201、21 位 400；确认不一致 400（`details.fields.confirmPassword`“两次输入的密码不一致”）。所有 400 之后登录均 401（未建号）。A-01：仅大小写不同的用户名可以注册（201）。
- 界面：用户名“a”、密码 5 位、确认不一致一次提交 → 三个输入项下方分别显示红色原因，URL 仍为 `/login`。注册成功后自动进入 `/lobby`（AC-001 截图）。
- 证据：`evidence/ac017-api-boundaries.json`、`evidence/ac017-01-register-invalid-1440.png`、`evidence/ac001-02-after-register-lobby-1440.png`

### LF-001 登录 / 注册页左右两栏 —— 达标

- 看到：左栏“DeonGame”、介绍“对战游戏大厅 · 联机对战，赢积分上排行榜”、两张游戏简介卡、“积分与筹码均为娱乐用虚拟数值，不能充值或兑换。”；右栏“登录 / 注册”页签表单；与原型 `index.html` 一致（左栏两张简介卡在产品中并排、原型中上下排列，内容一致，不影响使用）。390 宽改为上下单列，`scrollWidth`=390，无横向滚动。
- 证据：`evidence/ac001-01-login-page-1440.png`、`evidence/lf001-login-390.png`

### LF-002 注册表单三项、格式说明、字段级与表单级错误 —— 达标

- 看到：用户名、密码、确认密码三项；用户名下“2～16 位，可用中英文、数字、下划线”，密码下“6～20 位”；格式不符、用户名已被注册的错误显示在对应输入项下；登录失败在表单上方显示“用户名或密码错误”。页面说明“本期不提供找回密码与第三方登录。”（FR-006）。
- 证据：`evidence/ac017-01-register-invalid-1440.png`、`evidence/ac001-04-duplicate-username-1440.png`、`evidence/ac001-03-wrong-password-1440.png`、`evidence/lf002-register-390.png`

### AC-002（=AC2）开房、他人看到未满员房间并加入、满员不能加入 —— 达标

- 操作（三个独立浏览器上下文 A、B、C，1440 宽）：A 在“中国象棋 · 盲棋”卡片点“开房间” → 弹窗“开一个象棋盲棋房间”，房间名称“自动生成，不需填写” → 进入 `/xiangqi/{id}` 等待对手；B 未刷新页面，房间“A的房间”出现在列表中；B 点“加入 A的房间” → 进入同一房间；C 的列表该行变为“2 / 2 已满”，按钮“已满”禁用；“只看可加入”下该行消失；C 经接口加入返回 409 `ROOM_FULL`“该房间刚刚满员，无法加入”。开局后该行状态为“对局中”。
- 加入时恰好满员（FR-013）：C 的页面停止接收大厅推送（列表仍显示“1 / 2 等待对手 / 加入”），B 经接口加入后 C 点“加入” → 留在 `/lobby`，上方提示“该房间刚刚满员，无法加入。请选择其他房间或自己开一个。”，与原型“加入时已满员”状态一致。
- 德州 9 人：C 开德州房（自动坐 1 号），另 8 名玩家依次加入并入座 2～9 号；8 人在座时 `status=poker-playing, joinable=true`；9 人在座时 `players=9, status=full, joinable=false`；第 10 人加入返回 409 `ROOM_FULL`，界面该行“9 / 9 已满”、按钮禁用。
- 证据：`evidence/ac002-steps.txt`、`evidence/ac002-01-B-sees-room-1440.png`、`evidence/ac002-02-C-sees-full-1440.png`、`evidence/ac002-03-C-filter-joinable-1440.png`、`evidence/ac002-04-C-sees-playing-1440.png`、`evidence/ac002-C-join-full-response.json`、`evidence/ac002-race-steps.txt`、`evidence/ac002-06-join-just-full-alert-1440.png`、`evidence/ac002-poker-steps.txt`、`evidence/ac002-poker-9-full.json`、`evidence/ac002-05-poker-9of9-full-1440.png`

### AC-018 一人一房 —— 达标

- 操作：C 开德州房后回到大厅 → 上方提示条“你正在「C的房间」（德州扑克）中，同一时间只能在一个房间。回到对局”；点“和电脑下一局” → 留在 `/lobby`，提示同上；接口：开象棋房、和电脑、加入 D 的等待房间均返回 409 `ALREADY_IN_ROOM`；点“回到对局” → 回到 `/poker/{id}`。（“和电脑对局中”的一人一房另见 AC-020。）
- 证据：`evidence/ac002-steps.txt`、`evidence/ac018-01-lobby-already-in-room-1440.png`、`evidence/ac018-02-computer-rejected-1440.png`、`evidence/ac018-api-rejections.json`

### AC-019 双方都准备后才开局；等待中开房者离开则解散 —— 达标

- 操作：B 加入后 A 的画面显示“对手已到齐：A vs B”、双方“未准备”与“准备”按钮；只有 A 点“准备”后 `status=ready`（未开局，`ready=true,false`）；B 也点“准备”后 `status=playing`、`turn=red`，红黑随机（本次 A 黑、B 红）。D 开象棋房等待对手时离开：离开前房间在列表中，`leave` 204 后列表中不再有该房间。
- 证据：`evidence/ac002-steps.txt`、`evidence/ac019-01-xiangqi-waiting-1440.png`、`evidence/ac019-02-opponent-joined-1440.png`、`evidence/ac019-03-one-ready-B-view-1440.png`、`evidence/ac019-dissolve.json`

### AC-003（=AC3）两人在各自设备联机对局，对方走棋不刷新即显示 —— 达标

- 操作：A、B 两个独立浏览器上下文进入同一象棋房间并各自点“准备” → 开局（本局 A 红）。红方在自己页面选中 b2 盖子、点 b4；黑方页面未刷新，24 ms 内 b4 显示“红马”、b2 变为“空”，走棋记录出现“第 1 步 红：盖子（炮位）b2→b4，翻开为「马」”，提示变为“轮到你走棋”。
- 只有轮到的一方能走（FR-032）：黑方在红方回合走棋 → 409 `NOT_YOUR_TURN`“还没轮到你”；红方走黑方棋子 → 422 `not-own-piece`“不能这样走：这不是你的棋子”。
- 证据：`evidence/ac003-ac006-ac007-ac008-ac013-steps.txt`、`evidence/ac003-01-black-sees-red-move-1440.png`、`evidence/ac007-01-red-after-reveal-1440.png`、`evidence/ac006-turn-and-ownership.json`

### AC-005（=AC5）将帅明放、15 枚盖子随机打乱、多局不同 —— 达标

- 开局画面（红、黑两方视角）：e0 帅、e9 将正面显示，其余每方 15 枚在标准开局位置、统一显示为“?”背面，互相无法区分；页面数据中盖子 `type` 均为 null。
- 随机性：同一对玩家连开 3 局，每局双方各走 a、c、g、i 列的 4 枚兵卒位盖子，翻开序列分别为：第 1 局 兵/卒、车、炮、马、象…；第 2 局 相、士、兵、卒、马、士、兵、车；第 3 局 车、炮、相、士、炮、象、马、卒——三局互不相同，兵卒位上出现车、马、炮、相、士等其他身份；翻开的棋子颜色始终属于本方（只在本方之间打乱）。
- 证据：`evidence/ac005-01-opening-red-view-1440.png`、`evidence/ac005-02-opening-black-view-1440.png`、`evidence/ac005-three-games-reveals.json`

### AC-006（=AC6）盖子第一步按位置类型走，不符合被拒 —— 达标

- 界面：选中 b0（马位）盖子 → 提示“这枚棋子还盖着，第一步按它所在位置的「马」走，走完翻开”；点 b1（按车直走）→ 提示“不能这样走：不符合这枚棋子的走法”，b0 仍为盖子、b1 为空、仍轮到红方、走棋记录为空。选中 b2 → 提示按「炮」走，b2→b4 成功。
- 接口逐类拒绝（全部 422 `ILLEGAL_MOVE`，之后 `version` 不变、棋盘完全不变）：马位直走、马位蹩马腿 b0→d1、炮位斜走、炮位无炮架吃子 b2→b7、兵位未过河横走、兵位一次两格、车位斜走、车位越过己子（`blocked`）、相位直走、仕位第一步斜出九宫 d0→c1、仕位直走；合法对照：相位 c0→e2 在合法走法中，炮位 b2→b4、兵位 a3→a4、车位 a9→a8 / i9→i8 成功。
- 证据：`evidence/ac006-01-select-horse-cover-hint-1440.png`、`evidence/ac006-02-illegal-rejected-1440.png`、`evidence/ac006-illegal-first-moves.json`、`evidence/ac003-ac006-ac007-ac008-ac013-steps.txt`

### AC-007（=AC7）走完第一步立即翻开，之后按真实身份走 —— 达标

- 造数排列：红方炮位 b2 的真实身份为马。b2→b4（按炮走）后立即在 b4 翻开为“马”，红方提示“翻开了：「马」，此后按「马」的走法走”，黑方同时看到“红马”。此后 b4→b5（炮/车可走、马不可走）被拒 `pattern`；b4→a6（马的走法）成功并吃子。另：黑方车位 a9 实为马，a9→a8 后翻开为“马”（`revealed: horse`）。
- 证据：`evidence/ac007-01-red-after-reveal-1440.png`、`evidence/ac003-01-black-sees-red-move-1440.png`、`evidence/ac007-ac008-ac013-move-sequence.json`

### AC-008（=AC8）翻开的象、士可过河并在对方半场继续移动 —— 达标

- 造数排列：红方 a3 实为相、e3 实为仕。a3→a4 翻开“相”；a4→c6 走田过河（并吃黑方 c6 盖子）；c6→e8 在对方半场继续走田。e3→e4 翻开“仕”；e4→d5 斜走出九宫并过河；d5→c6 在对方半场继续斜走。全部 200 成功，终局画面中红“相”在 e8、红“仕”在 c6。
- 证据：`evidence/ac007-ac008-ac013-move-sequence.json`、`evidence/ac008-01-red-view-elephant-advisor-crossed-1440.png`、`evidence/ac008-02-black-view-1440.png`、`evidence/ac008-final-state-black-view.json`

### AC-013（=AC13）被吃的盖子双方都看到身份 —— 达标

- 造数排列：黑方 c6（卒位）实为象。红相 a4→c6 吃掉该盖子后，红方与黑方两个页面的“黑方被吃的棋子”都显示“象（盖）”（棋子图上带“盖”角标）；走棋记录“吃 黑方盖子（是「象」）”；接口 `captured.black=[{type:elephant,wasCovered:true}]`。随后红马 b4→a6 吃掉 a6 盖子，双方看到“卒（盖）”。
- 证据：`evidence/ac013-01-red-view-captured-cover-1440.png`、`evidence/ac013-02-black-view-captured-cover-1440.png`、`evidence/ac007-ac008-ac013-move-sequence.json`

### LF-009 盖子背面统一、将帅正面、选子与翻开提示 —— 达标

- 看到：盖子统一为“?”背面（红方红边、黑方黑边，同色之间无法区分），将帅正面；选中自己的盖子提示“第一步按它所在位置的「马」走，走完翻开”；翻开后提示“翻开了：「马」…”。
- 证据：`evidence/ac005-01-opening-red-view-1440.png`、`evidence/ac006-01-select-horse-cover-hint-1440.png`、`evidence/ac007-01-red-after-reveal-1440.png`

### AC-004（=AC4）不等人直接和电脑下盲棋，电脑每步合法 —— 达标

- 操作：大厅点“和电脑下一局” → 65 ms 进入 `/xiangqi/{id}`，页头“…和电脑的对局 · 中国象棋（盲棋）”“和电脑”，对手为“电脑 · 一个难度”，对局已开始（本局玩家执红；第 3 局玩家执黑，红黑随机）。电脑在轮到它时自动走棋，第一步约 1 秒内完成。
- 合法性核对：我用仓库外独立编写的盲棋走法生成器（只用公开信息：盖子按位置类型、翻开的相仕不受河界与九宫限制、将帅九宫、蹩马腿 / 塞象眼 / 炮隔子、走后不被将、将帅不对脸）对电脑每步之前的公开快照生成合法走法集合。先验证生成器：玩家方每一回合生成器的集合与服务端 `legalMoves` 完全一致（共 0 次不一致）。三局共 40 步电脑走棋（含 11 次翻开、8 次吃子），全部在合法集合内；第 2 局电脑将死玩家，结果“红方被将死”。
- 证据：`evidence/ac004-steps.txt`、`evidence/ac004-steps-games2-3.txt`、`evidence/ac004-computer-moves-check.json`、`evidence/ac004-computer-moves-check-games2-3.json`、`evidence/ac004-01-computer-game-start-1440.png`、`evidence/ac004-02-computer-game-midgame-1440.png`、`evidence/ac004-03-game2-1440.png`、`evidence/ac004-04-game3-1440.png`

### AC-020 和电脑对局不在房间列表、不能提和、可以认输 —— 达标

- 另一名玩家取房间列表，不含该局（`listContainsGame=false`）；页面没有“提和”按钮（数量 0），只有“认输”；提和接口返回 409 `NOT_ALLOWED_VS_COMPUTER`“和电脑对局不能提和”；点“认输” → 结果弹窗“失败 / 红方认输 / 积分 0 → -10（−10）/ 排行榜名次已同步更新”，`/api/me` 积分 −10。“再来一局”直接开新局（A-03）。
- 证据：`evidence/ac004-steps.txt`、`evidence/ac004-computer-moves-check.json`、`evidence/ac020-02-resign-result-1440.png`

### AC-021 对局中离开经确认判负；提和每方每局最多 3 次；30 秒不回应视为拒绝 —— 达标

- 离开：黑方对局中点“离开房间” → 弹窗“离开房间？对局还在进行中，离开即视为认输，本局判负，积分 −10。”按钮“继续下棋 / 认输并离开”；点“继续下棋” → 对局仍为 `playing`，留在房间；再点“认输并离开” → 回到 `/lobby`，黑方积分 10 → 0（−10），红方 −10 → 0（+10），红方看到“胜利 / 黑方认输 / 积分 -10 → 0（+10）”。
- 提和次数：同一局红方第 1、2 次提和被对方拒绝（红方提示“对方拒绝了和棋，对局继续”）；第 3 次提和对方不回应：约 29 秒时 `drawOffer` 仍在，约 33 秒时 `drawOffer=null`、`lastDrawRejectedBy=black`、对局仍 `playing`，红方提示“对方拒绝了和棋，对局继续”，随后红方正常走棋 200；第 4 次提和 → 409 `DRAW_LIMIT`“本局提和次数已用完”，页面“提和”按钮禁用并显示“还剩 0 次”。
- 证据：`evidence/ac009-ac021-steps.txt`、`evidence/ac021-draw-offers.json`、`evidence/ac021-01-draw-rejected-red-view-1440.png`、`evidence/ac021-02-third-offer-countdown-1440.png`、`evidence/ac021-03-after-30s-no-response-1440.png`、`evidence/lf011-02-leave-confirm-1440.png`、`evidence/ac021-04-opponent-left-result-1440.png`

### LF-011 提和弹窗与离开确认弹窗 —— 达标

- 看到：对方提和时弹窗“{用户名} 提议和棋 / 同意后本局以和棋结束，双方积分不变。/ 30 秒内不回应视为拒绝（剩余 29 秒）/ 拒绝 · 同意和棋”；离开确认弹窗“离开即视为认输，本局判负，积分 −10。”按钮“继续下棋 / 认输并离开”。与原型“对方提和”“离开确认”一致。
- 证据：`evidence/lf011-01-draw-offer-dialog-1440.png`、`evidence/lf011-02-leave-confirm-1440.png`

### LF-012 结果面板 —— 达标

- 看到：大字“胜利 / 失败 / 和棋”，原因（“黑方认输”“红方被将死”“双方同意和棋”），“积分 0 → 10（+10）”“积分 -10 → -10（不变）”，“排行榜名次已同步更新”，按钮“返回大厅 / 查看棋盘 / 再来一局”；“查看棋盘”关闭面板后显示终局棋盘，右侧显示“再来一局 / 返回大厅”。
- 证据：`evidence/ac009-01-A-resign-lose-1440.png`、`evidence/ac009-02-B-win-1440.png`、`evidence/ac009-03-draw-result-1440.png`、`evidence/ac004-03-game2-1440.png`、`evidence/lf012-view-board-after-close-1440.png`


### AC-010（=AC10）德州 2～9 名真人、无电脑、正常一手流程、牌型比较与平分 —— 达标

- 预期（FR-061～FR-063、A-09～A-11）：盲注 5/10；单挑庄家下小盲；每人两张底牌只自己可见；四轮下注；可弃牌、过牌、跟注、加注、全下；摊牌牌型大者赢，相同平分；全下筹码不等时设边池；只有真人。
- 第 1 手（两人，造数牌序）：A 为庄 + 小盲 5，B 大盲 10；A 只看到自己的 As Ad，B 只看到自己的 7c 2d。B 抢先过牌 → 409 `NOT_YOUR_TURN`；A 翻牌前过牌 → 422 `cannot-check`；A 跟注 → B 过牌 → 翻牌 Kh 9s 4c，大盲先行动；B 过牌、A 下注到 15、B 加注到 30、A 跟注 → 转牌 3h 双方过牌 → 河牌 Jd 双方过牌 → 摊牌：A“一对 A”赢 80，B“高牌 K”；预期底池 5+5（盲）+10（跟）… = 80，A +40、B −40，实际一致。
- 第 2 手（平分）：公共牌 Ts Js Qs Ks As，双方都打公共牌的“皇家同花顺”，底池 200 平分 100 / 100，双方本手 0。
- 三人边池（第 2 手，造数牌序，起始筹码 990 / 1010 / 1000，三人全下）：预期主池 2970（三人）归“四条 A”，边池 20（两人）归“葫芦 7 带 A”，余 10 只有一人有资格退回；实际 `winners` 2970 / 20 / 10 与预期一致，三人余额变化 +1980 / −1000 / −980，与预期完全一致，之和 0。
- 房间中只有真人座位，没有电脑玩家。（界面上“平分底池”的文字问题见 LF-016。）
- 证据：`evidence/pk1-steps.txt`、`evidence/ac025-poker-hand1-views-preflop.json`、`evidence/ac010-01-preflop-BB-view-1440.png`、`evidence/lf016-01-showdown-A-1440.png`、`evidence/lf016-03-split-pot-A-1440.png`、`evidence/pk4-steps.txt`、`evidence/ac010-side-pot-hand2.json`、`evidence/ac010-03-side-pot-result-D-1440.png`

### AC-011（=AC11）余额 1000 且与积分独立；入座带 1000；全下上限为桌上筹码；每手输赢计入余额 —— 达标

- 新账号 `/api/me`：`score 0`、`chipBalance 1000`。入座弹窗“将带入 1000 筹码上桌”，入座后桌上 1000、余额不变。全下金额：小盲后操作栏“全下 995”（`allInAmount=995`，即桌上剩余筹码），第 3 手 X 只能全下 950（其桌上筹码），全下后桌上为 0。每手结算：第 1 手后操作栏“本手你 +40，账号筹码余额 1,000 → 1,040”/“本手你 −40，账号筹码余额 1,000 → 960”，与 `/api/me` 一致；象棋积分始终 0 不受影响（“我的”页两张卡分开）。
- 证据：`evidence/pk1-steps.txt`、`evidence/lf015-02-sit-dialog-1440.png`、`evidence/lf014-01-my-turn-preflop-SB-1440.png`、`evidence/lf014-03-X-allin-button-1440.png`、`evidence/lf016-01-showdown-A-1440.png`、`evidence/lf016-02-showdown-B-1440.png`、`evidence/lf018-negative-balance-me-1440.png`

### AC-012（=AC12）余额 0 或负数仍可入座带入 1000，余额可一直变负 —— 达标

- 过程：X 余额 1000 → 960（第 1 手）→ 第 3 手全下输光 960 → 余额 0、操作栏“下一手自动带入 1000，余额不另扣”→ 第 4 手开始时桌上自动补到 1000（记录“桌上筹码输光，自动带入 1000（余额不另扣）”），余额仍 0 → 全下输掉 1000 → 余额 −1000。X 离开牌桌后重新进入并点空座：入座弹窗“你的账号筹码余额为 -1,000。余额为 0 或负数也可以照常入座、照常带入 1000…”，确认后桌上 1000、余额仍 −1000；之后一手中离开输掉 10 → −1010（“我的”页与顶部栏 −1,010 以警示红色显示）。全过程没有任何因余额不足的阻止。
- 证据：`evidence/pk1-steps.txt`、`evidence/pk2-steps.txt`、`evidence/ac012-01-X-lost-all-1440.png`、`evidence/ac023-01-refill-hand4-1440.png`、`evidence/ac012-02-X-negative-1440.png`、`evidence/ac012-03-sit-dialog-negative-1440.png`、`evidence/lf018-negative-balance-me-1440.png`

### AC-016（=AC16）德州超时或掉线自动过牌 / 弃牌，牌局不卡住 —— 达标

- 不行动可过牌：第 9 手小盲跟注后大盲不操作，30 秒后进入翻牌，记录“系统自动：… 超时，自动过牌”，`lastAction.auto=true`；页面倒计时“⏱ 27 秒”。
- 不能过牌：双方页面都关闭后（`connected=false`），面对大盲的小盲在约 30 秒后“系统自动：… 超时，自动弃牌”，5 秒后自动开始下一手，连续多手照常进行。
- 掉线：三人桌中 F 关闭页面，其他人看到 F 座位“⚠ … 掉线中”；轮到 F 时每次在前一事件后整 30.0 秒被“自动过牌”，该手一直进行到结束并开下一手。
- 证据：`evidence/pk2-steps.txt`、`evidence/lf014-04-bb-turn-can-check-1440.png`、`evidence/ac016-01-auto-check-log-A-1440.png`、`evidence/ac016-pk1-disconnected-autoplay-observation.json`、`evidence/ac016-pk1-disconnected-autoplay-state.json`、`evidence/ac016-02-F-disconnected-D-view-1440.png`、`evidence/ac016-03-auto-action-log-D-1440.png`、`evidence/ac016-pk4-auto-action-timing.json`

### AC-022 盲注 5/10；至少 2 人自动开始；5 秒后下一手；中途入座下一手参与不补盲 —— 达标

- 一人在座时显示“等待其他玩家入座，至少 2 人入座自动开始”；第 2 人确认入座后 29 ms 内开始第 1 手（小盲 5、大盲 10）。第 1 手结束到第 2 手开始 4996 ms（结果栏“5 秒后开始下一手”）。F 在一手进行中入座：弹窗注明“本手正在进行，你将从下一手开始参与，不需补盲注。”，状态 `sitting-out-until-next-hand`、无底牌；下一手 F 为庄家位，状态 `active`，下注 0（没有补盲）。
- 证据：`evidence/pk1-steps.txt`、`evidence/pk4-steps.txt`、`evidence/lf015-04-sit-mid-hand-dialog-390.png`、`evidence/ac022-01-F-sitting-out-390.png`、`evidence/ac010-side-pot-hand2.json`

### AC-023 手中离座视为弃牌、已下注计入输赢；输光下一手补 1000 且余额不另扣 —— 达标

- 手中离开：X 已下 10（大盲后过牌）时点“离开牌桌” → 弹窗“离开将视为本手弃牌，已下注的筹码计入本手输赢（结算到账号余额）”，“留下”后仍在座（`active`）；再点“弃牌并离开” → 回到大厅，记录“X 弃牌”“对手赢得底池 70（其他人都已弃牌）”，X 余额 −1000 → −1010（−10，即已下注筹码），对手 +10。手与手之间离开不弹窗、余额不变（−1000 → −1000）。
- 补码：见 AC-012（第 3 手输光后余额 0，第 4 手补到 1000，余额仍 0）。
- 证据：`evidence/pk2-steps.txt`、`evidence/ac023-02-leave-mid-hand-dialog-1440.png`、`evidence/ac023-03-after-X-left-A-view-1440.png`、`evidence/pk1-steps.txt`、`evidence/ac023-01-refill-hand4-1440.png`

### LF-013 德州牌桌布局与座位信息 —— 不达标（产品缺陷）

- 符合的部分：椭圆桌面、9 个座位环绕，中间公共牌与底池；座位显示玩家名、桌上筹码、本轮下注、状态文字（“掉线中”“过牌”“跟注 5”等），轮到者有进度条与倒计时；页头“无限注 · 盲注 5 / 10 · 每次行动限时 30 秒 · 第 N 手”与“离开牌桌”；右侧“我的筹码”（桌上筹码、账号筹码余额）、“牌局记录”（系统自动操作以橙色单独样式列出）、“本桌规则”。
- 不符：**庄家 / 小盲 / 大盲标记在玩家名被截断时看不到**。标记排在玩家名之后、与名字同在一个截断的容器中；用户名 10～11 个字符（允许到 16 个）就会被挤出可见区域。实测：两人桌接口 `isDealer/isSmallBlind=true` 的 10 字符玩家座位上看不到“D”“小盲”，11 字符玩家看不到“大盲”（DOM 中元素中心点被遮挡，`elementFromPoint` 不命中，被类名 `nm` 的容器裁掉）；自己的座位因带“（我）”更容易被截断，如第 1 手自己是庄 + 小盲却没有任何标记；手机宽 390 下几乎所有座位都看不到。玩家因此无法从牌桌上看出谁是庄家、谁下盲注（FR-072 要求显示庄家、盲注位）。短名字（如“vt7e18zoh7r”在对手座位、“vtlvv10eocp”）时可以看到“D”“大盲”。
- 另见：手机宽 390 下“等待其他玩家入座 / 点击任意空座位入座”提示块压在“底池”标签上半部。
- 证据：`evidence/lf013-badges-A-1440.png`、`evidence/lf013-badges-B-1440.png`、`evidence/lf013-badges-A-390.png`、`evidence/lf013-badges-B-390.png`、`evidence/lf016-01-showdown-A-1440.png`、`evidence/ac016-02-F-disconnected-D-view-1440.png`、`evidence/lf013-01-table-A-1440.png`、`evidence/lf013-02-table-B-1440.png`、`evidence/lf013-03-table-390.png`、`evidence/lf015-03-spectator-390.png`

### LF-014 轮到自己时的操作栏 —— 达标

- 看到：“弃牌”“跟注 5”（可过牌时“过牌”）、“加注到”滑块与数字框、“加注”、“全下 995”（N 为当前桌上筹码）、“⏱ 27 秒”。
- 证据：`evidence/lf014-01-my-turn-preflop-SB-1440.png`、`evidence/lf014-02-facing-raise-1440.png`、`evidence/lf014-03-X-allin-button-1440.png`、`evidence/lf014-04-bb-turn-can-check-1440.png`

### LF-015 旁观入座、入座弹窗与离开弹窗 —— 达标

- 看到：不在座时操作栏“点击任意空座位入座，带入 1000 筹码”，空座显示“＋ 入座 N 号”（390 宽下 7 个空座按钮中心都可点击、都在视口内）；入座弹窗“将带入 1000 筹码上桌”、当前余额、“余额为 0 或负数也可以照常入座…”，手中入座另注明“从下一手开始参与，不需补盲注”；手中离开弹窗“离开将视为本手弃牌，已下注的筹码计入本手输赢”，按钮“留下 / 弃牌并离开”。
- 证据：`evidence/lf015-01-spectator-before-sit-1440.png`、`evidence/lf015-02-sit-dialog-1440.png`、`evidence/lf015-03-spectator-390.png`、`evidence/lf015-390-seat-buttons-clickability.json`、`evidence/lf015-04-sit-mid-hand-dialog-390.png`、`evidence/ac012-03-sit-dialog-negative-1440.png`、`evidence/ac023-02-leave-mid-hand-dialog-1440.png`

### LF-016 一手结束时的结果显示 —— 不达标（产品缺陷）

- 符合的部分：单一赢家时桌面显示“vtnoxd213oq 以「一对 A」赢得底池 80”，赢家座位绿色高亮，摊牌玩家显示牌型；操作栏“本手你 +40，账号筹码余额 1,000 → 1,040”与“5 秒后开始下一手”；输光时“下一手自动带入 1000，余额不另扣”；真正平分时“平分底池：A 100（皇家同花顺）、B 100（皇家同花顺）”。
- 不符：**有边池、各池赢家不同时，桌面结果也写成“平分底池：…”**。三人全下（主池 2970 归“四条 A”，边池 20 归“葫芦 7 带 A”，余 10 退回）时显示“平分底池：vtxkzporai8 2,970（四条 A）、vtdyf5w0pd3 10（两对 A、K）、vtlvv10eocp 20（葫芦 7 带 A）”；实际没有任何平分，“两对 A、K”的 10 是没人跟的部分退回。显示与实际状态不符。
- 证据：`evidence/ac010-03-side-pot-result-D-1440.png`、`evidence/ac010-02-side-pot-result-F-390.png`、`evidence/ac010-side-pot-hand2.json`、`evidence/lf016-01-showdown-A-1440.png`、`evidence/lf016-02-showdown-B-1440.png`、`evidence/lf016-03-split-pot-A-1440.png`、`evidence/ac012-01-X-lost-all-1440.png`


### AC-009（=AC9）将死 / 困毙 / 认输 / 超时 / 掉线判负并计分；和棋不变；和电脑同样；可为负；我的信息可见 —— 达标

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

### AC-015（=AC15）象棋超时或掉线判负并结算 —— 达标

- 超时：开局后红方不走，开局时 `turnDeadline` 距服务器当前 58.5 秒；30 秒时页面步时“29秒”；开局 59 秒后对局结束 `reason=timeout`，双方结果“红方超过 60 秒未走棋，超时判负”，红 0 → −10、黑 0 → +10。
- 掉线：黑方关闭页面，5 秒后红方页面对手信息下“● 已掉线，60 秒内未回来判负 56”，接口 `connected=false`；红方在第 25 秒走棋（让黑方的步时截止晚于掉线截止）；掉线 60 秒后 `reason=disconnect`，结果“黑方掉线超过 60 秒未回来，判负”，红 +10、黑 −10。和电脑对局中玩家从未连接，60 秒后 `reason=disconnect`、玩家 −10。
- 60 秒内回来：黑方走完一步后关闭页面（`connected=false`），21 秒后重新打开同一房间 → `status=playing`、`connected=true`、`disconnectDeadline=null`，页面显示当前 3 步局面与“轮到你走棋”，继续走棋 200；掉线发生 71 秒后对局仍在进行（未因掉线判负）。
- 证据：`evidence/ac015-steps.txt`、`evidence/ac015-01-T1-30s-timer-1440.png`、`evidence/ac015-02-T1-timeout-result-A-1440.png`、`evidence/ac015-03-T1-timeout-result-B-1440.png`、`evidence/lf010-01-opponent-disconnected-1440.png`、`evidence/ac015-04-T2-disconnect-result-1440.png`、`evidence/ac015-computer-disconnected.json`、`evidence/ac015-05-T3-reconnected-black-1440.png`、`evidence/ac015-06-T3-red-sees-reconnected-1440.png`

### LF-010 等待对手、对手已加入、对方掉线 —— 达标

- 看到：等待时棋盘上“等待对手加入… / 房间已出现在大厅列表中，其他玩家可以加入。/ 开房者离开时房间解散”；对手到齐后“对手已到齐：A vs B”、双方“未准备 / 已准备”标签与“准备”按钮；对方掉线时对手信息卡下“● 已掉线，60 秒内未回来判负 55”倒计时。与原型对应状态一致。
- 证据：`evidence/ac019-01-xiangqi-waiting-1440.png`、`evidence/ac019-02-opponent-joined-1440.png`、`evidence/ac019-03-one-ready-B-view-1440.png`、`evidence/lf010-01-opponent-disconnected-1440.png`


### AC-014（=AC14）排行榜按积分从高到低，结算后积分与名次变化 —— 达标

- 结算前（P 视角）：`1 T 10 / 2 P 0 / 3 Q -10`，页面表格同序，P 行带“（我）”。P 与 Q 联机对局、Q 认输后，P 在同一标签页从结果面板“返回大厅”再点“排行榜”：`1 P 10 / 1 T 10 / 3 Q -20`（积分相同并列第 1，Q 变为 −20），页面上方“你刚赢了一局：积分 0 → 10，名次 第 2 名 → 第 1 名 ↑1”，“我的名次”行也带“↑1”。110 人数据下全部 100 行按积分降序、名次 = 1 + 积分更高的人数（并列规则）成立，负分排在最后（W −20 为第 108 名）。
- 证据：`evidence/ac014-ac024-steps.txt`、`evidence/ac014-01-before-P-1440.png`、`evidence/ac014-02-after-P-1440.png`、`evidence/ac024-leaderboard-W-view.json`

### AC-024 排行榜前 100 名、积分相同并列、自己的名次固定在底部 —— 不达标（产品缺陷）

- 符合的部分：110 名玩家时接口 `top` 恰好 100 行、页面表格 100 行 + 表头 + 我的行；并列名次正确（1、1、3、3…）；不在前 100 名的 W 在“我的名次”中显示“108 W（我）· 未进入前 100 名 −20”；在前 100 名内时自己的行高亮（`aria-current=true`）。
- 不符：**“我的名次”行没有固定在可见区域底部**。排行榜表格放在一个高 558 px、内容 4682 px 的内部滚动区里，“我的名次”行（`position: static`）排在第 100 行之后；打开页面时它不可见（列表滚动区顶部与中部时都不可见），只有把列表一直滚到最后才出现。原型 `leaderboard.html` 中“43 李华（我）”行固定在列表可见区域底部、列表在其后滚动；FR-080 要求“玩家自己的名次与积分始终显示在列表底部”。
- 证据：`evidence/ac024-01-W-outside-top100-1440.png`、`evidence/ac024-02-W-scrolled-1440.png`、`evidence/ac024-04-my-rank-1440-top.png`、`evidence/ac024-05-my-rank-1440-scrolled.png`、`evidence/ac024-04-my-rank-390-top.png`、`evidence/ac024-05-my-rank-390-scrolled.png`、`evidence/ac024-my-rank-position.json`、`evidence/ac024-my-rank-container.json`、`evidence/ac024-06-my-rank-after-scrolling-list-to-end-1440.png`、`evidence/ac024-03-P-in-top-highlight-1440.png`、`evidence/ac024-leaderboard-W-view.json`

### LF-017 排行榜页 —— 不达标（产品缺陷）

- 符合的部分：标题“积分排行榜 · 中国象棋（盲棋）”，说明“按象棋积分从高到低排列…显示前 100 名；积分相同名次并列。”；前三名领奖台；表格列“名次 / 玩家 / 象棋积分”；自己的行高亮；刚结算后上方“积分 0 → 10，名次 第 2 名 → 第 1 名 ↑1”带升降标记。390 宽无横向滚动。
- 不符：自己的行没有“固定在列表底部”，玩家多于一屏时打开页面看不到自己的名次（同 AC-024）。
- 证据：`evidence/ac014-02-after-P-1440.png`、`evidence/lf017-390.png`、`evidence/ac024-01-W-outside-top100-1440.png`、`evidence/ac024-06-my-rank-after-scrolling-list-to-end-1440.png`、`evidence/ac024-my-rank-container.json`


### AC-025 盖子身份、他人底牌在规定公开之前不能被任何玩家看到或获取 —— 达标

- 象棋：两名玩家页面在一局中收到的 39 帧 `room` 推送中，所有 `covered=true` 的棋子 `type` 均为 null，棋子字段只有 `at,color,covered,type,positionType`；造数排列已知时（如 b2 实为马），翻开前任何快照、推送、页面标签（“b2 红方盖子（炮位）”）都只出现位置类型，不出现真实身份；三局开局快照 `coveredTypeNonNull=0`。不合法走法的拒绝原因只依赖位置类型（马位按车走被拒，原因 `pattern`），不暴露真实身份。
- 德州：第 1 手翻牌前 A 的视图中只有自己的 As Ad，B 的视图中只有自己的 7c 2d（对方 `holeCards=null`，页面显示牌背）；旁观者 F 看不到任何人的底牌；扫描两名玩家 78 帧与旁观者 12 帧推送：别人的底牌只在 `showdown` / `between-hands` 阶段、且属于仍争夺底池的玩家时出现，违规 0 次；有人弃牌结束的一手（无摊牌）中弃牌者的底牌从未出现。
- 证据：`evidence/ac025-xiangqi-ws-frames.jsonl`、`evidence/ac005-three-games-reveals.json`、`evidence/ac006-illegal-first-moves.json`、`evidence/ac025-poker-hand1-views-preflop.json`、`evidence/ac025-poker-spectator-view.json`、`evidence/ac025-poker-ws-frames-pk1.jsonl`、`evidence/ac025-poker-spectator-ws-frames.jsonl`、`evidence/ac025-poker-frames-scan.json`、`evidence/ac010-01-preflop-BB-view-1440.png`

### LF-003 顶部栏 —— 达标

- 看到：“DeonGame 对战游戏大厅”、导航“大厅 / 排行榜 / 我的”、象棋积分与德州筹码余额（负数红色警示：积分 −10 / −20，筹码 −1,000 / −1,010）、头像 + 用户名的个人菜单（展开：用户名、积分与名次、余额、“我的信息 / 积分排行榜 / 退出登录”）；390 宽只显示头像，点开菜单相同，点“积分排行榜”进入 `/leaderboard`。
- 证据：`evidence/lf003-user-menu-1440.png`、`evidence/lf003-user-menu-390.png`、`evidence/lf006-negative-balance-lobby-1440.png`、`evidence/ac004-03-game2-1440.png`、`evidence/lf003-lf008-steps.txt`

### LF-004 大厅游戏卡片 —— 达标

- 看到：两张并排卡片；“中国象棋 · 盲棋”有“开房间”“和电脑下一局”，“德州扑克”有“开房间”；各自规则说明含限时（每步限时 60 秒 / 每次行动限时 30 秒）与“N 桌对局中 / N 桌进行中”；选中的卡片有金色边框突出。390 宽上下排列，无横向滚动。
- 证据：`evidence/lf004-lf005-lobby-xiangqi-1440.png`、`evidence/lf004-lf005-lobby-poker-1440.png`、`evidence/lf004-lf005-lobby-xiangqi-390.png`、`evidence/lf004-lf005-lobby-poker-390.png`

### LF-005 房间列表 —— 达标

- 看到：表格列“房间 / 房主（积分）/ 人数 / 状态 / 加入”（德州为“房主”无积分）；人数“1 / 2”“2 / 9”“9 / 9”；状态标签“等待对手 / 对局中 / 已满 / 等待开局 / 进行中 · 下一手可加入”；不可加入的行灰显、按钮“已满”禁用；“全部 / 只看可加入”切换与“列表自动刷新 · 按创建时间从新到旧”；按创建时间从新到旧（接口 `createdAt` 降序，页面同序）；空列表“现在还没有房间”+“开一个房间”（象棋另有“先和电脑下一局”，德州只有“开一个房间”）。390 宽无横向滚动，表格文字换行较多但可读、按钮可点（见观察）。
- 证据：`evidence/lf004-lf005-lobby-xiangqi-1440.png`、`evidence/lf004-lf005-lobby-poker-1440.png`、`evidence/lf005-room-lists.json`、`evidence/lf005-empty-xiangqi-1440.png`、`evidence/lf005-empty-poker-1440.png`、`evidence/lf005-empty-xiangqi-390.png`、`evidence/lf005-empty-poker-390.png`、`evidence/ac002-02-C-sees-full-1440.png`、`evidence/ac002-05-poker-9of9-full-1440.png`、`evidence/lf003-lf008-steps.txt`

### LF-006 大厅右侧栏 —— 达标

- 看到：“我的信息”（用户名、排行榜第 N 名、象棋积分、德州筹码余额；余额为负时“余额为 0 或负数也可以照常入座德州扑克。”）与“积分排行榜”前 5 名摘要和“全部 ›”。
- 证据：`evidence/lf006-negative-balance-lobby-1440.png`、`evidence/lf003-user-menu-1440.png`、`evidence/lf004-lf005-lobby-xiangqi-390.png`

### LF-007 开房间弹窗与大厅提示条 —— 达标

- 看到：弹窗可选游戏，“房间名称 · 自动生成，不需填写”，象棋说明“开房后等待另一位玩家加入；两人都点「准备」后开局，执红执黑随机决定。”，德州说明“开房后你自动入座并带入 1000 筹码；盲注 小盲 5 / 大盲 10；至少 2 人入座即自动开始。”；“加入时已满员”为页面上方提示条，“已在其他房间”提示条带“回到对局”。
- 证据：`evidence/lf007-open-room-dialog-xiangqi-1440.png`、`evidence/lf007-open-room-dialog-poker-1440.png`、`evidence/ac002-06-join-just-full-alert-1440.png`、`evidence/ac018-01-lobby-already-in-room-1440.png`

### LF-008 象棋房间布局 —— 达标

- 看到：页头房间名、模式标签“联机对战 / 和电脑”、“离开房间”；中间棋盘（执黑时翻转，本方在下）；对手信息（名字、红黑、积分、步时）与自己的信息（含“提和”“认输”）按原型分列棋盘两侧，390 宽时对手在棋盘上方、自己在下方；双方“被吃的棋子”（带“盖”角标）、“盲棋规则”、“走棋记录”（列表可滚动）；棋盘下方提示行“轮到你走棋”“等待对方走棋…”“被将军！轮到你走棋”“不能这样走：不符合这枚棋子的走法”。390 宽无横向滚动。
- 证据：`evidence/ac005-01-opening-red-view-1440.png`、`evidence/ac008-01-red-view-elephant-advisor-crossed-1440.png`、`evidence/lf008-in-check-black-1440.png`、`evidence/lf008-in-check-black-390.png`、`evidence/lf008-xiangqi-390.png`、`evidence/lf008-move-list-scrolled-1440.png`、`evidence/ac006-02-illegal-rejected-1440.png`、`evidence/ac004-01-computer-game-start-1440.png`

### LF-018 我的信息页 —— 达标

- 看到：头像、用户名、“退出登录”；两张并列卡片“象棋积分”（大号数字、“排行榜第 N 名 · 查看排行榜”、计分规则“赢 +10 · 输 −10 · 和棋 0；和电脑对局同样计分；积分可以为负。”）与“德州扑克筹码余额”（大号数字、“与象棋积分相互独立…余额为负也可以继续玩。”）；余额为负时数字红色警示（−1,010）；新号显示 0 与 1,000。390 宽两卡上下排列、无横向滚动。
- 证据：`evidence/ac009-04-me-page-1440.png`、`evidence/lf018-negative-balance-me-1440.png`、`evidence/lf018-me-390.png`、`evidence/lf018-new-account-1440.png`、`evidence/lf018-new-account-390.png`

## 未申报的自定事项

未发现。看到的辅助行为（游戏卡片桌数、空列表文案、“回到房间”、断线提示、德州牌局记录新到旧、单挑庄家下小盲、全下离开视为弃牌、排行榜刚结算提示、联机对局结束后留下者成为房主等）均在实现报告“实现中自定的事项”中列出。

## 观察（不判达标与否）

- 390 宽大厅房间列表中“人数”“状态”“加入”列很窄，“1 / 2”“等待对手”“加入”逐字换行显示；内容完整、可点击、无横向滚动。（`evidence/lf004-lf005-lobby-xiangqi-390.png`）
- 390 宽德州牌桌上方空座位框彼此略有重叠；7 个“入座 N 号座”按钮中心都可点击。（`evidence/lf015-390-seat-buttons-clickability.json`）
- 有边池时，只有一人有资格的那部分（无人跟注的多余筹码）在牌局记录中写成“以「两对 A、K」赢得 10”，实质是退回。（`evidence/ac010-03-side-pot-result-D-1440.png`）
- 象棋“认输”按钮点击即认输、不弹确认（规格只要求“离开房间”确认）。

## 冒烟的挑选与确认

- 本次端到端用例只有一条命令 `npm ci --no-audit --no-fund && npm run test:e2e`（34 条用例，含真实等待 30～60 秒的限时用例，全量约 6～8 分钟），不适合整条作冒烟。按实现报告与编码计划第 11 节的用例文件，挑选两条覆盖主路径、单独运行用时短的：
  1. 账号注册登录（`e2e/auth.spec.ts`）：`npm ci --no-audit --no-fund && npx playwright test e2e/auth.spec.ts`
  2. 象棋盲棋联机对局主路径（`e2e/xiangqi-online.spec.ts`：开房、加入、准备、走棋同步、翻开、等待中解散）：`npm ci --no-audit --no-fund && npx playwright test e2e/xiangqi-online.spec.ts`
- 实现报告“冒烟用例更新”为“无”（项目还没有冒烟集），没有需要确认的更新或去掉的用例。

## 汇总

- 验收标准 25 条：达标 24 条（AC-001～AC-023、AC-025），不达标 1 条（AC-024，产品缺陷）。
- 观感检查点 18 条：达标 15 条，不达标 3 条（LF-013、LF-016、LF-017，均为产品缺陷）。
- 无法验证：0 条。
- 需要修复的现象：① 德州牌桌庄家 / 小盲 / 大盲标记在玩家名被截断时看不到（LF-013）；② 有边池且各池赢家不同时，桌面结果写成“平分底池”（LF-016）；③ 排行榜“我的名次”行不固定在列表可见区域底部，玩家多于一屏时打开页面看不到自己的名次（AC-024、LF-017）。
- 测试数据：所有测试账号（前缀 `vt`、`vf`）已经造数入口 `DELETE /api/test/users/{username}` 删除。


<!-- PROGRESS-START -->
## 进度

- 已验：AC-001～AC-025、LF-001～LF-018 全部判完（不达标：AC-024、LF-013、LF-016、LF-017）。
- 剩余：无。
- 下一步：无（已提交结果信封）。
<!-- PROGRESS-END -->
