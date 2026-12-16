const nodemailer = require("nodemailer");

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT),
  auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
});

async function sendOtpEmail(to, otp) {
  // During development, print the OTP in the terminal so you can test without email setup
  if (process.env.NODE_ENV !== "production") console.log(`OTP for ${to}: ${otp}`);
  if (!process.env.SMTP_HOST) return;

  await transporter.sendMail({
    from: process.env.MAIL_FROM,
    to,
    subject: "Your login code",
    text: `Your OTP is ${otp}. It expires in 5 minutes. Do not share it.`,
  });
}

module.exports = { sendOtpEmail };