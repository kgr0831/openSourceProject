# community-api

숭실대 학생끼리 쓰는 익명 게시판의 서버입니다. Express 5, Prisma, PostgreSQL, `express-session`(세션은 PostgreSQL `user_sessions`)을 씁니다.

## 계정

게시판 계정은 따로 가입하지 않고 숭실대 계정 로그인으로 만듭니다.

1. 시간표 앱의 로그인 서비스가 학교 로그인을 마치면 `POST /api/lms/board-pass`에서 1분짜리 통행증을 줍니다. 형식은 `<accountKey>.<만료 초>.<HMAC-SHA256>`이고, `accountKey`는 LMS 계정 번호의 해시(24자)입니다.
2. 브라우저가 그 통행증을 `POST /auth/school {pass}`로 보내면, 이 서버가 같은 비밀값(`BOARD_PASS_SECRET`)으로 서명과 만료를 확인하고 계정을 찾거나 만든 뒤 세션을 새로 엽니다.

학번과 비밀번호는 이 서버에 오지 않습니다. 이전의 학번·비밀번호 가입(`/auth/signup`, `/auth/login`)은 없앴고, 그때 만든 행의 `studentId`·`passwordHash` 열은 비어 있어도 되게 남겨 두었습니다.

## API

모든 `/posts`, `/reviews` 요청은 로그인이 필요합니다. 응답에는 작성자 정보가 없고 `mine`(내 것인지)과 `hidden`만 있습니다.

| 요청 | 설명 |
|---|---|
| `POST /auth/school` | `{pass}`로 로그인 |
| `GET /auth/me` · `POST /auth/logout` | 로그인 상태 · 로그아웃 |
| `GET /posts?view=&q=&before=` | 최신순 20개씩. `view`: `all`, `hot`(공감 10개 이상), 게시판(`free`·`question`·`info`·`freshman`·`market`·`promo`), `mine`, `commented`, `scraps`. `q`는 공백 빼고 2자 이상 |
| `GET /posts/:id` | 글, 내 공감·스크랩 여부, 스크랩 수, 댓글(답글은 부모 바로 아래) |
| `POST /posts` | `{board, title, content}`. 제목 100자, 내용 3000자, 계정당 10분에 5개 |
| `PUT /posts/:id` · `DELETE /posts/:id` | 내 글 수정(게시판은 그대로) · 삭제 |
| `POST /posts/:id/like` | 공감. 한 번, 취소 없음, 내 글 불가 |
| `POST /posts/:id/scrap` | 스크랩 넣기·빼기, 내 글 불가 |
| `POST /posts/:id/comments` | `{content, parentId?}`. 300자, 10분에 20개, 답글은 한 단계 |
| `DELETE /posts/:id/comments/:commentId` | 내 댓글 삭제. 답글이 있으면 "삭제된 댓글"로 자리만 남김 |
| `POST /posts/:id/report` | 글 신고. 서로 다른 세 명이면 가림 |
| `GET /reviews?course=<과목번호>` | 과목 강의평: 평균, 문항별 응답 수, 목록 |
| `GET /reviews/recent` · `GET /reviews/summary?courses=a,b` | 최근 20개 · 과목별 평균과 개수 |
| `POST /reviews` | `{courseId, courseName, professor?, term, rating, content, assignment, teamwork, grading, attendance, exams}`. 과목마다 하나, 하루 5개 |
| `DELETE /reviews/:id` · `POST /reviews/:id/report` | 내 강의평 삭제 · 신고(세 명이면 가림) |

댓글의 익명 번호는 글마다 따로 매깁니다. 글쓴이는 `익명(글쓴이)`, 다른 학생은 그 글에 처음 댓글을 단 순서대로 `익명1`, `익명2`…이고 같은 학생은 같은 번호를 유지합니다.

## 신고와 가리기

서로 다른 학생 세 명이 신고하면 글은 `posts.hiddenAt`, 강의평은 `course_reviews.hiddenAt`이 채워지고 작성자 외에는 보이지 않습니다. 운영자가 확인한 뒤 되돌리려면 그 열을 `NULL`로, 지우려면 행을 삭제합니다. 신고 기록은 `post_reports`, `review_reports`에 있습니다.

## 실행

```bash
npm ci
npx prisma migrate deploy
npm start          # 4000번
npm test           # 통행증 확인과 글 형식 검사
```

환경변수(`.env`): `DATABASE_URL`, `DIRECT_URL`, `SESSION_SECRET`, `BOARD_PASS_SECRET`, `PORT`(기본 4000). `BOARD_PASS_SECRET`은 시간표 앱의 로그인 서비스와 같은 값이어야 하고, 없으면 로그인이 모두 거절됩니다.

웹 버전에서는 nginx가 `/auth/`, `/posts`를 이 서버로, `/api/lms/board-pass`를 로그인 서비스로 보냅니다. 개발할 때는 시간표 앱을 `COMMUNITY_API_URL=http://127.0.0.1:4000`으로 시작하면 같은 주소에서 연결됩니다.

Windows에서 경로에 한글이 들어간 폴더(예: `C:\오픈소스기초설계`)에서는 생성된 Prisma 클라이언트를 불러오지 못하는 경우가 있습니다(`Cannot find module '#main-entry-point'`). 이때는 영문 경로로 옮겨 실행하세요.
