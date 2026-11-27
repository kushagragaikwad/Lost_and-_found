import { clearCachedMe, setMemoryToken } from './api.js';

export function resolveNextDest(nextHash, user) {
  if (
    typeof nextHash === 'string' &&
    nextHash.startsWith('#/') &&
    nextHash !== '#/' &&
    !nextHash.startsWith('#/login') &&
    !nextHash.startsWith('#/register')
  ) {
    return `/app${nextHash}`;
  }
  return user?.role === 'admin' ? '/app#/admin' : '/app#/dashboard';
}

export async function completeAuthTransition(data, nextHash) {
  if (data?.token) setMemoryToken(data.token);
  clearCachedMe();
  const dest = resolveNextDest(nextHash, data?.user);

  // Verify whether the HttpOnly session cookie persisted (browsers inside cross-site iframes may block 3P cookies).
  let cookieWorked = false;
  try {
    const res = await fetch('/api/auth/me', { credentials: 'include', cache: 'no-store' });
    if (res.ok) {
      const me = await res.json();
      cookieWorked = Boolean(me && me.authenticated);
    }
  } catch {
    cookieWorked = false;
  }

  if (cookieWorked) {
    window.location.href = dest;
    return;
  }

  // Fallback for 3P-cookie-blocked iframes: hydrate /app SPA in-place so the Bearer token stays safely in JS memory.
  try {
    const appRes = await fetch('/app', { credentials: 'include', cache: 'no-store' });
    if (!appRes.ok) throw new Error('Unable to load workspace');
    const html = await appRes.text();
    const doc = new DOMParser().parseFromString(html, 'text/html');

    // Load /css/app.css before removing auth.css so there is no unstyled flash.
    await new Promise((resolve) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = '/css/app.css';
      link.onload = resolve;
      link.onerror = resolve;
      document.head.appendChild(link);
    });
    document.querySelectorAll('link[href*="/css/auth.css"]').forEach((el) => el.remove());

    document.title = doc.title || 'Findwell Workspace — Medicaps University';
    document.body.innerHTML = '';
    for (const node of [...doc.body.childNodes]) {
      if (node.nodeName === 'SCRIPT') continue;
      document.body.appendChild(document.importNode(node, true));
    }

    window.__FW_BOOTSTRAP = {
      token: data?.token || null,
      user: data?.user || null,
    };
    history.replaceState(null, '', dest);
    await import(`/js/router.js?v=${Date.now()}`);
  } catch {
    window.location.href = dest;
  }
}
