# NEWS PICK 카드뉴스 자동 게시 런북

매일 07:25(아침)·20:55(저녁) KST에 예약 작업이 새 세션을 띄워 이 문서대로 한 번 실행한다.
계정: @news___pick (IG user id는 `config.json`). 토큰은 저장소에 없고, 클라우드 환경의 네트워크 시크릿이
graph.facebook.com 요청에 자동으로 붙는다.

## 0. 준비
```bash
git fetch origin claude/adoring-pascal-qgkvgu && git checkout -B claude/adoring-pascal-qgkvgu FETCH_HEAD
npm ci || npm install
```
게시 기록과 코드는 모두 `claude/adoring-pascal-qgkvgu` 브랜치에 쌓는다 (사용자 허가된 운영 브랜치).

## 1. 기사 후보 수집
```bash
mkdir -p work && python3 scripts/fetch_news.py --top 30 --out work/candidates.json
```
- 점수 = 네이버 '많이 본 뉴스' 순위 + 구글 뉴스 주요 기사 + 여러 매체 동시 보도 가중치.
- `posts/` 최근 4개 게시물의 `post.json`을 읽어 **이미 다룬 이슈는 빼거나**, 새 전개가 있을 때만 "후속"으로 다룬다.
- 상위권에서 **5개**를 고르되 분야를 섞는다 (경제/사회/국제/IT·산업/정치/생활 중 4개 분야 이상).
  로또 번호, 단순 사건사고 가십, 선정적·혐오 기사, 미확인 의혹만 있는 기사는 제외.

## 2. 기사 읽기
네이버 기사 URL(`urls`)이 있으면 `python3 scripts/fetch_article.py <url> ...` 로 본문을 읽는다.
없으면 같은 이슈의 다른 헤드라인을 참고하되, **본문으로 확인한 사실만** 카드에 쓴다.

## 3. post.json 작성 — `posts/<YYYYMMDD>-<HHMM>/post.json` (KST 게시 시각)
`posts/20261129-0600/post.json`과 같은 스키마:
- `date_label`: `"11.29 SUN · 아침"` / `"· 저녁"`
- `cover`: `kicker`(“오늘 아침/저녁 꼭 알아야 할 뉴스 5”), `title`(가장 강한 이슈, 2줄, `\n`), `sub`(한 줄)
- `items[5]`: `tag`, `short`(목차용 25자 이내), `headline`(2줄 이내), `points[3]`(각 45자 안팎),
  `why_label` + `why`(한 줄 포인트/생활 팁), `source`(매체명)
- `bg`: 각 item에 AI 배경 이미지 이름을 꼭 넣는다 (`assets/bg/<이름>.jpg`).
  `economy`(증시·경제·부동산·금리), `corporate`(기업·재계·노동·갑질), `tech`(반도체·IT·AI·과학),
  `politics`(정치·국회·선거·외교 갈등), `society`(사회·교통·사건사고·파업·날씨), `world`(국제·전쟁·해외).
  표지는 첫 item의 bg를 쓴다. 한 게시물 안에서 같은 bg가 연속되지 않게 순서를 조정한다.
- `**강조**` 는 주황색 강조. 한 항목에 2~3군데만.
- `caption`: 이모지 번호 요약 5줄 + 넘겨보기/저장/팔로우 안내 + 출처 + 해시태그 10~15개 (2200자 이하)

문구 원칙: 사실만, 중립. 숫자·날짜·인명은 원문 그대로. 정치 기사는 양측 표현을 그대로 인용하고 평가하지 않는다.
혐의·의혹은 "의혹", "주장"으로 명시. 사진·로고는 쓰지 않는다 (저작권).

## 3-1. 인물 사진 (자유 라이선스만)
기사의 **중심 인물**(그 사람이 직접 한 말·행동이 기사 주제인 경우)이 있으면 사진을 찾는다:
```bash
python3 scripts/fetch_photo.py "<인물 이름>" posts/<id>/photo<N>.jpg     # N = item 번호 1~5
```
- 성공(종료코드 0)하면 해당 item에 `"photo": "photo<N>.jpg"`, `"photo_credit": <photo<N>.jpg.json의 credit>` 를 넣는다.
  사진이 있으면 bg 대신 사진이 쓰인다 (bg도 그대로 남겨 둔다). 표지는 1번 item의 사진을 쓴다.
- 실패(종료코드 2)하면 그냥 bg를 쓴다. **뉴스 기사·언론사·포털 사진은 절대 쓰지 않는다** (저작권).
- 동명이인 가능성이 있으면 `photo<N>.jpg.json`의 `label`/`qid`가 맞는 인물인지 확인. 다르면 사진을 지우고 bg를 쓴다.
- 단순히 언급만 된 사람, 피해자·일반인, 미성년자의 사진은 쓰지 않는다. 혐의 기사에서는 본인이 당사자일 때만.
- 사진을 쓴 경우 캡션 출처 줄 다음에 `사진: <credit>` 을 한 줄씩 추가한다.
- 한 게시물에 사진 카드는 최대 3장 (나머지는 bg) — 너무 인물 위주가 되지 않게.

## 4. 렌더링 & 눈으로 확인
```bash
node scripts/render.cjs posts/<id>
```
생성된 `cardNN.jpg`를 직접 열어 글자 잘림·겹침이 없는지 확인. 문제가 있으면 문구를 줄이고 다시 렌더.

## 5. 푸시 → 게시
```bash
git add posts/<id> && git commit -m "post <id>" && git push origin HEAD:claude/adoring-pascal-qgkvgu
python3 scripts/publish.py posts/<id> --ref $(git rev-parse HEAD) --dry-run
python3 scripts/publish.py posts/<id> --ref $(git rev-parse HEAD)
git add posts/<id>/published.json && git commit -m "published <id>" && git push origin HEAD:claude/adoring-pascal-qgkvgu
```
푸시가 거부되면 `git fetch origin claude/adoring-pascal-qgkvgu && git rebase FETCH_HEAD` 후 다시 푸시.

## 6. 실패 시
- 뉴스 소스 하나가 막혀도 나머지로 진행. 둘 다 막히면 게시하지 말고 원인을 보고.
- Graph API 오류(토큰 만료 code 190 등)면 게시를 멈추고 오류 전문을 보고. 같은 게시물을 두 번 올리지 않는다
  (`published.json`이 있으면 publish.py가 막아 준다).
- 마지막에 게시 링크(permalink)와 다룬 5개 제목을 짧게 보고.
