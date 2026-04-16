require('dotenv').config();
const express = require('express');
const cors = require('cors');
const admin = require('firebase-admin');

const app = express();
const PORT = process.env.PORT || 10000;

const fs = require('fs');
const path = require('path');

// ── Firebase Admin Initialization ───────────────────────────────────────────
const serviceAccountPath = path.join(__dirname, 'serviceAccount.json');

if (fs.existsSync(serviceAccountPath)) {
  // Use local file if it exists (for local development)
  const serviceAccount = require(serviceAccountPath);
  
  // Robust Fix: Ensure newlines are correctly formatted in-memory
  if (serviceAccount.private_key) {
    serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n');
  }

  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount)
  });
  console.log('[Firebase] Admin SDK Initialized from serviceAccount.json file.');
} else if (process.env.FIREBASE_SERVICE_ACCOUNT) {
  // Fallback to Env variable (for Render/Heroku)
  try {
    const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);

    // Robust Fix: Ensure newlines are correctly formatted in the Environment Variable too
    if (serviceAccount.private_key) {
      serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n');
    }

    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount)
    });
    console.log('[Firebase] Admin SDK Initialized from Environment variable.');
  } catch (error) {
    console.error('[Firebase] Failed to parse service account JSON from Env:', error);
  }
} else {
  console.warn('[Firebase] Warning: No service account found. Database access will fail.');
}

const db = admin.firestore?.() || null;

app.use(cors());
app.use(express.json());

// ── Root Endpoint ────────────────────────────────────────────────────────────
app.get('/', (req, res) => {
  res.json({
    status: 'online',
    message: 'Talkenly Backend Server is running.',
    version: '1.0.0'
  });
});

// ── Contact Registration Check (Optimized) ───────────────────────────────────
// Takes a large array of phone numbers and returns registered users in batches
app.post('/api/check-contacts', async (req, res) => {
  const { phones } = req.body;
  if (!phones || !Array.isArray(phones)) {
    return res.status(400).json({ error: 'Phones array is required.' });
  }

  if (!db) {
    return res.status(500).json({ error: 'Database not initialized.' });
  }

  try {
    const uniquePhones = [...new Set(phones)];
    const registered = [];

    // Firestore 'in' query is limited to 30 elements, but we can do it 
    // much faster here on the server than on a mobile device.
    const chunks = [];
    for (let i = 0; i < uniquePhones.length; i += 30) {
      chunks.push(uniquePhones.slice(i, i + 30));
    }

    const promises = chunks.map(chunk => 
      db.collection('users')
        .where('phoneNumber', 'in', chunk)
        .get()
    );

    const snapshots = await Promise.all(promises);
    
    snapshots.forEach(snapshot => {
      snapshot.forEach(doc => {
        const data = doc.data();
        registered.push({
          phoneNumber: data.phoneNumber,
          uid: doc.id,
          photoURL: data.photoURL || null
        });
      });
    });

    res.json({ registered });
  } catch (error) {
    console.error('[API] Contact check failed:', error);
    res.status(500).json({ error: 'Failed to verify contacts.' });
  }
});

// ── Error Handling ───────────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).send('Something broke!');
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[Server] Running on port ${PORT}`);
});
