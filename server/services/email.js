// services/email.js  – uses Resend via process.env (works locally + Firebase)
const { Resend } = require('resend');

const getConfig = () => ({
  apiKey:    process.env.RESEND_API_KEY || '',
  from:      process.env.FROM_EMAIL     || 'noreply@skilluplms.com',
  clientUrl: process.env.CLIENT_URL     || 'http://localhost:5173',
});

let resendInstance = null;
const getResend = () => {
  // Re-read process.env every time — onInit injects RESEND_API_KEY after
  // module load, so we must NOT cache the instance permanently.
  const { apiKey } = getConfig();
  if (!apiKey) throw new Error('RESEND_API_KEY is not set in environment variables.');
  if (!resendInstance || resendInstance._apiKey !== apiKey) {
    resendInstance = new Resend(apiKey);
    resendInstance._apiKey = apiKey; // track which key this instance was built with
  }
  return resendInstance;
};

// ── Shared HTML wrapper ───────────────────────────────────────────────────────
const wrap = (body) => `
  <div style="font-family:Inter,sans-serif;max-width:540px;margin:auto;padding:32px 24px;background:#fff;border:1px solid #e5e7eb;border-radius:12px;">
    <div style="text-align:center;margin-bottom:28px;">
      <span style="display:inline-block;background:#6366f1;color:#fff;font-size:1.1rem;font-weight:700;padding:10px 22px;border-radius:8px;letter-spacing:0.02em;">Lushai Tutorial</span>
    </div>
    ${body}
    <hr style="border:none;border-top:1px solid #e5e7eb;margin:28px 0 16px;"/>
    <p style="color:#9ca3af;font-size:11px;text-align:center;margin:0;">Lushai Tutorial · Empowering Education</p>
  </div>`;

const btn = (href, text) =>
  `<a href="${href}" style="display:inline-block;padding:12px 28px;margin:20px 0;background:#6366f1;color:#fff;text-decoration:none;border-radius:8px;font-weight:600;font-size:14px;">${text}</a>`;

const row = (label, value) =>
  `<tr><td style="padding:7px 12px;color:#6b7280;font-size:13px;width:38%;white-space:nowrap;">${label}</td><td style="padding:7px 12px;color:#111827;font-size:13px;font-weight:500;">${value}</td></tr>`;

const table = (rows) =>
  `<table style="width:100%;border-collapse:collapse;background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;overflow:hidden;margin:16px 0;">${rows}</table>`;

// ── Send helper ───────────────────────────────────────────────────────────────
const send = async (to, subject, html) => {
  try {
    const resend = getResend();
    const { from } = getConfig();
    const { data, error } = await resend.emails.send({ from, to, subject, html });
    if (error) { console.error('Resend error:', error); return null; }
    console.log(`✉ Email sent [${subject}] → ${to} (id: ${data?.id})`);
    return data;
  } catch (err) {
    console.error('Email send failed:', err.message);
    return null;
  }
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const sendWithRateLimit = async (messages, options = {}) => {
  const { delayMs = 250 } = options;
  const results = [];

  for (const message of messages) {
    const result = await send(message.to, message.subject, message.html);
    results.push(result);
    await sleep(delayMs);
  }

  return results;
};

// ── 1. Welcome email (for admin-created accounts) ─────────────────────────────
const sendWelcomeEmail = (to, name, role) => {
  const { clientUrl } = getConfig();
  return send(to, "Welcome to Lushai Tutorial", wrap(`
    <h2 style="color:#111827;font-size:1.3rem;margin:0 0 8px;">Welcome, ${name}! 🎓</h2>
    <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 16px;">
      Your <strong style="color:#6366f1;">${role}</strong> account on Lushai Tutorial has been created.
    </p>
    ${btn(clientUrl, 'Go to Dashboard')}
    <p style="color:#9ca3af;font-size:12px;">If the button doesn't work: <a href="${clientUrl}" style="color:#6366f1;">${clientUrl}</a></p>
  `));
};

// ── 2. Email verification for self-signup ─────────────────────────────────────
const sendVerificationEmail = (to, name, verificationUrl) =>
  send(to, "✅ Verify Your Email – Lushai Tutorial", wrap(`
    <h2 style="color:#111827;font-size:1.3rem;margin:0 0 8px;">Verify your email address</h2>
    <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 4px;">Hi <strong>${name}</strong>,</p>
    <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 16px;">
      Thanks for applying to Lushai Tutorial! Click the button below to verify your email.
      This link expires in <strong>24 hours</strong>.
    </p>
    ${btn(verificationUrl, 'Verify My Email')}
    <p style="color:#9ca3af;font-size:12px;">Or copy this link:<br/>
      <a href="${verificationUrl}" style="color:#6366f1;word-break:break-all;">${verificationUrl}</a>
    </p>
    <div style="background:#fef9ec;border:1px solid #fde68a;border-radius:8px;padding:12px 16px;margin-top:16px;">
      <p style="color:#92400e;font-size:13px;margin:0;">After verifying, our team will review your application and send you an activation email.</p>
    </div>
  `));

// ── 2b. Password reset email ─────────────────────────────────────────────────
const sendPasswordResetEmail = (to, name, resetUrl) =>
  send(to, "🔐 Reset Your Password – Lushai Tutorial", wrap(`
    <h2 style="color:#111827;font-size:1.3rem;margin:0 0 8px;">Reset your password</h2>
    <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 4px;">Hi <strong>${name || 'there'}</strong>,</p>
    <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 16px;">
      We received a request to reset your password. Click the button below to choose a new one.
    </p>
    ${btn(resetUrl, 'Reset Password')}
    <p style="color:#9ca3af;font-size:12px;">Or copy this link:<br/>
      <a href="${resetUrl}" style="color:#6366f1;word-break:break-all;">${resetUrl}</a>
    </p>
    <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:12px 16px;margin-top:16px;">
      <p style="color:#6b7280;font-size:13px;margin:0;">If you did not request this, you can safely ignore this email.</p>
    </div>
  `));

// ── 3. Notify admins/accountants of new pending request ───────────────────────
const sendAdminAdmissionNotification = (adminEmails, studentName, studentEmail, courseName) => {
  const { clientUrl } = getConfig();
  const detailsRows = row('Name', studentName) + row('Email', studentEmail) + (courseName ? row('Course', courseName) : '');
  return send(adminEmails, `📋 New Admission Request – ${studentName}`, wrap(`
    <h2 style="color:#111827;font-size:1.3rem;margin:0 0 8px;">New Admission Request</h2>
    <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 16px;">
      A student has verified their email and is waiting for approval.
    </p>
    ${table(detailsRows)}
    ${btn(`${clientUrl}/students?tab=pending`, 'Review Request')}
  `));
};

// ── 4. Approval email with login credentials ──────────────────────────────────
const sendStudentApprovalEmail = (to, name, password, courseName, batchName) => {
  const { clientUrl } = getConfig();
  const detailsRows = row('Email', to) + row('Password', `<span style="font-family:monospace;">${password}</span>`) + (courseName ? row('Course', courseName) : '');
  const batchRow = batchName
    ? row('Batch', batchName)
    : `<tr><td colspan="2" style="padding:10px 12px;color:#d97706;font-size:12px;background:#fffbeb;">
        ⏳ Your batch will be assigned soon — we'll notify you by email once it's ready.
       </td></tr>`;
  return send(to, "🎉 Admission Approved – Lushai Tutorial", wrap(`
    <h2 style="color:#16a34a;font-size:1.3rem;margin:0 0 8px;">Congratulations, ${name}! 🎉</h2>
    <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 16px;">
      Your admission to <strong>Lushai Tutorial</strong> has been approved. Here are your login details:
    </p>
    ${table(detailsRows + batchRow)}
    <p style="color:#dc2626;font-size:13px;margin:0 0 16px;">⚠ Please change your password after your first login.</p>
    ${btn(clientUrl, "Login to Lushai Tutorial")}
  `));
};

// ── 5. Rejection email ────────────────────────────────────────────────────────
const sendStudentRejectionEmail = (to, name, reason) =>
  send(to, "Admission Request Update – Lushai Tutorial", wrap(`
    <h2 style="color:#dc2626;font-size:1.3rem;margin:0 0 8px;">Admission Request Update</h2>
    <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 8px;">Dear <strong>${name}</strong>,</p>
    <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 16px;">
      We regret to inform you that your admission request could not be approved at this time.
    </p>
    ${reason ? `<div style="background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:12px 16px;margin-bottom:16px;">
      <p style="color:#991b1b;font-size:13px;margin:0;"><strong>Reason:</strong> ${reason}</p>
    </div>` : ''}
    <p style="color:#6b7280;font-size:13px;">If you believe this is a mistake, please contact our support team.</p>
  `));

// ── 6. Batch assigned email ───────────────────────────────────────────────────
const sendBatchAssignedEmail = (to, name, batchName, courseName) => {
  const { clientUrl } = getConfig();
  const detailsRows = (courseName ? row('Course', courseName) : '') + row('Batch', batchName);
  return send(to, "📚 Your Batch Has Been Assigned – Lushai Tutorial", wrap(`
    <h2 style="color:#6366f1;font-size:1.3rem;margin:0 0 8px;">Your Batch is Ready! 📚</h2>
    <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 8px;">Hi <strong>${name}</strong>,</p>
    <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 16px;">
      Great news! You have been assigned to a batch and can now access all your course materials.
    </p>
    ${table(detailsRows)}
    ${btn(clientUrl, 'Go to Dashboard')}
  `));
};

// ── 7. Class reminder ─────────────────────────────────────────────────────────
const sendClassReminderEmail = (to, studentName, className, startTime, meetLink) =>
  send(to, `⏰ Reminder: "${className}" starts soon`, wrap(`
    <h2 style="color:#111827;font-size:1.3rem;margin:0 0 8px;">Class Reminder 📅</h2>
    <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 16px;">
      Hi <strong>${studentName}</strong>, your class <strong style="color:#6366f1;">${className}</strong>
      starts at <strong>${startTime}</strong>.
    </p>
    ${btn(meetLink, 'Join Class')}
    <p style="color:#9ca3af;font-size:12px;">Link: <a href="${meetLink}" style="color:#6366f1;">${meetLink}</a></p>
  `));

// ── 8. Payment reminder ───────────────────────────────────────────────────────
const sendPaymentReminderEmail = (to, studentName, amount, dueDate) => {
  const { clientUrl } = getConfig();
  return send(to, "💰 Payment Due Reminder – Lushai Tutorial", wrap(`
    <h2 style="color:#111827;font-size:1.3rem;margin:0 0 8px;">Payment Reminder 💳</h2>
    <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 16px;">
      Hi <strong>${studentName}</strong>, a payment of
      <strong style="color:#6366f1;font-size:1.1em;">₹${amount}</strong>
      is due by <strong>${dueDate}</strong>.
    </p>
    ${btn(`${clientUrl}/payments`, 'Make Payment')}
    <p style="color:#9ca3af;font-size:12px;">If you've already paid, please ignore this reminder.</p>
  `));
};

// ── 9. Notice broadcast email ─────────────────────────────────────────────────
const sendNoticeEmail = (to, noticTitle, noticeContent, priority, author) => {
  const priorityBadge = {
    high:   { color: '#dc2626', bg: '#fef2f2', border: '#fecaca', label: '🔴 High Priority' },
    medium: { color: '#d97706', bg: '#fffbeb', border: '#fde68a', label: '🟡 Medium Priority' },
    low:    { color: '#2563eb', bg: '#eff6ff', border: '#bfdbfe', label: '🔵 Low Priority' },
  }[priority] || { color: '#6b7280', bg: '#f9fafb', border: '#e5e7eb', label: 'Notice' };

  return send(to, `📢 New Notice: ${noticTitle}`, wrap(`
    <h2 style="color:#111827;font-size:1.3rem;margin:0 0 8px;">New Notice Posted 📢</h2>
    <div style="background:${priorityBadge.bg};border:1px solid ${priorityBadge.border};border-radius:8px;padding:6px 12px;display:inline-block;margin-bottom:16px;">
      <span style="color:${priorityBadge.color};font-size:12px;font-weight:600;">${priorityBadge.label}</span>
    </div>
    <h3 style="color:#111827;font-size:1.1rem;margin:0 0 10px;">${noticTitle}</h3>
    <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:16px;margin:0 0 16px;">
      <p style="color:#374151;font-size:14px;line-height:1.7;margin:0;">${noticeContent.replace(/\n/g, '<br/>')}</p>
    </div>
    <p style="color:#9ca3af;font-size:12px;margin:0;">Posted by <strong>${author}</strong> on ${new Date().toLocaleDateString('en-IN', { day:'numeric', month:'long', year:'numeric' })}</p>
  `));
};

const sendStudentWebOtpEmail = (to, name, otpCode) =>
  send(to, 'Your Frank\'s School of Maths login OTP', wrap(`
    <h2 style="color:#111827;font-size:1.3rem;margin:0 0 8px;">Student Web Login Verification</h2>
    <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 8px;">Hi <strong>${name || 'Student'}</strong>,</p>
    <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 16px;">
      Use the OTP below to complete your web login. This code will expire in <strong>10 minutes</strong>.
    </p>
    <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:10px;padding:16px;margin:0 0 16px;text-align:center;">
      <p style="margin:0;color:#6b7280;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;">One-Time Password</p>
      <p style="margin:10px 0 0;color:#111827;font-size:28px;font-weight:700;letter-spacing:0.28em;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">
        ${otpCode}
      </p>
    </div>
    <p style="color:#9ca3af;font-size:12px;margin:0;">If you did not try to log in, you can ignore this email.</p>
  `));

// ── 10. Quiz published email ─────────────────────────────────────────────────
const sendQuizPublishedEmail = (to, studentName, quizTitle, batchName, questionCount, duration) => {
  const { clientUrl } = getConfig();
  const detailsRows = row('Quiz', quizTitle)
    + (batchName ? row('Batch', batchName) : '')
    + row('Questions', String(questionCount))
    + row('Duration', duration || 'Not specified');

  return send(to, `📝 New Quiz Available: ${quizTitle}`, wrap(`
    <h2 style="color:#111827;font-size:1.3rem;margin:0 0 8px;">A New Quiz Has Been Published</h2>
    <p style="color:#374151;font-size:14px;line-height:1.6;margin:0 0 16px;">
      Hi <strong>${studentName}</strong>, a new quiz is now available in your batch.
    </p>
    ${table(detailsRows)}
    ${btn(`${clientUrl}/quizzes`, 'Open Quizzes')}
  `));
};

// ── 11. Test config ────────────────────────────────────────────────────────────
const testEmailConfig = async (to) => {
  const result = await send(to, "Test Email – Lushai Tutorial", wrap(`
    <h2 style="color:#111827;">Test Email ✅</h2>
    <p style="color:#374151;font-size:14px;">Your email configuration is working correctly.</p>
    <p style="color:#9ca3af;font-size:12px;">Sent at: ${new Date().toISOString()}</p>
  `));
  return result ? { success: true, data: result } : { success: false };
};

module.exports = {
  sendWelcomeEmail,
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendAdminAdmissionNotification,
  sendStudentApprovalEmail,
  sendStudentRejectionEmail,
  sendBatchAssignedEmail,
  sendClassReminderEmail,
  sendPaymentReminderEmail,
  sendNoticeEmail,
  sendStudentWebOtpEmail,
  sendQuizPublishedEmail,
  sendWithRateLimit,
  testEmailConfig,
};
