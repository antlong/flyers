import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useApp } from '../store.js';
import { Dialog } from './assistant.jsx';

const Pass = ({ label, value, onChange, fresh }) => <label>{label}<input type="password" autoComplete={fresh ? 'new-password' : 'current-password'} value={value} onChange={e => onChange(e.target.value)} /></label>;
function Card({ title, lede, children, onSubmit, busy, error, action }) {
  return (
    <div className="splash"><form className="signin" onSubmit={e => { e.preventDefault(); if (!busy) onSubmit(); }}>
      <h1>Flyer Builder</h1>
      <h2>{title}</h2>{lede && <p className="note">{lede}</p>}
      {children}
      {error && <p className="err" role="alert">{error}</p>}
      <button className="primary" disabled={busy}>{busy ? 'One moment…' : action}</button>
    </form></div>
  );
}
function useForm(send) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const go = async () => { setBusy(true); setError(''); try { await send(); location.assign('/'); } catch (e) { setError(e.message); setBusy(false); } };
  return { busy, error, go, setError };
}

export function SignIn() {
  const [name, setName] = useState(''), [password, setPassword] = useState(''), [forgot, setForgot] = useState(false), [note, setNote] = useState('');
  const f = useForm(() => api.login(name, password));
  const ask = async () => { try { const r = await api.forgot(name); setNote(r.mail ? 'If that account has an email address, a link to choose a new password is on its way. It works for one hour.' : 'This site cannot send email yet. Ask the owner for a new link.'); } catch (e) { setNote(e.message); } };
  if (forgot) return (
    <Card title="Forgot your password" lede="Enter your name or your email address." onSubmit={ask} action="Send me a link">
      <label>Name or email<input autoFocus value={name} onChange={e => setName(e.target.value)} /></label>
      {note && <p className="note" role="status">{note}</p>}
      <button type="button" className="link" onClick={() => { setForgot(false); setNote(''); }}>Back to sign in</button>
    </Card>
  );
  return (
    <Card title="Sign in" onSubmit={f.go} busy={f.busy} error={f.error} action="Sign in">
      <label>Name or email<input autoFocus autoComplete="username" value={name} onChange={e => setName(e.target.value)} /></label>
      <Pass label="Password" value={password} onChange={setPassword} />
      <button type="button" className="link" onClick={() => setForgot(true)}>Forgot your password?</button>
    </Card>
  );
}
export function Setup({ needCode }) {
  const [code, setCode] = useState(''), [name, setName] = useState(''), [password, setPassword] = useState(''), [again, setAgain] = useState('');
  const f = useForm(() => { if (password !== again) throw new Error('The two passwords are not the same.'); return api.setup({ code, name, password }); });
  return (
    <Card title="Set up the owner account" lede={needCode ? 'This site has no owner yet. The setup code is printed in the server log when the site starts.' : 'This site is new and has no owner yet. Choose the name and password you will sign in with.'} onSubmit={f.go} busy={f.busy} error={f.error} action="Create the owner account">
      {needCode && <label>Setup code<input autoFocus autoComplete="off" value={code} onChange={e => setCode(e.target.value)} /></label>}
      <label>Your name (you sign in with it)<input autoComplete="username" value={name} onChange={e => setName(e.target.value)} /></label>
      <Pass fresh label="Password (10 characters or more)" value={password} onChange={setPassword} />
      <Pass fresh label="Password again" value={again} onChange={setAgain} />
    </Card>
  );
}
export function Invite({ token }) {
  const [who, setWho] = useState(null), [gone, setGone] = useState(''), [password, setPassword] = useState(''), [again, setAgain] = useState('');
  useEffect(() => { api.inviteInfo(token).then(setWho, e => setGone(e.message)); }, [token]);
  const f = useForm(() => { if (password !== again) throw new Error('The two passwords are not the same.'); return api.acceptInvite(token, password); });
  if (gone) return <div className="splash"><div><h1>Flyer Builder</h1><p>{gone}</p></div></div>;
  if (!who) return <div className="splash"><div><h1>Flyer Builder</h1></div></div>;
  return (
    <Card title={who.reset ? 'Choose a new password' : `Welcome, ${who.name}`} lede={`You sign in as “${who.name}”. Choose a password to finish.`} onSubmit={f.go} busy={f.busy} error={f.error} action="Save and start">
      <Pass fresh label="Password (10 characters or more)" value={password} onChange={setPassword} />
      <Pass fresh label="Password again" value={again} onChange={setAgain} />
    </Card>
  );
}

const ROLE = { owner: 'Owner', editor: 'Editor', writer: 'Writer', viewer: 'Viewer' };
export function AccountDialog() {
  const user = useApp(s => s.user);
  const [current, setCurrent] = useState(''), [next, setNext] = useState(''), [email, setEmail] = useState(user?.email || ''), [msg, setMsg] = useState('');
  const close = () => useApp.setState({ dialog: null });
  const change = async () => { try { await api.password(current, next); setCurrent(''); setNext(''); setMsg('Password changed. Other devices have been signed out.'); } catch (e) { setMsg(e.message); } };
  const saveEmail = async () => { try { const r = await api.myEmail(email, current); useApp.setState({ user: r.user }); setMsg('Email saved.'); } catch (e) { setMsg(e.message); } };
  const out = async () => { await useApp.getState().flush().catch(() => {}); await api.logout().catch(() => {}); location.assign('/'); };
  return (
    <Dialog title="Account" onClose={close}>
      <p className="note" style={{ marginTop: 0 }}>Signed in as <b>{user?.name}</b> ({ROLE[user?.role] || ''}).</p>
      <div className="card">
        <Pass label="Current password (needed to change anything here)" value={current} onChange={setCurrent} />
        <label>Email, for a forgotten-password link<input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
        <div className="row"><button disabled={!current || email === (user?.email || '')} onClick={saveEmail}>Save email</button></div>
        <Pass fresh label="New password (10 characters or more)" value={next} onChange={setNext} />
        <div className="row"><button disabled={!current || next.length < 10} onClick={change}>Change password</button></div>
        {msg && <p className="note" role="status">{msg}</p>}
      </div>
      <div className="actions"><button onClick={out}>Sign out</button><button className="primary" onClick={close}>Done</button></div>
    </Dialog>
  );
}

const ago = t => { if (!t) return 'never'; const m = Math.round((Date.now() - t) / 60000); return m < 15 ? 'now' : m < 90 ? m + ' min ago' : m < 2880 ? Math.round(m / 60) + ' hours ago' : Math.round(m / 1440) + ' days ago'; };
const ABOUT_ROLE = 'Editor: writes, and can also delete issues and manage the team. Writer: writes, edits, looks things up, exports. Viewer: reads and exports only.';

// The team page: who can sign in, what each may do, and the mailbox the site sends invites from.
export function TeamDialog() {
  const me = useApp(s => s.user), settings = useApp(s => s.settings);
  const mailOn = !!settings?.mail?.ready;
  const [users, setUsers] = useState([]), [msg, setMsg] = useState(''), [link, setLink] = useState(null);
  const [name, setName] = useState(''), [email, setEmail] = useState(''), [role, setRole] = useState('writer');
  const close = () => useApp.setState({ dialog: null });
  const load = () => api.users().then(setUsers, e => setMsg(e.message));
  useEffect(() => { load(); }, []);
  const run = async (fn, done) => {
    setMsg(''); setLink(null);
    try {
      const r = await fn();
      if (r?.link) { setLink({ name: r.user.name, url: r.link, sent: r.sent }); if (r.mailError) setMsg(r.mailError + ' Copy the link and send it yourself.'); }
      else if (done) setMsg(done);
      await load();
    } catch (e) { setMsg(e.message); }
  };
  const add = () => run(async () => { const r = await api.addUser({ name, email, role, send: mailOn && !!email }); setName(''); setEmail(''); return r; });
  return (
    <Dialog title="Team" onClose={close} lede="Everyone who can sign in. Each person chooses their own password; nobody else ever sees it.">
      <table className="team"><thead><tr><th>Name</th><th>Role</th><th>Status</th><th>Last active</th><th /></tr></thead><tbody>
        {users.map(u => { const fixed = u.role === 'owner' || u.id === me?.id; return (
          <tr key={u.id} className={u.paused ? 'paused' : ''}>
            <td><b>{u.name}</b>{u.id === me?.id && ' (you)'}<small>{u.email || 'no email'}</small></td>
            <td>{fixed ? ROLE[u.role] : <select aria-label={'Role for ' + u.name} value={u.role} onChange={e => run(() => api.updateUser(u.id, { role: e.target.value }), `${u.name} is now ${e.target.value === 'editor' ? 'an' : 'a'} ${e.target.value}.`)}>{['editor', 'writer', 'viewer'].map(r => <option key={r} value={r}>{ROLE[r]}</option>)}</select>}</td>
            <td>{u.paused ? 'Paused' : u.pending ? 'Invited' : 'Active'}</td>
            <td>{u.pending ? 'never' : ago(u.lastSeen)}</td>
            <td className="tacts">{!fixed && <>
              {u.pending && <button className="sm" onClick={() => run(() => api.inviteUser(u.id, false))}>Copy link</button>}
              {u.pending && mailOn && u.email && <button className="sm" onClick={() => run(() => api.inviteUser(u.id, true))}>Email again</button>}
              {!u.pending && <button className="sm" title="Signs them out and gives them a link to choose a new password." onClick={() => { if (confirm(`Reset ${u.name}'s password? Their current one stops working now.`)) run(() => api.resetUser(u.id, mailOn && !!u.email)); }}>Reset password</button>}
              <button className="sm" title={u.paused ? 'Let them sign in again.' : 'Stops them signing in, without removing them.'} onClick={() => run(() => api.updateUser(u.id, { paused: !u.paused }), u.paused ? `${u.name} can sign in again.` : `${u.name} is paused and signed out.`)}>{u.paused ? 'Resume' : 'Pause'}</button>
              <button className="sm danger" onClick={() => { if (confirm(`Remove ${u.name}? They will no longer be able to sign in. Nothing they wrote is deleted.`)) run(() => api.removeUser(u.id), `${u.name} is removed.`); }}>Remove</button>
            </>}</td>
          </tr>); })}
      </tbody></table>
      {link && <div className="invite card"><p className="note" style={{ marginTop: 0 }}>{link.sent ? <>The link has been emailed to <b>{link.name}</b>. Here it is as well:</> : <>Send this link to <b>{link.name}</b>. It works once and lets them choose their password.</>}</p>
        <div className="row"><input readOnly value={link.url} onFocus={e => e.target.select()} /><button onClick={() => navigator.clipboard?.writeText(link.url).then(() => setMsg('Link copied.'), () => {})}>Copy</button></div></div>}
      {msg && <p className="note" role="status">{msg}</p>}
      <h2>Add someone</h2>
      <div className="card">
        <div className="row addrow">
          <label>Name<input value={name} onChange={e => setName(e.target.value)} /></label>
          <label>Email{mailOn ? '' : ' (optional)'}<input type="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
          <label>Role<select value={role} onChange={e => setRole(e.target.value)}>{['editor', 'writer', 'viewer'].map(r => <option key={r} value={r}>{ROLE[r]}</option>)}</select></label>
          <button className="primary" disabled={name.trim().length < 2} onClick={add}>{mailOn && email ? 'Add and email invite' : 'Add and get link'}</button>
        </div>
        <p className="note">{ABOUT_ROLE}{!mailOn && ' Email is not set up, so you get a link to send yourself.'}</p>
      </div>
      {me?.role === 'owner' && <MailCard />}
      <div className="actions"><button className="primary" onClick={close}>Done</button></div>
    </Dialog>
  );
}

// Owner only: the mailbox the site sends from.
function MailCard() {
  const settings = useApp(s => s.settings), m = settings?.mail || {};
  const [host, setHost] = useState(m.host || ''), [port, setPort] = useState(String(m.port || 465)), [user, setUser] = useState(m.user || ''), [from, setFrom] = useState(m.from || ''), [pass, setPass] = useState(''), [msg, setMsg] = useState('');
  const put = async patch => { const s = await api.saveSettings(patch); useApp.setState({ settings: { ...useApp.getState().settings, mail: s.mail } }); return s; };
  const save = async () => { try { await put({ mail: { host, port: Number(port), user, from }, ...(pass ? { mailPass: pass } : {}) }); setPass(''); setMsg('Saved.'); } catch (e) { setMsg(e.message); } };
  const test = async () => { setMsg('Sending…'); try { const r = await api.mailTest(''); setMsg('Test sent to ' + r.to + '.'); } catch (e) { setMsg(e.message); } };
  return (<>
    <h2>Email the site sends from</h2>
    <div className="card">
      <p className="note" style={{ marginTop: 0 }}>Used only for invites and forgotten-password links. Make a mailbox on your hosting (for example times@yourdomain.com) and copy its outgoing (SMTP) settings here. The password is kept encrypted on the server and is never shown again.</p>
      <div className="row addrow">
        <label>Outgoing server<input placeholder="mail.yourdomain.com" value={host} onChange={e => setHost(e.target.value)} /></label>
        <label>Port<select value={port} onChange={e => setPort(e.target.value)}><option value="465">465 (SSL)</option><option value="587">587 (STARTTLS)</option><option value="2525">2525</option></select></label>
        <label>Mailbox address<input type="email" placeholder="times@yourdomain.com" value={from} onChange={e => { setFrom(e.target.value); if (!user || user === from) setUser(e.target.value); }} /></label>
        <label>Mailbox password<input type="password" autoComplete="new-password" placeholder={m.hasPass ? 'saved; type to replace' : ''} value={pass} onChange={e => setPass(e.target.value)} /></label>
      </div>
      <div className="row"><button onClick={save} disabled={!host || !from}>Save</button><button onClick={test} disabled={!m.ready} title="Sends a test to the email address on your own account.">Send me a test</button>
        {m.host && <button className="danger" onClick={async () => { try { await put({ clearMail: true }); setHost(''); setFrom(''); setUser(''); setMsg('Email is turned off.'); } catch (e) { setMsg(e.message); } }}>Turn off</button>}</div>
      {msg && <p className="note" role="status">{msg}</p>}
    </div>
  </>);
}
