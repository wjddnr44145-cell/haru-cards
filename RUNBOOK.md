# NEWS PICK 카드뉴스 자동 게시 런북

매일 **07:25(아침)·20:55(저녁) KST**에 예약 작업이 새 세션을 띄워 이 문서대로 한 번 실행한다.
계정: @news___pick (IG user id는 `config.json`). 토큰은 저장소에 없고, 클라우드 환경의 네트워크 시크릿이
graph.facebook.com 요청에 자동으로 붙는다.

**형식: 이슈 1개 = 게시물 1개, 게시물당 카드 4~6장. 실행마다 게시물 3개, 30분 간격.**
- 아침 실행: 전날 저녁 실행(약 20:30) 이후 **밤사이** 터지거나 커진 이슈
- 저녁 실행: 아침 실행(약 07:00) 이후 **낮 동안** 터지거나 커진 이슈

**지금 단계의 주제 원칙 (팔로워 확보기): "저장하고 공유하고 싶은 정보" 우선.**
인스타는 팔로우하지 않은 계정의 정치 콘텐츠를 추천하지 않는다 → 정치는 새 사람에게 안 퍼진다.
- 우선 카테고리: **경제·돈**(재테크·금리·부동산·물가·세금·연금), **생활정보**(제도 변경·지원금·날씨/건강·소비자 이슈),
  **IT·과학**(AI·스마트폰·앱·서비스 변화). 사회·세계는 내 생활·지갑에 영향이 분명할 때만.
- **정치는 원칙적으로 다루지 않는다.** 예외: 법·제도 결정이 돈·생활에 바로 영향을 줄 때(예: 세금·정년·지원금 확정)만,
  그때도 정쟁이 아니라 "나한테 뭐가 바뀌나" 관점으로.
- 제목·카드는 "그래서 나한테 뭐가 달라지나 / 지금 뭘 하면 되나"가 보이게. 마지막 item은 실용 팁·체크리스트 위주.
- 3개는 서로 다른 카테고리로 (경제·생활·IT 조합이 기본).

## 0. 준비
**가장 먼저** 저장소 푸시 권한을 붙인다 (예약 실행 세션에는 기본으로 푸시 권한이 없다 → 안 하면 git push가 403):
`mcp__claude-code-remote__add_repo` 를 `owner="wjddnr44145-cell"`, `repo="haru-cards"`, `access="push"` 로 호출.
이미 클론돼 있으면 다시 클론하지 말고 기존 폴더를 쓴다. 거부되면 게시하지 말고 그 결과를 보고.
```bash
git fetch origin claude/adoring-pascal-qgkvgu && git checkout -B claude/adoring-pascal-qgkvgu FETCH_HEAD
npm ci || npm install
mkdir -p work
```
게시 기록과 코드는 모두 `claude/adoring-pascal-qgkvgu` 브랜치에 쌓는다 (사용자 허가된 운영 브랜치).

## 1. 카테고리별 이슈 고르기
```bash
python3 scripts/fetch_sections.py --top 8 --out work/sections.json   # 네이버 섹션 헤드라인 (카테고리별)
python3 scripts/fetch_news.py --top 30 --out work/candidates.json   # 많이 본 뉴스 + 구글 뉴스 (화제성 보조 지표)
```
위 주제 원칙에 맞는 이슈 **3개**를 고른다 (`economy`, `life`, `tech` 섹션 우선, `society`/`world`는 생활·돈 영향이 클 때만, `politics`는 원칙적으로 제외):
- `related`(같은 이슈 관련 기사 수)가 클수록 큰 이슈. `candidates.json`에도 올라 있으면(많이 본 뉴스) 가산점.
- **시간 조건:** `cluster_time`이 이번 실행의 시간 창(밤사이/낮 동안) 안이거나, 그 전에 시작됐어도
  이 창 안에 **새 전개**(발표·결정·반박·수치 변화)가 있는 이슈만. 기사 본문 날짜로 확인한다.
- **중복 금지:** `posts/` 최근 10개 게시물의 `post.json`(`issue` 필드)을 읽어 이미 다룬 이슈는 새 전개가 없으면 제외.
- 다른 카테고리와 같은 이슈(예: 경제·세계 양쪽에 걸친 엔비디아 이슈)는 한 번만, 더 맞는 카테고리에서.
- 제외: 로또·운세, 단순 연예 가십, 선정적·혐오 기사, 근거가 익명 주장뿐인 의혹, 개인 사생활.
- 그 카테고리에 `related` 8건 이상인 적당한 이슈가 없으면 그 카테고리는 이번엔 건너뛴다.

## 2. 기사 읽기
고른 이슈마다 대표 기사와, 같은 이슈를 다룬 다른 매체 기사 1~2개를 읽는다:
```bash
python3 scripts/fetch_article.py <n.news.naver.com/article/... URL> ...
```
**본문으로 확인한 사실만** 카드에 쓴다. 매체마다 수치가 다르면 더 보수적인 쪽 또는 "~로 알려져" 처리.

## 3. post.json 작성 — `posts/<YYYYMMDD>-<HHMM>-<category>/post.json`
`HHMM`은 실행 슬롯(0725 / 2055), `category`는 economy·life·tech·society·world (politics는 예외적으로만).
예시: `examples/nvidia-single-issue/post.json` (한 이슈를 여러 장으로 푸는 형식).
- `issue`: 이슈 한 줄 요약 (중복 체크용, 카드에는 안 나옴)
- `date_label`: `"11.29 SUN · 밤사이 경제"` / `"11.29 SUN · 오늘 정치"` 식
- `cover`: `kicker`(예: “밤사이 경제 이슈”), `title`(호기심을 끄는 2줄, `\n`, 강조 1곳), `sub`(무슨 일인지 한 줄)
- `items[2~4]` → 표지 + items + 마무리 = **카드 4~6장**. 이슈 크기에 맞춰:
  - 2개: “무슨 일?” / “그래서 앞으로?”
  - 3개: “무슨 일?” / “왜 논란?·쟁점은?” / “앞으로·나한테 영향은?”
  - 4개: 위 + “숫자로 보면” 또는 “각 측 입장”
  각 item: `tag`(질문형 소제목), `short`(목차용 20자 이내), `headline`(2줄 이내),
  `points[3]`(각 45자 안팎), `why_label` + `why`(한 줄 포인트/생활 팁/아직 모르는 것), `source`(매체명)
- `bg`: 각 item에 배경 이름 (`assets/bg/<이름>.jpg`). 카테고리 기본값 —
  정치 `politics`, 경제 `economy`(기업 이슈면 `corporate`), 사회 `society`, 세계 `world`, IT·과학 `tech`. 생활정보 `life`는 `society`(또는 economy)를 쓴다.
  한 게시물 안에서 item마다 다른 bg를 섞어 단조롭지 않게 (예: economy → corporate → tech).
- `outro.title`: 예 “밤사이 경제,\n**1분 정리 끝.**”
- `**강조**` 는 주황색 강조. 한 항목에 2~3군데만.
- `first_comment`: 게시 직후 계정이 직접 다는 **첫 댓글**. 사람들이 답하고 싶어지는 짧은 질문 1개 (40자 안팎, 이모지 1~2개를 자연스럽게 섞기).
  정답이 없는 의견·경험을 묻는다 (예: "여러분은 데이터 한 달에 얼마나 쓰세요? 👇"). 게시물마다 다르게,
  해시태그·링크·팔로우 요청·정치적 편 가르기 질문은 넣지 않는다.
  **정보성·꼭 알려야 할 게시물**(혜택·제도 변경·사기/해킹 주의·재난 등)은 질문 뒤에 **저장·공유 유도**를 한 줄 붙인다.
  예: "부모님 폰에도 이런 문자 와요 😥 가족 단톡방에 꼭 공유해 주세요 📤", "나중에 헷갈리지 않게 저장해 두세요 💾"
  (댓글은 하나만, 질문 + 저장/공유 유도를 2문장 이내로. 매번 같은 문구 반복 금지)
  같은 댓글이 **릴스에도** 자동으로 달린다 (릴스용으로 다르게 하려면 `reel_comment`). 스토리는 댓글 기능이 없어 제외.
  인스타 API는 댓글 **고정을 지원하지 않는다** (Meta 문서 확인, 12/1) → 보고에 "📌 고정할 댓글" 링크를 정리해 사용자가 직접 고정.
- `caption`: 훅 한 줄 + ✅ 요약 3줄 + 넘겨보기/저장/팔로우 안내 + 출처 + (사진 출처) + 해시태그 10~15개 (2200자 이하)

문구 원칙: 사실만, 중립. 숫자·날짜·인명은 원문 그대로. 정치 기사는 양측 표현을 그대로 인용하고 평가하지 않는다.
혐의·의혹은 "의혹", "주장"으로 명시. 자극적인 건 **제목의 궁금증과 디자인**으로 하고, 사실을 부풀리지 않는다.
보도에서 '불륜 상대' 같은 사생활 표현이 나와도 카드에는 확인된 사실(직책·관계 기업 등)만 쓴다.

## 3-00. 분위기(mood) 정하기 — 게시물마다 밝게/어둡게
`post.json`에 `"mood": "light"` 또는 `"mood": "dark"` 를 넣는다.
- **light (밝게)**: 혜택·지원금·꿀팁·생활정보·새 서비스·좋은 소식·축제/여행·건강 관리 팁
- **dark (어둡게)**: 사고·범죄·해킹/개인정보 유출·손실/폭락·위험 경고·재난·분쟁
- 애매하면 "읽는 사람이 이득을 보나(light) / 조심해야 하나(dark)"로 정한다.
- 사진도 mood에 맞춘다: light는 밝고 따뜻한 사진, dark는 어둡고 차가운 톤의 사진을 고른다.
- 하루에 한쪽 mood만 계속 나오지 않게, 가능하면 섞는다.

## 3-0. 내용에 맞는 사진 배경 (Unsplash, 무료)
표지와 item마다 **그 카드 내용에 맞는 사진**을 Unsplash에서 골라 배경으로 쓴다 (카테고리 고정 배경은 대체용).
1. 장면을 영어로 짧게 검색: `mcp__Unsplash__search_photos` (`query` 예: "credit cards in wallet", `orientation: "portrait"`,
   `per_page: 3`, `plus: "none"`). 개념이 여러 개면 따로 검색. 결과의 `alt_description`을 보고 내용에 맞는 것을 고른다.
2. `mcp__Unsplash__download_asset`(asset_id)로 받은 url에 `&w=1080`을 붙여 `posts/<id>/bg0.jpg`(표지), `bg1.jpg`… 로 저장:
   `curl -s -o posts/<id>/bg1.jpg "<url>&w=1080"`
3. post.json: `cover.bg = "bg0.jpg"`, `cover.bg_credit = "사진: <작가 이름> / Unsplash"`, item도 `bg`/`bg_credit` 같은 방식.
   캡션 출처 줄 다음에 `사진: Unsplash (<작가1>, <작가2> …)` 한 줄.
4. 고르는 기준: 사람 얼굴이 크게 나온 사진·특정 브랜드 로고가 주인공인 사진·사건 현장처럼 오해를 부를 사진은 피한다.
   사건·사고 기사는 실제 현장처럼 보이는 사진 대신 상징적인 사진(예: 개인정보 유출 → 스마트폰 잠금화면)을 쓴다.
5. 같은 게시물 안에서 같은 사진을 반복하지 않는다. 적당한 사진이 없으면 그 카드만 기존 `assets/bg` 배경을 쓴다.
   (중심 인물이 있으면 아래 3-1의 인물 사진이 우선)

## 3-1. 인물 사진 (자유 라이선스만)
이슈의 **중심 인물**(그 사람이 직접 한 말·행동이 기사 주제인 경우)이 있으면 사진을 찾는다:
```bash
python3 scripts/fetch_photo.py "<인물 이름>" posts/<id>/photo0.jpg
```
- 성공(종료코드 0)하면 `cover`에 `"photo": "photo0.jpg"`, `"photo_credit": <photo0.jpg.json의 credit>` 를 넣는다.
  필요하면 인물 관련 item 1장에도 같은 방식으로 (photo1.jpg 등). 게시물당 사진 카드 최대 2장.
- 실패(종료코드 2)하면 bg만 쓴다. **뉴스 기사·언론사·포털 사진은 절대 쓰지 않는다** (저작권).
- 동명이인 가능성이 있으면 `.json`의 `label`/`qid`가 맞는 인물인지 확인. 다르면 사진을 지운다.
- 단순히 언급만 된 사람, 피해자·일반인, 미성년자의 사진은 쓰지 않는다. 혐의 기사에서는 본인이 당사자일 때만.
- 사진을 쓴 경우 캡션 출처 줄 다음에 `사진: <credit>` 을 넣는다.

## 4. 렌더링 & 눈으로 확인
```bash
node scripts/render.cjs posts/<id>
```
게시물마다 `cardNN.jpg`, 스토리용 `story.jpg`, **릴스용 `reel.mp4`**(9:16, 카드가 자동으로 넘어가는 약 20초 영상, 무음)와 스토리용 `story.jpg`(9:16, 표지 + "프로필 눌러서 전체 카드 넘겨보기")가 생긴다.
생성된 `cardNN.jpg`를 직접 열어 글자 잘림·겹침·사진 얼굴 가림이 없는지 확인. 문제가 있으면 문구를 줄이고 다시 렌더.

## 5. 푸시 → 게시 (게시물 사이 30분 간격)
```bash
git add posts/ && git commit -m "posts <slot>" && git push origin HEAD:claude/adoring-pascal-qgkvgu
REF=$(git rev-parse HEAD)
python3 scripts/publish.py posts/<id1> posts/<id2> ... --ref $REF --dry-run
python3 scripts/publish.py posts/<id1> posts/<id2> ... --ref $REF --gap-min 30 > work/publish.log 2>&1   # 백그라운드로 실행 (활동 제한 예방: 30분 간격)
```
- **실제 게시 직전에 `--validate`(리허설)를 돌리지 않는다.** 같은 이미지로 짧은 시간에 게시물 틀을 두 번 만들면
  인스타가 스팸으로 보고 "행동 차단" 응답을 준 것으로 보인다. 게시 전 확인은 `--dry-run`(파일 접근 확인)만 한다.
- 게시물이 올라가면 **3분 뒤 스토리(story.jpg), 다시 3분 뒤 릴스(reel.mp4)**가 자동 업로드된다 (`--step-gap-min 3`, 기본값).
  릴스는 `share_to_feed=false`라 프로필 그리드에는 캐러셀만 남고 릴스 탭·추천에 노출된다. 릴스 실패는 게시물에 영향 없음(`reel_error`).
- 릴스에는 **배경음악이 자동으로** 들어간다: `assets/music/`의 직접 만든 곡(저작권 없음, `scripts/make_music.py`) 중
  mood에 맞는 곡(light_* / dark_* / 그 외 neutral_*)을 고른다. 특정 곡을 원하면 `post.json`에 `"music": "neutral_2"`.
  인스타 추천 음악은 API로 넣을 수 없다 → 특히 반응이 좋을 이슈는 사용자가 앱에서 직접 추천 음악을 붙여 올리기도 한다.
- `post.json`에 `reel_hook`(릴스 첫 화면 상단 문구, 15자 안팎의 강한 질문/숫자)을 넣는다. 없으면 kicker가 쓰인다. 스토리 실패는 게시물에 영향 없음
  (`published.json`의 `story_error`에 기록 → 보고에 포함).
- 순서: 가장 큰 이슈부터.
- **캐러셀 게시 때 403 code 4 / 2207051("행동이 차단되었습니다") 응답은 알려진 현상**: 게시물은 실제로 올라가고
  스토리·릴스는 정상 게시된다(11/30 4회 확인). publish.py가 게시 여부를 확인해 올라갔으면 경고만 남기고 계속 진행한다.
  게시물이 **실제로 안 올라갔을 때만** 남은 게시를 멈추고 보고한다.
- 끝나면 각 폴더의 `published.json`을 커밋·푸시:
```bash
git add posts/ && git commit -m "published <slot>" && git push origin HEAD:claude/adoring-pascal-qgkvgu
```
푸시가 거부되면 `git fetch origin claude/adoring-pascal-qgkvgu && git rebase FETCH_HEAD` 후 다시 푸시.

## 6. 실패 시
- 뉴스 소스 하나가 막혀도 나머지로 진행. 둘 다 막히면 게시하지 말고 원인을 보고.
- Graph API 오류(토큰 만료 code 190 등)면 남은 게시를 멈추고 오류 전문을 보고. 같은 게시물을 두 번 올리지 않는다
  (`published.json`이 있으면 publish.py가 막아 준다).
- **사용자 요청(12/1): 정상 게시는 보고하지 않는다.** 실패·차단·중단 등 문제가 있을 때만 한국어로 짧게 보고한다.
