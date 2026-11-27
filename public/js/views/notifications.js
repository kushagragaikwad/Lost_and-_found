import { api } from '../api.js';
import { clearEl, emptyState, formatDate, h, toast } from '../ui.js';

export async function renderNotifications(root, _user, onRefreshBadge) {
  clearEl(root);
  root.className = 'app-content view-enter';

  let filter = 'all';
  const head = h('div', { class: 'page-head' }, [
    h('div', {}, [
      h('h1', { class: 'page-title' }, 'Notifications'),
      h('p', { class: 'page-sub' }, 'Website alerts for possible matches, claim decisions, and returned items.'),
    ]),
    h(
      'button',
      {
        type: 'button',
        class: 'btn btn-outline btn-sm',
        onClick: async () => {
          await api.post('/api/notifications/read-all', {});
          toast('All notifications marked read.');
          if (onRefreshBadge) onRefreshBadge();
          load();
        },
      },
      'Mark all read',
    ),
  ]);

  const seg = h('div', { class: 'seg-group', style: { marginBottom: '18px' } });
  const listSlot = h('div');
  root.append(head, seg, listSlot);

  let allNotifs = [];

  function draw() {
    clearEl(seg);
    [
      { v: 'all', l: 'All' },
      { v: 'unread', l: 'Unread' },
      { v: 'match', l: 'Matches' },
      { v: 'claims', l: 'Claims' },
    ].forEach((t) => {
      seg.appendChild(
        h(
          'button',
          {
            type: 'button',
            class: `seg-btn ${filter === t.v ? 'is-active' : ''}`,
            onClick: () => {
              filter = t.v;
              draw();
            },
          },
          t.l,
        ),
      );
    });

    clearEl(listSlot);
    const items = allNotifs.filter((n) => {
      if (filter === 'unread') return !n.is_read;
      if (filter === 'match') return n.type === 'match';
      if (filter === 'claims') return n.type.startsWith('claim') || n.type === 'item_returned';
      return true;
    });

    if (items.length === 0) {
      listSlot.appendChild(emptyState('All caught up', 'No notifications match this filter.'));
      return;
    }

    const list = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } });
    for (const n of items) {
      const dotColor =
        n.type === 'match'
          ? 'var(--ice)'
          : n.type === 'item_returned'
            ? 'var(--mint)'
            : n.type === 'claim_rejected'
              ? 'var(--rose)'
              : 'var(--peach)';

      list.appendChild(
        h(
          'div',
          {
            class: 'card',
            style: {
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '14px',
              opacity: n.is_read ? '0.78' : '1',
            },
          },
          [
            h('div', { style: { display: 'flex', alignItems: 'flex-start', gap: '12px' } }, [
              h('span', { style: { width: '10px', height: '10px', borderRadius: '50%', background: dotColor, marginTop: '6px', flexShrink: 0 } }),
              h('div', {}, [
                h('div', { style: { fontWeight: 600, fontSize: '15px' } }, n.title),
                h('div', { style: { fontSize: '13.5px', color: 'var(--sub)', marginTop: '2px' } }, n.body),
                h('div', { style: { fontSize: '12px', color: 'var(--muted)', marginTop: '4px' } }, formatDate(n.created_at)),
              ]),
            ]),
            h('div', { style: { display: 'flex', gap: '8px', flexShrink: 0 } }, [
              !n.is_read
                ? h(
                    'button',
                    {
                      type: 'button',
                      class: 'btn btn-outline btn-sm',
                      onClick: async () => {
                        await api.post(`/api/notifications/${n.id}/read`, {});
                        n.is_read = 1;
                        if (onRefreshBadge) onRefreshBadge();
                        draw();
                      },
                    },
                    'Mark read',
                  )
                : null,
              h(
                'a',
                {
                  href: n.link.startsWith('/app') ? n.link.slice(4) : n.link,
                  class: 'btn btn-primary btn-sm',
                  onClick: async () => {
                    if (!n.is_read) {
                      await api.post(`/api/notifications/${n.id}/read`, {});
                      if (onRefreshBadge) onRefreshBadge();
                    }
                  },
                },
                'Open',
              ),
            ]),
          ],
        ),
      );
    }
    listSlot.appendChild(list);
  }

  async function load() {
    const data = await api.get('/api/notifications');
    allNotifs = data.notifications || [];
    draw();
  }

  await load();
}
