/* CausQ shared chrome and motion for the Gojiberry-layout rebuild. */
(function () {
  const TURNSTILE_SITEKEY = '';

  const NAV = [
    { label: 'Product', href: 'what-we-do.html', menu: [
      ['what-we-do.html#ai', 'AI and intelligent operations', 'Strategy to running systems'],
      ['what-we-do.html#network', 'Network modernization', 'Software-defined, AI-ready fabric'],
      ['what-we-do.html#quantum', 'Quantum-era security', 'CBOM, PQC and Zero Trust'],
      ['xsiam-xsoar.html', 'Cortex XSIAM and XSOAR', 'SecOps platform and automation'],
      ['agentic-network-operations.html', 'Agentic network operations', 'AI NOC with guardrails'],
      ['https://praxis.causq.com/', 'Praxis platform', 'Zero-trust access and AI gateway'],
    ]},
    { label: 'Solutions', href: 'consulting-advisory.html', menu: [
      ['consulting-advisory.html', 'Consulting and advisory', 'Assessments, roadmaps, migrations'],
      ['palo-alto-networks-professional-services.html', 'Palo Alto Networks services', 'Cortex, Prisma, Strata'],
      ['network-engineer-agents.html', 'Network engineer agents', 'Triage and change validation'],
      ['splunk-to-xsiam-migration.html', 'Splunk to XSIAM', 'SOC platform migration'],
      ['cbom-pqc-assessment.html', 'CBOM and PQC assessment', 'Cryptographic discovery'],
      ['what-we-do.html#sase', 'SASE and Zero Trust', 'Secure access from core to edge'],
    ]},
    { label: 'Platform', href: 'https://praxis.causq.com/', external: true },
    { label: 'Insights', href: 'what-we-think.html' },
    { label: 'Company', href: 'who-we-are.html', menu: [
      ['who-we-are.html', 'Who we are', 'Engineer-led, vendor-agnostic'],
      ['careers.html', 'Careers', 'Build systems that get handed over'],
      ['contact.html', 'Contact', 'Book a briefing with an engineer'],
    ]},
    { label: 'Engage', href: 'index.html#engage' },
  ];

  function pageName() {
    const p = location.pathname.split('/').pop();
    return p === '' ? 'index.html' : p;
  }

  function renderNav() {
    const here = pageName();
    const links = NAV.map((item) => {
      const active = here === item.href.split('#')[0] ? ' active' : '';
      if (!item.menu) {
        const extra = item.external ? ' target="_blank" rel="noopener"' : '';
        return `<a class="${active}" href="${item.href}"${extra}>${item.label}</a>`;
      }
      const menu = item.menu.map(([href, title, desc]) => {
        const extra = href.startsWith('http') ? ' target="_blank" rel="noopener"' : '';
        return `<a href="${href}"${extra}><b>${title}</b><span>${desc}</span></a>`;
      }).join('');
      return `<div class="gj-drop"><button type="button" aria-expanded="false">${item.label}</button><div class="gj-menu">${menu}</div></div>`;
    }).join('');

    return `<nav class="gj-nav" id="gjNav">
      <div class="gj-nav-inner">
        <a class="gj-brand" href="index.html" aria-label="CausQ home">
          <span class="gj-mark" aria-hidden="true"><svg viewBox="0 0 16 16" fill="none"><path d="M3 8.2 6.4 12 13 4" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
          <img src="assets/img/causq-word-ink.png" alt="CausQ" width="92" height="28">
        </a>
        <button class="gj-burger" id="gjBurger" type="button" aria-label="Open menu"><span></span></button>
        <div class="gj-links">${links}</div>
        <div class="gj-nav-cta">
          <a class="gj-textlink" href="https://portal.causq.com/portal/login">Client login</a>
          <a class="gj-textlink" href="https://cal.com/causq/30min?overlayCalendar=true" target="_blank" rel="noopener">Book a demo</a>
          <a class="gj-btn gj-btn-coral" href="contact.html"><span class="gj-arrow" aria-hidden="true">→</span> Start a briefing</a>
        </div>
      </div>
    </nav>`;
  }

  function renderFooter() {
    const y = new Date().getFullYear();
    return `<footer class="gj-footer">
      <div class="gj-wrap gj-foot-grid">
        <div>
          <a class="gj-brand" href="index.html"><img src="assets/img/causq-word-ink.png" alt="CausQ" width="92" height="28"></a>
          <p style="color:#6b6b76;max-width:34ch">AI-native operations, modern networks and quantum-era security, engineered as one system and built to hand over.</p>
          <form data-endpoint="/api/subscribe" class="gj-sub" novalidate>
            <label class="sr-only" for="gjSubEmail">Work email</label>
            <input id="gjSubEmail" name="email" type="email" placeholder="Work email" required>
            <button class="gj-btn gj-btn-dark" type="submit">Subscribe</button>
          </form>
          <div class="form-success sub-ok" hidden>You are on the list for The Brief.</div>
        </div>
        <div>
          <p class="gj-foot-label">Product</p>
          <a href="what-we-do.html#ai">AI and intelligent operations</a>
          <a href="what-we-do.html#network">Network modernization</a>
          <a href="what-we-do.html#quantum">Quantum-era security</a>
          <a href="xsiam-xsoar.html">XSIAM and XSOAR</a>
          <a href="https://praxis.causq.com/" target="_blank" rel="noopener">Praxis</a>
          <a href="https://docs-praxis.causq.com/" target="_blank" rel="noopener">Praxis docs</a>
          <a href="index.html#engage">Ways to engage</a>
        </div>
        <div>
          <p class="gj-foot-label">Solutions</p>
          <a href="agentic-network-operations.html">Agentic network operations</a>
          <a href="network-engineer-agents.html">Network engineer agents</a>
          <a href="palo-alto-networks-professional-services.html">Palo Alto Networks services</a>
          <a href="splunk-to-xsiam-migration.html">Splunk to XSIAM</a>
          <a href="cbom-pqc-assessment.html">CBOM and PQC</a>
          <a href="consulting-advisory.html">Consulting and advisory</a>
        </div>
        <div>
          <p class="gj-foot-label">Company</p>
          <a href="who-we-are.html">Who we are</a>
          <a href="what-we-think.html">What we think</a>
          <a href="careers.html">Careers</a>
          <a href="contact.html">Contact</a>
          <a href="mailto:hello@causq.com">hello@causq.com</a>
          <a href="privacy.html">Privacy</a>
          <a href="terms.html">Terms</a>
          <a href="cookies.html">Cookies</a>
          <a href="security.html">Security</a>
          <a href="compliance.html">Compliance</a>
          <a href="responsible-ai.html">Responsible AI</a>
          <a href="refunds.html">Refunds</a>
        </div>
      </div>
      <div class="gj-wrap gj-foot-bottom">
        <p>© ${y} CausQ. All rights reserved.</p>
        <p>Engineer-led. Vendor-agnostic. Built to hand over.</p>
      </div>
    </footer>`;
  }

  function showSuccess(form) {
    form.classList.add('is-ok');
    const ok = form.parentElement.querySelector('.form-success, .sub-ok');
    if (ok) { ok.hidden = false; ok.style.display = 'block'; }
    const wrap = form.closest('.form');
    if (wrap) wrap.classList.add('is-ok');
  }

  function showError(form) {
    let note = form.querySelector('.gj-form-error');
    if (!note) {
      note = document.createElement('p');
      note.className = 'gj-form-error';
      note.style.color = '#b42318';
      form.appendChild(note);
    }
    note.textContent = 'The request could not be sent. Email hello@causq.com and we will pick it up.';
  }

  function ensureHoneypot(form) {
    if (form.querySelector('input[name="website"]')) return;
    const hp = document.createElement('input');
    hp.type = 'text';
    hp.name = 'website';
    hp.tabIndex = -1;
    hp.autocomplete = 'off';
    hp.setAttribute('aria-hidden', 'true');
    hp.style.cssText = 'position:absolute;left:-9999px;height:0;width:0;opacity:0';
    form.appendChild(hp);
  }

  async function onSubmit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    if (!form.checkValidity()) { form.reportValidity(); return; }
    const btn = form.querySelector('button[type=submit]');
    const original = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; }
    const payload = Object.fromEntries(new FormData(form).entries());
    try {
      const res = await fetch(form.dataset.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) throw new Error(data.error || 'bad status');
      showSuccess(form);
    } catch (err) {
      if (location.protocol === 'file:') showSuccess(form);
      else showError(form);
    } finally {
      if (btn) { btn.disabled = false; btn.innerHTML = original; }
    }
  }

  function wireForms() {
    document.querySelectorAll('form[data-endpoint]').forEach((form) => {
      if (form.dataset.wired) return;
      form.dataset.wired = '1';
      ensureHoneypot(form);
      form.addEventListener('submit', onSubmit);
    });
  }

  function initTurnstile() {
    if (!TURNSTILE_SITEKEY) return;
  }

  function boot() {
    const navMount = document.getElementById('nav-mount');
    if (navMount) navMount.outerHTML = renderNav();
    const footMount = document.getElementById('footer-mount');
    if (footMount) footMount.outerHTML = renderFooter();

    const nav = document.getElementById('gjNav');
    const onScroll = () => nav && nav.classList.toggle('is-scrolled', window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });

    const burger = document.getElementById('gjBurger');
    if (burger) burger.addEventListener('click', () => document.body.classList.toggle('menu-open'));
    document.querySelectorAll('.gj-drop > button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const drop = btn.parentElement;
        const open = drop.classList.toggle('open');
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    });

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('in', 'is-in');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });
    document.querySelectorAll('.reveal, .gj-reveal').forEach((el) => {
      if (reduce) el.classList.add('in', 'is-in');
      else io.observe(el);
    });

    document.querySelectorAll('[data-count]').forEach((el) => {
      const target = parseFloat(el.dataset.count);
      if (reduce || Number.isNaN(target)) { el.textContent = el.dataset.final || String(target); return; }
      const obs = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const t0 = performance.now();
          const tick = (now) => {
            const p = Math.min((now - t0) / 1200, 1);
            el.textContent = Math.round(target * (1 - Math.pow(1 - p, 3))).toLocaleString() + (el.dataset.suffix || '');
            if (p < 1) requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
          obs.disconnect();
        });
      }, { threshold: 0.5 });
      obs.observe(el);
    });

    const steps = document.querySelectorAll('[data-console-step]');
    if (steps.length && !reduce) {
      let i = 0;
      setInterval(() => {
        steps.forEach((s) => s.classList.remove('on'));
        i = (i + 1) % steps.length;
        steps[i].classList.add('on');
      }, 2200);
    }

    document.querySelectorAll('.gj-tabs button').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.gj-tabs button').forEach((b) => {
          b.classList.remove('on');
          b.setAttribute('aria-selected', 'false');
        });
        btn.classList.add('on');
        btn.setAttribute('aria-selected', 'true');
        const target = document.getElementById(btn.dataset.target);
        if (target) target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      });
    });

    const params = new URLSearchParams(location.search);
    const ctx = params.get('context');
    const msg = document.querySelector('textarea[name="message"]');
    if (ctx && msg && !msg.value) msg.value = ctx;

    const heroForm = document.getElementById('gjHeroForm');
    if (heroForm) {
      heroForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const q = (heroForm.querySelector('input') || {}).value || '';
        const url = 'contact.html' + (q ? ('?context=' + encodeURIComponent(q)) : '');
        location.href = url;
      });
    }

    wireForms();
    initTurnstile();

    const fav = document.createElement('link');
    fav.rel = 'icon';
    fav.type = 'image/svg+xml';
    fav.href = (location.pathname.includes('/design/') || location.pathname.includes('/digital/')) ? '../assets/img/favicon.svg' : 'assets/img/favicon.svg';
    document.head.appendChild(fav);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
