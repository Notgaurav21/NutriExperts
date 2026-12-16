const express = require("express");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const rateLimit = require("express-rate-limit");
const db = require("../db");
const auth = require("../middleware/auth");
const { sendOtpEmail } = require("../mailer");

const router = express.Router();

const hmac = (otp) =>
  crypto.createHmac("sha256", process.env.JWT_SECRET).update(otp).digest("hex");

const otpLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 5 });

// 1) Ask for an OTP
router.post("/request-otp", otpLimiter, async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email))
      return res.status(400).json({ error: "Enter a valid email" });

    const otp = crypto.randomInt(100000, 1000000).toString();

    await db.query(
      `INSERT INTO otps (email, otp_hash, expires_at, attempts)
       VALUES ($1, $2, now() + interval '5 minutes', 0)
       ON CONFLICT (email) DO UPDATE
       SET otp_hash = $2, expires_at = now() + interval '5 minutes', attempts = 0`,
      [email, hmac(otp)]
    );

    await sendOtpEmail(email, otp);
    res.json({ message: "OTP sent" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Could not send OTP" });
  }
});

// 2) Verify the OTP (this is signup + login)
router.post("/verify-otp", async (req, res) => {
  try {
    const email = String(req.body.email || "").trim().toLowerCase();
    const otp = String(req.body.otp || "").trim();

    const { rows } = await db.query("SELECT * FROM otps WHERE email = $1", [email]);
    const rec = rows[0];

    if (!rec || new Date(rec.expires_at) < new Date() || rec.attempts >= 5)
      return res.status(400).json({ error: "OTP expired or invalid. Request a new one." });

    if (rec.otp_hash !== hmac(otp)) {
      await db.query("UPDATE otps SET attempts = attempts + 1 WHERE email = $1", [email]);
      return res.status(400).json({ error: "Wrong OTP" });
    }

    await db.query("DELETE FROM otps WHERE email = $1", [email]); // one-time use

    // create user if new, otherwise just update last login
    const result = await db.query(
      `INSERT INTO users (email, last_login_at) VALUES ($1, now())
       ON CONFLICT (email) DO UPDATE SET last_login_at = now()
       RETURNING id, email, name`,
      [email]
    );
    const user = result.rows[0];

    await db.query(
      "INSERT INTO activity_logs (user_id, event, ip, user_agent) VALUES ($1,'login',$2,$3)",
      [user.id, req.ip, req.headers["user-agent"]]
    );

    const token = jwt.sign({ id: user.id }, process.env.JWT_SECRET, { expiresIn: "7d" });
    res.cookie("token", token, {
      httpOnly: true,                                   // JavaScript can't read it (safer)
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",    // HTTPS only when live
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.json({ user });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Verification failed" });
  }
});

// 3) Who am I? (frontend calls this on page load to know if logged in)
router.get("/me", auth, async (req, res) => {
  const { rows } = await db.query("SELECT id, email, name FROM users WHERE id = $1", [req.userId]);
  res.json({ user: rows[0] });
});

// 4) Logout
router.post("/logout", auth, async (req, res) => {
  await db.query("INSERT INTO activity_logs (user_id, event) VALUES ($1,'logout')", [req.userId]);
  res.clearCookie("token");
  res.json({ message: "Logged out" });
});

module.exports = router;