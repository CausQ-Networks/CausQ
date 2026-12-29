/* CausQ glass motion: iridescent field plus a pre-rendered ice-blue glass sequence.
   Frames are original CausQ renders. Playback is scroll-linked, with a short idle loop.
   The poster is the LCP image. Idle frames load after first paint. The rest wait for scroll. */
(function(){
  'use strict';

  var COUNT = 96;
  var IDLE = 14;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var heroCanvas = document.getElementById('heroGlass');
  var hero = document.getElementById('hero');
  var poster = document.querySelector('.hv-glass-poster');
  var frames = new Array(COUNT + 1);
  var mobileFrames = window.innerWidth < 820;

  function clamp(v, a, b){ return Math.max(a, Math.min(b, v)); }
  function smooth(t){ t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  function lerp(a, b, t){ return a + (b - a) * t; }

  function frameSrc(i){
    var dir = mobileFrames ? 'assets/img/motion/hero-sm/' : 'assets/img/motion/hero/';
    return dir + String(i).padStart(4, '0') + '.webp';
  }

  var progressScroll = -1;
  var progressValue = 0;
  function heroProgress(){
    if (!hero) return 0;
    if (window.scrollY === progressScroll) return progressValue;
    progressScroll = window.scrollY;
    var total = Math.max(1, hero.offsetHeight - window.innerHeight);
    var top = -hero.getBoundingClientRect().top;
    progressValue = clamp(top / total, 0, 1);
    return progressValue;
  }

  /* Map sticky-hero scroll onto the baked stages so the assembly reads like Hevn:
     idle rings, capsule seat, column push, float, recede. */
  function frameForProgress(p, now, t0){
    if (p < 0.02) {
      return 1 + Math.floor(((now - t0) / 120) % IDLE);
    }
    if (p < 0.28) return lerp(IDLE, 40, smooth((p - 0.02) / 0.26));
    if (p < 0.58) return lerp(40, 62, smooth((p - 0.28) / 0.30));
    if (p < 0.82) return lerp(62, 80, smooth((p - 0.58) / 0.24));
    return lerp(80, COUNT, smooth((p - 0.82) / 0.18));
  }

  function nearest(index){
    index = clamp(Math.round(index), 1, COUNT);
    if (frames[index]) return frames[index];
    for (var d = 1; d < COUNT; d++) {
      if (frames[index - d]) return frames[index - d];
      if (frames[index + d]) return frames[index + d];
    }
    return null;
  }

  var loading = {};
  var queue = [];
  var inflight = 0;
  var MAX_INFLIGHT = 1;
  var decodeWorker = null;
  try {
    var workerSrc = 'onmessage=function(e){var i=e.data.i,src=e.data.src;fetch(src).then(function(r){return r.blob();}).then(function(b){return createImageBitmap(b);}).then(function(bmp){postMessage({i:i,bmp:bmp},[bmp]);}).catch(function(){postMessage({i:i,error:true});});};';
    decodeWorker = new Worker(URL.createObjectURL(new Blob([workerSrc], { type: 'text/javascript' })));
  } catch (err) {
    decodeWorker = null;
  }

  function loadFrame(i){
    if (frames[i] || loading[i] || i < 1 || i > COUNT) return;
    loading[i] = true;
    queue.push(i);
    drain();
  }

  function drain(){
    while (inflight < MAX_INFLIGHT && queue.length) {
      inflight += 1;
      decodeFrame(queue.shift());
    }
  }

  function decodeFrame(i){
    var src = frameSrc(i);
    function finish(frame){
      frames[i] = frame;
      inflight -= 1;
      setTimeout(drain, 0);
    }
    function fail(){
      loading[i] = false;
      inflight -= 1;
      setTimeout(drain, 0);
    }
    if (decodeWorker) {
      var onMsg = function(ev){
        if (!ev.data || ev.data.i !== i) return;
        decodeWorker.removeEventListener('message', onMsg);
        if (ev.data.bmp) finish(ev.data.bmp);
        else {
          var img = new Image();
          img.decoding = 'async';
          img.onload = function(){ finish(img); };
          img.onerror = fail;
          img.src = src;
        }
      };
      decodeWorker.addEventListener('message', onMsg);
      decodeWorker.postMessage({ i: i, src: new URL(src, document.baseURI).href });
      return;
    }
    if (window.createImageBitmap && window.fetch) {
      fetch(src).then(function(res){ return res.blob(); }).then(function(blob){
        return createImageBitmap(blob);
      }).then(finish).catch(function(){
        var img = new Image();
        img.decoding = 'async';
        img.onload = function(){ finish(img); };
        img.onerror = fail;
        img.src = src;
      });
      return;
    }
    var img = new Image();
    img.decoding = 'async';
    img.onload = function(){ finish(img); };
    img.onerror = fail;
    img.src = src;
  }

  function fitBox(img, w, h){
    var scale = Math.min(w / img.width, h / img.height);
    var dw = img.width * scale;
    var dh = img.height * scale;
    return { dw: dw, dh: dh, dx: (w - dw) * 0.5, dy: (h - dh) * 0.5 };
  }

  function drawHero(ctx, img, w, h){
    var box = fitBox(img, w, h);
    ctx.drawImage(img, box.dx, box.dy, box.dw, box.dh);
  }

  function drawMobileHero(ctx, img, w, h, p){
    var assembled = smooth(clamp((p - 0.04) / 0.30, 0, 1));
    var restW = Math.min(w * 1.18, 460);
    var restH = restW * (img.height / img.width);
    var full = fitBox(img, w, h);
    var dw = restW + (full.dw - restW) * assembled;
    var dh = restH + (full.dh - restH) * assembled;
    var dx = (w - dw) * 0.5;
    var restTop = 52;
    var dy = restTop + (full.dy - restTop) * assembled;

    if (assembled < 0.98) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, w, 168 + assembled * (h - 168));
      ctx.clip();
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, h - (132 + assembled * (h - 132)), w, 132 + assembled * (h - 132));
      ctx.clip();
      ctx.drawImage(img, dx, h - restH - 4 + (full.dy - (h - restH - 4)) * assembled, dw, dh);
      ctx.restore();
    }
    if (assembled > 0.02) {
      ctx.save();
      ctx.globalAlpha = assembled;
      ctx.drawImage(img, dx, dy, dw, dh);
      ctx.restore();
    }
  }

  function paintIris(ctx, w, h, t, scroll){
    var g = ctx.createLinearGradient(0, 0, w * 0.2, h);
    g.addColorStop(0, '#eaf4fb');
    g.addColorStop(0.42, '#f7fbfe');
    g.addColorStop(1, '#f6f1ea');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    function blob(x, y, r, color){
      var rg = ctx.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, color);
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    var dx = Math.sin(t * 0.12) * 46;
    var dy = Math.cos(t * 0.09) * 28;
    var span = Math.max(w, h);
    blob(w * 0.02 + dx, h * 0.18 + dy, span * 0.58, 'rgba(120, 196, 236, 0.55)');
    blob(w * 0.98 - dx, h * 0.12, span * 0.52, 'rgba(255, 196, 164, 0.48)');
    blob(w * 0.18, h * 0.08, span * 0.28, 'rgba(255, 214, 150, 0.22)');
    blob(w * 0.78, h * 0.22, span * 0.26, 'rgba(186, 168, 240, 0.24)');
    blob(w * 0.62, h * 0.48 + scroll * 18, span * 0.30, 'rgba(146, 220, 206, 0.22)');
    blob(w * 0.34, h * 0.72, span * 0.34, 'rgba(168, 206, 240, 0.20)');
    blob(w * 0.88, h * 0.70, span * 0.28, 'rgba(255, 176, 196, 0.16)');
    blob(w * 0.50, h * 0.40, span * 0.36, 'rgba(255, 255, 255, 0.28)');
  }

  function afterFirstPaint(fn){
    requestAnimationFrame(function(){
      requestAnimationFrame(fn);
    });
  }

  function whenIdle(fn, timeout){
    if ('requestIdleCallback' in window) requestIdleCallback(fn, { timeout: timeout || 900 });
    else setTimeout(fn, 160);
  }

  function initHero(){
    if (!heroCanvas) return;
    if (reduce) {
      document.documentElement.classList.add('reduce-motion');
      return;
    }
    var ctx = heroCanvas.getContext('2d', { alpha: false });
    if (!ctx) {
      document.documentElement.classList.add('no-webgl');
      return;
    }

    var dpr = Math.min(window.devicePixelRatio || 1, window.innerWidth < 820 ? 1.15 : 1.35);
    var lead = hero ? hero.querySelector('.hv-hero-lead') : null;
    var stats = hero ? hero.querySelector('.hv-stats') : null;
    var running = true;
    var visible = true;
    var started = false;
    var looping = false;
    var t0 = 0;
    var first = true;
    var lastLead = '';
    var lastStats = '';
    var lastIndex = -1;
    var lastP = -1;
    var lastEase = '';
    var iris = document.createElement('canvas');
    var irisCtx = iris.getContext('2d', { alpha: false });
    var irisStamp = -1;
    var irisScroll = -1;
    var restPrefetch = false;

    function resize(){
      var w = heroCanvas.clientWidth || window.innerWidth;
      var h = heroCanvas.clientHeight || window.innerHeight;
      heroCanvas.width = Math.round(w * dpr);
      heroCanvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      irisStamp = -1;
      lastIndex = -1;
      progressScroll = -1;
    }
    window.addEventListener('resize', resize);

    if ('IntersectionObserver' in window && hero) {
      new IntersectionObserver(function(entries){
        visible = !!(entries[0] && entries[0].isIntersecting);
        if (visible && started) startLoop();
      }, { threshold: 0.02 }).observe(hero);
    }
    document.addEventListener('visibilitychange', function(){
      running = !document.hidden;
      if (running && visible && started) startLoop();
    });

    function drawCachedIris(w, h, t, scroll){
      var stamp = Math.floor(t * 12);
      if (!irisCtx) {
        paintIris(ctx, w, h, t, scroll);
        return;
      }
      if (stamp !== irisStamp || Math.abs(scroll - irisScroll) > 0.01 || iris.width !== Math.round(w * 0.5)) {
        var iw = Math.max(1, Math.round(w * 0.5));
        var ih = Math.max(1, Math.round(h * 0.5));
        if (iris.width !== iw || iris.height !== ih) {
          iris.width = iw;
          iris.height = ih;
        }
        paintIris(irisCtx, iw, ih, t, scroll);
        irisStamp = stamp;
        irisScroll = scroll;
      }
      ctx.drawImage(iris, 0, 0, w, h);
    }

    function loadIdleFrames(){
      for (var i = 1; i <= IDLE; i++) loadFrame(i);
    }

    function loadRest(){
      if (restPrefetch) return;
      restPrefetch = true;
      MAX_INFLIGHT = 4;
      for (var i = IDLE + 1; i <= COUNT; i++) loadFrame(i);
    }

    function startSequence(){
      if (started) return;
      started = true;
      resize();
      t0 = performance.now();
      loadIdleFrames();
      window.addEventListener('scroll', function onScroll(){
        if (heroProgress() > 0.01) {
          loadRest();
          window.removeEventListener('scroll', onScroll);
        }
      }, { passive: true });
      startLoop();
    }

    function startLoop(){
      if (looping || !started) return;
      looping = true;
      scheduleNext();
    }

    function scheduleNext(){
      if (!running || !visible || !started) {
        looping = false;
        return;
      }
      if (heroProgress() > 0.01) requestAnimationFrame(frame);
      else setTimeout(function(){ frame(performance.now()); }, 80);
    }

    function frame(now){
      if (!running || !visible) {
        looping = false;
        return;
      }
      var t = (now - t0) / 1000;
      var p = heroProgress();
      var ease = smooth(p);
      var w = heroCanvas.clientWidth || window.innerWidth;
      var h = heroCanvas.clientHeight || window.innerHeight;
      var index = Math.round(frameForProgress(p, now, t0));
      var img = nearest(index);
      var irisDue = Math.floor(t * 12) !== irisStamp;
      var frameDue = index !== lastIndex || Math.abs(p - lastP) > 0.0008;

      if (p > 0.01) loadRest();

      if (irisDue || frameDue || first) {
        drawCachedIris(w, h, t, ease);
        if (img) {
          if (w < 820) drawMobileHero(ctx, img, w, h, p);
          else drawHero(ctx, img, w, h);
        }
        lastIndex = index;
        lastP = p;
      }

      if (hero) {
        var easeKey = ease.toFixed(4);
        if (easeKey !== lastEase) {
          lastEase = easeKey;
          hero.style.setProperty('--hero-p', easeKey);
        }
        if (lead) {
          var fade = 1 - smooth(clamp((p - 0.03) / 0.26, 0, 1));
          var leadKey = fade.toFixed(3);
          if (leadKey !== lastLead && (fade < 0.999 || lastLead)) {
            lastLead = leadKey;
            lead.style.opacity = String(fade);
            lead.style.filter = 'blur(' + ((1 - fade) * 12).toFixed(2) + 'px)';
            lead.style.transform = 'translateY(' + ((1 - fade) * -18) + 'px)';
          }
        }
        if (stats) {
          var statsStart = w < 820 ? 0.14 : 0.52;
          var sf = 1 - smooth(clamp((p - statsStart) / 0.20, 0, 1));
          var statsKey = sf.toFixed(3);
          if (statsKey !== lastStats) {
            lastStats = statsKey;
            stats.style.opacity = String(sf);
          }
        }
      }

      if (first && img) {
        first = false;
        document.documentElement.classList.add('glass-ready');
        if (poster) poster.setAttribute('hidden', '');
      }

      scheduleNext();
    }

    afterFirstPaint(function(){
      var armed = false;
      function arm(){
        if (armed) return;
        armed = true;
        startSequence();
      }
      var timer = setTimeout(arm, 5600);
      function onEngage(){
        clearTimeout(timer);
        arm();
      }
      window.addEventListener('scroll', onEngage, { passive: true, once: true });
      window.addEventListener('pointerdown', onEngage, { passive: true, once: true });
      window.addEventListener('keydown', onEngage, { once: true });
    });
  }

  function initTrust(){
    var slots = document.querySelectorAll('[data-glass]');
    slots.forEach(function(el){
      var kind = el.getAttribute('data-glass') || 'orbit';
      var img = document.createElement('img');
      img.alt = '';
      img.decoding = 'async';
      img.loading = 'lazy';
      img.src = 'assets/img/motion/glass-' + kind + '.webp';
      img.onerror = function(){ el.classList.add('is-fallback'); };
      el.appendChild(img);
      el.classList.add('is-ready');
    });
  }

  function boot(){
    if (reduce) document.documentElement.classList.add('reduce-motion');
    whenIdle(initTrust, 1600);
    initHero();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
