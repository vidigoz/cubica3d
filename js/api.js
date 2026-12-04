/* Cliente del API del cotizador: la única puerta del navegador hacia Postgres.
 *
 * El navegador NUNCA ve la cadena de conexión (una web no puede abrir sockets a
 * Postgres, y la contraseña quedaría a la vista). Habla siempre con /api, que es
 * la función que sí tiene la cadena y escribe en Neon.
 *
 *   POST   /login        { email, password } -> { token, usuario }
 *   GET    /pin                              -> { requerido, digitos }
 *   POST   /pin          { pin }             -> { token, usuario }
 *   POST   /acceso       (sin cuerpo)        -> { automatico, token?, usuario?, aviso? }
 *   POST   /logout
 *   GET    /bootstrap    -> config + tablero + folio (todo de una sola vez)
 *   GET    /tablero
 *   GET    /folio
 *   PUT    /config       { colores, precios }
 *   POST   /cotizaciones { clientId, meta, items }
 *   PATCH  /cotizaciones/:id  { columna }, { posicion }, { pagado, fechaPago }, { fechaPago }, { cliente },
 *                             { basesListas }, { teclasListas }
 *   DELETE /cotizaciones/:id
 *   POST   /cotizaciones/:id/archivos { nombre, tipo, datos(base64) }
 *   GET    /archivos/:id (el contenido)  ·  DELETE /archivos/:id
 *
 * La sesión (token + usuario) se guarda en localStorage: dura 30 días y así no
 * hay que entrar cada vez que se abre la app. Todos los métodos devuelven
 * promesas y, si algo falla, rechazan con un Error que trae `estado` (0 = no
 * hubo respuesta) y un mensaje ya en castellano para mostrar tal cual.
 *
 * Se expone como window.Api. Con `window.CUBICA_API` se puede apuntar a otra
 * base (por ejemplo el servidor local: http://localhost:8787/api). */
(function () {
  'use strict';

  // Mismo origen por defecto: netlify dev y el sitio publicado sirven el API en /api.
  var BASE = String(window.CUBICA_API || '/api').replace(/\/+$/, '');
  var SESION_KEY = 'cotizador.sesion.v1';
  var INTERNET = 'No se pudo hablar con el servidor. Revisá tu conexión.';

  var sesion = leerSesion();
  var avisos = [];   // funciones a llamar cuando el servidor diga que la sesión venció

  function leerSesion() {
    try {
      var guardada = JSON.parse(window.localStorage.getItem(SESION_KEY) || 'null');
      if (!guardada || typeof guardada.token !== 'string' || !guardada.token) return null;
      return guardada;
    } catch (e) {
      return null;
    }
  }

  function guardarSesion(datos) {
    sesion = datos;
    try {
      window.localStorage.setItem(SESION_KEY, JSON.stringify(datos));
    } catch (e) {
      /* Si el almacenamiento no está disponible, la sesión dura lo que la pestaña. */
    }
  }

  function olvidarSesion() {
    sesion = null;
    try {
      window.localStorage.removeItem(SESION_KEY);
    } catch (e) {
      /* nada que limpiar */
    }
  }

  function falla(mensaje, estado) {
    var error = new Error(mensaje);
    error.estado = estado || 0;
    return error;
  }

  // Petición cruda. `opciones.publica` marca las rutas que no llevan token
  // (hoy /login, /pin y /acceso), para no tratar su 401 como "sesión vencida".
  function pedir(metodo, camino, cuerpo, opciones) {
    opciones = opciones || {};
    var cabeceras = {};
    if (!opciones.publica && sesion && sesion.token) cabeceras.Authorization = 'Bearer ' + sesion.token;
    if (cuerpo !== undefined) cabeceras['Content-Type'] = 'application/json';

    return window.fetch(BASE + camino, {
      method: metodo,
      headers: cabeceras,
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo)
    }).then(function (respuesta) {
      return respuesta.text().then(function (texto) {
        var datos = null;
        try {
          datos = texto ? JSON.parse(texto) : null;
        } catch (e) {
          datos = null;   // una respuesta que no es JSON (página de error, por ejemplo)
        }

        // El token venció o lo borraron: se avisa para volver a la pantalla de acceso.
        if (respuesta.status === 401 && !opciones.publica) {
          olvidarSesion();
          avisos.forEach(function (fn) { fn(); });
          throw falla((datos && datos.error) || 'Tu sesión venció. Volvé a entrar.', 401);
        }
        if (!respuesta.ok) {
          throw falla((datos && datos.error) || 'El servidor contestó ' + respuesta.status + '.', respuesta.status);
        }
        return datos || {};
      });
    }, function () {
      // fetch sólo rechaza por fallas de red: acá no hubo respuesta alguna.
      throw falla(INTERNET, 0);
    });
  }

  /* ------------------------------- Sesión ------------------------------- */

  function login(email, password) {
    return pedir('POST', '/login', { email: email, password: password }, { publica: true })
      .then(function (datos) {
        guardarSesion({ token: datos.token, usuario: datos.usuario });
        return datos.usuario;
      });
  }

  // La sesión del taller: le pide al servidor que la abra con la cuenta que él
  // tiene (POST /api/acceso). La app no tiene login, así que este es el camino
  // normal de entrada; si el servidor no puede, avisa el motivo para mostrarlo en
  // el aviso de arranque. El navegador nunca ve la contraseña: sólo recibe el token.
  function accesoAutomatico() {
    return pedir('POST', '/acceso', {}, { publica: true })
      .then(function (datos) {
        if (!datos || !datos.automatico || !datos.token) {
          return { automatico: false, aviso: (datos && datos.aviso) || '' };
        }
        guardarSesion({ token: datos.token, usuario: datos.usuario });
        return { automatico: true, usuario: datos.usuario };
      })
      .catch(function (error) {
        // 404: el servidor todavía no tiene esta ruta (deploy viejo) -> se avisa
        // sin ruido. Otra falla (sin conexión, origen no autorizado) sí se muestra:
        // en el aviso de arranque hay que ver por qué no entró.
        return { automatico: false, aviso: (error && error.estado === 404) ? '' : (error.message || '') };
      });
  }

  function logout() {
    // El pedido se arma antes de olvidar la sesión (necesita el token vigente).
    var pendiente = sesion ? pedir('POST', '/logout').catch(function () { return {}; }) : Promise.resolve({});
    olvidarSesion();
    return pendiente;
  }

  /* -------------------------------- PIN -------------------------------- */

  // ¿Este cotizador pide PIN? Se pregunta al abrirse: si el servidor dice que sí,
  // la app muestra el pinpad en vez de entrar sola (ver js/pin.js). Si el servidor
  // es viejo y la ruta no existe (404), se responde que no para seguir como antes.
  function pinRequerido() {
    return pedir('GET', '/pin', undefined, { publica: true })
      .catch(function (error) {
        return { requerido: false, aviso: (error && error.estado === 404) ? '' : (error.message || '') };
      });
  }

  // Manda los 4 dígitos que se tipearon. Si están bien, el servidor abre la sesión
  // (la misma de siempre) y el token queda guardado; si no, se devuelve
  // { ok: false, mensaje } para que el pinpad lo muestre, sin romper nada: el 401
  // de esta ruta no es "sesión vencida" (es pública a propósito).
  function verificarPin(pin) {
    return pedir('POST', '/pin', { pin: pin }, { publica: true })
      .then(function (datos) {
        guardarSesion({ token: datos.token, usuario: datos.usuario });
        return { ok: true, usuario: datos.usuario };
      }, function (error) {
        return { ok: false, mensaje: (error && error.message) || '' };
      });
  }

  function onSesionVencida(fn) {
    avisos.push(fn);
  }

  /* ------------------------------ Lectura ------------------------------ */

  function bootstrap() { return pedir('GET', '/bootstrap'); }
  // Archivos de una tarjeta (logos, referencias): datos = base64 sin el prefijo data:.
  function subirArchivo(id, archivo) {
    return pedir('POST', '/cotizaciones/' + encodeURIComponent(id) + '/archivos', archivo);
  }
  function borrarArchivo(archivoId) {
    return pedir('DELETE', '/archivos/' + encodeURIComponent(archivoId));
  }
  // El contenido de un archivo como Blob (lleva el token, así que no sirve un <img src>).
  function archivoBlob(archivoId) {
    var cabeceras = {};
    if (sesion && sesion.token) cabeceras.Authorization = 'Bearer ' + sesion.token;
    return window.fetch(BASE + '/archivos/' + encodeURIComponent(archivoId), { headers: cabeceras })
      .then(function (r) {
        if (!r.ok) throw falla('No se pudo abrir el archivo.', r.status);
        return r.blob();
      }, function () { throw falla(INTERNET, 0); });
  }

  // Archivos de impresión 3D (sólo servidor local): { nombre, zip (base64), resumen }
  function generarImpresion(orden) { return pedir('POST', '/impresion', orden); }

  function tablero() { return pedir('GET', '/tablero'); }
  function folio() { return pedir('GET', '/folio'); }

  /* ----------------------------- Escritura ----------------------------- */

  // `base` es la fecha de la configuración que se tenía: si en el servidor ya cambió,
  // rechaza el guardado en vez de pisarla.
  function guardarConfig(config, base) {
    return pedir('PUT', '/config', {
      colores: config.colores,
      precios: config.precios,
      base: base || undefined
    });
  }

  function leerConfig() {
    return pedir('GET', '/config');
  }

  function crearCotizacion(datos) {
    return pedir('POST', '/cotizaciones', {
      clientId: datos.clientId,
      meta: datos.meta,
      items: datos.items
    });
  }

  // Mueve la tarjeta de columna. Al entrar a «Entregado» el servidor tilda el
  // pago solo (si no lo mandás en el mismo pedido). Sin `posicion`, la tarjeta entra
  // ABAJO de la columna destino: los trabajos viejos quedan arriba y los nuevos abajo.
  function moverCotizacion(id, columna) {
    return pedir('PATCH', '/cotizaciones/' + encodeURIComponent(id), { columna: columna });
  }

  // Pone la tarjeta en un lugar exacto de una columna (la suya u otra): es lo que hace
  // arrastrar y soltar. `posicion` es el número que calcula Proceso —el punto medio
  // entre las vecinas—, no un índice de la lista.
  function reordenarCotizacion(id, columna, posicion) {
    return pedir('PATCH', '/cotizaciones/' + encodeURIComponent(id), {
      columna: columna,
      posicion: posicion
    });
  }

  // Reemplaza las líneas y los datos de una tarjeta que ya está en el tablero (editar
  // la cotización). No la mueve de columna ni le cambia el folio.
  function editarCotizacion(id, cuerpo) {
    return pedir('PUT', '/cotizaciones/' + encodeURIComponent(id), cuerpo);
  }

  // Tilda o destilda «Pagado» sin mover la tarjeta de columna.
  // `fechaPago` (AAAA-MM-DD) es el día que el navegador cree que es hoy.
  function cambiarPagado(id, pagado, fechaPago, metodoPago) {
    var cuerpo = { pagado: !!pagado };
    if (pagado && fechaPago) cuerpo.fechaPago = fechaPago;
    if (pagado && metodoPago !== undefined) cuerpo.metodoPago = metodoPago || null;
    return pedir('PATCH', '/cotizaciones/' + encodeURIComponent(id), cuerpo);
  }

  // La forma (efectivo / tarjeta / null) del último pago de una cotización pagada.
  function cambiarMetodoPago(id, metodo) {
    return pedir('PATCH', '/cotizaciones/' + encodeURIComponent(id), { metodoPago: metodo || null });
  }

  // Abonos de una cotización: { fecha, monto, metodo, nota }. Devuelven { cotizacion }.
  function agregarPago(id, pago) {
    return pedir('POST', '/cotizaciones/' + encodeURIComponent(id) + '/pagos', pago);
  }
  function editarPago(pagoId, cambios) {
    return pedir('PATCH', '/pagos/' + encodeURIComponent(pagoId), cambios);
  }
  function borrarPago(pagoId) {
    return pedir('DELETE', '/pagos/' + encodeURIComponent(pagoId));
  }

  // Gastos del negocio (Finanzas): { fecha, monto, metodo, nota }.
  function gastos() { return pedir('GET', '/gastos'); }
  function crearGasto(gasto) { return pedir('POST', '/gastos', gasto); }
  function editarGasto(id, cambios) { return pedir('PATCH', '/gastos/' + encodeURIComponent(id), cambios); }
  function borrarGasto(id) { return pedir('DELETE', '/gastos/' + encodeURIComponent(id)); }

  // Cambia el día del pago de una cotización ya pagada.
  function cambiarFechaPago(id, fechaPago) {
    return pedir('PATCH', '/cotizaciones/' + encodeURIComponent(id), { fechaPago: fechaPago });
  }

  // Corrige el nombre del cliente de una tarjeta ya enviada, sin moverla de
  // columna: para arreglar un dedazo del carrito sin borrar y volver a enviar la
  // cotización (que ya es una copia congelada).
  function cambiarCliente(id, cliente) {
    return pedir('PATCH', '/cotizaciones/' + encodeURIComponent(id), { cliente: cliente });
  }

  // Cambia las notas de una tarjeta ya enviada (instrucciones, enlaces a Drive...).
  function cambiarNotas(id, notas) {
    return pedir('PATCH', '/cotizaciones/' + encodeURIComponent(id), { notas: notas });
  }

  // Tilda o destilda lo que el taller ya hizo de una tarjeta: las bases del clicker
  // (`basesListas`) y las teclas con su letra (`teclasListas`). Va por el mismo PATCH
  // suelto que el tilde del pago —no mueve la tarjeta de columna ni gasta bitácora— y
  // las dos banderas viajan juntas, que es como se ven en el desglose (dos casillas).
  function cambiarListas(id, listas) {
    return pedir('PATCH', '/cotizaciones/' + encodeURIComponent(id), {
      basesListas: !!(listas && listas.bases),
      teclasListas: !!(listas && listas.teclas)
    });
  }

  // Los clickers (líneas) que ya se imprimieron: la lista de sus números de línea.
  function cambiarItemsListos(id, lista) {
    return pedir('PATCH', '/cotizaciones/' + encodeURIComponent(id), { itemsListos: lista });
  }

  function borrarCotizacion(id) {
    return pedir('DELETE', '/cotizaciones/' + encodeURIComponent(id));
  }

  window.Api = {
    BASE: BASE,
    haySesion: function () { return !!sesion; },
    usuario: function () { return sesion ? sesion.usuario : null; },
    login: login,
    accesoAutomatico: accesoAutomatico,
    pinRequerido: pinRequerido,
    verificarPin: verificarPin,
    logout: logout,
    onSesionVencida: onSesionVencida,
    bootstrap: bootstrap,
    tablero: tablero,
    folio: folio,
    guardarConfig: guardarConfig,
    leerConfig: leerConfig,
    crearCotizacion: crearCotizacion,
    editarCotizacion: editarCotizacion,
    moverCotizacion: moverCotizacion,
    reordenarCotizacion: reordenarCotizacion,
    cambiarPagado: cambiarPagado,
    cambiarFechaPago: cambiarFechaPago,
    cambiarCliente: cambiarCliente,
    cambiarNotas: cambiarNotas,
    cambiarListas: cambiarListas,
    cambiarItemsListos: cambiarItemsListos,
    generarImpresion: generarImpresion,
    cambiarMetodoPago: cambiarMetodoPago,
    agregarPago: agregarPago,
    editarPago: editarPago,
    borrarPago: borrarPago,
    gastos: gastos,
    crearGasto: crearGasto,
    editarGasto: editarGasto,
    borrarGasto: borrarGasto,
    subirArchivo: subirArchivo,
    borrarArchivo: borrarArchivo,
    archivoBlob: archivoBlob,
    borrarCotizacion: borrarCotizacion
  };
})();
