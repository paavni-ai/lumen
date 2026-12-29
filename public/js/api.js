// A tab can remain open while the local offset changes.
const headers = () => ({ 'X-Requested-With': 'lumen', 'X-TZ-Offset': String(new Date().getTimezoneOffset()) });
export class ApiError extends Error { constructor(msg, status, data) { super(msg); this.status = status; this.data = data; } }
async function req(method, url, body) {
  const opts = { method, headers: headers(), credentials: 'same-origin' };
  if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
  let res;
  try { res = await fetch(url, opts); } catch { throw new ApiError('Cannot reach the server. Check your connection and try again.', 0); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || 'Request failed (' + res.status + ')', res.status, data);
  return data;
}
export const api = {
  get: (u) => req('GET', u), post: (u, b) => req('POST', u, b || {}), put: (u, b) => req('PUT', u, b || {}), del: (u, b) => req('DELETE', u, b),
  // XHR so we can report real upload progress.
  upload(url, files, onProgress) {
    return new Promise((resolve, reject) => {
      const fd = new FormData(); for (const f of files) fd.append('files', f, f.name);
      const x = new XMLHttpRequest(); x.open('POST', url); x.setRequestHeader('X-Requested-With', 'lumen');
      x.upload.onprogress = (e) => e.lengthComputable && onProgress && onProgress(e.loaded / e.total);
      x.onerror = () => reject(new ApiError('Upload failed - check your connection.', 0));
      x.onload = () => { let d = {}; try { d = JSON.parse(x.responseText); } catch {} (x.status < 300 || d.results) ? resolve(d) : reject(new ApiError(d.error || 'Upload failed', x.status, d)); };
      x.send(fd);
    });
  },
};
