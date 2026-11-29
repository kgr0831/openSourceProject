const test = require("node:test");
const assert = require("node:assert/strict");
const { createHmac } = require("node:crypto");
const { readSchoolPass } = require("../src/modules/auth/school-pass");
const { readPost, shape } = require("../src/modules/posts/post.controller");

const secret = "test-secret", key = "0123456789abcdef01234567", now = Date.UTC(2026, 10, 29, 3);
const pass = (k = key, expiry = Math.floor(now / 1000) + 60, s = secret) =>
  `${k}.${expiry}.${createHmac("sha256", s).update(`board-pass\0${k}.${expiry}`).digest("base64url")}`;

test("a school pass names the account only while it is fresh and correctly signed", () => {
  assert.equal(readSchoolPass(pass(), secret, now), key);
  assert.equal(readSchoolPass(pass(), "other-secret", now), null);
  assert.equal(readSchoolPass(pass(), "", now), null);
  assert.equal(readSchoolPass(pass(key, Math.floor(now / 1000) - 1), secret, now), null, "expired");
  assert.equal(readSchoolPass(pass(key, Math.floor(now / 1000) + 600), secret, now), null, "too long-lived");
  assert.equal(readSchoolPass(pass("not-a-key"), secret, now), null);
  const [k, expiry, signature] = pass().split(".");
  assert.equal(readSchoolPass(`${"f".repeat(24)}.${expiry}.${signature}`, secret, now), null, "signature is bound to the account");
  assert.equal(readSchoolPass(`${k}.${expiry}.${signature}.x`, secret, now), null);
  assert.equal(readSchoolPass(undefined, secret, now), null);
  assert.equal(readSchoolPass({}, secret, now), null);
});

test("posts are trimmed and limited, and readers never see who wrote them", () => {
  assert.deepEqual(readPost({ title: "  질문  ", content: " 내용 " }), { title: "질문", content: "내용", board: "free" });
  assert.ok(readPost({ title: "t", content: "c", board: "hot" }).error, "views are not boards");
  assert.deepEqual(readPost({ title: "t", content: "c", board: "hot" }, true), { title: "t", content: "c" }, "editing keeps the board");
  assert.ok(readPost({ title: " ", content: "x" }).error);
  assert.ok(readPost({ title: "x".repeat(101), content: "x" }).error);
  assert.ok(readPost({ title: "x", content: "x".repeat(3001) }).error);
  assert.ok(readPost({ title: ["x"], content: "x" }).error);
  assert.ok(readPost(undefined).error);
  const created = new Date(now), post = { id: "p1", board: "free", title: "t", content: "가".repeat(300), authorId: "u1", createdAt: created, updatedAt: created, likeCount: 2, commentCount: 1 };
  assert.deepEqual(Object.keys(shape(post, "u1")).sort(), ["board", "commentCount", "content", "createdAt", "edited", "hidden", "id", "likeCount", "mine", "title"]);
  assert.equal(shape(post, "u1").mine, true);
  assert.equal(shape(post, "u2").mine, false);
  assert.equal(shape(post, undefined).content.length, 160);
  assert.equal(shape(post, undefined, true).content.length, 300);
  assert.equal(shape({ ...post, updatedAt: new Date(now + 60000) }, "u1").edited, true);
});

test("comments read as a thread with per-post anonymous names, and nothing of the author", () => {
  const { thread, shapeComment } = require("../src/modules/posts/post.controller");
  const at = (m) => new Date(now + m * 60000);
  const rows = [
    { id: "c1", parentId: null, anonNumber: 1, authorId: "u2", content: "first", createdAt: at(1) },
    { id: "c2", parentId: null, anonNumber: 0, authorId: "u1", content: "author", createdAt: at(2) },
    { id: "r1", parentId: "c1", anonNumber: 0, authorId: "u1", content: "reply", createdAt: at(3) },
    { id: "c3", parentId: null, anonNumber: 2, authorId: "u3", content: "", createdAt: at(4), deletedAt: at(5) },
  ];
  const shaped = thread(rows).map((c) => shapeComment(c, "u1"));
  assert.deepEqual(shaped.map((c) => c.id), ["c1", "r1", "c2", "c3"]);
  assert.deepEqual(shaped.map((c) => c.author), ["익명1", "익명(글쓴이)", "익명(글쓴이)", "익명2"]);
  assert.equal(shaped[3].removed, true); assert.equal(shaped[3].mine, false);
  assert.ok(shaped.every((c) => !("authorId" in c) && !("anonNumber" in c)));
});

test("a course review needs a course, a term, a star rating and enough words; answers come from fixed choices", () => {
  const { readReview } = require("../src/modules/reviews/review.controller");
  const ok = { courseId: "2150123401", courseName: "자료구조", term: "2026-1", rating: 5, content: "실습이 많아서 직접 짜 보며 배울 수 있었어요. 추천해요.",
    assignment: "많음", teamwork: "없음", grading: "보통", attendance: "전자출결", exams: "두 번" };
  assert.equal(readReview(ok).rating, 5);
  assert.ok(readReview({ ...ok, teamwork: undefined }).error, "every question is answered");
  assert.ok(readReview({ ...ok, content: "가 나 다 라 마 바 사 아 자 차 카 타 파 하 가 나 다 라 마" }).error, "twenty letters, not counting spaces");
  assert.ok(readReview({ ...ok, rating: 6 }).error);
  assert.ok(readReview({ ...ok, term: "2026" }).error);
  assert.ok(readReview({ ...ok, content: "짧아요" }).error);
  assert.ok(readReview({ ...ok, courseId: "../x" }).error);
  assert.ok(readReview({ ...ok, exams: "열 번" }).error);
  assert.equal(readReview({ ...ok, exams: "두 번" }).exams, "두 번");
});
