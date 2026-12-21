// 문장이 마침표(.)로 끝나고 뒤에 다음 문장이 이어지면 줄을 바꿔 보여줍니다.
// 화면의 글자 전체(서버 안내문 포함)와 alert 창에 한꺼번에 적용합니다.
const RE = /([가-힣)”"'」』\]])\.[ \t]+(?=[가-힣A-Za-z0-9"“'(「『\[])/g;
export const lines = s => (typeof s === 'string' ? s.replace(RE, '$1.\n') : s);

const SKIP = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'OPTION']);
function fix(node) {
  if (node.nodeType === 3) {
    const p = node.parentNode;
    if (!p || SKIP.has(p.nodeName)) return;
    const v = node.nodeValue, w = lines(v);
    if (w !== v) node.nodeValue = w;
  } else if (node.nodeType === 1 && !SKIP.has(node.nodeName)) {
    for (let c = node.firstChild; c; c = c.nextSibling) fix(c);
  }
}

export function startLines() {
  const a = window.alert.bind(window);
  window.alert = m => a(lines(String(m)));
  const root = document.body;
  fix(root);
  new MutationObserver(list => {
    for (const m of list) {
      if (m.type === 'characterData') fix(m.target);
      else m.addedNodes.forEach(fix);
    }
  }).observe(root, {childList: true, subtree: true, characterData: true});
}
