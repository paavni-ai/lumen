// Shared plumbing for AI providers: errors, HTTP with timeout + polite retry, status mapping.
class AIError extends Error { constructor(msg, status = 502, code = 'ai_error') { super(msg); this.status = status; this.code = code; } }

function mapHttpError(label, status, body) {
  const detail = (body && (body.error && (body.error.message || body.error)) || body.message || '').toString().slice(0, 300);
  if (status === 401 || status === 403) return new AIError(label + ' rejected the API key (' + status + '). Check that the key is correct, active and allowed to use the chosen model.' + (detail ? ' Provider said: ' + detail : ''), 503, 'ai_bad_key');
  if (status === 429) return new AIError(label + ' is rate-limiting or out of quota right now. Wait a minute and try again, or check your plan limits.' + (detail ? ' Provider said: ' + detail : ''), 429, 'ai_rate_limited');
  if (status === 404 || status === 400) return new AIError(label + ' refused the request (' + status + '). ' + (detail || 'The model name may be wrong or retired.'), 502, 'ai_bad_request');
  if (status >= 500) return new AIError(label + ' is having a problem (' + status + '). Try again shortly.' + (detail ? ' ' + detail : ''), 502, 'ai_unavailable');
  return new AIError(label + ' request failed (' + status + ').' + (detail ? ' ' + detail : ''), 502, 'ai_error');
}

// POST JSON; retries 429/503/529 up to twice, honouring Retry-After (max 15 s).
async function postJSON(label, url, headers, payload, { signal, timeoutMs = 120000 } = {}) {
  for (let attempt = 0; ; attempt++) {
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), timeoutMs);
    if (signal) signal.addEventListener('abort', () => ctl.abort(), { once: true });
    let res;
    try { res = await fetch(url, { method: 'POST', signal: ctl.signal, headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(payload) }); }
    catch (e) { clearTimeout(timer); throw new AIError(ctl.signal.aborted ? label + ' took too long to answer (over ' + Math.round(timeoutMs / 1000) + 's).' : 'Could not reach ' + label + ': ' + e.message, 502, 'ai_unreachable'); }
    clearTimeout(timer);
    const body = await res.json().catch(() => ({}));
    if (res.ok) return body;
    if ([429, 503, 529].includes(res.status) && attempt < 2) {
      const ra = Number(res.headers.get('retry-after')); const wait = Math.min(15, Number.isFinite(ra) && ra > 0 ? ra : 2 * (attempt + 1));
      await new Promise((r) => setTimeout(r, wait * 1000)); continue;
    }
    throw mapHttpError(label, res.status, body);
  }
}
module.exports = { AIError, postJSON, mapHttpError };
