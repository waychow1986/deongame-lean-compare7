/* 象棋盲棋房间 · 原型交互脚本
 * 只为演示画面与规则效果：棋子身份在浏览器里随机生成，对手由脚本模拟。
 * 坐标：r 0..9（0 为黑方底线，9 为红方底线），c 0..8；原型中「我」固定执红在下方。 */
var state = Proto.init({ topbar: 'lobby', states: [
  ['waiting', '等待对手'], ['ready', '对手已加入'], ['playing', '联机对局'], ['ai', '和电脑对局'],
  ['midgame', '中局（象士过河）'], ['disconnect', '对方掉线'], ['draw-offer', '对方提和'],
  ['win', '结果：胜'], ['lose', '结果：负'], ['draw', '结果：和'], ['timeout', '结果：超时判负']
]});

var X0 = 66, Y0 = 68, S = 56;
var NAME_R = { R: '车', N: '马', B: '相', A: '仕', K: '帅', C: '炮', P: '兵' };
var NAME_B = { R: '車', N: '馬', B: '象', A: '士', K: '将', C: '砲', P: '卒' };
var TYPE_CN = { R: '车', N: '马', B: '象', A: '士', K: '将', C: '炮', P: '兵卒' };
var VALUE = { R: 9, N: 4, B: 2, A: 2, K: 100, C: 4.5, P: 1 };
var BACK = ['R', 'N', 'B', 'A', 'K', 'A', 'B', 'N', 'R'];

var board, turn = 'r', sel = null, last = null, over = false, moveNo = 0;
var caps = { r: [], b: [] }, timeLeft = 60, timerId = null, lastFlip = null;
var mode = state === 'ai' ? 'ai' : 'online';
var ME = 'r', OPP = 'b';

function nm(p) { return (p.c === 'r' ? NAME_R : NAME_B)[p.t]; }
function as(p) { return p.cov ? p.pos : p.t; }
function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

/* ---------- 开局：将帅明放，其余 15 枚在本方之间随机打乱并盖上 ---------- */
function newGame() {
  board = [];
  for (var r = 0; r < 10; r++) { board.push([]); for (var c = 0; c < 9; c++) board[r].push(null); }
  ['r', 'b'].forEach(function (col) {
    var back = col === 'r' ? 9 : 0, can = col === 'r' ? 7 : 2, paw = col === 'r' ? 6 : 3;
    var spots = [];
    BACK.forEach(function (t, c) { if (t !== 'K') spots.push([back, c, t]); });
    spots.push([can, 1, 'C'], [can, 7, 'C']);
    [0, 2, 4, 6, 8].forEach(function (c) { spots.push([paw, c, 'P']); });
    var ids = shuffle(spots.map(function (s) { return s[2]; }));
    spots.forEach(function (s, i) { board[s[0]][s[1]] = { c: col, t: ids[i], pos: s[2], cov: true }; });
    board[back][4] = { c: col, t: 'K', pos: 'K', cov: false };
  });
}

/* 中局示例：红相、红仕已在河对岸；黑象在红方半场；双方各有被吃的盖子 */
function midGame() {
  board = [];
  for (var r = 0; r < 10; r++) { board.push([]); for (var c = 0; c < 9; c++) board[r].push(null); }
  function put(r, c, col, t, pos, cov) { board[r][c] = { c: col, t: t, pos: pos || t, cov: !!cov }; }
  put(9, 4, 'r', 'K'); put(0, 4, 'b', 'K');
  put(3, 6, 'r', 'B'); put(4, 2, 'r', 'A'); put(5, 0, 'r', 'R'); put(7, 4, 'r', 'C');
  put(9, 0, 'r', 'N', 'R', 1); put(9, 1, 'r', 'P', 'N', 1); put(9, 3, 'r', 'R', 'A', 1); put(9, 7, 'r', 'B', 'N', 1); put(9, 8, 'r', 'A', 'R', 1);
  put(7, 7, 'r', 'P', 'C', 1); put(6, 4, 'r', 'P', 'P', 1); put(6, 8, 'r', 'C', 'P', 1); put(6, 6, 'r', 'P', 'P', 1);
  put(6, 2, 'b', 'B'); put(5, 6, 'b', 'N'); put(2, 4, 'b', 'R');
  put(0, 0, 'b', 'A', 'R', 1); put(0, 2, 'b', 'P', 'B', 1); put(0, 3, 'b', 'R', 'A', 1); put(0, 5, 'b', 'C', 'A', 1); put(0, 8, 'b', 'P', 'R', 1);
  put(2, 7, 'b', 'C', 'C', 1); put(3, 0, 'b', 'B', 'P', 1); put(3, 4, 'b', 'P', 'P', 1); put(3, 8, 'b', 'P', 'P', 1);
  caps.r = [{ c: 'r', t: 'P', wasCov: true }, { c: 'r', t: 'C', wasCov: false }, { c: 'r', t: 'B', wasCov: true }];
  caps.b = [{ c: 'b', t: 'A', wasCov: true }, { c: 'b', t: 'N', wasCov: true }, { c: 'b', t: 'P', wasCov: false }, { c: 'b', t: 'C', wasCov: true }];
  moveNo = 24;
  addLog('…（前 23 步略）');
  addLog('第 22 步 红：盖子（象位）走象步，翻开为「相」', true);
  addLog('第 23 步 黑：盖子（马位）吃 盖子 → 被吃的是红「相」', true);
  addLog('第 24 步 黑：象 过河进入红方半场（翻开的象、士允许过河）');
}

/* ---------- 走法（按「盲棋」规则） ---------- */
function inB(r, c) { return r >= 0 && r < 10 && c >= 0 && c < 9; }
function inPalace(col, r, c) { return c >= 3 && c <= 5 && (col === 'r' ? r >= 7 : r <= 2); }
function crossed(col, r) { return col === 'r' ? r <= 4 : r >= 5; }

function pseudo(b, r, c) {
  var p = b[r][c], t = as(p), out = [];
  function add(r2, c2) { if (!inB(r2, c2)) return; var q = b[r2][c2]; if (!q || q.c !== p.c) out.push([r2, c2]); }
  var D4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  if (t === 'R' || t === 'C') {
    D4.forEach(function (d) {
      var r2 = r + d[0], c2 = c + d[1], jumped = false;
      while (inB(r2, c2)) {
        var q = b[r2][c2];
        if (!jumped) {
          if (!q) out.push([r2, c2]);
          else { if (t === 'R') { if (q.c !== p.c) out.push([r2, c2]); break; } jumped = true; }
        } else if (q) { if (q.c !== p.c) out.push([r2, c2]); break; }
        r2 += d[0]; c2 += d[1];
      }
    });
  } else if (t === 'N') {
    [[-2, -1, -1, 0], [-2, 1, -1, 0], [2, -1, 1, 0], [2, 1, 1, 0], [-1, -2, 0, -1], [1, -2, 0, -1], [-1, 2, 0, 1], [1, 2, 0, 1]].forEach(function (m) {
      if (inB(r + m[2], c + m[3]) && !b[r + m[2]][c + m[3]]) add(r + m[0], c + m[1]);
    });
  } else if (t === 'B') {            // 象：田字、塞象眼；盲棋中不受河界限制
    [[2, 2], [2, -2], [-2, 2], [-2, -2]].forEach(function (m) {
      if (inB(r + m[0] / 2, c + m[1] / 2) && !b[r + m[0] / 2][c + m[1] / 2]) add(r + m[0], c + m[1]);
    });
  } else if (t === 'A') {            // 士：斜一步；盖着时在九宫内（第一步），翻开后不受九宫与河界限制
    [[1, 1], [1, -1], [-1, 1], [-1, -1]].forEach(function (m) {
      if (p.cov && !inPalace(p.c, r + m[0], c + m[1])) return;
      add(r + m[0], c + m[1]);
    });
  } else if (t === 'K') {
    D4.forEach(function (m) { if (inPalace(p.c, r + m[0], c + m[1])) add(r + m[0], c + m[1]); });
  } else if (t === 'P') {
    var f = p.c === 'r' ? -1 : 1;
    add(r + f, c);
    if (crossed(p.c, r)) { add(r, c - 1); add(r, c + 1); }
  }
  return out;
}

function findK(b, col) { for (var r = 0; r < 10; r++) for (var c = 0; c < 9; c++) { var p = b[r][c]; if (p && p.c === col && p.t === 'K') return [r, c]; } }
function attacked(b, col) {
  var k = findK(b, col), opp = col === 'r' ? 'b' : 'r';
  var ok = findK(b, opp);
  if (ok && k[1] === ok[1]) {        // 将帅照面
    var lo = Math.min(k[0], ok[0]), hi = Math.max(k[0], ok[0]), clear = true;
    for (var i = lo + 1; i < hi; i++) if (b[i][k[1]]) clear = false;
    if (clear) return true;
  }
  for (var r = 0; r < 10; r++) for (var c = 0; c < 9; c++) {
    var p = b[r][c];
    if (p && p.c === opp && p.t !== 'K') {
      if (pseudo(b, r, c).some(function (m) { return m[0] === k[0] && m[1] === k[1]; })) return true;
    }
  }
  return false;
}
function legalFrom(r, c) {
  var p = board[r][c];
  return pseudo(board, r, c).filter(function (m) {
    var keep = board[m[0]][m[1]];
    board[m[0]][m[1]] = p; board[r][c] = null;
    var bad = attacked(board, p.c);
    board[r][c] = p; board[m[0]][m[1]] = keep;
    return !bad;
  });
}
function allLegal(col) {
  var out = [];
  for (var r = 0; r < 10; r++) for (var c = 0; c < 9; c++) {
    var p = board[r][c];
    if (p && p.c === col) legalFrom(r, c).forEach(function (m) { out.push([r, c, m[0], m[1]]); });
  }
  return out;
}

/* ---------- 画棋盘 ---------- */
function X(c) { return X0 + c * S; }
function Y(r) { return Y0 + r * S; }
function drawLines() {
  var s = '<g stroke="#6b4a1f" stroke-width="1.4" fill="none">';
  s += '<rect x="' + (X0 - 6) + '" y="' + (Y0 - 6) + '" width="' + (8 * S + 12) + '" height="' + (9 * S + 12) + '" stroke-width="2.5"/>';
  for (var r = 0; r < 10; r++) s += '<line x1="' + X(0) + '" y1="' + Y(r) + '" x2="' + X(8) + '" y2="' + Y(r) + '"/>';
  for (var c = 0; c < 9; c++) {
    if (c === 0 || c === 8) s += '<line x1="' + X(c) + '" y1="' + Y(0) + '" x2="' + X(c) + '" y2="' + Y(9) + '"/>';
    else { s += '<line x1="' + X(c) + '" y1="' + Y(0) + '" x2="' + X(c) + '" y2="' + Y(4) + '"/>'; s += '<line x1="' + X(c) + '" y1="' + Y(5) + '" x2="' + X(c) + '" y2="' + Y(9) + '"/>'; }
  }
  [[0, 2], [7, 9]].forEach(function (p) {
    s += '<line x1="' + X(3) + '" y1="' + Y(p[0]) + '" x2="' + X(5) + '" y2="' + Y(p[1]) + '"/>';
    s += '<line x1="' + X(5) + '" y1="' + Y(p[0]) + '" x2="' + X(3) + '" y2="' + Y(p[1]) + '"/>';
  });
  s += '</g><g fill="#6b4a1f" font-size="28" font-family="KaiTi,STKaiti,serif" text-anchor="middle">';
  s += '<text x="' + X(1.6) + '" y="' + (Y(4.5) + 10) + '">楚　河</text><text x="' + X(6.4) + '" y="' + (Y(4.5) + 10) + '">汉　界</text></g>';
  document.getElementById('lines').innerHTML = s;
}

function render(flipAt) {
  var wrap = document.getElementById('board');
  wrap.querySelectorAll('.pc,.dot,.from').forEach(function (e) { e.remove(); });
  if (last) { var f = document.createElement('div'); f.className = 'from'; f.style.left = X(last[1]) + 'px'; f.style.top = Y(last[0]) + 'px'; wrap.appendChild(f); }
  for (var r = 0; r < 10; r++) for (var c = 0; c < 9; c++) {
    var p = board[r][c]; if (!p) continue;
    var d = document.createElement('div');
    d.className = 'pc ' + p.c + (p.cov ? ' cov' : '') + (sel && sel[0] === r && sel[1] === c ? ' sel' : '') +
      (last && last[2] === r && last[3] === c ? ' last' : '') + (flipAt && flipAt[0] === r && flipAt[1] === c ? ' flip' : '');
    d.style.left = X(c) + 'px'; d.style.top = Y(r) + 'px';
    d.textContent = p.cov ? '' : nm(p);
    d.title = p.cov ? '盖着的棋子（' + (p.c === 'r' ? '红' : '黑') + '方）：第一步按「' + TYPE_CN[p.pos] + '」走' : nm(p);
    (function (r, c) { d.onclick = function () { clickSq(r, c); }; })(r, c);
    wrap.appendChild(d);
  }
  if (sel) legalFrom(sel[0], sel[1]).forEach(function (m) {
    var dot = document.createElement('div');
    dot.className = 'dot' + (board[m[0]][m[1]] ? ' cap' : '');
    dot.style.left = X(m[1]) + 'px'; dot.style.top = Y(m[0]) + 'px';
    dot.onclick = function (e) { e.stopPropagation(); doMove(sel[0], sel[1], m[0], m[1]); };
    wrap.appendChild(dot);
  });
  renderCaps();
  document.getElementById('p-me').classList.toggle('turn', !over && turn === ME);
  document.getElementById('p-opp').classList.toggle('turn', !over && turn === OPP);
}
function renderCaps() {
  ['r', 'b'].forEach(function (col) {
    document.getElementById('cap-' + col).innerHTML = caps[col].map(function (p) {
      return '<span class="cap ' + col + '" title="' + (p.wasCov ? '被吃时还盖着，吃掉后公开身份' : '') + '">' + nm(p) + (p.wasCov ? '<span class="c">盖</span>' : '') + '</span>';
    }).join('') || '<span class="small muted">暂无</span>';
  });
}
function hint(t) { document.getElementById('hint').innerHTML = t; }
function addLog(t, rv) {
  var l = document.getElementById('log'), d = document.createElement('div');
  if (rv) d.className = 'rv';
  d.textContent = t; l.appendChild(d); l.scrollTop = 99999;
}

/* ---------- 操作 ---------- */
function clickSq(r, c) {
  if (over || turn !== ME) return;
  var p = board[r][c];
  if (sel) {
    var ok = legalFrom(sel[0], sel[1]).some(function (m) { return m[0] === r && m[1] === c; });
    if (ok) return doMove(sel[0], sel[1], r, c);
  }
  if (p && p.c === ME) {
    sel = [r, c];
    var n = legalFrom(r, c).length;
    hint(p.cov ? '这枚棋子还盖着，第一步按它所在位置的「<b>' + TYPE_CN[p.pos] + '</b>」走，走完翻开' + (n ? '' : ' · <span class="neg">现在没有可走的位置</span>')
               : '选中「' + nm(p) + '」' + (n ? '' : ' · <span class="neg">现在没有可走的位置</span>'));
  } else if (sel) {
    hint('<span class="neg">不能这样走</span>：' + (board[sel[0]][sel[1]].cov ? '盖着的棋子只能按所在位置的「' + TYPE_CN[board[sel[0]][sel[1]].pos] + '」走' : '不符合该棋子的走法'));
  }
  render();
}

function doMove(r, c, r2, c2) {
  var p = board[r][c], q = board[r2][c2], who = p.c === 'r' ? '红' : '黑';
  moveNo++;
  var desc = '第 ' + moveNo + ' 步 ' + who + '：' + (p.cov ? '盖子（' + TYPE_CN[p.pos] + '位）' : nm(p));
  if (q) {
    caps[q.c].push({ c: q.c, t: q.t, wasCov: q.cov });
    desc += ' 吃 ' + (q.cov ? '盖子 → 被吃的是' + (q.c === 'r' ? '红' : '黑') + '「' + nm(q) + '」' : '「' + nm(q) + '」');
  } else desc += ' 走一步';
  board[r2][c2] = p; board[r][c] = null;
  var flip = null;
  if (p.cov) { p.cov = false; flip = [r2, c2]; desc += '，翻开为「' + nm(p) + '」'; }
  addLog(desc, !!flip || (q && q.cov));
  last = [r, c, r2, c2]; sel = null;
  turn = turn === 'r' ? 'b' : 'r';
  render(flip);
  if (flip && p.c === ME) hint('翻开了：<b>' + nm(p) + '</b>，此后按「' + nm(p) + '」的走法走' + ((p.t === 'B' || p.t === 'A') ? '，可以过河' : ''));
  checkEnd();
  if (!over) { resetTimer(); if (turn === OPP) oppMove(); else if (!flip) hint(attacked(board, ME) ? '<span class="neg">被将军！</span>轮到你走棋' : '轮到你走棋'); }
}

function checkEnd() {
  var moves = allLegal(turn);
  if (!moves.length) {
    var inCheck = attacked(board, turn);
    finish(turn === ME ? 'lose' : 'win', inCheck ? 'mate' : 'stale');
  }
}

/* 对手：联机时由脚本模拟「对方走棋」；人机时为电脑（一个难度档位，原型中优先吃子） */
function oppMove() {
  hint(mode === 'ai' ? '电脑思考中…' : '等待对方走棋…');
  setTimeout(function () {
    if (over) return;
    var moves = allLegal(OPP), best = null, bs = -1;
    moves.forEach(function (m) {
      var q = board[m[2]][m[3]], s = Math.random() + (q ? VALUE[as(q)] * 2 : 0);
      if (s > bs) { bs = s; best = m; }
    });
    if (best) doMove(best[0], best[1], best[2], best[3]);
  }, mode === 'ai' ? 900 : 1600);
}

/* ---------- 计时 ---------- */
function resetTimer() {
  timeLeft = 60; clearInterval(timerId);
  timerId = setInterval(function () {
    if (over) return clearInterval(timerId);
    timeLeft--; paintTimer();
    if (timeLeft <= 0) { clearInterval(timerId); finish(turn === ME ? 'lose' : 'win', 'timeout'); }
  }, 1000);
  paintTimer();
}
function paintTimer() {
  var a = document.getElementById(turn === ME ? 't-me' : 't-opp'), b = document.getElementById(turn === ME ? 't-opp' : 't-me');
  a.innerHTML = timeLeft + '<small>秒</small>'; a.classList.toggle('low', timeLeft <= 10);
  b.innerHTML = '60<small>秒 · 等待</small>'; b.classList.remove('low');
}

/* ---------- 结束 ---------- */
var REASON = {
  mate: { win: '对方被将死', lose: '你被将死' }, stale: { win: '对方无子可走（困毙）', lose: '你无子可走（困毙）' },
  resign: { win: '对方认输', lose: '你认输了' }, timeout: { win: '对方超时未走棋', lose: '你超过 60 秒未走棋，超时判负' },
  offline: { win: '对方掉线超过 60 秒未回来', lose: '你掉线超过 60 秒' }
};
function finish(res, why) {
  over = true; clearInterval(timerId); sel = null; render();
  var t = { win: '胜利！', lose: '本局告负', draw: '和棋' }[res];
  document.getElementById('r-title').textContent = t;
  document.getElementById('r-title').style.color = res === 'win' ? '#c0392b' : res === 'lose' ? '#555' : '#2f5d50';
  document.getElementById('r-reason').textContent = res === 'draw' ? '双方同意和棋' : REASON[why || 'mate'][res];
  document.getElementById('r-delta').innerHTML = res === 'win' ? '积分 120 → <b class="pos">130</b>（+10）'
    : res === 'lose' ? '积分 120 → <b class="neg">110</b>（−10）' : '积分 120 → <b>120</b>（不变）';
  hint('对局已结束');
  if (mode === 'ai') document.getElementById('r-again').href = 'xiangqi.html?state=ai';
  Proto.open('m-result');
}
function resign() { if (!over && confirm('确定认输？本局判负，积分 −10。')) finish('lose', 'resign'); }
function leave() {
  if (state === 'waiting' || state === 'ready' || over) { location.href = 'lobby.html'; return; }
  Proto.open('m-leave');
}
var drawsLeft = 3;
function offerDraw() {
  if (over) return;
  if (mode === 'ai') return;
  if (!drawsLeft) { hint('本局提和次数已用完'); return; }
  drawsLeft--;
  hint('已向对方提和，等待回应…（本局还可提和 ' + drawsLeft + ' 次）');
  setTimeout(function () { if (!over) hint('对方拒绝了和棋，对局继续'); }, 2500);
}

/* ---------- 按状态初始化 ---------- */
drawLines();
if (state === 'midgame') midGame(); else newGame();
render();

if (mode === 'ai') {
  document.getElementById('room-title').textContent = '和电脑对局 · 中国象棋（盲棋）';
  document.getElementById('room-tag').textContent = '人机对局 · 同样计分';
  document.getElementById('opp-name').textContent = '电脑';
  document.getElementById('opp-av').textContent = '电';
  document.getElementById('opp-av').style.background = '#555';
  document.getElementById('opp-score').textContent = '一个难度档位';
  document.getElementById('btn-draw').className = 'btn disabled';
  document.getElementById('draw-note').innerHTML = '和电脑对局不能提和 <span class="tbd" title="R15 人机对局是否提供提和">R15</span>';
}

if (state === 'waiting' || state === 'ready') {
  over = true;
  document.getElementById(state === 'waiting' ? 'ov-wait' : 'ov-ready').style.display = 'flex';
  if (state === 'waiting') { document.getElementById('p-opp').style.opacity = .4; document.getElementById('opp-name').textContent = '等待加入'; document.getElementById('opp-score').textContent = ''; }
  hint(state === 'waiting' ? '等待对手加入' : '等待双方准备');
  document.getElementById('t-me').innerHTML = '—'; document.getElementById('t-opp').innerHTML = '—';
} else if (['win', 'lose', 'draw', 'timeout'].indexOf(state) >= 0) {
  addLog('（示例对局记录略）');
  finish(state === 'timeout' ? 'lose' : state, state === 'timeout' ? 'timeout' : 'mate');
} else {
  if (state === 'midgame') hint('中局示例：红「相」已在对方半场，黑「象」也过了河——翻开的象、士可以过河');
  else hint('开局：将帅明放，其余棋子随机盖上。点自己的盖子看看它按什么走');
  resetTimer();
  if (state === 'disconnect') {
    turn = OPP; resetTimer(); clearInterval(timerId);
    document.getElementById('opp-off').style.display = '';
    var bn = document.getElementById('banner'); bn.style.display = '';
    bn.innerHTML = '对方掉线了，正在等待重连。<b id="off2">60</b> 秒内未回来，对方判负、你 +10 积分。';
    var left = 60;
    timerId = setInterval(function () {
      left--; document.getElementById('off-left').textContent = left; document.getElementById('off2').textContent = left;
      if (left <= 0) { clearInterval(timerId); bn.style.display = 'none'; finish('win', 'offline'); }
    }, 1000);
    hint('对方掉线中（原型中倒计时为真实 60 秒）');
  }
  if (state === 'draw-offer') Proto.open('m-draw');
}
