'use strict';
require('dotenv').config();
const express = require('express');
const multer = require('multer');
const path = require('path');

const app = express();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 }
});

const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, '..')));
app.use(express.static(path.join(__dirname)));

app.post('/api/infer', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'لم تصل صورة للفحص.' });
    }

    const API_KEY = process.env.ROBOFLOW_API_KEY;
    if (!API_KEY) {
      return res.status(500).json({ error: 'مفتاح ROBOFLOW_API_KEY غير موجود في ملف .env' });
    }

    const url = 'https://serverless.roboflow.com/sara-ahmed-nkuw1/workflows/egept-mony';
    const base64Image = req.file.buffer.toString('base64');

    const upstream = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${API_KEY}`
      },
      body: JSON.stringify({
        inputs: {
          image: {
            type: 'base64',
            value: base64Image
          }
        }
      }),
      signal: AbortSignal.timeout(25000)
    });

    const data = await upstream.json().catch(() => ({}));

    if (!upstream.ok) {
      return res.status(upstream.status).json({
        error: data.message || data.error || 'Roboflow رفض طلب الفحص.'
      });
    }

    // استخراج التوقعات (predictions) من مخرجات الـ Workflow أياً كان اسم المخرج
    let predictions = [];
    if (Array.isArray(data.predictions)) {
      predictions = data.predictions;
    } else if (Array.isArray(data.outputs) && data.outputs[0]) {
      const firstOutput = data.outputs[0];
      for (const val of Object.values(firstOutput)) {
        if (val && Array.isArray(val.predictions)) {
          predictions = val.predictions;
          break;
        }
        if (Array.isArray(val)) {
          predictions = val;
          break;
        }
      }
    }

    res.json({ predictions, raw: data });
  } catch (error) {
    console.error('Inference error:', error);
    res.status(502).json({
      error: 'تعذر الوصول إلى Roboflow. افحصي الإنترنت وإعدادات الموديل.'
    });
  }
});

app.listen(PORT, () => console.log(`Baseer is running at http://localhost:${PORT}`));



// لو شغال محلياً (Local) يشغل البورت، ولو على Vercel يصدّر الـ app
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

module.exports = app;
