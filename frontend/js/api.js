const API_BASE = 'http://localhost:3000/api';

console.info('[Frontend] Use this URL: http://localhost:5173');
console.info(`[Frontend] Targeting backend: ${API_BASE}`);

// Quick health check to guide correct URL usage
(async () => {
  try {
    const r = await fetch(`${API_BASE}/health`, { credentials: 'include' });
    if (r.ok) console.info('[Frontend] Backend health OK');
    else console.warn('[Frontend] Backend health failed:', r.status);
  } catch (e) {
    console.warn('[Frontend] Cannot reach backend at', API_BASE);
    console.warn('Open the frontend at http://localhost:5173 and ensure backend runs at http://localhost:3000');
  }
})();

async function api(path, opts = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    method: opts.method || 'GET',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  if (!res.ok) throw new Error((await res.json()).error || 'Request failed');
  return res.json();
}

export { api, API_BASE };
