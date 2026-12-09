/* ==========================================================================
   GiftCards.js — Pedido de Gift Cards por WhatsApp + verificador de código
   Kuro Neko Tattoo
   ========================================================================== */
(function () {
    'use strict';

    /* ===== CONFIGURACIÓN (ajusta aquí) ===== */
    const CONFIG = {
        // Número del estudio que recibe los pedidos (formato internacional, sin +)
        WHATSAPP_PHONE: '56954165536',

        // URL de la Aplicación web de Apps Script (termina en /exec).
        // Mientras esté vacía, el verificador muestra un aviso en vez de consultar.
        VERIFY_URL: '',

        // Montos sugeridos, mínimo y máximo (en pesos). Son ejemplos: cámbialos a gusto del estudio.
        QUICK_AMOUNTS: [20000, 30000, 50000, 80000],
        MIN_AMOUNT: 10000,
        MAX_AMOUNT: 1000000,

        MESSAGE_MAX: 100,         // largo máximo del mensaje que aparece en la tarjeta
        VALIDITY_MONTHS: 7,       // solo para el texto de la vista previa (la fecha real la calcula la planilla)
        VERIFY_TIMEOUT_MS: 12000
    };

    /* ===== AYUDAS ===== */
    const $id = (id) => document.getElementById(id);
    const digits = (s) => String(s || '').replace(/\D/g, '');
    const clp = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 });
    const formatCLP = (n) => clp.format(n);

    function parseISODate(iso) {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
        return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
    }

    function longDate(iso) {
        const d = parseISODate(iso);
        return d ? d.toLocaleDateString('es-CL', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
    }

    function shortDate(iso) {
        const d = parseISODate(iso);
        return d ? d.toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
    }

    /* ===== TARJETA VISUAL (se clona desde <template id="giftCardTemplate">) ===== */
    function createCard(container) {
        const tpl = $id('giftCardTemplate');
        const node = tpl.content.firstElementChild.cloneNode(true);
        container.textContent = '';
        container.appendChild(node);
        return node;
    }

    // Todo el texto se inserta con textContent (nunca innerHTML) para evitar inyección de código.
    function renderCard(node, d) {
        const field = (name) => node.querySelector('[data-field="' + name + '"]');
        const isPiercing = String(d.tipo || '').toLowerCase() === 'piercing';

        node.dataset.type = isPiercing ? 'piercing' : 'tattoo';
        node.querySelector('.gcv-type i').className = isPiercing ? 'fas fa-gem' : 'fas fa-pen-nib';
        field('tipo').textContent = isPiercing ? 'Piercing' : 'Tattoo';
        field('monto').textContent = d.monto > 0 ? formatCLP(d.monto) : '$ 0';
        field('destinatario').textContent = d.destinatario || '—';

        field('comprador').textContent = d.comprador || '—';
        node.querySelector('[data-row="comprador"]').hidden = !d.mostrarComprador;

        const mensaje = field('mensaje');
        mensaje.textContent = d.mensaje ? '“' + d.mensaje + '”' : '';
        mensaje.hidden = !d.mensaje;

        field('codigo').textContent = d.codigo || 'Código: al confirmar el pago';
        field('vigencia').textContent = d.vigencia || '';

        const sello = field('sello');
        if (d.sello) {
            sello.textContent = d.sello;
            sello.dataset.state = d.selloTono || 'ok';
            sello.hidden = false;
        } else {
            sello.hidden = true;
        }
    }

    function showStatus(container, tone, text) {
        const box = document.createElement('div');
        box.className = 'status-box ' + tone;
        const p = document.createElement('p');
        p.textContent = text;
        box.appendChild(p);
        container.textContent = '';
        container.appendChild(box);
    }

    /* ===== FORMULARIO DE PEDIDO ===== */
    function newOrderRef() {
        const d = new Date();
        const pad = (n) => String(n).padStart(2, '0');
        const rand = Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, '0');
        return 'GC-' + String(d.getFullYear()).slice(2) + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + rand;
    }

    function buildOrderMessage(order) {
        const lines = [
            'Hola Kuro Neko, quiero pedir una Gift Card.',
            '',
            'Pedido: ' + order.ref,
            'Tipo: Gift Card ' + order.tipo,
            'Monto: ' + formatCLP(order.monto),
            'Para: ' + order.destinatario,
            'De parte de: ' + order.comprador
        ];
        if (order.mensaje) lines.push('Mensaje: ' + order.mensaje);
        lines.push('', 'Leí y acepto las condiciones de la Gift Card.', 'Quedo atento/a para coordinar el pago.');
        return lines.join('\n');
    }

    function whatsappUrl(text) {
        return 'https://api.whatsapp.com/send/?phone=' + CONFIG.WHATSAPP_PHONE +
            '&text=' + encodeURIComponent(text) + '&type=phone_number&app_absent=0';
    }

    function initBuilder(form) {
        const monto = $id('monto');
        const destinatario = $id('destinatario');
        const comprador = $id('comprador');
        const mensaje = $id('mensaje');
        const acepto = $id('acepto');
        const contador = $id('mensajeContador');
        const chips = $id('montoChips');
        const estado = $id('pedidoEstado');
        const preview = createCard($id('previewCard'));

        $id('montoAyuda').textContent = 'Entre ' + formatCLP(CONFIG.MIN_AMOUNT) + ' y ' +
            formatCLP(CONFIG.MAX_AMOUNT) + '. Elige un monto sugerido o escribe el tuyo.';
        mensaje.maxLength = CONFIG.MESSAGE_MAX;

        // Montos sugeridos
        CONFIG.QUICK_AMOUNTS.forEach((valor) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'chip';
            b.dataset.value = String(valor);
            b.textContent = formatCLP(valor);
            b.setAttribute('aria-pressed', 'false');
            chips.appendChild(b);
        });

        const selectedType = () => form.querySelector('input[name="tipo"]:checked').value;
        const currentAmount = () => Number(digits(monto.value)) || 0;

        function syncPreview() {
            const amount = currentAmount();
            chips.querySelectorAll('.chip').forEach((chip) => {
                const active = Number(chip.dataset.value) === amount;
                chip.classList.toggle('active', active);
                chip.setAttribute('aria-pressed', active ? 'true' : 'false');
            });
            contador.textContent = mensaje.value.length + '/' + CONFIG.MESSAGE_MAX;
            renderCard(preview, {
                tipo: selectedType(),
                monto: amount,
                destinatario: destinatario.value.trim(),
                comprador: comprador.value.trim(),
                mostrarComprador: true,
                mensaje: mensaje.value.trim(),
                vigencia: 'Vigencia: ' + CONFIG.VALIDITY_MONTHS + ' meses desde la compra'
            });
        }

        function clearError(id) {
            const err = $id(id + 'Error');
            if (err) err.textContent = '';
            const input = $id(id);
            if (input) input.removeAttribute('aria-invalid');
        }

        function setError(id, text) {
            const err = $id(id + 'Error');
            if (err) err.textContent = text;
            const input = $id(id);
            if (input) input.setAttribute('aria-invalid', 'true');
        }

        // Devuelve el id del primer campo inválido (o null si todo está bien)
        function validate() {
            ['monto', 'destinatario', 'comprador', 'acepto'].forEach(clearError);
            let first = null;
            const fail = (id, text) => { setError(id, text); if (!first) first = id; };
            const amount = currentAmount();

            if (!amount || amount < CONFIG.MIN_AMOUNT || amount > CONFIG.MAX_AMOUNT) {
                fail('monto', 'Ingresa un monto entre ' + formatCLP(CONFIG.MIN_AMOUNT) + ' y ' + formatCLP(CONFIG.MAX_AMOUNT) + '.');
            }
            if (destinatario.value.trim().length < 2) fail('destinatario', 'Escribe el nombre de quien recibe la Gift Card.');
            if (comprador.value.trim().length < 2) fail('comprador', 'Escribe tu nombre.');
            if (!acepto.checked) fail('acepto', 'Debes aceptar las condiciones para enviar el pedido.');
            return first;
        }

        // Montos sugeridos: rellenan el campo
        chips.addEventListener('click', (e) => {
            const chip = e.target.closest('.chip');
            if (!chip) return;
            monto.value = Number(chip.dataset.value).toLocaleString('es-CL');
            clearError('monto');
            syncPreview();
        });

        // Monto escrito a mano: solo dígitos, con separador de miles
        monto.addEventListener('input', () => {
            const d = digits(monto.value).slice(0, 8);
            monto.value = d ? Number(d).toLocaleString('es-CL') : '';
        });

        form.addEventListener('input', (e) => {
            if (e.target.id) clearError(e.target.id);
            syncPreview();
        });
        form.addEventListener('change', syncPreview);

        form.addEventListener('submit', (e) => {
            e.preventDefault();
            const invalid = validate();
            if (invalid) {
                estado.textContent = '';
                $id(invalid).focus();
                return;
            }

            const order = {
                ref: newOrderRef(),
                tipo: selectedType(),
                monto: currentAmount(),
                destinatario: destinatario.value.trim(),
                comprador: comprador.value.trim(),
                mensaje: mensaje.value.trim()
            };
            const url = whatsappUrl(buildOrderMessage(order));
            window.open(url, '_blank', 'noopener');

            // Respaldo por si el navegador bloquea la ventana nueva
            estado.textContent = '';
            const p = document.createElement('p');
            p.appendChild(document.createTextNode('Abrimos WhatsApp con tu pedido (' + order.ref + '). Si no se abrió, '));
            const a = document.createElement('a');
            a.href = url;
            a.target = '_blank';
            a.rel = 'noopener';
            a.textContent = 'toca aquí para enviarlo';
            p.appendChild(a);
            p.appendChild(document.createTextNode('. El pedido no queda confirmado hasta que el estudio te responda.'));
            estado.appendChild(p);
        });

        syncPreview();
    }

    /* ===== VERIFICADOR DE CÓDIGO ===== */
    const ERRORS = {
        vacio: 'Escribe el código de tu Gift Card.',
        formato: 'El código no tiene el formato correcto. Debe verse así: KN-XXXXX-XXXXX.',
        no_encontrada: 'No encontramos ese código. Revisa que esté bien escrito o escríbenos por WhatsApp.',
        demasiados_intentos: 'Hubo demasiados intentos. Espera un minuto y vuelve a probar.',
        sin_configurar: 'La verificación en línea aún no está disponible. Escríbenos por WhatsApp y la revisamos contigo.',
        default: 'No pudimos verificar tu Gift Card en este momento. Intenta de nuevo en unos minutos o escríbenos por WhatsApp.'
    };

    const NO_DISPONIBLE = {
        sello: 'No disponible',
        tone: 'error',
        text: () => 'Esta Gift Card ya no está disponible. Si crees que es un error, escríbenos por WhatsApp.'
    };

    const STATE_INFO = {
        Activa: {
            sello: 'Activa',
            tone: 'ok',
            text: (d) => 'Tu Gift Card está activa' + (d.vence ? ' y vigente hasta el ' + longDate(d.vence) : '') +
                '. Para canjearla, agenda previamente por cualquiera de nuestras redes sociales.'
        },
        Agendada: {
            sello: 'Agendada',
            tone: 'ok',
            text: () => 'Tu Gift Card tiene una atención agendada. Si necesitas reagendar, avísanos con al menos 24 horas de anticipación.'
        },
        Canjeada: {
            sello: 'Canjeada',
            tone: 'warn',
            text: () => 'Esta Gift Card ya fue canjeada.'
        },
        Vencida: {
            sello: 'Vencida',
            tone: 'error',
            text: (d) => 'Esta Gift Card venció' + (d.vence ? ' el ' + longDate(d.vence) : '') + '. Escríbenos si tienes dudas.'
        },
        Perdida: NO_DISPONIBLE,
        Anulada: NO_DISPONIBLE
    };

    // Da formato KN-XXXXX-XXXXX mientras se escribe (el servidor también acepta variantes)
    function formatCodeInput(raw) {
        const c = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (c.indexOf('KN') !== 0) return c.slice(0, 12);
        const rest = c.slice(2, 12);
        let out = 'KN';
        if (rest.length) out += '-' + rest.slice(0, 5);
        if (rest.length > 5) out += '-' + rest.slice(5, 10);
        return out;
    }

    async function checkCode(code) {
        if (!CONFIG.VERIFY_URL) return { ok: false, error: 'sin_configurar' };

        const url = CONFIG.VERIFY_URL + (CONFIG.VERIFY_URL.indexOf('?') === -1 ? '?' : '&') +
            'action=verificar&codigo=' + encodeURIComponent(code);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), CONFIG.VERIFY_TIMEOUT_MS);
        try {
            const res = await fetch(url, { method: 'GET', signal: controller.signal });
            if (!res.ok) return { ok: false, error: 'red' };
            return await res.json();
        } catch (err) {
            return { ok: false, error: 'red' };
        } finally {
            clearTimeout(timer);
        }
    }

    function renderVerification(result, data) {
        if (!data || !data.ok) {
            showStatus(result, 'error', ERRORS[data && data.error] || ERRORS.default);
            return;
        }

        const info = STATE_INFO[data.estado] || { sello: String(data.estado || ''), tone: 'warn', text: () => 'Estado de la Gift Card: ' + data.estado + '.' };
        showStatus(result, info.tone, info.text(data));

        const holder = document.createElement('div');
        holder.className = 'verify-card';
        result.appendChild(holder);
        renderCard(createCard(holder), {
            tipo: data.tipo,
            monto: Number(data.monto) || 0,
            destinatario: data.destinatario,
            mostrarComprador: false,
            codigo: data.codigo,
            vigencia: data.vence ? 'Vence: ' + shortDate(data.vence) : '',
            sello: info.sello,
            selloTono: info.tone
        });
    }

    function initVerifier(form) {
        const input = $id('codigoInput');
        const button = $id('verificarBtn');
        const result = $id('verifyResult');

        input.addEventListener('input', () => {
            input.value = formatCodeInput(input.value);
        });

        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            const code = input.value.trim();
            if (!code) {
                showStatus(result, 'error', ERRORS.vacio);
                input.focus();
                return;
            }

            button.disabled = true;
            result.setAttribute('aria-busy', 'true');
            showStatus(result, 'info', 'Verificando tu Gift Card…');
            const data = await checkCode(code);
            button.disabled = false;
            result.removeAttribute('aria-busy');
            renderVerification(result, data);
        });
    }

    /* ===== INICIO ===== */
    function init() {
        if (!$id('giftCardTemplate')) return;
        const builder = $id('giftForm');
        const verifier = $id('verifyForm');
        if (builder) initBuilder(builder);
        if (verifier) initVerifier(verifier);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
