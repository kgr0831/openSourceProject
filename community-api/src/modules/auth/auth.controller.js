const prisma = require("../../config/prisma");
const { readSchoolPass } = require("./school-pass");

// The board account is the school sign-in: a pass from the timetable's sign-in service names the account.
// The first sign-in creates the account. A new session id is issued so an earlier cookie cannot carry over.
async function schoolSignIn(req, res) {
  const accountKey = readSchoolPass(req.body?.pass, process.env.BOARD_PASS_SECRET);
  if (!accountKey) {
    return res.status(401).json({ success: false, message: "숭실대 계정으로 다시 로그인해 주세요." });
  }
  const user = await prisma.user.upsert({ where: { accountKey }, update: {}, create: { accountKey }, select: { id: true } });
  await new Promise((resolve, reject) => req.session.regenerate((error) => (error ? reject(error) : resolve())));
  req.session.userId = user.id;
  await new Promise((resolve, reject) => req.session.save((error) => (error ? reject(error) : resolve())));
  return res.status(200).json({ success: true });
}

// 로그인 상태 확인
async function getMe(req, res) {
  const user = req.session.userId && (await prisma.user.findUnique({ where: { id: req.session.userId }, select: { id: true } }));
  if (!user) {
    return res.status(401).json({ success: false, message: "로그인이 필요합니다." });
  }
  return res.status(200).json({ success: true });
}

// 로그아웃
function logout(req, res) {
  req.session.destroy((error) => {
    if (error) {
      console.error("로그아웃 오류:", error);
      return res.status(500).json({ success: false, message: "로그아웃 처리 중 오류가 발생했습니다." });
    }
    res.clearCookie("connect.sid");
    return res.status(200).json({ success: true, message: "로그아웃되었습니다." });
  });
}

module.exports = { schoolSignIn, getMe, logout };
