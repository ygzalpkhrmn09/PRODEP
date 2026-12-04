/* PRODEP — site betiği: tema, menü, galeri/lightbox ve adaptif MRP simülasyonu */
(function () {
  'use strict';

  /* =====================================================================
     SİMÜLASYON ÇEKİRDEĞİ (saf fonksiyonlar)
     ===================================================================== */
  /*CORE-START*/
  var MU_D = 313;          // ortalama günlük talep (rapor)
  var DAYS = 60;
  var PENALTY = 50833;     // tükenen gün başına acil sipariş cezası (610.000 / 12 gün)
  var HOLD = 0.45;         // birim başına günlük taşıma maliyeti
  var ORDER_Q = MU_D * 4;  // sipariş miktarı

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function gauss(r) {
    var u = 0, v = 0;
    while (u === 0) u = r();
    while (v === 0) v = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  function nrm(r, m, s) { return Math.max(0, m + gauss(r) * s); }

  function policies(p) {
    var muDL = MU_D * p.muL;
    var ssMan = Math.round(p.pct / 100 * muDL);
    var termD = p.muL * p.sigD * p.sigD;
    var termL = MU_D * MU_D * p.sigL * p.sigL;
    var ssAda = Math.round(p.Z * Math.sqrt(termD + termL));
    return { muDL: muDL, ssMan: ssMan, ssAda: ssAda, termD: termD, termL: termL,
             ropMan: muDL + ssMan, ropAda: muDL + ssAda };
  }

  function runSystem(p, rop, demand, ltSeed) {
    var rng = mulberry32(ltSeed);
    var stock = rop + MU_D, orders = [], cost = 0, soDays = 0;
    var out = { stock: [], cum: [], so: [], ev: [], soDays: 0, cost: 0 };
    for (var d = 1; d <= DAYS; d++) {
      var ev = [], arrived = 0;
      orders = orders.filter(function (o) {
        if (o.day === d) { stock += o.qty; arrived += o.qty; return false; }
        return true;
      });
      if (arrived) ev.push({ t: 'in', qty: arrived });
      var dem = demand[d - 1], out0 = false;
      if (stock >= dem) { stock -= dem; }
      else { stock = 0; out0 = true; soDays++; cost += PENALTY; }
      cost += stock * HOLD;
      var transit = 0;
      for (var i = 0; i < orders.length; i++) transit += orders[i].qty;
      if (stock + transit <= rop) {
        var lt = Math.max(1, Math.round(nrm(rng, p.muL, p.sigL)));
        orders.push({ day: d + lt, qty: ORDER_Q });
        ev.push({ t: 'out', arr: d + lt });
      }
      out.stock.push(stock); out.cum.push(cost); out.so.push(out0); out.ev.push(ev);
    }
    out.soDays = soDays; out.cost = cost;
    return out;
  }

  function simulate(p, seed) {
    var pol = policies(p);
    var rd = mulberry32(seed), demand = [];
    for (var i = 0; i < DAYS; i++) demand.push(Math.round(nrm(rd, MU_D, p.sigD)));
    var ltSeed = (seed ^ 0x5bd1e995) >>> 0;
    return { pol: pol, demand: demand,
             man: runSystem(p, pol.ropMan, demand, ltSeed),
             ada: runSystem(p, pol.ropAda, demand, ltSeed) };
  }

  function monteCarlo(p, seed, reps) {
    var m = { cost: [], so: [] }, a = { cost: [], so: [] };
    for (var r = 0; r < reps; r++) {
      var s = simulate(p, (seed * 7919 + r * 104729 + 13) >>> 0);
      m.cost.push(s.man.cost); m.so.push(s.man.soDays);
      a.cost.push(s.ada.cost); a.so.push(s.ada.soDays);
    }
    return { man: m, ada: a, reps: reps };
  }
  function mean(x) { var s = 0; for (var i = 0; i < x.length; i++) s += x[i]; return s / x.length; }
  function sd(x) { var m = mean(x), s = 0; for (var i = 0; i < x.length; i++) s += (x[i] - m) * (x[i] - m); return Math.sqrt(s / Math.max(1, x.length - 1)); }
  /*CORE-END*/

  if (typeof document === 'undefined') { return; }

  /* =====================================================================
     YARDIMCILAR
     ===================================================================== */
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var nf0 = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });
  var nf1 = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  var fmt = function (x) { return nf0.format(Math.round(x)); };
  var fmt1 = function (x) { return nf1.format(x); };
  var reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var root = document.documentElement;

  /* ---------- Tema ---------- */
  function effectiveTheme() {
    return root.getAttribute('data-theme') ||
      (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  }
  try {
    var saved = localStorage.getItem('prodep-theme');
    if (saved === 'dark' || saved === 'light') root.setAttribute('data-theme', saved);
  } catch (e) { /* depolama yok: sistem temasını izle */ }
  $('#themeBtn').addEventListener('click', function () {
    var next = effectiveTheme() === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    try { localStorage.setItem('prodep-theme', next); } catch (e) { /* yoksay */ }
  });

  /* ---------- Menü ve aktif bölüm ---------- */
  var nav = $('#nav'), menuBtn = $('#menuBtn');
  menuBtn.addEventListener('click', function () {
    var open = nav.classList.toggle('open');
    menuBtn.setAttribute('aria-expanded', String(open));
  });
  $$('a', nav).forEach(function (a) {
    a.addEventListener('click', function () { nav.classList.remove('open'); menuBtn.setAttribute('aria-expanded', 'false'); });
  });
  if ('IntersectionObserver' in window) {
    var links = {};
    $$('a', nav).forEach(function (a) { links[a.getAttribute('href').slice(1)] = a; });
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting && links[en.target.id]) {
          $$('a', nav).forEach(function (a) { a.removeAttribute('aria-current'); });
          links[en.target.id].setAttribute('aria-current', 'true');
        }
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    Object.keys(links).forEach(function (id) { var s = document.getElementById(id); if (s) io.observe(s); });
  }

  /* ---------- Galeri sekmeleri ve slaytlar ---------- */
  var slideTitles = [
    'Kusursuz envanter: yapay zekâ ile tedarik zincirinde devrim',
    'Tahmin yürütmenin gerçek bedeli',
    'Yerel tehdit ve varoluşsal rekabet',
    'Manuel sistemlerin kırılganlık anatomisi',
    'Sistem stres testi: teslimat gecikmelerine karşı direnç',
    'Yapay zekâ paradigma değişimi',
    'Dönüşümün kanıtı: 5 temel performans göstergesi',
    'Yazılımın yeni kuralları: sayım yeterli değildir',
    'Küresel çözüm ekosistemi',
    'İşletme formatına göre ideal teknoloji yığınları',
    'Teknolojinin demokratikleşmesi: yerel kahraman NarPOS',
    'Kârlılığın ötesinde: döngüsel ekonomi ve atık yönetimi',
    'Yapay zekâ entegrasyon yol haritası',
    'Sentez: nihai rekabet avantajı',
    'Tahmin etmeyi bırakın. Yönetmeye başlayın.'
  ];
  var grid = $('#slideGrid');
  slideTitles.forEach(function (t, i) {
    var n = (i + 1 < 10 ? '0' : '') + (i + 1);
    var f = document.createElement('figure');
    f.className = 'fig';
    f.innerHTML = '<button class="fig-btn" type="button" data-lb data-cap="Slayt ' + (i + 1) + ': ' + t + '">' +
      '<img src="assets/slides/s' + n + '.webp" alt="Sunum slaytı ' + (i + 1) + ': ' + t + '" loading="lazy" width="1100" height="614"></button>' +
      '<figcaption>' + (i + 1) + '. ' + t + '</figcaption>';
    grid.appendChild(f);
  });
  var tabImg = $('#tab-img'), tabSl = $('#tab-sl'), paneImg = $('#pane-img'), paneSl = $('#pane-sl');
  function selectTab(which) {
    var isImg = which === 'img';
    tabImg.setAttribute('aria-selected', String(isImg));
    tabSl.setAttribute('aria-selected', String(!isImg));
    paneImg.hidden = !isImg; paneSl.hidden = isImg;
  }
  tabImg.addEventListener('click', function () { selectTab('img'); });
  tabSl.addEventListener('click', function () { selectTab('sl'); });

  /* ---------- Lightbox ---------- */
  var lb = $('#lb'), lbImg = $('#lbImg'), lbCap = $('#lbCap');
  var lbList = [], lbI = 0, lastFocus = null;
  function showLb() {
    var el = lbList[lbI], im = $('img', el);
    lbImg.src = im.currentSrc || im.src; lbImg.alt = im.alt; lbCap.textContent = el.getAttribute('data-cap') || im.alt;
  }
  function openLb(el) {
    lbList = $$('[data-lb]').filter(function (e) { return e.offsetParent !== null; });
    lbI = Math.max(0, lbList.indexOf(el));
    lastFocus = el; showLb(); lb.classList.add('open');
    document.body.style.overflow = 'hidden'; $('#lbClose').focus();
  }
  function closeLb() { lb.classList.remove('open'); document.body.style.overflow = ''; if (lastFocus) lastFocus.focus(); }
  function stepLb(d) { lbI = (lbI + d + lbList.length) % lbList.length; showLb(); }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-lb]');
    if (b) openLb(b);
  });
  $('#lbClose').addEventListener('click', closeLb);
  $('#lbPrev').addEventListener('click', function () { stepLb(-1); });
  $('#lbNext').addEventListener('click', function () { stepLb(1); });
  lb.addEventListener('click', function (e) { if (e.target === lb) closeLb(); });
  document.addEventListener('keydown', function (e) {
    if (!lb.classList.contains('open')) return;
    if (e.key === 'Escape') closeLb();
    else if (e.key === 'ArrowLeft') stepLb(-1);
    else if (e.key === 'ArrowRight') stepLb(1);
  });
  var tx = null;
  lb.addEventListener('touchstart', function (e) { tx = e.touches[0].clientX; }, { passive: true });
  lb.addEventListener('touchend', function (e) {
    if (tx === null) return;
    var dx = e.changedTouches[0].clientX - tx; tx = null;
    if (Math.abs(dx) > 50) stepLb(dx < 0 ? 1 : -1);
  });

  /* =====================================================================
     SİMÜLASYON ARAYÜZÜ
     ===================================================================== */
  var SCEN = { low: { sigL: 0.1, sigD: 12 }, med: { sigL: 0.8, sigD: 35 }, high: { sigL: 1.8, sigD: 45 } };
  var st = { sigL: 1.8, sigD: 45, muL: 5, pct: 15, Z: 1.645, reps: 60, seed: 5, scen: 'high' };
  var sim = null, mc = null, shown = DAYS, timer = null, hoverDay = null;

  var el = {
    sigL: $('#sigL'), sigD: $('#sigD'), muL: $('#muL'), pct: $('#pct'), z: $('#zsel'), reps: $('#reps'),
    oSigL: $('#oSigL'), oSigD: $('#oSigD'), oMuL: $('#oMuL'), oPct: $('#oPct'), oReps: $('#oReps'),
    ssLive: $('#ssLive'), kpis: $('#simKpis'), svg: $('#simChart'), wrap: $('#chartWrap'), tip: $('#tip'),
    prog: $('#progBar'), play: $('#btnPlay'), reroll: $('#btnReroll'),
    chkRop: $('#chkRop'), chkSo: $('#chkSo'), btnTable: $('#btnTable'), table: $('#dataTable'),
    mcTable: $('#mcTable'), mcStrip: $('#mcStrip'), mcSub: $('#mcSub')
  };

  function syncLabels() {
    el.oSigL.textContent = fmt1(st.sigL) + ' gün';
    el.oSigD.textContent = st.sigD + ' birim';
    el.oMuL.textContent = st.muL + ' gün';
    el.oPct.textContent = '%' + st.pct;
    el.oReps.textContent = st.reps;
  }
  function setScenarioButtons() {
    $$('.scen button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-s') === st.scen)); });
  }

  /* ---------- Canlı formül ---------- */
  function renderFormula() {
    var p = sim.pol, tot = p.termD + p.termL;
    var pd = tot ? p.termD / tot * 100 : 0, pl = 100 - pd;
    el.ssLive.innerHTML =
      '<div class="ss-box"><h4><i class="dot man"></i>Geleneksel sabit tampon</h4><div class="ss-calc">' +
      '<span>Teslimat süresince beklenen talep: μ<sub>D</sub> × μ<sub>L</sub> = ' + MU_D + ' × ' + st.muL + ' = ' + fmt(p.muDL) + ' birim</span>' +
      '<span>SS = %' + st.pct + ' × ' + fmt(p.muDL) + '</span>' +
      '<b>' + fmt(p.ssMan) + ' birim</b>' +
      '<span>Yeniden sipariş noktası ROP = ' + fmt(p.ropMan) + '</span></div>' +
      '<p class="sim-note" style="margin-top:10px">Tampon, tedarikçi gecikmesini hiç görmez; yalnızca ortalamaya bağlıdır.</p></div>' +
      '<div class="ss-box"><h4><i class="dot ada"></i>Adaptif MRP</h4><div class="ss-calc">' +
      '<span>Talep terimi: μ<sub>L</sub>·σ<sub>D</sub>² = ' + st.muL + ' × ' + st.sigD + '² = ' + fmt(p.termD) + '</span>' +
      '<span>Gecikme terimi: μ<sub>D</sub>²·σ<sub>L</sub>² = ' + MU_D + '² × ' + fmt1(st.sigL) + '² = ' + fmt(p.termL) + '</span>' +
      '<span>SS = ' + String(st.Z).replace('.', ',') + ' × √' + fmt(tot) + '</span>' +
      '<b>' + fmt(p.ssAda) + ' birim</b>' +
      '<span>Yeniden sipariş noktası ROP = ' + fmt(p.ropAda) + '</span></div>' +
      '<div class="stackbar" role="img" aria-label="Kare içindeki payların dağılımı"><span class="t-d" style="width:' + pd.toFixed(1) + '%"></span><span class="t-l" style="width:' + pl.toFixed(1) + '%"></span></div>' +
      '<div class="legend"><span><i class="dot" style="background:var(--teal)"></i>Talep belirsizliği %' + fmt1(pd) + '</span><span><i class="dot ada"></i>Teslimat gecikmesi %' + fmt1(pl) + '</span></div></div>';
  }

  /* ---------- KPI kartları ---------- */
  function renderKpis() {
    var i = Math.max(1, shown) - 1;
    var mSo = 0, aSo = 0, k;
    for (k = 0; k <= i; k++) { if (sim.man.so[k]) mSo++; if (sim.ada.so[k]) aSo++; }
    var mc_ = sim.man.cum[i], ac = sim.ada.cum[i];
    var p = sim.pol;
    var ssNote = p.ssAda < p.ssMan
      ? '<div class="sk-note good">Düşük riskte gereksiz stok tutmayı engelledi.</div>'
      : '<div class="sk-note">Gecikme riskini algılayıp tamponu <b>%' + fmt((p.ssAda / p.ssMan - 1) * 100) + '</b> artırdı.</div>';
    var dayTxt = shown < DAYS ? ' (gün ' + shown + '/' + DAYS + ')' : '';
    var soNote;
    if (mSo > aSo) soNote = '<div class="sk-note good">Adaptif sistemde ' + (mSo - aSo) + ' tükenme günü daha az' + dayTxt + '.</div>';
    else if (mSo === 0 && aSo === 0) soNote = '<div class="sk-note">İki politikada da raflar boş kalmadı' + dayTxt + '.</div>';
    else soNote = '<div class="sk-note warn">Bu koşuda adaptif sistem de tükenme yaşadı' + dayTxt + '.</div>';
    var costNote;
    if (ac < mc_) costNote = '<div class="sk-note good">%' + fmt((mc_ - ac) / mc_ * 100) + ' maliyet tasarrufu' + dayTxt + '</div>';
    else costNote = '<div class="sk-note warn">Adaptif %' + fmt((ac - mc_) / mc_ * 100) + ' daha pahalı' + dayTxt + '; karşılığında stok güvencesi.</div>';

    el.kpis.innerHTML =
      '<div class="sk"><div class="sk-t">Emniyet stoğu miktarı</div><div class="sk-pair">' +
      '<div><small class="m">Geleneksel (sabit)</small><strong>' + fmt(p.ssMan) + ' br</strong></div>' +
      '<div style="text-align:right"><small class="a">Adaptif MRP</small><strong>' + fmt(p.ssAda) + ' br</strong></div></div>' + ssNote + '</div>' +
      '<div class="sk"><div class="sk-t">Ürün yok satma (stockout)</div><div class="sk-pair">' +
      '<div><small class="m">Geleneksel (sabit)</small><strong class="' + (mSo ? 'bad' : '') + '">%' + fmt1(mSo / DAYS * 100) + '</strong></div>' +
      '<div style="text-align:right"><small class="a">Adaptif MRP</small><strong class="' + (aSo ? 'bad' : 'good') + '">%' + fmt1(aSo / DAYS * 100) + '</strong></div></div>' + soNote + '</div>' +
      '<div class="sk"><div class="sk-t">60 günlük toplam maliyet' + (shown < DAYS ? ' (birikimli)' : '') + '</div><div class="sk-pair">' +
      '<div><small class="m">Geleneksel</small><strong>' + fmt(mc_) + ' ₺</strong></div>' +
      '<div style="text-align:right"><small class="a">Adaptif MRP</small><strong class="' + (ac < mc_ ? 'good' : '') + '">' + fmt(ac) + ' ₺</strong></div></div>' + costNote + '</div>';
  }

  /* ---------- Çizgi grafik ---------- */
  var W = 900, H = 360, ML = 58, MR = 20, MT = 16, MB = 38;
  var CH = { x: function (d) { return ML + (d - 1) / (DAYS - 1) * (W - ML - MR); }, y: null, ymax: 1 };
  function niceMax(v) {
    var p = Math.pow(10, Math.floor(Math.log10(v))), n = v / p;
    var s = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
    return s * p;
  }
  function renderChart() {
    var narrow = el.wrap.clientWidth > 0 && el.wrap.clientWidth < 620;
    W = narrow ? 480 : 900; H = narrow ? 330 : 360;
    el.svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    var showRop = el.chkRop.checked, showSo = el.chkSo.checked;
    var p = sim.pol;
    var mx = 0, k;
    for (k = 0; k < DAYS; k++) mx = Math.max(mx, sim.man.stock[k], sim.ada.stock[k]);
    mx = Math.max(mx, p.ropMan, p.ropAda) * 1.04;
    CH.ymax = niceMax(mx);
    var plotH = H - MT - MB;
    CH.y = function (v) { return MT + (1 - v / CH.ymax) * plotH; };
    var x = CH.x, y = CH.y, s = [];
    var step = (W - ML - MR) / (DAYS - 1);

    // ızgara ve y ekseni
    for (k = 0; k <= 5; k++) {
      var v = CH.ymax / 5 * k, yy = y(v);
      s.push('<line class="grid-line" x1="' + ML + '" x2="' + (W - MR) + '" y1="' + yy + '" y2="' + yy + '"/>');
      s.push('<text x="' + (ML - 8) + '" y="' + (yy + 4) + '" text-anchor="end">' + fmt(v) + '</text>');
    }
    s.push('<line class="axis-line" x1="' + ML + '" x2="' + (W - MR) + '" y1="' + y(0) + '" y2="' + y(0) + '"/>');
    var xt = [1, 10, 20, 30, 40, 50, 60];
    xt.forEach(function (d) { s.push('<text x="' + x(d) + '" y="' + (H - 16) + '" text-anchor="middle">' + d + '</text>'); });
    s.push('<text x="' + ((ML + W - MR) / 2) + '" y="' + (H - 2) + '" text-anchor="middle">Gün</text>');

    // tükenme bantları
    if (showSo) {
      for (k = 0; k < shown; k++) if (sim.man.so[k] || sim.ada.so[k])
        s.push('<rect class="so-band" x="' + (x(k + 1) - step / 2) + '" y="' + MT + '" width="' + step + '" height="' + plotH + '"/>');
    }
    // ROP çizgileri
    if (showRop) {
      var upperMan = p.ropMan >= p.ropAda;
      s.push('<line class="rop-man" x1="' + ML + '" x2="' + (W - MR) + '" y1="' + y(p.ropMan) + '" y2="' + y(p.ropMan) + '"/>');
      s.push('<line class="rop-ada" x1="' + ML + '" x2="' + (W - MR) + '" y1="' + y(p.ropAda) + '" y2="' + y(p.ropAda) + '"/>');
      s.push('<text x="' + (W - MR - 4) + '" y="' + (y(p.ropMan) + (upperMan ? -6 : 14)) + '" text-anchor="end">ROP geleneksel · ' + fmt(p.ropMan) + '</text>');
      s.push('<text x="' + (W - MR - 4) + '" y="' + (y(p.ropAda) + (upperMan ? 14 : -6)) + '" text-anchor="end">ROP adaptif · ' + fmt(p.ropAda) + '</text>');
    }
    // çizgiler
    function path(arr) {
      var d = '';
      for (var j = 0; j < shown; j++) d += (j ? 'L' : 'M') + x(j + 1).toFixed(1) + ' ' + y(arr[j]).toFixed(1);
      return d;
    }
    if (shown > 0) {
      var pa = path(sim.ada.stock);
      s.push('<path class="ar-ada" d="' + pa + 'L' + x(shown).toFixed(1) + ' ' + y(0) + 'L' + x(1) + ' ' + y(0) + 'Z"/>');
      s.push('<path class="ln-ada" d="' + pa + '"/>');
      s.push('<path class="ln-man" d="' + path(sim.man.stock) + '"/>');
    }
    // tükenme noktaları
    if (showSo) {
      for (k = 0; k < shown; k++) {
        if (sim.man.so[k]) s.push('<circle class="so-dot" cx="' + x(k + 1) + '" cy="' + y(0) + '" r="6"/>');
        else if (sim.ada.so[k]) s.push('<circle class="so-dot" cx="' + x(k + 1) + '" cy="' + y(0) + '" r="6"/>');
      }
    }
    s.push('<g id="hov"></g>');
    s.push('<rect id="hit" x="' + ML + '" y="' + MT + '" width="' + (W - ML - MR) + '" height="' + plotH + '" fill="transparent" style="cursor:crosshair"/>');
    el.svg.innerHTML = s.join('');
    el.svg.setAttribute('tabindex', '0');
    drawHover();
  }

  function eventsText(sys, name, k) {
    var out = [];
    sim[sys].ev[k].forEach(function (e) {
      out.push(e.t === 'in' ? name + ': +' + fmt(e.qty) + ' birim teslim alındı' : name + ': sipariş verildi (gün ' + e.arr + '\'de gelir)');
    });
    if (sim[sys].so[k]) out.push(name + ': stok tükendi, +' + fmt(PENALTY) + ' ₺ ceza');
    return out;
  }
  function drawHover() {
    var g = $('#hov', el.svg);
    if (!g) return;
    if (hoverDay === null || hoverDay > shown) { g.innerHTML = ''; el.tip.hidden = true; return; }
    var k = hoverDay - 1, xx = CH.x(hoverDay), y = CH.y;
    g.innerHTML = '<line class="cross" x1="' + xx + '" x2="' + xx + '" y1="' + MT + '" y2="' + (H - MB) + '"/>' +
      '<circle class="pt-man" cx="' + xx + '" cy="' + y(sim.man.stock[k]) + '" r="6"/>' +
      '<circle class="pt-ada" cx="' + xx + '" cy="' + y(sim.ada.stock[k]) + '" r="6"/>';
    var ev = eventsText('ada', 'Adaptif', k).concat(eventsText('man', 'Geleneksel', k));
    el.tip.innerHTML = '<b>Gün ' + hoverDay + '</b>' +
      '<div class="row"><span><i class="dot ada"></i> Adaptif stok</span><b>' + fmt(sim.ada.stock[k]) + '</b></div>' +
      '<div class="row"><span><i class="dot man"></i> Geleneksel stok</span><b>' + fmt(sim.man.stock[k]) + '</b></div>' +
      '<div class="row"><span>Günlük talep</span><b>' + fmt(sim.demand[k]) + '</b></div>' +
      (ev.length ? '<div class="ev">' + ev.join('<br>') + '</div>' : '');
    el.tip.hidden = false;
    var r = el.svg.getBoundingClientRect(), wr = el.wrap.getBoundingClientRect();
    var px = xx / W * r.width, tw = el.tip.offsetWidth;
    var left = px + 16; if (left + tw > wr.width) left = px - tw - 16; if (left < 0) left = 0;
    el.tip.style.left = left + 'px'; el.tip.style.top = '8px';
  }
  function dayFromEvent(e) {
    var r = el.svg.getBoundingClientRect();
    var vx = (e.clientX - r.left) / r.width * W;
    var d = Math.round((vx - ML) / ((W - ML - MR) / (DAYS - 1))) + 1;
    return Math.min(Math.max(d, 1), Math.min(shown, DAYS));
  }
  el.svg.addEventListener('pointermove', function (e) { if (e.target.id === 'hit' || e.target.closest('#hit')) { hoverDay = dayFromEvent(e); drawHover(); } });
  el.svg.addEventListener('pointerdown', function (e) { hoverDay = dayFromEvent(e); drawHover(); });
  el.svg.addEventListener('pointerleave', function () { hoverDay = null; drawHover(); });
  el.svg.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      var cur = hoverDay === null ? (e.key === 'ArrowRight' ? 0 : shown + 1) : hoverDay;
      hoverDay = Math.min(Math.max(cur + (e.key === 'ArrowRight' ? 1 : -1), 1), shown); drawHover();
    } else if (e.key === 'Escape') { hoverDay = null; drawHover(); }
  });
  el.svg.addEventListener('blur', function () { hoverDay = null; drawHover(); });

  /* ---------- Veri tablosu ---------- */
  function renderTable() {
    if (el.table.hidden) return;
    var rows = ['<table><thead><tr><th>Gün</th><th class="n">Talep</th><th class="n">Geleneksel stok</th><th class="n">Adaptif stok</th><th>Geleneksel durum</th><th>Adaptif durum</th></tr></thead><tbody>'];
    for (var k = 0; k < DAYS; k++) {
      rows.push('<tr><td>' + (k + 1) + '</td><td class="n">' + fmt(sim.demand[k]) + '</td><td class="n">' + fmt(sim.man.stock[k]) + '</td><td class="n">' + fmt(sim.ada.stock[k]) + '</td><td>' +
        (sim.man.so[k] ? 'Stok tükendi' : '—') + '</td><td>' + (sim.ada.so[k] ? 'Stok tükendi' : '—') + '</td></tr>');
    }
    rows.push('</tbody></table>');
    el.table.innerHTML = rows.join('');
  }
  el.btnTable.addEventListener('click', function () {
    el.table.hidden = !el.table.hidden;
    el.btnTable.setAttribute('aria-expanded', String(!el.table.hidden));
    el.btnTable.textContent = el.table.hidden ? 'Veriyi tablo olarak göster' : 'Tabloyu gizle';
    renderTable();
  });

  /* ---------- Monte Carlo ---------- */
  function renderMc() {
    var mm = mean(mc.man.cost), am = mean(mc.ada.cost);
    var ms = sd(mc.man.cost), as = sd(mc.ada.cost);
    var mSoPct = mean(mc.man.so) / DAYS * 100, aSoPct = mean(mc.ada.so) / DAYS * 100;
    var mAny = mc.man.so.filter(function (v) { return v > 0; }).length / mc.reps * 100;
    var aAny = mc.ada.so.filter(function (v) { return v > 0; }).length / mc.reps * 100;
    var diff = (mm - am) / mm * 100;
    el.mcSub.textContent = mc.reps + ' bağımsız 60 günlük koşu, aynı parametreler. Tek bir koşunun sonucu şansa bağlı olabilir; ortalama daha güvenilirdir.';
    el.mcTable.innerHTML =
      '<thead><tr><th>Ölçüt</th><th class="n">Geleneksel</th><th class="n">Adaptif</th></tr></thead><tbody>' +
      '<tr><td>Ortalama toplam maliyet</td><td class="n">' + fmt(mm) + ' ₺</td><td class="n"><b>' + fmt(am) + ' ₺</b></td></tr>' +
      '<tr><td>Standart sapma</td><td class="n">' + fmt(ms) + ' ₺</td><td class="n">' + fmt(as) + ' ₺</td></tr>' +
      '<tr><td>Tükenme günü oranı</td><td class="n">%' + fmt1(mSoPct) + '</td><td class="n">%' + fmt1(aSoPct) + '</td></tr>' +
      '<tr><td>En az bir tükenme yaşayan koşu</td><td class="n">%' + fmt(mAny) + '</td><td class="n">%' + fmt(aAny) + '</td></tr>' +
      '<tr><td><b>Ortalama maliyet farkı</b></td><td class="n" colspan="2" style="color:' + (diff >= 0 ? 'var(--green)' : 'var(--amber)') + '"><b>' +
      (diff >= 0 ? 'Adaptif %' + fmt1(diff) + ' daha ucuz' : 'Adaptif %' + fmt1(-diff) + ' daha pahalı') + '</b></td></tr></tbody>';

    // nokta dizisi (log eksen)
    var all = mc.man.cost.concat(mc.ada.cost);
    var lo = Math.max(1, Math.min.apply(null, all)), hi = Math.max.apply(null, all);
    var l0 = Math.floor(Math.log10(lo)), l1 = Math.ceil(Math.log10(hi));
    if (l1 - l0 < 2) l1 = l0 + 2;
    var X0 = 110, X1 = 536, w = 560, h = 200;
    var sx = function (v) { return X0 + (Math.log10(Math.max(v, 1)) - l0) / (l1 - l0) * (X1 - X0); };
    var out = [], e;
    for (e = l0; e <= l1; e++) {
      var xx = sx(Math.pow(10, e));
      out.push('<line class="grid-line" x1="' + xx + '" x2="' + xx + '" y1="14" y2="158"/>');
      out.push('<text x="' + xx + '" y="178" text-anchor="middle">' + fmt(Math.pow(10, e)) + '</text>');
    }
    out.push('<text x="' + ((X0 + X1) / 2) + '" y="196" text-anchor="middle">Toplam maliyet (₺, log ölçek)</text>');
    var rowsDef = [{ y: 54, cls: 'mc-dot-man', label: 'Geleneksel', arr: mc.man.cost, m: mm }, { y: 118, cls: 'mc-dot-ada', label: 'Adaptif', arr: mc.ada.cost, m: am }];
    rowsDef.forEach(function (r) {
      out.push('<text class="strip-lab" x="8" y="' + (r.y + 4) + '">' + r.label + '</text>');
      r.arr.forEach(function (v, i) {
        var jit = ((i * 37) % 13 - 6) * 2.6;
        out.push('<circle class="' + r.cls + '" cx="' + sx(v).toFixed(1) + '" cy="' + (r.y + jit).toFixed(1) + '" r="3.6"/>');
      });
      out.push('<line class="mc-mean" x1="' + sx(r.m) + '" x2="' + sx(r.m) + '" y1="' + (r.y - 24) + '" y2="' + (r.y + 24) + '"/>');
    });
    el.mcStrip.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    el.mcStrip.innerHTML = out.join('');
  }

  /* ---------- Akış ---------- */
  function stopPlay() {
    if (timer) { clearInterval(timer); timer = null; }
    $('span', el.play).textContent = shown >= DAYS ? 'Günleri oynat' : 'Devam et';
    el.play.firstElementChild.outerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
  }
  function startPlay() {
    if (reduceMotion) { shown = DAYS; renderAll(false); return; }
    if (shown >= DAYS) shown = 0;
    $('span', el.play).textContent = 'Duraklat';
    el.play.firstElementChild.outerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>';
    timer = setInterval(function () {
      shown++;
      if (shown >= DAYS) { shown = DAYS; stopPlay(); $('span', el.play).textContent = 'Yeniden oynat'; }
      renderAll(false);
    }, 110);
  }
  el.play.addEventListener('click', function () { if (timer) stopPlay(); else startPlay(); });

  function renderAll(recompute) {
    if (recompute) {
      sim = simulate(st, st.seed);
      mc = monteCarlo(st, st.seed, st.reps);
      renderFormula(); renderMc(); renderTable();
    }
    renderKpis(); renderChart();
    el.prog.style.width = (shown / DAYS * 100) + '%';
  }
  function resetRun() {
    if (timer) { clearInterval(timer); timer = null; }
    shown = DAYS; hoverDay = null;
    $('span', el.play).textContent = 'Günleri oynat';
    el.play.firstElementChild.outerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
    syncLabels(); setScenarioButtons(); renderAll(true);
  }

  $$('.scen button').forEach(function (b) {
    b.addEventListener('click', function () {
      var s = SCEN[b.getAttribute('data-s')];
      st.scen = b.getAttribute('data-s'); st.sigL = s.sigL; st.sigD = s.sigD;
      el.sigL.value = s.sigL; el.sigD.value = s.sigD;
      resetRun();
    });
  });
  [['sigL', 'sigL', parseFloat], ['sigD', 'sigD', parseInt], ['muL', 'muL', parseInt], ['pct', 'pct', parseInt], ['reps', 'reps', parseInt]].forEach(function (c) {
    el[c[0]].addEventListener('input', function () {
      st[c[1]] = c[2](el[c[0]].value, 10); st.scen = null; resetRun();
    });
  });
  el.z.addEventListener('change', function () { st.Z = parseFloat(el.z.value); st.scen = st.scen; resetRun(); });
  el.reroll.addEventListener('click', function () { st.seed = Math.floor(Math.random() * 900000) + 1; resetRun(); });
  el.chkRop.addEventListener('change', function () { renderChart(); });
  el.chkSo.addEventListener('change', function () { renderChart(); });
  window.addEventListener('resize', function () { renderChart(); });

  syncLabels(); setScenarioButtons(); renderAll(true);
})();
