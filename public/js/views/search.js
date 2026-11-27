import { api } from '../api.js';
import { CATEGORIES } from '../strings.js';
import { clearEl, emptyState, formatDate, h, itemThumbnail, statusPill } from '../ui.js';

export async function renderSearch(root, _user, queryParams) {
  clearEl(root);
  root.className = 'app-content view-enter';

  const state = {
    q: queryParams.get('q') || '',
    type: queryParams.get('type') || '',
    category: queryParams.get('category') || '',
    location: queryParams.get('location') || '',
    date_from: queryParams.get('date_from') || '',
    date_to: queryParams.get('date_to') || '',
    status: queryParams.get('status') || '',
    sort: queryParams.get('sort') || 'newest',
    page: Math.max(1, Number(queryParams.get('page') || 1)),
    viewMode: 'grid',
  };

  const head = h('div', { class: 'page-head' }, [
    h('div', {}, [
      h('h1', { class: 'page-title' }, 'Search Campus Reports'),
      h('p', { class: 'page-sub' }, 'Filter active lost and found items across Medicaps University.'),
    ]),
    h('div', { class: 'seg-group' }, [
      h('button', { type: 'button', id: 'vm-grid', class: 'seg-btn is-active' }, 'Grid'),
      h('button', { type: 'button', id: 'vm-list', class: 'seg-btn' }, 'List'),
    ]),
  ]);

  const qInput = h('input', {
    id: 'sr-q',
    class: 'input',
    type: 'search',
    value: state.q,
    placeholder: 'Keyword (e.g. wallet, laptop, keys)...',
    style: { flex: '2', minWidth: '200px' },
  });
  const locInput = h('input', {
    id: 'sr-loc',
    class: 'input',
    value: state.location,
    placeholder: 'Location (e.g. Library)',
    style: { flex: '1', minWidth: '140px' },
  });
  const dateFrom = h('input', { id: 'sr-df', type: 'date', class: 'input', value: state.date_from, title: 'From date', style: { width: '150px' } });
  const dateTo = h('input', { id: 'sr-dt', type: 'date', class: 'input', value: state.date_to, title: 'To date', style: { width: '150px' } });
  const statusSelect = h(
    'select',
    { id: 'sr-status', class: 'select', style: { width: '140px' } },
    [
      h('option', { value: '' }, 'All statuses'),
      h('option', { value: 'active' }, 'Active / Matched'),
      h('option', { value: 'claimed' }, 'Claimed'),
      h('option', { value: 'returned' }, 'Returned'),
    ],
  );
  statusSelect.value = state.status;

  const sortSelect = h('select', { id: 'sr-sort', class: 'select', style: { width: '130px' } }, [
    h('option', { value: 'newest' }, 'Newest'),
    h('option', { value: 'oldest' }, 'Oldest'),
  ]);
  sortSelect.value = state.sort;

  const typeSeg = h('div', { class: 'seg-group', role: 'group', 'aria-label': 'Type filter' });
  const catWrap = h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } });
  const resultsSlot = h('div');
  const pagerSlot = h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '20px' } });

  function syncUrl() {
    const p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.type) p.set('type', state.type);
    if (state.category) p.set('category', state.category);
    if (state.location) p.set('location', state.location);
    if (state.date_from) p.set('date_from', state.date_from);
    if (state.date_to) p.set('date_to', state.date_to);
    if (state.status) p.set('status', state.status);
    if (state.sort !== 'newest') p.set('sort', state.sort);
    if (state.page > 1) p.set('page', String(state.page));
    const qs = p.toString();
    history.replaceState(null, '', `#/search${qs ? `?${qs}` : ''}`);
  }

  function renderChips() {
    clearEl(typeSeg);
    [
      { v: '', l: 'All' },
      { v: 'lost', l: 'Lost' },
      { v: 'found', l: 'Found' },
    ].forEach((t) => {
      typeSeg.appendChild(
        h(
          'button',
          {
            type: 'button',
            class: `seg-btn ${state.type === t.v ? 'is-active' : ''}`,
            onClick: () => {
              state.type = t.v;
              state.page = 1;
              renderChips();
              loadResults();
            },
          },
          t.l,
        ),
      );
    });

    clearEl(catWrap);
    ['', ...CATEGORIES].forEach((c) => {
      catWrap.appendChild(
        h(
          'button',
          {
            type: 'button',
            class: `btn btn-sm ${state.category === c ? 'btn-primary' : 'btn-outline'}`,
            onClick: () => {
              state.category = c;
              state.page = 1;
              renderChips();
              loadResults();
            },
          },
          c || 'All categories',
        ),
      );
    });
  }

  async function loadResults() {
    syncUrl();
    clearEl(resultsSlot);
    resultsSlot.appendChild(h('div', { class: 'skeleton', style: { height: '200px' } }));

    const p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.type) p.set('type', state.type);
    if (state.category) p.set('category', state.category);
    if (state.location) p.set('location', state.location);
    if (state.date_from) p.set('date_from', state.date_from);
    if (state.date_to) p.set('date_to', state.date_to);
    if (state.status) p.set('status', state.status);
    p.set('sort', state.sort);
    p.set('page', String(state.page));
    p.set('page_size', '12');

    try {
      const data = await api.get(`/api/search?${p.toString()}`);
      clearEl(resultsSlot);
      clearEl(pagerSlot);

      if (!data.items || data.items.length === 0) {
        resultsSlot.appendChild(
          emptyState(
            'No records match your search',
            'Try clearing one of your filters or search by a campus block name.',
            'Report it instead',
            state.type === 'found' ? '#/report/found' : '#/report/lost',
          ),
        );
        return;
      }

      if (state.viewMode === 'grid') {
        const grid = h('div', { class: 'items-grid' });
        for (const item of data.items) {
          grid.appendChild(
            h('a', { href: `#/item/${item.id}`, class: 'item-card' }, [
              itemThumbnail(item),
              h('div', { class: 'item-card-body' }, [
                h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } }, [
                  statusPill(item.type),
                  item.status !== 'active' ? statusPill(item.status) : null,
                ]),
                h('h3', { class: 'item-card-title' }, item.name),
                h('div', { class: 'item-card-meta' }, `${item.category} · ${item.location}`),
                h('div', { class: 'item-card-meta' }, formatDate(item.event_date)),
              ]),
            ]),
          );
        }
        resultsSlot.appendChild(grid);
      } else {
        const tableWrap = h('div', { class: 'table-wrap' });
        const tbody = h('tbody');
        for (const item of data.items) {
          tbody.appendChild(
            h('tr', {}, [
              h('td', {}, statusPill(item.type)),
              h('td', {}, h('a', { href: `#/item/${item.id}`, style: { fontWeight: 600 } }, item.name)),
              h('td', {}, item.category),
              h('td', {}, item.location),
              h('td', { class: 'tabular-nums' }, formatDate(item.event_date)),
              h('td', {}, statusPill(item.status)),
            ]),
          );
        }
        tableWrap.appendChild(
          h('table', { class: 'data-table' }, [
            h('thead', {}, h('tr', {}, ['Type', 'Item', 'Category', 'Location', 'Date', 'Status'].map((t) => h('th', {}, t)))),
            tbody,
          ]),
        );
        resultsSlot.appendChild(tableWrap);
      }

      const totalPages = Math.max(1, Math.ceil(data.total / data.page_size));
      pagerSlot.append(
        h('div', { class: 'tabular-nums', style: { fontSize: '13px', color: 'var(--sub)' } }, `Showing page ${data.page} of ${totalPages} (${data.total} total)`),
        h('div', { style: { display: 'flex', gap: '8px' } }, [
          h(
            'button',
            {
              type: 'button',
              class: 'btn btn-outline btn-sm',
              disabled: state.page <= 1,
              onClick: () => {
                state.page--;
                loadResults();
              },
            },
            'Previous',
          ),
          h(
            'button',
            {
              type: 'button',
              class: 'btn btn-outline btn-sm',
              disabled: state.page >= totalPages,
              onClick: () => {
                state.page++;
                loadResults();
              },
            },
            'Next',
          ),
        ]),
      );
    } catch (err) {
      clearEl(resultsSlot);
      resultsSlot.appendChild(h('div', { class: 'card' }, err.message || 'Search failed.'));
    }
  }

  let debounceTimer = null;
  const triggerSearch = () => {
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      state.q = qInput.value.trim();
      state.location = locInput.value.trim();
      state.date_from = dateFrom.value;
      state.date_to = dateTo.value;
      state.status = statusSelect.value;
      state.sort = sortSelect.value;
      state.page = 1;
      loadResults();
    }, 220);
  };

  [qInput, locInput].forEach((inp) => inp.addEventListener('input', triggerSearch));
  [dateFrom, dateTo, statusSelect, sortSelect].forEach((inp) => inp.addEventListener('change', triggerSearch));

  const filterCard = h('div', { class: 'card', style: { marginBottom: '20px' } }, [
    h('div', { class: 'filter-bar' }, [typeSeg, qInput, locInput]),
    h('div', { class: 'filter-bar', style: { marginBottom: 0 } }, [catWrap, dateFrom, dateTo, statusSelect, sortSelect]),
  ]);

  root.append(head, filterCard, resultsSlot, pagerSlot);

  document.getElementById('vm-grid').addEventListener('click', (e) => {
    state.viewMode = 'grid';
    e.currentTarget.classList.add('is-active');
    document.getElementById('vm-list').classList.remove('is-active');
    loadResults();
  });
  document.getElementById('vm-list').addEventListener('click', (e) => {
    state.viewMode = 'list';
    e.currentTarget.classList.add('is-active');
    document.getElementById('vm-grid').classList.remove('is-active');
    loadResults();
  });

  renderChips();
  loadResults();
}
