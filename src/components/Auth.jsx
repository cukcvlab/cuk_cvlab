import {useState} from 'react';

// 화면에 보이는 이름 (저장되는 값은 그대로)
export const rankName = r => (r === '학석사연계과정' ? '학·석사연계과정' : r);
export const RANKS = ['석사과정', '석박통합과정', '박사과정', '학석사연계과정', '학부생'];

// 로그인: 이메일과 비밀번호
export function LoginForm({onLogin, onJoin, onForgot}) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  return (
    <form id="reg" onSubmit={async e => {
      e.preventDefault();
      if (await onLogin(email.trim(), password)) setPassword('');
    }}>
      <input id="email" type="text" inputMode="email" autoCapitalize="none" autoCorrect="off" placeholder="학교 이메일 (아이디만 써도 돼요)" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} />
      <input id="password" type="password" placeholder="비밀번호" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} />
      <button className="primary">로그인</button>
      <button type="button" id="toJoin" className="link" onClick={onJoin}>가입하기</button>
      <button type="button" id="toForgot" className="link" onClick={onForgot}>비밀번호를 잊었어요</button>
    </form>
  );
}

// 가입: 이름, 이메일, 비밀번호, 비밀번호 확인, 위치 동의
export function JoinForm({onJoin, onBack}) {
  const [f, setF] = useState({name: '', email: '', password: '', confirm: '', rank: ''});
  const [agree, setAgree] = useState(false);
  const set = key => e => setF({...f, [key]: e.target.value});
  return (
    <form id="join" onSubmit={async e => {
      e.preventDefault();
      await onJoin({name: f.name.trim(), email: f.email.trim(), password: f.password, confirm: f.confirm, rank: f.rank});
    }}>
      <h3>가입하기</h3>
      <input id="joinName" placeholder="이름 (출석현황에 표시돼요)" maxLength={30} autoComplete="name" required value={f.name} onChange={set('name')} />
      <select id="joinRank" required value={f.rank} onChange={set('rank')} style={f.rank ? undefined : {color: 'var(--sub)'}}>
        <option value="" disabled>직위를 골라 주세요</option>
        {RANKS.map(r => <option key={r} value={r}>{rankName(r)}</option>)}
      </select>
      <input id="joinEmail" type="email" placeholder="학교 이메일 (@catholic.ac.kr)" autoComplete="username" required value={f.email} onChange={set('email')} />
      <input id="joinPassword" type="password" placeholder="비밀번호 (6자 이상)" autoComplete="new-password" minLength={6} required value={f.password} onChange={set('password')} />
      <input id="confirm" type="password" placeholder="비밀번호 확인" autoComplete="new-password" required value={f.confirm} onChange={set('confirm')} />
      <label><input type="checkbox" required checked={agree} onChange={e => setAgree(e.target.checked)} />출석할 때 내 위치가 기록되는 것에 동의합니다</label>
      <button className="primary">가입하기</button>
      <button type="button" id="toLogin" className="link" onClick={onBack}>로그인으로 돌아가기</button>
    </form>
  );
}

// 인증 메일을 보낸 뒤 안내
export function SentNotice({email, onBack}) {
  return (
    <div id="sent-notice" className="box">
      <h3>메일을 보냈어요</h3>
      <p><b>{email}</b>로 인증 메일을 보냈어요. 메일의 링크를 누르면 가입이 끝나고 바로 로그인돼요.</p>
      <p className="small">몇 분이 지나도 안 오면 스팸함을 확인해 주세요. 이미 가입한 이메일이면 메일이 오지 않으니 로그인해 보세요. 로그인할 때는 @ 앞의 아이디만 써도 돼요.</p>
      <button type="button" className="primary" onClick={onBack}>로그인 화면으로</button>
    </div>
  );
}

export function ForgotForm({onSend, onBack}) {
  const [email, setEmail] = useState('');
  return (
    <form id="forgot" onSubmit={async e => { e.preventDefault(); await onSend(email.trim()); }}>
      <h3>비밀번호 찾기</h3>
      <input id="forgotEmail" type="text" inputMode="email" autoCapitalize="none" autoCorrect="off" placeholder="가입한 이메일 (@catholic.ac.kr은 생략 가능)" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} />
      <button className="primary">재설정 메일 보내기</button>
      <button type="button" className="link" onClick={onBack}>로그인으로 돌아가기</button>
    </form>
  );
}

// 재설정 메일의 링크로 들어왔을 때 새 비밀번호를 정합니다.
export function NewPasswordForm({onSave}) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  return (
    <form id="newpw" onSubmit={async e => { e.preventDefault(); await onSave(password, confirm); }}>
      <h3>새 비밀번호</h3>
      <input id="newPassword" type="password" placeholder="새 비밀번호 (6자 이상)" minLength={6} autoComplete="new-password" required value={password} onChange={e => setPassword(e.target.value)} />
      <input id="newConfirm" type="password" placeholder="새 비밀번호 확인" autoComplete="new-password" required value={confirm} onChange={e => setConfirm(e.target.value)} />
      <button className="primary">비밀번호 바꾸기</button>
    </form>
  );
}
