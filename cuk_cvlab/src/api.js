import {API_URL} from './config';
import {getSession} from './session';

// 서버 호출은 모두 이 함수를 거칩니다. Supabase로 옮길 때 이 파일만 바꿉니다.
export async function call(op, body = {}) {
  // Content-Type을 지정하지 않아야 Apps Script가 사전 요청 없이 받습니다.
  const res = await fetch(API_URL, {method: 'POST', body: JSON.stringify({...getSession(), op, ...body})});
  const data = await res.json();
  if (data.error) throw Object.assign(new Error(data.error), {loggedOut: data.loggedOut});
  return data;
}
