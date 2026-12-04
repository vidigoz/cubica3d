/* Vista del carrito: desglose de la cotización, datos del cliente y exportar PDF.
 * Ruta: #/carrito. Se expone como window.Views.carrito */
(function () {
  'use strict';

  var Utils = window.Utils;
  var Cart = window.Cart;
  var PDF = window.PDF;

  var rootEl = null;
  var boundEl = null; // el contenedor de la app es siempre el mismo: se engancha una vez

  /* ---------------------------- Plantillas ---------------------------- */

  // El aviso de que se está editando una tarjeta del tablero, con su salida. Lo
  // usan esta vista y la de Productos (por eso va en window.Views).
  function edicionAviso() {
    var ed = Cart.getEdicion();
    if (!ed) return '';
    var cliente = Utils.normalize(Cart.getMeta().cliente);
    return '' +
      '<div class="edicion-aviso" role="status">' +
        '<span>✏️ Editando la cotización <b>' + Utils.escapeHtml(PDF.folioTexto(ed.folio)) + '</b>' +
          (cliente ? ' · ' + Utils.escapeHtml(cliente) : '') +
          '. Agrega o quita productos y guarda los cambios con <b>Siguiente</b>.</span>' +
        '<button class="btn btn--ghost" type="button" data-action="cancelar-edicion">Cancelar edición</button>' +
      '</div>';
  }

  // Sale de la edición sin guardar y regresa al tablero.
  function cancelarEdicion() {
    if (!window.confirm('¿Cancelar la edición? Se pierden los cambios que no hayas guardado.')) return;
    Cart.terminarEdicion();
    window.App.navigate('proceso');
    window.App.toast('Edición cancelada');
  }

  function etiquetaEnviar() {
    return Cart.getEdicion() ? 'Guardar cambios' : 'Enviar cotización';
  }

  function headTemplate() {
    var ed = Cart.getEdicion();
    return '' +
      edicionAviso() +
      '<div class="page__head page__head--row">' +
        '<div>' +
          '<h2 class="page__title">' + (ed ? 'Editar cotización ' + Utils.escapeHtml(PDF.folioTexto(ed.folio)) : 'Cotización') + '</h2>' +
          '<p class="page__subtitle">' + (ed
            ? 'Revisa el desglose y corrige los datos. Al guardar, la tarjeta de <b>Proceso</b> queda con estos cambios; no cambia de columna.'
            : 'Revisa el desglose, captura los datos del cliente y envía la cotización: se guarda en <b>Proceso</b> y se descarga en PDF o PNG para mandárselo.') + '</p>' +
        '</div>' +
        '<div class="toolbar">' +
          '<button class="btn btn--ghost" type="button" data-action="back">← Volver a productos</button>' +
          (ed ? '' : '<button class="btn btn--ghost" type="button" id="carrito-limpiar">Limpiar</button>') +
          '<button class="btn btn--primary" type="button" id="carrito-enviar">' + etiquetaEnviar() + '</button>' +
        '</div>' +
      '</div>';
  }

  function datosTemplate(meta) {
    return '' +
      '<section class="panel">' +
        '<h3 class="panel__title">Datos de la cotización</h3>' +
        '<div class="form__row">' +
          '<label class="field">' +
            '<span class="field__label">Folio</span>' +
            '<input class="field__input" type="text" id="q-folio" value="' + Utils.escapeHtml(meta.folio) + '" autocomplete="off"' +
              (Cart.getEdicion() ? ' disabled title="El folio de una cotización ya enviada no cambia"' : '') + ' />' +
          '</label>' +
          '<label class="field">' +
            '<span class="field__label">Fecha</span>' +
            '<input class="field__input" type="date" id="q-fecha" value="' + Utils.escapeHtml(meta.fecha) + '" />' +
          '</label>' +
        '</div>' +
        '<label class="field">' +
          '<span class="field__label">Cliente</span>' +
          '<input class="field__input" type="text" id="q-cliente" placeholder="Ej. Juan Pérez" value="' + Utils.escapeHtml(meta.cliente) + '" autocomplete="off" />' +
        '</label>' +
        '<label class="field">' +
          '<span class="field__label">Notas <em class="field__opt">(opcional)</em></span>' +
          '<textarea class="field__input" id="q-notas" rows="3" placeholder="Ej. Entrega en sucursal, grabado especial, fecha límite...">' + Utils.escapeHtml(meta.notas) + '</textarea>' +
        '</label>' +
      '</section>';
  }

  // El descuento va debajo de las líneas, junto al total. Sus campos se pintan una
  // sola vez (como los datos de la cotización) para no perder el cursor al teclear;
  // lo que cambia con ellos es el bloque de Subtotal / Descuento / Total.
  function descuentoTemplate(meta) {
    return '' +
      '<div class="descuento" id="carrito-descuento" hidden>' +
        '<label class="field">' +
          '<span class="field__label">Descuento ($) <em class="field__opt">(opcional)</em></span>' +
          '<input class="field__input" type="number" id="q-descuento" min="0" step="0.01" inputmode="decimal" placeholder="0.00" value="' + Utils.escapeHtml(meta.descuento) + '" />' +
        '</label>' +
        '<label class="field field--grow">' +
          '<span class="field__label">Motivo del descuento <em class="field__opt">(promo, ajuste, lo que sea)</em></span>' +
          '<input class="field__input" type="text" id="q-descuentoNota" maxlength="200" placeholder="Ej. Promo de octubre" value="' + Utils.escapeHtml(meta.descuentoNota) + '" autocomplete="off" />' +
        '</label>' +
      '</div>';
  }

  // Subtotal, descuento y total: con descuento salen las tres filas; sin él, sólo el total.
  function totalesTemplate() {
    var descuento = Cart.getDescuento();
    var nota = Utils.normalize(Cart.getMeta().descuentoNota);
    return (descuento > 0
      ? '<div class="cart-total cart-total--sub"><span>Subtotal</span><span>' + Utils.formatMoney(Cart.getSubtotal()) + '</span></div>' +
        '<div class="cart-total cart-total--sub"><span>Descuento' + (nota ? ' · ' + Utils.escapeHtml(nota) : '') +
          '</span><span>\u2212' + Utils.formatMoney(descuento) + '</span></div>'
      : '') +
      '<div class="cart-total"><span>Total</span><strong>' + Utils.formatMoney(Cart.getTotal()) + '</strong></div>';
  }

  function productosTemplate() {
    return '' +
      '<section class="panel">' +
        '<div class="cart__head">' +
          '<h3 class="panel__title">Productos</h3>' +
          '<span class="cart__count" id="carrito-resumen"></span>' +
        '</div>' +
        '<div id="carrito-items"></div>' +
        descuentoTemplate(Cart.getMeta()) +
      '</section>';
  }

  function docTemplate() {
    return '' +
      '<section class="panel panel--doc" id="carrito-doc-panel">' +
        '<div class="cart__head">' +
          '<h3 class="panel__title">Vista previa del PDF</h3>' +
          '<span class="panel__hint">Se imprime tal cual se ve aquí (hoja A4).</span>' +
        '</div>' +
        '<div class="doc-preview"><div class="doc-preview__marco" id="carrito-doc"></div></div>' +
      '</section>';
  }

  /* ---------------------------- Desglose ---------------------------- */

  function metaTagsTemplate(item) {
    return (item.detalles || []).map(function (d) {
      return '<span class="meta-tag">' + Utils.escapeHtml(d.label) + ' ' +
        Utils.marcaDetalle(d, 'dot') +
        Utils.escapeHtml(d.nombre) + '</span>';
    }).join('');
  }

  function itemsTemplate(items) {
    if (!items.length) {
      return '' +
        '<div class="empty-state">' +
          '<span class="empty-state__emoji">🧾</span>' +
          '<p>Tu cotización está vacía. Agrega productos para armarla.</p>' +
          '<button class="btn btn--primary" type="button" data-action="back">Ver productos</button>' +
        '</div>';
    }

    var filas = items.map(function (item) {
      return '' +
        '<tr>' +
          '<td>' +
            '<span class="cart-line__type">' + Utils.escapeHtml(item.tipo) + '</span>' +
            '<span class="q-item__name">' + Utils.escapeHtml(item.titulo) + '</span>' +
            (item.detalles && item.detalles.length
              ? '<span class="cart-line__meta">' + metaTagsTemplate(item) + '</span>'
              : '') +
          '</td>' +
          '<td class="ta-c">' +
            '<span class="qty">' +
              '<button class="icon-btn icon-btn--qty" type="button" data-cant="' + Utils.escapeHtml(item.id) + '" data-delta="-1"' +
                (item.cantidad <= 1 ? ' disabled' : '') + ' title="Quitar una pieza">&minus;</button>' +
              '<span class="qty__value">' + item.cantidad + '</span>' +
              '<button class="icon-btn icon-btn--qty" type="button" data-cant="' + Utils.escapeHtml(item.id) + '" data-delta="1" title="Agregar una pieza">+</button>' +
            '</span>' +
          '</td>' +
          '<td class="ta-r">' + Utils.formatMoney(item.precio) + '</td>' +
          '<td class="ta-r"><b>' + Utils.formatMoney(Cart.getLineTotal(item)) + '</b></td>' +
          '<td class="ta-c carrito-acciones">' +
            (window.Views.productos.subDe(item)
              ? '<button class="icon-btn" type="button" data-editar-linea="' + Utils.escapeHtml(item.id) + '" title="Editar este producto: nombre, colores…" aria-label="Editar este producto">✏️</button>'
              : '') +
            '<button class="icon-btn" type="button" data-remove="' + Utils.escapeHtml(item.id) + '" title="Quitar de la cotización">✕</button>' +
          '</td>' +
        '</tr>';
    }).join('');

    return '' +
      '<table class="q-table">' +
        '<thead>' +
          '<tr>' +
            '<th>Producto</th>' +
            '<th class="ta-c">Cant.</th>' +
            '<th class="ta-r">P. unit.</th>' +
            '<th class="ta-r">Importe</th>' +
            '<th></th>' +
          '</tr>' +
        '</thead>' +
        '<tbody>' + filas + '</tbody>' +
      '</table>' +
      totalesTemplate();
  }

  /* ---------------------------- Pintado ---------------------------- */

  // Repinta lo que depende del carrito. Los campos de datos NO se reconstruyen,
  // para no borrar lo que el usuario está escribiendo.
  function repaint() {
    if (!rootEl || !rootEl.querySelector('#carrito-items')) return;

    var items = Cart.getItems();

    rootEl.querySelector('#carrito-items').innerHTML = itemsTemplate(items);

    var resumen = rootEl.querySelector('#carrito-resumen');
    if (resumen) {
      var unidades = Cart.getUnidades();
      resumen.textContent = items.length
        ? unidades + (unidades === 1 ? ' pieza · ' : ' piezas · ') + Utils.formatMoney(Cart.getTotal())
        : '';
    }

    var descuento = rootEl.querySelector('#carrito-descuento');
    if (descuento) descuento.hidden = !items.length;

    var limpiar = rootEl.querySelector('#carrito-limpiar');
    if (limpiar) limpiar.disabled = !items.length;

    var enviar = rootEl.querySelector('#carrito-enviar');
    if (enviar) enviar.disabled = !items.length;

    var panelDoc = rootEl.querySelector('#carrito-doc-panel');
    if (panelDoc) panelDoc.hidden = !items.length;

    repaintDoc();
    syncDatos();
  }

  // Vuelve a dibujar la hoja A4 (es la misma que se imprime) y la encaja a lo
  // ancho de la pantalla: en el móvil la hoja de 210mm no cabe y así se ve
  // entera sin arrastrar de costado (ver PDF.encajarHoja).
  function repaintDoc() {
    if (!rootEl) return;
    var doc = rootEl.querySelector('#carrito-doc');
    if (!doc) return;
    doc.innerHTML = Cart.getCount()
      ? '<div class="doc-preview__hoja">' + PDF.documento() + '</div>'
      : '';
    if (Cart.getCount()) PDF.encajarHoja(doc);
  }

  // Refresca los campos de datos, salvo el que el usuario esté usando.
  function syncDatos() {
    if (!rootEl) return;
    var meta = Cart.getMeta();
    ['folio', 'fecha', 'cliente', 'notas', 'descuento', 'descuentoNota'].forEach(function (clave) {
      var el = rootEl.querySelector('#q-' + clave);
      if (el && document.activeElement !== el) el.value = meta[clave];
    });
  }

  /* ------------------------- Envío al tablero ------------------------- */

  // Manda la cotización al API: queda guardada en Postgres y aparece en Proceso
  // (#/proceso), y baja el PDF o el PNG que se elija para mandárselo al cliente. Después el carrito
  // arranca de cero con folio nuevo: la tarjeta es una copia congelada, así que
  // la cotización enviada ya no se puede tocar por accidente.
  // Pregunta en qué formato se baja la cotización: promesa con 'pdf', 'png' o
  // null si se cancela (Esc, «Cancelar» o clic afuera). Nada se envía hasta que
  // se elige.
  function elegirFormato() {
    return new Promise(function (resolver) {
      var dlg = document.createElement('dialog');
      dlg.className = 'formato';
      dlg.setAttribute('aria-label', 'Formato de la cotización');
      dlg.innerHTML =
        '<h3 class="formato__title">Enviar cotización</h3>' +
        '<p class="formato__texto">Se guarda en <b>Proceso</b> y se descarga el archivo. ¿En qué formato?</p>' +
        '<div class="formato__opciones">' +
          '<button class="btn btn--primary" type="button" data-formato="pdf">📄 PDF</button>' +
          '<button class="btn btn--primary" type="button" data-formato="png">🖼️ PNG</button>' +
        '</div>' +
        '<button class="btn btn--ghost" type="button" data-formato="">Cancelar</button>';

      var elegido = null;
      dlg.addEventListener('click', function (e) {
        var boton = e.target.closest('[data-formato]');
        if (boton) elegido = boton.getAttribute('data-formato') || null;
        if (boton || e.target === dlg) dlg.close();   // clic en el fondo = cancelar
      });
      dlg.addEventListener('close', function () {
        dlg.remove();
        resolver(elegido);
      });
      document.body.appendChild(dlg);
      dlg.showModal();
    });
  }

  // Sube a la tarjeta las imágenes del carrito, como archivos (ahí las encuentra la hoja
  // y se ven en el 📎): el logo de cada llavero de logo («Logo - <título>.<ext>») y la
  // foto de cada concepto de una cotización manual («Foto - <título> - <concepto>.<ext>»).
  // Devuelve una promesa con cuántas no pudo subir; nunca rechaza: la cotización ya está
  // guardada.
  function subirLogos(tarjetaId, items) {
    var pendientes = [];
    items.forEach(function (it) {
      if (it.imagen) pendientes.push({ nombre: PDF.nombreDeLogo(it.titulo), data: it.imagen });
      (it.detalles || []).forEach(function (d) {
        if (d.imagen) pendientes.push({ nombre: PDF.nombreDeFoto(it.titulo, d.label), data: d.imagen });
      });
    });
    var fallaron = 0;
    return pendientes.reduce(function (cadena, p) {
      return cadena.then(function () {
        var m = /^data:(image\/(png|jpeg|webp|gif));base64,(.*)$/.exec(p.data);
        if (!m) { fallaron++; return null; }
        var ext = m[2] === 'jpeg' ? 'jpg' : m[2];
        return window.Api.subirArchivo(tarjetaId, {
          nombre: p.nombre + '.' + ext,
          tipo: m[1],
          datos: m[3]
        }).catch(function () { fallaron++; });
      });
    }, Promise.resolve()).then(function () {
      return pendientes.length ? Proceso.recargar().then(function () { return fallaron; }, function () { return fallaron; }) : 0;
    });
  }

  // Une la imagen del carrito a las líneas de la tarjeta recién creada (mismo orden).
  // También las fotos de los conceptos (mismo orden de detalles).
  function itemsConImagen(itemsTarjeta, itemsCarrito) {
    return itemsTarjeta.map(function (it, i) {
      var c = itemsCarrito[i];
      if (!c || c.titulo !== it.titulo) return it;
      var copia = {};
      Object.keys(it).forEach(function (k) { copia[k] = it[k]; });
      if (c.imagen) copia.imagen = c.imagen;
      copia.detalles = (it.detalles || []).map(function (d, j) {
        var dc = (c.detalles || [])[j];
        if (!dc || !dc.imagen || dc.label !== d.label) return d;
        var dd = {};
        Object.keys(d).forEach(function (k) { dd[k] = d[k]; });
        dd.imagen = dc.imagen;
        return dd;
      });
      return copia;
    });
  }

  // Lo que viaja al API: sin las imágenes (el API no las guarda en la línea; van
  // aparte, como archivos de la tarjeta).
  function sinImagenes(items) {
    return items.map(function (it) {
      var copia = {};
      Object.keys(it).forEach(function (k) { if (k !== 'imagen') copia[k] = it[k]; });
      copia.detalles = (it.detalles || []).map(function (d) {
        // Todo el detalle menos su imagen (así viaja la orilla de una base de clicker).
        var limpio = {};
        Object.keys(d).forEach(function (k) { if (k !== 'imagen') limpio[k] = d[k]; });
        return limpio;
      });
      return copia;
    });
  }

  function enviarCotizacion() {
    if (Cart.getEdicion()) {
      guardarEdicion();
      return;
    }
    if (!Cart.getCount()) {
      window.App.toast('Agrega productos antes de enviar', 'error');
      return;
    }

    // Navegadores sin <dialog>: se envía con PDF, como siempre.
    if (typeof document.createElement('dialog').showModal !== 'function') {
      enviarComo('pdf');
      return;
    }
    elegirFormato().then(function (formato) {
      if (formato) enviarComo(formato);
    });
  }

  // Guarda la cotización, la pasa a Proceso y baja el archivo en el formato elegido.
  function enviarComo(formato) {
    var boton = rootEl.querySelector('#carrito-enviar');
    if (boton) {
      boton.disabled = true;
      boton.textContent = 'Enviando…';
    }

    var itemsCarrito = Cart.getItems();
    Proceso.crear({
      clientId: Cart.getClientId(),
      meta: Cart.getMeta(),
      items: sinImagenes(itemsCarrito)
    }).then(function (res) {
      var tarjeta = res.tarjeta;
      subirLogos(tarjeta.id, itemsCarrito).then(function (fallaron) {
        if (fallaron) window.App.toast('No se pudo adjuntar ' + fallaron + (fallaron === 1 ? ' imagen' : ' im\u00e1genes') + ' a la tarjeta (m\u00e1x. 5 archivos). S\u00fabela desde el \ud83d\udcce.', 'error');
      });

      Cart.clear();
      // El folio del carrito sigue la numeración de la base: así nunca se repite
      // un folio ya enviado, aunque se borre el almacenamiento del navegador.
      if (res.folioSiguiente) Cart.setMeta({ folio: String(res.folioSiguiente) });

      window.App.navigate('proceso');
      // El archivo se baja solo, con los datos congelados de la tarjeta. Si falla,
      // la cotización ya quedó guardada: se avisa y se puede sacar desde la tarjeta.
      PDF.descargar({ meta: tarjeta, items: itemsConImagen(tarjeta.items, itemsCarrito) }, formato).then(function () {
        if (res.folioReasignado) {
          // El folio que traía el formulario ya estaba usado y la base puso otro.
          window.App.toast('Ese folio ya estaba usado: quedó como ' + PDF.folioTexto(tarjeta.folio), 'error');
          return;
        }
        window.App.toast('Cotización ' + PDF.folioTexto(tarjeta.folio) + ' guardada en Proceso y descargada', 'success');
      }, function () {
        window.App.toast('Cotización guardada, pero no se pudo generar el ' + formato.toUpperCase() +
          '. Sácalo desde la tarjeta (botón Ver).', 'error');
      });
    }).catch(function (error) {
      // No se guardó nada: el carrito queda intacto para volver a intentar.
      window.App.toast(error.message || 'No se pudo enviar la cotización', 'error');
    }).then(function () {
      if (boton) {
        boton.disabled = false;
        boton.textContent = etiquetaEnviar();
      }
    });
  }

  // Guarda lo editado sobre la misma tarjeta (mismo folio, misma columna) y
  // regresa al tablero. El borrador que había antes de editar vuelve al carrito.
  function guardarEdicion() {
    var ed = Cart.getEdicion();
    if (!ed || !Cart.getCount()) {
      window.App.toast('La cotización no puede quedar sin productos', 'error');
      return;
    }

    var boton = rootEl.querySelector('#carrito-enviar');
    if (boton) {
      boton.disabled = true;
      boton.textContent = 'Guardando…';
    }

    var itemsCarrito = Cart.getItems();
    Proceso.editar(ed.id, { meta: Cart.getMeta(), items: sinImagenes(itemsCarrito) }).then(function (tarjeta) {
      Cart.terminarEdicion();
      subirLogos(tarjeta.id, itemsCarrito).then(function (fallaron) {
        if (fallaron) window.App.toast('No se pudo adjuntar ' + fallaron + (fallaron === 1 ? ' imagen' : ' im\u00e1genes') + ' a la tarjeta (m\u00e1x. 5 archivos).', 'error');
      });
      window.App.navigate('proceso');
      window.App.toast('Cotización ' + PDF.folioTexto(tarjeta.folio) + ' actualizada', 'success');
    }).catch(function (error) {
      // No se guardó nada: la edición sigue abierta para volver a intentar.
      window.App.toast(error.message || 'No se pudo guardar la cotización', 'error');
      if (boton) {
        boton.disabled = !Cart.getCount();
        boton.textContent = etiquetaEnviar();
      }
    });
  }

  /* ------------------------- Interacciones ------------------------- */

  // Listeners delegados sobre el contenedor: no hay que reengancharlos cada vez
  // que se repinta ni al volver a entrar a la ruta.
  function bind() {
    if (boundEl === rootEl) return;
    boundEl = rootEl;

    rootEl.addEventListener('click', function (e) {
      if (e.target.closest('[data-action="back"]')) {
        window.App.navigate('productos');
        return;
      }

      if (e.target.closest('[data-action="cancelar-edicion"]')) {
        cancelarEdicion();
        return;
      }

      // Editar un producto de la lista: se abre su formulario con lo que ya tiene.
      var editarLinea = e.target.closest('[data-editar-linea]');
      if (editarLinea) {
        var idLinea = editarLinea.getAttribute('data-editar-linea');
        var linea = Cart.getLinea(idLinea);
        var destino = linea && window.Views.productos.subDe(linea);
        if (!destino) return;
        Cart.setLineaEnEdicion({ id: idLinea, sub: destino });
        window.App.navigate('productos/' + destino);
        return;
      }

      var quitar = e.target.closest('[data-remove]');
      if (quitar) {
        Cart.remove(quitar.getAttribute('data-remove'));
        return;
      }

      var cant = e.target.closest('[data-cant]');
      if (cant) {
        var id = cant.getAttribute('data-cant');
        var delta = Utils.parseNumber(cant.getAttribute('data-delta'), 0);
        var actual = null;
        Cart.getItems().forEach(function (i) { if (i.id === id) actual = i.cantidad; });
        if (actual !== null) Cart.setCantidad(id, actual + delta);
        return;
      }

      if (e.target.closest('#carrito-limpiar')) {
        if (!Cart.getCount()) return;
        Cart.clear();
        window.App.toast('Cotización vaciada');
        return;
      }

      if (e.target.closest('#carrito-enviar')) {
        enviarCotizacion();
        return;
      }
    });

    // Los datos de la cotización se guardan solos mientras se escriben.
    rootEl.addEventListener('input', function (e) {
      var el = e.target;
      if (!el.id || el.id.indexOf('q-') !== 0) return;
      var patch = {};
      patch[el.id.slice(2)] = el.value;
      Cart.setMeta(patch);
      // El descuento cambia el total que se ve en el desglose; lo demás, sólo la hoja.
      if (/^descuento/.test(el.id.slice(2))) repaint(); else repaintDoc();
    });
  }

  // El carrito es compartido: si cambia (desde aquí o desde otro producto),
  // se refresca el desglose.
  Cart.subscribe(function () {
    if (rootEl && rootEl.querySelector('#carrito-items')) repaint();
  });

  function render(container) {
    if (container) rootEl = container;
    if (!rootEl) return;

    rootEl.innerHTML =
      '<div class="page">' +
        headTemplate() +
        datosTemplate(Cart.getMeta()) +
        productosTemplate() +
        docTemplate() +
      '</div>';

    bind();
    repaint();
  }

  window.Views = window.Views || {};
  window.Views.carrito = { render: render };
  window.Views.edicionAviso = edicionAviso;
  window.Views.cancelarEdicion = cancelarEdicion;
})();
