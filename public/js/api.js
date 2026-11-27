let memToken = null;
let cachedMe = undefined;

export function setMemoryToken(token) {
  memToken = token || null;
}

export function clearCachedMe() {
  cachedMe = undefined;
}

async function request(method, path, body = undefined, extraHeaders = {}) {
  const headers = {
    'X-Requested-With': 'fetch',
    ...extraHeaders,
  };
  if (memToken) {
    headers['Authorization'] = `Bearer ${memToken}`;
  }
  const opts = {
    method,
    credentials: 'include',
    headers,
  };
  if (body !== undefined) {
    if (body instanceof FormData) {
      opts.body = body;
    } else {
      headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
  }
  const res = await fetch(path, opts);
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();
  if (!res.ok) {
    let errObj = { code: 'HTTP_ERROR', message: 'Request failed.', fields: {} };
    if (data && typeof data === 'object') {
      if (data.error) {
        errObj = data.error;
      } else if (data.detail && typeof data.detail === 'object' && data.detail.error) {
        errObj = data.detail.error;
      } else if (Array.isArray(data.detail) && data.detail.length > 0) {
        const fields = {};
        for (const item of data.detail) {
          const loc = Array.isArray(item.loc) ? item.loc[item.loc.length - 1] : null;
          if (loc && typeof loc === 'string' && !fields[loc]) {
            fields[loc] = item.msg || 'Invalid value.';
          }
        }
        errObj = {
          code: 'VALIDATION_ERROR',
          message: data.detail[0]?.msg || 'Please fix the highlighted fields.',
          fields,
        };
      } else if (typeof data.detail === 'string') {
        errObj = { code: 'HTTP_ERROR', message: data.detail, fields: {} };
      }
    }
    const err = new Error(errObj.message || 'Request failed.');
    err.status = res.status;
    err.code = errObj.code;
    err.fields = errObj.fields || {};
    throw err;
  }
  return data;
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body, headers) => request('POST', path, body, headers),
  patch: (path, body) => request('PATCH', path, body),
  put: (path, body) => request('PUT', path, body),
  del: (path) => request('DELETE', path),
  upload: (path, formData) => request('POST', path, formData),
  async getMe(force = false) {
    if (!force && cachedMe !== undefined) return cachedMe;
    try {
      const data = await request('GET', '/api/auth/me');
      cachedMe = data && data.user ? data.user : null;
      return cachedMe;
    } catch {
      cachedMe = null;
      return null;
    }
  },
};
