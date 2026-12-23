# 철의 투기장 (Iron Arena) — 1:1 실시간 손맛 PvP 프로토타입

직업 없이 오로지 **약공격 3연타 · 강공격 · 무적 회피 · 패링**과 스태미나 관리로 승부하는 실시간 1:1 투기장 웹 게임입니다.

## 로컬 실행
```bash
npm install
npm start
```
브라우저에서 `http://localhost:3000` 접속

## 조작법
### PC
- 이동: `WASD` 또는 방향키 (공격·조준 방향은 마우스 또는 이동 방향)
- 약공격 (3연타): `J` / `Z` / 마우스 좌클릭
- 강공격 (가드 브레이크): `K` / `X` / 마우스 우클릭
- 회피 (무적 구르기): `Space` / `Shift`
- 패링 (타이밍 반격): `L` / `C` / `E`

### 모바일
- 왼쪽 가상 조이스틱: 이동
- 오른쪽 버튼: `약` / `강` / `회피` / `패링`

## 배포 방법
### Render (무료 플랜 가능)
1. 이 폴더를 GitHub 저장소에 올립니다.
2. Render에서 **New + → Blueprint** 또는 **Web Service**로 연결합니다.
3. Build Command: `npm install` / Start Command: `npm start`
4. 배포 완료 후 발급된 HTTPS 주소로 친구와 방 코드 공유해서 바로 대전!

### Railway
1. GitHub 저장소를 Railway 프로젝트에 연결합니다.
2. `Dockerfile` 또는 `package.json`의 `npm start`가 자동 인식되어 배포됩니다.
