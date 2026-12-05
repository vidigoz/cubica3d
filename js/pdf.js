/* Plantilla de la cotización en PDF + visor en pantalla + motor de impresión.
 * El diseño vive AQUÍ y en ningún otro lado: para replicar otro template basta
 * con editar NEGOCIO y documento(). Se expone como window.PDF */
(function () {
  'use strict';

  var Utils = window.Utils;

  /* --------------- Datos del negocio (EDITA AQUÍ) --------------- */
  var NEGOCIO = {
    nombre: 'Cubica3D',
    slogan: 'Cotizador de impresión 3D',
    // Ruta relativa al index.html. Si es null se usa la insignia con el texto "3D".
    logo: 'icons/cubica-logo.png',
    contacto: [],     // ej. ['WhatsApp 55 1234 5678', 'hola@cubica3d.mx']
    vigencia: '15 días naturales',
    pie: 'Gracias por tu preferencia. Precios en pesos mexicanos (MXN).'
  };

  function getNegocio() { return JSON.parse(JSON.stringify(NEGOCIO)); }

  /* --------------------------- Formato --------------------------- */

  // 1 -> "N° 0001"
  function folioTexto(valor) {
    var n = parseInt(valor, 10);
    var s = String(isFinite(n) && n > 0 ? n : 1);
    while (s.length < 4) s = '0' + s;
    return 'N° ' + s;
  }

  // '2026-10-09' -> '09/10/2026'
  function fechaTexto(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    return m ? (m[3] + '/' + m[2] + '/' + m[1]) : String(iso || '');
  }

  // "Juan Pérez" -> "Juan-Perez" (para el nombre del archivo PDF)
  function slug(texto) {
    return String(texto || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 24);
  }

  // Nombre sugerido del PDF = el <title> de la página al imprimir.
  // Sin argumentos usa los datos del carrito; con una cotización de paso (una
  // tarjeta del tablero de Proceso) usa esos datos.
  function nombreArchivo(metaFuente) {
    var meta = metaFuente || window.Cart.getMeta();
    var partes = ['Cotizacion', folioTexto(meta.folio).replace(/\D/g, '')];
    var quien = slug(meta.cliente);
    if (quien) partes.push(quien);
    return partes.join('-');
  }

  /* --------------------------- Cuentas ---------------------------
     Sirven igual para el carrito que para una tarjeta del tablero, por eso
     reciben las líneas y no leen de window.Cart. */

  // Cantidad siempre es un entero >= 1.
  function cantidadDe(item) {
    var n = Math.floor(Utils.parseNumber(item && item.cantidad, 1));
    return n > 0 ? n : 1;
  }

  // Importe de una línea: precio unitario × cantidad.
  function importeLinea(item) {
    return Utils.parseNumber(item && item.precio, 0) * cantidadDe(item);
  }

  function unidadesDe(items) {
    return (items || []).reduce(function (sum, item) { return sum + cantidadDe(item); }, 0);
  }

  function totalDe(items) {
    return (items || []).reduce(function (sum, item) { return sum + importeLinea(item); }, 0);
  }

  /* --------------------------- Pedacería --------------------------- */

  function marcaTemplate() {
    var marca = NEGOCIO.logo
      ? '<img class="hoja__logo-img" src="' + Utils.escapeHtml(NEGOCIO.logo) + '" alt="" />'
      : '<span class="hoja__logo">3D</span>';
    return '' +
      '<div class="hoja__marca">' + marca +
        '<div>' +
          '<h1 class="hoja__nombre">' + Utils.escapeHtml(NEGOCIO.nombre) + '</h1>' +
          '<p class="hoja__slogan">' + Utils.escapeHtml(NEGOCIO.slogan) + '</p>' +
        '</div>' +
      '</div>';
  }

  // El clicker, una fila por letra con sus tres colores (como en el ensamble):
  //   Letra | Base | Tecla | Letra
  function clickerTemplate(letras) {
    function celda(pieza) {
      return '<td><span class="hoja__color">' + Utils.marcaDetalle(pieza, 'hoja__dot') +
        Utils.escapeHtml(pieza.nombre) + '</span></td>';
    }
    var teclas = letras.map(function (l) {
      return { caracter: l.caracter, base: l.base, tecla: l.tecla, letra: l.letra,
        orilla: l.base.orilla,
        corrugado: /corrug/i.test(window.PO.colorYAcabado(l.base.nombre).acabado) };
    });
    return '<div class="hoja__ck">' + window.Clicer.vistaHtml(teclas) + '</div>' +
      '<table class="hoja__letras">' +
      '<thead><tr><th>Letra</th><th>Base</th><th>Tecla</th><th>Letra</th></tr></thead>' +
      '<tbody>' + letras.map(function (l) {
        var base = celda(l.base);
        if (l.base.orilla) {
          base = base.replace('</td>', '<br><span class="hoja__color hoja__orilla">Orilla ' +
            Utils.marcaDetalle(l.base.orilla, 'hoja__dot') + Utils.escapeHtml(l.base.orilla.nombre) + '</span></td>');
        }
        return '<tr><td class="hoja__letra">' + Utils.escapeHtml(l.caracter) + '</td>' +
          base + celda(l.tecla) + celda(l.letra) + '</tr>';
      }).join('') + '</tbody></table>';
  }

  // El charm con cinta, como el clicker pero con dos colores por pieza: una fila por
  //   Letra | Base | Letra   (la «Tapa» del desglose es la letra).
  // Arriba la medida de la cinta y abajo los charms sueltos, como antes. Devuelve ''
  // si los detalles no tienen la forma de un charm (entonces sale la lista de siempre).
  var PIEZA_CHARM = /^(.*) \u00b7 (Base|Tapa)$/;

  function charmTemplate(detalles) {
    var otros = [];
    var piezas = [];
    for (var i = 0; i < detalles.length; i++) {
      var d = detalles[i] || {};
      var m = PIEZA_CHARM.exec(String(d.label || ''));
      if (!m) { otros.push(d); continue; }
      var t = detalles[i + 1] || {};
      var mt = PIEZA_CHARM.exec(String(t.label || ''));
      if (m[2] !== 'Base' || !mt || mt[2] !== 'Tapa' || mt[1] !== m[1]) return '';
      piezas.push({ caracter: m[1], base: d, letra: t });
      i++;
    }
    if (!piezas.length) return '';
    function celda(pieza) {
      return '<td><span class="hoja__color">' + Utils.marcaDetalle(pieza, 'hoja__dot') +
        Utils.escapeHtml(pieza.nombre) + '</span></td>';
    }
    function lista(ds) {
      return ds.map(function (x) {
        return '<span class="hoja__color">' + Utils.escapeHtml(x.label) + ' ' +
          Utils.marcaDetalle(x, 'hoja__dot') + Utils.escapeHtml(x.nombre) + '</span>';
      }).join('');
    }
    var medida = otros.filter(function (x) { return x.label === 'Medida'; });
    var resto = otros.filter(function (x) { return x.label !== 'Medida'; });
    return (medida.length ? '<div>' + lista(medida) + '</div>' : '') +
      '<table class="hoja__letras">' +
      '<thead><tr><th>Letra</th><th>Base</th><th>Letra</th></tr></thead>' +
      '<tbody>' + piezas.map(function (p) {
        return '<tr><td class="hoja__letra">' + Utils.escapeHtml(p.caracter) + '</td>' +
          celda(p.base) + celda(p.letra) + '</tr>';
      }).join('') + '</tbody></table>' +
      (resto.length ? '<div>' + lista(resto) + '</div>' : '');
  }

  // "Base ●Negro  Nombre ●Rojo"
  function coloresTemplate(item) {
    if (window.PO && Utils.normalize(item.tipo) === window.PO.TIPO_CLICER) {
      var letras = window.PO.piezasDeClicer(item.detalles);
      if (letras.length) return clickerTemplate(letras);
    }
    if (window.PO && window.PO.tipoCanonico(Utils.normalize(item.tipo)) === window.PO.TIPO_CHARM) {
      var charm = charmTemplate(item.detalles || []);
      if (charm) return charm;
    }
    return (item.detalles || []).map(function (d) {
      return '<span class="hoja__color">' + Utils.escapeHtml(d.label) +
        ' ' + Utils.marcaDetalle(d, 'hoja__dot') +
        Utils.escapeHtml(d.nombre) + '</span>' +
        (d.imagen ? '<img class="hoja__imagen hoja__imagen--concepto" src="' + Utils.escapeHtml(d.imagen) +
          '" alt="' + Utils.escapeHtml(d.label || 'Foto') + '" />' : '');
    }).join('');
  }

  function filaTemplate(item, index) {
    return '' +
      '<tr>' +
        '<td class="ta-c">' + (index + 1) + '</td>' +
        '<td class="hoja__celda-prod"><b>' + Utils.escapeHtml(item.tipo) + '</b></td>' +
        '<td class="hoja__celda-detalle">' +
          (item.titulo
            ? '<span class="hoja__detalle-nombre">' + Utils.escapeHtml(item.titulo) + '</span>'
            : '') +
          '<div>' + coloresTemplate(item) + '</div>' +
          (item.imagen ? '<img class="hoja__imagen" src="' + Utils.escapeHtml(item.imagen) + '" alt="Logo" />' : '') +
        '</td>' +
        '<td class="ta-c">' + item.cantidad + '</td>' +
        '<td class="ta-r">' + Utils.formatMoney(item.precio) + '</td>' +
        '<td class="ta-r"><b>' + Utils.formatMoney(importeLinea(item)) + '</b></td>' +
      '</tr>';
  }

  function tablaTemplate(items) {
    if (!items.length) {
      return '<p class="hoja__vacio">Aún no hay productos en la cotización.</p>';
    }
    return '' +
      '<table class="hoja__tabla">' +
        '<thead>' +
          '<tr>' +
            '<th class="ta-c">#</th>' +
            '<th>Producto</th>' +
            '<th>Detalle</th>' +
            '<th class="ta-c">Cant.</th>' +
            '<th class="ta-r">P. unit.</th>' +
            '<th class="ta-r">Importe</th>' +
          '</tr>' +
        '</thead>' +
        '<tbody>' + items.map(filaTemplate).join('') + '</tbody>' +
      '</table>';
  }

  // Piezas y total. Con descuento salen también el subtotal y el descuento (con su
  // motivo, si lo hay): subtotal − descuento = total.
  function totalesTemplate(unidades, subtotal, descuento, nota) {
    var conDescuento = descuento > 0;
    return '' +
      '<section class="hoja__totales">' +
        '<div class="hoja__total-caja">' +
          '<div class="hoja__total-row hoja__total-row--sub">' +
            '<span>Piezas</span><span>' + unidades + '</span>' +
          '</div>' +
          (conDescuento
            ? '<div class="hoja__total-row hoja__total-row--sub">' +
                '<span>Subtotal</span><span>' + Utils.formatMoney(subtotal) + '</span>' +
              '</div>' +
              '<div class="hoja__total-row hoja__total-row--sub">' +
                '<span>Descuento' + (Utils.normalize(nota) ? ' (' + Utils.escapeHtml(Utils.normalize(nota)) + ')' : '') +
                '</span><span>\u2212' + Utils.formatMoney(descuento) + '</span>' +
              '</div>'
            : '') +
          '<div class="hoja__total-row">' +
            '<span>Total</span><span>' + Utils.formatMoney(subtotal - descuento) + '</span>' +
          '</div>' +
        '</div>' +
      '</section>';
  }

  /* --------------------------- Documento --------------------------- */

  // HTML completo de la hoja A4. Es el ÚNICO lugar donde se decide cómo se ve
  // la cotización: cámbialo aquí y cambia en pantalla y en el PDF a la vez.
  //
  // fuente: { meta, items } opcional. Sin argumentos dibuja lo que hay en el
  // carrito; con argumentos dibuja un snapshot (por ejemplo una tarjeta del
  // tablero de Proceso, para reimprimirla sin tocar el carrito).
  // idHoja: permite tener dos hojas en el DOM sin repetir el id (la vista
  // previa del carrito y el contenedor de impresión).
  function documento(fuente, idHoja) {
    var origen = fuente || {};
    var items = origen.items || window.Cart.getItems();
    var meta = origen.meta || window.Cart.getMeta();

    return '' +
      '<article class="hoja" id="' + Utils.escapeHtml(idHoja || 'cotizacion-hoja') + '">' +
        '<header class="hoja__head">' +
          marcaTemplate() +
          '<div class="hoja__folio">' +
            '<span class="hoja__folio-label">Cotización</span>' +
            '<span class="hoja__folio-num">' + Utils.escapeHtml(folioTexto(meta.folio)) + '</span>' +
            '<span class="hoja__folio-fecha">' + Utils.escapeHtml(fechaTexto(meta.fecha)) + '</span>' +
          '</div>' +
        '</header>' +

        '<section class="hoja__bloque">' +
          '<div>' +
            '<span class="hoja__label">Cliente</span>' +
            '<span class="hoja__cliente">' +
              (meta.cliente ? Utils.escapeHtml(meta.cliente) : '&mdash;') +
            '</span>' +
          '</div>' +
          '<div class="hoja__bloque-der">' +
            '<span class="hoja__label">Vigencia</span>' +
            '<span>' + Utils.escapeHtml(NEGOCIO.vigencia) + '</span>' +
          '</div>' +
        '</section>' +

        tablaTemplate(items) +
        totalesTemplate(unidadesDe(items), totalDe(items),
          Utils.descuentoValido(meta.descuento, totalDe(items)), meta.descuentoNota) +

        (meta.notas
          ? '<section class="hoja__notas">' +
              '<span class="hoja__label">Notas</span>' +
              '<p>' + Utils.escapeHtml(meta.notas) + '</p>' +
            '</section>'
          : '') +

        pieTemplate() +
      '</article>';
  }

  // Pie de la hoja (contacto y agradecimiento): igual en las dos hojas.
  function pieTemplate() {
    var contacto = NEGOCIO.contacto.map(function (c) {
      return '<span>' + Utils.escapeHtml(c) + '</span>';
    }).join('');
    return '' +
      '<footer class="hoja__pie">' +
        '<span>' + Utils.escapeHtml(NEGOCIO.pie) + '</span>' +
        '<span class="hoja__contacto">' + contacto + '</span>' +
      '</footer>';
  }

  /* ------------------ Hoja de la orden de producción ------------------
     Es la misma hoja A4 que la cotización (marca, folio, pie y estilos), pero
     con lo que se fabrica: los productos vendidos y, debajo, las tandas ya
     agrupadas por window.PO. Sin precios.
     fuente: { meta, items, etapa } — `etapa` es la columna del tablero
     («Trabajo», «Realizado»), para saber de dónde salió la orden. */
  function documentoPO(fuente, idHoja) {
    var origen = fuente || {};
    var items = origen.items || [];
    var meta = origen.meta || {};
    var etapa = Utils.normalize(origen.etapa);
    if (!window.PO) return '';
    var po = window.PO.leer(items);
    if (po.vacia) return '';

    return '' +
      '<article class="hoja hoja--po" id="' + Utils.escapeHtml(idHoja || 'po-hoja') + '">' +
        '<header class="hoja__head">' +
          marcaTemplate() +
          '<div class="hoja__folio">' +
            '<span class="hoja__folio-label">Orden de producci\u00f3n</span>' +
            '<span class="hoja__folio-num">' + Utils.escapeHtml(folioTexto(meta.folio)) + '</span>' +
            '<span class="hoja__folio-fecha">' + Utils.escapeHtml(fechaTexto(meta.fecha)) + '</span>' +
          '</div>' +
        '</header>' +

        '<section class="hoja__bloque">' +
          '<div>' +
            '<span class="hoja__label">Cliente</span>' +
            '<span class="hoja__cliente">' +
              (meta.cliente ? Utils.escapeHtml(meta.cliente) : '&mdash;') +
            '</span>' +
          '</div>' +
          (etapa
            ? '<div><span class="hoja__label">Etapa</span><span>' +
              Utils.escapeHtml(etapa) + '</span></div>'
            : '') +
          '<div class="hoja__bloque-der">' +
            '<span class="hoja__label">A fabricar</span>' +
            '<span><b>' + po.totales.piezas + '</b> piezas \u00b7 ' +
              po.totales.grupos + ' grupos</span>' +
          '</div>' +
        '</section>' +

        poTotalesTemplate(po.totales) +
        poProductosTemplate(items) +
        poBasesTemplate(po.bases) +
        poTeclasTemplate(po.teclas) +
        poLlaverosTemplate(po.llaveros) +
        poOtrosTemplate(po.otros) +
        poMaterialesTemplate(po.materiales) +

        (meta.notas
          ? '<section class="hoja__notas">' +
              '<span class="hoja__label">Notas</span>' +
              '<p>' + Utils.escapeHtml(meta.notas) + '</p>' +
            '</section>'
          : '') +

        pieTemplate() +
      '</article>';
  }

  /* ------------------- Orden de producción (PO) -------------------
     Misma hoja A4 y misma marca que la cotización, pero con el contenido del
     taller: qué se fabrica, agrupado por tanda (las cuentas las hace window.PO).
     Se ve en el visor con PDF.verPO() y sale en papel con PDF.imprimirPO(),
     igual que la cotización. No lleva precios: la plata está en la cotización. */

  // «● Verde» con su nombre, como en la cotización.
  function poColorTemplate(pieza) {
    return '<span class="hoja__color">' +
      (pieza.label ? Utils.escapeHtml(pieza.label) + ' ' : '') +
      Utils.marcaDetalle(pieza, 'hoja__dot') +
      Utils.escapeHtml(pieza.nombre) + '</span>';
  }

  function poColoresTemplate(piezas) {
    return (piezas || []).map(poColorTemplate).join('');
  }

  // «A ×2 · L · I» — las formas que entran en la tanda (cuántas «A» imprimir).
  function poFormasTemplate(formas) {
    return (formas || []).map(function (f) {
      return Utils.escapeHtml(f.caracter) + (f.cantidad > 1 ? ' \u00d7' + f.cantidad : '');
    }).join(' \u00b7 ');
  }

  // «Luis ×2, Ana» — de qué líneas sale el grupo.
  function poTitulosTemplate(titulos) {
    return (titulos || []).map(function (t) {
      return Utils.escapeHtml(t.nombre) + (t.cantidad > 1 ? ' \u00d7' + t.cantidad : '');
    }).join(', ');
  }

  // Una tanda: título con cuántas piezas, una nota de qué agrupa y su tabla.
  function poSeccionTemplate(titulo, nota, encabezados, filas) {
    if (!filas.length) return '';
    return '' +
      '<section class="hoja__sec">' +
        '<h2 class="hoja__sec-title">' + Utils.escapeHtml(titulo) + '</h2>' +
        (nota ? '<p class="hoja__sec-nota">' + Utils.escapeHtml(nota) + '</p>' : '') +
        '<table class="hoja__tabla">' +
          '<thead><tr>' + encabezados.map(function (e) {
            return '<th' + (e.clase ? ' class="' + e.clase + '"' : '') + '>' +
              Utils.escapeHtml(e.texto) + '</th>';
          }).join('') + '</tr></thead>' +
          '<tbody>' + filas.join('') + '</tbody>' +
        '</table>' +
      '</section>';
  }

  // Lo que se vendió, línea por línea: el «qué» de la orden (el «cómo» son las
  // tandas de abajo). Los colores van en el orden en que se eligieron.
  function poProductosTemplate(items) {
    var filas = (items || []).map(function (item) {
      return '' +
        '<tr>' +
          '<td class="ta-c">' + cantidadDe(item) + '</td>' +
          '<td class="hoja__celda-prod"><b>' + Utils.escapeHtml(item.tipo) + '</b></td>' +
          '<td>' + (item.titulo ? Utils.escapeHtml(item.titulo) : '') + '</td>' +
          '<td>' + poColoresTemplate(item.detalles) + '</td>' +
        '</tr>';
    });
    return poSeccionTemplate('Productos a fabricar',
      'Una l\u00ednea por producto vendido, con sus colores en orden.',
      [{ texto: 'Cant.', clase: 'ta-c' }, { texto: 'Producto' }, { texto: 'Nombre' },
        { texto: 'Colores' }],
      filas);
  }
  // Cuántas piezas suman los grupos (va en el título de cada tanda).
  function poSuma(grupos) {
    return (grupos || []).reduce(function (suma, g) { return suma + g.cantidad; }, 0);
  }

  // Tandas de BASES del clicker: mismo color y acabado = mismo cuerpo y misma
  // impresión. La columna «Letras» dice qué formas entran (cuántas «A», etc.).
  function poBasesTemplate(grupos) {
    var filas = (grupos || []).map(function (g) {
      return '' +
        '<tr>' +
          '<td class="ta-c po-cant">' + g.cantidad + '</td>' +
          '<td>' +
            poColorTemplate({ label: '', nombre: g.nombre, hex: g.hex }) +
            (g.acabado ? '<span class="po-acabado">' + Utils.escapeHtml(g.acabado) + '</span>' : '') +
            (g.orilla ? '<br><b>Orilla:</b> ' + poColorTemplate({ label: '', nombre: g.orilla.nombre, hex: g.orilla.hex }) : '') +
          '</td>' +
          '<td class="po-formas">' + poFormasTemplate(g.formas) + '</td>' +
        '</tr>';
    });
    return poSeccionTemplate('Bases del clicker (' + poSuma(grupos) + ')',
      'Todas las bases del mismo color y acabado se imprimen juntas.',
      [{ texto: 'Cant.', clase: 'ta-c' }, { texto: 'Base' }, { texto: 'Letras que lleva' }],
      filas);
  }

  // Tandas de TECLAS CON SU LETRA: la tecla y la letra de arriba van juntas, y
  // en ese orden. Una tecla roja con letra blanca y una blanca con letra roja
  // son dos tandas distintas.
  function poTeclasTemplate(grupos) {
    var filas = (grupos || []).map(function (g) {
      return '' +
        '<tr>' +
          '<td class="ta-c po-cant">' + g.cantidad + '</td>' +
          '<td>' +
            poColorTemplate({ label: 'Tecla', nombre: g.tecla.nombre, hex: g.tecla.hex }) +
            poColorTemplate({ label: 'Letra', nombre: g.letra.nombre, hex: g.letra.hex }) +
          '</td>' +
          '<td class="po-formas">' + poFormasTemplate(g.formas) + '</td>' +
        '</tr>';
    });
    return poSeccionTemplate('Teclas con su letra (' + poSuma(grupos) + ')',
      'La tecla y la letra de arriba son una sola tanda: se agrupan por el par, en ese orden.',
      [{ texto: 'Cant.', clase: 'ta-c' }, { texto: 'Tecla y letra' },
        { texto: 'Letras que lleva' }],
      filas);
  }

  // Grupos de LLAVEROS: mismo cuerpo y mismo nombre impreso = misma producción.
  // Adentro del grupo se listan los nombres que caen en esa combinación.
  function poLlaverosTemplate(grupos) {
    var filas = (grupos || []).map(function (g) {
      return '' +
        '<tr>' +
          '<td class="ta-c po-cant">' + g.cantidad + '</td>' +
          '<td>' + poColoresTemplate(g.piezas) + '</td>' +
          '<td>' + poTitulosTemplate(g.titulos) + '</td>' +
        '</tr>';
    });
    return poSeccionTemplate('Llaveros (' + poSuma(grupos) + ')',
      'Mismo cuerpo y mismo nombre impreso = misma producción. Los que comparten la combinación se hacen juntos.',
      [{ texto: 'Cant.', clase: 'ta-c' }, { texto: 'Combinación (en orden)' },
        { texto: 'Nombres' }],
      filas);
  }

  // Productos sin agrupación propia: se agrupan por su combinación de colores.
  function poOtrosTemplate(grupos) {
    var filas = (grupos || []).map(function (g) {
      return '' +
        '<tr>' +
          '<td class="ta-c po-cant">' + g.cantidad + '</td>' +
          '<td class="hoja__celda-prod"><b>' + Utils.escapeHtml(g.tipo) + '</b></td>' +
          '<td>' + poColoresTemplate(g.piezas) + '</td>' +
          '<td>' + poTitulosTemplate(g.titulos) + '</td>' +
        '</tr>';
    });
    return poSeccionTemplate('Otros productos (' + poSuma(grupos) + ')',
      'Se agrupan por su combinación de colores, tal como se cotizaron.',
      [{ texto: 'Cant.', clase: 'ta-c' }, { texto: 'Producto' }, { texto: 'Combinación' },
        { texto: 'Nombres' }],
      filas);
  }

  // Cuántas piezas de cada color: la lista para preparar los filamentos.
  function poMaterialesTemplate(materiales) {
    var filas = (materiales || []).map(function (m) {
      return '' +
        '<tr>' +
          '<td class="hoja__celda-prod">' + Utils.escapeHtml(m.producto) + '</td>' +
          '<td>' + Utils.escapeHtml(m.pieza) + '</td>' +
          '<td>' + poColorTemplate({ label: '', nombre: m.nombre, hex: m.hex }) + '</td>' +
          '<td class="ta-c po-cant">' + m.cantidad + '</td>' +
        '</tr>';
    });
    return poSeccionTemplate('Materiales por color',
      'Cuántas piezas de cada color hay que imprimir, sumando todos los grupos.',
      [{ texto: 'Producto' }, { texto: 'Pieza' }, { texto: 'Color' },
        { texto: 'Cant.', clase: 'ta-c' }],
      filas);
  }

  // Los números gruesos de la orden, arriba de todo.
  function poTotalesTemplate(totales) {
    function fila(etiqueta, valor, sub) {
      return '<div class="hoja__total-row' + (sub ? ' hoja__total-row--sub' : '') + '">' +
        '<span>' + Utils.escapeHtml(etiqueta) + '</span><span>' + valor + '</span></div>';
    }
    return '' +
      '<section class="po-totales">' +
        '<div class="hoja__total-caja">' +
          fila('Llaveros', totales.llaveros, true) +
          fila('Bases del clicker', totales.bases, true) +
          fila('Teclas con su letra', totales.teclas, true) +
          (totales.otros ? fila('Otros productos', totales.otros, true) : '') +
          fila('Grupos de producción', totales.grupos, true) +
          fila('Piezas a fabricar', totales.piezas, false) +
        '</div>' +
      '</section>';
  }




  /* ---------- La hoja encogida en la vista previa ----------
     Es la misma hoja A4 de documento(), pero encogida para entrar a lo ancho de
     la caja donde se muestre (la vista previa del carrito, ver .doc-preview en
     styles.css). Sin esto, en el móvil la hoja de 210mm se sale de la pantalla
     y hay que arrastrar de costado para leerla. El marco reserva el hueco ya
     encogido y la hoja se achica desde su esquina; nunca crece por encima de su
     tamaño real. Es el mismo truco del visor (ver ajustarVisor). Devuelve la
     escala que quedó (1 = tamaño real). */

  var marcoVista = null;      // la última vista previa dibujada
  var oyenteVista = null;     // su oyente de resize: uno solo para todas

  function encajarHoja(marco) {
    if (!marco || !marco.parentElement) return 1;
    var hoja = marco.querySelector('.hoja');
    if (!hoja) return 1;

    // Lo que se encoge es el bloque que envuelve la hoja (como en el visor: el
    // marco deja el hueco y el envoltorio es el que lleva la escala).
    var topo = (marco.firstElementChild === hoja || marco.firstElementChild.contains(hoja))
      ? marco.firstElementChild
      : hoja;

    // Girar el teléfono o abrir el teclado cambia el ancho: la hoja se vuelve a
    // encajar sola. El oyente se apaga solo cuando el marco ya no está en la
    // página (otra ruta, otro repintado).
    marcoVista = marco;
    if (!oyenteVista) {
      oyenteVista = function () {
        if (marcoVista && marcoVista.isConnected) encajarHoja(marcoVista);
      };
      window.addEventListener('resize', oyenteVista);
    }

    var caja = marco.parentElement;
    var estilo = window.getComputedStyle(caja);
    var disponible = caja.clientWidth -
      (parseFloat(estilo.paddingLeft) || 0) - (parseFloat(estilo.paddingRight) || 0);

    var ancho = hoja.offsetWidth;    // 210mm tal cual
    var alto = hoja.offsetHeight;    // 297mm tal cual
    var escala = Math.min(1, disponible / ancho);
    if (!isFinite(escala) || escala <= 0) escala = 1;

    marco.style.width = Math.round(ancho * escala) + 'px';
    marco.style.height = Math.round(alto * escala) + 'px';
    topo.style.transformOrigin = '0 0';    // se achica desde la esquina, no del centro
    topo.style.transform = 'scale(' + escala + ')';
    return escala;
  }

  /* -------------------- Visor en pantalla --------------------
     Enseña una hoja entera sin descargar ni generar nada: es la misma hoja A4
     de documento(), encogida para que entre completa en la ventana. Sirve para
     la cotización y para la orden de producción (ver abrirVisor).
     El visor cuelga del <body> (como #print-root) y no de la vista, para que
     no se lo lleve por delante el repintado del tablero de Proceso. */

  var visorEl = null;

  // Encaja la hoja entera dentro del visor: la encoge lo justo para que la
  // cotización se vea completa de una vez, sin scroll, y sin pasarse de tamaño
  // en pantallas grandes (nunca crece por encima del tamaño real).
  function ajustarVisor() {
    if (!visorEl) return;
    var lienzo = visorEl.querySelector('.visor__lienzo');
    var marco = visorEl.querySelector('.visor__marco');
    var hoja = visorEl.querySelector('.hoja');
    if (!lienzo || !marco || !hoja || !marco.firstElementChild) return;

    var ancho = hoja.offsetWidth;    // 210mm tal cual
    var alto = hoja.offsetHeight;    // 297mm tal cual

    // Hueco disponible para la hoja: el relleno del lienzo por los lados y, a lo
    // alto, lo que dejan el encabezado y el pie del visor (≤ 92% de la ventana).
    function hueco(anchoLienzo) {
      var cabecera = visorEl.querySelector('.visor__head');
      var pie = visorEl.querySelector('.visor__pie');
      return {
        ancho: anchoLienzo - 26,
        alto: window.innerHeight * 0.92 - 30 -
          (cabecera ? cabecera.offsetHeight : 0) - (pie ? pie.offsetHeight : 0)
      };
    }

    // El factor que hace que la hoja entre entera (ni agranda ni se sale).
    function escalaPara(h) {
      var e = Math.min(1, h.ancho / ancho, h.alto / alto);
      return isFinite(e) && e > 0 ? e : 1;
    }

    // Primera vuelta con el visor a su ancho máximo, y luego se estrecha hasta
    // el ancho de la hoja: en el escritorio manda el alto, así que sin esto
    // quedarían dos franjas vacías a los lados.
    visorEl.style.width = '';
    var escala = escalaPara(hueco(lienzo.clientWidth));
    visorEl.style.width = (Math.round(ancho * escala) + 26) + 'px';
    // Segunda vuelta: con el visor ya estrecho, el encabezado y el pie pueden
    // haber crecido; el ancho no cambia más, así que no hay bucle.
    escala = escalaPara(hueco(lienzo.clientWidth));

    marco.style.width = Math.round(ancho * escala) + 'px';
    marco.style.height = Math.round(alto * escala) + 'px';
    marco.firstElementChild.style.transform = 'scale(' + escala + ')';
  }

  function cerrarVisor() {
    if (!visorEl) return;
    var el = visorEl;
    visorEl = null;                       // antes de cerrar: 'close' vuelve aquí
    if (el.open) el.close();
    el.remove();
    window.removeEventListener('resize', ajustarVisor);
  }

  // Abre el visor con una hoja ya dibujada: el mismo diálogo sirve para la
  // cotización y para la orden de producción.
  //   opciones = { meta, html, titulo, etiqueta, imprimir }
  // `imprimir` es lo que hace el botón «Descargar PDF» del visor. Si se pasa
  // `descargar(formato)`, el visor ofrece dos botones, «Descargar PDF» y
  // «Descargar PNG», y cada uno baja su archivo solo.
  // Devuelve false si el navegador no tiene <dialog> (ahí se imprime directo).
  function abrirVisor(opciones) {
    var o = opciones || {};
    var meta = o.meta || {};

    // Navegadores sin <dialog>: se cae al diálogo de impresión de siempre.
    if (typeof document.createElement('dialog').showModal !== 'function') {
      return o.imprimir ? !!o.imprimir() : false;
    }

    cerrarVisor();

    var dlg = document.createElement('dialog');
    visorEl = dlg;
    dlg.className = 'visor';
    dlg.setAttribute('aria-label', o.etiqueta || o.titulo || 'Hoja');
    dlg.innerHTML =
      '<header class="visor__head">' +
        '<div>' +
          '<h2 class="visor__title">' + Utils.escapeHtml(o.titulo || '') + '</h2>' +
          '<p class="visor__meta">' +
            Utils.escapeHtml(meta.cliente || 'Sin cliente') + ' \u00b7 ' +
            Utils.escapeHtml(fechaTexto(meta.fecha)) +
          '</p>' +
        '</div>' +
        '<button class="icon-btn visor__cerrar" type="button" data-cerrar ' +
          'title="Cerrar" aria-label="Cerrar">\u2715</button>' +
      '</header>' +
      '<div class="visor__lienzo">' +
        '<div class="visor__marco"><div class="visor__hoja">' +
          (o.html || '') +
        '</div></div>' +
      '</div>' +
      '<footer class="visor__pie">' +
        '<p class="visor__pista">Gira el teléfono o pellizca para leerlo más grande.</p>' +
        '<button class="btn btn--ghost" type="button" data-cerrar>Cerrar</button>' +
        (o.descargar
          ? '<button class="btn btn--primary" type="button" data-descargar="pdf">\ud83d\udcc4 Descargar PDF</button>' +
            '<button class="btn btn--primary" type="button" data-descargar="png">\ud83d\uddbc\ufe0f Descargar PNG</button>'
          : '<button class="btn btn--primary" type="button" data-imprimir>' +
            '\ud83d\udda8\ufe0f Descargar PDF</button>') +
      '</footer>';

    dlg.addEventListener('click', function (e) {
      if (e.target.closest('[data-cerrar]')) { cerrarVisor(); return; }
      if (e.target.closest('[data-imprimir]')) { if (o.imprimir) o.imprimir(); return; }
      var baja = e.target.closest('[data-descargar]');
      if (baja && o.descargar) {
        var formato = baja.getAttribute('data-descargar');
        baja.disabled = true;
        o.descargar(formato).catch(function () {
          if (window.App) window.App.toast('No se pudo generar el ' + formato.toUpperCase(), 'error');
        }).then(function () { baja.disabled = false; });
        return;
      }
      if (e.target === dlg) cerrarVisor();   // clic en el fondo oscuro
    });
    // Esc y el cierre del navegador pasan por aquí: se limpia el visor del DOM.
    dlg.addEventListener('close', cerrarVisor);

    document.body.appendChild(dlg);
    dlg.showModal();
    ajustarVisor();
    window.addEventListener('resize', ajustarVisor);
    return true;
  }

  // Abre el visor con la cotización que se le pase; sin argumentos, la del
  // carrito. Devuelve false si no hay nada que enseñar.
  function ver(fuente) {
    var origen = fuente || {};
    var items = origen.items || window.Cart.getItems();
    var meta = origen.meta || window.Cart.getMeta();
    if (!items.length) return false;

    return abrirVisor({
      meta: meta,
      etiqueta: 'Cotización ' + folioTexto(meta.folio),
      titulo: 'Cotización ' + folioTexto(meta.folio),
      html: documento({ meta: meta, items: items }, 'cotizacion-hoja-ver'),
      imprimir: function () { return imprimir({ meta: meta, items: items }); },
      descargar: function (formato) { return descargar({ meta: meta, items: items }, formato); }
    });
  }

  // Lo mismo, con la orden de producción de una tarjeta del tablero: qué hay
  // que fabricar, ya agrupado (las cuentas las hace window.PO).
  function verPO(fuente) {
    var origen = fuente || {};
    var items = origen.items || [];
    var meta = origen.meta || {};
    if (!window.PO || !items.length) return false;

    var args = { meta: meta, items: items, etapa: Utils.normalize(origen.etapa) };
    var html = documentoPO(args, 'po-hoja-ver');
    if (!html) return false;

    return abrirVisor({
      meta: meta,
      etiqueta: 'Orden de producción ' + folioTexto(meta.folio),
      titulo: 'Orden de producción ' + folioTexto(meta.folio),
      html: html,
      imprimir: function () { return imprimirPO(args); }
    });
  }


  /* -------------------------- Impresión -------------------------- */

  // Título limpio de la pestaña, para devolverlo tal cual después de imprimir
  // (durante la impresión pasa a ser el nombre sugerido del archivo).
  var tituloBase = document.title;

  // Abre el diálogo de impresión (de ahí se elige "Guardar como PDF").
  // Dibuja la hoja en #print-root, así funciona desde cualquier pestaña (el
  // carrito, el tablero de Proceso) y no depende de la vista previa montada.
  // El nombre sugerido del archivo sale del <title> de la página.
  function imprimir(fuente) {
    var origen = fuente || {};
    var items = origen.items || window.Cart.getItems();
    var meta = origen.meta || window.Cart.getMeta();
    if (!items.length) return false;

    return imprimirHoja(documento({ meta: meta, items: items }, 'cotizacion-hoja-print'),
      nombreArchivo(meta));
  }

  // Nombre sugerido del PDF de la orden de producción: Produccion-0001-Cliente.
  function nombreArchivoPO(metaFuente) {
    var meta = metaFuente || {};
    var partes = ['Produccion', folioTexto(meta.folio).replace(/\D/g, '')];
    var quien = slug(meta.cliente);
    if (quien) partes.push(quien);
    return partes.join('-');
  }

  // La orden de producción se imprime con el mismo motor que la cotización: lo
  // único que cambia es la hoja y el nombre del archivo.
  function imprimirPO(fuente) {
    var origen = fuente || {};
    var meta = origen.meta || {};
    var html = documentoPO({
      meta: meta,
      items: origen.items || [],
      etapa: Utils.normalize(origen.etapa)
    }, 'po-hoja-print');
    if (!html) return false;
    return imprimirHoja(html, nombreArchivoPO(meta));
  }

  // Deja UNA hoja lista en #print-root (body.app-print le dice al CSS que lo
  // único que debe salir en el papel es esa hoja) y abre el diálogo de impresión.
  function imprimirHoja(html, nombre) {
    var raiz = document.getElementById('print-root');
    if (raiz) raiz.innerHTML = html;

    var restaurado = false;

    // Se llama al cerrar el diálogo (afterprint) o, si el navegador no lo emite,
    // con el temporizador de respaldo: deja la app como estaba.
    function restaurar() {
      if (restaurado) return;
      restaurado = true;
      document.title = tituloBase;
      document.body.classList.remove('app-print');
      if (raiz) raiz.innerHTML = '';
      window.removeEventListener('afterprint', restaurar);
    }

    // body.app-print le dice al CSS de impresión que lo único que debe salir en
    // el papel es la hoja de #print-root.
    document.body.classList.add('app-print');
    document.title = nombre;
    window.addEventListener('afterprint', restaurar);
    window.print();
    // Chrome bloquea hasta cerrar el diálogo; Safari no lo hace. Los dos caminos
    // dejan la app limpia, así que se cubren ambos.
    setTimeout(restaurar, 400);
    return true;
  }

  /* ----------------------- Descarga directa -----------------------
     PDF o PNG que se baja solo, sin pasar por el diálogo de impresión. La hoja
     (la misma de documento()) se dibuja en un canvas —sin librerías: se mete en
     un SVG con foreignObject y el navegador la pinta— y de ahí sale el PNG o un
     PDF sencillo con la hoja como imagen (una página A4 por cada 297mm de alto). */

  var ESCALA_DESCARGA = 2;               // el doble de píxeles: nítido al ampliar
  var A4_ANCHO_PT = 595.28;              // A4 en puntos (1 pt = 1/72 de pulgada)
  var A4_ALTO_PT = 841.89;

  // Todo el CSS de la app, como texto: el SVG no ve las hojas de estilo de la página.
  function cssDeLaPagina() {
    var partes = [];
    Array.prototype.forEach.call(document.styleSheets, function (hoja) {
      try {
        Array.prototype.forEach.call(hoja.cssRules, function (regla) { partes.push(regla.cssText); });
      } catch (e) { /* una hoja de otro origen no se puede leer: se salta */ }
    });
    return partes.join('\n');
  }

  function blobADataUrl(blob) {
    return new Promise(function (resolver, rechazar) {
      var lector = new FileReader();
      lector.onload = function () { resolver(lector.result); };
      lector.onerror = function () { rechazar(lector.error); };
      lector.readAsDataURL(blob);
    });
  }

  // Las imágenes de la hoja (el logo) viajan dentro del SVG como datos: un SVG que
  // se usa como imagen no puede ir a buscar archivos por su cuenta. Si una no se
  // puede leer, se quita en vez de romper la descarga.
  function incrustarImagenes(raiz) {
    var tareas = Array.prototype.map.call(raiz.querySelectorAll('img'), function (img) {
      var src = img.getAttribute('src');
      if (!src || /^data:/.test(src)) return Promise.resolve();
      return fetch(src).then(function (r) {
        if (!r.ok) throw new Error('imagen no disponible');
        return r.blob();
      }).then(blobADataUrl).then(function (datos) {
        img.setAttribute('src', datos);
      }).catch(function () {
        img.parentNode.removeChild(img);
      });
    });
    return Promise.all(tareas);
  }

  /* ----------------------- Cortes de página -----------------------
     La hoja se dibuja como una imagen larga; para partirla en hojas A4 se miden antes
     sus bloques, y los cortes caen ENTRE bloques, nunca por la mitad de una fila. */

  // Posiciones (en píxeles CSS, desde arriba de la hoja) de lo que no se parte:
  //   enteros: cabecera, cada producto completo, totales, notas y pie;
  //   finos:   las líneas de adentro de un producto, para cuando uno no cabe en una hoja;
  //   tabla:   el encabezado de la tabla principal (se repite en las hojas siguientes).
  function medirCortes(hoja) {
    var base = hoja.getBoundingClientRect().top;
    function caja(el) {
      var r = el.getBoundingClientRect();
      return { arriba: r.top - base, abajo: r.bottom - base };
    }
    function todos(selector, raiz) { return Array.prototype.slice.call((raiz || hoja).querySelectorAll(selector)); }
    var enteros = [], finos = [], tabla = null;

    var principal = hoja.querySelector('.hoja__tabla');
    var filas = principal ? todos(':scope > tbody > tr', principal) : [];
    todos(':scope > *').forEach(function (el) {
      if (el !== principal && !el.contains(principal)) enteros.push(caja(el));
    });
    // lo que no es la tabla principal pero la acompaña en la misma sección
    todos('.hoja__sec-title, .po-totales, .hoja__totales, .hoja__notas, .hoja__pie').forEach(function (el) {
      enteros.push(caja(el));
    });
    todos('table.hoja__tabla').forEach(function (t) {
      var cab = t.querySelector(':scope > thead');
      var cuerpo = todos(':scope > tbody > tr', t);
      var c = cab ? caja(cab) : null;
      cuerpo.forEach(function (tr, i) {
        var f = caja(tr);
        if (i === 0 && c) f.arriba = c.arriba;       // el encabezado no se queda solo
        enteros.push(f);
      });
    });
    if (principal && principal.querySelector(':scope > thead')) {
      tabla = caja(principal.querySelector(':scope > thead'));
      tabla.fin = caja(principal).abajo;
    }

    filas.forEach(function (tr) {
      todos('.hoja__detalle-nombre, .hoja__ck, .hoja__imagen, .hoja__letras tr, .hoja__color, img', tr)
        .forEach(function (el) { finos.push(caja(el)); });
    });
    enteros.forEach(function (b) { finos.push(b.abajo - b.arriba < 120 ? b : { arriba: b.arriba, abajo: b.arriba }); });

    // hasta dónde llega de verdad el contenido (la hoja puede traer blanco de más)
    var fin = 0;
    enteros.forEach(function (b) { fin = Math.max(fin, b.abajo); });
    var estilo = window.getComputedStyle(hoja);
    var margen = parseFloat(estilo.paddingTop) || 40;
    return { enteros: enteros, finos: finos, tabla: tabla, fin: fin || hoja.offsetHeight, margen: margen };
  }

  // Dónde empieza y termina cada hoja: [{ desde, hasta, cabecera }] en píxeles CSS.
  // altoPagina es lo que mide una hoja A4 a ese ancho.
  function planearPaginas(cortes, altoPagina) {
    var margen = Math.min(cortes.margen, altoPagina * 0.08);
    var paginas = [];
    var desde = 0;
    var tope = cortes.fin + Math.min(margen, 24);
    function libre(y, bloques) {
      return !bloques.some(function (b) { return y > b.arriba + 0.5 && y < b.abajo - 0.5; });
    }
    function mejor(bloques, hasta) {
      var elegido = 0;
      bloques.forEach(function (b) {
        [b.arriba, b.abajo].forEach(function (y) {
          if (y > desde + 40 && y <= hasta && y > elegido && libre(y, bloques)) elegido = y;
        });
      });
      return elegido;
    }
    while (desde < cortes.fin - 1 && paginas.length < 60) {
      var repite = paginas.length && cortes.tabla &&
        desde > cortes.tabla.abajo - 1 && desde < cortes.tabla.fin - 1;
      var arriba = paginas.length ? margen + (repite ? cortes.tabla.abajo - cortes.tabla.arriba : 0) : 0;
      var cabe = altoPagina - arriba - margen;           // el margen de abajo (y el número de hoja)
      var hasta;
      if (tope - desde <= altoPagina - arriba) {
        hasta = cortes.fin;                              // lo que queda entra en esta hoja
      } else {
        var limite = desde + cabe;
        hasta = mejor(cortes.enteros, limite);
        // Si respetar el bloque entero deja media hoja en blanco, se parte por sus líneas.
        if (!hasta || limite - hasta > cabe * 0.4) hasta = Math.max(hasta, mejor(cortes.finos, limite));
        if (!hasta) hasta = limite;
      }
      paginas.push({ desde: desde, hasta: hasta, arriba: arriba, cabecera: !!repite });
      desde = hasta;
    }
    return paginas.length ? paginas : [{ desde: 0, hasta: cortes.fin, arriba: 0, cabecera: false }];
  }

  // Dibuja la hoja de la cotización en un canvas. Devuelve una promesa con
  // { canvas, ancho, alto, cortes } (ancho y alto en píxeles CSS, sin la escala).
  function hojaACanvas(html) {
    var caja = document.createElement('div');
    caja.setAttribute('aria-hidden', 'true');
    caja.style.cssText = 'position:fixed;left:-10000px;top:0;visibility:hidden;';
    caja.innerHTML = html;
    document.body.appendChild(caja);

    var hoja = caja.querySelector('.hoja');
    if (!hoja) {
      caja.remove();
      return Promise.reject(new Error('No hay hoja que descargar.'));
    }
    hoja.style.boxShadow = 'none';
    hoja.style.margin = '0';
    var ancho = Math.ceil(hoja.offsetWidth);
    var alto = Math.ceil(hoja.offsetHeight);
    var cortes = medirCortes(hoja);

    var copia = hoja.cloneNode(true);
    // El SVG no hereda la tipografía del <body>: se le pasa la que usa la página.
    copia.style.fontFamily = window.getComputedStyle(hoja).fontFamily;
    caja.remove();

    return incrustarImagenes(copia).then(function () {
      // El CSS va dentro de un <style> XML: & y < se escapan para que el SVG sea válido.
      var css = cssDeLaPagina().replace(/&/g, '&amp;').replace(/</g, '&lt;');
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + ancho + '" height="' + alto + '">' +
        '<foreignObject x="0" y="0" width="' + ancho + '" height="' + alto + '">' +
          '<div xmlns="http://www.w3.org/1999/xhtml"><style>' + css + '</style>' +
            new XMLSerializer().serializeToString(copia) +
          '</div>' +
        '</foreignObject></svg>';

      return new Promise(function (resolver, rechazar) {
        var imagen = new Image();
        imagen.onload = function () {
          var canvas = document.createElement('canvas');
          canvas.width = ancho * ESCALA_DESCARGA;
          canvas.height = alto * ESCALA_DESCARGA;
          var ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(imagen, 0, 0, canvas.width, canvas.height);
          resolver({ canvas: canvas, ancho: ancho, alto: alto, cortes: cortes });
        };
        imagen.onerror = function () { rechazar(new Error('No se pudo dibujar la cotización.')); };
        imagen.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      });
    });
  }

  function canvasABlob(canvas, tipo, calidad) {
    return new Promise(function (resolver, rechazar) {
      try {
        canvas.toBlob(function (blob) {
          if (blob) resolver(blob); else rechazar(new Error('No se pudo generar el archivo.'));
        }, tipo, calidad);
      } catch (e) {
        rechazar(e);   // un canvas «manchado» (algunos navegadores) no se puede exportar
      }
    });
  }

  function aBytes(texto) {
    var bytes = new Uint8Array(texto.length);
    for (var i = 0; i < texto.length; i++) bytes[i] = texto.charCodeAt(i) & 255;
    return bytes;
  }

  // Un PDF mínimo: una página A4 por imagen JPEG, cada una a pantalla completa.
  // paginas = [{ jpeg: Uint8Array, ancho, alto }] (píxeles de la imagen).
  function armarPDF(paginas) {
    var partes = [];
    var largo = 0;
    var offsets = [];

    function escribir(dato) {
      var bytes = typeof dato === 'string' ? aBytes(dato) : dato;
      partes.push(bytes);
      largo += bytes.length;
    }
    function objeto(numero, cuerpo) {
      offsets[numero] = largo;
      escribir(numero + ' 0 obj\n');
      cuerpo();
      escribir('\nendobj\n');
    }

    // 1 = catálogo, 2 = lista de páginas y, por cada página, 3 objetos: la página,
    // su contenido y su imagen.
    var primeraPagina = 3;
    var kids = paginas.map(function (_, i) { return (primeraPagina + i * 3) + ' 0 R'; }).join(' ');

    escribir('%PDF-1.4\n');
    objeto(1, function () { escribir('<< /Type /Catalog /Pages 2 0 R >>'); });
    objeto(2, function () {
      escribir('<< /Type /Pages /Kids [' + kids + '] /Count ' + paginas.length + ' >>');
    });
    paginas.forEach(function (pagina, i) {
      var nPagina = primeraPagina + i * 3;
      var nContenido = nPagina + 1;
      var nImagen = nPagina + 2;
      var dibujo = 'q ' + A4_ANCHO_PT + ' 0 0 ' + A4_ALTO_PT + ' 0 0 cm /Im0 Do Q';
      objeto(nPagina, function () {
        escribir('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + A4_ANCHO_PT + ' ' + A4_ALTO_PT + ']' +
          ' /Resources << /XObject << /Im0 ' + nImagen + ' 0 R >> >> /Contents ' + nContenido + ' 0 R >>');
      });
      objeto(nContenido, function () {
        escribir('<< /Length ' + dibujo.length + ' >>\nstream\n' + dibujo + '\nendstream');
      });
      objeto(nImagen, function () {
        escribir('<< /Type /XObject /Subtype /Image /Width ' + pagina.ancho + ' /Height ' + pagina.alto +
          ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' +
          pagina.jpeg.length + ' >>\nstream\n');
        escribir(pagina.jpeg);
        escribir('\nendstream');
      });
    });

    var total = primeraPagina + paginas.length * 3;
    var xref = largo;
    var tabla = 'xref\n0 ' + total + '\n0000000000 65535 f \n';
    for (var n = 1; n < total; n++) tabla += ('0000000000' + offsets[n]).slice(-10) + ' 00000 n \n';
    escribir(tabla + 'trailer\n<< /Size ' + total + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF');
    return new Blob(partes, { type: 'application/pdf' });
  }

  // Arma las hojas A4 (la proporción A4 sobre su ancho) con los cortes planeados y las
  // pasa a JPEG. En las hojas siguientes repite el encabezado de la tabla y, si hay más
  // de una, numera cada hoja.
  function canvasAPaginas(canvas, cortes) {
    var E = ESCALA_DESCARGA;
    var altoPagina = Math.round(canvas.width * A4_ALTO_PT / A4_ANCHO_PT);
    var plan = planearPaginas(cortes, altoPagina / E);
    return Promise.all(plan.map(function (hoja, indice) {
      var trozo = document.createElement('canvas');
      trozo.width = canvas.width;
      trozo.height = altoPagina;
      var ctx = trozo.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, trozo.width, trozo.height);
      function pegar(desde, alto, y) {
        var origen = Math.round(desde * E);
        var cuanto = Math.min(Math.round(alto * E), canvas.height - origen, altoPagina - Math.round(y * E));
        if (cuanto > 0) {
          ctx.drawImage(canvas, 0, origen, canvas.width, cuanto, 0, Math.round(y * E), canvas.width, cuanto);
        }
      }
      if (hoja.cabecera) {
        var altoCab = cortes.tabla.abajo - cortes.tabla.arriba;
        pegar(cortes.tabla.arriba, altoCab, hoja.arriba - altoCab);
      }
      pegar(hoja.desde, hoja.hasta - hoja.desde, hoja.arriba);
      if (plan.length > 1) {
        ctx.fillStyle = '#64748b';
        ctx.font = (11 * E) + 'px sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText('Hoja ' + (indice + 1) + ' de ' + plan.length, canvas.width - cortes.margen * E,
          altoPagina - 14 * E);
      }
      return canvasABlob(trozo, 'image/jpeg', 0.92).then(function (blob) {
        return blob.arrayBuffer();
      }).then(function (buffer) {
        return { jpeg: new Uint8Array(buffer), ancho: trozo.width, alto: trozo.height };
      });
    }));
  }

  // El archivo de la cotización: promesa con { blob, nombre }. formato = 'pdf' | 'png'.
  function archivo(fuente, formato) {
    var origen = fuente || {};
    var items = origen.items || window.Cart.getItems();
    var meta = origen.meta || window.Cart.getMeta();
    if (!items.length) return Promise.reject(new Error('No hay productos que descargar.'));

    var esPDF = formato !== 'png';
    var nombre = nombreArchivo(meta) + (esPDF ? '.pdf' : '.png');
    return hojaACanvas(documento({ meta: meta, items: items }, 'cotizacion-hoja-descarga'))
      .then(function (dibujo) {
        if (!esPDF) {
          return canvasABlob(dibujo.canvas, 'image/png').then(function (blob) {
            return { blob: blob, nombre: nombre };
          });
        }
        return canvasAPaginas(dibujo.canvas, dibujo.cortes).then(function (paginas) {
          return { blob: armarPDF(paginas), nombre: nombre };
        });
      });
  }

  // Baja el archivo solo: crea la cotización en PDF o PNG y la entrega al navegador.
  function descargar(fuente, formato) {
    return archivo(fuente, formato).then(function (res) {
      var url = URL.createObjectURL(res.blob);
      var enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = res.nombre;
      enlace.style.display = 'none';
      document.body.appendChild(enlace);
      enlace.click();
      enlace.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
      return res.nombre;
    });
  }

  // Las imágenes (logos) de las líneas de una tarjeta: viven como archivos de la tarjeta
  // con el nombre «Logo - <título>.<ext>». Devuelve una promesa con las líneas, cada una
  // con su `imagen` (data URL) cuando la encuentra. Si algo falla, devuelve las líneas
  // tal cual: la hoja sale igual, sólo sin la imagen.
  function leerComoData(blob) {
    return new Promise(function (resolver, rechazar) {
      var lector = new FileReader();
      lector.onload = function () { resolver(String(lector.result)); };
      lector.onerror = function () { rechazar(new Error('No se pudo leer el archivo.')); };
      lector.readAsDataURL(blob);
    });
  }

  function nombreDeLogo(titulo) {
    return 'Logo - ' + String(titulo || '').replace(/[\\/]/g, '-');
  }

  // La foto de un concepto de la cotización manual: «Foto - <título> - <concepto>».
  function nombreDeFoto(titulo, concepto) {
    return ('Foto - ' + String(titulo || '') + ' - ' + String(concepto || '')).replace(/[\\/]/g, '-');
  }

  // El archivo de imagen de la tarjeta que se llama `base` (sin extensión). Si hay
  // varios (se volvió a subir), el último.
  function imagenDe(archivos, base) {
    base = base.toLowerCase();
    var hallados = archivos.filter(function (x) {
      return String(x.nombre || '').toLowerCase().indexOf(base + '.') === 0 && /^image\//.test(x.tipo);
    });
    return hallados[hallados.length - 1] || null;
  }

  function copiaCon(obj, clave, valor) {
    var copia = {};
    Object.keys(obj).forEach(function (k) { copia[k] = obj[k]; });
    copia[clave] = valor;
    return copia;
  }

  // Las fotos de los conceptos de una línea manual (las que no trae ya).
  function fotosDeConceptos(item, archivos) {
    var det = item.detalles || [];
    var hayAlguna = false;
    return Promise.all(det.map(function (d) {
      if (d.imagen || !d.label) return Promise.resolve(d);
      var a = imagenDe(archivos, nombreDeFoto(item.titulo, d.label));
      if (!a) return Promise.resolve(d);
      return window.Api.archivoBlob(a.id).then(leerComoData).then(function (data) {
        hayAlguna = true;
        return copiaCon(d, 'imagen', data);
      }, function () { return d; });
    })).then(function (detalles) {
      return hayAlguna ? copiaCon(item, 'detalles', detalles) : item;
    });
  }

  function conImagenes(tarjeta) {
    var items = (tarjeta && tarjeta.items) || [];
    var archivos = (tarjeta && tarjeta.archivos) || [];
    return Promise.all(items.map(function (item) {
      if (window.Api && Utils.normalize(item.tipo) === window.PO.TIPO_MANUAL) {
        return fotosDeConceptos(item, archivos);
      }
      if (item.imagen || !window.Api || Utils.normalize(item.tipo) !== window.PO.TIPO_LLAVERO_LOGO) {
        return Promise.resolve(item);
      }
      var base = nombreDeLogo(item.titulo).toLowerCase();
      var a = archivos.filter(function (x) {
        return String(x.nombre || '').toLowerCase().indexOf(base + '.') === 0 && /^image\//.test(x.tipo);
      })[0];
      if (!a) return Promise.resolve(item);
      return window.Api.archivoBlob(a.id).then(leerComoData).then(function (data) {
        var copia = {};
        Object.keys(item).forEach(function (k) { copia[k] = item[k]; });
        copia.imagen = data;
        return copia;
      }, function () { return item; });
    }));
  }

  window.PDF = {
    conImagenes: conImagenes,
    nombreDeLogo: nombreDeLogo,
    nombreDeFoto: nombreDeFoto,
    archivo: archivo,
    descargar: descargar,
    getNegocio: getNegocio,
    documento: documento,
    documentoPO: documentoPO,
    encajarHoja: encajarHoja,
    ver: ver,
    verPO: verPO,
    imprimir: imprimir,
    imprimirPO: imprimirPO,
    nombreArchivo: nombreArchivo,
    nombreArchivoPO: nombreArchivoPO,
    folioTexto: folioTexto,
    fechaTexto: fechaTexto
  };

})();
