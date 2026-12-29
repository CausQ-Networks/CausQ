/* CausQ homepage interactions: carousel, tabs, reduced-motion safe. */
(function(){
  'use strict';

  var track = document.getElementById('capTrack');
  function slideBy(dir){
    if (!track) return;
    var card = track.querySelector('.hv-slide');
    var w = card ? card.getBoundingClientRect().width + 18 : 320;
    track.scrollBy({ left: dir * w, behavior: 'smooth' });
  }
  var prev = document.querySelector('[data-car-prev]');
  var next = document.querySelector('[data-car-next]');
  if (prev) prev.addEventListener('click', function(){ slideBy(-1); });
  if (next) next.addEventListener('click', function(){ slideBy(1); });

  var TABS = {
    assess: {
      title: 'See the estate before anyone touches it.',
      copy: 'Surveys, discovery and cryptographic inventory. Every key, link and dependency mapped.',
      img: 'assets/img/do-hero.jpg',
      alt: 'CausQ engineers assessing an enterprise estate',
      href: 'consulting-advisory.html#assess',
      link: 'Scope an assessment'
    },
    architect: {
      title: 'Design intelligence, connectivity and trust as one.',
      copy: 'Target architectures and roadmaps sequenced so the gains compound instead of competing.',
      img: 'assets/img/do-network.jpg',
      alt: 'Network fabric architecture',
      href: 'consulting-advisory.html#advisory',
      link: 'See advisory work'
    },
    build: {
      title: 'Senior engineers on the tools, to production.',
      copy: 'Automated fabric, working AI systems and modern SecOps. Delivered, not decked.',
      img: 'assets/img/do-ai.jpg',
      alt: 'Intelligent operations delivery',
      href: 'what-we-do.html',
      link: 'See every capability'
    },
    handover: {
      title: 'Built to hand over. Documented, automated, yours.',
      copy: 'Runbooks, training and clean interfaces. We leave your team running the estate.',
      img: 'assets/img/team-hero.jpg',
      alt: 'CausQ team handing over a documented system',
      href: 'who-we-are.html',
      link: 'Meet the team'
    }
  };

  var buttons = document.querySelectorAll('.hv-tabs [data-tab]');
  buttons.forEach(function(btn){
    btn.addEventListener('click', function(){
      var key = btn.getAttribute('data-tab');
      var data = TABS[key];
      if (!data) return;
      buttons.forEach(function(b){
        b.classList.toggle('is-on', b === btn);
        b.setAttribute('aria-selected', b === btn ? 'true' : 'false');
      });
      var title = document.getElementById('workTitle');
      var copy = document.getElementById('workCopy');
      var img = document.getElementById('workImg');
      var link = document.getElementById('workLink');
      if (title) title.textContent = data.title;
      if (copy) copy.textContent = data.copy;
      if (img){ img.removeAttribute('data-src'); img.src = data.img; img.alt = data.alt; }
      if (link){ link.setAttribute('href', data.href); link.innerHTML = data.link + ' <span class="arr">&rarr;</span>'; }
    });
  });

  function hydrateImage(img){
    var src = img.getAttribute('data-src');
    if (!src) return;
    img.src = src;
    img.removeAttribute('data-src');
  }
  var pending = document.querySelectorAll('img[data-src]');
  if ('IntersectionObserver' in window) {
    var imgIO = new IntersectionObserver(function(entries){
      entries.forEach(function(entry){
        if (!entry.isIntersecting) return;
        hydrateImage(entry.target);
        imgIO.unobserve(entry.target);
      });
    }, { rootMargin: '240px 0px' });
    pending.forEach(function(img){ imgIO.observe(img); });
  } else {
    pending.forEach(hydrateImage);
  }

  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var reveals = document.querySelectorAll('.hv-reveal');
  if (reduce || !('IntersectionObserver' in window)) {
    reveals.forEach(function(el){ el.classList.add('in'); });
  } else {
    var io = new IntersectionObserver(function(entries){
      entries.forEach(function(entry){
        if (entry.isIntersecting) {
          entry.target.classList.add('in');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px 12% 0px' });
    reveals.forEach(function(el){ io.observe(el); });
  }
})();
