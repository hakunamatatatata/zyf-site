/*
 * 旧站（Hugo Docura 主题）曾注册 /sw.js 做离线缓存。
 * 新版站点不再需要 Service Worker。
 *
 * 如果访客的浏览器里还留着旧版注册，浏览器会在访问时重新拉取这个文件。
 * 这里的激活逻辑会：清空旧缓存 → 注销自己 → 刷新已打开的页面，
 * 让老访客也能自动看到新版网站。
 */
self.addEventListener('install', function () {
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    (async function () {
      try {
        var keys = await caches.keys();
        await Promise.all(keys.map(function (key) { return caches.delete(key); }));
        await self.registration.unregister();
        var clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        clients.forEach(function (client) {
          if (client.navigate) client.navigate(client.url);
        });
      } catch (error) {
        /* nothing else to do – the old worker will still be replaced */
      }
    })()
  );
});
