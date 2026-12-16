const jwt = require("jsonwebtoken");

module.exports = function auth(req, res, next) {
  try {
    const payload = jwt.verify(req.cookies.token, process.env.JWT_SECRET);
    req.userId = payload.id;
    next();
  } catch {
    res.status(401).json({ error: "Not logged in" });
  }
};