const { db, auth } = require('../db');

const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Unauthorized: missing or malformed token' });
    }

    const token   = authHeader.slice(7);
    const decoded = await auth.verifyIdToken(token);

    const userDoc = await db.collection('users').doc(decoded.uid).get();
    if (!userDoc.exists) {
      return res.status(401).json({ error: 'Unauthorized: user record not found' });
    }

    const data  = userDoc.data();
    req.user = {
      uid:      decoded.uid,
      email:    decoded.email || '',
      role:     data.role,
      name:     data.name,
      batchId:  data.batchId  || (data.batchIds?.[0] || undefined),
      courseId: data.courseId || undefined,
    };

    next();
  } catch (err) {
    res.status(401).json({ error: 'Unauthorized: invalid or expired token' });
  }
};

const requireRole = (...roles) => (req, res, next) => {
  if (!req.user)              return res.status(401).json({ error: 'Unauthorized' });
  if (!roles.includes(req.user.role)) {
    return res.status(403).json({ error: `Forbidden: requires one of [${roles.join(', ')}]` });
  }
  next();
};

module.exports = { authenticate, requireRole };
