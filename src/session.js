// 로그인 정보와 마지막 화면을 이 브라우저에 저장합니다.
const read = key => { try { return JSON.parse(localStorage.getItem('cvlab.' + key)); } catch { return null; } };

let session = read('login');  // {name, token}
export const getSession = () => session;

export function setSession(value) {
  session = value;
  if (!value) saveView(null);
  try { localStorage.setItem('cvlab.login', JSON.stringify(value)); } catch {}
}

// 새로고침 때 바로 보여줄 마지막 화면 내용 (지난 날짜의 화면은 쓰지 않음)
export function lastView() {
  const s = read('view');
  const today = new Date().toLocaleDateString('en-CA', {timeZone: 'Asia/Seoul'});
  return session && s && s.name === session.name && s.today === today ? s : null;
}

export function saveView(s) {
  try {
    if (s) localStorage.setItem('cvlab.view', JSON.stringify(s));
    else localStorage.removeItem('cvlab.view');
  } catch {}
}
