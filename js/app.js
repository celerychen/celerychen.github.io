(function(){
  var tabs = document.querySelectorAll('#tabs .tab');
  var views = document.querySelectorAll('.view');
  var drawer = document.getElementById('toc');
  var mask = document.getElementById('drawer-mask');
  var fab = document.getElementById('fab');
  var loaded = {};

  function closeDrawer(){
    drawer.classList.remove('open');
    mask.classList.remove('show');
  }

  // ===== 惰性加载：首次进入某标签时 fetch 对应 views/<name>.html 并注入到容器 =====
  function loadView(v, cb){
    cb = cb || function(){};
    if(loaded[v]){ cb(); return; }
    var sec = document.querySelector('.view[data-view="' + v + '"]');
    if(!sec){ cb(); return; }
    var src = sec.getAttribute('data-src');
    if(!src){ loaded[v] = true; cb(); return; }
    sec.innerHTML = '<div class="intro" style="padding:48px 24px;color:var(--muted);text-align:center">加载中…</div>';
    fetch(src + (src.indexOf("?") >= 0 ? "&" : "?") + "v=20260812").then(function(r){
      if(!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    }).then(function(html){
      sec.innerHTML = html;
      loaded[v] = true;
      // 内容注入后重新触发 MathJax 渲染（动态加载的板块内 $...$ 公式）
      if(window.MathJax && MathJax.typesetPromise){ MathJax.typesetPromise(); }
      cb();
    }).catch(function(){
      sec.innerHTML = '<div class="intro" style="padding:48px 24px;color:var(--muted);text-align:center">' +
        '板块内容加载失败：请通过本地 HTTP 服务或预览面板打开本站（直接双击以 file:// 打开时，浏览器会阻止加载子页面文件）。</div>';
      loaded[v] = true;
      cb();
    });
  }

  function switchTo(v, target){
    // 同步 URL hash（replaceState 不触发 hashchange，避免递归）
    var want = target ? '#' + v + '/' + target : '#' + v;
    if(location.hash !== want){ try{ history.replaceState(null, '', want); }catch(e){} }
    tabs.forEach(function(x){ x.classList.toggle('active', x.getAttribute('data-view') === v); });
    document.querySelectorAll('#drawer-tabs .dtab').forEach(function(x){
      x.classList.toggle('active', x.getAttribute('data-view') === v);
    });
    views.forEach(function(s){
      s.classList.toggle('active', s.getAttribute('data-view') === v);
    });
    window.scrollTo({top:0, behavior:'smooth'});
    loadView(v, function(){
      var sec = document.querySelector('.view[data-view="' + v + '"]');
      // 优先激活指定文章（hash 直达），否则默认该板块左栏第一篇文章
      var li = null;
      if(target && sec){ li = sec.querySelector('.article-list li[data-target="' + target + '"]'); }
      if(!li && sec){ li = sec.querySelector('.article-list li[data-target]'); }
      if(li){
        sec.querySelectorAll('.article-list li').forEach(function(x){ x.classList.remove('active'); });
        li.classList.add('active');
        var pid = li.getAttribute('data-target');
        sec.querySelectorAll('.panel').forEach(function(p){
          p.classList.toggle('active', p.getAttribute('data-panel') === pid);
        });
      }
      buildTOC(); onScroll(); markScrollables();
    });
  }
  tabs.forEach(function(t){
    t.addEventListener('click', function(){ switchTo(t.getAttribute('data-view')); });
  });

  // 移动端抽屉里的板块切换按钮：由顶栏标签克隆文案，行为一致
  var dwrap = document.getElementById('drawer-tabs');
  tabs.forEach(function(t){
    var b = document.createElement('button');
    b.className = 'dtab' + (t.classList.contains('active') ? ' active' : '');
    b.setAttribute('data-view', t.getAttribute('data-view'));
    b.textContent = t.textContent;
    b.addEventListener('click', function(){
      switchTo(t.getAttribute('data-view'));
      closeDrawer();
    });
    dwrap.appendChild(b);
  });
  fab.addEventListener('click', function(){
    var open = drawer.classList.toggle('open');
    mask.classList.toggle('show', open);
  });
  mask.addEventListener('click', closeDrawer);
  document.addEventListener('keydown', function(e){ if(e.key === 'Escape') closeDrawer(); });

  // 宽内容（公式/表格/代码块）溢出时加右侧内阴影，提示可横向滑动
  function markScrollables(){
    document.querySelectorAll('.math-display,.blog-root table,.paper table,.paper pre,.blog-root .formula')
      .forEach(function(el){
        el.classList.toggle('is-xscroll', el.scrollWidth - el.clientWidth > 4);
      });
  }
  var rt;
  window.addEventListener('resize', function(){
    clearTimeout(rt);
    rt = setTimeout(function(){ markScrollables(); if(window.innerWidth > 1180) closeDrawer(); }, 160);
  });

  // 左侧文章列表切换（内容为动态加载，改用 document 事件委托；.panel 每次现查以覆盖注入内容）
  document.addEventListener('click', function(ev){
    var t = ev.target;
    var li = t && t.closest ? t.closest('.article-list li[data-target]') : null;
    if(!li) return;
    li.parentElement.querySelectorAll('li').forEach(function(x){ x.classList.remove('active'); });
    li.classList.add('active');
    var id = li.getAttribute('data-target');
    document.querySelectorAll('.panel').forEach(function(p){
      p.classList.toggle('active', p.getAttribute('data-panel') === id);
    });
    // 激活的 panel 内若含 iframe（嵌入子页面），切换后重新计算高度（隐藏时加载 onload 拿不到布局高度）
    (function(){
      var ap = document.querySelector('.panel.active');
      var fr = ap ? ap.querySelector('iframe') : null;
      if(fr){
        setTimeout(function(){
          try{ fr.style.height = (fr.contentDocument.body.scrollHeight + 40) + 'px'; }catch(e){}
        }, 60);
      }
    })();
    buildTOC(); onScroll(); markScrollables();
  });

  // ===== 右侧目录 TOC =====
  function buildTOC(){
    var active = document.querySelector('.view.active');
    var list = document.getElementById('toc-list');
    list.innerHTML = '';
    if(!active) return;
    // 收集激活 panel 内的标题：有 iframe（嵌入子页面）则读取子页 h1/h2，否则读本页 h1/h2
    var items = [];
    active.querySelectorAll('.panel.active').forEach(function(panel){
      var fr = panel.querySelector('iframe');
      var doc = null;
      if(fr){ try{ doc = fr.contentDocument; }catch(e){} }
      var scope = doc || panel;
      if(doc){
        scope.querySelectorAll('h1').forEach(function(h){ items.push({t: h, text: h.textContent}); });
        scope.querySelectorAll('h2').forEach(function(h){ items.push({t: h, text: h.textContent}); });
      } else {
        scope.querySelectorAll('h1').forEach(function(h){ items.push({t: h, text: h.textContent}); });
        scope.querySelectorAll('h2').forEach(function(h){ items.push({t: h, text: h.textContent}); });
      }
    });
    if(items.length === 0){
      var e = document.createElement('li');
      e.className = 'empty';
      e.textContent = '本页暂无目录';
      list.appendChild(e);
      return;
    }
    items.forEach(function(it, i){
      var h = it.t;
      var li = document.createElement('li');
      li.className = 'lvl1';
      var a = document.createElement('a');
      var num = ('0' + (i + 1)).slice(-2);
      a.innerHTML = '<span class="num">' + num + '</span>' + it.text.replace(/\s+/g,' ').trim();
      a.addEventListener('click', function(ev){
        ev.preventDefault();
        closeDrawer();
        try{ h.scrollIntoView({behavior:'smooth', block:'start'}); }catch(e){}
      });
      li.appendChild(a); list.appendChild(li);
    });
  }
  function onScroll(){
    var active = document.querySelector('.view.active');
    if(!active) return;
    var heads = active.querySelectorAll('.panel.active h1');
    var cur = null;
    heads.forEach(function(h){
      if(h.getBoundingClientRect().top <= 150) cur = h.id;
    });
    document.querySelectorAll('#toc-list a').forEach(function(a){
      a.classList.toggle('active', a.getAttribute('href') === '#' + cur);
    });
  }
  window.addEventListener('scroll', onScroll, {passive:true});
  markScrollables();

  // ===== 首页卡片 hash 路由：支持 #view/target（如 #finance/a2）直达文章 =====
  function parseHash(){
    var m = location.hash.match(/^#([a-z0-9]+)(?:\/([a-z0-9]+))?/i);
    return m ? {view: m[1], target: m[2] || null} : null;
  }
  window.addEventListener('hashchange', function(){
    var r = parseHash();
    if(r) switchTo(r.view, r.target);
  });

  // 首页默认展示「最新发表」的板块：按 tab 的 data-pub 日期取最大，自动激活
  var defView = null, defPub = '0000-00-00';
  tabs.forEach(function(t){
    var pub = t.getAttribute('data-pub') || '0000-00-00';
    if(pub > defPub){ defPub = pub; defView = t.getAttribute('data-view'); }
  });
  // 若 URL 带 hash（刷新/分享直达），优先按 hash 跳转
  var r0 = parseHash();
  if(r0){
    switchTo(r0.view, r0.target);
  } else {
    switchTo(defView || 'finance');
  }
  window.addEventListener('load', markScrollables);
})();
