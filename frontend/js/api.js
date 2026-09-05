// fetch() wrappers for the server's four uniform full-file GET/POST resources.
(function () {
  window.App = window.App || {};

  const BASE = '/api';

  async function getResource(name) {
    const res = await fetch(`${BASE}/${name}`);
    if (!res.ok) throw new Error(`GET ${name} failed: ${res.status}`);
    return res.json();
  }

  async function postResource(name, data) {
    const res = await fetch(`${BASE}/${name}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error(`POST ${name} failed: ${res.status}`);
    return res.json();
  }

  App.api = { getResource, postResource };
})();
