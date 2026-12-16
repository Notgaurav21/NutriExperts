require("dotenv").config();
const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");

const app = express();

app.use(express.json());          // lets us read JSON sent by the frontend
app.use(cookieParser());          // lets us read cookies
app.use(cors({
  origin: process.env.FRONTEND_URL, // only your frontend may call us
  credentials: true               // allow cookies
}));

app.get("/", (req, res) => res.send("Backend is running"));

app.use("/auth", require("./routes/auth"));
app.use("/products", require("./routes/products"));
app.use("/cart", require("./routes/cart"));
app.use("/orders", require("./routes/orders"));

app.listen(process.env.PORT, () =>
  console.log("Server running on port " + process.env.PORT)
);