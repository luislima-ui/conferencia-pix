// Deixa o app funcionando sem internet e recebe PDFs pelo "Compartilhar" do celular.
const V = 'conferencia-pix-v1';
const FILES = ['./', 'index.html', 'core.js', 'manifest.webmanifest', 'icon.svg',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
  'vendor/pdf.min.js', 'vendor/pdf.worker.min.js', 'vendor/jspdf.umd.min.js', 'vendor/jspdf.plugin.autotable.min.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== 'share').map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method === 'POST' && url.pathname.endsWith('/compartilhar')) {
    e.respondWith((async () => {
      const fd = await e.request.formData(), files = fd.getAll('pdf'), c = await caches.open('share');
      await Promise.all((await c.keys()).map(k => c.delete(k)));
      await Promise.all(files.map((f, i) => c.put('./recebido-' + i, new Response(f, { headers: { 'X-Nome': encodeURIComponent(f.name || 'extrato.pdf') } }))));
      return Response.redirect('./?recebido=' + files.length, 303);
    })());
    return;
  }
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Usa a versão salva na hora e atualiza em segundo plano quando houver internet.
  e.respondWith(caches.open(V).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
