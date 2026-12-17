async function req(method, url, body) {
  let r;
  try {
    r = await fetch(url, { method, headers: body ? { 'content-type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined });
  } catch {
    const e = new Error('Lost contact with the site. Check your connection and try again.'); e.code = 'OFFLINE'; throw e;
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    // Signed out elsewhere, or the session ran out: back to the sign-in page.
    if (r.status === 401 && data.code === 'SIGNIN' && !url.startsWith('/api/auth/')) { location.assign('/'); await new Promise(() => {}); }
    const e = new Error(data.error || 'Request failed.'); e.code = data.code; throw e;
  }
  return data;
}
export const api = {
  state: () => req('GET', '/api/state'),
  saveSettings: s => req('PUT', '/api/settings', s),
  issues: () => req('GET', '/api/issues'),
  issue: id => req('GET', '/api/issues/' + id),
  create: (kind, from) => req('POST', '/api/issues', { kind, from }),
  save: (doc, base, force) => req('PUT', '/api/issues/' + doc.id, { ...doc, base, force: !!force }),
  me: () => req('GET', '/api/auth/me'),
  login: (name, password) => req('POST', '/api/auth/login', { name, password }),
  setup: p => req('POST', '/api/auth/setup', p),
  logout: () => req('POST', '/api/auth/logout', {}),
  password: (current, next) => req('POST', '/api/auth/password', { current, next }),
  inviteInfo: t => req('GET', '/api/auth/invite/' + encodeURIComponent(t)),
  acceptInvite: (token, password) => req('POST', '/api/auth/invite', { token, password }),
  users: () => req('GET', '/api/users'),
  addUser: p => req('POST', '/api/users', p),
  updateUser: (id, p) => req('PUT', '/api/users/' + id, p),
  inviteUser: (id, send) => req('POST', `/api/users/${id}/invite`, { send: !!send }),
  resetUser: (id, send) => req('POST', `/api/users/${id}/reset`, { send: !!send }),
  removeUser: id => req('DELETE', '/api/users/' + id),
  forgot: who => req('POST', '/api/auth/forgot', { who }),
  myEmail: (email, current) => req('POST', '/api/auth/email', { email, current }),
  mailTest: to => req('POST', '/api/mail/test', { to }),
  remove: id => req('DELETE', '/api/issues/' + id),
  upload: dataUrl => req('POST', '/api/upload', { dataUrl }),
  isbn: n => req('GET', '/api/isbn/' + encodeURIComponent(n)),
  command: p => req('POST', '/api/ai/command', p),
  news: (topic, days, issueDate) => req('POST', '/api/ai/news', { topic, days, issueDate }),
  importUrl: p => req('POST', '/api/ai/import', p),
  art: p => req('POST', '/api/ai/art', p),
  extract: url => req('POST', '/api/extract', { url }),
  storeEvents: () => req('GET', '/api/store-events'),
  history: id => req('GET', `/api/issues/${id}/history`),
  restore: (id, at) => req('POST', `/api/issues/${id}/restore`, { at }),
  deleted: () => req('GET', '/api/deleted'),
  restoreDeleted: id => req('POST', `/api/deleted/${id}/restore`, {}),
  pageImages: id => req('GET', `/api/issues/${id}/pages`),
  proof: doc => req('POST', '/api/proof', { doc }),
  art: (q, all, offset) => req('GET', `/api/art?q=${encodeURIComponent(q)}${all ? '&all=1' : ''}&offset=${offset || 0}`),
  pullFilms: (seed, skip) => req('POST', '/api/pull/films', { seed, skip }),
  pullMusic: () => req('POST', '/api/pull/music', {}),
  update: () => req('GET', '/api/update'),
  watch: refresh => req('GET', '/api/watch' + (refresh ? '?refresh=1' : '')),
  testKey: which => req('POST', '/api/keys/test', { which }),
  log: () => req('GET', '/api/log'),
  addLog: e => req('POST', '/api/log', e),
  markLog: (ids, usedIn) => req('PUT', '/api/log', { ids, usedIn }),
  removeLog: id => req('DELETE', '/api/log/' + id),
  interview: id => req('GET', `/api/issues/${id}/interview`),
  saveInterview: (id, data) => req('PUT', `/api/issues/${id}/interview`, data),
  interviewNext: p => req('POST', '/api/ai/interview/next', p),
  interviewQuestions: p => req('POST', '/api/ai/interview/questions', p),
  interviewWrite: p => req('POST', '/api/ai/interview/write', p),
  read: p => req('POST', '/api/ai/read', p),
  fit: p => req('POST', '/api/ai/fit', p)
};
