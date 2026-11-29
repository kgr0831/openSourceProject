const express = require("express");
const router = express.Router();

const { schoolSignIn, getMe, logout } = require("./auth.controller");

router.post("/school", schoolSignIn);
router.get("/me", getMe);
router.post("/logout", logout);

module.exports = router;
