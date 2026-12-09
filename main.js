/* ===== Kuro Neko · interacciones del index ===== */
(function () {
    'use strict';

    const $ = (s, el = document) => el.querySelector(s);
    const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const WA = 'https://wa.me/56954165536?text=';

    /* ---------- AOS ---------- */
    window.addEventListener('load', () => {
        if (window.AOS) AOS.init({ duration: 800, once: true, offset: 80, disable: reduceMotion });
    });

    /* ---------- Año del copyright ---------- */
    const year = $('#year');
    if (year) year.textContent = new Date().getFullYear();

    /* ---------- Menú móvil ---------- */
    const header = $('#siteHeader');
    const menuToggle = $('#menuToggle');
    const navMenu = $('#navMenu');

    function setMenu(open) {
        navMenu.classList.toggle('active', open);
        menuToggle.classList.toggle('open', open);
        menuToggle.setAttribute('aria-expanded', String(open));
        menuToggle.setAttribute('aria-label', open ? 'Cerrar menú' : 'Abrir menú');
        document.body.classList.toggle('menu-open', open);
    }
    menuToggle.addEventListener('click', () => setMenu(!navMenu.classList.contains('active')));

    /* ---------- Dropdown "Servicios" ---------- */
    $$('.dropdown-toggle').forEach(btn => {
        const item = btn.closest('.has-dropdown');
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const open = !item.classList.contains('open');
            item.classList.toggle('open', open);
            btn.setAttribute('aria-expanded', String(open));
        });
    });
    document.addEventListener('click', (e) => {
        $$('.has-dropdown.open').forEach(item => {
            if (!item.contains(e.target)) {
                item.classList.remove('open');
                $('.dropdown-toggle', item).setAttribute('aria-expanded', 'false');
            }
        });
    });

    /* Cerrar menú al navegar */
    $$('#navMenu a').forEach(a => a.addEventListener('click', () => {
        setMenu(false);
        $$('.has-dropdown.open').forEach(i => i.classList.remove('open'));
    }));

    /* ---------- Scroll suave con offset del header + URL actualizada ---------- */
    document.addEventListener('click', (e) => {
        const a = e.target.closest('a[href^="#"]');
        if (!a) return;
        const id = a.getAttribute('href');
        if (id.length < 2) return;
        const target = document.getElementById(decodeURIComponent(id.slice(1)));
        if (!target) return;
        e.preventDefault();
        const top = target.getBoundingClientRect().top + window.scrollY - header.offsetHeight + 1;
        window.scrollTo({ top, behavior: reduceMotion ? 'auto' : 'smooth' });
        history.replaceState(null, '', id === '#inicio' ? location.pathname : id);
    });

    /* Si se entra con un ancla (ej. desde otra página), corregir el offset */
    if (location.hash) {
        window.addEventListener('load', () => {
            const t = document.getElementById(decodeURIComponent(location.hash.slice(1)));
            if (t) window.scrollTo({ top: t.getBoundingClientRect().top + window.scrollY - header.offsetHeight + 1 });
        });
    }

    /* ---------- Header compacto, barra de progreso, volver arriba ---------- */
    const progress = $('#scrollProgress');
    const backToTop = $('#backToTop');
    let ticking = false;
    function onScroll() {
        const y = window.scrollY;
        const max = document.documentElement.scrollHeight - window.innerHeight;
        progress.style.transform = 'scaleX(' + (max > 0 ? y / max : 0) + ')';
        header.classList.toggle('scrolled', y > 40);
        backToTop.classList.toggle('visible', y > 700);
        ticking = false;
    }
    window.addEventListener('scroll', () => {
        if (!ticking) { requestAnimationFrame(onScroll); ticking = true; }
    }, { passive: true });
    onScroll();

    /* ---------- Sección activa en el menú ---------- */
    const linkMap = new Map();
    $$('#navMenu a.nav-link[href^="#"]').forEach(a => linkMap.set(a.getAttribute('href').slice(1), a));
    const servicesBtn = $('.dropdown-toggle');
    const serviceSections = ['servicios', 'especialidades'];
    const spy = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (!entry.isIntersecting) return;
            const id = entry.target.id;
            $$('#navMenu .nav-link').forEach(l => l.classList.remove('current'));
            const link = linkMap.get(id);
            if (link) link.classList.add('current');
            else if (serviceSections.includes(id)) servicesBtn.classList.add('current');
        });
    }, { rootMargin: '-45% 0px -50% 0px' });
    $$('main section[id]').forEach(s => spy.observe(s));

    /* ---------- Estado "abierto ahora" (hora de Chile) ---------- */
    const HOURS = { 1: [10, 19], 2: [10, 19], 3: [10, 19], 4: [10, 19], 5: [10, 19], 6: [11, 17] };
    const DAY_NAMES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
    function chileNow() {
        const parts = new Intl.DateTimeFormat('en-US', {
            timeZone: 'America/Santiago', weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23'
        }).formatToParts(new Date());
        const get = t => parts.find(p => p.type === t).value;
        const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
        return { day, minutes: parseInt(get('hour'), 10) * 60 + parseInt(get('minute'), 10) };
    }
    function nextOpening(day, minutes) {
        for (let i = 0; i < 8; i++) {
            const d = (day + i) % 7;
            const h = HOURS[d];
            if (!h) continue;
            if (i === 0 && minutes >= h[0] * 60) continue;
            const when = i === 0 ? 'hoy' : i === 1 ? 'mañana' : 'el ' + DAY_NAMES[d];
            return 'Abrimos ' + when + ' a las ' + h[0] + ':00';
        }
        return '';
    }
    function updateOpenBadge() {
        const badge = $('#openBadge');
        if (!badge) return;
        let now;
        try { now = chileNow(); } catch (e) { return; }
        const h = HOURS[now.day];
        const open = h && now.minutes >= h[0] * 60 && now.minutes < h[1] * 60;
        const text = $('.open-text', badge);
        if (open) {
            const left = h[1] * 60 - now.minutes;
            badge.dataset.state = left <= 60 ? 'closing' : 'open';
            text.textContent = left <= 60
                ? 'Cerramos pronto · hasta las ' + h[1] + ':00'
                : 'Abierto ahora · Prat 15, San Felipe';
        } else {
            badge.dataset.state = 'closed';
            text.textContent = 'Cerrado · ' + nextOpening(now.day, now.minutes);
        }
        $$('#hoursList li').forEach(li => {
            li.classList.toggle('today', li.dataset.days.split(',').includes(String(now.day)));
        });
    }
    updateOpenBadge();
    setInterval(updateOpenBadge, 60000);

    /* ---------- Galería: filtros ---------- */
    const filterButtons = $$('.filter-btn');
    const galleryItems = $$('.gallery-item');
    let visibleItems = galleryItems.slice();

    filterButtons.forEach(btn => {
        const f = btn.dataset.filter;
        const n = f === 'all' ? galleryItems.length : galleryItems.filter(i => i.dataset.category === f).length;
        $('.count', btn).textContent = n;
    });

    function applyFilter(filter) {
        filterButtons.forEach(b => {
            const on = b.dataset.filter === filter;
            b.classList.toggle('active', on);
            b.setAttribute('aria-pressed', String(on));
        });
        visibleItems = [];
        galleryItems.forEach((item, i) => {
            const show = filter === 'all' || item.dataset.category === filter;
            item.hidden = !show;
            if (show) {
                visibleItems.push(item);
                if (!reduceMotion) {
                    item.style.animation = 'none';
                    void item.offsetWidth;
                    item.style.animation = '';
                    item.style.animationDelay = (visibleItems.length * 40) + 'ms';
                }
            }
        });
    }
    filterButtons.forEach(btn => btn.addEventListener('click', () => applyFilter(btn.dataset.filter)));
    const galleryRow = $('.gallery-grid');
    filterButtons.forEach(btn => btn.addEventListener('click', () => { galleryRow.scrollLeft = 0; if (galleryRow._upd) galleryRow._upd(); }));

    /* Tarjetas de servicio que filtran la galería */
    $$('[data-filter-link]').forEach(card => {
        card.addEventListener('click', () => { applyFilter(card.dataset.filterLink); galleryRow.scrollLeft = 0; if (galleryRow._upd) galleryRow._upd(); });
    });

    /* ---------- Lightbox ---------- */
    const modal = $('#tattooModal');
    const modalTitle = $('#modalTitle');
    const modalImage = $('#modalImage');
    const modalStory = $('#modalStory');
    const modalCounter = $('#modalCounter');
    const modalAsk = $('#modalAsk');
    let current = 0;
    let lastFocus = null;

    function render() {
        const item = visibleItems[current];
        const img = $('img', item);
        const title = item.dataset.title || 'Kuro Neko';
        modalTitle.textContent = title;
        modalImage.src = img.currentSrc || img.src;
        modalImage.alt = img.alt;
        modalStory.textContent = item.dataset.story || 'Trabajo realizado en Kuro Neko Tattoo & Piercing, San Felipe.';
        modalCounter.textContent = (current + 1) + ' / ' + visibleItems.length;
        const kind = item.dataset.category === 'piercing' ? 'piercing' : 'tatuaje';
        modalAsk.href = WA + encodeURIComponent('Hola Kuro Neko, vi el trabajo "' + title + '" en la web y quiero un ' + kind + ' así.');
    }
    function openModal(item) {
        current = Math.max(0, visibleItems.indexOf(item));
        lastFocus = document.activeElement;
        render();
        modal.hidden = false;
        requestAnimationFrame(() => modal.classList.add('show'));
        document.body.style.overflow = 'hidden';
        document.body.classList.add('modal-open');
        $('.close-modal', modal).focus();
    }
    function closeModal() {
        modal.classList.remove('show');
        modal.hidden = true;
        document.body.style.overflow = '';
        document.body.classList.remove('modal-open');
        if (lastFocus) lastFocus.focus();
    }
    function step(d) {
        current = (current + d + visibleItems.length) % visibleItems.length;
        modalImage.classList.remove('swap');
        void modalImage.offsetWidth;
        modalImage.classList.add('swap');
        render();
    }

    galleryItems.forEach(item => $('button', item).addEventListener('click', () => openModal(item)));
    $('.close-modal', modal).addEventListener('click', closeModal);
    $('.modal-nav.prev', modal).addEventListener('click', () => step(-1));
    $('.modal-nav.next', modal).addEventListener('click', () => step(1));
    modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
    document.addEventListener('keydown', (e) => {
        if (modal.hidden) {
            if (e.key === 'Escape') setMenu(false);
            return;
        }
        if (e.key === 'Escape') closeModal();
        else if (e.key === 'ArrowLeft') step(-1);
        else if (e.key === 'ArrowRight') step(1);
        else if (e.key === 'Tab') {
            const f = $$('button, a[href]', modal).filter(el => el.offsetParent !== null);
            const first = f[0], last = f[f.length - 1];
            if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
    });
    /* Swipe en móvil */
    let touchX = null;
    modalImage.parentElement.addEventListener('touchstart', e => { touchX = e.touches[0].clientX; }, { passive: true });
    modalImage.parentElement.addEventListener('touchend', e => {
        if (touchX === null) return;
        const dx = e.changedTouches[0].clientX - touchX;
        if (Math.abs(dx) > 45) step(dx < 0 ? 1 : -1);
        touchX = null;
    });

    /* ---------- Tooltip de WhatsApp en pantallas táctiles ---------- */
    const waFloat = $('#whatsappFloat');
    const waTip = $('#whatsappTooltip');
    let tipTimer;
    waFloat.addEventListener('touchstart', () => {
        clearTimeout(tipTimer);
        waTip.classList.add('show');
    }, { passive: true });
    waFloat.addEventListener('touchend', () => {
        tipTimer = setTimeout(() => waTip.classList.remove('show'), 2000);
    });

    /* ---------- Carruseles móviles: barra de progreso ---------- */
    $$('.snap-row').forEach(row => {
        const track = row.nextElementSibling;
        if (!track || !track.classList.contains('snap-progress')) return;
        const bar = $('span', track);
        let pending = false;
        const upd = () => {
            pending = false;
            const max = row.scrollWidth - row.clientWidth;
            track.classList.toggle('off', max <= 4);
            if (max <= 4) return;
            const vis = row.clientWidth / row.scrollWidth;
            bar.style.width = (vis * 100) + '%';
            bar.style.transform = 'translateX(' + ((row.scrollLeft / max) * (1 / vis - 1) * 100) + '%)';
        };
        row.addEventListener('scroll', () => {
            if (!pending) { pending = true; requestAnimationFrame(upd); }
            if (row.scrollLeft > 30) document.body.classList.add('swiped');
        }, { passive: true });
        window.addEventListener('resize', upd);
        row._upd = upd;
        upd();
    });

    /* ---------- Kuro: el gato que te acompaña todo el recorrido ---------- */
    const cat = $('#peekCat');
    if (cat) {
        const svg = $('svg', cat);
        const bubble = $('#catBubble');
        const lid = $('.lid', cat);
        const isSmall = window.matchMedia('(max-width: 600px)');
        const pupils = $$('.eye', cat).map(g => ({ el: $('.pupil', g), cx: +g.dataset.cx, cy: +g.dataset.cy, dx: 0, dy: 0 }));
        let target = { x: window.innerWidth / 2, y: window.innerHeight / 3 };
        let userTarget = null;
        let raf = null;
        let scrollTimer, sleepTimer, talkTimer;
        let sleeping = false;

        function tick() {
            raf = null;
            const r = svg.getBoundingClientRect();
            const sx = r.width / 120, sy = r.height / 70;
            let moving = false;
            pupils.forEach(p => {
                const ex = r.left + p.cx * sx, ey = r.top + p.cy * sy;
                const ang = Math.atan2(target.y - ey, target.x - ex);
                const dist = Math.min(6, Math.hypot(target.x - ex, target.y - ey) / 25);
                const tx = Math.cos(ang) * dist, ty = Math.sin(ang) * dist * 0.35;
                p.dx += (tx - p.dx) * 0.22;
                p.dy += (ty - p.dy) * 0.22;
                if (Math.abs(tx - p.dx) > 0.05 || Math.abs(ty - p.dy) > 0.05) moving = true;
                p.el.setAttribute('cx', (p.cx + p.dx).toFixed(2));
                p.el.setAttribute('cy', (p.cy + p.dy).toFixed(2));
            });
            if (moving) raf = requestAnimationFrame(tick);
        }
        function lookAt(x, y) {
            target = { x, y };
            if (!raf) raf = requestAnimationFrame(tick);
            wake();
        }

        /* Mouse (escritorio) y dedo (celular) */
        window.addEventListener('pointermove', e => {
            if (e.pointerType !== 'mouse') return;
            userTarget = { x: e.clientX, y: e.clientY };
            lookAt(e.clientX, e.clientY);
        }, { passive: true });
        const onTouch = e => {
            const t = e.touches[0];
            if (!t) return;
            userTarget = { x: t.clientX, y: t.clientY };
            lookAt(t.clientX, t.clientY);
        };
        window.addEventListener('touchstart', onTouch, { passive: true });
        window.addEventListener('touchmove', onTouch, { passive: true });

        /* Al hacer scroll mira el contenido pasar, y luego vuelve */
        let lastY = window.scrollY;
        window.addEventListener('scroll', () => {
            const y = window.scrollY;
            const r = svg.getBoundingClientRect();
            const down = y > lastY;
            lastY = y;
            lookAt(r.left + r.width * 0.8, down ? r.top - 500 : r.top - 60);
            clearTimeout(scrollTimer);
            scrollTimer = setTimeout(() => {
                const t = userTarget || { x: window.innerWidth / 2, y: window.innerHeight / 3 };
                lookAt(t.x, t.y);
            }, 650);
        }, { passive: true });

        /* Parpadeo */
        (function blink() {
            setTimeout(() => {
                lid.setAttribute('height', '22');
                setTimeout(() => { lid.setAttribute('height', sleeping ? '14' : '0'); blink(); }, 160);
            }, 2500 + Math.random() * 4000);
        })();

        /* Globo de diálogo */
        function say(text, ms = 3200) {
            clearTimeout(talkTimer);
            bubble.textContent = text;
            cat.classList.remove('talk');
            void cat.offsetWidth;
            cat.classList.add('talk');
            talkTimer = setTimeout(() => cat.classList.remove('talk'), ms);
        }

        /* Se duerme si no haces nada... y se despierta contigo */
        function wake() {
            if (sleeping) {
                sleeping = false;
                cat.classList.remove('sleep');
                lid.setAttribute('height', '0');
                say('¡Ah! ¿Seguimos? 👀', 2200);
            }
            clearTimeout(sleepTimer);
            sleepTimer = setTimeout(() => {
                sleeping = true;
                cat.classList.add('sleep');
                lid.setAttribute('height', '14');
                say('zzz… 😴', 4000);
            }, 30000);
        }
        wake();

        /* Comentarios por sección (una vez cada una) */
        const lines = {
            servicios: () => '¿Tatuaje o piercing? 😼',
            galeria: () => isSmall.matches ? '¡Desliza, hay más! 👉' : 'Toca una foto, tiene historia 👀',
            especialidades: () => '¿Un tatuaje que ya no quieres? Lo tapamos ✨',
            garantia: () => 'Control gratis a los 20 días ✔',
            preguntas: () => '¿Dudas? Toca una pregunta 💬',
            ubicacion: () => 'Prat 15, ¡te espero! 🐾',
            resenas: () => 'Mira lo que dicen 💜',
            contacto: () => '¿Te tinca? Escríbenos 😽'
        };
        const said = new Set();
        const talker = new IntersectionObserver(entries => {
            entries.forEach(en => {
                if (!en.isIntersecting || said.has(en.target.id)) return;
                said.add(en.target.id);
                say(lines[en.target.id]());
            });
        }, { rootMargin: '-35% 0px -45% 0px' });
        Object.keys(lines).forEach(id => { const s = document.getElementById(id); if (s) talker.observe(s); });

        setTimeout(() => { if (!said.size) say('¡Hola! Soy Kuro, te acompaño 🐾', 3600); }, 1500);

        const pets = ['¡Miau! 💜', 'Prrr… 😽', '¿Agendamos? 🐾', '¡Eso hace cosquillas! 😹'];
        cat.addEventListener('click', () => {
            say(pets[Math.floor(Math.random() * pets.length)], 2200);
            cat.classList.remove('hop'); void cat.offsetWidth; cat.classList.add('hop');
            pawRain(12);
        });
    }

    /* ---------- Easter egg: escribe "miau" ---------- */
    let typed = '';
    document.addEventListener('keydown', (e) => {
        if (e.target.closest('input, textarea, [contenteditable]')) return;
        typed = (typed + e.key.toLowerCase()).slice(-4);
        if (typed === 'miau') pawRain(28);
    });

    function pawRain(n) {
        if (reduceMotion) return;
        for (let i = 0; i < n; i++) {
            const p = document.createElement('i');
            p.className = 'fas fa-paw paw-drop';
            p.setAttribute('aria-hidden', 'true');
            p.style.left = Math.random() * 100 + 'vw';
            p.style.fontSize = (14 + Math.random() * 22) + 'px';
            p.style.animationDuration = (2.2 + Math.random() * 2) + 's';
            p.style.animationDelay = (Math.random() * 0.8) + 's';
            p.style.setProperty('--rot', (Math.random() * 360 - 180) + 'deg');
            document.body.appendChild(p);
            p.addEventListener('animationend', () => p.remove());
        }
    }
})();
