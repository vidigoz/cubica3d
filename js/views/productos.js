/* Vista de Productos: menú de productos (Llaveros de Nombre / Clicker de Nombre),
 * el formulario de cada producto y el carrito de cotización compartido
 * (window.Cart). Rutas: #/productos/llaveros y #/productos/clicers.
 * Se expone como window.Views.productos */
(function () {
  'use strict';

  var Utils = window.Utils;
  var Store = window.Store;
  var Cart = window.Cart;
  var Clicer = window.Clicer;

  var rootEl = null;
  var currentSub = null;   // null = menú · 'llaveros' · 'clicers' · 'charms' · 'manual' = formulario

  // Lo elegido letra por letra en el clicker, una lista por pieza (base, acabado,
  // tecla y letra), alineada con las letras del nombre (y el símbolo, si lo hay,
  // que es la última fila). Se mantiene mientras se escribe (y mientras cambia la
  // cantidad de letras) y se pierde al salir del formulario. Vacío = todavía sigue
  // a los menús «todas».
  var clicerOrillas = [];     // color de la orilla de la base ('sin' = sin orilla)
  var clicerBase = [];        // color de la base, uno por letra (y el símbolo)
  var clicerAcabados = [];    // acabado de la base (Corrugado / Liso), uno por letra
  var clicerTeclas = [];      // color de la tecla, uno por letra
  var clicerLetras = [];      // color de la letra impresa, uno por letra

  // Filas del desglose de la cotización manual: { concepto, detalle }. Se
  // mantienen mientras se escribe y se pierden al salir del formulario.
  var manualFilas = [];

  // Charm para Silla: lo elegido pieza por pieza (base y tapa de cada letra, número o
  // símbolo del texto, alineado con ellas) y los charms sueltos. Se mantiene mientras
  // se escribe y se pierde al salir del formulario.
  var charmBase = [];      // color de la base, uno por pieza
  var charmTapas = [];     // color de la tapa, uno por pieza
  var charmLista = [];     // nombres de los charms sueltos («pelota de volly»)
  var charmMedida = window.Charm.MEDIDA_POR_DEFECTO;   // la cinta elegida: '30' o '55'
  // Colores usados de la cotización manual: { color (id), piezas }. Opcionales:
  // alimentan las estadísticas de colores (su propia cuenta), no el precio.
  var manualColores = [];

  // Piezas del clicker que se eligen letra por letra: cada una es un menú por
  // letra. El id es el mismo que usa js/clicer.js y el que va en los data-* de
  // cada fila; la lista de lo elegido sale de listaDeClicer().
  var PIEZAS_CLICER = ['base', 'acabado', 'orilla', 'tecla', 'letra'];
  var SIN_ORILLA = 'sin';

  function limpiarPiezasClicer() {
    clicerBase = [];
    clicerAcabados = [];
    clicerOrillas = [];
    clicerTeclas = [];
    clicerLetras = [];
  }

  function listaDeClicer(pieza) {
    return pieza === 'base' ? clicerBase
      : pieza === 'acabado' ? clicerAcabados
      : pieza === 'orilla' ? clicerOrillas
      : pieza === 'tecla' ? clicerTeclas
      : clicerLetras;
  }

  /* ----------------------- Editar un producto del carrito -----------------------
     Una línea del carrito sólo guarda texto y colores, no lo que se tecleó en el
     formulario. Para editarla se reconstruye: el título dice el nombre (y el
     símbolo del clicker), los detalles dicen los colores —se buscan en el stock por
     su hex y su nombre— y, en el llavero, el precio dice si llevaba apellido.
     Una línea que no se puede reconstruir (un clicker viejo) no se edita: se quita
     y se agrega de nuevo. */

  var TIPO_LLAVERO = 'Llavero de Nombre';
  var TIPO_LLAVERO_LOGO = 'Llavero de Logo';
  var TIPO_MARCO = 'Marco de Fotos';
  var TIPO_CLICER = 'Clicker de Nombre';

  // El color del stock que corresponde a un detalle ({ nombre, hex }); null si ya no está.
  function colorDeDetalle(d) {
    var colores = Store.getConfig().colores;
    var nombre = Utils.normalize(d && d.nombre).toLowerCase();
    var hex = Utils.normalize(d && d.hex).toLowerCase();
    var i;
    for (i = 0; i < colores.length; i++) {
      if (colores[i].nombre.toLowerCase() === nombre && colores[i].hex.toLowerCase() === hex) return colores[i];
    }
    for (i = 0; i < colores.length; i++) {
      if (colores[i].nombre.toLowerCase() === nombre) return colores[i];
    }
    for (i = 0; i < colores.length; i++) {
      if (hex && colores[i].hex.toLowerCase() === hex) return colores[i];
    }
    return null;
  }

  // Id del color de un detalle; si ya no está en el stock lo anota en `faltan` y deja ''.
  function idDeDetalle(d, faltan) {
    var c = colorDeDetalle(d);
    if (!c) {
      var nombre = Utils.normalize(d && d.nombre);
      if (nombre && faltan.indexOf(nombre) < 0) faltan.push(nombre);
      return '';
    }
    return c.id;
  }

  function parsearLlavero(item) {
    var det = item.detalles || [];
    if (det.length !== 2) return null;
    var precios = Store.getConfig().precios;
    var titulo = Utils.normalize(item.titulo);
    var espacio = titulo.indexOf(' ');
    // El título es «Nombre Apellido»: el precio dice si llevaba apellido. Si no coincide
    // con ninguno (cambiaron los precios), un espacio se toma como apellido.
    var conApellido = espacio > 0 && (item.precio === precios.nombreApellido ||
      (item.precio !== precios.nombre && precios.nombre !== precios.nombreApellido));
    var faltan = [];
    return {
      sub: 'llaveros',
      nombre: conApellido ? titulo.slice(0, espacio) : titulo,
      apellido: conApellido ? titulo.slice(espacio + 1) : '',
      base: idDeDetalle(det[0], faltan),
      colorNombre: idDeDetalle(det[1], faltan),
      precio: item.precio,
      cantidad: item.cantidad,
      faltan: faltan
    };
  }

  // El llavero de logo: el texto de colores y detalles del logo y su imagen (si la
  // línea viene del carrito la trae; si viene de una tarjeta, la imagen ya está en sus
  // archivos y no hace falta subirla otra vez).
  function parsearLlaveroLogo(item) {
    var det = item.detalles || [];
    var logo = det.filter(function (d) { return d.label === 'Logo'; })[0];
    return {
      sub: 'logo',
      titulo: Utils.normalize(item.titulo),
      detalle: logo ? logo.nombre : '',
      imagen: item.imagen || '',
      precio: item.precio,
      cantidad: item.cantidad,
      faltan: []
    };
  }

  // El marco de fotos: el nombre, su fuente y los dos colores (la pieza y el marco con nombre).
  function parsearMarco(item) {
    var det = item.detalles || [];
    function de(rotulo) { return det.filter(function (d) { return d.label === rotulo; })[0]; }
    var pieza = de('Pieza'), marco = de('Marco y nombre'), fuente = de('Fuente');
    if (!pieza || !marco) return null;
    var faltan = [];
    var f = window.Views.marco.FUENTES.filter(function (x) { return fuente && x.nombre === fuente.nombre; })[0];
    return {
      sub: 'marco',
      nombre: Utils.normalize(item.titulo),
      fuente: f ? f.id : window.Views.marco.FUENTES[0].id,
      pieza: idDeDetalle(pieza, faltan),
      marco: idDeDetalle(marco, faltan),
      faltan: faltan
    };
  }

  function parsearClicer(item) {
    var det = item.detalles || [];
    var titulo = Utils.normalize(item.titulo);
    var corte = titulo.indexOf(' + ');
    var res = Clicer.letrasDe(corte < 0 ? titulo : titulo.slice(0, corte), corte < 0 ? '' : titulo.slice(corte + 3));
    // Un clicker de los que llevaban «símbolo» escrito a mano (ya no hay ese campo: el
    // emoji va en el nombre) no se puede reconstruir: se quita y se agrega de nuevo.
    if (!res.ok || res.simbolo || !window.PO.detallesDeClicer(det) || det.length !== res.letras.length * 3) return null;
    var faltan = [];
    var datos = { sub: 'clicers', nombre: res.nombre,
      base: [], acabado: [], orilla: [], tecla: [], letra: [], faltan: faltan };
    for (var i = 0; i < res.letras.length; i++) {
      var b = det[i * 3];
      if (Utils.normalize(b.label) !== res.letras[i] + ' · Base') return null;
      // «Azul (Corrugado)»: el color y, entre paréntesis, el acabado.
      var nombreBase = Utils.normalize(b.nombre);
      var paren = nombreBase.lastIndexOf(' (');
      var acabadoNombre = paren > 0 && nombreBase.slice(-1) === ')' ? nombreBase.slice(paren + 2, -1) : '';
      var colorBase = paren > 0 && acabadoNombre ? nombreBase.slice(0, paren) : nombreBase;
      var acabado = Clicer.acabados().filter(function (a) { return a.nombre === acabadoNombre; })[0];
      datos.base.push(idDeDetalle({ nombre: colorBase, hex: b.hex }, faltan));
      datos.acabado.push((acabado || Clicer.acabados()[0]).id);
      datos.orilla.push(b.orilla ? idDeDetalle(b.orilla, faltan) || SIN_ORILLA : SIN_ORILLA);
      datos.tecla.push(idDeDetalle(det[i * 3 + 1], faltan));
      datos.letra.push(idDeDetalle(det[i * 3 + 2], faltan));
    }
    return datos;
  }

  function parsearCharm(item) {
    var res = window.Charm.piezasDe(item.titulo);
    if (!res.ok) return null;
    var det = item.detalles || [];
    var piezas = det.filter(function (d) { return d.label !== 'Charm' && d.label !== window.Charm.ROTULO_MEDIDA; });
    if (piezas.length !== res.piezas.length * 2) return null;
    var faltan = [];
    var datos = { sub: 'charms', texto: res.texto, medida: window.Charm.medidaDe(det), base: [], tapa: [], faltan: faltan,
      charms: det.filter(function (d) { return d.label === 'Charm'; }).map(function (d) { return d.nombre; }) };
    for (var i = 0; i < res.piezas.length; i++) {
      var b = piezas[i * 2];
      var t = piezas[i * 2 + 1];
      if (b.label !== res.piezas[i] + ' \u00b7 Base' || t.label !== res.piezas[i] + ' \u00b7 Tapa') return null;
      datos.base.push(idDeDetalle(b, faltan));
      datos.tapa.push(idDeDetalle(t, faltan));
    }
    return datos;
  }

  function parsearManual(item) {
    var faltan = [];
    var datos = { sub: 'manual', titulo: item.titulo, precio: item.precio, cantidad: item.cantidad,
      filas: [], colores: [], faltan: faltan };
    (item.detalles || []).forEach(function (d) {
      var m = /^Color usado(?: \u00d7(\d+))?$/.exec(Utils.normalize(d.label));
      if (!m) {
        datos.filas.push({ concepto: d.label, detalle: d.nombre, imagen: d.imagen || '' });
        return;
      }
      var id = idDeDetalle(d, faltan);
      if (id) datos.colores.push({ color: id, piezas: m[1] ? parseInt(m[1], 10) : 1 });
    });
    return datos;
  }

  // La línea hecha datos de formulario, o null si no se puede editar.
  function parsear(item) {
    item = item || {};
    if (item.tipo === TIPO_LLAVERO) return parsearLlavero(item);
    if (item.tipo === TIPO_LLAVERO_LOGO) return parsearLlaveroLogo(item);
    if (item.tipo === TIPO_MARCO) return parsearMarco(item);
    if (item.tipo === TIPO_CLICER) return parsearClicer(item);
    if (window.PO.tipoCanonico(item.tipo) === window.PO.TIPO_CHARM) return parsearCharm(item);
    if (item.tipo === window.PO.TIPO_MANUAL) return parsearManual(item);
    return null;
  }

  // La ruta del formulario que edita esta línea ('llaveros', 'clicers', 'manual'), o null.
  function subDe(item) {
    var datos = parsear(item);
    return datos ? datos.sub : null;
  }

  // Los datos de la línea que se está editando AHORA en este formulario, o null.
  function datosEnEdicion() {
    var ed = Cart.getLineaEnEdicion();
    if (!ed || ed.sub !== currentSub) return null;
    var linea = Cart.getLinea(ed.id);
    return linea ? parsear(linea) : null;
  }

  function avisoLinea() {
    var ed = Cart.getLineaEnEdicion();
    var linea = ed && ed.sub === currentSub ? Cart.getLinea(ed.id) : null;
    if (!linea) return '';
    return '' +
      '<div class="edicion-aviso" role="status">' +
        '<span>✏️ Editando <b>' + Utils.escapeHtml(linea.titulo) + '</b>. Cambia lo que necesites y pulsa <b>Guardar línea</b>.</span>' +
        '<button class="btn btn--ghost" type="button" data-action="cancelar-linea">Cancelar</button>' +
      '</div>';
  }

  function etiquetaGuardar() {
    var ed = Cart.getLineaEnEdicion();
    return ed && ed.sub === currentSub && Cart.getLinea(ed.id) ? 'Guardar línea' : 'Agregar a la cotización';
  }

  // Si el formulario está editando una línea, la reemplaza (misma posición) y vuelve
  // al carrito. Devuelve true si lo hizo; false = hay que agregar como línea nueva.
  function guardarLinea(item) {
    var ed = Cart.getLineaEnEdicion();
    if (!ed || ed.sub !== currentSub) return false;
    var hecho = Cart.reemplazar(ed.id, item);
    Cart.setLineaEnEdicion(null);
    if (!hecho) return false;   // la línea ya no estaba: se agrega como nueva
    window.App.toast('Producto actualizado', 'success');
    window.App.navigate('carrito');
    return true;
  }

  // Avisa de los colores de la línea que ya no están en el stock (el menú queda en otro).
  function avisarColoresFaltantes(datos) {
    if (datos && datos.faltan && datos.faltan.length) {
      window.App.toast('Ya no hay en stock: ' + datos.faltan.join(', ') + '. Revisa ese color.', 'error');
    }
  }

  /* ------------------ Cantidad y precio de los llaveros ------------------ */
  // Los llaveros (de nombre y de logo) llevan su cantidad y su precio unitario en el
  // formulario. El precio arranca con el de Configuración, pero se puede cambiar para
  // ESA línea de la cotización: no toca el precio global. Mientras no lo cambien a mano
  // (data-tocado), sigue al de Configuración (p. ej. al poner o quitar el apellido).

  function camposCantidadPrecio(prefijo, precio) {
    return '' +
      '<div class="form__row">' +
        '<label class="field">' +
          '<span class="field__label">Cantidad</span>' +
          '<input class="field__input" type="number" id="f-' + prefijo + '-cantidad" min="1" step="1" value="1" inputmode="numeric" />' +
        '</label>' +
        '<label class="field">' +
          '<span class="field__label">Precio unitario ($) <em class="field__opt">(sólo esta cotización)</em></span>' +
          '<input class="field__input" type="number" id="f-' + prefijo + '-precio" min="0" step="0.01" value="' + precio + '" inputmode="decimal" />' +
        '</label>' +
      '</div>';
  }

  // Pone el precio de Configuración si nadie lo cambió a mano (o si `forzar`).
  function precioPorDefecto(prefijo, precio, forzar) {
    var el = rootEl && rootEl.querySelector('#f-' + prefijo + '-precio');
    if (!el) return;
    if (forzar) el.removeAttribute('data-tocado');
    if (!el.hasAttribute('data-tocado')) el.value = String(precio);
  }

  // Llena cantidad y precio con los de la línea que se edita. Si su precio no es el
  // de Configuración, se respeta como puesto a mano.
  function cargarCantidadPrecio(prefijo, previo, precioConfig) {
    var cant = rootEl.querySelector('#f-' + prefijo + '-cantidad');
    var prec = rootEl.querySelector('#f-' + prefijo + '-precio');
    cant.value = String(previo.cantidad || 1);
    var precio = Utils.parseNumber(previo.precio, precioConfig);
    prec.value = String(precio);
    if (precio !== precioConfig) prec.setAttribute('data-tocado', '');
    else prec.removeAttribute('data-tocado');
  }

  // { cantidad, precio } del formulario, o { error } si algo no sirve.
  function leerCantidadPrecio(prefijo, precioConfig) {
    var cantTxt = Utils.normalize(rootEl.querySelector('#f-' + prefijo + '-cantidad').value);
    var precTxt = Utils.normalize(rootEl.querySelector('#f-' + prefijo + '-precio').value);
    var cantidad = cantTxt === '' ? 1 : Number(cantTxt);
    if (!isFinite(cantidad) || cantidad < 1 || Math.floor(cantidad) !== cantidad) {
      return { error: 'La cantidad tiene que ser un número entero desde 1.' };
    }
    var precio = precTxt === '' ? precioConfig : Number(precTxt);
    if (!isFinite(precio) || precio < 0) return { error: 'El precio tiene que ser un número de 0 en adelante.' };
    return { cantidad: cantidad, precio: Math.round(precio * 100) / 100 };
  }

  // Importe que se muestra: precio x cantidad (con lo que haya escrito).
  function importeLlavero(prefijo, precioConfig) {
    var cant = rootEl.querySelector('#f-' + prefijo + '-cantidad');
    var prec = rootEl.querySelector('#f-' + prefijo + '-precio');
    if (!cant || !prec) return 0;
    var n = Math.floor(Utils.parseNumber(cant.value, 1));
    return Utils.parseNumber(prec.value, precioConfig) * (n > 0 ? n : 1);
  }

  function enlazarCantidadPrecio(container, prefijo, alCambiar) {
    var cant = container.querySelector('#f-' + prefijo + '-cantidad');
    var prec = container.querySelector('#f-' + prefijo + '-precio');
    if (cant) cant.addEventListener('input', alCambiar);
    if (prec) prec.addEventListener('input', function () {
      prec.setAttribute('data-tocado', '');
      alCambiar();
    });
  }

  /* ---------------------------- Plantillas ---------------------------- */

  function pageHead() {
    return '' +
      window.Views.edicionAviso() +
      '<div class="page__head">' +
        '<h2 class="page__title">Productos</h2>' +
      '</div>';
  }

  // La tarjeta es la imagen del producto (ya trae su nombre escrito): ella es el botón.
  function productCard(id, route, imagen, title) {
    return '' +
      '<button class="product-card" type="button" data-product="' + id + '" data-route="' + route + '" ' +
        'title="' + Utils.escapeHtml(title) + '" aria-label="' + Utils.escapeHtml(title) + '">' +
        '<img class="product-card__img" src="icons/productos/' + imagen + '.png" alt="' + Utils.escapeHtml(title) + '" />' +
      '</button>';
  }

  // Menú principal: los productos que se pueden agregar a la cotización.
  function listTemplate() {
    return '' +
      '<section class="panel">' +
        '<h3 class="panel__title">¿Qué quieres cotizar?</h3>' +
        '<p class="panel__hint">Elige un producto y agrégalo a la cotización. Puedes combinar varios productos en una misma cotización; cuando esté lista la envías desde ahí y aparece en <b>Proceso</b>.</p>' +
        '<div class="product-grid">' +
          productCard('llaveros', 'productos/llaveros', 'llavero', 'Llavero') +
          productCard('clicers', 'productos/clicers', 'clicker', 'Clicker') +
          productCard('charms', 'productos/charms', 'charm', 'Charm con cinta') +
          productCard('marco', 'productos/marco', 'marco', 'Marco de fotos') +
          productCard('manual', 'productos/manual', 'manual', 'Cotización manual') +
        '</div>' +
      '</section>';
  }

  function colorOptions(colores) {
    return colores.map(function (c) {
      return '<option value="' + Utils.escapeHtml(c.id) + '">' + Utils.escapeHtml(c.nombre) + '</option>';
    }).join('');
  }

  // Las dos opciones del llavero: de nombre y de logo.
  function llaveroTabs(activo) {
    var tabs = [['llaveros', 'Llavero de nombre'], ['logo', 'Llavero de logo']];
    return '<div class="llavero-tabs" role="tablist">' + tabs.map(function (t) {
      return '<button class="llavero-tab' + (t[0] === activo ? ' llavero-tab--activa' : '') + '" type="button" ' +
        'role="tab" aria-selected="' + (t[0] === activo) + '" data-llavero-tab="' + t[0] + '">' + t[1] + '</button>';
    }).join('') + '</div>';
  }

  // Formulario del llavero de logo: cómo se llama el logo, sus colores y detalles (opcional)
  // y la imagen del logo, que viaja en la cotización y pasa a la tarjeta como archivo.
  var logoImagen = '';   // data URL de la imagen elegida (o la de la línea que se edita)

  function logoTemplate() {
    var config = Store.getConfig();

    return '' +
      '<section class="panel">' +
        '<button class="btn btn--ghost btn--back" type="button" data-action="back">← Volver al menú</button>' +
        avisoLinea() +
        '<h3 class="panel__title">Llavero</h3>' +
        llaveroTabs('logo') +
        '<form class="form" id="form-logo" novalidate>' +
          '<label class="field">' +
            '<span class="field__label">Nombre del logo</span>' +
            '<input class="field__input" type="text" id="f-logo-titulo" maxlength="80" placeholder="Ej. Café Luna" autocomplete="off" />' +
          '</label>' +
          '<label class="field">' +
            '<span class="field__label">Colores y detalles del logo <em class="field__opt">(opcional)</em></span>' +
            '<input class="field__input" type="text" id="f-logo-detalle" maxlength="120" placeholder="Ej. letras blancas, borde rojo" autocomplete="off" />' +
          '</label>' +
          '<div class="field">' +
            '<span class="field__label">Imagen del logo</span>' +
            '<div class="logo-subida">' +
              '<input class="field__input" type="file" id="f-logo-archivo" accept="image/png,image/jpeg,image/webp,image/gif" />' +
              '<img class="logo-subida__vista" id="logo-vista" alt="Vista previa del logo" hidden />' +
            '</div>' +
            '<span class="field__opt">Sale en la cotización y se guarda en la tarjeta (📎).</span>' +
          '</div>' +
          camposCantidadPrecio('logo', config.precios.logo) +
          '<p class="form__error" id="logo-error" hidden></p>' +
          '<div class="form__footer">' +
            '<div class="price-preview">' +
              '<span class="price-preview__label">Importe</span>' +
              '<span class="price-preview__value" id="logo-precio">' + Utils.formatMoney(config.precios.logo) + '</span>' +
            '</div>' +
            '<button class="btn btn--primary" type="submit">' + etiquetaGuardar() + '</button>' +
          '</div>' +
        '</form>' +
      '</section>';
  }

  // Muestra la imagen elegida (o esconde la vista previa si no hay).
  function pintarLogoVista() {
    if (!rootEl) return;
    var vista = rootEl.querySelector('#logo-vista');
    if (!vista) return;
    vista.hidden = !logoImagen;
    if (logoImagen) vista.src = logoImagen;
  }

  // Agrega el llavero de logo al carrito compartido.
  function addLogoToCart() {
    if (!rootEl) return;
    var config = Store.getConfig();
    var titulo = Utils.normalize(rootEl.querySelector('#f-logo-titulo').value);
    var detalle = Utils.normalize(rootEl.querySelector('#f-logo-detalle').value);
    if (!titulo) { showFormError('Escribe el nombre del logo.', '#logo-error'); return; }
    // Una línea nueva necesita su imagen; al editar una ya enviada, la imagen está en la
    // tarjeta y sólo se cambia si se sube otra.
    if (!logoImagen && !Cart.getLineaEnEdicion()) { showFormError('Sube la imagen del logo.', '#logo-error'); return; }

    var cp = leerCantidadPrecio('logo', config.precios.logo);
    if (cp.error) { showFormError(cp.error, '#logo-error'); return; }

    var detalles = detalle ? [{ label: 'Logo', nombre: detalle, hex: '' }] : [];
    var item = { tipo: TIPO_LLAVERO_LOGO, titulo: titulo, detalles: detalles, precio: cp.precio,
      cantidad: cp.cantidad, imagen: logoImagen };
    if (guardarLinea(item)) return;
    Cart.add(item);

    hideFormError('#logo-error');
    rootEl.querySelector('#f-logo-titulo').value = '';
    rootEl.querySelector('#f-logo-detalle').value = '';
    rootEl.querySelector('#f-logo-archivo').value = '';
    logoImagen = '';
    pintarLogoVista();
    rootEl.querySelector('#f-logo-cantidad').value = '1';
    precioPorDefecto('logo', config.precios.logo, true);
    updateLogoImporte();
    rootEl.querySelector('#f-logo-titulo').focus();
    window.App.toast('Agregado a la cotización', 'success');
  }

  // Formulario del Marco de fotos: el nombre, su fuente y dos colores —la pieza y el
  // marco con nombre—, con la vista del marco tal como va a quedar.
  var marcoVista = 0;     // para ignorar un dibujo viejo cuando ya hay otro más nuevo
  var marcoTamano = 0;    // el tamaño de letra con el que quedó el último dibujo

  function marcoTemplate() {
    var config = Store.getConfig();
    var sinColores = config.colores.length === 0;
    var options = colorOptions(config.colores);
    var dis = sinColores ? ' disabled' : '';
    var fuentes = window.Views.marco.FUENTES.map(function (f) {
      return '<option value="' + f.id + '">' + Utils.escapeHtml(f.nombre) + '</option>';
    }).join('');

    return '' +
      '<section class="panel">' +
        '<button class="btn btn--ghost btn--back" type="button" data-action="back">← Volver al menú</button>' +
        avisoLinea() +
        '<h3 class="panel__title">Marco de fotos</h3>' +
        (sinColores
          ? '<p class="alert alert--warn">No hay colores en stock. Agrégalos en <b>⚙️ Configuración</b> (arriba a la derecha) para poder cotizar.</p>'
          : '') +
        '<form class="form" id="form-marco" novalidate>' +
          '<div class="form__row">' +
            '<label class="field">' +
              '<span class="field__label">Nombre</span>' +
              '<input class="field__input" type="text" id="f-marco-nombre" maxlength="40" placeholder="Ej. Feliz navidad" autocomplete="off" />' +
            '</label>' +
            '<label class="field">' +
              '<span class="field__label">Fuente</span>' +
              '<select class="field__input" id="f-marco-fuente">' + fuentes + '</select>' +
            '</label>' +
          '</div>' +
          '<div class="form__row">' +
            '<div class="field">' +
              '<span class="field__label">Color de la pieza</span>' +
              '<div class="field__row">' +
                '<select class="field__input" id="f-marco-pieza"' + dis + '>' + options + '</select>' +
                '<span class="swatch" id="swatch-marco-pieza"></span>' +
              '</div>' +
            '</div>' +
            '<div class="field">' +
              '<span class="field__label">Color del marco con nombre</span>' +
              '<div class="field__row">' +
                '<select class="field__input" id="f-marco-color"' + dis + '>' + options + '</select>' +
                '<span class="swatch" id="swatch-marco-color"></span>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="marco-prev"><canvas id="marco-vista"></canvas></div>' +
          '<p class="field__opt" id="marco-nota"></p>' +
          '<p class="form__error" id="marco-error" hidden></p>' +
          '<div class="form__footer">' +
            '<div class="price-preview">' +
              '<span class="price-preview__label">Precio</span>' +
              '<span class="price-preview__value">' + Utils.formatMoney(config.precios.marco) + '</span>' +
            '</div>' +
            '<button class="btn btn--primary" type="submit"' + dis + '>' + etiquetaGuardar() + '</button>' +
          '</div>' +
        '</form>' +
      '</section>';
  }

  function datosMarco() {
    var config = Store.getConfig();
    return {
      config: config,
      nombre: Utils.normalize(rootEl.querySelector('#f-marco-nombre').value),
      fuente: rootEl.querySelector('#f-marco-fuente').value,
      pieza: findColor(config.colores, rootEl.querySelector('#f-marco-pieza').value),
      marco: findColor(config.colores, rootEl.querySelector('#f-marco-color').value)
    };
  }

  function pintarMarcoSwatches() {
    if (!rootEl) return;
    var d = datosMarco();
    var a = rootEl.querySelector('#swatch-marco-pieza'), b = rootEl.querySelector('#swatch-marco-color');
    if (a) a.style.background = d.pieza ? d.pieza.hex : '';
    if (b) b.style.background = d.marco ? d.marco.hex : '';
  }

  // Redibuja la vista del marco con lo que hay en el formulario.
  function pintarMarcoVista() {
    if (!rootEl || !rootEl.querySelector('#marco-vista')) return Promise.resolve(null);
    var d = datosMarco();
    var yo = ++marcoVista;
    var nota = rootEl.querySelector('#marco-nota');
    return window.Views.marco.vistaProducto(rootEl.querySelector('#marco-vista'), {
      texto: d.nombre,
      fuente: d.fuente,
      pieza: d.pieza ? d.pieza.hex : '#dc2626',
      marco: d.marco ? d.marco.hex : '#ffffff'
    }).then(function (res) {
      if (yo !== marcoVista) return null;
      marcoTamano = res.tamano;
      if (nota) {
        nota.textContent = res.faltan.length
          ? 'Esta fuente no tiene: ' + res.faltan.join(' ') + ' (no se imprimiría).'
          : (d.nombre ? 'Letras de ' + res.tamano + ' mm (se ajusta solo para que el nombre quepa).' : '');
      }
      return res;
    }, function (error) {
      if (nota && yo === marcoVista) nota.textContent = 'No se pudo dibujar el marco: ' + error.message;
      return null;
    });
  }

  // Agrega el marco de fotos a la cotización.
  function addMarcoToCart() {
    if (!rootEl) return;
    var d = datosMarco();
    if (!d.nombre) { showFormError('Escribe el nombre que lleva el marco.', '#marco-error'); return; }
    if (!d.pieza || !d.marco) { showFormError('Elige los dos colores.', '#marco-error'); return; }
    pintarMarcoVista().then(function (res) {
      if (!res) { showFormError('Espera a que cargue la vista del marco e inténtalo de nuevo.', '#marco-error'); return; }
      if (res.faltan.length) {
        showFormError('Esta fuente no tiene: ' + res.faltan.join(' ') + '. Quítalo o cambia de fuente.', '#marco-error');
        return;
      }
      var fuente = window.Views.marco.FUENTES.filter(function (f) { return f.id === d.fuente; })[0];
      var item = {
        tipo: TIPO_MARCO,
        titulo: d.nombre,
        detalles: [
          { label: 'Pieza', nombre: d.pieza.nombre, hex: d.pieza.hex },
          { label: 'Marco y nombre', nombre: d.marco.nombre, hex: d.marco.hex },
          { label: 'Fuente', nombre: fuente.nombre, hex: '' },
          { label: 'Tamaño', nombre: res.tamano + ' mm', hex: '' }
        ],
        precio: d.config.precios.marco
      };
      if (guardarLinea(item)) return;
      Cart.add(item);
      hideFormError('#marco-error');
      rootEl.querySelector('#f-marco-nombre').value = '';
      pintarMarcoVista();
      rootEl.querySelector('#f-marco-nombre').focus();
      window.App.toast('Agregado a la cotización', 'success');
    });
  }

  function formTemplate() {
    var config = Store.getConfig();
    var sinColores = config.colores.length === 0;
    var options = colorOptions(config.colores);
    var dis = sinColores ? ' disabled' : '';

    return '' +
      '<section class="panel">' +
        '<button class="btn btn--ghost btn--back" type="button" data-action="back">← Volver al menú</button>' +
        avisoLinea() +
        '<h3 class="panel__title">Llavero</h3>' +
        llaveroTabs('llaveros') +
        (sinColores
          ? '<p class="alert alert--warn">No hay colores en stock. Agrégalos en <b>⚙️ Configuración</b> (arriba a la derecha) para poder cotizar.</p>'
          : '') +
        '<form class="form" id="form-llaveros" novalidate>' +
          '<div class="form__row">' +
            '<label class="field">' +
              '<span class="field__label">Nombre</span>' +
              '<input class="field__input" type="text" id="f-nombre" placeholder="Ej. Juan" autocomplete="off" />' +
            '</label>' +
            '<label class="field">' +
              '<span class="field__label">Apellido <em class="field__opt">(opcional)</em></span>' +
              '<input class="field__input" type="text" id="f-apellido" placeholder="Ej. Pérez" autocomplete="off" />' +
            '</label>' +
          '</div>' +
          '<div class="form__row">' +
            '<div class="field">' +
              '<span class="field__label">Color de Base</span>' +
              '<div class="field__row">' +
                '<select class="field__input" id="f-color-base"' + dis + '>' + options + '</select>' +
                '<span class="swatch" id="swatch-base"></span>' +
              '</div>' +
            '</div>' +
            '<div class="field">' +
              '<span class="field__label">Color del Nombre</span>' +
              '<div class="field__row">' +
                '<select class="field__input" id="f-color-nombre"' + dis + '>' + options + '</select>' +
                '<span class="swatch" id="swatch-nombre"></span>' +
              '</div>' +
            '</div>' +
          '</div>' +
          camposCantidadPrecio('llavero', config.precios.nombre) +
          '<p class="form__error" id="form-error" hidden></p>' +
          '<div class="form__footer">' +
            '<div class="price-preview">' +
              '<span class="price-preview__label">Importe</span>' +
              '<span class="price-preview__value" id="price-value">$0.00</span>' +
            '</div>' +
            '<button class="btn btn--primary" type="submit"' + dis + '>' + etiquetaGuardar() + '</button>' +
          '</div>' +
        '</form>' +
      '</section>';
  }

  // Formulario del Clicker de Nombre: cada letra del nombre (y el símbolo, si lo
  // hay) lleva TRES piezas (base con su color y su acabado, tecla y letra) y cada
  // pieza lleva su color. Arriba hay un menú «todas» por pieza (el nombre entero
  // igual) y abajo una fila por letra para cambiar sólo esa letra.
  function clicerTemplate() {
    var config = Store.getConfig();
    var sinColores = config.colores.length === 0;
    var options = colorOptions(config.colores);
    var opcionesAcabado = Clicer.acabados().map(function (a) {
      return '<option value="' + Utils.escapeHtml(a.id) + '">' + Utils.escapeHtml(a.nombre) + '</option>';
    }).join('');
    var dis = sinColores ? ' disabled' : '';

    return '' +
      '<section class="panel">' +
        '<button class="btn btn--ghost btn--back" type="button" data-action="back">← Volver al menú</button>' +
        avisoLinea() +
        '<h3 class="panel__title">Clicker de Nombre</h3>' +
        (sinColores
          ? '<p class="alert alert--warn">No hay colores en stock. Agrégalos en <b>⚙️ Configuración</b> (arriba a la derecha) para poder cotizar.</p>'
          : '') +
        '<p class="panel__hint">Cada letra del nombre lleva una <b>base</b> (con su color y su acabado, corrugado o liso), una <b>tecla</b> y una <b>letra</b>. Con los menús de «todas» queda el nombre entero igual; si querés, abajo cambiás una letra suelta.</p>' +
        '<form class="form" id="form-clicer" novalidate>' +
          '<div class="form__row">' +
            '<div class="field field--grow">' +
              '<label class="field__label" for="f-clicer-nombre">Nombre <em class="field__opt">(letras, números, signos y emojis; cada uno cuenta como una letra)</em></label>' +
              '<div class="field__row">' +
                '<input class="field__input" type="text" id="f-clicer-nombre" placeholder="Ej. Ali" autocomplete="off"' + dis + ' />' +
                // Sólo en la PC: en el celular el teclado ya trae sus emojis (ver .emoji-btn en el CSS).
                '<button class="btn btn--ghost emoji-btn" type="button" id="clicer-emoji" title="Insertar un emoji" aria-label="Insertar un emoji"' + dis + '>😀</button>' +
              '</div>' +
            '</div>' +
            '<div class="field field--grow">' +
              '<span class="field__label">Base · Acabado de todas</span>' +
              '<select class="field__input" id="f-clicer-acabado"' + dis + '>' + opcionesAcabado + '</select>' +
            '</div>' +
          '</div>' +
          '<div class="form__row form__row--tres">' +
            '<div class="field">' +
              '<span class="field__label">Base · Color de todas</span>' +
              '<div class="field__row">' +
                '<select class="field__input" id="f-clicer-base"' + dis + '>' + options + '</select>' +
                '<span class="swatch" id="swatch-clicer-base"></span>' +
              '</div>' +
            '</div>' +
            '<div class="field">' +
              '<span class="field__label">Tecla · Color de todas</span>' +
              '<div class="field__row">' +
                '<select class="field__input" id="f-clicer-tecla-todas"' + dis + '>' + options + '</select>' +
                '<span class="swatch" id="swatch-clicer-tecla"></span>' +
              '</div>' +
            '</div>' +
            '<div class="field">' +
              '<span class="field__label">Letra · Color de todas</span>' +
              '<div class="field__row">' +
                '<select class="field__input" id="f-clicer-letra-todas"' + dis + '>' + options + '</select>' +
                '<span class="swatch" id="swatch-clicer-letra"></span>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="form__row">' +
            '<div class="field">' +
              '<span class="field__label">Base · Orilla de otro color <em class="field__opt">(opcional, los 3 mm de arriba)</em></span>' +
              '<div class="field__row">' +
                '<select class="field__input" id="f-clicer-orilla"' + dis + '>' + opcionesOrilla(options) + '</select>' +
                '<span class="swatch" id="swatch-clicer-orilla"></span>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="clicer-vista" id="clicer-vista"></div>' +
          '<div class="field">' +
            '<span class="field__label">Letra por letra <em class="field__opt">(base, tecla y letra de cada una)</em></span>' +
            '<div class="teclas" id="clicer-teclas"></div>' +
            '<span class="field__opt" id="clicer-cuenta"></span>' +
          '</div>' +
          '<p class="form__error" id="clicer-error" hidden></p>' +
          '<div class="form__footer">' +
            '<div class="price-preview">' +
              '<span class="price-preview__label">Precio</span>' +
              '<span class="price-preview__value" id="clicer-precio">$0.00</span>' +
              '<span class="price-preview__nota" id="clicer-nota"></span>' +
            '</div>' +
            '<button class="btn btn--primary" type="submit"' + dis + '>' + etiquetaGuardar() + '</button>' +
          '</div>' +
        '</form>' +
      '</section>';
  }

  // Formulario de la Cotización manual: un título, el desglose (una fila por
  // concepto), la cantidad y el precio puesto a mano.
  function manualTemplate() {
    return '' +
      '<section class="panel">' +
        '<button class="btn btn--ghost btn--back" type="button" data-action="back">← Volver al menú</button>' +
        avisoLinea() +
        '<h3 class="panel__title">Cotización manual</h3>' +
        '<p class="panel__hint">Para vender algo que no está en el menú. Escribe qué es, el desglose de lo que incluye y el precio; sale en el PDF igual que los demás productos.</p>' +
        '<form class="form" id="form-manual" novalidate>' +
          '<label class="field">' +
            '<span class="field__label">Qué se vende</span>' +
            '<input class="field__input" type="text" id="f-manual-titulo" maxlength="120" placeholder="Ej. Letrero luminoso para Café Luna" autocomplete="off" />' +
          '</label>' +
          '<div class="field">' +
            '<span class="field__label">Desglose <em class="field__opt">(opcional, una fila por concepto)</em></span>' +
            '<div class="manual-filas" id="manual-filas"></div>' +
            '<button class="btn btn--ghost" type="button" id="manual-agregar">+ Agregar concepto</button>' +
          '</div>' +
          '<div class="field">' +
            '<span class="field__label">Colores usados <em class="field__opt">(opcional: cuenta en Estad\u00edsticas, aparte de los dem\u00e1s productos)</em></span>' +
            '<div class="manual-filas" id="manual-colores"></div>' +
            '<button class="btn btn--ghost" type="button" id="manual-color-agregar"' +
              (Store.getConfig().colores.length ? '' : ' disabled title="No hay colores en stock (Configuraci\u00f3n)"') +
              '>+ Agregar color</button>' +
          '</div>' +
          '<div class="form__row">' +
            '<label class="field">' +
              '<span class="field__label">Cantidad</span>' +
              '<input class="field__input" type="number" id="f-manual-cantidad" min="1" step="1" value="1" inputmode="numeric" />' +
            '</label>' +
            '<label class="field">' +
              '<span class="field__label">Precio unitario ($)</span>' +
              '<input class="field__input" type="number" id="f-manual-precio" min="0" step="0.01" placeholder="0.00" inputmode="decimal" />' +
            '</label>' +
          '</div>' +
          '<p class="form__error" id="manual-error" hidden></p>' +
          '<div class="form__footer">' +
            '<div class="price-preview">' +
              '<span class="price-preview__label">Importe</span>' +
              '<span class="price-preview__value" id="manual-importe">$0.00</span>' +
            '</div>' +
            '<button class="btn btn--primary" type="submit">' + etiquetaGuardar() + '</button>' +
          '</div>' +
        '</form>' +
      '</section>';
  }

  // Formulario del Charm con cinta: la medida de la cinta, el texto, los menús «todas» (base y tapa), una
  // fila por letra, número o símbolo, y la lista de charms sueltos.
  function charmTemplate() {
    var config = Store.getConfig();
    var sinColores = config.colores.length === 0;
    var options = colorOptions(config.colores);
    var dis = sinColores ? ' disabled' : '';

    return '' +
      '<section class="panel">' +
        '<button class="btn btn--ghost btn--back" type="button" data-action="back">← Volver al menú</button>' +
        avisoLinea() +
        '<h3 class="panel__title">Charm con cinta</h3>' +
        (sinColores
          ? '<p class="alert alert--warn">No hay colores en stock. Agrégalos en <b>⚙️ Configuración</b> (arriba a la derecha) para poder cotizar.</p>'
          : '') +
        '<form class="form" id="form-charm" novalidate>' +
          '<div class="field">' +
            '<label class="field__label" for="f-charm-medida">Medida de la cinta</label>' +
            '<select class="field__input" id="f-charm-medida"' + dis + '>' +
              window.Charm.MEDIDAS.map(function (m) {
                return '<option value="' + m.id + '"' + (m.id === charmMedida ? ' selected' : '') + '>' +
                  m.nombre + ' \u00b7 ' + Utils.formatMoney(window.Charm.precioDe(config, m.id).total) + '</option>';
              }).join('') +
            '</select>' +
          '</div>' +
          '<div class="field">' +
            '<label class="field__label" for="f-charm-texto">Nombre o texto <em class="field__opt">(letras, números, símbolos y emojis; los espacios no cuentan)</em></label>' +
            '<div class="field__row">' +
              '<input class="field__input" type="text" id="f-charm-texto" maxlength="80" placeholder="Ej. Alejandro Perez #11" autocomplete="off"' + dis + ' />' +
              // Sólo en la PC: en el celular el teclado ya trae sus emojis (ver .emoji-btn en el CSS).
              '<button class="btn btn--ghost emoji-btn" type="button" id="charm-emoji" title="Insertar un emoji" aria-label="Insertar un emoji"' + dis + '>😀</button>' +
            '</div>' +
          '</div>' +
          '<div class="form__row">' +
            '<div class="field">' +
              '<span class="field__label">Base · Color de todas</span>' +
              '<div class="field__row">' +
                '<select class="field__input" id="f-charm-base"' + dis + '>' + options + '</select>' +
                '<span class="swatch" id="swatch-charm-base"></span>' +
              '</div>' +
            '</div>' +
            '<div class="field">' +
              '<span class="field__label">Tapa · Color de todas</span>' +
              '<div class="field__row">' +
                '<select class="field__input" id="f-charm-tapa"' + dis + '>' + options + '</select>' +
                '<span class="swatch" id="swatch-charm-tapa"></span>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="field">' +
            '<span class="field__label">Pieza por pieza <em class="field__opt">(base y tapa de cada una)</em></span>' +
            '<div class="teclas" id="charm-piezas"></div>' +
            '<span class="field__opt" id="charm-cuenta"></span>' +
          '</div>' +
          '<div class="field">' +
            '<span class="field__label">Charms <em class="field__opt">(opcional, todos los que quieras)</em></span>' +
            '<div class="manual-filas" id="charm-lista"></div>' +
            '<button class="btn btn--ghost" type="button" id="charm-agregar">+ Agregar charm</button>' +
          '</div>' +
          '<p class="form__error" id="charm-error" hidden></p>' +
          '<div class="form__footer">' +
            '<div class="price-preview">' +
              '<span class="price-preview__label">Precio</span>' +
              '<span class="price-preview__value" id="charm-precio">$0.00</span>' +
              '<span class="price-preview__nota" id="charm-nota"></span>' +
            '</div>' +
            '<button class="btn btn--primary" type="submit"' + dis + '>' + etiquetaGuardar() + '</button>' +
          '</div>' +
        '</form>' +
      '</section>';
  }

  function cartTemplate() {
    return '' +
      '<section class="panel">' +
        '<div class="cart__head">' +
          '<h3 class="panel__title">' + (Cart.getEdicion() ? 'Cotización en edición' : 'Cotización') + '</h3>' +
          '<div class="cart__actions">' +
            '<button class="btn btn--ghost" type="button" id="cart-detail">Siguiente →</button>' +
            (Cart.getEdicion() ? '' : '<button class="btn btn--ghost" type="button" id="cart-clear">Limpiar</button>') +
          '</div>' +
        '</div>' +
        '<div id="cart-body"></div>' +
      '</section>';
  }

  /* ---------------------------- Render ---------------------------- */

  // sub: null = menú de productos · 'llaveros' / 'clicers' = formulario del
  // producto. Se llama desde App en cada navegación (hash) y también internamente.
  function render(container, sub) {
    if (container) rootEl = container;
    // Un selector de emojis que haya quedado abierto no sigue a otra pantalla.
    if (window.EmojiPicker) window.EmojiPicker.cerrar();
    if (sub !== undefined) {
      currentSub = (sub === 'llaveros' || sub === 'logo' || sub === 'marco' || sub === 'clicers' || sub === 'charms' || sub === 'manual') ? sub : null;
    }

    // La línea en edición sólo vale en SU formulario: si se sale (al menú, a otro
    // producto), se olvida.
    var enEdicion = Cart.getLineaEnEdicion();
    if (enEdicion && enEdicion.sub !== currentSub) Cart.setLineaEnEdicion(null);

    var formulario = currentSub === 'llaveros' ? formTemplate()
      : currentSub === 'logo' ? logoTemplate()
      : currentSub === 'marco' ? marcoTemplate()
      : currentSub === 'clicers' ? clicerTemplate()
      : currentSub === 'charms' ? charmTemplate()
      : currentSub === 'manual' ? manualTemplate()
      : listTemplate();

    rootEl.innerHTML =
      '<div class="page">' +
        pageHead() +
        formulario +
        cartTemplate() +
      '</div>';

    bind(rootEl);
    renderCart();

    var previo = datosEnEdicion();   // la línea que se edita, hecha datos de formulario

    if (currentSub === 'llaveros') {
      if (previo) {
        rootEl.querySelector('#f-nombre').value = previo.nombre;
        rootEl.querySelector('#f-apellido').value = previo.apellido;
        if (previo.base) rootEl.querySelector('#f-color-base').value = previo.base;
        if (previo.colorNombre) rootEl.querySelector('#f-color-nombre').value = previo.colorNombre;
        cargarCantidadPrecio('llavero', previo, precioLlaveroConfig());
        avisarColoresFaltantes(previo);
      }
      updateSwatches();
      updatePricePreview();
    }

    if (currentSub === 'logo') {
      logoImagen = '';
      if (previo) {
        rootEl.querySelector('#f-logo-titulo').value = previo.titulo;
        rootEl.querySelector('#f-logo-detalle').value = previo.detalle;
        logoImagen = previo.imagen;
        cargarCantidadPrecio('logo', previo, Store.getConfig().precios.logo);
      }
      pintarLogoVista();
      updateLogoImporte();
    }

    if (currentSub === 'marco') {
      if (previo) {
        rootEl.querySelector('#f-marco-nombre').value = previo.nombre;
        rootEl.querySelector('#f-marco-fuente').value = previo.fuente;
        if (previo.pieza) rootEl.querySelector('#f-marco-pieza').value = previo.pieza;
        if (previo.marco) rootEl.querySelector('#f-marco-color').value = previo.marco;
        avisarColoresFaltantes(previo);
      } else {
        // sin elegir nada, la pieza y el marco no deben ser del mismo color
        var sel = rootEl.querySelector('#f-marco-color');
        if (sel && sel.options.length > 1) sel.selectedIndex = 1;
      }
      pintarMarcoSwatches();
      pintarMarcoVista();
    }

    if (currentSub === 'charms') {
      limpiarPiezasCharm();        // formulario recién montado: todo con lo de «todas»
      charmLista = [];
      charmMedida = window.Charm.MEDIDA_POR_DEFECTO;
      if (previo) {
        charmMedida = previo.medida;
        rootEl.querySelector('#f-charm-medida').value = previo.medida;
        rootEl.querySelector('#f-charm-texto').value = previo.texto;
        if (previo.base[0]) rootEl.querySelector('#f-charm-base').value = previo.base[0];
        if (previo.tapa[0]) rootEl.querySelector('#f-charm-tapa').value = previo.tapa[0];
        charmBase = previo.base.slice();
        charmTapas = previo.tapa.slice();
        charmLista = previo.charms.slice();
        avisarColoresFaltantes(previo);
      }
      updateSwatchesCharm();
      pintarPiezasCharm();
      pintarCharms();
      updateCharmPrecio();
    }

    if (currentSub === 'manual') {
      manualFilas = previo && previo.filas.length ? previo.filas : [{ concepto: '', detalle: '' }];
      manualColores = previo ? previo.colores : [];
      if (previo) {
        rootEl.querySelector('#f-manual-titulo').value = previo.titulo;
        rootEl.querySelector('#f-manual-precio').value = previo.precio;
        rootEl.querySelector('#f-manual-cantidad').value = previo.cantidad;
        avisarColoresFaltantes(previo);
      }
      pintarFilasManual();
      pintarColoresManual();
      updateManualImporte();
    }

    if (currentSub === 'clicers') {
      limpiarPiezasClicer();       // formulario recién montado: todo con lo de «todas»
      if (previo) {
        // El nombre y los menús «todas» (los de la primera letra); lo de cada letra va
        // en las listas, y pintarTeclas() lo respeta por posición.
        rootEl.querySelector('#f-clicer-nombre').value = previo.nombre;
        [['#f-clicer-base', previo.base], ['#f-clicer-acabado', previo.acabado],
          ['#f-clicer-tecla-todas', previo.tecla], ['#f-clicer-letra-todas', previo.letra],
          ['#f-clicer-orilla', previo.orilla]]
          .forEach(function (par) { if (par[1][0]) rootEl.querySelector(par[0]).value = par[1][0]; });
        clicerBase = previo.base.slice();
        clicerAcabados = previo.acabado.slice();
        clicerOrillas = previo.orilla.slice();
        clicerTeclas = previo.tecla.slice();
        clicerLetras = previo.letra.slice();
        avisarColoresFaltantes(previo);
      }
      updateSwatchesClicer();
      pintarTeclas();
      updateClicerPrecio();
    }
  }

  function bind(container) {
    // Tarjetas de producto -> navegan al formulario del producto
    container.querySelectorAll('[data-product]').forEach(function (btn) {
      if (btn.disabled) return;
      btn.addEventListener('click', function () {
        window.App.navigate(btn.getAttribute('data-route'));
      });
    });

    // Salir de la edición de una tarjeta sin guardar
    var cancelar = container.querySelector('[data-action="cancelar-edicion"]');
    if (cancelar) {
      cancelar.addEventListener('click', function () {
        window.Views.cancelarEdicion();
      });
    }

    // Salir de la edición de un producto sin guardar: de vuelta al carrito
    var cancelarLinea = container.querySelector('[data-action="cancelar-linea"]');
    if (cancelarLinea) {
      cancelarLinea.addEventListener('click', function () {
        Cart.setLineaEnEdicion(null);
        window.App.navigate('carrito');
      });
    }

    // Volver al menú principal (la página con los productos)
    var back = container.querySelector('[data-action="back"]');
    if (back) {
      back.addEventListener('click', function () {
        window.App.navigate('productos');
      });
    }

    // Formulario del marco de fotos
    var marcoForm = container.querySelector('#form-marco');
    if (marcoForm) {
      marcoForm.addEventListener('submit', function (e) {
        e.preventDefault();
        addMarcoToCart();
      });
      var redibujar = function () { pintarMarcoSwatches(); pintarMarcoVista(); };
      ['#f-marco-nombre'].forEach(function (s) { container.querySelector(s).addEventListener('input', redibujar); });
      ['#f-marco-fuente', '#f-marco-pieza', '#f-marco-color'].forEach(function (s) {
        container.querySelector(s).addEventListener('change', redibujar);
      });
    }

    // Las dos opciones del llavero (de nombre / de logo)
    container.querySelectorAll('[data-llavero-tab]').forEach(function (tab) {
      tab.addEventListener('click', function () {
        window.App.navigate('productos/' + tab.getAttribute('data-llavero-tab'));
      });
    });

    var logoForm = container.querySelector('#form-logo');
    if (logoForm) {
      logoForm.addEventListener('submit', function (e) {
        e.preventDefault();
        addLogoToCart();
      });
      enlazarCantidadPrecio(container, 'logo', updateLogoImporte);
      container.querySelector('#f-logo-archivo').addEventListener('change', function (e) {
        var archivo = e.target.files && e.target.files[0];
        if (!archivo) return;
        Utils.imagenAData(archivo, 900).then(function (data) {
          logoImagen = data;
          hideFormError('#logo-error');
          pintarLogoVista();
        }, function (error) {
          e.target.value = '';
          showFormError(error.message, '#logo-error');
        });
      });
    }

    // Formulario del producto
    var form = container.querySelector('#form-llaveros');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        addToCart();
      });

      var nombre = container.querySelector('#f-nombre');
      var apellido = container.querySelector('#f-apellido');
      nombre.addEventListener('input', updatePricePreview);
      apellido.addEventListener('input', updatePricePreview);
      enlazarCantidadPrecio(container, 'llavero', updatePricePreview);

      var baseSel = container.querySelector('#f-color-base');
      var nomSel = container.querySelector('#f-color-nombre');
      if (baseSel) baseSel.addEventListener('change', updateSwatches);
      if (nomSel) nomSel.addEventListener('change', updateSwatches);
    }

    // Formulario del charm: el texto, los menús «todas», una fila por pieza y los
    // charms sueltos.
    var charmForm = container.querySelector('#form-charm');
    if (charmForm) {
      charmForm.addEventListener('submit', function (e) {
        e.preventDefault();
        addCharmToCart();
      });
      container.querySelector('#f-charm-medida').addEventListener('change', function (e) {
        charmMedida = e.target.value;
        updateCharmPrecio();
      });
      container.querySelector('#f-charm-texto').addEventListener('input', function () {
        pintarPiezasCharm();
        updateCharmPrecio();
      });
      container.querySelector('#charm-emoji').addEventListener('click', function () {
        window.EmojiPicker.alternar(container.querySelector('#f-charm-texto'), container.querySelector('#charm-emoji'));
      });
      // Los dos menús «todas» valen para el texto entero: al cambiar uno se olvida lo
      // elegido pieza por pieza y todas vuelven a seguirlo.
      ['#f-charm-base', '#f-charm-tapa'].forEach(function (selector) {
        container.querySelector(selector).addEventListener('change', function () {
          limpiarPiezasCharm();
          pintarPiezasCharm();
          updateSwatchesCharm();
        });
      });
      container.querySelector('#charm-piezas').addEventListener('change', function (e) {
        var sel = e.target.closest('select[data-pieza]');
        if (!sel) return;
        listaDeCharm(sel.getAttribute('data-pieza'))[Number(sel.getAttribute('data-letra'))] = sel.value;
        updateSwatchesCharm();
      });
      container.querySelector('#charm-agregar').addEventListener('click', function () {
        leerCharms();
        charmLista.push('');
        pintarCharms();
        var campos = rootEl.querySelectorAll('[data-charm-nombre]');
        if (campos.length) campos[campos.length - 1].focus();
        updateCharmPrecio();
      });
      var listaEl = container.querySelector('#charm-lista');
      listaEl.addEventListener('input', function () { leerCharms(); updateCharmPrecio(); });
      listaEl.addEventListener('click', function (e) {
        var quitar = e.target.closest('[data-charm-quitar]');
        if (!quitar) return;
        leerCharms();
        charmLista.splice(Number(quitar.getAttribute('data-charm-quitar')), 1);
        pintarCharms();
        updateCharmPrecio();
      });
    }

    // Formulario de la cotización manual: filas del desglose, cantidad y precio.
    var manualForm = container.querySelector('#form-manual');
    if (manualForm) {
      manualForm.addEventListener('submit', function (e) {
        e.preventDefault();
        addManualToCart();
      });
      ['#f-manual-cantidad', '#f-manual-precio'].forEach(function (selector) {
        container.querySelector(selector).addEventListener('input', updateManualImporte);
      });
      container.querySelector('#manual-agregar').addEventListener('click', function () {
        leerFilasManual();
        manualFilas.push({ concepto: '', detalle: '' });
        pintarFilasManual();
        var ultima = rootEl.querySelectorAll('[data-manual-concepto]');
        if (ultima.length) ultima[ultima.length - 1].focus();
      });
      // Las filas se repintan al agregar o quitar una: el listener va en el contenedor.
      // La foto de cada concepto: se achica (máx. 900 px) y queda en la fila.
      container.querySelector('#manual-filas').addEventListener('change', function (e) {
        var input = e.target.closest('[data-manual-foto]');
        if (!input) return;
        var archivo = input.files && input.files[0];
        if (!archivo) return;
        var i = Number(input.getAttribute('data-manual-foto'));
        Utils.imagenAData(archivo, 900).then(function (data) {
          leerFilasManual();
          if (manualFilas[i]) manualFilas[i].imagen = data;
          hideFormError('#manual-error');
          pintarFilasManual();
        }, function (error) {
          input.value = '';
          showFormError(error.message, '#manual-error');
        });
      });
      container.querySelector('#manual-filas').addEventListener('click', function (e) {
        var quitarFoto = e.target.closest('[data-manual-foto-quitar]');
        if (quitarFoto) {
          leerFilasManual();
          var k = Number(quitarFoto.getAttribute('data-manual-foto-quitar'));
          if (manualFilas[k]) manualFilas[k].imagen = '';
          pintarFilasManual();
          return;
        }
        var quitar = e.target.closest('[data-manual-quitar]');
        if (!quitar) return;
        leerFilasManual();
        manualFilas.splice(Number(quitar.getAttribute('data-manual-quitar')), 1);
        pintarFilasManual();
      });

      // Los colores usados: igual que el desglose, una fila por color.
      container.querySelector('#manual-color-agregar').addEventListener('click', function () {
        leerColoresManual();
        manualColores.push({ color: (Store.getConfig().colores[0] || {}).id || '', piezas: 1 });
        pintarColoresManual();
      });
      container.querySelector('#manual-colores').addEventListener('click', function (e) {
        var quitar = e.target.closest('[data-color-quitar]');
        if (!quitar) return;
        leerColoresManual();
        manualColores.splice(Number(quitar.getAttribute('data-color-quitar')), 1);
        pintarColoresManual();
      });
    }

    // Formulario del clicker: los menús «todas» (base con su acabado, tecla y
    // letra) y una fila por letra del nombre.
    var clicerForm = container.querySelector('#form-clicer');
    if (clicerForm) {
      clicerForm.addEventListener('submit', function (e) {
        e.preventDefault();
        addClicerToCart();
      });

      var nombreClicer = container.querySelector('#f-clicer-nombre');
      var botonEmoji = container.querySelector('#clicer-emoji');
      if (nombreClicer && botonEmoji) {
        botonEmoji.addEventListener('click', function () {
          window.EmojiPicker.alternar(nombreClicer, botonEmoji);
        });
      }
      if (nombreClicer) {
        nombreClicer.addEventListener('input', function () {
          pintarTeclas();
          updateClicerPrecio();
        });
      }

      // Los cuatro menús «todas» valen para el nombre entero: al cambiar uno se
      // olvida lo elegido letra por letra y todas las letras vuelven a seguirlo.
      ['#f-clicer-base', '#f-clicer-acabado', '#f-clicer-orilla', '#f-clicer-tecla-todas', '#f-clicer-letra-todas']
        .forEach(function (selector) {
          var sel = container.querySelector(selector);
          if (!sel) return;
          sel.addEventListener('change', function () {
            limpiarPiezasClicer();
            pintarTeclas();
            updateSwatchesClicer();
          });
        });

      // Los menús de cada letra salen y entran con cada letra del nombre: el
      // listener va en el contenedor y se reengancha solo.
      var letrasEl = container.querySelector('#clicer-teclas');
      if (letrasEl) {
        letrasEl.addEventListener('change', function (e) {
          var sel = e.target.closest('select[data-pieza]');
          if (!sel) return;
          var i = Number(sel.getAttribute('data-letra'));
          listaDeClicer(sel.getAttribute('data-pieza'))[i] = sel.value;
          updateSwatchesClicer();
        });
      }
    }

    // Vaciar el carrito (es compartido: afecta a todos los productos)
    var clear = container.querySelector('#cart-clear');
    if (clear) {
      clear.addEventListener('click', function () {
        if (!Cart.getCount()) return;
        Cart.clear();
        window.App.toast('Cotización vaciada');
      });
    }

    // Abrir el desglose de la cotización (#/carrito): ahí se capturan los datos
    // del cliente y se exporta el PDF.
    var detail = container.querySelector('#cart-detail');
    if (detail) {
      detail.addEventListener('click', function () {
        window.App.navigate('carrito');
      });
    }
  }

  /* ---------------------------- Lógica ---------------------------- */

  function findColor(colores, id) {
    for (var i = 0; i < colores.length; i++) {
      if (colores[i].id === id) return colores[i];
    }
    return null;
  }

  function updatePricePreview() {
    if (!rootEl) return;
    var apellido = rootEl.querySelector('#f-apellido');
    var valueEl = rootEl.querySelector('#price-value');
    if (!apellido || !valueEl) return;

    var precio = precioLlaveroConfig();
    precioPorDefecto('llavero', precio);
    valueEl.textContent = Utils.formatMoney(importeLlavero('llavero', precio));
  }

  // El precio de Configuración del llavero de nombre: con o sin apellido.
  function precioLlaveroConfig() {
    var precios = Store.getConfig().precios;
    var apellido = rootEl && rootEl.querySelector('#f-apellido');
    return apellido && Utils.normalize(apellido.value) ? precios.nombreApellido : precios.nombre;
  }

  function updateLogoImporte() {
    var el = rootEl && rootEl.querySelector('#logo-precio');
    if (el) el.textContent = Utils.formatMoney(importeLlavero('logo', Store.getConfig().precios.logo));
  }

  function updateSwatches() {
    if (!rootEl) return;
    var colores = Store.getConfig().colores;

    var baseSel = rootEl.querySelector('#f-color-base');
    var baseSw = rootEl.querySelector('#swatch-base');
    if (baseSel && baseSw) {
      var base = findColor(colores, baseSel.value);
      baseSw.style.background = base ? base.hex : '';
    }

    var nomSel = rootEl.querySelector('#f-color-nombre');
    var nomSw = rootEl.querySelector('#swatch-nombre');
    if (nomSel && nomSw) {
      var nom = findColor(colores, nomSel.value);
      nomSw.style.background = nom ? nom.hex : '';
    }
  }

  // Muestra/oculta el aviso de error de un formulario de producto. Sin selector
  // usa el del llavero; el clicer pasa '#clicer-error'.
  function showFormError(msg, selector) {
    if (!rootEl) return;
    var el = rootEl.querySelector(selector || '#form-error');
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
  }

  function hideFormError(selector) {
    if (!rootEl) return;
    var el = rootEl.querySelector(selector || '#form-error');
    if (!el) return;
    el.textContent = '';
    el.hidden = true;
  }

  // Agrega el llavero al carrito compartido (window.Cart).
  function addToCart() {
    if (!rootEl) return;
    var config = Store.getConfig();
    var nombre = Utils.normalize(rootEl.querySelector('#f-nombre').value);
    var apellido = Utils.normalize(rootEl.querySelector('#f-apellido').value);
    var baseSel = rootEl.querySelector('#f-color-base');
    var nomSel = rootEl.querySelector('#f-color-nombre');

    if (!nombre) {
      showFormError('Escribe al menos el nombre.');
      return;
    }

    var base = findColor(config.colores, baseSel && baseSel.value);
    var colorNombre = findColor(config.colores, nomSel && nomSel.value);
    if (!base || !colorNombre) {
      showFormError('Selecciona el color de base y el color del nombre.');
      return;
    }

    var cp = leerCantidadPrecio('llavero', apellido ? config.precios.nombreApellido : config.precios.nombre);
    if (cp.error) { showFormError(cp.error); return; }

    var llavero = {
      tipo: 'Llavero de Nombre',
      titulo: nombre + (apellido ? ' ' + apellido : ''),
      detalles: [
        { label: 'Base', nombre: base.nombre, hex: base.hex },
        { label: 'Nombre', nombre: colorNombre.nombre, hex: colorNombre.hex }
      ],
      precio: cp.precio,
      cantidad: cp.cantidad
    };
    if (guardarLinea(llavero)) return;
    Cart.add(llavero);

    hideFormError();
    rootEl.querySelector('#f-nombre').value = '';
    rootEl.querySelector('#f-apellido').value = '';
    rootEl.querySelector('#f-llavero-cantidad').value = '1';
    precioPorDefecto('llavero', config.precios.nombre, true);
    rootEl.querySelector('#f-nombre').focus();

    updatePricePreview();
    window.App.toast('Agregado a la cotización', 'success');
  }

  /* ------------------------- Charm con cinta ------------------------- */

  function listaDeCharm(pieza) { return pieza === 'base' ? charmBase : charmTapas; }

  function limpiarPiezasCharm() {
    charmBase = [];
    charmTapas = [];
  }

  // Lo que dicen los dos menús «todas»: el punto de partida de cada pieza.
  function todasCharm(config) {
    var primero = (config.colores[0] || {}).id || '';
    return { base: valorDe('#f-charm-base') || primero, tapa: valorDe('#f-charm-tapa') || primero };
  }

  // Reparte el texto en filas: una por letra, número o símbolo, con la base y la tapa
  // que le tocaron. Se vuelve a llamar con cada tecla, y cada pieza conserva lo que
  // ya tenía elegido.
  function pintarPiezasCharm() {
    if (!rootEl) return;
    var cont = rootEl.querySelector('#charm-piezas');
    if (!cont) return;

    var config = Store.getConfig();
    var res = window.Charm.piezasDe(valorDe('#f-charm-texto'));
    var cuenta = rootEl.querySelector('#charm-cuenta');

    if (!res.ok) {
      limpiarPiezasCharm();
      cont.innerHTML = '<p class="empty">' + Utils.escapeHtml(res.error) + '</p>';
      if (cuenta) cuenta.textContent = '';
      return;
    }

    var todas = todasCharm(config);
    charmBase = window.Charm.alinear(res.piezas.length, charmBase, todas.base);
    charmTapas = window.Charm.alinear(res.piezas.length, charmTapas, todas.tapa);

    var options = colorOptions(config.colores);
    var dis = config.colores.length ? '' : ' disabled';
    cont.innerHTML = res.piezas.map(function (pieza, i) {
      return '' +
        '<div class="tecla tecla--bicolor">' +
          '<span class="tecla__letra">' + Utils.escapeHtml(pieza) + '</span>' +
          piezaTemplate('base', 'Base', i, pieza, options, dis, true) +
          piezaTemplate('tapa', 'Tapa', i, pieza, options, dis, true) +
        '</div>';
    }).join('');

    res.piezas.forEach(function (_, i) {
      ['base', 'tapa'].forEach(function (pieza) {
        var sel = cont.querySelector('[data-pieza="' + pieza + '"][data-letra="' + i + '"]');
        if (sel) sel.value = listaDeCharm(pieza)[i];
      });
    });

    if (cuenta) {
      cuenta.textContent = res.piezas.length + (res.piezas.length === 1 ? ' pieza' : ' piezas') +
        ' (base y tapa de cada una)';
    }
    updateSwatchesCharm();
  }

  // Muestras de color: las de los menús «todas» y las dos de cada pieza.
  function updateSwatchesCharm() {
    if (!rootEl) return;
    var colores = Store.getConfig().colores;
    pintarSwatch(rootEl.querySelector('#swatch-charm-base'), hexDe(colores, valorDe('#f-charm-base')));
    pintarSwatch(rootEl.querySelector('#swatch-charm-tapa'), hexDe(colores, valorDe('#f-charm-tapa')));

    var cont = rootEl.querySelector('#charm-piezas');
    if (!cont) return;
    cont.querySelectorAll('[data-muestra]').forEach(function (sw) {
      var pieza = sw.getAttribute('data-muestra');
      var i = Number(sw.getAttribute('data-letra'));
      var sel = cont.querySelector('[data-pieza="' + pieza + '"][data-letra="' + i + '"]');
      pintarSwatch(sw, hexDe(colores, (sel && sel.value) || listaDeCharm(pieza)[i]));
    });
  }

  // Los charms sueltos: una fila con su nombre, que se puede quitar.
  function leerCharms() {
    if (!rootEl) return;
    charmLista = [];
    rootEl.querySelectorAll('[data-charm-nombre]').forEach(function (campo) {
      charmLista.push(campo.value);
    });
  }

  function pintarCharms() {
    var cont = rootEl && rootEl.querySelector('#charm-lista');
    if (!cont) return;
    if (!charmLista.length) {
      cont.innerHTML = '<p class="empty">Sin charms sueltos.</p>';
      return;
    }
    cont.innerHTML = charmLista.map(function (nombre, i) {
      return '' +
        '<div class="manual-fila manual-fila--charm">' +
          '<input class="field__input" type="text" data-charm-nombre maxlength="' + window.Charm.CHARM_MAX + '" ' +
            'placeholder="Ej. pelota de volly" aria-label="Charm ' + (i + 1) + '" ' +
            'value="' + Utils.escapeHtml(nombre) + '" autocomplete="off" />' +
          '<button class="icon-btn" type="button" data-charm-quitar="' + i + '" title="Quitar charm">\u2715</button>' +
        '</div>';
    }).join('');
  }

  // Los charms sueltos con nombre (las filas vacías no cuentan).
  function charmsEscritos() {
    leerCharms();
    return charmLista.map(function (n) { return Utils.normalize(n); }).filter(Boolean);
  }

  // Precio: fijo, lleve las piezas y los charms que lleve.
  function updateCharmPrecio() {
    if (!rootEl) return;
    var valor = rootEl.querySelector('#charm-precio');
    var nota = rootEl.querySelector('#charm-nota');
    if (!valor) return;
    valor.textContent = Utils.formatMoney(window.Charm.precioDe(Store.getConfig(), charmMedida).total);
    if (nota) nota.textContent = 'cinta de ' + window.Charm.buscarMedida(charmMedida).nombre + ' \u00b7 precio fijo';
  }

  // Agrega el charm al carrito compartido, con el desglose de CADA pieza (su base y su
  // tapa) y los charms sueltos.
  function addCharmToCart() {
    if (!rootEl) return;
    var config = Store.getConfig();
    var res = window.Charm.piezasDe(valorDe('#f-charm-texto'));
    if (!res.ok) {
      showFormError(res.error, '#charm-error');
      return;
    }

    var piezas = [];
    for (var i = 0; i < res.piezas.length; i++) {
      var selBase = rootEl.querySelector('[data-pieza="base"][data-letra="' + i + '"]');
      var selTapa = rootEl.querySelector('[data-pieza="tapa"][data-letra="' + i + '"]');
      var base = findColor(config.colores, (selBase && selBase.value) || charmBase[i]);
      var tapa = findColor(config.colores, (selTapa && selTapa.value) || charmTapas[i]);
      if (!base || !tapa) {
        showFormError('Elige el color de la base y de la tapa de cada pieza.', '#charm-error');
        return;
      }
      piezas.push({ caracter: res.piezas[i], base: base, tapa: tapa });
    }

    var charms = charmsEscritos();
    var item = {
      tipo: window.PO.TIPO_CHARM,
      titulo: res.texto,
      detalles: window.Charm.detallesDe(piezas, charms, charmMedida),
      precio: window.Charm.precioDe(config, charmMedida).total
    };
    if (guardarLinea(item)) return;
    Cart.add(item);

    hideFormError('#charm-error');
    var campo = rootEl.querySelector('#f-charm-texto');
    campo.value = '';
    limpiarPiezasCharm();
    charmLista = [];
    pintarPiezasCharm();
    pintarCharms();
    updateCharmPrecio();
    campo.focus();
    window.App.toast('Agregado a la cotización', 'success');
  }

  /* ------------------------- Cotización manual ------------------------- */

  // Lee lo escrito en las filas del desglose y lo guarda en manualFilas.
  function leerFilasManual() {
    if (!rootEl) return;
    var antes = manualFilas;
    manualFilas = [];
    rootEl.querySelectorAll('#manual-filas .manual-fila').forEach(function (fila, i) {
      manualFilas.push({
        concepto: fila.querySelector('[data-manual-concepto]').value,
        detalle: fila.querySelector('[data-manual-detalle]').value,
        imagen: (antes[i] && antes[i].imagen) || ''
      });
    });
  }

  function pintarFilasManual() {
    var cont = rootEl && rootEl.querySelector('#manual-filas');
    if (!cont) return;
    if (!manualFilas.length) {
      cont.innerHTML = '<p class="empty">Sin desglose: en el PDF sólo saldrá el título.</p>';
      return;
    }
    cont.innerHTML = manualFilas.map(function (f, i) {
      return '' +
        '<div class="manual-fila">' +
          '<input class="field__input" type="text" data-manual-concepto maxlength="60" ' +
            'placeholder="Concepto (Ej. Diseño)" aria-label="Concepto ' + (i + 1) + '" ' +
            'value="' + Utils.escapeHtml(f.concepto) + '" autocomplete="off" />' +
          '<input class="field__input" type="text" data-manual-detalle maxlength="120" ' +
            'placeholder="Detalle (Ej. logo a dos colores)" aria-label="Detalle ' + (i + 1) + '" ' +
            'value="' + Utils.escapeHtml(f.detalle) + '" autocomplete="off" />' +
          '<button class="icon-btn" type="button" data-manual-quitar="' + i + '" title="Quitar concepto">✕</button>' +
          '<div class="manual-fila__foto">' +
            (f.imagen
              ? '<img class="manual-fila__vista" src="' + Utils.escapeHtml(f.imagen) + '" alt="Foto del concepto ' + (i + 1) + '" />' +
                '<button class="btn btn--ghost btn--sm" type="button" data-manual-foto-quitar="' + i + '">Quitar foto</button>'
              : '') +
            '<label class="btn btn--ghost btn--sm manual-fila__subir">' +
              (f.imagen ? 'Cambiar foto' : '📷 Agregar foto') +
              '<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-manual-foto="' + i + '" hidden />' +
            '</label>' +
          '</div>' +
        '</div>';
    }).join('');
  }

  function leerColoresManual() {
    if (!rootEl) return;
    manualColores = [];
    rootEl.querySelectorAll('#manual-colores .manual-fila').forEach(function (fila) {
      manualColores.push({
        color: fila.querySelector('[data-color-id]').value,
        piezas: fila.querySelector('[data-color-piezas]').value
      });
    });
  }

  function pintarColoresManual() {
    var cont = rootEl && rootEl.querySelector('#manual-colores');
    if (!cont) return;
    if (!manualColores.length) {
      cont.innerHTML = '<p class="empty">Sin colores anotados: no cuenta en las estad\u00edsticas de colores.</p>';
      return;
    }
    var options = colorOptions(Store.getConfig().colores);
    cont.innerHTML = manualColores.map(function (f, i) {
      return '' +
        '<div class="manual-fila manual-fila--color">' +
          '<span class="field__row">' +
            '<select class="field__input" data-color-id aria-label="Color usado ' + (i + 1) + '">' + options + '</select>' +
            '<span class="swatch" data-color-muestra></span>' +
          '</span>' +
          '<input class="field__input" type="number" data-color-piezas min="1" step="1" inputmode="numeric" ' +
            'aria-label="Piezas de este color" title="Piezas de este color (por unidad)" value="' + Utils.escapeHtml(f.piezas) + '" />' +
          '<button class="icon-btn" type="button" data-color-quitar="' + i + '" title="Quitar color">\u2715</button>' +
        '</div>';
    }).join('');
    cont.querySelectorAll('.manual-fila').forEach(function (fila, i) {
      var sel = fila.querySelector('[data-color-id]');
      sel.value = manualColores[i].color;
      var pintar = function () {
        var c = findColor(Store.getConfig().colores, sel.value);
        fila.querySelector('[data-color-muestra]').style.background = c ? c.hex : '';
      };
      sel.addEventListener('change', pintar);
      pintar();
    });
  }

  function updateManualImporte() {
    var el = rootEl && rootEl.querySelector('#manual-importe');
    if (!el) return;
    var cantidad = Math.floor(Utils.parseNumber(valorDe('#f-manual-cantidad'), 1));
    var precio = Math.max(0, Utils.parseNumber(valorDe('#f-manual-precio'), 0));
    el.textContent = Utils.formatMoney(precio * (cantidad > 0 ? cantidad : 1));
  }

  // Agrega la cotización manual al carrito compartido. El desglose va en los
  // detalles (concepto → label, detalle → nombre, sin color): el PDF, el carrito
  // y la tarjeta lo muestran como a los demás productos.
  function addManualToCart() {
    if (!rootEl) return;
    var titulo = Utils.normalize(valorDe('#f-manual-titulo'));
    var precioTexto = Utils.normalize(valorDe('#f-manual-precio'));
    var precio = Utils.parseNumber(precioTexto, NaN);

    if (!titulo) {
      showFormError('Escribe qué se vende.', '#manual-error');
      return;
    }
    if (!isFinite(precio) || precio < 0) {
      showFormError('Escribe el precio unitario (puede ser $0.00).', '#manual-error');
      return;
    }

    leerFilasManual();
    var sinConcepto = manualFilas.some(function (f) { return f.imagen && !Utils.normalize(f.concepto); });
    if (sinConcepto) {
      showFormError('Escribe el concepto de cada foto (Ej. Decoración arbolito).', '#manual-error');
      return;
    }
    var detalles = manualFilas.map(function (f) {
      var d = { label: Utils.normalize(f.concepto), nombre: Utils.normalize(f.detalle), hex: '' };
      if (f.imagen) d.imagen = f.imagen;
      return d;
    }).filter(function (d) { return d.label || d.nombre; });

    // Los colores usados van como detalles «Color usado» con su color: las
    // estad\u00edsticas los leen de ah\u00ed (ver PO.coloresUsados).
    leerColoresManual();
    manualColores.forEach(function (f) {
      var color = findColor(Store.getConfig().colores, f.color);
      if (!color) return;
      var piezas = Math.max(1, Math.floor(Utils.parseNumber(f.piezas, 1)));
      detalles.push({ label: window.PO.rotuloColorUsado(piezas), nombre: color.nombre, hex: color.hex });
    });

    var manual = {
      tipo: window.PO.TIPO_MANUAL,
      titulo: titulo,
      detalles: detalles,
      precio: precio,
      cantidad: valorDe('#f-manual-cantidad')
    };
    if (guardarLinea(manual)) return;
    Cart.add(manual);

    hideFormError('#manual-error');
    rootEl.querySelector('#f-manual-titulo').value = '';
    rootEl.querySelector('#f-manual-precio').value = '';
    rootEl.querySelector('#f-manual-cantidad').value = '1';
    manualFilas = [{ concepto: '', detalle: '' }];
    manualColores = [];
    pintarFilasManual();
    pintarColoresManual();
    updateManualImporte();
    rootEl.querySelector('#f-manual-titulo').focus();
    window.App.toast('Agregado a la cotización', 'success');
  }

  /* ------------------------- Clicker de Nombre ------------------------- */

  // Lo que dicen los cuatro menús «todas»: el punto de partida de cada letra y
  // lo que toma una letra nueva. Con eso el nombre entero queda igual de una vez.
  // Los colores de la orilla, con «Sin orilla» al principio.
  function opcionesOrilla(options) {
    return '<option value="' + SIN_ORILLA + '">Sin orilla</option>' + options;
  }

  function todasLasPiezas(config) {
    var primero = (config.colores[0] || {}).id || '';
    return {
      base: valorDe('#f-clicer-base') || primero,
      acabado: valorDe('#f-clicer-acabado') || (Clicer.ACABADOS[0] || {}).id || '',
      orilla: valorDe('#f-clicer-orilla') || SIN_ORILLA,
      tecla: valorDe('#f-clicer-tecla-todas') || primero,
      letra: valorDe('#f-clicer-letra-todas') || primero
    };
  }

  // El valor de un control del formulario ('' si no está en pantalla).
  function valorDe(selector) {
    var el = rootEl && rootEl.querySelector(selector);
    return el ? el.value : '';
  }

  // Un menú de una pieza de una letra, con su rótulo y (si es un color) su
  // muestra. Los data-pieza / data-letra dicen a quién pertenece, así el cambio
  // se puede leer desde el contenedor. `aria` (opcional) reemplaza al rótulo
  // que anuncia el lector de pantalla.
  function piezaTemplate(pieza, rotulo, i, letra, opciones, dis, conMuestra, aria) {
    return '' +
      '<label class="tecla__campo">' +
        '<span class="tecla__rotulo">' + Utils.escapeHtml(rotulo) + '</span>' +
        '<span class="field__row">' +
          '<select class="field__input" data-pieza="' + pieza + '" data-letra="' + i + '" ' +
            'aria-label="' + Utils.escapeHtml(aria || (rotulo + ' de la ' + letra)) + '"' + dis + '>' +
            opciones +
          '</select>' +
          (conMuestra
            ? '<span class="swatch swatch--sm" data-muestra="' + pieza + '" data-letra="' + i + '"></span>'
            : '') +
        '</span>' +
      '</label>';
  }

  // Reparte el nombre en filas: una por letra (o emoji), con la base (color y
  // acabado), la tecla y la letra que le tocaron.
  // Se vuelve a llamar con cada letra que se escribe, así que cada letra conserva
  // lo que ya tenía elegido.
  function pintarTeclas() {
    if (!rootEl) return;
    var cont = rootEl.querySelector('#clicer-teclas');
    if (!cont) return;

    var config = Store.getConfig();
    var campo = rootEl.querySelector('#f-clicer-nombre');
    var res = Clicer.letrasDe(campo ? campo.value : '');
    var cuenta = rootEl.querySelector('#clicer-cuenta');

    if (!res.ok) {
      limpiarPiezasClicer();
      cont.innerHTML = '<p class="empty">' + Utils.escapeHtml(res.error) + '</p>';
      if (cuenta) cuenta.textContent = '';
      return;
    }

    // Lo elegido se conserva por posición; lo que falta toma lo de «todas».
    var todas = todasLasPiezas(config);
    var cuantas = res.letras.length;
    clicerBase = Clicer.alinear(cuantas, clicerBase, todas.base);
    clicerAcabados = Clicer.alinear(cuantas, clicerAcabados, todas.acabado);
    clicerOrillas = Clicer.alinear(cuantas, clicerOrillas, todas.orilla);
    clicerTeclas = Clicer.alinear(cuantas, clicerTeclas, todas.tecla);
    clicerLetras = Clicer.alinear(cuantas, clicerLetras, todas.letra);

    var options = colorOptions(config.colores);
    var opcionesAcabado = Clicer.acabados().map(function (a) {
      return '<option value="' + Utils.escapeHtml(a.id) + '">' + Utils.escapeHtml(a.nombre) + '</option>';
    }).join('');
    var dis = config.colores.length ? '' : ' disabled';

    cont.innerHTML = res.letras.map(function (letra, i) {
      return '' +
        '<div class="tecla">' +
          '<span class="tecla__letra">' + Utils.escapeHtml(letra) + '</span>' +
          piezaTemplate('base', 'Base', i, letra, options, dis, true) +
          piezaTemplate('acabado', 'Acabado', i, letra, opcionesAcabado, dis, false) +
          piezaTemplate('orilla', 'Orilla', i, letra, opcionesOrilla(options), dis, true) +
          piezaTemplate('tecla', 'Tecla', i, letra, options, dis, true) +
          piezaTemplate('letra', 'Letra', i, letra, options, dis, true) +
        '</div>';
    }).join('');

    // Cada menú queda en lo que le toca (lo elegido para esa letra o lo de «todas»).
    res.letras.forEach(function (_, i) {
      PIEZAS_CLICER.forEach(function (pieza) {
        var sel = cont.querySelector('[data-pieza="' + pieza + '"][data-letra="' + i + '"]');
        if (sel) sel.value = listaDeClicer(pieza)[i];
      });
    });

    if (cuenta) {
      var teclas = res.letras.length;
      cuenta.textContent = teclas + (teclas === 1 ? ' tecla' : ' teclas') +
        ' · ' + (teclas * 3) + ' piezas (base, tecla y letra por letra)';
    }

    updateSwatchesClicer();
  }

  // Muestras de color: las de los menús «todas» y las tres de cada letra.
  function updateSwatchesClicer() {
    if (!rootEl) return;
    var colores = Store.getConfig().colores;

    pintarSwatch(rootEl.querySelector('#swatch-clicer-base'), hexDe(colores, valorDe('#f-clicer-base')));
    pintarSwatch(rootEl.querySelector('#swatch-clicer-tecla'), hexDe(colores, valorDe('#f-clicer-tecla-todas')));
    pintarSwatch(rootEl.querySelector('#swatch-clicer-letra'), hexDe(colores, valorDe('#f-clicer-letra-todas')));
    pintarSwatch(rootEl.querySelector('#swatch-clicer-orilla'), hexDe(colores, valorDe('#f-clicer-orilla')));

    var cont = rootEl.querySelector('#clicer-teclas');
    if (!cont) return;
    cont.querySelectorAll('[data-muestra]').forEach(function (sw) {
      var pieza = sw.getAttribute('data-muestra');
      var i = Number(sw.getAttribute('data-letra'));
      var sel = cont.querySelector('[data-pieza="' + pieza + '"][data-letra="' + i + '"]');
      pintarSwatch(sw, hexDe(colores, (sel && sel.value) || listaDeClicer(pieza)[i]));
    });
    pintarVistaClicer();
  }

  // La imagen del clicker con lo que hay elegido ahora: una tecla por letra.
  function pintarVistaClicer() {
    if (!rootEl) return;
    var cont = rootEl.querySelector('#clicer-vista');
    if (!cont) return;
    var campo = rootEl.querySelector('#f-clicer-nombre');
    var res = Clicer.letrasDe(campo ? campo.value : '');
    if (!res.ok) { cont.innerHTML = ''; return; }
    var colores = Store.getConfig().colores;
    var lista = rootEl.querySelector('#clicer-teclas');
    var elegido = function (pieza, i) {
      var sel = lista && lista.querySelector('[data-pieza="' + pieza + '"][data-letra="' + i + '"]');
      return findColor(colores, (sel && sel.value) || listaDeClicer(pieza)[i]);
    };
    cont.innerHTML = Clicer.vistaHtml(res.letras.map(function (caracter, i) {
      var selA = lista && lista.querySelector('[data-pieza="acabado"][data-letra="' + i + '"]');
      var acabado = (selA && selA.value) || listaDeClicer('acabado')[i] || '';
      return { caracter: caracter, base: elegido('base', i), tecla: elegido('tecla', i), letra: elegido('letra', i),
        orilla: elegido('orilla', i), corrugado: /corrug/i.test(acabado) };
    }));
  }

  function pintarSwatch(el, hex) {
    if (el) el.style.background = hex || '';
  }

  function hexDe(colores, id) {
    var c = findColor(colores, id);
    return c ? c.hex : '';
  }

  // Precio del clicker: por letra, con el tramo corto o el largo según la
  // configuración de Configuración → Precios. Bajo el número se ve la cuenta.
  function updateClicerPrecio() {
    if (!rootEl) return;
    var valor = rootEl.querySelector('#clicer-precio');
    var nota = rootEl.querySelector('#clicer-nota');
    if (!valor) return;

    var campo = rootEl.querySelector('#f-clicer-nombre');
    var res = Clicer.letrasDe(campo ? campo.value : '');
    if (!res.ok) {
      valor.textContent = Utils.formatMoney(0);
      if (nota) nota.textContent = '';
      return;
    }

    var p = Clicer.precioDe(Store.getConfig(), res.letras.length);
    valor.textContent = Utils.formatMoney(p.total);
    if (nota) {
      nota.textContent = p.letras + (p.letras === 1 ? ' letra' : ' letras') + ' × ' +
        Utils.formatMoney(p.porLetra) + (p.largo
          ? ' (precio de ' + (p.letrasCorte + 1) + ' letras o más)'
          : ' (precio hasta ' + p.letrasCorte + ' letras)');
    }
  }

  // Agrega el clicker al carrito compartido (window.Cart), con el desglose
  // completo de CADA letra (o emoji): su base (color y acabado), su tecla y su
  // letra, que es lo que se necesita para fabricarlo.
  function addClicerToCart() {
    if (!rootEl) return;
    var config = Store.getConfig();
    var campo = rootEl.querySelector('#f-clicer-nombre');
    var res = Clicer.letrasDe(campo ? campo.value : '');
    if (!res.ok) {
      showFormError(res.error, '#clicer-error');
      return;
    }

    // Lo que quedó en cada menú: el de la fila de la letra o, si no se tocó, el
    // de «todas». Los acabados vienen por id ('corrugado' / 'liso') y las filas
    // de los colores por id de color.
    var eleccion = { base: [], acabado: [], orilla: [], tecla: [], letra: [] };
    res.letras.forEach(function (_, i) {
      PIEZAS_CLICER.forEach(function (pieza) {
        var sel = rootEl.querySelector('[data-pieza="' + pieza + '"][data-letra="' + i + '"]');
        eleccion[pieza].push((sel && sel.value) || listaDeClicer(pieza)[i] || '');
      });
    });

    var base = eleccion.base.map(function (id) { return findColor(config.colores, id); });
    var tecla = eleccion.tecla.map(function (id) { return findColor(config.colores, id); });
    var letra = eleccion.letra.map(function (id) { return findColor(config.colores, id); });
    var acabado = eleccion.acabado.map(function (id) {
      var a = Clicer.buscarAcabado(id);
      return a ? a.nombre : '';
    });

    if (base.concat(tecla, letra).some(function (c) { return !c; }) ||
        acabado.some(function (a) { return !a; })) {
      showFormError('Elige el color de la base, de la tecla y de la letra de cada letra (y el acabado de la base).', '#clicer-error');
      return;
    }

    var precio = Clicer.precioDe(config, res.letras.length);

    var clicker = {
      tipo: 'Clicker de Nombre',
      titulo: res.nombre,
      detalles: Clicer.detallesDe(Clicer.piezasDe(res.letras, {
        base: base, acabado: acabado, tecla: tecla, letra: letra,
        orilla: eleccion.orilla.map(function (id) { return findColor(config.colores, id) || null; })
      })),
      precio: precio.total
    };
    if (guardarLinea(clicker)) return;
    Cart.add(clicker);

    hideFormError('#clicer-error');
    campo.value = '';
    limpiarPiezasClicer();
    pintarTeclas();
    updateClicerPrecio();
    campo.focus();
    window.App.toast('Agregado a la cotización', 'success');
  }

  // Pinta el panel del carrito leyendo siempre del carrito compartido.
  function renderCart() {
    if (!rootEl) return;
    var body = rootEl.querySelector('#cart-body');
    if (!body) return;

    var items = Cart.getItems();

    var clear = rootEl.querySelector('#cart-clear');
    if (clear) clear.disabled = items.length === 0;

    if (!items.length) {
      body.innerHTML = '<p class="empty">Aún no hay productos en la cotización. ' +
        'Elige un producto en el menú para agregarlo.</p>';
      return;
    }

    var lineas = items.map(function (item) {
      var detalles = (item.detalles || []).map(function (d) {
        return '<span class="meta-tag">' + Utils.escapeHtml(d.label) + ' ' +
          Utils.marcaDetalle(d, 'dot') +
          Utils.escapeHtml(d.nombre) + '</span>';
      }).join('');

      var importe = item.cantidad > 1
        ? '<span class="cart-line__cant">' + item.cantidad + ' × ' + Utils.formatMoney(item.precio) + '</span>' +
          Utils.formatMoney(Cart.getLineTotal(item))
        : Utils.formatMoney(item.precio);

      return '' +
        '<div class="cart-line">' +
          '<div class="cart-line__info">' +
            '<span class="cart-line__type">' + Utils.escapeHtml(item.tipo) + '</span>' +
            '<span class="cart-line__name">' + Utils.escapeHtml(item.titulo) + '</span>' +
            (detalles ? '<span class="cart-line__meta">' + detalles + '</span>' : '') +
          '</div>' +
          '<span class="cart-line__price">' + importe + '</span>' +
          '<button class="icon-btn" type="button" data-remove="' + Utils.escapeHtml(item.id) + '" title="Quitar">✕</button>' +
        '</div>';
    }).join('');

    body.innerHTML = lineas +
      (Cart.getDescuento() > 0
        ? '<div class="cart-total cart-total--sub"><span>Descuento</span><span>\u2212' + Utils.formatMoney(Cart.getDescuento()) + '</span></div>'
        : '') +
      '<div class="cart-total"><span>Total</span><strong>' + Utils.formatMoney(Cart.getTotal()) + '</strong></div>';

    body.querySelectorAll('[data-remove]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        Cart.remove(btn.getAttribute('data-remove'));
      });
    });
  }

  // El carrito es compartido: cualquier cambio (venga de este u otro producto)
  // refresca el panel si esta vista está montada. Solo se repinta el carrito,
  // nunca el formulario, para no borrar lo que el usuario está escribiendo.
  Cart.subscribe(function () {
    if (rootEl && rootEl.querySelector('#cart-body')) renderCart();
  });

  window.Views = window.Views || {};
  window.Views.productos = { render: render, subDe: subDe };
})();
