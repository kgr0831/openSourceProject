// 숭실대 계정으로 로그인한 학생만 읽고 쓸 수 있어요.
module.exports = (req, res, next) => {
  if (!req.session || !req.session.userId) return res.status(401).json({ message: "로그인이 필요합니다." });
  next();
};
