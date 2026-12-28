export async function api(endpoint, { method = 'GET', data = null, headers = {} } = {}) {
    let url = '/kitchen' + endpoint;
    const opts = { method, headers: { ...headers } };

    if (method === 'GET' && data) {
        url += '?' + new URLSearchParams(data);
    } else if (data instanceof FormData) {
        // NIE ustawiaj Content-Type, przeglądarka zrobi to sama
        opts.body = data;
    } else if (data) {
        opts.headers['Content-Type'] = 'application/json';
        opts.body = JSON.stringify(data);
    }

    const res = await fetch(url, opts);

    let payload = null;
    try {
        payload = await res.json();
    } catch (e) {}

    return {
        ok:      res.ok,
        success:  res.ok,
        status:   res.ok ? 'success' : 'error',
        httpStatus: res.status,
        data:    payload,
        ...payload
    };
}
