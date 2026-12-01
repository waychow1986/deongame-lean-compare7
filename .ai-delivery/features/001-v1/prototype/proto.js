/* 原型辅助脚本：页面导航条、状态切换、弹窗。数据全部写死，不连后端。 */
var Proto = (function () {
  var PAGES = [
    ['index.html', '登录 / 注册'],
    ['lobby.html', '大厅'],
    ['xiangqi.html', '象棋盲棋房间'],
    ['poker.html', '德州扑克牌桌'],
    ['leaderboard.html', '排行榜'],
    ['profile.html', '我的信息'],
    ['rules.html', '待定规则清单']
  ];

  function param(name) {
    var m = new RegExp('[?&]' + name + '=([^&#]*)').exec(location.search);
    return m ? decodeURIComponent(m[1]) : null;
  }

  function init(opts) {
    if (opts.topbar) topbar(opts.topbar, opts.me);
    var states = opts.states || [];
    var state = param('state') || (states[0] && states[0][0]) || '';
    var file = location.pathname.split('/').pop() || 'index.html';

    var bar = document.createElement('div');
    bar.className = 'proto-bar';
    var html = '<span><b>原型 · 第 1 轮</b>（静态演示，数据为示例）</span><span class="sep">|</span><span>页面：';
    PAGES.forEach(function (p) {
      html += '<a href="' + p[0] + '"' + (p[0] === file ? ' style="color:#ffd666"' : '') + '>' + p[1] + '</a> ';
    });
    html += '</span>';
    if (states.length) {
      html += '<span class="sep">|</span><span class="states">状态：';
      states.forEach(function (s) {
        html += '<a class="' + (s[0] === state ? 'on' : '') + '" href="?state=' + s[0] + '">' + s[1] + '</a>';
      });
      html += '</span>';
    }
    bar.innerHTML = html;
    document.body.insertBefore(bar, document.body.firstChild);

    document.querySelectorAll('[data-show]').forEach(function (el) {
      var list = el.getAttribute('data-show').split(/\s+/);
      if (list.indexOf(state) < 0) el.style.display = 'none';
    });
    document.querySelectorAll('[data-hide]').forEach(function (el) {
      var list = el.getAttribute('data-hide').split(/\s+/);
      if (list.indexOf(state) >= 0) el.style.display = 'none';
    });

    document.addEventListener('click', function () {
      var dd = document.querySelector('.dropdown'); if (dd) dd.classList.remove('open');
    });
    return state;
  }

  /* 顶栏：所有登录后页面共用。me 为写死的当前玩家「李华」 */
  function topbar(active, me) {
    me = me || { score: 120, chips: -2350 };
    var el = document.getElementById('topbar');
    if (!el) return;
    function nav(href, key, text) { return '<a href="' + href + '" class="' + (active === key ? 'on' : '') + '">' + text + '</a>'; }
    el.className = 'topbar';
    el.innerHTML =
      '<div class="logo">DeonGame<small>对战游戏大厅</small></div>' +
      '<div class="nav">' + nav('lobby.html', 'lobby', '大厅') + nav('leaderboard.html', 'rank', '排行榜') + nav('profile.html', 'me', '我的') + '</div>' +
      '<div class="spacer"></div>' +
      '<div class="me">' +
        '<span class="stat">象棋积分<b class="' + (me.score < 0 ? 'neg' : '') + '">' + me.score + '</b></span>' +
        '<span class="stat">德州筹码<b class="' + (me.chips < 0 ? 'neg' : '') + '">' + me.chips.toLocaleString() + '</b></span>' +
        '<span class="me-menu"><span class="avatar">李</span>李华 ▾</span>' +
        '<div class="dropdown">' +
          '<div class="row"><b>李华</b><div class="small muted">象棋积分 ' + me.score + ' · 第 37 名</div><div class="small muted">德州筹码余额 ' + me.chips.toLocaleString() + '</div></div>' +
          '<a class="item" href="profile.html">我的信息</a>' +
          '<a class="item" href="leaderboard.html">积分排行榜</a>' +
          '<a class="item" href="index.html">退出登录</a>' +
        '</div>' +
      '</div>';
    el.querySelector('.me-menu').addEventListener('click', function (e) {
      e.stopPropagation(); el.querySelector('.dropdown').classList.toggle('open');
    });
  }

  function open(id) { document.getElementById(id).classList.add('open'); }
  function close(id) { document.getElementById(id).classList.remove('open'); }

  return { init: init, param: param, open: open, close: close, topbar: topbar };
})();
