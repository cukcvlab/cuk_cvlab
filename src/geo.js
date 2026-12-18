// 처음 받은 위치는 부정확할 때가 많아, 잠시 지켜보며 가장 정확한 값을 씁니다.
// 오차 30m 이하면 바로, 100m 이하면 5초 뒤, 그 외에는 15초까지 기다립니다.
function locate(highAccuracy) {
  return new Promise((ok, fail) => {
    let best = null, error = {code: 3}, done = false;
    const finish = () => {
      if (done) return;
      done = true;
      navigator.geolocation.clearWatch(id);
      clearTimeout(soon);
      clearTimeout(limit);
      best ? ok(best) : fail(error);
    };
    const id = navigator.geolocation.watchPosition(p => {
      const q = {lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy};
      if (!best || q.accuracy < best.accuracy) best = q;
      if (best.accuracy <= 30) finish();
    }, e => {
      error = e;
      if (e.code === 1) { best = null; finish(); }  // 권한 거부는 바로 알림
    }, {enableHighAccuracy: highAccuracy, maximumAge: 0, timeout: 20000});
    const soon = setTimeout(() => { if (best && best.accuracy <= 100) finish(); }, 5000);
    const limit = setTimeout(finish, 15000);
  });
}

export async function position() {
  try {
    return await locate(true);
  } catch (first) {
    if (first.code === 1) {
      throw new Error('위치 권한이 거부돼 있습니다. 휴대폰 설정과 브라우저의 사이트 설정에서 위치를 허용해 주세요. (오류 1)');
    }
    try {
      return await locate(false);  // 실내: GPS 대신 와이파이·기지국 위치로 한 번 더
    } catch (e) {
      const hint = /KAKAOTALK|Instagram|NAVER|Line\//i.test(navigator.userAgent)
        ? '\n계속 안 되면 메뉴에서 다른 브라우저로 열어 주세요.' : '';
      throw new Error((e.code === 3
        ? '위치를 찾는 데 시간이 초과됐습니다. 와이파이를 켜고 다시 시도해 주세요. (오류 3)'
        : '휴대폰이 현재 위치를 알 수 없습니다. 위치 서비스와 와이파이를 확인해 주세요. (오류 ' + e.code + ')') + hint);
    }
  }
}
