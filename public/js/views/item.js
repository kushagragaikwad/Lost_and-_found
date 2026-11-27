import { api } from '../api.js';
import { CATEGORIES, MATCH_DISCLAIMER } from '../strings.js';
import { clearEl, formatDate, h, itemThumbnail, openModal, statusPill, toast } from '../ui.js';

export async function renderItemDetail(root, user, itemId) {
  clearEl(root);
  root.className = 'app-content view-enter';
  root.appendChild(h('div', { class: 'skeleton', style: { height: '280px' } }));

  try {
    const data = await api.get(`/api/items/${itemId}`);
    const item = data.item;
    const isOwner = user && user.id === item.owner_id;
    const isStaff = user && (user.role === 'security' || user.role === 'admin');
    clearEl(root);

    const backLink = h('a', { href: '#/search', class: 'btn btn-outline btn-sm', style: { marginBottom: '16px' } }, '← Back to search');

    const mediaBox = itemThumbnail(item);
    mediaBox.style.height = '280px';
    mediaBox.style.borderRadius = '16px';
    mediaBox.style.cursor = item.has_image ? 'zoom-in' : 'default';
    if (item.has_image) {
      mediaBox.addEventListener('click', () => {
        openModal(
          item.name,
          h('img', {
            src: `/api/items/${item.id}/image`,
            alt: item.name,
            referrerpolicy: 'no-referrer',
            style: { width: '100%', borderRadius: '12px' },
          }),
        );
      });
    }

    const actionRow = h('div', { style: { display: 'flex', gap: '10px', flexWrap: 'wrap', marginTop: '18px' } });

    if (item.type === 'found' && ['active', 'matched'].includes(item.status) && !isOwner) {
      const claimBtn = h('button', { type: 'button', class: 'btn btn-primary' }, 'Claim this item');
      claimBtn.addEventListener('click', () => {
        if (!user) {
          window.location.href = `/login?next=${encodeURIComponent(`#/item/${item.id}`)}`;
          return;
        }
        openClaimModal(item);
      });
      actionRow.appendChild(claimBtn);
    }

    if (isOwner && ['active', 'matched'].includes(item.status)) {
      const editBtn = h('button', { type: 'button', class: 'btn btn-outline' }, 'Edit report');
      editBtn.addEventListener('click', () => openEditModal(item, () => renderItemDetail(root, user, itemId)));
      const delBtn = h('button', { type: 'button', class: 'btn btn-rose' }, 'Delete report');
      delBtn.addEventListener('click', async () => {
        const modal = openModal(
          'Delete this report?',
          h('div', {}, [
            h('p', { style: { marginTop: 0, color: 'var(--sub)' } }, 'This removes the report from campus search.'),
            h('div', { style: { display: 'flex', gap: '10px', justifyContent: 'flex-end' } }, [
              h(
                'button',
                {
                  type: 'button',
                  class: 'btn btn-rose',
                  onClick: async () => {
                    await api.del(`/api/items/${item.id}`);
                    modal.close();
                    toast('Report deleted.');
                    window.location.hash = '#/mine';
                  },
                },
                'Confirm delete',
              ),
            ]),
          ]),
        );
      });
      actionRow.append(editBtn, delBtn);
    }

    const printBtn = h('button', { type: 'button', class: 'btn btn-outline btn-sm no-print', onClick: () => window.print() }, 'Print flyer');
    const shareBtn = h(
      'button',
      {
        type: 'button',
        class: 'btn btn-outline btn-sm no-print',
        onClick: async () => {
          try {
            await navigator.clipboard.writeText(window.location.href);
            toast('Link copied.');
          } catch {
            toast('Copy link from browser address bar.');
          }
        },
      },
      'Copy link',
    );
    actionRow.append(printBtn, shareBtn);

    if (user && !isOwner) {
      actionRow.appendChild(
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn-outline btn-sm no-print',
            onClick: () => openFlagModal(item),
          },
          'Report issue',
        ),
      );
    }

    const mainCard = h('div', { class: 'card print-sheet', style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '24px' } }, [
      mediaBox,
      h('div', {}, [
        h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' } }, [
          statusPill(item.type),
          statusPill(item.status),
          h('span', { style: { fontSize: '13px', color: 'var(--sub)', alignSelf: 'center' } }, item.category),
        ]),
        h('h1', { style: { margin: '0 0 8px', fontSize: '26px', letterSpacing: '-0.02em' } }, item.name),
        h('div', { style: { fontSize: '13.5px', color: 'var(--sub)', marginBottom: '14px' } }, `${item.location} · ${formatDate(item.event_date)} · Reported by ${item.owner_name}`),
        h('p', { style: { margin: '0 0 14px', lineHeight: 1.6 } }, item.description),
        (isStaff || isOwner) && item.hidden_details
          ? h('div', { style: { padding: '12px', borderRadius: '12px', background: 'var(--surface-2)', fontSize: '13.5px', marginBottom: '12px' } }, [
              h('strong', {}, 'Staff verification detail: '),
              item.hidden_details,
            ])
          : null,
        actionRow,
      ]),
    ]);

    root.append(backLink, mainCard);

    // Possible matches for lost items (owner or staff)
    if (item.type === 'lost' && (isOwner || isStaff)) {
      const mData = await api.get(`/api/items/${item.id}/matches`);
      const mSection = h('section', { style: { marginTop: '24px' } }, [
        h('h2', { style: { fontSize: '19px', margin: '0 0 4px' } }, 'Possible matches'),
        h('p', { class: 'page-sub', style: { marginBottom: '14px' } }, MATCH_DISCLAIMER),
      ]);
      if (!mData.matches || mData.matches.length === 0) {
        mSection.appendChild(h('div', { class: 'card' }, 'No rule-based suggestions found yet. Check back when new found reports arrive.'));
      } else {
        const mGrid = h('div', { class: 'items-grid' });
        for (const m of mData.matches) {
          mGrid.appendChild(
            h('div', { class: 'card' }, [
              h('div', { style: { display: 'flex', justifyContent: 'space-between', marginBottom: '8px' } }, [
                h('span', { class: 'status-pill status-matched tabular-nums' }, `${m.score}% similarity`),
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'btn btn-outline btn-sm',
                    onClick: async () => {
                      await api.post(`/api/matches/${m.id}/dismiss`, {});
                      toast('Suggestion dismissed.');
                      renderItemDetail(root, user, itemId);
                    },
                  },
                  'Dismiss',
                ),
              ]),
              h('h3', { style: { margin: '0 0 4px', fontSize: '16px' } }, m.match_name),
              h('div', { style: { fontSize: '13px', color: 'var(--sub)', marginBottom: '10px' } }, `${m.match_location} · ${formatDate(m.match_date)}`),
              h('div', { style: { fontSize: '12.5px', color: 'var(--sub)', marginBottom: '12px' } }, (m.reasons || []).join(' · ')),
              h('a', { href: `#/item/${m.match_item_id}`, class: 'btn btn-primary btn-sm' }, 'Inspect found item'),
            ]),
          );
        }
        mSection.appendChild(mGrid);
      }
      root.appendChild(mSection);
    }

    // Similar items
    if (data.similar && data.similar.length > 0) {
      const simSection = h('section', { style: { marginTop: '28px' } }, [
        h('h2', { style: { fontSize: '18px', margin: '0 0 12px' } }, `More in ${item.category}`),
        h(
          'div',
          { class: 'items-grid' },
          data.similar.map((s) =>
            h('a', { href: `#/item/${s.id}`, class: 'item-card' }, [
              itemThumbnail(s),
              h('div', { class: 'item-card-body' }, [
                statusPill(s.type),
                h('h3', { class: 'item-card-title' }, s.name),
                h('div', { class: 'item-card-meta' }, `${s.location} · ${formatDate(s.event_date)}`),
              ]),
            ]),
          ),
        ),
      ]);
      root.appendChild(simSection);
    }
  } catch (err) {
    clearEl(root);
    root.appendChild(h('div', { class: 'card' }, err.message || 'Item not found.'));
  }
}

function openClaimModal(item) {
  const infoInput = h('textarea', {
    class: 'textarea',
    placeholder: 'Describe unique marks, contents, wallpaper, serial digits, or brand details only the owner would know (min 20 characters)...',
  });
  const errEl = h('div', { class: 'field-error', hidden: true });
  const submitBtn = h('button', { type: 'button', class: 'btn btn-primary' }, 'Submit claim for verification');

  const body = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, [
    h('p', { style: { margin: 0, fontSize: '13.5px', color: 'var(--sub)' } }, `Authorized staff will review your identifying details against "${item.name}".`),
    infoInput,
    errEl,
    submitBtn,
  ]);
  const modal = openModal(`Claim "${item.name}"`, body);

  submitBtn.addEventListener('click', async () => {
    errEl.hidden = true;
    const text = infoInput.value.trim();
    if (text.length < 20) {
      errEl.textContent = 'Please provide at least 20 characters of identifying details.';
      errEl.hidden = false;
      return;
    }
    submitBtn.disabled = true;
    try {
      await api.post('/api/claims', { found_item_id: item.id, identifying_info: text });
      modal.close();
      toast('Claim submitted for staff review.');
      window.location.hash = '#/claims';
    } catch (err) {
      errEl.textContent = err.message || 'Unable to submit claim.';
      errEl.hidden = false;
    } finally {
      submitBtn.disabled = false;
    }
  });
}

function openEditModal(item, onSaved) {
  const nameIn = h('input', { class: 'input', value: item.name });
  const catIn = h(
    'select',
    { class: 'select' },
    CATEGORIES.map((c) => h('option', { value: c, selected: item.category === c }, c)),
  );
  const locIn = h('input', { class: 'input', value: item.location });
  const dateIn = h('input', { class: 'input', type: 'date', value: item.event_date });
  const descIn = h('textarea', { class: 'textarea' }, item.description);
  const errEl = h('div', { class: 'field-error', hidden: true });
  const saveBtn = h('button', { type: 'button', class: 'btn btn-primary' }, 'Save changes');

  const modal = openModal(
    'Edit report',
    h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } }, [
      h('label', { style: { fontSize: '12.5px', fontWeight: 600 } }, 'Item name'),
      nameIn,
      h('label', { style: { fontSize: '12.5px', fontWeight: 600 } }, 'Category'),
      catIn,
      h('label', { style: { fontSize: '12.5px', fontWeight: 600 } }, 'Location'),
      locIn,
      h('label', { style: { fontSize: '12.5px', fontWeight: 600 } }, 'Date'),
      dateIn,
      h('label', { style: { fontSize: '12.5px', fontWeight: 600 } }, 'Description'),
      descIn,
      errEl,
      saveBtn,
    ]),
  );

  saveBtn.addEventListener('click', async () => {
    errEl.hidden = true;
    saveBtn.disabled = true;
    try {
      await api.patch(`/api/items/${item.id}`, {
        name: nameIn.value.trim(),
        category: catIn.value,
        location: locIn.value.trim(),
        event_date: dateIn.value,
        description: descIn.value.trim(),
      });
      modal.close();
      toast('Report updated.');
      onSaved();
    } catch (err) {
      errEl.textContent = err.message || 'Unable to update report.';
      errEl.hidden = false;
    } finally {
      saveBtn.disabled = false;
    }
  });
}

function openFlagModal(item) {
  const reasonIn = h('textarea', { class: 'textarea', placeholder: 'Describe why this listing should be reviewed by moderators...' });
  const errEl = h('div', { class: 'field-error', hidden: true });
  const btn = h('button', { type: 'button', class: 'btn btn-rose' }, 'Submit flag');
  const modal = openModal(
    'Report listing',
    h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, [reasonIn, errEl, btn]),
  );
  btn.addEventListener('click', async () => {
    errEl.hidden = true;
    try {
      await api.post(`/api/items/${item.id}/flag`, { reason: reasonIn.value.trim() });
      modal.close();
      toast('Flag submitted to moderators.');
    } catch (err) {
      errEl.textContent = err.message || 'Could not submit flag.';
      errEl.hidden = false;
    }
  });
}
