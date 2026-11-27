import { api } from '../api.js';
import { clearEl, emptyState, formatDate, h, statusPill, toast } from '../ui.js';

export async function renderClaims(root, user) {
  clearEl(root);
  root.className = 'app-content view-enter';

  const isStaff = user && (user.role === 'security' || user.role === 'admin');
  const head = h('div', { class: 'page-head' }, [
    h('div', {}, [
      h('h1', { class: 'page-title' }, 'My Claims'),
      h('p', { class: 'page-sub' }, 'Track verification progress and security desk handover status.'),
    ]),
    isStaff
      ? h('a', { href: '#/staff/claims', class: 'btn btn-primary btn-sm' }, 'Open Staff Verification Queue')
      : h('a', { href: '#/search?type=found', class: 'btn btn-outline btn-sm' }, 'Browse found items'),
  ]);

  const listSlot = h('div');
  root.append(head, listSlot);

  async function load() {
    clearEl(listSlot);
    listSlot.appendChild(h('div', { class: 'skeleton', style: { height: '160px' } }));
    const data = await api.get('/api/claims/mine');
    clearEl(listSlot);

    const claims = data.claims || [];
    if (claims.length === 0) {
      listSlot.appendChild(
        emptyState('No claims submitted yet', 'When you recognize a found item in campus search, submit identifying details to request verification.', 'Browse Found Items', '#/search?type=found'),
      );
      return;
    }

    const wrap = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '14px' } });
    for (const c of claims) {
      const stages = ['Submitted', 'Under Review', 'Approved', 'Collected'];
      const currentIdx =
        c.status === 'returned' ? 3 : c.status === 'approved' ? 2 : c.status === 'pending' ? 1 : 0;

      const stepper =
        c.status === 'rejected' || c.status === 'cancelled'
          ? null
          : h(
              'div',
              { class: 'stepper', style: { marginTop: '12px', marginBottom: 0 } },
              stages.map((s, idx) =>
                h('div', { class: `step-item ${idx <= currentIdx ? 'is-done' : ''}` }, s),
              ),
            );

      wrap.appendChild(
        h('div', { class: 'card' }, [
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' } }, [
            h('div', {}, [
              h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' } }, [
                statusPill(c.status),
                h('span', { style: { fontSize: '12.5px', color: 'var(--sub)' } }, `${c.item_category} · ${c.item_location}`),
              ]),
              h('a', { href: `#/item/${c.found_item_id}`, style: { fontSize: '17px', fontWeight: 600 } }, c.item_name),
            ]),
            c.status === 'pending'
              ? h(
                  'button',
                  {
                    type: 'button',
                    class: 'btn btn-outline btn-sm',
                    onClick: async () => {
                      await api.post(`/api/claims/${c.id}/cancel`, {});
                      toast('Claim cancelled.');
                      load();
                    },
                  },
                  'Cancel claim',
                )
              : null,
          ]),
          h('p', { style: { fontSize: '13.5px', color: 'var(--sub)', margin: '10px 0 0' } }, [
            h('strong', {}, 'Your identifying details: '),
            c.identifying_info,
          ]),
          c.decision_note
            ? h('p', { style: { fontSize: '13.5px', margin: '6px 0 0' } }, [
                h('strong', {}, 'Staff note: '),
                c.decision_note,
              ])
            : null,
          c.handover_name
            ? h('p', { style: { fontSize: '13.5px', margin: '6px 0 0' } }, `Collected by ${c.handover_name} on ${formatDate(c.returned_at)}.`)
            : null,
          stepper,
        ]),
      );
    }
    listSlot.appendChild(wrap);
  }

  await load();
}
