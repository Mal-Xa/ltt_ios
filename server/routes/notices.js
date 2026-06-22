const express  = require('express');
const { z }    = require('zod');
const { db }   = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');
const { sendWithRateLimit } = require('../services/email');
const { notifyNewNotice } = require('../services/fcm');

const router = express.Router();

router.get('/', authenticate, async (_req, res) => {
  try {
    const snap    = await db.collection('notices').get();
    const notices = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    notices.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    res.json(notices);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/', authenticate, requireRole('super_admin', 'admin', 'coach', 'accountant'), async (req, res) => {
  try {
    const body   = z.object({
      title: z.string().min(1), content: z.string().min(1),
      priority: z.enum(['high', 'medium', 'low']).default('medium'),
    }).parse(req.body);
    const notice = { ...body, date: new Date().toISOString().split('T')[0], author: req.user.name, authorId: req.user.uid };
    const ref    = db.collection('notices').doc();
    await ref.set(notice);

    // Send email to all registered users (students, coaches, accountants) — fire & forget
    (async () => {
      try {
        const snap = await db.collection('users').get();
        const emails = snap.docs
          .map(d => d.data().email)
          .filter(Boolean);
        await sendWithRateLimit(
          emails.map((email) => ({
            to: email,
            subject: `📢 New Notice: ${body.title}`,
            html: `
              <div style="font-family:Inter,sans-serif;max-width:540px;margin:auto;padding:32px 24px;background:#fff;border:1px solid #e5e7eb;border-radius:12px;">
                <div style="text-align:center;margin-bottom:28px;">
                  <span style="display:inline-block;background:#6366f1;color:#fff;font-size:1.1rem;font-weight:700;padding:10px 22px;border-radius:8px;letter-spacing:0.02em;">Lushai Tutorial</span>
                </div>
                <h2 style="color:#111827;font-size:1.3rem;margin:0 0 8px;">New Notice Posted 📢</h2>
                <div style="background:${body.priority === 'high' ? '#fef2f2' : body.priority === 'medium' ? '#fffbeb' : '#eff6ff'};border:1px solid ${body.priority === 'high' ? '#fecaca' : body.priority === 'medium' ? '#fde68a' : '#bfdbfe'};border-radius:8px;padding:6px 12px;display:inline-block;margin-bottom:16px;">
                  <span style="color:${body.priority === 'high' ? '#dc2626' : body.priority === 'medium' ? '#d97706' : '#2563eb'};font-size:12px;font-weight:600;">${body.priority === 'high' ? '🔴 High Priority' : body.priority === 'medium' ? '🟡 Medium Priority' : '🔵 Low Priority'}</span>
                </div>
                <h3 style="color:#111827;font-size:1.1rem;margin:0 0 10px;">${body.title}</h3>
                <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:16px;margin:0 0 16px;">
                  <p style="color:#374151;font-size:14px;line-height:1.7;margin:0;">${body.content.replace(/\n/g, '<br/>')}</p>
                </div>
                <p style="color:#9ca3af;font-size:12px;margin:0;">Posted by <strong>${notice.author}</strong> on ${new Date().toLocaleDateString('en-IN', { day:'numeric', month:'long', year:'numeric' })}</p>
                <hr style="border:none;border-top:1px solid #e5e7eb;margin:28px 0 16px;"/>
                <p style="color:#9ca3af;font-size:11px;text-align:center;margin:0;">Lushai Tutorial · Empowering Education</p>
              </div>
            `,
          })),
          { delayMs: 250 },
        );
        console.log(`✉ Notice emails sent to ${emails.length} users`);
      } catch (e) {
        console.error('Notice email broadcast failed:', e.message);
      }
    })();

    // Fire-and-forget FCM push notification to all users
    notifyNewNotice({
      noticeId: ref.id,
      title:    body.title,
      priority: body.priority,
      author:   notice.author,
    }).catch(e => console.error('[FCM] notifyNewNotice error:', e.message));

    res.status(201).json({ id: ref.id, ...notice });
  } catch (err) {
    if (err instanceof z.ZodError) return res.status(400).json({ error: err.errors });
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', authenticate, requireRole('super_admin', 'admin', 'coach', 'accountant'), async (req, res) => {
  try {
    await db.collection('notices').doc(req.params.id).delete();
    res.json({ message: 'Notice deleted' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
