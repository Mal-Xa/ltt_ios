const { getFirestore } = require('firebase-admin/firestore');
const { getAuth }      = require('firebase-admin/auth');

const db   = getFirestore();
db.settings({ ignoreUndefinedProperties: true });
const auth = getAuth();

module.exports = { db, auth };
