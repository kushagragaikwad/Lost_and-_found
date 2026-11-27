import { api } from '../api.js';
import { clearEl, emptyState, formatDate, h, itemThumbnail, statusPill, toast } from '../ui.js';

export async function renderMine(root) {
  clearEl(root);
  root.className = 'app-content view-enter';

  let activeTab = 'all';
  const head = h('div', { class: 'page-head' }, [
    h('div', {}, [
      h('h1', { class: 'page-title' }, 'My Reports'),
      h('p', { class: 'page-sub' }, 'Manage your lost and found submissions and check match suggestions.'),
    ]),
    h('div', { style: { display: 'flex', gap: '8px' } }, [
      h('a', { href: '#/report/lost', class: 'btn btn-peach btn-sm' }, '+ Lost item'),
      h('a', { href: '#/report/found', class: 'btn btn-ice btn-sm' }, '+ Found item'),
    ]),
  ]);

  const seg = h('div', { class: 'seg-group', style: { marginBottom: '18px' } });
  const listSlot = h('div');
  root.append(head, seg, listSlot);

  let allItems = [];

  function draw() {
    clearEl(seg);
    [
      { v: 'all', l: 'All' },
      { v: 'lost', l: 'Lost' },
      { v: 'found', l: 'Found' },
    ].forEach((t) => {
      seg.appendChild(
        h(
          'button',
          {
            type: 'button',
            class: `seg-btn ${activeTab === t.v ? 'is-active' : ''}`,
            onClick: () => {
              activeTab = t.v;
              draw();
            },
          },
          t.l,
        ),
      );
    });

    clearEl(listSlot);
    const filtered = activeTab === 'all' ? allItems : allItems.filter((i) => i.type === activeTab);
    if (filtered.length === 0) {
      listSlot.appendChild(
        emptyState('No reports here yet', 'Submit a lost or found report to start tracking.', 'Report an Item', '#/report/lost'),
      );
      return;
    }

    const grid = h('div', { class: 'items-grid' });
    for (const item of filtered) {
      const delBtn =
        ['active', 'matched'].includes(item.status)
          ? h(
              'button',
              {
                type: 'button',
                class: 'btn btn-outline btn-sm',
                onClick: async (e) => {
                  e.preventDefault();
                  await api.del(`/api/items/${item.id}`);
                  toast('Report removed.');
                  load();
                },
              },
              'Delete',
            )
          : null;

      grid.appendChild(
        h('div', { class: 'item-card' }, [
          h('a', { href: `#/item/${item.id}` }, itemThumbnail(item)),
          h('div', { class: 'item-card-body' }, [
            h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } }, [
              statusPill(item.type),
              statusPill(item.status),
              Number(item.match_count) > 0
                ? h('span', { class: 'status-pill status-pending' }, `${item.match_count} possible match`)
                : null,
            ]),
            h('a', { href: `#/item/${item.id}`, class: 'item-card-title' }, item.name),
            h('div', { class: 'item-card-meta' }, `${item.location} · ${formatDate(item.event_date)}`),
            h('div', { style: { display: 'flex', gap: '8px', marginTop: 'auto', paddingTop: '8px' } }, [
              h('a', { href: `#/item/${item.id}`, class: 'btn btn-primary btn-sm' }, 'Open'),
              delBtn,
            ]),
          ]),
        ]),
      );
    }
    listSlot.appendChild(grid);
  }

  async function load() {
    clearEl(listSlot);
    listSlot.appendChild(h('div', { class: 'skeleton', style: { height: '180px' } }));
    const data = await api.get('/api/items/mine');
    allItems = data.items || [];
    draw();
  }

  await load();
}
