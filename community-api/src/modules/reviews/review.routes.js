const express = require("express");
const router = express.Router();

const requireLogin = require("../auth/require-login");
const reviews = require("./review.controller");

router.use(requireLogin);

router.get("/", reviews.courseReviews);
router.get("/recent", reviews.recentReviews);
router.get("/summary", reviews.reviewSummary);
router.post("/", reviews.createReview);
router.delete("/:id", reviews.deleteReview);
router.post("/:id/report", reviews.reportReview);

module.exports = router;
