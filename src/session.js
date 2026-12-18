// 로그인 정보(Supabase Auth 토큰)와 마지막 화면을 이 브라우저에 저장합니다.
const read = key => { try { return JSON.parse(localStorage.getItem('cvlab.' + key)); } catch { return null; } };

export const getSession = () => read('auth');  // {access_token, refresh_token, expires_at, uid}

export function setSession(value) {
  if (!value) saveView(null);
  try {
    if (value) localStorage.setItem('cvlab.auth', JSON.stringify(value));
    else localStorage.removeItem('cvlab.auth');
  } catch {}
}

// 새로고침 때 바로 보여줄 마지막 화면 내용 (지난 날짜의 화면은 쓰지 않음)
export function lastView() {
  const s = read('view'), session = getSession();
  const today = new Date().toLocaleDateString('en-CA', {timeZone: 'Asia/Seoul'});
  return session && s && s.uid === session.uid && s.today === today ? s : null;
}

export function saveView(s) {
  try {
    if (s) localStorage.setItem('cvlab.view', JSON.stringify({...s, uid: getSession()?.uid}));
    else localStorage.removeItem('cvlab.view');
  } catch {}
}

// 비품 알림: 사용자가 이미 확인한 비품 상태 {비품id: 상태} (사용자별로 이 브라우저에 저장)
export const getSeen = () => (read('seen') || {})[getSession()?.uid] ?? null;
export function setSeen(map) {
  try {
    const all = read('seen') || {};
    all[getSession()?.uid] = map;
    localStorage.setItem('cvlab.seen', JSON.stringify(all));
  } catch {}
}

// 일정 알림: 사용자가 이미 확인한 알림 {일정id:알림종류}
export const getEvSeen = () => (read('evseen') || {})[getSession()?.uid] || {};
export function setEvSeen(map) {
  try {
    const all = read('evseen') || {};
    all[getSession()?.uid] = map;
    localStorage.setItem('cvlab.evseen', JSON.stringify(all));
  } catch {}
}
