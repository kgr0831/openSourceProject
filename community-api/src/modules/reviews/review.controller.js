const prisma = require("../../config/prisma");

// 강의평가: one review per student, course and term; answers come from fixed choices so they can be counted.
const CHOICES = {
  assignment: ["많음", "보통", "없음"],
  teamwork: ["많음", "보통", "없음"],
  grading: ["너그러움", "보통", "깐깐함"],
  attendance: ["복합적", "직접호명", "지정좌석", "전자출결", "반영안함"],
  exams: ["네 번 이상", "세 번", "두 번", "한 번", "없음"],
};
const CONTENT_MIN = 20;
const CONTENT_MAX = 1000;
const REVIEWS_PER_DAY = 5;
const HIDE_AFTER_REPORTS = 3;

function readReview(body) {
  const text = (key, max) => (typeof body?.[key] === "string" ? body[key].trim().slice(0, max) : "");
  const courseId = text("courseId", 40), courseName = text("courseName", 120), professor = text("professor", 60), term = text("term", 20);
  const content = typeof body?.content === "string" ? body.content.trim() : "";
  const rating = Number(body?.rating);
  if (!/^[\w-]{1,40}$/.test(courseId) || !courseName) return { error: "과목을 다시 골라 주세요." };
  if (!/^\d{4}-(?:1|2|여름|겨울)$/.test(term)) return { error: "수강한 학기를 골라 주세요." };
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { error: "별점을 골라 주세요." };
  if (content.replace(/\s/g, "").length < CONTENT_MIN || content.length > CONTENT_MAX) return { error: `강의평은 공백을 빼고 ${CONTENT_MIN}자 이상, ${CONTENT_MAX}자 이하로 써 주세요.` };
  const answers = {};
  for (const [key, options] of Object.entries(CHOICES)) {
    if (!options.includes(body?.[key])) return { error: "과제·조모임·성적·출석·시험을 모두 골라 주세요." };
    answers[key] = body[key];
  }
  return { courseId, courseName, professor, term, rating, content, ...answers };
}

const shape = (review, userId) => ({
  id: review.id, courseId: review.courseId, courseName: review.courseName, professor: review.professor, term: review.term,
  rating: review.rating, content: review.content, createdAt: review.createdAt, mine: review.authorId === userId, hidden: Boolean(review.hiddenAt),
  ...Object.fromEntries(Object.keys(CHOICES).map((key) => [key, review[key] || null])),
});

// A hidden review still counts for nobody but its author.
const visibleTo = (userId) => ({ OR: [{ hiddenAt: null }, { authorId: userId }] });

// 과목 하나의 강의평: 평균 별점, 선택지별 응답 수, 최신순 목록
exports.courseReviews = async (req, res) => {
  const courseId = typeof req.query.course === "string" && /^[\w-]{1,40}$/.test(req.query.course) ? req.query.course : null;
  if (!courseId) return res.status(400).json({ message: "과목을 다시 골라 주세요." });
  const reviews = await prisma.courseReview.findMany({ where: { courseId, ...visibleTo(req.session.userId) }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 200 });
  const average = reviews.length ? Math.round((reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length) * 10) / 10 : null;
  const answers = Object.fromEntries(Object.entries(CHOICES).map(([key, options]) => [key, Object.fromEntries(options.map((o) => [o, reviews.filter((r) => r[key] === o).length]))]));
  return res.status(200).json({ courseId, count: reviews.length, average, answers, reviews: reviews.map((r) => shape(r, req.session.userId)) });
};

// 최근 강의평: 강의평가 첫 화면
exports.recentReviews = async (req, res) => {
  const reviews = await prisma.courseReview.findMany({ where: { hiddenAt: null }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 20 });
  return res.status(200).json({ reviews: reviews.map((r) => shape(r, req.session.userId)) });
};

// 여러 과목의 평균 별점: 과목 목록과 시간표에 별점을 붙일 때
exports.reviewSummary = async (req, res) => {
  const ids = (typeof req.query.courses === "string" ? req.query.courses.split(",") : []).filter((id) => /^[\w-]{1,40}$/.test(id)).slice(0, 100);
  if (!ids.length) return res.status(200).json({ courses: {} });
  const rows = await prisma.courseReview.groupBy({ by: ["courseId"], where: { courseId: { in: ids }, hiddenAt: null }, _avg: { rating: true }, _count: { _all: true } });
  return res.status(200).json({ courses: Object.fromEntries(rows.map((r) => [r.courseId, { average: Math.round(r._avg.rating * 10) / 10, count: r._count._all }])) });
};

exports.createReview = async (req, res) => {
  const input = readReview(req.body);
  if (input.error) return res.status(400).json({ message: input.error });
  const userId = req.session.userId;
  const today = await prisma.courseReview.count({ where: { authorId: userId, createdAt: { gte: new Date(Date.now() - 24 * 60 * 60 * 1000) } } });
  if (today >= REVIEWS_PER_DAY) return res.status(429).json({ message: `강의평은 하루에 ${REVIEWS_PER_DAY}개까지 쓸 수 있어요.` });
  const exists = await prisma.courseReview.findUnique({ where: { authorId_courseId: { authorId: userId, courseId: input.courseId } } });
  if (exists) return res.status(409).json({ message: "이 과목 강의평을 이미 썼어요. 강의평은 과목마다 하나예요." });
  const review = await prisma.courseReview.create({ data: { ...input, authorId: userId } });
  return res.status(201).json({ review: shape(review, userId) });
};

exports.deleteReview = async (req, res) => {
  const review = await prisma.courseReview.findUnique({ where: { id: String(req.params.id) } });
  if (!review) return res.status(404).json({ message: "강의평을 찾을 수 없어요." });
  if (review.authorId !== req.session.userId) return res.status(403).json({ message: "내가 쓴 강의평만 삭제할 수 있어요." });
  await prisma.courseReview.delete({ where: { id: review.id } });
  return res.status(200).json({ message: "강의평을 삭제했어요." });
};

// 강의평 신고: 서로 다른 학생 세 명이 신고하면 가려져요.
exports.reportReview = async (req, res) => {
  const userId = req.session.userId;
  const review = await prisma.courseReview.findFirst({ where: { id: String(req.params.id), hiddenAt: null } });
  if (!review) return res.status(404).json({ message: "강의평을 찾을 수 없어요." });
  if (review.authorId === userId) return res.status(400).json({ message: "내 강의평은 신고할 수 없어요." });
  await prisma.reviewReport.upsert({ where: { reviewId_userId: { reviewId: review.id, userId } }, update: {}, create: { reviewId: review.id, userId } });
  const reports = await prisma.reviewReport.count({ where: { reviewId: review.id } });
  if (reports >= HIDE_AFTER_REPORTS) await prisma.courseReview.update({ where: { id: review.id }, data: { hiddenAt: new Date() } });
  return res.status(200).json({ hidden: reports >= HIDE_AFTER_REPORTS });
};

exports.readReview = readReview;
exports.CHOICES = CHOICES;
