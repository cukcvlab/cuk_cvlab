import {SUPABASE_URL, SUPABASE_KEY} from './config';
import {getSession, setSession} from './session';

// 서버 호출은 모두 이 파일을 거칩니다. (Supabase Auth 로그인 + 데이터베이스 함수 호출)
const AUTH = SUPABASE_URL + '/auth/v1';
const back = () => location.origin + location.pathname;  // 메일 속 링크가 돌아올 주소

const MESSAGES = {
  invalid_credentials: '이메일 또는 비밀번호가 올바르지 않습니다.',
  email_not_confirmed: '이메일 인증이 아직 끝나지 않았어요. 받은 메일의 링크를 눌러 주세요.',
  weak_password: '비밀번호가 너무 약합니다. 6자 이상으로 정해 주세요.',
  over_email_send_rate_limit: '메일을 너무 자주 보냈어요. 잠시 뒤에 다시 시도해 주세요.',
  over_request_rate_limit: '요청이 너무 많습니다. 잠시 뒤에 다시 시도해 주세요.',
  validation_failed: '이메일 형식이 올바르지 않습니다.',
  email_address_invalid: '사용할 수 없는 이메일 주소입니다.',
  same_password: '이전과 다른 비밀번호를 입력해 주세요.',
  signup_disabled: '지금은 가입을 받지 않습니다.',
  user_already_exists: '이미 가입한 이메일입니다. 로그인해 주세요.',
  email_address_not_authorized: '이 이메일로는 인증 메일을 보낼 수 없습니다. 관리자에게 문의해 주세요.'
};

async function authFetch(path, {method = 'POST', body, token} = {}) {
  const res = await fetch(AUTH + path, {
    method,
    headers: {apikey: SUPABASE_KEY, 'Content-Type': 'application/json', ...(token ? {Authorization: 'Bearer ' + token} : {})},
    body: body ? JSON.stringify(body) : undefined
  });
  let data = null;
  try { data = await res.json(); } catch {}
  if (!res.ok) {
    const code = data?.error_code || data?.code;
    throw new Error(MESSAGES[code] || data?.msg || data?.message || data?.error_description || `서버 오류 (${res.status})`);
  }
  return data;
}

const toSession = d => ({
  access_token: d.access_token, refresh_token: d.refresh_token,
  expires_at: d.expires_at || Math.floor(Date.now() / 1000) + (d.expires_in || 3600),
  uid: d.user?.id || getSession()?.uid
});

export async function signUp({name, email, password, rank}) {
  await authFetch('/signup?redirect_to=' + encodeURIComponent(back()), {body: {email, password, data: {name, rank}}});
}

export async function signIn(email, password) {
  setSession(toSession(await authFetch('/token?grant_type=password', {body: {email, password}})));
}

let refreshing = null;  // 동시에 여러 번 갱신하지 않도록 하나로 합칩니다.
function refresh() {
  refreshing ||= (async () => {
    const s = getSession();
    if (!s?.refresh_token) throw loggedOut();
    try {
      setSession(toSession(await authFetch('/token?grant_type=refresh_token', {body: {refresh_token: s.refresh_token}})));
    } catch {
      setSession(null);
      throw loggedOut();
    }
  })().finally(() => { refreshing = null; });
  return refreshing;
}
const loggedOut = () => Object.assign(new Error('로그인해 주세요.'), {loggedOut: true});

export async function signOut() {
  const s = getSession();
  setSession(null);
  if (s) { try { await authFetch('/logout', {token: s.access_token}); } catch {} }
}

export const sendRecovery = email => authFetch('/recover?redirect_to=' + encodeURIComponent(back()), {body: {email}});
export const setNewPassword = async password => {
  await refreshIfNeeded();
  await authFetch('/user', {method: 'PUT', body: {password}, token: getSession()?.access_token});
};

// 이메일 바꾸기: 새 주소로 인증 메일이 가고, 링크를 눌러야 바뀝니다.
export const changeEmail = async email => {
  await refreshIfNeeded();
  await authFetch('/user?redirect_to=' + encodeURIComponent(back()), {method: 'PUT', body: {email}, token: getSession()?.access_token});
};
// 비밀번호가 맞는지만 확인합니다. (지금 로그인 상태는 바꾸지 않음)
export const checkPassword = (email, password) => authFetch('/token?grant_type=password', {body: {email, password}}).then(() => true);

// 메일 속 링크로 돌아왔을 때 주소 뒤(#...)에 실린 로그인 정보를 받아 저장합니다.
export function consumeAuthHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  const clean = () => history.replaceState(null, '', location.pathname + location.search);
  if (h.get('error')) {
    clean();
    return {error: h.get('error_code') === 'otp_expired' ? '메일의 링크가 만료됐거나 이미 사용됐어요. 다시 시도해 주세요.' : (h.get('error_description') || '인증에 실패했어요.').replace(/\+/g, ' ')};
  }
  if (h.get('access_token') && h.get('refresh_token')) {
    setSession({
      access_token: h.get('access_token'), refresh_token: h.get('refresh_token'),
      expires_at: Number(h.get('expires_at')) || Math.floor(Date.now() / 1000) + Number(h.get('expires_in') || 3600),
      uid: tokenUid(h.get('access_token'))
    });
    clean();
    return {type: h.get('type') || 'signup'};
  }
  return null;
}
function tokenUid(jwt) {
  try { return JSON.parse(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub; } catch { return undefined; }
}

async function refreshIfNeeded() {
  const s = getSession();
  if (s && s.expires_at - Math.floor(Date.now() / 1000) < 60) await refresh();
}

const FUNCTIONS = {state: 'app_state', month: 'app_month', checkin: 'app_checkin', overtime: 'app_overtime', pay: 'app_pay'};

// 데이터베이스 함수 호출. 인자 이름 앞에 p_를 붙여 보내고, 로그인 토큰은 자동으로 붙입니다.
export async function call(op, body = {}, retry = true) {
  await refreshIfNeeded();
  const params = {};
  for (const [key, value] of Object.entries(body)) params['p_' + key] = value;
  const token = getSession()?.access_token;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${FUNCTIONS[op] || op}`, {
    method: 'POST',
    headers: {apikey: SUPABASE_KEY, 'Content-Type': 'application/json', ...(token ? {Authorization: 'Bearer ' + token} : {})},
    body: JSON.stringify(params)
  });
  let data = null;
  try { data = await res.json(); } catch {}
  if (res.status === 401 && retry && token) {  // 토큰이 만료됐으면 한 번 갱신해서 다시 시도
    await refresh();
    return call(op, body, false);
  }
  if (!res.ok) {
    // 28000: 로그인이 필요하거나 구성원이 아님
    throw Object.assign(new Error(data?.message || `서버 오류 (${res.status})`), {loggedOut: data?.code === '28000' || res.status === 401});
  }
  return data;
}

/* ── 영수증 사진 (Supabase Storage, 비공개 저장소 'receipts') ───────────── */
const STORAGE = SUPABASE_URL + '/storage/v1';

// 휴대폰 사진은 용량이 커서 긴 변 1600px 이하 JPEG 으로 줄여서 올립니다.
async function shrink(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('사진을 처리하지 못했어요.'))), 'image/jpeg', 0.82));
}

export async function uploadReceipt(file) {
  await refreshIfNeeded();
  let blob;
  try { blob = await shrink(file); } catch { throw new Error('사진 파일을 읽지 못했어요. 이미지 파일인지 확인해 주세요.'); }
  const path = `${new Date().getFullYear()}/${crypto.randomUUID()}.jpg`;
  const res = await fetch(`${STORAGE}/object/receipts/${path}`, {
    method: 'POST',
    headers: {apikey: SUPABASE_KEY, Authorization: 'Bearer ' + getSession()?.access_token, 'Content-Type': 'image/jpeg', 'x-upsert': 'false'},
    body: blob
  });
  if (!res.ok) {
    let data = null;
    try { data = await res.json(); } catch {}
    throw new Error(`영수증을 올리지 못했어요. (${data?.message || res.status})\n관리자 권한과 저장소 설정을 확인해 주세요.`);
  }
  return path;
}

// 비공개 저장소의 사진은 로그인 토큰으로 받아 와서 화면에 보여 줍니다.
export async function receiptUrl(path) {
  await refreshIfNeeded();
  const res = await fetch(`${STORAGE}/object/authenticated/receipts/${path}`, {
    headers: {apikey: SUPABASE_KEY, Authorization: 'Bearer ' + getSession()?.access_token}
  });
  if (!res.ok) throw new Error('영수증을 불러오지 못했어요.');
  return URL.createObjectURL(await res.blob());
}
