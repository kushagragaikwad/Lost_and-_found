import { api } from '../api.js';
import { clearEl, countUp, formatDate, h, openModal, statusPill, toast } from '../ui.js';

function buildDonutSvg(byCategory) {
  const total = byCategory.reduce((acc, r) => acc + Number(r.count || 0), 0);
  if (total === 0) {
    return `<svg viewBox="0 0 140 140" width="140" height="140" aria-label="Items by category"><circle cx="70" cy="70" r="52" fill="none" stroke="currentColor" stroke-opacity="0.12" stroke-width="18"/><text x="70" y="75" text-anchor="middle" fill="currentColor" font-size="18" font-weight="600">0</text></svg>`;
  }
  const colors = { Electronics: '#BAD9E6', Documents: '#B0AEC6', Accessories: '#DDAD95', Others: '#BFD8CB' };
  const r = 52;
  const circ = 2 * Math.PI * r;
  let offset = 0;

  const circles = byCategory
    .map((c) => {
      const frac = Number(c.count || 0) / total;
      const len = frac * circ;
      const stroke = colors[c.category] || '#EBC9AE';
      const el = `<circle cx="70" cy="70" r="${r}" fill="none" stroke="${stroke}" stroke-width="18" stroke-dasharray="${len} ${circ - len}" stroke-dashoffset="${-offset}" transform="rotate(-90 70 70)"/>`;
      offset += len;
      return el;
    })
    .join('');

  return `<svg viewBox="0 0 140 140" width="140" height="140" aria-label="Items by category">${circles}<text x="70" y="75" text-anchor="middle" fill="currentColor" font-size="18" font-weight="600">${total}</text></svg>`;
}

function buildTrendSvg(trend) {
  const w = 360;
  const hgt = 130;
  if (!trend || trend.length === 0) {
    return `<svg viewBox="0 0 ${w} ${hgt}" width="100%" height="130"><text x="180" y="70" text-anchor="middle" fill="currentColor" font-size="12" opacity="0.6">No recent activity</text></svg>`;
  }
  const maxVal = Math.max(2, ...trend.map((d) => Math.max(Number(d.lost || 0), Number(d.found || 0))));
  const pts = (key) =>
    trend
      .map((d, i) => {
        const x = trend.length === 1 ? w / 2 : 16 + (i / (trend.length - 1)) * (w - 32);
        const y = hgt - 20 - (Number(d[key] || 0) / maxVal) * (hgt - 36);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  const midY = (hgt - 20 - 0.5 * (hgt - 36)).toFixed(1);
  return `<svg viewBox="0 0 ${w} ${hgt}" width="100%" height="130" aria-label="14-day report trend">
    <line x1="16" y1="16" x2="${w - 16}" y2="16" stroke="currentColor" stroke-opacity="0.08" stroke-dasharray="3 3"/>
    <line x1="16" y1="${midY}" x2="${w - 16}" y2="${midY}" stroke="currentColor" stroke-opacity="0.08" stroke-dasharray="3 3"/>
    <line x1="16" y1="${hgt - 20}" x2="${w - 16}" y2="${hgt - 20}" stroke="currentColor" stroke-opacity="0.14"/>
    <polyline fill="none" stroke="#DDAD95" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round" points="${pts('lost')}"/>
    <polyline fill="none" stroke="#BAD9E6" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round" points="${pts('found')}"/>
  </svg>`;
}

export async function renderAdmin(root) {
  clearEl(root);
  root.className = 'app-content view-enter';

  let tab = 'overview';
  const head = h('div', { class: 'page-head' }, [
    h('div', {}, [
      h('h1', { class: 'page-title' }, 'Administration Console'),
      h('p', { class: 'page-sub' }, 'Manage users, moderate reports, verify claims, inspect audit logs, and configure matching rules.'),
    ]),
    h('a', { href: '#/staff/claims', class: 'btn btn-ice btn-sm' }, 'Claims Verification Queue'),
  ]);

  const demoBanner = h('div', {
    class: 'card',
    hidden: true,
    style: { marginBottom: '16px', background: 'rgba(235, 201, 174, 0.22)', borderColor: 'var(--sand)', padding: '12px 16px', fontSize: '13.5px' },
  }, 'Demo mode: data is temporary. Connect MySQL/TiDB via DB_HOST or DATABASE_URL.');

  const tabsEl = h('div', { class: 'seg-group', style: { marginBottom: '20px', flexWrap: 'wrap' } });
  const bodySlot = h('div');
  root.append(head, demoBanner, tabsEl, bodySlot);

  function drawTabs() {
    clearEl(tabsEl);
    [
      ['overview', 'Overview'],
      ['users', 'Users'],
      ['reports', 'Reports'],
      ['flags', 'Flags'],
      ['audit', 'Audit Log'],
      ['settings', 'Settings'],
    ].forEach(([k, label]) => {
      tabsEl.appendChild(
        h(
          'button',
          {
            type: 'button',
            class: `seg-btn ${tab === k ? 'is-active' : ''}`,
            onClick: () => {
              tab = k;
              drawTabs();
              loadTab();
            },
          },
          label,
        ),
      );
    });
  }

  async function loadTab() {
    clearEl(bodySlot);
    bodySlot.appendChild(h('div', { class: 'skeleton', style: { height: '220px' } }));

    if (tab === 'overview') {
      const stats = await api.get('/api/admin/stats');
      demoBanner.hidden = !stats.demo_mode;
      clearEl(bodySlot);

      const t = stats.totals;
      const recoveryRate = t.items > 0 ? Math.round((t.returned / t.items) * 100) : 0;

      const kpiGrid = h('div', { class: 'kpi-grid' });
      [
        ['Registered users', t.users],
        ['Active reports', t.lost_active + t.found_active],
        ['Pending claims', t.pending_claims],
        ['Items returned', `${t.returned} (${recoveryRate}%)`],
      ].forEach(([lbl, val]) => {
        const valEl = h('div', { class: 'kpi-val tabular-nums' }, typeof val === 'number' ? '0' : val);
        if (typeof val === 'number') countUp(valEl, val);
        kpiGrid.appendChild(h('div', { class: 'kpi-card' }, [h('div', { class: 'kpi-label' }, lbl), valEl]));
      });

      const donutBox = h('div', { class: 'card' }, [
        h('h3', { style: { margin: '0 0 12px', fontSize: '16px' } }, 'Reports by category'),
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '20px', flexWrap: 'wrap' } }, [
          (() => {
            const d = h('div');
            d.innerHTML = buildDonutSvg(stats.by_category || []);
            return d;
          })(),
          h(
            'div',
            { style: { display: 'grid', gap: '6px', fontSize: '13.5px' } },
            (stats.by_category || []).map((c) => h('div', { class: 'tabular-nums' }, `${c.category}: ${c.count}`)),
          ),
        ]),
      ]);

      const trendBox = h('div', { class: 'card' }, [
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' } }, [
          h('h3', { style: { margin: 0, fontSize: '16px' } }, '14-day Lost vs Found'),
          h('div', { style: { fontSize: '12px', color: 'var(--sub)' } }, 'Peach: Lost · Ice: Found'),
        ]),
        (() => {
          const d = h('div');
          d.innerHTML = buildTrendSvg(stats.trend || []);
          return d;
        })(),
      ]);

      const dbStatus = stats.db_status || (stats.demo_mode ? 'sqlite-demo' : 'mysql');
      const dbBadgeStyle =
        dbStatus === 'mysql'
          ? { background: 'var(--mint)', color: '#161922' }
          : dbStatus === 'error'
            ? { background: 'var(--rose)', color: '#161922' }
            : { background: 'var(--sand)', color: '#161922' };
      const dbLabelText = dbStatus === 'error' && stats.db_reason ? `${dbStatus} (${stats.db_reason})` : dbStatus;

      const dbCard = h(
        'div',
        {
          class: 'card',
          style: {
            marginBottom: '18px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
          },
        },
        [
          h('div', {}, [
            h('div', { style: { fontWeight: 600 } }, 'Database'),
            h('div', { style: { fontSize: '13px', color: 'var(--sub)' } }, 'Active persistence connection status'),
          ]),
          h(
            'span',
            {
              class: 'status-pill font-mono',
              style: {
                ...dbBadgeStyle,
                padding: '5px 10px',
                borderRadius: '6px',
                fontSize: '12px',
                fontWeight: 600,
              },
            },
            dbLabelText,
          ),
        ],
      );

      const exportCard = h('div', { class: 'card', style: { marginTop: '18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' } }, [
        h('div', {}, [
          h('div', { style: { fontWeight: 600 } }, 'Export CSV datasets'),
          h('div', { style: { fontSize: '13px', color: 'var(--sub)' } }, 'Download active items or claims for institutional reporting.'),
        ]),
        h('div', { style: { display: 'flex', gap: '8px' } }, [
          h('a', { href: '/api/admin/export?kind=items', class: 'btn btn-outline btn-sm' }, 'Export items CSV'),
          h('a', { href: '/api/admin/export?kind=claims', class: 'btn btn-outline btn-sm' }, 'Export claims CSV'),
        ]),
      ]);

      bodySlot.append(
        kpiGrid,
        dbCard,
        h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '16px' } }, [donutBox, trendBox]),
        exportCard,
      );
    } else if (tab === 'users') {
      const qIn = h('input', { class: 'input', placeholder: 'Search users by name, email, department...', style: { maxWidth: '340px' } });
      const createBtn = h('button', { type: 'button', class: 'btn btn-primary btn-sm' }, '+ Create staff account');
      const tableSlot = h('div');

      async function loadUsers() {
        const q = qIn.value.trim();
        const data = await api.get(`/api/admin/users${q ? `?q=${encodeURIComponent(q)}` : ''}`);
        clearEl(tableSlot);
        const tbody = h('tbody');
        for (const u of data.users || []) {
          const roleSel = h(
            'select',
            { class: 'select', style: { width: '115px', height: '34px', padding: '0 8px', fontSize: '12.5px' } },
            ['user', 'security', 'admin'].map((r) => h('option', { value: r, selected: u.role === r }, r)),
          );
          roleSel.addEventListener('change', async () => {
            await api.patch(`/api/admin/users/${u.id}`, { role: roleSel.value });
            toast(`Updated ${u.name} to ${roleSel.value}.`);
          });

          const toggleBtn = h(
            'button',
            {
              type: 'button',
              class: `btn btn-sm ${u.is_active ? 'btn-outline' : 'btn-mint'}`,
              onClick: async () => {
                try {
                  await api.patch(`/api/admin/users/${u.id}`, { is_active: !u.is_active });
                  toast(u.is_active ? 'Account deactivated.' : 'Account activated.');
                  loadUsers();
                } catch (err) {
                  toast(err.message, true);
                }
              },
            },
            u.is_active ? 'Deactivate' : 'Activate',
          );

          const resetBtn = h(
            'button',
            {
              type: 'button',
              class: 'btn btn-outline btn-sm',
              onClick: async () => {
                const res = await api.post(`/api/admin/users/${u.id}/reset-password`, {});
                openModal(
                  'Temporary password generated',
                  h('div', {}, [
                    h('p', { style: { marginTop: 0, color: 'var(--sub)' } }, `Share this one-time password securely with ${u.email}:`),
                    h('code', { style: { display: 'block', padding: '12px', borderRadius: '10px', background: 'var(--surface-2)', fontSize: '16px', fontWeight: 700 } }, res.temporary_password),
                  ]),
                );
              },
            },
            'Reset password',
          );

          tbody.appendChild(
            h('tr', {}, [
              h('td', {}, [h('div', { style: { fontWeight: 600 } }, u.name), h('div', { style: { fontSize: '12px', color: 'var(--sub)' } }, u.email)]),
              h('td', {}, u.department || '—'),
              h('td', {}, roleSel),
              h('td', {}, statusPill(u.is_active ? 'active' : 'removed')),
              h('td', {}, h('div', { style: { display: 'flex', gap: '6px' } }, [toggleBtn, resetBtn])),
            ]),
          );
        }
        tableSlot.appendChild(
          h('div', { class: 'table-wrap' }, [
            h('table', { class: 'data-table' }, [
              h('thead', {}, h('tr', {}, ['User', 'Department', 'Role', 'Status', 'Actions'].map((t) => h('th', {}, t)))),
              tbody,
            ]),
          ]),
        );
      }

      qIn.addEventListener('input', loadUsers);
      createBtn.addEventListener('click', () => {
        const nIn = h('input', { class: 'input', placeholder: 'Full name' });
        const eIn = h('input', { class: 'input', type: 'email', placeholder: 'staff@medicaps.ac.in' });
        const rIn = h('select', { class: 'select' }, [h('option', { value: 'security' }, 'security'), h('option', { value: 'admin' }, 'admin')]);
        const pIn = h('input', { class: 'input', type: 'password', placeholder: 'Temp password (min 8 chars + number)' });
        const err = h('div', { class: 'field-error', hidden: true });
        const sub = h('button', { type: 'button', class: 'btn btn-primary' }, 'Create staff account');
        const m = openModal(
          'New staff / admin account',
          h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } }, [nIn, eIn, rIn, pIn, err, sub]),
        );
        sub.addEventListener('click', async () => {
          err.hidden = true;
          try {
            await api.post('/api/admin/users', { name: nIn.value.trim(), email: eIn.value.trim(), role: rIn.value, password: pIn.value });
            m.close();
            toast('Staff account created.');
            loadUsers();
          } catch (ex) {
            err.textContent = ex.message;
            err.hidden = false;
          }
        });
      });

      clearEl(bodySlot);
      bodySlot.append(
        h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', marginBottom: '14px' } }, [qIn, createBtn]),
        tableSlot,
      );
      await loadUsers();
    } else if (tab === 'reports') {
      const data = await api.get('/api/admin/items');
      clearEl(bodySlot);
      const tbody = h('tbody');
      for (const item of data.items || []) {
        const isRemoved = item.moderation_state === 'removed' || item.is_deleted;
        const modBtn = h(
          'button',
          {
            type: 'button',
            class: `btn btn-sm ${isRemoved ? 'btn-mint' : 'btn-rose'}`,
            onClick: async () => {
              await api.post(`/api/admin/items/${item.id}/moderate`, { action: isRemoved ? 'restore' : 'remove' });
              toast(isRemoved ? 'Report restored.' : 'Report removed.');
              loadTab();
            },
          },
          isRemoved ? 'Restore' : 'Remove',
        );
        tbody.appendChild(
          h('tr', {}, [
            h('td', { class: 'tabular-nums' }, `#${item.id}`),
            h('td', {}, statusPill(item.type)),
            h('td', {}, h('a', { href: `#/item/${item.id}`, style: { fontWeight: 600 } }, item.name)),
            h('td', {}, item.owner_name),
            h('td', {}, statusPill(isRemoved ? 'removed' : item.status)),
            h('td', {}, modBtn),
          ]),
        );
      }
      bodySlot.appendChild(
        h('div', { class: 'table-wrap' }, [
          h('table', { class: 'data-table' }, [
            h('thead', {}, h('tr', {}, ['ID', 'Type', 'Item', 'Reporter', 'Status', 'Moderation'].map((t) => h('th', {}, t)))),
            tbody,
          ]),
        ]),
      );
    } else if (tab === 'flags') {
      const data = await api.get('/api/admin/flags');
      clearEl(bodySlot);
      const tbody = h('tbody');
      for (const f of data.flags || []) {
        tbody.appendChild(
          h('tr', {}, [
            h('td', {}, h('a', { href: `#/item/${f.item_id}`, style: { fontWeight: 600 } }, f.item_name)),
            h('td', {}, f.reporter_name),
            h('td', {}, f.reason),
            h('td', {}, statusPill(f.status === 'open' ? 'pending' : f.status === 'actioned' ? 'removed' : 'returned')),
            h('td', {}, f.status === 'open'
              ? h('div', { style: { display: 'flex', gap: '6px' } }, [
                  h(
                    'button',
                    {
                      type: 'button',
                      class: 'btn btn-outline btn-sm',
                      onClick: async () => {
                        await api.post(`/api/admin/flags/${f.id}/resolve`, { resolution: 'dismissed' });
                        toast('Flag dismissed.');
                        loadTab();
                      },
                    },
                    'Dismiss',
                  ),
                  h(
                    'button',
                    {
                      type: 'button',
                      class: 'btn btn-rose btn-sm',
                      onClick: async () => {
                        await api.post(`/api/admin/flags/${f.id}/resolve`, { resolution: 'actioned' });
                        toast('Listing removed.');
                        loadTab();
                      },
                    },
                    'Remove item',
                  ),
                ])
              : 'Resolved'),
          ]),
        );
      }
      bodySlot.appendChild(
        h('div', { class: 'table-wrap' }, [
          h('table', { class: 'data-table' }, [
            h('thead', {}, h('tr', {}, ['Item', 'Flagged by', 'Reason', 'Status', 'Action'].map((t) => h('th', {}, t)))),
            tbody,
          ]),
        ]),
      );
    } else if (tab === 'audit') {
      const data = await api.get('/api/admin/audit');
      clearEl(bodySlot);
      const tbody = h('tbody');
      for (const l of data.logs || []) {
        tbody.appendChild(
          h('tr', {}, [
            h('td', { class: 'tabular-nums' }, formatDate(l.created_at)),
            h('td', {}, l.actor_email || l.actor_role),
            h('td', { style: { fontWeight: 600 } }, l.action),
            h('td', {}, `${l.entity}${l.entity_id ? ` #${l.entity_id}` : ''}`),
            h('td', { class: 'tabular-nums', style: { fontSize: '12px', color: 'var(--sub)' } }, l.ip || '—'),
          ]),
        );
      }
      bodySlot.append(
        h('div', { style: { display: 'flex', justifyContent: 'flex-end', marginBottom: '12px' } }, [
          h('a', { href: '/api/admin/audit?format=csv', class: 'btn btn-outline btn-sm' }, 'Download Audit CSV'),
        ]),
        h('div', { class: 'table-wrap' }, [
          h('table', { class: 'data-table' }, [
            h('thead', {}, h('tr', {}, ['Date', 'Actor', 'Action', 'Target', 'IP'].map((t) => h('th', {}, t)))),
            tbody,
          ]),
        ]),
      );
    } else if (tab === 'settings') {
      const data = await api.get('/api/admin/settings');
      const s = data.settings;
      clearEl(bodySlot);

      const wCat = h('input', { type: 'number', class: 'input', value: s.weights.category });
      const wName = h('input', { type: 'number', class: 'input', value: s.weights.name });
      const wDesc = h('input', { type: 'number', class: 'input', value: s.weights.description });
      const wLoc = h('input', { type: 'number', class: 'input', value: s.weights.location });
      const wDate = h('input', { type: 'number', class: 'input', value: s.weights.date });
      const thresh = h('input', { type: 'number', class: 'input', value: s.threshold });
      const retDays = h('input', { type: 'number', class: 'input', value: s.notif_retention_days || 90 });

      const saveBtn = h('button', { type: 'button', class: 'btn btn-primary' }, 'Save rule weights');
      saveBtn.addEventListener('click', async () => {
        await api.put('/api/admin/settings', {
          weights: {
            category: Number(wCat.value),
            name: Number(wName.value),
            description: Number(wDesc.value),
            location: Number(wLoc.value),
            date: Number(wDate.value),
          },
          threshold: Number(thresh.value),
          notif_retention_days: Number(retDays.value),
        });
        toast('Matching & retention settings saved.');
      });

      const resetBtn = h('button', { type: 'button', class: 'btn btn-rose' }, 'Reset demo dataset');
      resetBtn.addEventListener('click', async () => {
        await api.post('/api/admin/demo/reset', {});
        toast('Demo data restored.');
      });

      bodySlot.appendChild(
        h('div', { class: 'card', style: { maxWidth: '580px', display: 'grid', gap: '12px' } }, [
          h('h3', { style: { margin: 0 } }, 'Rule-based matching configuration'),
          h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' } }, [
            h('div', {}, [h('label', { style: { fontSize: '12px' } }, 'Category weight'), wCat]),
            h('div', {}, [h('label', { style: { fontSize: '12px' } }, 'Title words weight'), wName]),
            h('div', {}, [h('label', { style: { fontSize: '12px' } }, 'Description weight'), wDesc]),
            h('div', {}, [h('label', { style: { fontSize: '12px' } }, 'Location weight'), wLoc]),
            h('div', {}, [h('label', { style: { fontSize: '12px' } }, 'Date proximity weight'), wDate]),
            h('div', {}, [h('label', { style: { fontSize: '12px' } }, 'Match threshold (0-100)'), thresh]),
          ]),
          h('div', {}, [h('label', { style: { fontSize: '12px' } }, 'Notification retention (days)'), retDays]),
          h('div', { style: { display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px', marginTop: '6px' } }, [
            saveBtn,
            resetBtn,
          ]),
        ]),
      );
    }
  }

  drawTabs();
  await loadTab();
}
