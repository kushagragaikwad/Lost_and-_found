import { api } from '../api.js';
import { CAMPUS_LOCATIONS, CATEGORIES, MATCH_DISCLAIMER } from '../strings.js';
import { clearEl, h, toast } from '../ui.js';

async function compressImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 1280;
        let { width, height } = img;
        if (width > maxSide || height > maxSide) {
          if (width >= height) {
            height = Math.round((height * maxSide) / width);
            width = maxSide;
          } else {
            width = Math.round((width * maxSide) / height);
            height = maxSide;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            if (!blob) return reject(new Error('Image compression failed.'));
            if (blob.size > 1024 * 1024) {
              canvas.toBlob(
                (b2) => (b2 ? resolve(b2) : reject(new Error('Image too large.'))),
                'image/jpeg',
                0.7,
              );
            } else {
              resolve(blob);
            }
          },
          'image/jpeg',
          0.85,
        );
      };
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Unable to read file.'));
    reader.readAsDataURL(file);
  });
}

export function renderReport(root, _user, defaultType = 'lost') {
  clearEl(root);
  root.className = 'app-content view-enter';

  const idempotencyKey =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

  const today = new Date().toISOString().slice(0, 10);
  const state = {
    step: 1,
    type: defaultType === 'found' ? 'found' : 'lost',
    name: '',
    category: 'Electronics',
    description: '',
    event_date: today,
    location: '',
    hidden_details: '',
    imageBlob: null,
    imagePreviewUrl: '',
    submitting: false,
  };

  const container = h('div', { style: { maxWidth: '720px', margin: '0 auto' } });
  root.appendChild(container);

  function render() {
    clearEl(container);

    const head = h('div', { class: 'page-head' }, [
      h('div', {}, [
        h('h1', { class: 'page-title' }, state.type === 'lost' ? 'Report a Lost Item' : 'Report a Found Item'),
        h('p', { class: 'page-sub' }, 'Provide clear details so campus staff and rule-based matching can help.'),
      ]),
      h('div', { class: 'seg-group', role: 'group', 'aria-label': 'Report type' }, [
        h(
          'button',
          {
            type: 'button',
            class: `seg-btn ${state.type === 'lost' ? 'is-active' : ''}`,
            onClick: () => {
              state.type = 'lost';
              render();
            },
          },
          'Lost item',
        ),
        h(
          'button',
          {
            type: 'button',
            class: `seg-btn ${state.type === 'found' ? 'is-active' : ''}`,
            onClick: () => {
              state.type = 'found';
              render();
            },
          },
          'Found item',
        ),
      ]),
    ]);

    const steps = ['1. Details', '2. Where & when', '3. Photo (optional)', '4. Review'];
    const stepper = h(
      'div',
      { class: 'stepper' },
      steps.map((lbl, idx) => {
        const s = idx + 1;
        const cls = s === state.step ? 'is-active' : s < state.step ? 'is-done' : '';
        return h('div', { class: `step-item ${cls}` }, lbl);
      }),
    );

    const card = h('div', { class: 'card' });
    const errMap = {};

    function fieldErrEl(key) {
      const el = h('div', { class: 'field-error', hidden: true });
      errMap[key] = el;
      return el;
    }

    function setErr(key, msg) {
      if (!errMap[key]) return;
      errMap[key].textContent = msg;
      errMap[key].hidden = !msg;
    }

    if (state.step === 1) {
      const nameInput = h('input', {
        id: 'rep-name',
        class: 'input',
        value: state.name,
        placeholder: 'e.g. Black Leather Wallet',
        maxlength: '120',
      });
      nameInput.addEventListener('input', (e) => {
        state.name = e.target.value;
      });

      const catChips = h(
        'div',
        { style: { display: 'flex', flexWrap: 'wrap', gap: '8px' } },
        CATEGORIES.map((c) =>
          h(
            'button',
            {
              type: 'button',
              class: `btn btn-sm ${state.category === c ? 'btn-primary' : 'btn-outline'}`,
              onClick: () => {
                state.category = c;
                render();
              },
            },
            c,
          ),
        ),
      );

      const descCount = h('span', { style: { fontSize: '12px', color: 'var(--sub)' } }, `${state.description.length}/2000`);
      const descInput = h(
        'textarea',
        {
          id: 'rep-desc',
          class: 'textarea',
          placeholder: 'Describe colour, brand, size, or condition...',
          maxlength: '2000',
        },
        state.description,
      );
      descInput.addEventListener('input', (e) => {
        state.description = e.target.value;
        descCount.textContent = `${state.description.length}/2000`;
      });

      const nextBtn = h('button', { type: 'button', class: 'btn btn-primary' }, 'Continue');
      nextBtn.addEventListener('click', () => {
        let bad = false;
        setErr('name', '');
        setErr('desc', '');
        if (state.name.trim().length < 2) {
          setErr('name', 'Item name must be at least 2 characters.');
          bad = true;
        }
        if (state.description.trim().length < 5) {
          setErr('desc', 'Add a short description (at least 5 characters).');
          bad = true;
        }
        if (!bad) {
          state.step = 2;
          render();
        }
      });

      card.append(
        h('div', { style: { marginBottom: '16px' } }, [
          h('label', { for: 'rep-name', style: { display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' } }, 'Item name'),
          nameInput,
          fieldErrEl('name'),
        ]),
        h('div', { style: { marginBottom: '16px' } }, [
          h('div', { style: { fontSize: '13px', fontWeight: 600, marginBottom: '8px' } }, 'Category'),
          catChips,
        ]),
        h('div', { style: { marginBottom: '20px' } }, [
          h('div', { style: { display: 'flex', justifyContent: 'space-between', marginBottom: '6px' } }, [
            h('label', { for: 'rep-desc', style: { fontSize: '13px', fontWeight: 600 } }, 'Description'),
            descCount,
          ]),
          descInput,
          fieldErrEl('desc'),
        ]),
        h('div', { style: { display: 'flex', justifyContent: 'flex-end' } }, [nextBtn]),
      );
    } else if (state.step === 2) {
      const dateInput = h('input', {
        id: 'rep-date',
        type: 'date',
        class: 'input',
        max: today,
        value: state.event_date,
      });
      dateInput.addEventListener('change', (e) => {
        state.event_date = e.target.value;
      });

      const locList = h(
        'datalist',
        { id: 'campus-locs' },
        CAMPUS_LOCATIONS.map((l) => h('option', { value: l })),
      );
      const locInput = h('input', {
        id: 'rep-loc',
        class: 'input',
        list: 'campus-locs',
        value: state.location,
        placeholder: 'e.g. Library, Block A, Cafeteria',
      });
      locInput.addEventListener('input', (e) => {
        state.location = e.target.value;
      });

      const quickLocs = h(
        'div',
        { style: { display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' } },
        CAMPUS_LOCATIONS.slice(0, 7).map((l) =>
          h(
            'button',
            {
              type: 'button',
              class: 'btn btn-outline btn-sm',
              onClick: () => {
                state.location = l;
                locInput.value = l;
              },
            },
            l,
          ),
        ),
      );

      let hiddenInput = null;
      const hiddenBlock =
        state.type === 'found'
          ? (() => {
              hiddenInput = h(
                'textarea',
                {
                  id: 'rep-hidden',
                  class: 'textarea',
                  placeholder: 'e.g. Wallpaper image, engraved initials, or contents inside wallet (visible to staff only)',
                },
                state.hidden_details,
              );
              hiddenInput.addEventListener('input', (e) => {
                state.hidden_details = e.target.value;
              });
              return h('div', { style: { marginBottom: '20px' } }, [
                h('label', { for: 'rep-hidden', style: { display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' } }, 'Private verification detail (optional, staff-only)'),
                hiddenInput,
                h('div', { style: { fontSize: '12px', color: 'var(--sub)', marginTop: '4px' } }, 'Only campus security and administrators see this detail when reviewing claims.'),
              ]);
            })()
          : null;

      const backBtn = h(
        'button',
        {
          type: 'button',
          class: 'btn btn-outline',
          onClick: () => {
            state.step = 1;
            render();
          },
        },
        'Back',
      );
      const nextBtn = h('button', { type: 'button', class: 'btn btn-primary' }, 'Continue');
      nextBtn.addEventListener('click', () => {
        let bad = false;
        setErr('date', '');
        setErr('loc', '');
        if (!state.event_date || state.event_date > today) {
          setErr('date', 'Select a valid date (not in the future).');
          bad = true;
        }
        if (state.location.trim().length < 2) {
          setErr('loc', 'Specify where the item was lost or found.');
          bad = true;
        }
        if (!bad) {
          state.step = 3;
          render();
        }
      });

      card.append(
        h('div', { style: { marginBottom: '16px' } }, [
          h('label', { for: 'rep-date', style: { display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' } }, state.type === 'lost' ? 'Date lost' : 'Date found'),
          dateInput,
          fieldErrEl('date'),
        ]),
        h('div', { style: { marginBottom: '18px' } }, [
          h('label', { for: 'rep-loc', style: { display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' } }, 'Campus location'),
          locInput,
          locList,
          quickLocs,
          fieldErrEl('loc'),
        ]),
        hiddenBlock,
        h('div', { style: { display: 'flex', justifyContent: 'space-between' } }, [backBtn, nextBtn]),
      );
    } else if (state.step === 3) {
      const fileInput = h('input', {
        id: 'rep-file',
        type: 'file',
        accept: 'image/jpeg,image/png,image/webp',
        capture: 'environment',
        style: { display: 'none' },
      });

      const dropZone = h(
        'label',
        {
          for: 'rep-file',
          style: {
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '32px 20px',
            border: '2px dashed var(--border)',
            borderRadius: '16px',
            cursor: 'pointer',
            textAlign: 'center',
            background: 'var(--surface-2)',
            marginBottom: '16px',
          },
        },
        [
          h('div', { style: { fontWeight: 600, marginBottom: '4px' } }, 'Click or drop an optional photo'),
          h('div', { style: { fontSize: '12.5px', color: 'var(--sub)' } }, 'JPEG, PNG or WebP · automatically resized under 1 MB'),
          fileInput,
        ],
      );

      const previewBox = h('div', { style: { marginBottom: '16px' } });
      if (state.imagePreviewUrl) {
        previewBox.append(
          h('img', {
            src: state.imagePreviewUrl,
            alt: 'Selected item preview',
            style: { maxHeight: '220px', borderRadius: '12px', display: 'block', margin: '0 auto 10px' },
          }),
          h(
            'button',
            {
              type: 'button',
              class: 'btn btn-outline btn-sm',
              onClick: () => {
                state.imageBlob = null;
                state.imagePreviewUrl = '';
                render();
              },
            },
            'Remove photo',
          ),
        );
      }

      fileInput.addEventListener('change', async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        try {
          const blob = await compressImageFile(f);
          state.imageBlob = blob;
          state.imagePreviewUrl = URL.createObjectURL(blob);
          render();
        } catch (err) {
          toast(err.message || 'Could not process image.', true);
        }
      });

      card.append(
        dropZone,
        previewBox,
        h('div', { style: { display: 'flex', justifyContent: 'space-between' } }, [
          h(
            'button',
            {
              type: 'button',
              class: 'btn btn-outline',
              onClick: () => {
                state.step = 2;
                render();
              },
            },
            'Back',
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'btn btn-primary',
              onClick: () => {
                state.step = 4;
                render();
              },
            },
            'Review report',
          ),
        ]),
      );
    } else {
      // Step 4 Review & Submit
      const submitBtn = h(
        'button',
        { type: 'button', class: 'btn btn-primary', disabled: state.submitting },
        state.submitting ? 'Submitting...' : 'Submit report',
      );
      submitBtn.addEventListener('click', async () => {
        if (state.submitting) return;
        state.submitting = true;
        render();
        try {
          const created = await api.post(
            '/api/items',
            {
              type: state.type,
              name: state.name.trim(),
              category: state.category,
              description: state.description.trim(),
              event_date: state.event_date,
              location: state.location.trim(),
              hidden_details: state.type === 'found' ? state.hidden_details.trim() : null,
            },
            { 'Idempotency-Key': idempotencyKey },
          );
          if (state.imageBlob && created.item?.id) {
            const fd = new FormData();
            fd.append('file', state.imageBlob, 'photo.jpg');
            await api.upload(`/api/items/${created.item.id}/image`, fd);
          }
          toast('Report submitted successfully.');
          clearEl(container);
          const matchList = created.matches || [];
          container.append(
            h('div', { class: 'card' }, [
              h('h2', { style: { margin: '0 0 8px' } }, 'Report published'),
              h('p', { style: { color: 'var(--sub)', margin: '0 0 16px' } }, `"${created.item.name}" is now active (${created.item.status}).`),
              matchList.length > 0
                ? h('div', { style: { marginBottom: '18px' } }, [
                    h('h3', { style: { margin: '0 0 6px', fontSize: '16px' } }, `${matchList.length} possible match suggestion(s) found`),
                    h('p', { style: { fontSize: '13px', color: 'var(--sub)', margin: '0 0 10px' } }, MATCH_DISCLAIMER),
                    ...matchList.map((m) =>
                      h(
                        'a',
                        {
                          href: `#/item/${m.found_id}`,
                          class: 'card',
                          style: { display: 'block', padding: '12px 14px', marginBottom: '8px' },
                        },
                        `${m.found_name} (${m.score}% match · ${m.found_location})`,
                      ),
                    ),
                  ])
                : null,
              h('div', { style: { display: 'flex', gap: '10px', flexWrap: 'wrap' } }, [
                h('a', { href: `#/item/${created.item.id}`, class: 'btn btn-primary' }, 'View report'),
                h('a', { href: '#/mine', class: 'btn btn-outline' }, 'My reports'),
              ]),
            ]),
          );
        } catch (err) {
          state.submitting = false;
          toast(err.message || 'Unable to submit report.', true);
          render();
        }
      });

      card.append(
        h('h3', { style: { margin: '0 0 12px', fontSize: '17px' } }, 'Summary'),
        h('div', { style: { display: 'grid', gap: '8px', fontSize: '14px', marginBottom: '20px' } }, [
          h('div', {}, [h('strong', {}, 'Type: '), state.type === 'found' ? 'Found' : 'Lost']),
          h('div', {}, [h('strong', {}, 'Item: '), state.name]),
          h('div', {}, [h('strong', {}, 'Category: '), state.category]),
          h('div', {}, [h('strong', {}, 'Date: '), state.event_date]),
          h('div', {}, [h('strong', {}, 'Location: '), state.location]),
          h('div', {}, [h('strong', {}, 'Description: '), state.description]),
          state.imagePreviewUrl
            ? h('img', { src: state.imagePreviewUrl, alt: 'Preview', style: { maxHeight: '140px', borderRadius: '10px', marginTop: '6px' } })
            : h('div', { style: { color: 'var(--sub)' } }, 'No photo attached'),
        ]),
        h('div', { style: { display: 'flex', justifyContent: 'space-between' } }, [
          h(
            'button',
            {
              type: 'button',
              class: 'btn btn-outline',
              onClick: () => {
                state.step = 3;
                render();
              },
            },
            'Back',
          ),
          submitBtn,
        ]),
      );
    }

    container.append(head, stepper, card);
  }

  render();
}
