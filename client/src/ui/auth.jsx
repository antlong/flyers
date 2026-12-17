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
  const [name, setName] = useState(''), [password, setPassword] = useState('');
  const f = useForm(() => api.login(name, password));
  return (
    <Card title="Sign in" onSubmit={f.go} busy={f.busy} error={f.error} action="Sign in">
      <label>Name<input autoFocus autoComplete="username" value={name} onChange={e => setName(e.target.value)} /></label>
      <Pass label="Password" value={password} onChange={setPassword} />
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
    <Card title={`Welcome, ${who.name}`} lede={`You sign in as “${who.name}”. Choose a password to finish.`} onSubmit={f.go} busy={f.busy} error={f.error} action="Save and start">
      <Pass fresh label="Password (10 characters or more)" value={password} onChange={setPassword} />
      <Pass fresh label="Password again" value={again} onChange={setAgain} />
    </Card>
  );
}

export function AccountDialog() {
  const user = useApp(s => s.user);
  const [current, setCurrent] = useState(''), [next, setNext] = useState(''), [msg, setMsg] = useState('');
  const close = () => useApp.setState({ dialog: null });
  const change = async () => { try { await api.password(current, next); setCurrent(''); setNext(''); setMsg('Password changed. Other devices have been signed out.'); } catch (e) { setMsg(e.message); } };
  const out = async () => { await useApp.getState().flush().catch(() => {}); await api.logout().catch(() => {}); location.assign('/'); };
  return (
    <Dialog title="Account" onClose={close}>
      <p className="note" style={{ marginTop: 0 }}>Signed in as <b>{user?.name}</b> ({user?.role === 'owner' ? 'owner' : 'writer'}).</p>
      <div className="card">
        <Pass label="Current password" value={current} onChange={setCurrent} />
        <Pass fresh label="New password (10 characters or more)" value={next} onChange={setNext} />
        <div className="row"><button disabled={!current || next.length < 10} onClick={change}>Change password</button></div>
        {msg && <p className="note" role="status">{msg}</p>}
      </div>
      <div className="actions"><button onClick={out}>Sign out</button><button className="primary" onClick={close}>Done</button></div>
    </Dialog>
  );
}

// Owner only: who may sign in. A new writer gets a link and chooses their own password.
export function UsersCard() {
  const me = useApp(s => s.user);
  const [users, setUsers] = useState([]), [name, setName] = useState(''), [link, setLink] = useState(null), [msg, setMsg] = useState('');
  const load = () => api.users().then(setUsers, e => setMsg(e.message));
  useEffect(() => { load(); }, []);
  const run = async fn => { setMsg(''); try { const r = await fn(); if (r?.link) setLink({ name: r.user.name, url: r.link }); await load(); } catch (e) { setMsg(e.message); } };
  return (
    <div className="card">
      <p className="note" style={{ marginTop: 0 }}>Writers can write, edit, look things up and export. Only you can change these settings, the keys and the people, or delete an issue.</p>
      <ul className="people">{users.map(u => <li key={u.id}>
        <span><b>{u.name}</b> <small>{u.role === 'owner' ? 'owner' : u.pending ? 'writer, has not signed in yet' : 'writer'}</small></span>
        {u.id !== me?.id && u.role !== 'owner' && <span className="row">
          <button className="sm" onClick={() => run(() => api.resetUser(u.id))} title="Signs them out and makes a new link so they can choose a new password.">New link</button>
          <button className="sm danger" onClick={() => { if (confirm(`Remove ${u.name}? They will no longer be able to sign in. Nothing they wrote is deleted.`)) run(() => api.removeUser(u.id)); }}>Remove</button>
        </span>}
      </li>)}</ul>
      <div className="row"><input placeholder="New writer's name" value={name} onChange={e => setName(e.target.value)} /><button disabled={name.trim().length < 2} onClick={() => run(async () => { const r = await api.addUser(name); setName(''); return r; })}>Add writer</button></div>
      {link && <div className="invite"><p className="note">Send this link to <b>{link.name}</b>. It works once, for seven days, and lets them choose their password. It is shown only now.</p>
        <div className="row"><input readOnly value={link.url} onFocus={e => e.target.select()} /><button onClick={() => navigator.clipboard?.writeText(link.url).then(() => setMsg('Link copied.'), () => {})}>Copy</button></div></div>}
      {msg && <p className="note" role="status">{msg}</p>}
    </div>
  );
}
