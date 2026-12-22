// Leitor de extrato Bradesco (PDF) -> lançamentos. Usado no navegador e no teste em Node.
var PixCore = (function () {
  var RVAL = /^\d{1,3}(?:\.\d{3})*,\d{2}$/, RDATE = /^\d{2}\/\d{2}\/\d{4}$/;
  function num(s) { return parseFloat(s.replace(/\./g, '').replace(',', '.')); }

  async function readPdf(pdfjs, bytes) {
    var doc = await pdfjs.getDocument({ data: bytes }).promise, pages = [];
    for (var n = 1; n <= doc.numPages; n++) {
      var p = await doc.getPage(n), h = p.getViewport({ scale: 1 }).height, tc = await p.getTextContent();
      pages.push(tc.items.filter(function (i) { return i.str && i.str.trim(); })
        .map(function (i) { return { s: i.str.trim(), x: i.transform[4], y: h - i.transform[5] }; }));
    }
    return pages;
  }

  function parse(pages) {
    var tx = [];
    pages.forEach(function (items, pi) {
      var anchors = [], desc = [], dates = [];
      items.forEach(function (it) {
        if (RDATE.test(it.s) && it.x < 135) { dates.push(it); return; }
        if (it.x >= 280) {
          it.s.split(/\s+/).forEach(function (tok) {
            var a = anchors.find(function (a) { return Math.abs(a.y - it.y) < 3; });
            if (!a) { a = { y: it.y, val: '', doc: '', lines: [], page: pi + 1 }; anchors.push(a); }
            if (RVAL.test(tok)) a.val = tok; else if (/^\d+$/.test(tok)) a.doc = tok;
          });
          return;
        }
        desc.push(it);
      });
      anchors = anchors.filter(function (a) { return a.val; }).sort(function (a, b) { return a.y - b.y; });
      if (!anchors.length) { tx.push([]); return; }
      function near(y) { return anchors.reduce(function (b, a) { return Math.abs(a.y - y) < Math.abs(b.y - y) ? a : b; }); }
      desc.sort(function (a, b) { return a.y - b.y || a.x - b.x; }).forEach(function (d) { near(d.y).lines.push({ y: d.y, x: d.x, s: d.s }); });
      dates.forEach(function (d) { near(d.y).date = d.s; });
      tx.push(anchors);
    });
    // Corrige descrições cortadas na troca de página (blocos são centrados no valor)
    function split(a) {
      var ab = a.lines.filter(function (l) { return l.y < a.y - 3; }).sort(function (p, q) { return p.y - q.y; });
      var be = a.lines.filter(function (l) { return l.y > a.y + 3; }).sort(function (p, q) { return p.y - q.y; });
      return [ab, be];
    }
    for (var i = 1; i < tx.length; i++) {
      if (!tx[i].length || !tx[i - 1].length) continue;
      var f = tx[i][0], last = tx[i - 1][tx[i - 1].length - 1];
      var s1 = split(f), e1 = s1[0].length - s1[1].length, mv1 = e1 > 0 ? s1[0].slice(0, e1) : [];
      var s2 = split(last), e2 = s2[1].length - s2[0].length, mv2 = e2 > 0 ? s2[1].slice(-e2) : [];
      mv1.forEach(function (l) { f.lines.splice(f.lines.indexOf(l), 1); last.lines.push({ y: 5000 + l.y, x: l.x, s: l.s }); });
      mv2.forEach(function (l) { last.lines.splice(last.lines.indexOf(l), 1); f.lines.push({ y: -5000 + l.y, x: l.x, s: l.s }); });
    }
    var out = [], cur = '';
    tx.forEach(function (pg) {
      pg.forEach(function (a) {
        if (a.date) cur = a.date;
        var d = a.lines.sort(function (p, q) { return p.y - q.y || p.x - q.x; }).map(function (l) { return l.s; }).join(' ').replace(/\s+/g, ' ').trim();
        out.push(build(cur, a.doc, a.val, d, a.page));
      });
    });
    return out;
  }

  function build(credito, doc, val, desc, page) {
    var up = desc.toUpperCase(), isPix = up.indexOf('PIX RECEBIDO') >= 0, cielo = /CIELO/.test(up);
    var cat = isPix && !cielo && up.indexOf('AUTO POSTO DO') >= 0 ? 'pix' : isPix && !cielo ? 'terceiro' : 'outro';
    var venda = credito, m = up.match(/LT (\d{2})\/(\d{2})/);
    if (m && credito) {
      var y = +credito.slice(6), cm = +credito.slice(3, 5);
      if (+m[2] > cm) y--;
      venda = m[1] + '/' + m[2] + '/' + y;
    }
    var hora = '';
    if (doc && doc.length >= 2 && doc.length <= 7) {
      var t = doc.slice(0, -1).padStart(6, '0'), hh = +t.slice(0, 2), mm = +t.slice(2, 4), ss = +t.slice(4);
      if (hh < 24 && mm < 60 && ss < 60) hora = t.slice(0, 2) + ':' + t.slice(2, 4) + ':' + t.slice(4);
    }
    var rem = '';
    var r = desc.match(/REM:\s*(.*?)(?:\s+(?:LT\s+)?\d{2}\/\d{2})?$/i);
    if (r) rem = r[1].replace(/\s+LAGO LT.*$/i, ' LAGO').trim();
    if (cat === 'pix') rem = 'AUTO POSTO DO LAGO';
    return { credito: credito, venda: venda, hora: hora, doc: doc, val: val, v: num(val), desc: desc, rem: rem, cat: cat, page: page,
      key: credito + '|' + doc + '|' + val };
  }

  return { readPdf: readPdf, parse: parse };
})();
if (typeof module !== 'undefined') module.exports = PixCore;
