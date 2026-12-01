/* 德州扑克牌桌 · 原型脚本：每个状态是一张写死的「快照」，不连后端。 */
var state = Proto.init({ topbar: 'lobby', me: { score: 120, chips: -2350 }, states: [
  ['seat', '进房入座'], ['waiting', '等人开局'], ['preflop', '轮到我'], ['flop', '他人行动/掉线'],
  ['timeout-me', '我超时自动弃牌'], ['showdown', '摊牌赢'], ['split', '平分底池'], ['busted', '输光自动补码']
]});

var POS = [[50, 410], [24, 392], [9, 225], [20, 40], [40, 0], [60, 0], [80, 40], [91, 225], [76, 392]];
var SUIT = { s: '♠', h: '♥', d: '♦', c: '♣' };
function card(c, cls) {
  if (c === 'back') return '<span class="card-x back ' + (cls || '') + '"></span>';
  if (!c) return '<span class="card-x ph ' + (cls || '') + '"></span>';
  var hl = c.slice(-1) === '*'; if (hl) c = c.slice(0, -1);
  var r = c[0] === 'T' ? '10' : c[0], s = c[1];
  return '<span class="card-x ' + (s === 'h' || s === 'd' ? 'red ' : '') + (hl ? 'hl ' : '') + (cls || '') + '">' + r + '<span>' + SUIT[s] + '</span></span>';
}
function fmt(n) { return (n < 0 ? '-' : '') + Math.abs(n).toLocaleString(); }

function P(name, stack, o) { o = o || {}; o.name = name; o.stack = stack; return o; }
var BASE = function () {
  return [P('李华（我）', 1000, { me: 1 }), P('大白', 1460), P('阿强', 820), P('夜猫子', 1000), null, P('小卒过河', 2310), null, P('翻翻乐', 640), null];
};

var S = {};
S.seat = function () {
  var p = BASE(); p[0] = null;
  p[3].cards = 'back'; p[5].cards = 'back'; p[7].cards = 'back'; p[1].fold = 1; p[2].fold = 1;
  p[3].turn = 1; p[3].t = 70; p[3].d = 1; p[5].bet = 40;
  return { players: p, board: ['Ah', '7c', '2d'], pot: 120, stack: null,
    note: '点击空座位入座（本手进行中，下一手开始参与）',
    bar: '<span>你正在旁观。点击任意<b style="color:#ffd666">空座位</b>入座，带入 1000 筹码。</span>',
    log: ['第 18 手开始，庄家：夜猫子', '翻牌：A♥ 7♣ 2♦', '小卒过河 下注 40'] };
};
S.waiting = function () {
  var p = [P('李华（我）', 1000, { me: 1 }), null, null, null, null, null, null, null, null];
  return { players: p, board: [], pot: 0, note: '等待其他玩家入座 · 至少 2 人即自动开局',
    bar: '<span>已入座，带入 1000 筹码。等待其他玩家入座…</span><span class="spacer"></span><span class="small" style="color:#9fb5aa">房间已出现在大厅列表中</span>',
    log: ['你入座 1 号位，带入 1000'], hand: '—' };
};
S.preflop = function () {
  var p = BASE();
  p[0].cards = ['As', 'Kd']; p[0].turn = 1; p[0].t = 73;
  p[1].cards = 'back'; p[2].cards = 'back'; p[3].cards = 'back'; p[3].d = 1;
  p[5].cards = 'back'; p[5].bet = 5; p[5].tag = '小盲'; p[5].stack -= 5;
  p[7].cards = 'back'; p[7].bet = 10; p[7].tag = '大盲'; p[7].stack -= 10;
  return { players: p, board: [], pot: 15,
    bar: '<a class="btn fold" href="?state=timeout-me">弃牌</a>' +
         '<a class="btn" href="?state=flop">跟注 10</a>' +
         '<span class="small">加注到</span><input type="range" min="20" max="1000" value="40" oninput="document.getElementById(\'rv\').textContent=this.value"><b id="rv" style="width:40px">40</b>' +
         '<a class="btn primary" href="?state=flop">加注</a>' +
         '<a class="btn dark" href="?state=flop" title="全下最多押上桌上的 1000 筹码">全下 1000</a>' +
         '<span class="small" style="color:#ffd666;margin-left:6px">⏱ 22 秒</span>',
    log: ['第 18 手开始，庄家：夜猫子', '小卒过河 下小盲 5', '翻翻乐 下大盲 10', '发底牌', '轮到你行动（30 秒）'] };
};
S.flop = function () {
  var p = BASE();
  p[0].cards = ['As', 'Kd']; p[0].bet = 60; p[0].stack = 930;
  p[1].fold = 1; p[1].st = '已弃牌'; p[2].fold = 1; p[2].st = '超时 · 自动弃牌';
  p[3].cards = 'back'; p[3].d = 1; p[3].turn = 1; p[3].t = 40; p[3].off = 1; p[3].st = '掉线中 · 到时自动过牌/弃牌';
  p[5].cards = 'back'; p[5].st = '掉线 · 已自动过牌'; p[5].off = 1; p[5].stack = 2300;
  p[7].cards = 'back'; p[7].bet = 60; p[7].stack = 570;
  return { players: p, board: ['Ah', '7c', '2d', null, null], pot: 40,
    note: '夜猫子 已掉线：轮到他时若 30 秒内未回来，系统自动过牌，不能过牌时自动弃牌',
    bar: '<span>等待 <b>夜猫子</b> 行动…（12 秒）</span><span class="spacer"></span><a class="btn" href="?state=showdown">（原型）跳到摊牌</a>',
    log: ['翻牌前：大白 弃牌', '翻牌前：阿强 30 秒未行动，系统自动弃牌', '翻牌前：你 跟注 10，其余跟注/过牌，底池 40', '翻牌：A♥ 7♣ 2♦',
      { sys: '小卒过河 已掉线，系统自动过牌' }, '翻翻乐 下注 60', '你 跟注 60', { sys: '夜猫子 已掉线，等待其行动（剩 12 秒）' }] };
};
S['timeout-me'] = function () {
  var p = S.preflop().players;
  p[0].turn = 0; p[0].fold = 1; p[0].st = '超时 · 自动弃牌'; p[0].cards = ['As', 'Kd'];
  p[1].turn = 1; p[1].t = 90;
  return { players: p, board: [], pot: 15,
    note: '你 30 秒内未行动；面对下注不能过牌，系统已替你自动弃牌',
    bar: '<span>本手你已弃牌，等待下一手…</span><span class="spacer"></span><a class="btn" href="?state=preflop">（原型）回到轮到我</a>',
    log: ['轮到你行动（30 秒）', { sys: '你 30 秒未行动，系统自动弃牌' }, '轮到 大白'] };
};
S.showdown = function () {
  var p = BASE();
  p[0].cards = ['As*', 'Kd*']; p[0].win = 1; p[0].stack = 1350; p[0].st = '两对 A K · 赢 520';
  p[1].fold = 1; p[2].fold = 1;
  p[3].cards = ['Qs', 'Qh']; p[3].st = '一对 Q'; p[3].stack = 830; p[3].d = 1;
  p[5].cards = ['8s', '8c']; p[5].st = '一对 8'; p[5].stack = 2140;
  p[7].fold = 1; p[7].st = '转牌时弃牌'; p[7].stack = 470;
  return { players: p, board: ['Ah*', '7c', '2d', 'Kc*', '9s'], pot: 520,
    result: '李华 以「两对 A、K」赢得底池 520',
    bar: '<span>本手你 <b style="color:#6fdc8c">+350</b>，账号筹码余额 -2,350 → <b>-2,000</b></span><span class="spacer"></span><span class="small" style="color:#9fb5aa">5 秒后开始下一手</span>',
    stack: 1350, bal: -2000,
    log: ['转牌：K♣ · 河牌：9♠', '摊牌：李华 两对 A K；夜猫子 一对 Q；小卒过河 一对 8', { sys: '李华 赢得底池 520' }, '本手结算已计入账号余额'] };
};
S.split = function () {
  var p = BASE();
  p[0].cards = ['9d*', '2c']; p[0].win = 1; p[0].st = '顺子 5-9 · 平分 300'; p[0].stack = 1100;
  p[3].cards = ['9h*', '3s']; p[3].win = 1; p[3].st = '顺子 5-9 · 平分 300'; p[3].stack = 1100; p[3].d = 1;
  p[1].fold = 1; p[2].fold = 1; p[5].fold = 1; p[5].st = '河牌时弃牌'; p[7].fold = 1;
  return { players: p, board: ['5h*', '6c*', '7d*', '8s*', 'Kc'], pot: 600,
    result: '李华、夜猫子 牌型相同（顺子 5-9），平分底池 600，各得 300',
    bar: '<span>本手你 <b style="color:#6fdc8c">+100</b>，账号筹码余额 -2,350 → <b>-2,250</b></span>',
    stack: 1100, bal: -2250, log: ['摊牌：李华 顺子 5-9；夜猫子 顺子 5-9', { sys: '牌型相同，平分底池 600' }] };
};
S.busted = function () {
  var p = BASE();
  p[0].cards = ['Qd', 'Qc']; p[0].stack = 0; p[0].st = '全下 1000 · 输';
  p[7].cards = ['7h*', '7d*']; p[7].win = 1; p[7].stack = 2640; p[7].st = '葫芦 · 赢 2,000';
  p[1].fold = 1; p[2].fold = 1; p[3].fold = 1; p[5].fold = 1;
  return { players: p, board: ['7s*', 'Qs*', '2c', '2d*', 'Ah'], pot: 2000,
    note: '你的桌上筹码已输光 · 下一手开始时自动补到 1000，可以继续玩',
    result: '翻翻乐 以「葫芦 7 带 2」赢得底池 2,000',
    bar: '<span>本手你 <b style="color:#ff8a80">-1,000</b>，账号筹码余额 -2,350 → <b style="color:#ff8a80">-3,350</b>。下一手自动带入 1000，余额不另扣</span>',
    stack: 0, bal: -3350,
    log: ['你 全下 1000（以桌上筹码为上限）', '翻翻乐 跟注', { sys: '翻翻乐 赢得底池 2,000' }, { sys: '你的桌上筹码输光，下一手自动补到 1000' }] };
};

function render() {
  var s = (S[state] || S.preflop)();
  var t = document.getElementById('table');
  t.querySelectorAll('.seat,.chip-bet').forEach(function (e) { e.remove(); });
  s.players.forEach(function (p, i) {
    var d = document.createElement('div'); d.className = 'seat';
    d.style.left = POS[i][0] + '%'; d.style.top = POS[i][1] + 'px';
    if (!p) {
      d.innerHTML = '<div class="empty-seat"' + (state === 'seat' ? ' onclick="Proto.open(\'m-seat\')">＋ 入座' : '>空座') + '</div>';
    } else {
      d.className += (p.turn ? ' turn' : '') + (p.fold ? ' fold' : '') + (p.win ? ' win' : '');
      var cards = Array.isArray(p.cards) ? p.cards.map(function (c) { return card(c, 'sm'); }).join('') : p.cards === 'back' ? card('back', 'sm') + card('back', 'sm') : '';
      d.innerHTML = '<div class="hole">' + cards + '</div><div class="box">' +
        '<div class="nm">' + (p.off ? '⚠ ' : '') + p.name + (p.d ? '<span class="badge d">D</span>' : '') + (p.tag ? '<span class="badge b">' + p.tag + '</span>' : '') + '</div>' +
        '<div class="stk">' + fmt(p.stack) + '</div><div class="st">' + (p.st || (p.fold ? '已弃牌' : '')) + '</div>' +
        (p.turn ? '<div class="tbar"><i style="width:' + p.t + '%"></i></div>' : '') + '</div>';
      if (p.bet) {
        var b = document.createElement('div'); b.className = 'chip-bet'; b.textContent = p.bet;
        b.style.left = 'calc(' + (POS[i][0] + (50 - POS[i][0]) * .35) + '% - 16px)';
        b.style.top = (POS[i][1] + 60 + (230 - POS[i][1] - 60) * .45) + 'px';
        t.appendChild(b);
      }
    }
    t.appendChild(d);
  });
  var bc = s.board.slice(); while (bc.length < 5) bc.push(null);
  document.getElementById('board').innerHTML = bc.map(function (c) { return card(c); }).join('');
  document.getElementById('pot').textContent = '底池 ' + fmt(s.pot);
  document.getElementById('result').textContent = s.result || '';
  var n = document.getElementById('note');
  if (s.note) { n.style.display = ''; n.textContent = s.note; } else n.style.display = 'none';
  var bar = document.getElementById('actions'); bar.innerHTML = s.bar;
  if (s.stack === null) document.getElementById('my-stack').textContent = '未入座';
  else if (s.stack !== undefined) document.getElementById('my-stack').textContent = fmt(s.stack);
  else document.getElementById('my-stack').textContent = fmt(s.players[0] ? s.players[0].stack : 0);
  if (s.bal !== undefined) { document.getElementById('my-bal').textContent = fmt(s.bal); Proto.topbar('lobby', { score: 120, chips: s.bal }); }
  if (s.hand) document.getElementById('hand-no').textContent = s.hand;
  document.getElementById('plog').innerHTML = s.log.map(function (l) {
    return typeof l === 'string' ? '<div>' + l + '</div>' : '<div class="sys">' + l.sys + '</div>';
  }).join('');
}
function leave() {
  if (state === 'seat' || state === 'waiting' || state === 'timeout-me' || state === 'showdown' || state === 'split' || state === 'busted') location.href = 'lobby.html?game=pk';
  else Proto.open('m-leave');
}
render();
