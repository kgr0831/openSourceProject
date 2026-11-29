const prisma = require("../../config/prisma");
const { shapeComment } = require("./post.controller");

const COMMENT_MAX = 300;
const COMMENTS_PER_TEN_MINUTES = 20;

// 댓글 작성: 글쓴이는 익명(글쓴이), 다른 학생은 이 글에 처음 댓글을 단 순서대로 익명1, 익명2…
exports.createComment = async (req, res) => {
  const userId = req.session.userId;
  const content = typeof req.body?.content === "string" ? req.body.content.trim() : "";
  if (!content) return res.status(400).json({ message: "댓글을 입력해 주세요." });
  if (content.length > COMMENT_MAX) return res.status(400).json({ message: `댓글은 ${COMMENT_MAX}자까지 쓸 수 있어요.` });
  const post = await prisma.post.findFirst({ where: { id: String(req.params.id), OR: [{ hiddenAt: null }, { authorId: userId }] } });
  if (!post) return res.status(404).json({ message: "게시글을 찾을 수 없습니다." });
  let parentId = null;
  if (req.body?.parentId !== undefined && req.body.parentId !== null) {
    const parent = await prisma.comment.findUnique({ where: { id: String(req.body.parentId) } });
    if (!parent || parent.postId !== post.id || parent.parentId || parent.deletedAt) return res.status(400).json({ message: "답글을 달 댓글을 찾을 수 없어요." });
    parentId = parent.id;
  }
  const recent = await prisma.comment.count({ where: { authorId: userId, createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) } } });
  if (recent >= COMMENTS_PER_TEN_MINUTES) return res.status(429).json({ message: `댓글은 10분에 ${COMMENTS_PER_TEN_MINUTES}개까지 쓸 수 있어요.` });
  // ponytail: two students commenting on the same post for the first time at the same instant could get one number; serialize per post if that matters.
  const comment = await prisma.$transaction(async (tx) => {
    let anonNumber = 0;
    if (post.authorId !== userId) {
      const earlier = await tx.comment.findFirst({ where: { postId: post.id, authorId: userId }, select: { anonNumber: true } });
      anonNumber = earlier ? earlier.anonNumber : ((await tx.comment.aggregate({ where: { postId: post.id }, _max: { anonNumber: true } }))._max.anonNumber || 0) + 1;
    }
    const created = await tx.comment.create({ data: { postId: post.id, authorId: userId, parentId, content, anonNumber } });
    await tx.$executeRaw`UPDATE "posts" SET "commentCount" = "commentCount" + 1 WHERE "id" = ${post.id}`;
    return created;
  });
  return res.status(201).json({ comment: shapeComment(comment, userId) });
};

// 댓글 삭제: 답글이 달린 댓글은 "삭제된 댓글"로 자리만 남겨요.
exports.deleteComment = async (req, res) => {
  const comment = await prisma.comment.findUnique({ where: { id: String(req.params.commentId) }, include: { _count: { select: { replies: true } } } });
  if (!comment || comment.deletedAt || comment.postId !== String(req.params.id)) return res.status(404).json({ message: "댓글을 찾을 수 없어요." });
  if (comment.authorId !== req.session.userId) return res.status(403).json({ message: "내가 쓴 댓글만 삭제할 수 있어요." });
  await prisma.$transaction([
    comment._count.replies ? prisma.comment.update({ where: { id: comment.id }, data: { deletedAt: new Date(), content: "" } }) : prisma.comment.delete({ where: { id: comment.id } }),
    prisma.$executeRaw`UPDATE "posts" SET "commentCount" = GREATEST("commentCount" - 1, 0) WHERE "id" = ${comment.postId}`,
  ]);
  return res.status(200).json({ message: "댓글을 삭제했어요." });
};
