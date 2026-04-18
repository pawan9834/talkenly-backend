require("dotenv").config();
const express = require("express");
const cors = require("cors");
const admin = require("firebase-admin");
const app = express();
const PORT = process.env.PORT || 10000;
const fs = require("fs");
const path = require("path");
const serviceAccountPath = path.join(__dirname, "serviceAccount.json");
if (fs.existsSync(serviceAccountPath)) {
  const serviceAccount = require(serviceAccountPath);
  if (serviceAccount.private_key) {
    serviceAccount.private_key = serviceAccount.private_key.replace(
      /\\n/g,
      "\n",
    );
  }
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
  });
} else if (process.env.FIREBASE_SERVICE_ACCOUNT) {
  try {
    const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    if (serviceAccount.private_key) {
      serviceAccount.private_key = serviceAccount.private_key.replace(
        /\\n/g,
        "\n",
      );
    }
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
    });
  } catch (error) {
    console.error(
      "[Firebase] Failed to parse service account JSON from Env:",
      error,
    );
  }
} else {
}
const db = admin.firestore?.() || null;
app.use(cors());
app.use(express.json());
app.get("/", (req, res) => {
  res.json({
    status: "online",
    message: "Talkenly Backend Server is running.",
    version: "1.0.0",
  });
});
app.post("/api/check-contacts", async (req, res) => {
  const { phones } = req.body;
  if (!phones || !Array.isArray(phones)) {
    return res.status(400).json({ error: "Phones array is required." });
  }
  if (!db) {
    return res.status(500).json({ error: "Database not initialized." });
  }
  try {
    const uniquePhones = [...new Set(phones)];
    const registered = [];
    const chunks = [];
    for (let i = 0; i < uniquePhones.length; i += 30) {
      chunks.push(uniquePhones.slice(i, i + 30));
    }
    const promises = chunks.map((chunk) =>
      db.collection("users").where("phoneNumber", "in", chunk).get(),
    );
    const snapshots = await Promise.all(promises);
    snapshots.forEach((snapshot) => {
      snapshot.forEach((doc) => {
        const data = doc.data();
        registered.push({
          phoneNumber: data.phoneNumber,
          uid: doc.id,
          photoURL: data.photoURL || null,
        });
      });
    });
    res.json({ registered });
  } catch (error) {
    console.error("[API] Contact check failed:", error);
    res.status(500).json({ error: "Failed to verify contacts." });
  }
});
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).send("Something broke!");
});
app.listen(PORT, "0.0.0.0", () => { });
