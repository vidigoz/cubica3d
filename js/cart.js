/* Carrito de cotización, compartido entre todos los productos.
 * Guarda las líneas y los datos de la cotización (folio, fecha, cliente, notas).
 *
 * Esto es lo ÚNICO que sigue viviendo en este navegador: el carrito es un
 * borrador personal que se está armando, y se persiste en localStorage para no
 * perderlo al recargar. Recién al pulsar «Enviar cotización» viaja al API y
 * queda guardado en Postgres (ver js/proceso.js y js/views/carrito.js).
 * Se expone como window.Cart */
(function () {
  'use strict';

  var STORAGE_KEY = 'cotizador.carrito.v1';

  // Líneas: { id, tipo, titulo, detalles: [{ label, nombre, hex }], precio, cantidad }
  //   precio = precio UNITARIO. El importe de la línea es precio * cantidad.
  var items = [];
  var meta = null;
  // Edición de una tarjeta que ya está en el tablero: { id, folio } mientras dura.
  // Las líneas y los datos de ESA cotización ocupan el carrito y lo que había
  // (el borrador en armado) espera en `aparte` hasta que termine la edición.
  var edicion = null;
  var aparte = null;     // { items, meta, clientId } del borrador que se hizo a un lado
  // La línea cuyo producto se está editando en su formulario: { id, sub } (sub = la
  // ruta del formulario: 'llaveros', 'clicers' o 'manual'). Sólo vive en memoria:
  // si se recarga la página, el formulario queda vacío y se agrega como línea nueva.
  var lineaEnEdicion = null;
  // Identificador de ESTE carrito. Viaja con el envío para que un doble clic (o
  // un reintento de red) no guarde la misma cotización dos veces: el servidor
  // reconoce el clientId y devuelve la tarjeta que ya había creado.
  var clientId = window.Utils.uid();
  var listeners = [];

  function clone(obj) { return JSON.parse(JSON.stringify(obj)); }

  function hoyISO() {
    var d = new Date();
    var mes = String(d.getMonth() + 1);
    var dia = String(d.getDate());
    if (mes.length < 2) mes = '0' + mes;
    if (dia.length < 2) dia = '0' + dia;
    return d.getFullYear() + '-' + mes + '-' + dia;
  }

  function metaNueva(folio) {
    return { folio: String(folio || '1'), fecha: hoyISO(), cliente: '', notas: '', descuento: '', descuentoNota: '' };
  }

  function folioSiguiente(actual) {
    var n = parseInt(actual, 10);
    return String(isFinite(n) && n > 0 ? n + 1 : 1);
  }

  // Cantidad siempre es un entero >= 1.
  function cantidadValida(valor) {
    var n = Math.floor(window.Utils.parseNumber(valor, 1));
    return n > 0 ? n : 1;
  }

  // La imagen de una línea (el logo del llavero de logo): sólo una data URL de imagen.
  function imagenValida(valor) {
    return typeof valor === 'string' && /^data:image\/(png|jpeg|webp|gif);base64,/.test(valor) ? valor : '';
  }

  // Un detalle puede traer su foto (`imagen`, la de un concepto de la cotización manual).
  // Sólo vive en el carrito: al enviar se sube a la tarjeta como archivo.
  function detallesValidos(lista) {
    if (!Array.isArray(lista)) return [];
    return lista.map(function (d) {
      d = d || {};
      var limpio = {
        label: d.label == null ? '' : String(d.label),
        nombre: d.nombre == null ? '' : String(d.nombre),
        hex: d.hex == null ? '' : String(d.hex)
      };
      var imagen = imagenValida(d.imagen);
      if (imagen) limpio.imagen = imagen;
      if (d.orilla && d.orilla.nombre) limpio.orilla = { nombre: String(d.orilla.nombre), hex: String(d.orilla.hex || '') };
      return limpio;
    });
  }

  /* ------------------------- Persistencia ------------------------- */

  // Sanea un borrador guardado ({ items, meta }): si algo viene mal, queda vacío.
  function leerBorrador(crudo) {
    var lista = (crudo && Array.isArray(crudo.items)) ? crudo.items : [];
    var m = (crudo && crudo.meta) ? crudo.meta : {};
    return {
      items: lista.filter(function (it) {
        return it && typeof it.titulo === 'string';
      }).map(function (it) {
        return {
          id: it.id || window.Utils.uid(),
          tipo: it.tipo || 'Producto',
          titulo: it.titulo,
          detalles: detallesValidos(it.detalles),
          precio: window.Utils.parseNumber(it.precio, 0),
          cantidad: cantidadValida(it.cantidad),
          imagen: imagenValida(it.imagen)
        };
      }),
      meta: {
        folio: (m.folio === '' || m.folio == null) ? '1' : String(m.folio),
        fecha: String(m.fecha || hoyISO()),
        cliente: m.cliente == null ? '' : String(m.cliente),
        notas: m.notas == null ? '' : String(m.notas),
        // El descuento va como texto (es lo que se teclea); '' = sin descuento.
        descuento: m.descuento == null || Number(m.descuento) === 0 ? '' : String(m.descuento),
        descuentoNota: m.descuentoNota == null ? '' : String(m.descuentoNota)
      }
    };
  }

  function persist() {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({
        items: items, meta: meta, clientId: clientId, edicion: edicion, aparte: aparte
      }));
    } catch (e) {
      /* Si el almacenamiento no está disponible, se sigue trabajando en memoria. */
    }
  }

  // Carga lo guardado y lo sanea; si algo viene mal, arranca vacío.
  function cargar() {
    var crudo = null;
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) crudo = JSON.parse(raw);
    } catch (e) {
      crudo = null;
    }

    if (crudo && typeof crudo.clientId === 'string' && crudo.clientId) {
      clientId = crudo.clientId;
    }

    var lectura = leerBorrador(crudo);
    items = lectura.items;
    meta = lectura.meta;

    // Si la página se recargó a mitad de una edición, sigue en edición.
    if (crudo && crudo.edicion && typeof crudo.edicion.id === 'string' && crudo.edicion.id) {
      edicion = { id: crudo.edicion.id, folio: String(crudo.edicion.folio || '') };
      if (crudo.aparte) {
        aparte = leerBorrador(crudo.aparte);
        aparte.clientId = String(crudo.aparte.clientId || window.Utils.uid());
      }
    }
    // Un carrito vacío (y que no es una edición) no tiene fecha propia: la que
    // quedó guardada es del día en que se envió la cotización anterior, no la de hoy.
    if (!items.length && !edicion) meta.fecha = hoyISO();
  }

  cargar();

  /* ---------------------------- Lectura ---------------------------- */

  // Devuelve copias profundas: nadie de fuera puede alterar el carrito por
  // accidente (los objetos originales quedan protegidos).
  function getItems() {
    return items.map(function (item) {
      return {
        id: item.id,
        tipo: item.tipo,
        titulo: item.titulo,
        detalles: detallesValidos(item.detalles),
        precio: item.precio,
        cantidad: item.cantidad,
        imagen: item.imagen || ''
      };
    });
  }

  // Importe de una línea: precio unitario x cantidad.
  function getLineTotal(item) {
    if (!item) return 0;
    return window.Utils.parseNumber(item.precio, 0) * cantidadValida(item.cantidad);
  }

  function getCount() { return items.length; }            // productos distintos
  function getUnidades() {                                 // piezas totales
    return items.reduce(function (sum, item) { return sum + item.cantidad; }, 0);
  }
  // La suma de las líneas, sin descuento.
  function getSubtotal() {
    return items.reduce(function (sum, item) { return sum + getLineTotal(item); }, 0);
  }
  // El descuento que se aplica: lo tecleado, sin pasarse del subtotal.
  function getDescuento() {
    return window.Utils.descuentoValido(meta.descuento, getSubtotal());
  }
  // Lo que se cobra: el subtotal menos el descuento.
  function getTotal() {
    return getSubtotal() - getDescuento();
  }

  function getMeta() { return clone(meta); }

  // Identificador del carrito actual: viaja en el envío (ver js/views/carrito.js).
  function getClientId() { return clientId; }

  /* --------------------------- Escritura --------------------------- */

  function notify() {
    listeners.forEach(function (fn) { fn(getItems()); });
  }

  // Agrega un producto al carrito. Devuelve la línea creada.
  function add(item) {
    item = item || {};
    var linea = {
      id: window.Utils.uid(),
      tipo: item.tipo || 'Producto',
      titulo: item.titulo || '',
      detalles: detallesValidos(item.detalles),
      precio: window.Utils.parseNumber(item.precio, 0),
      cantidad: cantidadValida(item.cantidad),
      imagen: imagenValida(item.imagen)
    };
    if (!items.length && !edicion) meta.fecha = hoyISO();   // la cotización arranca con la fecha de hoy
    items.push(linea);
    persist();
    notify();
    return clone(linea);
  }

  // Una línea del carrito (copia), o null.
  function getLinea(id) {
    for (var i = 0; i < items.length; i++) {
      if (items[i].id === id) return clone(items[i]);
    }
    return null;
  }

  // Cambia lo que lleva una línea (su producto, sus detalles, su precio) sin moverla de
  // lugar. Si `item` no trae cantidad, conserva la que tenía. Devuelve true si cambió.
  function reemplazar(id, item) {
    item = item || {};
    for (var i = 0; i < items.length; i++) {
      if (items[i].id !== id) continue;
      items[i] = {
        id: id,
        tipo: item.tipo || items[i].tipo,
        titulo: item.titulo || '',
        detalles: detallesValidos(item.detalles),
        precio: window.Utils.parseNumber(item.precio, 0),
        cantidad: item.cantidad === undefined ? items[i].cantidad : cantidadValida(item.cantidad),
        imagen: imagenValida(item.imagen)
      };
      persist();
      notify();
      return true;
    }
    return false;
  }

  // La línea que se está editando en su formulario (ver arriba), o null.
  function getLineaEnEdicion() { return lineaEnEdicion ? clone(lineaEnEdicion) : null; }
  function setLineaEnEdicion(valor) {
    lineaEnEdicion = valor && valor.id ? { id: String(valor.id), sub: String(valor.sub || '') } : null;
  }

  // Cambia la cantidad de una línea (mínimo 1). Devuelve true si cambió.
  function setCantidad(id, cantidad) {
    for (var i = 0; i < items.length; i++) {
      if (items[i].id !== id) continue;
      var n = cantidadValida(cantidad);
      if (items[i].cantidad === n) return false;
      items[i].cantidad = n;
      persist();
      notify();
      return true;
    }
    return false;
  }

  function remove(id) {
    var antes = items.length;
    items = items.filter(function (i) { return i.id !== id; });
    if (items.length === antes) return false;
    persist();
    notify();
    return true;
  }

  // Vacía el carrito y arranca una cotización nueva (folio siguiente, datos limpios).
  function clear() {
    if (edicion || !items.length) return false;
    items = [];
    meta = metaNueva(folioSiguiente(meta.folio));
    clientId = window.Utils.uid();   // carrito nuevo: envío nuevo, sin duplicados
    persist();
    notify();
    return true;
  }

  /* ---------------------------- Edición ---------------------------- */

  // Pone una tarjeta del tablero en el carrito para editarla: sus líneas y sus datos
  // pasan al carrito y el borrador que hubiera se hace a un lado (vuelve intacto al
  // terminar o cancelar). `tarjeta` es la del tablero: { id, folio, fecha, cliente,
  // notas, items }. Devuelve false si ya hay otra edición en curso.
  function empezarEdicion(tarjeta) {
    if (edicion || !tarjeta || !tarjeta.id) return false;
    aparte = { items: items, meta: meta, clientId: clientId };
    edicion = { id: String(tarjeta.id), folio: String(tarjeta.folio == null ? '' : tarjeta.folio) };
    var lectura = leerBorrador({
      items: (tarjeta.items || []).map(function (it) {
        return { tipo: it.tipo, titulo: it.titulo, detalles: it.detalles, precio: it.precio, cantidad: it.cantidad };
      }),
      meta: {
        folio: tarjeta.folio, fecha: tarjeta.fecha, cliente: tarjeta.cliente, notas: tarjeta.notas,
        descuento: tarjeta.descuento, descuentoNota: tarjeta.descuentoNota
      }
    });
    items = lectura.items;
    meta = lectura.meta;
    persist();
    notify();
    return true;
  }

  // Termina la edición (se guardó o se canceló) y devuelve el borrador de antes.
  function terminarEdicion() {
    if (!edicion) return false;
    var antes = aparte || { items: [], meta: metaNueva(meta.folio), clientId: window.Utils.uid() };
    items = antes.items;
    meta = antes.meta;
    clientId = antes.clientId;
    if (!items.length) meta.fecha = hoyISO();
    edicion = null;
    aparte = null;
    persist();
    notify();
    return true;
  }

  // { id, folio } de la tarjeta que se está editando, o null.
  function getEdicion() { return edicion ? { id: edicion.id, folio: edicion.folio } : null; }

  // Cambia los datos de la cotización (folio, fecha, cliente, notas).
  // NO avisa a los suscriptores: no son líneas del carrito, y avisar repintaría
  // la vista justo mientras el usuario está escribiendo.
  function setMeta(patch) {
    patch = patch || {};
    ['folio', 'fecha', 'cliente', 'notas', 'descuento', 'descuentoNota'].forEach(function (clave) {
      if (patch[clave] === undefined) return;
      if (clave === 'folio' && edicion) return;   // el folio de una tarjeta ya enviada no cambia
      meta[clave] = patch[clave] == null ? '' : String(patch[clave]);
    });
    persist();
    return getMeta();
  }

  // Permite que las vistas reaccionen a cambios del carrito.
  function subscribe(fn) {
    listeners.push(fn);
    return function unsubscribe() {
      listeners = listeners.filter(function (l) { return l !== fn; });
    };
  }

  window.Cart = {
    STORAGE_KEY: STORAGE_KEY,
    getItems: getItems,
    getLineTotal: getLineTotal,
    getCount: getCount,
    getUnidades: getUnidades,
    getSubtotal: getSubtotal,
    getDescuento: getDescuento,
    getTotal: getTotal,
    getMeta: getMeta,
    getClientId: getClientId,
    getEdicion: getEdicion,
    empezarEdicion: empezarEdicion,
    terminarEdicion: terminarEdicion,
    setMeta: setMeta,
    add: add,
    getLinea: getLinea,
    reemplazar: reemplazar,
    getLineaEnEdicion: getLineaEnEdicion,
    setLineaEnEdicion: setLineaEnEdicion,
    setCantidad: setCantidad,
    remove: remove,
    clear: clear,
    subscribe: subscribe
  };
})();
