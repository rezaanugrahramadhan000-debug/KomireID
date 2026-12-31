// Kirim push lewat FCM HTTP v1. Aktif kalau FIREBASE_SERVICE_ACCOUNT berisi JSON service account.
import { createSign } from 'node:crypto';

let akunFcm = null;
try { akunFcm = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || 'null'); } catch { console.error('FIREBASE_SERVICE_ACCOUNT bukan JSON yang valid'); }
let akses = '', habis = 0;
const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');

async function tokenAkses() {
  if (Date.now() < habis) return akses;
  const t = Math.floor(Date.now() / 1000);
  const isi = b64({ alg: 'RS256', typ: 'JWT' }) + '.' + b64({ iss: akunFcm.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: t, exp: t + 3600 });
  const jwt = isi + '.' + createSign('RSA-SHA256').update(isi).sign(akunFcm.private_key, 'base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }) });
  if (!r.ok) throw new Error('token FCM ditolak: ' + r.status);
  const d = await r.json();
  akses = d.access_token;
  habis = Date.now() + (d.expires_in - 60) * 1000;
  return akses;
}

// tuju: { token } atau { topic }. Mengembalikan false kalau token sudah tidak berlaku.
export async function kirimFcm(tuju, item) {
  if (!akunFcm) return true;
  try {
    const data = Object.fromEntries(Object.entries(item).map(([k, v]) => [k, String(v)]));
    const r = await fetch(`https://fcm.googleapis.com/v1/projects/${akunFcm.project_id}/messages:send`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + await tokenAkses(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: { ...tuju, data, android: { priority: 'high' } } })
    });
    if (!r.ok) console.error('FCM', r.status);
    return r.status !== 404;
  } catch (e) { console.error('FCM', e.message); return true; }
}
