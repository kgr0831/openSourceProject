
const express = require("express");

const app = express();

const sessionMiddleware = require("./config/session");
const authRoutes = require("./modules/auth/auth.routes");
const postRoutes = require("./modules/posts/post.routes");
const reviewRoutes = require("./modules/reviews/review.routes");

// The site serves the board from its own origin (nginx, or the timetable server locally), so no CORS is needed.
app.use(express.json());
app.use(sessionMiddleware);

app.use("/auth", authRoutes);
app.use("/posts", postRoutes);
app.use("/reviews", reviewRoutes);

// 서버 상태 확인 API
app.get("/health", (req, res) => {
  res.json({
    success: true,
    message: "Community API 서버 정상 작동 중!",
  });
});

// Express 5 passes rejected handlers here. Bad JSON is the caller's mistake; anything else is ours.
app.use((error, req, res, next) => {
  if (error.status >= 400 && error.status < 500) return res.status(error.status).json({ message: "요청 형식을 확인해 주세요." });
  console.error("Community API 오류:", error);
  return res.status(500).json({ message: "잠시 뒤 다시 시도해 주세요." });
});

module.exports = app;
