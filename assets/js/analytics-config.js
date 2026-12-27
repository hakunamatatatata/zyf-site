// Only the Supabase project URL and its publishable key belong here.
// The optional local server uses a separate database and only listens on loopback.
(() => {
  const local = ['127.0.0.1', 'localhost'].includes(location.hostname) &&
    ['8000', '8010'].includes(location.port) && location.protocol === 'http:';
  const project = { url: '', key: '' };
  window.ZYF_ANALYTICS = Object.freeze(local
    ? { url: 'http://127.0.0.1:8010', key: 'local-preview', local: true }
    : project);
})();
