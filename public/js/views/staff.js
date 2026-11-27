import { api } from '../api.js';
import { clearEl, emptyState, formatDate, h, launchConfetti, openModal, statusPill, toast } from '../ui.js';

export async function renderStaffClaims(root) {
  clearEl(root);
  root.className = 'app-content view-enter';

  let statusFilter = 'pending';
  const head = h('div', { class: 'page-head' }, [
    h('div', {}, [
      h('h1', { class: 'page-title' }, 'Claim Verification & Handover'),
      h('p', { class: 'page-sub' }, 'Compare claimant identifying details against private found-item notes before approving handover.'),
    ]),
  ]);

  const seg = h('div', { class: 'seg-group', style: { marginBottom: '18px' } });
  const listSlot = h('div');
  root.append(head, seg, listSlot);

  async function load() {
    clearEl(seg);
    [
      { v: 'pending', l: 'Pending' },
      { v: 'approved', l: 'Ready for Handover' },
      { v: 'returned', l: 'Returned' },
      { v: 'rejected', l: 'Rejected' },
      { v: '', l: 'All' },
    ].forEach((t) => {
      seg.appendChild(
        h(
          'button',
          {
            type: 'button',
            class: `seg-btn ${statusFilter === t.v ? 'is-active' : ''}`,
            onClick: () => {
              statusFilter = t.v;
              load();
            },
          },
          t.l,
        ),
      );
    });

    clearEl(listSlot);
    listSlot.appendChild(h('div', { class: 'skeleton', style: { height: '200px' } }));
    const data = await api.get(`/api/staff/claims${statusFilter ? `?status=${statusFilter}` : ''}`);
    clearEl(listSlot);

    const claims = data.claims || [];
    if (claims.length === 0) {
      listSlot.appendChild(emptyState('No claims in this queue', 'Switch filters above to inspect other verification statuses.'));
      return;
    }

    const wrap = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '16px' } });
    for (const c of claims) {
      const actions = h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '14px' } });

      if (c.status === 'pending') {
        actions.append(
          h(
            'button',
            {
              type: 'button',
              class: 'btn btn-mint btn-sm',
              onClick: () => openApproveModal(c, load),
            },
            'Approve claim',
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'btn btn-rose btn-sm',
              onClick: () => openRejectModal(c, load),
            },
            'Reject claim',
          ),
        );
      } else if (c.status === 'approved') {
        actions.append(
          h(
            'button',
            {
              type: 'button',
              class: 'btn btn-primary btn-sm',
              onClick: () => openHandoverModal(c, load),
            },
            'Record handover & return',
          ),
        );
      } else if (c.status === 'returned') {
        actions.append(
          h(
            'button',
            {
              type: 'button',
              class: 'btn btn-outline btn-sm no-print',
              onClick: () => openSlipModal(c),
            },
            'Print handover slip',
          ),
        );
      }

      wrap.appendChild(
        h('div', { class: 'card' }, [
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' } }, [
            h('div', {}, [
              h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '4px' } }, [
                statusPill(c.status),
                h('span', { class: 'tabular-nums', style: { fontSize: '12.5px', color: 'var(--sub)' } }, `Claim #${c.id} · ${formatDate(c.created_at)}`),
              ]),
              h('div', { style: { fontSize: '17px', fontWeight: 600 } }, `${c.item_name} (${c.item_location})`),
            ]),
            h('div', { style: { textAlign: 'right', fontSize: '13px' } }, [
              h('div', { style: { fontWeight: 600 } }, c.claimant_name),
              h('div', { style: { color: 'var(--sub)' } }, `${c.claimant_email}${c.claimant_department ? ` · ${c.claimant_department}` : ''}`),
            ]),
          ]),
          // Side-by-side comparison
          h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px' } }, [
            h('div', { style: { padding: '12px', borderRadius: '12px', background: 'var(--surface-2)' } }, [
              h('div', { style: { fontSize: '12px', fontWeight: 600, color: 'var(--sub)', marginBottom: '4px' } }, 'Claimant identifying details'),
              h('div', { style: { fontSize: '13.5px' } }, c.identifying_info),
            ]),
            h('div', { style: { padding: '12px', borderRadius: '12px', background: 'var(--surface-2)' } }, [
              h('div', { style: { fontSize: '12px', fontWeight: 600, color: 'var(--sub)', marginBottom: '4px' } }, 'Found report & hidden staff detail'),
              h('div', { style: { fontSize: '13.5px', marginBottom: '6px' } }, c.item_description),
              h('div', { style: { fontSize: '13px', fontWeight: 600 } }, `Hidden detail: ${c.item_hidden_details || 'None recorded'}`),
            ]),
          ]),
          c.decision_note
            ? h('div', { style: { marginTop: '10px', fontSize: '13px', color: 'var(--sub)' } }, `Decision note: ${c.decision_note}`)
            : null,
          c.handover_name
            ? h('div', { style: { marginTop: '6px', fontSize: '13px' } }, `Handed over to ${c.handover_name} · ID checked: ${c.id_checked ? 'Yes' : 'No'}`)
            : null,
          actions,
        ]),
      );
    }
    listSlot.appendChild(wrap);
  }

  await load();
}

function openApproveModal(c, onDone) {
  const noteIn = h('textarea', { class: 'textarea', placeholder: 'Optional verification note...' }, 'Verified identifying details match.');
  const btn = h('button', { type: 'button', class: 'btn btn-mint' }, 'Confirm approval');
  const modal = openModal(
    `Approve claim #${c.id}`,
    h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, [noteIn, btn]),
  );
  btn.addEventListener('click', async () => {
    btn.disabled = true;
    await api.post(`/api/claims/${c.id}/approve`, { decision_note: noteIn.value.trim() });
    modal.close();
    toast('Claim approved.');
    onDone();
  });
}

function openRejectModal(c, onDone) {
  const noteIn = h('textarea', { class: 'textarea', placeholder: 'Explain why the claim cannot be verified (required)...' });
  const errEl = h('div', { class: 'field-error', hidden: true });
  const btn = h('button', { type: 'button', class: 'btn btn-rose' }, 'Reject claim');
  const modal = openModal(
    `Reject claim #${c.id}`,
    h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, [noteIn, errEl, btn]),
  );
  btn.addEventListener('click', async () => {
    errEl.hidden = true;
    const note = noteIn.value.trim();
    if (note.length < 5) {
      errEl.textContent = 'Enter a rejection reason (at least 5 characters).';
      errEl.hidden = false;
      return;
    }
    btn.disabled = true;
    await api.post(`/api/claims/${c.id}/reject`, { decision_note: note });
    modal.close();
    toast('Claim rejected.');
    onDone();
  });
}

function openHandoverModal(c, onDone) {
  const nameIn = h('input', { class: 'input', value: c.claimant_name || '', placeholder: 'Full name of collector' });
  const idChk = h('input', { type: 'checkbox', checked: true });
  const noteIn = h('textarea', { class: 'textarea', placeholder: 'e.g. Verified student ID card at Main Gate desk' });
  const errEl = h('div', { class: 'field-error', hidden: true });
  const btn = h('button', { type: 'button', class: 'btn btn-primary' }, 'Complete handover & mark returned');
  const modal = openModal(
    `Record handover for "${c.item_name}"`,
    h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, [
      h('label', { style: { fontSize: '12.5px', fontWeight: 600 } }, 'Collector full name'),
      nameIn,
      h('label', { style: { display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13.5px' } }, [
        idChk,
        'Institutional ID verified in person',
      ]),
      h('label', { style: { fontSize: '12.5px', fontWeight: 600 } }, 'Handover notes'),
      noteIn,
      errEl,
      btn,
    ]),
  );
  btn.addEventListener('click', async () => {
    errEl.hidden = true;
    if (nameIn.value.trim().length < 2) {
      errEl.textContent = 'Enter collector name.';
      errEl.hidden = false;
      return;
    }
    btn.disabled = true;
    await api.post(`/api/claims/${c.id}/return`, {
      handover_name: nameIn.value.trim(),
      id_checked: idChk.checked,
      handover_note: noteIn.value.trim(),
    });
    modal.close();
    launchConfetti();
    toast('Item marked as returned.');
    onDone();
  });
}

function openSlipModal(c) {
  const slip = h('div', { class: 'print-sheet', style: { display: 'grid', gap: '8px', fontSize: '14px' } }, [
    h('div', { style: { fontWeight: 700, fontSize: '16px' } }, 'Findwell — Official Campus Handover Slip'),
    h('div', {}, `Medicaps University · Lost and Found System v1.0`),
    h('hr', { style: { width: '100%', border: '0', borderTop: '1px solid var(--border)' } }),
    h('div', {}, [h('strong', {}, 'Claim ID: '), `#${c.id}`]),
    h('div', {}, [h('strong', {}, 'Item: '), `${c.item_name} (${c.item_category})`]),
    h('div', {}, [h('strong', {}, 'Found at: '), `${c.item_location} on ${formatDate(c.item_date)}`]),
    h('div', {}, [h('strong', {}, 'Collected by: '), c.handover_name || c.claimant_name]),
    h('div', {}, [h('strong', {}, 'ID Verified: '), c.id_checked ? 'Yes' : 'No']),
    h('div', {}, [h('strong', {}, 'Handover Date: '), formatDate(c.returned_at)]),
    h('div', {}, [h('strong', {}, 'Notes: '), c.handover_note || '—']),
    h(
      'button',
      {
        type: 'button',
        class: 'btn btn-primary no-print',
        style: { marginTop: '12px' },
        onClick: () => window.print(),
      },
      'Print slip',
    ),
  ]);
  openModal('Handover Slip', slip);
}
