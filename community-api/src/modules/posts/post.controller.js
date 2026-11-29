const prisma = require("../../config/prisma");

const PAGE_SIZE = 20;
const TITLE_MAX = 100;
const CONTENT_MAX = 3000;
// ponytail: per-account counts in the database; move to a shared limiter if the board outgrows one server.
const POSTS_PER_TEN_MINUTES = 5;
// Reports from this many different students hide a post (임시조치); an operator can clear "hiddenAt" after review.
const HIDE_AFTER_REPORTS = 3;
// Everytime's HOT board: posts with this many 공감.
const HOT_LIKES = 10;
// Boards a post can be written to. "hot" and the personal lists are views, not boards.
const BOARDS = ["free", "question", "info", "freshman", "market", "promo"];
const VIEWS = ["all", "hot", "mine", "commented", "scraps", ...BOARDS];

// Readers learn whether a post is their own, never who wrote it: no author id, no student number.
function shape(post, userId, full = false) {
  return {
    id: post.id,
    board: post.board,
    title: post.title,
    content: full ? post.content : post.content.slice(0, 160),
    createdAt: post.createdAt,
    edited: post.updatedAt - post.createdAt > 1000,
    mine: post.authorId === userId,
    hidden: Boolean(post.hiddenAt),
    likeCount: post.likeCount,
    commentCount: post.commentCount,
  };
}
// A hidden post is still shown to its author, so they know why it is gone for everyone else.
const visibleTo = (userId) => ({ OR: [{ hiddenAt: null }, { authorId: userId }] });

function readPost(body, editing = false) {
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  const content = typeof body?.content === "string" ? body.content.trim() : "";
  if (!title || !content) return { error: "제목과 내용을 입력해 주세요." };
  if (title.length > TITLE_MAX || content.length > CONTENT_MAX) return { error: `제목은 ${TITLE_MAX}자, 내용은 ${CONTENT_MAX}자까지 쓸 수 있어요.` };
  if (editing) return { title, content };
  const board = body?.board === undefined ? "free" : body.board;
  if (!BOARDS.includes(board)) return { error: "게시판을 골라 주세요." };
  return { title, content, board };
}

// Which posts a list shows: a board, HOT, or one of my own lists; optionally only those containing the search words.
function listWhere(view, userId, query) {
  const where = { AND: [visibleTo(userId)] };
  if (BOARDS.includes(view)) where.AND.push({ board: view });
  if (view === "hot") where.AND.push({ likeCount: { gte: HOT_LIKES } });
  if (view === "mine") where.AND.push({ authorId: userId });
  if (view === "commented") where.AND.push({ comments: { some: { authorId: userId, deletedAt: null } } });
  if (view === "scraps") where.AND.push({ scraps: { some: { userId } } });
  if (query) where.AND.push({ OR: [{ title: { contains: query, mode: "insensitive" } }, { content: { contains: query, mode: "insensitive" } }] });
  return where;
}

async function ownPost(req, res) {
  const post = await prisma.post.findUnique({ where: { id: String(req.params.id) } });
  if (!post) {
    res.status(404).json({ message: "게시글을 찾을 수 없습니다." });
    return null;
  }
  if (post.authorId !== req.session.userId) {
    res.status(403).json({ message: "내가 쓴 글만 수정하거나 삭제할 수 있어요." });
    return null;
  }
  return post;
}
const findVisible = (id, userId) => prisma.post.findFirst({ where: { id: String(id), ...visibleTo(userId) } });

// 게시글 작성
exports.createPost = async (req, res) => {
  const input = readPost(req.body);
  if (input.error) return res.status(400).json({ message: input.error });
  const recent = await prisma.post.count({ where: { authorId: req.session.userId, createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) } } });
  if (recent >= POSTS_PER_TEN_MINUTES) return res.status(429).json({ message: `글은 10분에 ${POSTS_PER_TEN_MINUTES}개까지 쓸 수 있어요.` });
  const post = await prisma.post.create({ data: { ...input, authorId: req.session.userId } });
  return res.status(201).json({ post: { ...shape(post, req.session.userId, true), liked: false, scrapped: false, comments: [] } });
};

// 게시글 목록: ?view=<게시판|hot|mine|commented|scraps>&q=<검색어>&before=<마지막 글 id>, 최신순 20개씩
exports.getPosts = async (req, res) => {
  const view = VIEWS.includes(req.query.view) ? req.query.view : "all";
  const query = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 40) : "";
  if (query && query.replace(/\s/g, "").length < 2) return res.status(400).json({ message: "검색어를 두 글자 이상 입력해 주세요." });
  const before = typeof req.query.before === "string" && /^[\w-]{1,40}$/.test(req.query.before) ? req.query.before : null;
  const rows = await prisma.post.findMany({
    where: listWhere(view, req.session.userId, query),
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: PAGE_SIZE + 1,
    ...(before ? { cursor: { id: before }, skip: 1 } : {}),
  });
  return res.status(200).json({ posts: rows.slice(0, PAGE_SIZE).map((post) => shape(post, req.session.userId)), more: rows.length > PAGE_SIZE });
};

// Comments in thread order, each with its per-post anonymous name; a removed comment keeps its place only if it has replies.
function shapeComment(comment, userId) {
  const removed = Boolean(comment.deletedAt);
  return {
    id: comment.id,
    parentId: comment.parentId,
    author: comment.anonNumber === 0 ? "익명(글쓴이)" : `익명${comment.anonNumber}`,
    content: removed ? "" : comment.content,
    removed,
    mine: !removed && comment.authorId === userId,
    createdAt: comment.createdAt,
  };
}
function thread(comments) {
  const top = comments.filter((c) => !c.parentId);
  return top.flatMap((c) => [c, ...comments.filter((r) => r.parentId === c.id)]);
}

// 게시글 상세 조회: 글, 내 공감·스크랩 여부, 댓글
exports.getPostById = async (req, res) => {
  const userId = req.session.userId;
  const post = await findVisible(req.params.id, userId);
  if (!post) return res.status(404).json({ message: "게시글을 찾을 수 없습니다." });
  const [liked, scrapped, scrapCount, comments] = await Promise.all([
    prisma.postLike.findUnique({ where: { postId_userId: { postId: post.id, userId } } }),
    prisma.postScrap.findUnique({ where: { postId_userId: { postId: post.id, userId } } }),
    prisma.postScrap.count({ where: { postId: post.id } }),
    prisma.comment.findMany({ where: { postId: post.id }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
  ]);
  return res.status(200).json({
    post: { ...shape(post, userId, true), liked: Boolean(liked), scrapped: Boolean(scrapped), scrapCount, comments: thread(comments).map((c) => shapeComment(c, userId)) },
  });
};

// 게시글 수정
exports.updatePost = async (req, res) => {
  const post = await ownPost(req, res);
  if (!post) return;
  const input = readPost(req.body, true);
  if (input.error) return res.status(400).json({ message: input.error });
  const updated = await prisma.post.update({ where: { id: post.id }, data: { title: input.title, content: input.content } });
  return res.status(200).json({ post: shape(updated, req.session.userId, true) });
};

// 게시글 삭제
exports.deletePost = async (req, res) => {
  const post = await ownPost(req, res);
  if (!post) return;
  await prisma.post.delete({ where: { id: post.id } });
  return res.status(200).json({ message: "게시글을 삭제했어요." });
};

// 게시글 신고: 한 사람이 한 번, 내 글은 신고할 수 없어요.
exports.reportPost = async (req, res) => {
  const userId = req.session.userId;
  const post = await findVisible(req.params.id, userId);
  if (!post) return res.status(404).json({ message: "게시글을 찾을 수 없습니다." });
  if (post.authorId === userId) return res.status(400).json({ message: "내 글은 신고할 수 없어요." });
  await prisma.postReport.upsert({ where: { postId_userId: { postId: post.id, userId } }, update: {}, create: { postId: post.id, userId } });
  const reports = await prisma.postReport.count({ where: { postId: post.id } });
  // Raw update so hiding does not touch updatedAt, which readers see as "수정됨".
  if (reports >= HIDE_AFTER_REPORTS) await prisma.$executeRaw`UPDATE "posts" SET "hiddenAt" = now() WHERE "id" = ${post.id} AND "hiddenAt" IS NULL`;
  return res.status(200).json({ hidden: reports >= HIDE_AFTER_REPORTS });
};

// 공감: 한 사람이 한 번, 취소는 없고 내 글에는 할 수 없어요 (에브리타임과 같아요).
exports.likePost = async (req, res) => {
  const userId = req.session.userId;
  const post = await findVisible(req.params.id, userId);
  if (!post) return res.status(404).json({ message: "게시글을 찾을 수 없습니다." });
  if (post.authorId === userId) return res.status(400).json({ message: "내 글에는 공감할 수 없어요." });
  const added = await prisma.postLike.createMany({ data: [{ postId: post.id, userId }], skipDuplicates: true });
  if (!added.count) return res.status(409).json({ message: "이미 공감한 글이에요." });
  // Raw so the counter does not touch updatedAt.
  await prisma.$executeRaw`UPDATE "posts" SET "likeCount" = "likeCount" + 1 WHERE "id" = ${post.id}`;
  return res.status(200).json({ liked: true, likeCount: post.likeCount + 1 });
};

// 스크랩: 누를 때마다 넣고 빼요.
exports.toggleScrap = async (req, res) => {
  const userId = req.session.userId;
  const post = await findVisible(req.params.id, userId);
  if (!post) return res.status(404).json({ message: "게시글을 찾을 수 없습니다." });
  if (post.authorId === userId) return res.status(400).json({ message: "내 글은 스크랩할 수 없어요." });
  const key = { postId_userId: { postId: post.id, userId } };
  const had = await prisma.postScrap.findUnique({ where: key });
  if (had) await prisma.postScrap.delete({ where: key });
  else await prisma.postScrap.create({ data: { postId: post.id, userId } });
  return res.status(200).json({ scrapped: !had, scrapCount: await prisma.postScrap.count({ where: { postId: post.id } }) });
};

exports.readPost = readPost;
exports.shape = shape;
exports.thread = thread;
exports.shapeComment = shapeComment;
exports.BOARDS = BOARDS;
exports.HOT_LIKES = HOT_LIKES;
