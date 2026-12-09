/**
 * GIFT CARDS KURO NEKO TATTOO — Google Apps Script (planilla + verificador)
 *
 * Qué hace:
 *  1) Agrega el menú "Gift Cards" a la planilla: emitir códigos únicos y cambiar el estado.
 *  2) Publica una Aplicación web (doGet) que, dado un código, responde SOLO su estado:
 *     tipo, monto, primer nombre de quien recibe, vencimiento y estado.
 *     La planilla nunca se publica: el sitio únicamente consulta por código.
 *
 * Instalación paso a paso: ver GiftCards-LEEME.md
 */

const CONFIG = {
  HOJA: 'GiftCards',
  PREFIJO: 'KN',
  MESES_VIGENCIA: 7,                       // vigencia desde la fecha de compra
  TIPOS: ['Tattoo', 'Piercing'],
  ESTADOS: ['Activa', 'Agendada', 'Canjeada', 'Perdida', 'Anulada'],
  MAX_FALLOS_POR_MINUTO: 15                // consultas con código inexistente permitidas por minuto (todo el sitio)
};

// Posición de cada columna (1 = A)
const COL = {
  CODIGO: 1, TIPO: 2, MONTO: 3, COMPRADOR: 4, DESTINATARIO: 5, MENSAJE: 6,
  COMPRA: 7, VENCE: 8, ESTADO: 9, CANJE: 10, NOTAS: 11
};

// Alfabeto sin caracteres ambiguos (sin 0/O ni 1/I/L): 31 símbolos
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const LARGO_CODIGO = 10;                   // sin contar el prefijo ni los guiones


/* ===========================================================================
 * MENÚ EN LA PLANILLA
 * ======================================================================== */

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Gift Cards')
    .addItem('Emitir código (filas seleccionadas)', 'emitirCodigos')
    .addSeparator()
    .addItem('Marcar como Agendada', 'marcarAgendada')
    .addItem('Marcar como Canjeada', 'marcarCanjeada')
    .addItem('Marcar como Perdida (inasistencia)', 'marcarPerdida')
    .addItem('Anular', 'anular')
    .addToUi();
}

/** Ejecutar UNA vez: crea la hoja, encabezados, listas desplegables y colores por estado. */
function configurarHoja() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const hoja = ss.getSheetByName(CONFIG.HOJA) || ss.insertSheet(CONFIG.HOJA);

  const encabezados = [
    'Código', 'Tipo', 'Monto', 'Comprador', 'Destinatario', 'Mensaje',
    'Fecha compra', 'Vence', 'Estado', 'Fecha canje', 'Notas'
  ];
  hoja.getRange(1, 1, 1, encabezados.length)
    .setValues([encabezados])
    .setFontWeight('bold')
    .setBackground('#530535')
    .setFontColor('#ffffff');
  hoja.setFrozenRows(1);

  const filas = 1000;
  hoja.getRange(2, COL.TIPO, filas, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(CONFIG.TIPOS, true).setAllowInvalid(false).build());
  hoja.getRange(2, COL.ESTADO, filas, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(CONFIG.ESTADOS, true).setAllowInvalid(false).build());

  hoja.getRange(2, COL.MONTO, filas, 1).setNumberFormat('$#,##0');
  hoja.getRange(2, COL.COMPRA, filas, 2).setNumberFormat('dd-mm-yyyy');   // Fecha compra y Vence
  hoja.getRange(2, COL.CANJE, filas, 1).setNumberFormat('dd-mm-yyyy');

  const colores = {
    Activa: '#d9f2e3', Agendada: '#fff3c4', Canjeada: '#e3e3e3', Perdida: '#f8d0d0', Anulada: '#f8d0d0'
  };
  const rangoEstado = hoja.getRange(2, COL.ESTADO, filas, 1);
  hoja.setConditionalFormatRules(Object.keys(colores).map(function (estado) {
    return SpreadsheetApp.newConditionalFormatRule()
      .whenTextEqualTo(estado).setBackground(colores[estado]).setRanges([rangoEstado]).build();
  }));

  SpreadsheetApp.getUi().alert('Hoja "' + CONFIG.HOJA + '" lista. Ahora implementa la Aplicación web (ver GiftCards-LEEME.md).');
}

/**
 * Para cada fila seleccionada con Tipo, Monto y Destinatario completos y SIN código:
 * genera el código único, fija Fecha compra (hoy si está vacía), calcula Vence y deja Estado = Activa.
 * Las filas que ya tienen código no se tocan jamás.
 */
function emitirCodigos() {
  const ui = SpreadsheetApp.getUi();
  const hoja = hojaGiftCards_();
  if (SpreadsheetApp.getActiveSheet().getName() !== CONFIG.HOJA) {
    ui.alert('Ve a la hoja "' + CONFIG.HOJA + '" y selecciona las filas que quieres emitir.');
    return;
  }

  const rango = hoja.getActiveRange();
  if (!rango) { ui.alert('Selecciona al menos una fila.'); return; }
  const primera = Math.max(rango.getRow(), 2);
  const ultima = rango.getRow() + rango.getNumRows() - 1;
  if (ultima < 2) { ui.alert('Selecciona una fila de datos (no el encabezado).'); return; }

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const existentes = new Set(obtenerCodigos_(hoja));
    const hoy = hoyFecha_();
    const emitidos = [];
    const omitidos = [];

    for (let fila = primera; fila <= ultima; fila++) {
      const v = hoja.getRange(fila, 1, 1, COL.NOTAS).getValues()[0];
      if (v[COL.CODIGO - 1]) { omitidos.push('Fila ' + fila + ': ya tiene código'); continue; }

      const faltan = [];
      if (!v[COL.TIPO - 1]) faltan.push('Tipo');
      if (!(Number(v[COL.MONTO - 1]) > 0)) faltan.push('Monto');
      if (!String(v[COL.DESTINATARIO - 1]).trim()) faltan.push('Destinatario');
      if (faltan.length) { omitidos.push('Fila ' + fila + ': falta ' + faltan.join(', ')); continue; }

      const codigo = generarCodigo_(existentes);
      existentes.add(codigo);
      const compra = v[COL.COMPRA - 1] instanceof Date ? v[COL.COMPRA - 1] : hoy;

      hoja.getRange(fila, COL.CODIGO).setValue(codigo);
      hoja.getRange(fila, COL.COMPRA).setValue(compra);
      hoja.getRange(fila, COL.VENCE).setValue(sumarMeses_(compra, CONFIG.MESES_VIGENCIA));
      if (!v[COL.ESTADO - 1]) hoja.getRange(fila, COL.ESTADO).setValue('Activa');
      emitidos.push('Fila ' + fila + ': ' + codigo);
    }

    SpreadsheetApp.flush();
    const partes = [];
    partes.push(emitidos.length ? 'Códigos emitidos:\n' + emitidos.join('\n') : 'No se emitió ningún código.');
    if (omitidos.length) partes.push('Omitidas:\n' + omitidos.join('\n'));
    ui.alert('Gift Cards', partes.join('\n\n'), ui.ButtonSet.OK);
  } finally {
    lock.releaseLock();
  }
}

function marcarAgendada() { cambiarEstado_('Agendada'); }
function marcarCanjeada() { cambiarEstado_('Canjeada'); }
function marcarPerdida()  { cambiarEstado_('Perdida'); }
function anular()         { cambiarEstado_('Anulada'); }

function cambiarEstado_(estado) {
  const ui = SpreadsheetApp.getUi();
  const hoja = hojaGiftCards_();
  if (SpreadsheetApp.getActiveSheet().getName() !== CONFIG.HOJA) {
    ui.alert('Ve a la hoja "' + CONFIG.HOJA + '" y selecciona las filas.');
    return;
  }

  const rango = hoja.getActiveRange();
  if (!rango) { ui.alert('Selecciona al menos una fila.'); return; }
  const primera = Math.max(rango.getRow(), 2);
  const ultima = rango.getRow() + rango.getNumRows() - 1;
  if (ultima < 2) { ui.alert('Selecciona una fila de datos (no el encabezado).'); return; }

  const cuantas = ultima - primera + 1;
  const confirmar = ui.alert('Confirmar', '¿Marcar ' + cuantas + ' fila(s) como "' + estado + '"?', ui.ButtonSet.YES_NO);
  if (confirmar !== ui.Button.YES) return;

  let cambiadas = 0;
  for (let fila = primera; fila <= ultima; fila++) {
    if (!hoja.getRange(fila, COL.CODIGO).getValue()) continue;      // solo tarjetas con código
    hoja.getRange(fila, COL.ESTADO).setValue(estado);
    if (estado === 'Canjeada') hoja.getRange(fila, COL.CANJE).setValue(hoyFecha_());
    cambiadas++;
  }
  ui.alert(cambiadas + ' fila(s) marcadas como "' + estado + '".');
}


/* ===========================================================================
 * APLICACIÓN WEB (la consulta el sitio con fetch GET)
 * ======================================================================== */

function doGet(e) {
  const params = (e && e.parameter) || {};
  let resultado;
  try {
    resultado = params.action === 'verificar'
      ? verificar_(params.codigo)
      : { ok: false, error: 'accion_invalida' };
  } catch (err) {
    console.error(err);
    resultado = { ok: false, error: 'error_servidor' };
  }
  return ContentService
    .createTextOutput(JSON.stringify(resultado))
    .setMimeType(ContentService.MimeType.JSON);
}

function verificar_(entrada) {
  const codigo = normalizarCodigo_(entrada);
  if (!codigo) return { ok: false, error: 'formato' };
  if (demasiadosFallos_()) return { ok: false, error: 'demasiados_intentos' };

  const hoja = hojaGiftCards_();
  const ultima = hoja.getLastRow();
  if (ultima < 2) return registrarFallo_({ ok: false, error: 'no_encontrada' });

  const filas = hoja.getRange(2, 1, ultima - 1, COL.NOTAS).getValues();
  const fila = filas.find(function (f) {
    return String(f[COL.CODIGO - 1]).trim().toUpperCase() === codigo;
  });
  if (!fila) return registrarFallo_({ ok: false, error: 'no_encontrada' });

  const vence = fechaISO_(fila[COL.VENCE - 1]);
  let estado = String(fila[COL.ESTADO - 1] || 'Activa').trim();
  // Una tarjeta "Activa" pasada su fecha de vencimiento se muestra como "Vencida".
  // Una "Agendada" se respeta: la atención ya está coordinada y decide el estudio.
  if (estado === 'Activa' && vence && hoyISO_() > vence) estado = 'Vencida';

  return {
    ok: true,
    codigo: codigo,
    tipo: String(fila[COL.TIPO - 1]),
    monto: Number(fila[COL.MONTO - 1]) || 0,
    destinatario: primerNombre_(fila[COL.DESTINATARIO - 1]),
    vence: vence,
    estado: estado
  };
}

/** Prueba rápida desde el editor: consulta el primer código de la hoja (revisa Ver > Registros). */
function probarVerificacion() {
  const codigos = obtenerCodigos_(hojaGiftCards_());
  const prueba = codigos[0] || 'KN-AAAAA-AAAAA';
  Logger.log(JSON.stringify(verificar_(prueba)));
}


/* ===========================================================================
 * CÓDIGOS
 * ======================================================================== */

/** Acepta mayúsculas/minúsculas, con o sin guiones y con o sin prefijo. Devuelve KN-XXXXX-XXXXX o null. */
function normalizarCodigo_(entrada) {
  let limpio = String(entrada || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (limpio.length === LARGO_CODIGO) limpio = CONFIG.PREFIJO + limpio;
  if (limpio.length !== CONFIG.PREFIJO.length + LARGO_CODIGO || limpio.indexOf(CONFIG.PREFIJO) !== 0) return null;
  const cuerpo = limpio.slice(CONFIG.PREFIJO.length);
  return CONFIG.PREFIJO + '-' + cuerpo.slice(0, 5) + '-' + cuerpo.slice(5);
}

/** Código aleatorio no correlativo, p. ej. KN-7H3KQ-92DXM. Garantiza que no exista ya. */
function generarCodigo_(existentes) {
  for (let intento = 0; intento < 100; intento++) {
    let crudo = '';
    while (crudo.length < LARGO_CODIGO) {
      const bytes = Utilities.computeDigest(
        Utilities.DigestAlgorithm.SHA_256,
        Utilities.getUuid() + '|' + Date.now() + '|' + intento + '|' + crudo.length
      );
      for (let i = 0; i < bytes.length && crudo.length < LARGO_CODIGO; i++) {
        const v = bytes[i] & 0xFF;
        if (v < 248) crudo += ALFABETO.charAt(v % ALFABETO.length);   // descarta 248-255 para no sesgar
      }
    }
    const codigo = CONFIG.PREFIJO + '-' + crudo.slice(0, 5) + '-' + crudo.slice(5);
    if (!existentes.has(codigo)) return codigo;
  }
  throw new Error('No se pudo generar un código único.');
}

function obtenerCodigos_(hoja) {
  const ultima = hoja.getLastRow();
  if (ultima < 2) return [];
  return hoja.getRange(2, COL.CODIGO, ultima - 1, 1).getValues()
    .map(function (f) { return String(f[0]).trim().toUpperCase(); })
    .filter(Boolean);
}


/* ===========================================================================
 * LÍMITE DE INTENTOS FALLIDOS (frena la búsqueda de códigos al azar)
 * ======================================================================== */

function claveFallos_() {
  return 'fallos_' + Math.floor(Date.now() / 60000);
}

function demasiadosFallos_() {
  return Number(CacheService.getScriptCache().get(claveFallos_()) || 0) >= CONFIG.MAX_FALLOS_POR_MINUTO;
}

function registrarFallo_(respuesta) {
  const cache = CacheService.getScriptCache();
  const clave = claveFallos_();
  cache.put(clave, String(Number(cache.get(clave) || 0) + 1), 120);
  return respuesta;
}


/* ===========================================================================
 * AYUDAS
 * ======================================================================== */

function hojaGiftCards_() {
  const hoja = SpreadsheetApp.getActive().getSheetByName(CONFIG.HOJA);
  if (!hoja) throw new Error('No existe la hoja "' + CONFIG.HOJA + '". Ejecuta configurarHoja() primero.');
  return hoja;
}

/** Suma meses sin desbordar el día (31-jul + 7 meses = 29-feb/28-feb, no 3-mar). */
function sumarMeses_(fecha, meses) {
  const d = new Date(fecha.getTime());
  const dia = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + meses);
  const ultimoDia = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(dia, ultimoDia));
  return d;
}

function hoyFecha_() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

function fechaISO_(valor) {
  return valor instanceof Date
    ? Utilities.formatDate(valor, Session.getScriptTimeZone(), 'yyyy-MM-dd')
    : '';
}

function hoyISO_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

function primerNombre_(nombre) {
  return String(nombre || '').trim().split(/\s+/)[0] || '';
}
