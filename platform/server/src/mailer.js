'use strict';
/**
 * Outgoing e-mail (password reset links). Set SMTP_URL to send real mail.
 * Without it the message is printed to the server console, which is enough for local use:
 * copy the link from the terminal (an administrator can also generate a reset link in the app).
 */
const { config } = require('./config');

const outbox = [];            // test mode only: lets tests read what "was sent"
let transport = null;

async function send({ to, subject, text }) {
  if (config.smtpUrl) {
    transport = transport || require('nodemailer').createTransport(config.smtpUrl);
    await transport.sendMail({ from: config.mailFrom, to, subject, text });
    return;
  }
  if (config.isTest) outbox.push({ to, subject, text });
  else console.log(`\n[mail] To: ${to}\n[mail] Subject: ${subject}\n${text}\n`);
}

module.exports = { send, outbox };
