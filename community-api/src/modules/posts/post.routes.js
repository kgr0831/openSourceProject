const express = require("express");
const router = express.Router();

const requireLogin = require("../auth/require-login");
const posts = require("./post.controller");
const comments = require("./comment.controller");

router.use(requireLogin);

router.get("/", posts.getPosts);
router.post("/", posts.createPost);
router.get("/:id", posts.getPostById);
router.put("/:id", posts.updatePost);
router.delete("/:id", posts.deletePost);
router.post("/:id/report", posts.reportPost);
router.post("/:id/like", posts.likePost);
router.post("/:id/scrap", posts.toggleScrap);
router.post("/:id/comments", comments.createComment);
router.delete("/:id/comments/:commentId", comments.deleteComment);

module.exports = router;
