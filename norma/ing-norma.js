/* =========================================================================
   NORMA DE EMISIÓN PDF ING — fuente única (Rev. A, 16-12-2026)
   La cargan Mesa de Cálculo, POWER, Revisor, Cotizador y Firmar.
   Para cambiar el pie, la dirección, el teléfono o el nombre en TODAS las apps se edita solo N, aquí abajo.
   Cada app lleva una copia de respaldo por si este archivo no carga (sin conexión en el primer uso).
   La imagen de la firma NO está aquí: sigue en la cuenta de POWER (cotizador_config/firma).
   ========================================================================= */
(function (g) {
  'use strict';
  var N = {
    version: 'A-20261216',
    empresa: 'ING ESTRUCTURAL — Proyectos Civiles e Industriales',
    direccion: 'Angol 47, of. 404, Concepción · +56 9 9884 7164',
    personal: 'J. GERMÁN AGUILERA HAFNER — Ingeniero Civil',   // reemplaza a «empresa» en las boletas de honorarios
    firma: ['J. GERMÁN AGUILERA HAFNER', 'Ingeniero Civil', 'ING Estructural'],
    autor: 'ING Estructural',
    papel: 'letter',
    azul: '#1F3864'
  };
  function css(t) { return '"' + String(t).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"'; }
  /* cajas de margen de @page: empresa y dirección a la izquierda, «Página X de Y» a la derecha */
  N.cajas = function (linea1, pt) {
    var f = 'font-family:Arial,Helvetica,sans-serif;font-size:' + (pt || 8) + 'pt;color:' + N.azul + ';border-top:1px solid ' + N.azul + ';vertical-align:top;padding-top:1.5mm;';
    return '@bottom-left{content:' + css(linea1 || N.empresa) + ' "\\A " ' + css(N.direccion) + ';white-space:pre;font-weight:bold;' + f + '}' +
      '@bottom-center{content:"";border-top:1px solid ' + N.azul + '}' +
      '@bottom-right{content:"Página " counter(page) " de " counter(pages);' + f + '}';
  };
  /* pone o cambia una regla @page de la página; selector: '' o el nombre de una hoja (p. ej. 'hojaING') */
  N.hoja = function (id, selector, medidas, linea1, pt) {
    var s = document.getElementById(id);
    if (!s) { s = document.createElement('style'); s.id = id; document.head.appendChild(s); }
    s.textContent = '@page ' + (selector || '') + '{' + medidas + N.cajas(linea1, pt) + '}';
  };
  g.ING_NORMA = N;
})(window);
