import {useEffect, useRef} from 'react';

// 휴대폰 뒤로가기: 열려 있는 창·화면을 한 단계씩 닫고, 맨 처음 화면에서는
// "한 번 더 누르면 종료" 안내를 띄운 뒤 2초 안에 한 번 더 누르면 앱을 나갑니다.
const stack = [];          // 닫을 수 있는 화면들의 '닫기' 함수 (나중에 연 것이 위)
let lastTry = 0, hint = () => {}, installed = false;

export function setBackHint(fn) { hint = fn; }

export function installBack() {
  if (installed) return;
  installed = true;
  if (history.state?.cv !== 1) {   // 새로고침한 경우에는 이미 만들어 둔 기록을 그대로 씁니다.
    history.replaceState({cv: 0}, '');
    history.pushState({cv: 1}, '');
  }
  window.addEventListener('popstate', e => {
    if (e.state?.cv !== 0) return;  // 앱 기록이 아니면 건드리지 않음
    const close = stack[stack.length - 1];
    if (close) { history.pushState({cv: 1}, ''); close(); return; }
    const now = Date.now();
    if (now - lastTry < 2000) { history.back(); return; }  // 두 번째 누름: 앱을 나감
    lastTry = now;
    history.pushState({cv: 1}, '');
    hint();
  });
}

// active 가 true 인 동안 뒤로가기를 누르면 onBack 을 실행합니다.
export function useBack(active, onBack) {
  const ref = useRef(onBack);
  ref.current = onBack;
  useEffect(() => {
    if (!active) return undefined;
    const fn = () => ref.current();
    stack.push(fn);
    return () => { const i = stack.indexOf(fn); if (i >= 0) stack.splice(i, 1); };
  }, [active]);
}
