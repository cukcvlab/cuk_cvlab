import {SUPABASE_URL, SUPABASE_KEY} from './config';
import {getSession} from './session';

// 화면에서 쓰는 이름 → Supabase 함수(RPC) 이름. 그 밖의 이름은 함수 이름을 그대로 씁니다.
const FUNCTIONS = {login: 'app_login', state: 'app_state', month: 'app_month', checkin: 'app_checkin', overtime: 'app_overtime', pay: 'app_pay'};

// 서버 호출은 모두 이 함수를 거칩니다. 인자 이름 앞에 p_를 붙여 보내고, 로그인 토큰은 자동으로 붙입니다.
export async function call(op, body = {}) {
  const params = {};
  for (const [key, value] of Object.entries(body)) params['p_' + key] = value;
  if (op !== 'login') params.p_token = getSession()?.token ?? '';
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${FUNCTIONS[op] || op}`, {
    method: 'POST',
    headers: {apikey: SUPABASE_KEY, 'Content-Type': 'application/json'},
    body: JSON.stringify(params)
  });
  let data = null;
  try { data = await res.json(); } catch {}
  if (!res.ok) {
    // 28000: 로그인이 필요하거나 만료됨
    throw Object.assign(new Error(data?.message || `서버 오류 (${res.status})`), {loggedOut: data?.code === '28000'});
  }
  if (data?.error) throw Object.assign(new Error(data.error), {loggedOut: data.loggedOut});
  return data;
}
