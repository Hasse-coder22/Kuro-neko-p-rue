/* ==========================================================================
   KuroNekoTV.js — Galería de videos de Kuro Neko TV
   Los videos se escriben como <article class="video-card"> en KuroNekoTV.html;
   este archivo les agrega miniatura, filtros y el reproductor.
   ========================================================================== */
(function () {
    'use strict';

    /* ===== CONFIGURACIÓN (ajusta aquí) ===== */
    const CONFIG = {
        // Enlace al canal de YouTube, por ejemplo 'https://www.youtube.com/@canal'.
        // Si lo dejas vacío, el botón "Ver canal en YouTube" no se muestra.
        CHANNEL_URL: 'https://www.youtube.com/@KURONEKOTATTOOESTUDIO',

        EMPTY_ALL: 'Estamos preparando los primeros videos de Kuro Neko TV. Mientras tanto, puedes ver nuestro trabajo en Instagram y TikTok.',
        EMPTY_CATEGORY: 'Aún no hay videos en esta categoría.'
    };

    const $id = (id) => document.getElementById(id);
    const YT_ID = /^[A-Za-z0-9_-]{11}$/;
    const SAFE_FILE = /^(?:[\w./-]+|https:\/\/[^\s"'<>]+)\.(?:mp4|webm)(?:\?[^\s"'<>]*)?$/i;
    const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

    const ytThumb = (id) => 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg';
    const absolute = (url) => new URL(url, document.baseURI).href;

    /* ===== LECTURA DE CADA VIDEO ===== */
    // Devuelve null si la tarjeta no tiene una fuente válida (queda como texto, sin reproductor).
    function readVideo(card) {
        const titleEl = card.querySelector('h3');
        const descEl = card.querySelector('p');
        const base = {
            title: titleEl ? titleEl.textContent.trim() : 'Video',
            description: descEl ? descEl.textContent.trim() : '',
            format: card.dataset.format === 'vertical' ? 'vertical' : 'horizontal',
            date: ISO_DATE.test(card.dataset.date || '') ? card.dataset.date : '',
            poster: card.dataset.poster || ''
        };

        const yt = (card.dataset.youtube || '').trim();
        if (YT_ID.test(yt)) return Object.assign(base, { kind: 'youtube', id: yt });

        const file = (card.dataset.video || '').trim();
        if (SAFE_FILE.test(file)) return Object.assign(base, { kind: 'file', src: file });

        if (yt || file) console.warn('Kuro Neko TV: el video "' + base.title + '" tiene una fuente no válida y se omitió el reproductor.');
        return null;
    }

    /* ===== MINIATURA Y TARJETA ===== */
    function buildMedia(video) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'video-media';
        button.setAttribute('aria-label', 'Reproducir video: ' + video.title);

        const poster = video.poster || (video.kind === 'youtube' ? ytThumb(video.id) : '');
        if (poster) {
            const img = document.createElement('img');
            img.src = poster;
            img.alt = '';
            img.loading = 'lazy';
            img.decoding = 'async';
            img.width = 480;
            img.height = 270;
            button.appendChild(img);
        }

        const play = document.createElement('span');
        play.className = 'video-play';
        const circle = document.createElement('span');
        const icon = document.createElement('i');
        icon.className = 'fas fa-play';
        icon.setAttribute('aria-hidden', 'true');
        circle.appendChild(icon);
        play.appendChild(circle);
        button.appendChild(play);
        return button;
    }

    function enhanceCard(card, video, categoryLabel) {
        const body = document.createElement('div');
        body.className = 'video-body';

        if (categoryLabel) {
            const tag = document.createElement('span');
            tag.className = 'video-tag';
            tag.textContent = categoryLabel;
            body.appendChild(tag);
        }
        while (card.firstChild) body.appendChild(card.firstChild);

        const media = buildMedia(video);
        card.appendChild(media);
        card.appendChild(body);
        return media;
    }

    /* ===== REPRODUCTOR (modal) ===== */
    function initPlayer() {
        const modal = $id('videoModal');
        const inner = modal.querySelector('.video-modal-inner');
        const stage = modal.querySelector('.video-stage');
        const caption = modal.querySelector('.video-caption');
        let lastTrigger = null;

        function cleanup() {
            stage.textContent = '';                      // quita el video y detiene la reproducción
            document.documentElement.classList.remove('modal-open');
            if (lastTrigger) {
                lastTrigger.focus();
                lastTrigger = null;
            }
        }

        function close() {
            if (typeof modal.close === 'function' && modal.open) {
                modal.close();                           // dispara el evento "close" → cleanup()
            } else if (modal.hasAttribute('open')) {
                modal.removeAttribute('open');
                cleanup();
            }
        }

        function open(video, trigger) {
            stage.textContent = '';
            let player;
            if (video.kind === 'youtube') {
                player = document.createElement('iframe');
                player.src = 'https://www.youtube-nocookie.com/embed/' + video.id + '?autoplay=1&rel=0&playsinline=1';
                player.title = video.title;
                player.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
                player.allowFullscreen = true;
                player.referrerPolicy = 'strict-origin-when-cross-origin';
            } else {
                player = document.createElement('video');
                player.controls = true;
                player.autoplay = true;
                player.playsInline = true;
                player.preload = 'metadata';
                if (video.poster) player.poster = video.poster;
                player.src = video.src;
                player.setAttribute('aria-label', video.title);
            }
            stage.appendChild(player);
            inner.dataset.format = video.format;
            caption.textContent = video.title;
            lastTrigger = trigger;
            document.documentElement.classList.add('modal-open');

            if (typeof modal.showModal === 'function') {
                if (!modal.open) modal.showModal();
            } else {
                modal.setAttribute('open', '');          // respaldo para navegadores sin <dialog>
            }
        }

        modal.addEventListener('close', cleanup);
        modal.addEventListener('click', (e) => { if (e.target === modal) close(); });   // clic fuera del reproductor
        modal.querySelector('.video-close').addEventListener('click', close);
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && typeof modal.showModal !== 'function') close();
        });

        return { open: open };
    }

    /* ===== DATOS ESTRUCTURADOS (solo videos con data-date y miniatura) ===== */
    function injectStructuredData(videos) {
        const items = [];
        videos.forEach((v) => {
            const thumb = v.poster || (v.kind === 'youtube' ? ytThumb(v.id) : '');
            if (!v.date || !thumb) return;
            const item = {
                '@context': 'https://schema.org',
                '@type': 'VideoObject',
                name: v.title,
                description: v.description || v.title,
                thumbnailUrl: [absolute(thumb)],
                uploadDate: v.date
            };
            if (v.kind === 'youtube') item.embedUrl = 'https://www.youtube.com/embed/' + v.id;
            else item.contentUrl = absolute(v.src);
            items.push(item);
        });
        if (!items.length) return;

        const script = document.createElement('script');
        script.type = 'application/ld+json';
        script.textContent = JSON.stringify(items).replace(/</g, '\\u003c');
        document.head.appendChild(script);
    }

    /* ===== INICIO ===== */
    function init() {
        // Botón del canal de YouTube (solo si hay enlace configurado)
        const channelButton = $id('btnYoutube');
        if (channelButton && /^https:\/\//i.test(CONFIG.CHANNEL_URL)) {
            channelButton.href = CONFIG.CHANNEL_URL;
            channelButton.hidden = false;
        }

        const grid = $id('videoGrid');
        const bar = $id('filterBar');
        const empty = $id('videoEmpty');
        const modal = $id('videoModal');
        if (!grid || !bar || !empty || !modal) return;

        const cards = Array.from(grid.querySelectorAll('.video-card'));
        const chips = Array.from(bar.querySelectorAll('.filter-chip'));
        const labelOf = (category) => {
            const chip = chips.find((c) => c.dataset.filter === category);
            return chip ? chip.textContent.trim() : '';
        };

        // Sin videos: se muestra el aviso y se ocultan los filtros
        if (!cards.length) {
            bar.hidden = true;
            grid.hidden = true;
            empty.textContent = CONFIG.EMPTY_ALL;
            empty.hidden = false;
            return;
        }

        const player = initPlayer();
        const videos = [];

        cards.forEach((card) => {
            const video = readVideo(card);
            if (!video) return;
            videos.push(video);
            const media = enhanceCard(card, video, labelOf(card.dataset.category));
            media.addEventListener('click', () => player.open(video, media));
        });
        injectStructuredData(videos);

        // Los filtros de categorías sin videos no se muestran
        chips.forEach((chip) => {
            const category = chip.dataset.filter;
            if (category === 'todos') return;
            chip.hidden = !cards.some((card) => card.dataset.category === category);
        });

        function applyFilter(filter) {
            let visible = 0;
            cards.forEach((card) => {
                const show = filter === 'todos' || card.dataset.category === filter;
                card.hidden = !show;
                if (show) visible++;
            });
            chips.forEach((chip) => {
                const active = chip.dataset.filter === filter;
                chip.classList.toggle('active', active);
                chip.setAttribute('aria-pressed', active ? 'true' : 'false');
            });
            empty.hidden = visible > 0;
            if (!visible) empty.textContent = CONFIG.EMPTY_CATEGORY;
        }

        bar.addEventListener('click', (e) => {
            const chip = e.target.closest('.filter-chip');
            if (chip) applyFilter(chip.dataset.filter);
        });
        applyFilter('todos');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
