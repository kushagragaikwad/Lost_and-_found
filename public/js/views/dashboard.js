import { api } from '../api.js';
import { clearEl, countUp, emptyState, formatDate, h, itemThumbnail, statusPill } from '../ui.js';
import { MATCH_DISCLAIMER } from '../strings.js';

export async function renderDashboard(root, user) {
  clearEl(root);
  root.className = 'app-content view-enter';

  // Blurred poster-end.jpg welcome banner (Override 6)
  const banner = h('section', { class: 'dash-banner' }, [
    h('img', { src: '/media/poster-end.jpg', alt: '', class: 'dash-banner-bg' }),
    h('div', { class: 'dash-banner-inner' }, [
      h('div', {}, [
        h('h1', { class: 'page-title' }, `Welcome back, ${user.name.split(' ')[0]}`),
        h(
          'p',
          { class: 'page-sub' },
          `${user.department || 'Medicaps University'} · ${
            user.role === 'admin' ? 'Administrator' : user.role === 'security' ? 'Security' : 'Student'
          } portal`,
        ),
      ]),
      h('div', { style: { display: 'flex', gap: '10px', flexWrap: 'wrap' } }, [
        h('a', { href: '#/report/lost', class: 'btn btn-peach' }, 'Report Lost Item'),
        h('a', { href: '#/report/found', class: 'btn btn-ice' }, 'Report Found Item'),
        h('a', { href: '#/search', class: 'btn btn-outline' }, 'Search Items'),
      ]),
    ]),
  ]);

  const kpiGrid = h('div', { class: 'kpi-grid' });
  const kpiDefs = [
    { key: 'lost', label: 'My active lost' },
    { key: 'found', label: 'My active found' },
    { key: 'claims', label: 'Pending claims' },
    { key: 'notifs', label: 'Unread alerts' },
  ];
  const kpiVals = {};
  for (const k of kpiDefs) {
    const valEl = h('div', { class: 'kpi-val tabular-nums' }, '—');
    kpiVals[k.key] = valEl;
    kpiGrid.appendChild(h('div', { class: 'kpi-card' }, [h('div', { class: 'kpi-label' }, k.label), valEl]));
  }

  const matchesSection = h('section', { style: { marginBottom: '26px' } }, [
    h('div', { class: 'page-head', style: { marginBottom: '12px' } }, [
      h('div', {}, [
        h('h2', { style: { margin: 0, fontSize: '20px', fontWeight: 600 } }, 'Possible matches for you'),
        h('p', { class: 'page-sub' }, MATCH_DISCLAIMER),
      ]),
    ]),
    h('div', { id: 'dash-matches-slot' }, [h('div', { class: 'skeleton', style: { height: '120px' } })]),
  ]);

  const recentSection = h('section', {}, [
    h('div', { class: 'page-head', style: { marginBottom: '12px' } }, [
      h('h2', { style: { margin: 0, fontSize: '20px', fontWeight: 600 } }, 'Recent campus reports'),
      h('a', { href: '#/search', class: 'btn btn-outline btn-sm' }, 'Browse all'),
    ]),
    h('div', { id: 'dash-recent-slot', class: 'items-grid' }, [
      h('div', { class: 'skeleton', style: { height: '240px' } }),
      h('div', { class: 'skeleton', style: { height: '240px' } }),
      h('div', { class: 'skeleton', style: { height: '240px' } }),
    ]),
  ]);

  root.append(banner, kpiGrid, matchesSection, recentSection);

  try {
    const [mineData, claimsData, notifsData, searchData] = await Promise.all([
      api.get('/api/items/mine'),
      api.get('/api/claims/mine'),
      api.get('/api/notifications?unread_only=true'),
      api.get('/api/search?page_size=6'),
    ]);

    const myItems = mineData.items || [];
    const activeLost = myItems.filter((i) => i.type === 'lost' && ['active', 'matched'].includes(i.status));
    const activeFound = myItems.filter((i) => i.type === 'found' && ['active', 'matched'].includes(i.status));
    const pendingClaims = (claimsData.claims || []).filter((c) => c.status === 'pending');

    countUp(kpiVals.lost, activeLost.length);
    countUp(kpiVals.found, activeFound.length);
    countUp(kpiVals.claims, pendingClaims.length);
    countUp(kpiVals.notifs, (notifsData.notifications || []).length);

    // Fetch possible matches for lost items
    const matchSlot = document.getElementById('dash-matches-slot');
    if (matchSlot) {
      clearEl(matchSlot);
      const matchedLost = activeLost.filter((i) => Number(i.match_count) > 0).slice(0, 3);
      if (matchedLost.length === 0) {
        matchSlot.appendChild(
          emptyState(
            'No possible matches yet',
            'When you report a lost item, Findwell checks new found reports by category, title, location, and date.',
            'Report a Lost Item',
            '#/report/lost',
          ),
        );
      } else {
        const matchResults = await Promise.all(matchedLost.map((i) => api.get(`/api/items/${i.id}/matches`)));
        const grid = h('div', { class: 'items-grid' });
        matchedLost.forEach((lostItem, idx) => {
          const m = (matchResults[idx]?.matches || [])[0];
          if (!m) return;
          grid.appendChild(
            h('a', { href: `#/item/${lostItem.id}`, class: 'card', style: { display: 'flex', flexDirection: 'column', gap: '8px' } }, [
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } }, [
                h('span', { class: 'status-pill status-matched' }, `${m.score}% match score`),
                h('span', { style: { fontSize: '12px', color: 'var(--sub)' } }, formatDate(m.match_date)),
              ]),
              h('div', { style: { fontWeight: 600, fontSize: '15.5px' } }, `${lostItem.name} ↔ ${m.match_name}`),
              h('div', { style: { fontSize: '13px', color: 'var(--sub)' } }, (m.reasons || []).slice(0, 2).join(' · ')),
            ]),
          );
        });
        matchSlot.appendChild(grid);
      }
    }

    const recentSlot = document.getElementById('dash-recent-slot');
    if (recentSlot) {
      clearEl(recentSlot);
      for (const item of searchData.items || []) {
        recentSlot.appendChild(
          h('a', { href: `#/item/${item.id}`, class: 'item-card' }, [
            itemThumbnail(item),
            h('div', { class: 'item-card-body' }, [
              h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center' } }, [
                statusPill(item.type),
                item.status !== 'active' ? statusPill(item.status) : null,
              ]),
              h('h3', { class: 'item-card-title' }, item.name),
              h('div', { class: 'item-card-meta' }, `${item.location} · ${formatDate(item.event_date)}`),
            ]),
          ]),
        );
      }
    }
  } catch (err) {
    root.appendChild(h('div', { class: 'card' }, err.message || 'Unable to load dashboard.'));
  }
}
