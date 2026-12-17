// Sends the site's own emails (invites, password links) through a mailbox the owner sets up in Team.
// The mailbox password is kept encrypted with the other keys and is never sent back to a browser.
import nodemailer from 'nodemailer';
import { assertPublic } from './netguard.js';

const fail = (message, status = 400) => Object.assign(new Error(message), { status, code: 'MAIL' });
export const mailReady = s => !!(s.mail?.host && s.mail?.from && s.mailPass);
export async function sendMail(settings, { to, subject, text }) {
  const m = settings.mail || {};
  if (!mailReady(settings)) throw fail('Email is not set up yet. The owner can do that in Team.');
  await assertPublic('https://' + m.host + '/').catch(() => { throw fail('The mail server address is not on the public internet.'); });
  const port = Number(m.port) || 465;
  const t = nodemailer.createTransport({ host: m.host, port, secure: port === 465, requireTLS: port !== 465, auth: { user: m.user || m.from, pass: settings.mailPass }, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 20000, disableFileAccess: true, disableUrlAccess: true });
  try { await t.sendMail({ from: { name: settings.profile?.flyerName || 'Flyer Builder', address: m.from }, to, subject, text }); }
  catch (e) { throw fail('The email could not be sent: ' + String(e.response || e.message || e.code).slice(0, 160), 502); }
  finally { t.close(); }
}
export const inviteMail = ({ paper, name, by, link, reset }) => reset
  ? { subject: `Choose a new password for ${paper}`, text: `Hello ${name},\n\nUse this link to choose a new password for the ${paper} Flyer Builder. It works once.\n\n${link}\n\nIf you did not ask for this, ignore this email; your password stays as it is.\n` }
  : { subject: `${by} added you to ${paper}`, text: `Hello ${name},\n\n${by} has added you to the ${paper} Flyer Builder.\n\nOpen this link to choose your password. It works once, for seven days.\n\n${link}\n\nYou sign in with the name "${name}".\n` };
