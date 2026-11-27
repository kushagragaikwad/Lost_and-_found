import { api, clearCachedMe, setMemoryToken } from './api.js';
import { clearEl, h, openModal } from './ui.js';
import { renderDashboard } from './views/dashboard.js';
import { renderReport } from './views/report.js';
import { renderSearch } from './views/search.js';
import { renderItemDetail } from './views/item.js';
import { renderMine } from './views/mine.js';
import { renderClaims } from './views/claims.js';
import { renderStaffClaims } from './views/staff.js';
import { renderNotifications } from './views/notifications.js';
import { renderProfile } from './views/profile.js';
import { renderAdmin } from './views/admin.js';

let currentUser = null;
let themeDark = false;

const SUN_SVG =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>';
const MOON_SVG =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';

function applyTheme(dark) {
  themeDark = dark;
  document.documentElement.classList.toggle('dark', dark);
  localStorage.setItem('fw_theme', dark ? 'dark' : 'light');
  const btn = document.getElementById('theme-toggle');
  if (btn) {
    btn.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
    btn.setAttribute('title', dark ? 'Switch to light mode' : 'Switch to dark mode');
    btn.innerHTML = dark ? SUN_SVG : MOON_SVG;
  }
}

function parseRoute() {
  const raw = window.location.hash || '#/dashboard';
  const [pathPart, qsPart = ''] = raw.slice(1).split('?');
  return {
    path: pathPart || '/dashboard',
    params: new URLSearchParams(qsPart),
  };
}

function isPublicRoute(path) {
  return path === '/search' || path.startsWith('/item/');
}

function buildSidebar(user, activePath) {
  const nav = document.getElementById('sidebar-nav');
  if (!nav) return;
  clearEl(nav);

  const links = [
    { href: '#/dashboard', label: 'Dashboard', match: '/dashboard' },
    { href: '#/search', label: 'Search Items', match: '/search' },
    { href: '#/report/lost', label: 'Report Lost', match: '/report/lost' },
    { href: '#/report/found', label: 'Report Found', match: '/report/found' },
    { href: '#/mine', label: 'My Reports', match: '/mine' },
    { href: '#/claims', label: 'My Claims', match: '/claims' },
    { href: '#/notifications', label: 'Notifications', match: '/notifications' },
    { href: '#/profile', label: 'Profile', match: '/profile' },
  ];

  for (const l of links) {
    nav.appendChild(
      h('a', { href: l.href, class: `app-nav-item ${activePath === l.match ? 'is-active' : ''}` }, l.label),
    );
  }

  if (user && (user.role === 'security' || user.role === 'admin')) {
    nav.appendChild(h('div', { class: 'app-nav-section' }, 'Verification'));
    nav.appendChild(
      h('a', { href: '#/staff/claims', class: `app-nav-item ${activePath === '/staff/claims' ? 'is-active' : ''}` }, 'Claims Queue'),
    );
  }
  if (user && user.role === 'admin') {
    nav.appendChild(h('div', { class: 'app-nav-section' }, 'Administration'));
    nav.appendChild(
      h('a', { href: '#/admin', class: `app-nav-item ${activePath === '/admin' ? 'is-active' : ''}` }, 'Admin Console'),
    );
  }

  document.querySelectorAll('.mobile-tab').forEach((t) => {
    const href = t.getAttribute('href') || '';
    t.classList.toggle('is-active', href === `#${activePath}`);
  });
}

async function refreshUnreadBadge() {
  if (!currentUser) return;
  try {
    const res = await api.get('/api/notifications/unread-count');
    const badge = document.getElementById('notif-badge');
    if (badge) {
      badge.textContent = String(res.count || 0);
      badge.hidden = !res.count;
    }
  } catch {
    // ignore transient poll errors
  }
}

function openCommandPalette() {
  const inp = h('input', { class: 'input', placeholder: 'Type a command or item keyword...' });
  const list = h('div', { style: { display: 'grid', gap: '6px', marginTop: '12px' } });
  const commands = [
    { label: 'Go to Dashboard', action: () => (window.location.hash = '#/dashboard') },
    { label: 'Search Lost & Found Items', action: () => (window.location.hash = '#/search') },
    { label: 'Report a Lost Item', action: () => (window.location.hash = '#/report/lost') },
    { label: 'Report a Found Item', action: () => (window.location.hash = '#/report/found') },
    { label: 'My Reports', action: () => (window.location.hash = '#/mine') },
    { label: 'My Claims', action: () => (window.location.hash = '#/claims') },
    { label: 'Toggle Light / Dark theme', action: () => applyTheme(!themeDark) },
  ];
  if (currentUser && (currentUser.role === 'security' || currentUser.role === 'admin')) {
    commands.push({ label: 'Staff Claim Verification Queue', action: () => (window.location.hash = '#/staff/claims') });
  }
  if (currentUser && currentUser.role === 'admin') {
    commands.push({ label: 'Admin Console', action: () => (window.location.hash = '#/admin') });
  }

  const modal = openModal('Quick Jump', h('div', {}, [inp, list]));
  function drawList() {
    clearEl(list);
    const q = inp.value.trim().toLowerCase();
    for (const c of commands.filter((x) => x.label.toLowerCase().includes(q))) {
      list.appendChild(
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn-outline',
            style: { justifyContent: 'flex-start' },
            onClick: () => {
              modal.close();
              c.action();
            },
          },
          c.label,
        ),
      );
    }
    if (q.length >= 2) {
      list.appendChild(
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn-primary',
            onClick: () => {
              modal.close();
              window.location.hash = `#/search?q=${encodeURIComponent(inp.value.trim())}`;
            },
          },
          `Search items for "${inp.value.trim()}"`,
        ),
      );
    }
  }
  inp.addEventListener('input', drawList);
  drawList();
  setTimeout(() => inp.focus(), 40);
}

async function route() {
  const { path, params } = parseRoute();
  if (!currentUser && !isPublicRoute(path)) {
    window.location.href = `/login?next=${encodeURIComponent(`#${path}${params.toString() ? `?${params.toString()}` : ''}`)}`;
    return;
  }

  const normalizedPath = path === '/report' ? '/report/lost' : path;
  buildSidebar(currentUser, normalizedPath);

  const root = document.getElementById('app-view');
  if (!root) return;

  if (normalizedPath === '/dashboard') {
    await renderDashboard(root, currentUser);
  } else if (normalizedPath === '/report/lost') {
    renderReport(root, currentUser, 'lost');
  } else if (normalizedPath === '/report/found') {
    renderReport(root, currentUser, 'found');
  } else if (normalizedPath === '/search') {
    await renderSearch(root, currentUser, params);
  } else if (normalizedPath.startsWith('/item/')) {
    const id = Number(normalizedPath.split('/')[2]);
    await renderItemDetail(root, currentUser, id);
  } else if (normalizedPath === '/mine') {
    await renderMine(root);
  } else if (normalizedPath === '/claims') {
    await renderClaims(root, currentUser);
  } else if (normalizedPath === '/staff/claims') {
    if (!currentUser || !['security', 'admin'].includes(currentUser.role)) {
      window.location.hash = '#/dashboard';
      return;
    }
    await renderStaffClaims(root);
  } else if (normalizedPath === '/notifications') {
    await renderNotifications(root, currentUser, refreshUnreadBadge);
  } else if (normalizedPath === '/profile') {
    renderProfile(root, currentUser, (u) => {
      currentUser = u;
      document.getElementById('user-name-label').textContent = u.name;
    });
  } else if (normalizedPath === '/admin') {
    if (!currentUser || currentUser.role !== 'admin') {
      window.location.hash = '#/dashboard';
      return;
    }
    await renderAdmin(root);
  } else {
    window.location.hash = currentUser ? '#/dashboard' : '#/search';
  }
}

async function init() {
  if (window.__FW_BOOTSTRAP && window.__FW_BOOTSTRAP.token) {
    setMemoryToken(window.__FW_BOOTSTRAP.token);
    delete window.__FW_BOOTSTRAP;
  }
  currentUser = await api.getMe(true);

  // Saved theme or admin dark default
  const savedTheme = localStorage.getItem('fw_theme');
  if (savedTheme) {
    applyTheme(savedTheme === 'dark');
  } else if (currentUser && currentUser.role === 'admin') {
    applyTheme(true);
  }

  const userBtn = document.getElementById('user-menu-btn');
  const userLabel = document.getElementById('user-name-label');
  if (currentUser) {
    userLabel.textContent = currentUser.name.split(' ')[0];
  } else {
    userLabel.textContent = 'Sign in';
    userBtn.addEventListener('click', (e) => {
      e.stopImmediatePropagation();
      window.location.href = `/login?next=${encodeURIComponent(window.location.hash || '#/dashboard')}`;
    });
  }

  document.getElementById('theme-toggle').addEventListener('click', () => applyTheme(!themeDark));

  // Top global search
  const topSearch = document.getElementById('global-search-input');
  topSearch.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      window.location.hash = `#/search?q=${encodeURIComponent(topSearch.value.trim())}`;
    }
  });

  // Keyboard shortcuts ('/' focus search, Cmd/Ctrl+K command palette)
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openCommandPalette();
    } else if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName || '')) {
      e.preventDefault();
      topSearch.focus();
    }
  });

  // Notification dropdown
  const notifBtn = document.getElementById('notif-btn');
  const notifDrop = document.getElementById('notif-dropdown');
  notifBtn.addEventListener('click', async () => {
    if (!currentUser) {
      window.location.href = '/login';
      return;
    }
    const open = notifDrop.hidden;
    notifDrop.hidden = !open;
    if (open) {
      clearEl(notifDrop);
      const data = await api.get('/api/notifications');
      const items = (data.notifications || []).slice(0, 6);
      if (items.length === 0) {
        notifDrop.appendChild(h('div', { style: { padding: '12px', fontSize: '13px', color: 'var(--sub)' } }, 'No notifications yet.'));
      } else {
        for (const n of items) {
          notifDrop.appendChild(
            h(
              'a',
              {
                href: n.link.startsWith('/app') ? n.link.slice(4) : n.link,
                style: { display: 'block', padding: '9px 10px', borderRadius: '10px', fontSize: '13px', background: n.is_read ? 'transparent' : 'var(--surface-2)', marginBottom: '4px' },
                onClick: async () => {
                  notifDrop.hidden = true;
                  if (!n.is_read) {
                    await api.post(`/api/notifications/${n.id}/read`, {});
                    refreshUnreadBadge();
                  }
                },
              },
              [h('div', { style: { fontWeight: 600 } }, n.title), h('div', { style: { fontSize: '12px', color: 'var(--sub)' } }, n.body)],
            ),
          );
        }
      }
      notifDrop.appendChild(
        h('a', { href: '#/notifications', class: 'btn btn-outline btn-sm', style: { width: '100%', marginTop: '6px' }, onClick: () => (notifDrop.hidden = true) }, 'View all notifications'),
      );
    }
  });

  // User dropdown
  const userDrop = document.getElementById('user-dropdown');
  if (currentUser) {
    const signOutBtn = document.getElementById('menu-signout');
    if (['security', 'admin'].includes(currentUser.role)) {
      userDrop.insertBefore(
        h(
          'a',
          {
            href: '#/staff/claims',
            class: 'app-nav-item',
            onClick: () => {
              userDrop.hidden = true;
            },
          },
          'Claims Queue',
        ),
        signOutBtn,
      );
    }
    if (currentUser.role === 'admin') {
      userDrop.insertBefore(
        h(
          'a',
          {
            href: '#/admin',
            class: 'app-nav-item',
            onClick: () => {
              userDrop.hidden = true;
            },
          },
          'Admin Console',
        ),
        signOutBtn,
      );
    }
    userBtn.addEventListener('click', () => {
      userDrop.hidden = !userDrop.hidden;
    });
    signOutBtn.addEventListener('click', async () => {
      await api.post('/api/auth/logout', {});
      setMemoryToken(null);
      clearCachedMe();
      window.location.href = '/login';
    });
  }

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#notif-wrap')) notifDrop.hidden = true;
    if (!e.target.closest('#user-wrap')) userDrop.hidden = true;
  });

  // Poll unread count every 20s when tab is visible
  refreshUnreadBadge();
  setInterval(() => {
    if (!document.hidden && currentUser) refreshUnreadBadge();
  }, 20000);

  window.addEventListener('hashchange', route);
  await route();
}

init();
