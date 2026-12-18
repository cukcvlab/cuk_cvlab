import {useState} from 'react';

// 로그인 화면: 아이디와 비밀번호만 보입니다.
export function LoginForm({onLogin, onJoin, name, setName}) {
  const [password, setPassword] = useState('');
  return (
    <form id="reg" onSubmit={async e => {
      e.preventDefault();
      if (await onLogin(name.trim(), password)) setPassword('');
    }}>
      <input id="name" placeholder="아이디 (이름)" autoComplete="username" required value={name} onChange={e => setName(e.target.value)} />
      <input id="password" type="password" placeholder="비밀번호" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} />
      <button className="primary">로그인</button>
      <button type="button" id="toJoin" className="link" onClick={onJoin}>가입하기</button>
    </form>
  );
}

// 가입 화면: 이름, 비밀번호, 비밀번호 확인, 위치 동의
export function JoinForm({onJoin, onBack}) {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [agree, setAgree] = useState(false);
  return (
    <form id="join" onSubmit={async e => {
      e.preventDefault();
      if (await onJoin(name.trim(), password, confirm)) {
        setName(''); setPassword(''); setConfirm(''); setAgree(false);
      }
    }}>
      <h3>가입하기</h3>
      <input id="joinName" placeholder="이름" autoComplete="username" required value={name} onChange={e => setName(e.target.value)} />
      <input id="joinPassword" type="password" placeholder="비밀번호 (4자 이상)" autoComplete="new-password" minLength={4} required value={password} onChange={e => setPassword(e.target.value)} />
      <input id="confirm" type="password" placeholder="비밀번호 확인" autoComplete="new-password" required value={confirm} onChange={e => setConfirm(e.target.value)} />
      <label><input type="checkbox" required checked={agree} onChange={e => setAgree(e.target.checked)} />출석할 때 내 위치가 기록되는 것에 동의합니다</label>
      <button className="primary">가입하기</button>
      <button type="button" id="toLogin" className="link" onClick={onBack}>로그인으로 돌아가기</button>
    </form>
  );
}
