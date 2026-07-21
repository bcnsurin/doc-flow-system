import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import multer from 'multer';
import dotenv from 'dotenv';
import { GoogleGenerativeAI } from '@google/generative-ai';

dotenv.config();

// ตั้งค่า __dirname สำหรับ ES Modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// --- อ่านค่าจากไฟล์ .env แบบ manual (ไม่ต้องลง dotenv) ---
const loadEnv = () => {
  const envPath = path.join(__dirname, '.env');
  const env = {};
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, 'utf-8');
    for (const line of content.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx === -1) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      let value = trimmed.slice(eqIdx + 1).trim();
      // ตัดเครื่องหมายคำพูดออกถ้ามี
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      env[key] = value;
    }
  }
  return env;
};
const ENV = loadEnv();

const app = express();
const PORT = ENV.PORT || 3000;

// โฟลเดอร์เก็บข้อมูลและรูปภาพ
const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'database.json');
const UPLOADS_DIR = path.join(__dirname, 'public', 'uploads');

// ตรวจสอบและสร้างโฟลเดอร์ที่จำเป็น
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

// ตั้งค่า Multer สำหรับอัปโหลดไฟล์ (รูปภาพ และ PDF)
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    // เก็บนามสกุลไฟล์เดิม ถ้าไม่มีให้ใช้ค่าเริ่มต้นตามประเภท
    let ext = path.extname(file.originalname).toLowerCase();
    if (!ext) {
      ext = file.mimetype === 'application/pdf' ? '.pdf' : '.jpg';
    }
    cb(null, 'doc-' + uniqueSuffix + ext);
  }
});

// กรองประเภทไฟล์ที่อนุญาต (เฉพาะรูปภาพ และ PDF)
const fileFilter = (req, file, cb) => {
  const allowedMimes = [
    'image/jpeg',
    'image/png',
    'image/gif',
    'image/webp',
    'image/bmp',
    'application/pdf'
  ];
  if (allowedMimes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error('ประเภทไฟล์ไม่ได้รับการสนับสนุน กรุณาอัปโหลดเฉพาะรูปภาพหรือไฟล์ PDF เท่านั้น'), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 50 * 1024 * 1024 } // จำกัดขนาด 50 MB
});

const extractUpload = multer({ 
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 }
});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

// ฟังก์ชันสกัดข้อมูลจากเอกสารด้วย AI (Gemini)
app.post('/api/extract-doc', extractUpload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, error: 'ไม่พบไฟล์ที่อัปโหลด' });
    }

    const apiKey = process.env.GEMINI_API_KEY || loadEnv().GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ success: false, error: 'ยังไม่ได้ตั้งค่า Gemini API Key' });
    }

    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' });

    const prompt = `
คุณเป็นผู้เชี่ยวชาญด้านการอ่านและสกัดข้อมูลจากเอกสารราชการหรือเอกสารทั่วไป
จงอ่านเอกสารนี้และสกัดข้อมูลออกมาเป็น JSON เท่านั้น โดยมีรูปแบบดังนี้:
{
  "docNo": "เลขที่หนังสือ (ถ้าไม่มีให้เว้นว่าง)",
  "title": "เรื่องหรือหัวข้อของหนังสือ (ถ้าไม่มีให้สรุปย่อๆ)",
  "dateDue": "กำหนดส่งหรือวันที่ต้องแล้วเสร็จ ในรูปแบบ YYYY-MM-DD (ถ้ามี ระบุตามปี ค.ศ. หากไม่มีให้เว้นว่าง)",
  "sender": "จากหน่วยงานหรือผู้ส่ง (ถ้าไม่มีให้เว้นว่าง)",
  "details": "รายละเอียดของงาน หรือคำสั่งการปฏิบัติงานแบบสรุป"
}
คืนค่าเป็น JSON string ล้วนๆ ไม่ต้องมี \`\`\`json ครอบ
`;

    const filePart = {
      inlineData: {
        data: req.file.buffer.toString('base64'),
        mimeType: req.file.mimetype
      }
    };

    const result = await model.generateContent([prompt, filePart]);
    let responseText = result.response.text().trim();
    
    // เคลียร์ markdown ออกเผื่อ AI ส่งมา
    if (responseText.startsWith('\`\`\`json')) {
      responseText = responseText.replace(/^\`\`\`json/, '').replace(/\`\`\`$/, '').trim();
    } else if (responseText.startsWith('\`\`\`')) {
      responseText = responseText.replace(/^\`\`\`/, '').replace(/\`\`\`$/, '').trim();
    }

    const extractedData = JSON.parse(responseText);
    res.json({ success: true, data: extractedData });
  } catch (error) {
    console.error('AI Extraction error:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// ฟังก์ชันช่วยอ่าน/เขียนฐานข้อมูล JSON
const readDb = () => {
  if (!fs.existsSync(DB_FILE)) {
    const defaultData = {
      documents: [],
      meetings: [],
      settings: { lineChannelToken: '', lineUserId: '', publicUrl: '' }
    };
    fs.writeFileSync(DB_FILE, JSON.stringify(defaultData, null, 2), 'utf-8');
    return defaultData;
  }
  try {
    const content = fs.readFileSync(DB_FILE, 'utf-8');
    const data = JSON.parse(content);
    // Migration: แปลงข้อมูล settings เก่า (Line Notify) เป็น LINE Messaging API
    if (!data.settings) data.settings = {};
    if (!data.settings.lineChannelToken) data.settings.lineChannelToken = '';
    if (!data.settings.lineUserId) data.settings.lineUserId = '';
    if (data.settings.publicUrl === undefined) data.settings.publicUrl = '';
    if (!data.settings.reminderMinutes) data.settings.reminderMinutes = 30; // ค่าเริ่มต้น: เตือน 30 นาทีก่อน
    // Migration: เพิ่ม meetings array ถ้ายังไม่มี
    if (!Array.isArray(data.meetings)) data.meetings = [];
    // Migration: เพิ่ม notifiedBefore field สำหรับ meeting เก่า
    data.meetings.forEach(m => {
      if (m.notifiedBefore === undefined) m.notifiedBefore = false;
    });
    return data;
  } catch (error) {
    console.error('Error reading database file:', error);
    return {
      documents: [],
      meetings: [],
      settings: { lineChannelToken: '', lineUserId: '', publicUrl: '' }
    };
  }
};

const writeDb = (data) => {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf-8');
    return true;
  } catch (error) {
    console.error('Error writing to database file:', error);
    return false;
  }
};

// ดึงค่า LINE โดยให้ .env สำคัญกว่า database.json (เพื่อความปลอดภัย — secrets อยู่ใน .env)
const getLineSettings = () => {
  const db = readDb();
  return {
    lineChannelToken: ENV.LINE_CHANNEL_ACCESS_TOKEN || db.settings.lineChannelToken || '',
    lineUserId: ENV.LINE_USER_ID || db.settings.lineUserId || '',
    reminderMinutes: db.settings.reminderMinutes || 30,
    publicUrl: ENV.PUBLIC_URL || db.settings.publicUrl || ''
  };
};

// ฟังก์ชันส่งแจ้งเตือนผ่าน LINE Messaging API (Push Message)
// options (ทางเลือก): { linkUrl, linkLabel } — ถ้ามีจะส่งเป็นปุ่มกดลิงก์เปิดเว็บได้ใน LINE
const sendLineMessage = async (channelToken, userId, message, imagePath = null, options = {}) => {
  if (!channelToken) return { success: false, error: 'ไม่มี Channel Access Token' };
  if (!userId) return { success: false, error: 'ไม่มี User ID หรือ Group ID' };

  try {
    const messages = [];

    // ข้อความหลักแบบธรรมดา
    messages.push({ type: 'text', text: message });

    // หากมีลิงก์ ให้ส่งเป็น Template Message (ปุ่มกด) เป็นข้อความชิ้นที่ 2
    if (options.linkUrl && options.linkLabel) {
      let safeUrl = options.linkUrl;
      if (!safeUrl.startsWith('http')) safeUrl = 'http://' + safeUrl;
      
      messages.push({
        type: 'template',
        altText: options.title || 'ลิงก์รายละเอียดเพิ่มเติม',
        template: {
          type: 'buttons',
          text: (options.title || 'คลิกที่ปุ่มด้านล่างเพื่อเปิดดูรายละเอียด').substring(0, 160),
          actions: [
            {
              type: 'uri',
              label: (options.linkLabel || 'เปิดลิงก์').substring(0, 20),
              uri: safeUrl
            }
          ]
        }
      });
    }

    const body = JSON.stringify({
      to: userId,
      messages: messages
    });

    const response = await fetch('https://api.line.me/v2/bot/message/push', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${channelToken}`
      },
      body: body
    });

    if (response.ok) {
      return { success: true };
    } else {
      const result = await response.json();
      return { success: false, error: result.message || `HTTP ${response.status}` };
    }
  } catch (error) {
    console.error('LINE Messaging API error:', error);
    return { success: false, error: error.message };
  }
};

// สร้าง URL ฐานสำหรับลิงก์ (ใช้ publicUrl ถ้ามีตั้งไว้ ไม่งั้นใช้ localhost)
const getBaseUrl = (req) => {
  const db = readDb();
  if (db.settings.publicUrl) return db.settings.publicUrl.replace(/\/$/, '');
  // พยายามใช้ host ที่ผู้ใช้เข้าถึง
  const host = (req && req.headers && req.headers.host) || `localhost:${PORT}`;
  return `http://${host}`;
};

// --- API Endpoints ---

// ระบบแจ้งเตือนนัดประชุมล่วงหน้าอัตโนมัติ
const checkMeetingReminders = async () => {
  try {
    const db = readDb();
    const { lineChannelToken, lineUserId, reminderMinutes, publicUrl } = getLineSettings();

    // ตรวจสอบว่าตั้งค่า LINE แล้วหรือยัง
    if (!lineChannelToken || !lineUserId) return;

    const now = new Date();
    let changed = false;

    for (const meeting of db.meetings) {
      // เฉพาะนัดที่ยังไม่เสร็จ/ยกเลิก และยังไม่เคยแจ้งเตือน
      if (meeting.status !== 'upcoming' || meeting.notifiedBefore || !meeting.startDateTime) continue;

      const meetingTime = new Date(meeting.startDateTime);
      const reminderTime = new Date(meetingTime.getTime() - (reminderMinutes * 60 * 1000));

      // ตรวจสอบว่าถึงเวลาแจ้งเตือนแล้วหรือยัง (now >= reminderTime) และยังไม่ถึงเวลานัด (now < meetingTime)
      if (now >= reminderTime && now < meetingTime) {
        const fmtDate = meetingTime.toLocaleString('th-TH', { dateStyle: 'long', timeStyle: 'short' });
        const baseUrl = (publicUrl || '').replace(/\/$/, '') || `http://localhost:${PORT}`;
        const linkUrl = `${baseUrl}/#calendar`;

        const message = `⏰ แจ้งเตือนนัดประชุมใกล้ถึง!\n📝 เรื่อง: ${meeting.title}\n🕐 เริ่ม: ${fmtDate}\n📍 สถานที่: ${meeting.location || '-'}\n👥 ผู้เข้าร่วม: ${meeting.attendees || '-'}\n⏳ อีก ${reminderMinutes} นาทีจะถึงเวลาประชุม!`;

        const result = await sendLineMessage(lineChannelToken, lineUserId, message, null, {
          title: `⏰ ${meeting.title}`,
          linkLabel: '📋 เปิดดูปฏิทินงาน',
          linkUrl: linkUrl
        });

        if (result.success) {
          meeting.notifiedBefore = true;
          meeting.history.push({
            date: now.toLocaleString('th-TH'),
            action: `แจ้งเตือนล่วงหน้า ${reminderMinutes} นาทีผ่าน LINE เรียบร้อย`
          });
          changed = true;
          console.log(`[Reminder] แจ้งเตือนนัดประชุม: "${meeting.title}" เรียบร้อย`);
        } else {
          console.error(`[Reminder] ส่งแจ้งเตือนล้มเหลว: "${meeting.title}" - ${result.error}`);
        }
      }
    }

    if (changed) writeDb(db);
  } catch (error) {
    console.error('[Reminder] เกิดข้อผิดพลาดในระบบแจ้งเตือน:', error);
  }
};

// 1. ดึงข้อมูลเอกสารทั้งหมด
app.get('/api/documents', (req, res) => {
  const db = readDb();
  res.json(db.documents);
});

// 2. บันทึกเอกสารเข้าใหม่ (รองรับการอัปโหลดไฟล์รูปภาพ)
app.post('/api/documents', upload.single('photo'), async (req, res) => {
  try {
    const { docNo, title, dateReceived, dateDue, sender, details, urgency } = req.body;
    const db = readDb();
    
    // ตรวจสอบค่าซ้ำเบื้องต้นหรือสร้าง ID
    const newDoc = {
      id: 'doc-' + Date.now(),
      docNo: docNo || 'ไม่ระบุ',
      title: title || 'ไม่ระบุชื่อเรื่อง',
      dateReceived: dateReceived || new Date().toISOString().split('T')[0],
      dateDue: dateDue || '',
      sender: sender || 'ไม่ระบุ',
      details: details || '',
      urgency: urgency || 'ปกติ', // ด่วนที่สุด, ด่วน, ปกติ
      status: 'pending', // pending, in-progress, completed
      photoPath: req.file ? `/uploads/${req.file.filename}` : null,
      fileType: req.file ? (req.file.mimetype === 'application/pdf' ? 'pdf' : 'image') : null,
      originalFileName: req.file ? req.file.originalname : null,
      notes: '',
      history: [
        {
          date: new Date().toLocaleString('th-TH'),
          action: 'ลงรับหนังสือเข้าสู่ระบบ'
        }
      ]
    };

    db.documents.push(newDoc);
    writeDb(db);

    // ส่งแจ้งเตือน LINE Messaging API หากมีการตั้งค่าไว้
    const { lineChannelToken, lineUserId } = getLineSettings();
    if (lineChannelToken && lineUserId) {
      const urgencyIcon = newDoc.urgency === 'ด่วนที่สุด' ? '🚨' : newDoc.urgency === 'ด่วน' ? '⚠️' : '📄';
      const message = `${urgencyIcon} มีหนังสือเข้าใหม่!\n📝 เรื่อง: ${newDoc.title}\n🔢 เลขที่: ${newDoc.docNo}\n📅 รับเมื่อ: ${newDoc.dateReceived}\n⏰ กำหนดส่ง: ${newDoc.dateDue || 'ไม่ระบุ'}\n👤 ผู้ส่ง: ${newDoc.sender}\n💬 สถานะ: รอดำเนินการ`;
      const absoluteImagePath = req.file ? path.join(UPLOADS_DIR, req.file.filename) : null;
      console.log('[Create Doc] กำลังส่งแจ้งเตือน LINE...', { tokenLen: lineChannelToken.length, userId: lineUserId });
      
      const baseUrl = getBaseUrl(req);
      const options = {
        title: `📄 เอกสารเข้า: ${newDoc.docNo || newDoc.title}`.substring(0, 40),
        linkLabel: req.file ? '📂 เปิดดูไฟล์เอกสาร' : '📋 เปิดดูระบบ',
        linkUrl: req.file ? `${baseUrl}${newDoc.photoPath}` : baseUrl
      };

      const lineResult = await sendLineMessage(lineChannelToken, lineUserId, message, absoluteImagePath, options);
      console.log('[Create Doc] ผลการส่ง LINE:', lineResult);
    } else {
      console.log('[Create Doc] ยังไม่ได้ตั้งค่า LINE จึงข้ามการแจ้งเตือน');
    }

    res.status(201).json({ success: true, document: newDoc });
  } catch (error) {
    console.error('Create document error:', error);
    res.status(500).json({ success: false, error: 'ไม่สามารถบันทึกเอกสารได้' });
  }
});

// 3. อัปเดตสถานะเอกสาร
app.put('/api/documents/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { status, notes } = req.body;
    const db = readDb();
    const docIndex = db.documents.findIndex(d => d.id === id);

    if (docIndex === -1) {
      return res.status(404).json({ success: false, error: 'ไม่พบเอกสารที่ระบุ' });
    }

    const doc = db.documents[docIndex];
    const prevStatus = doc.status;
    
    if (status) doc.status = status;
    if (notes !== undefined) doc.notes = notes;

    // บันทึกประวัติ
    let statusText = status === 'completed' ? 'เสร็จสิ้น' : status === 'in-progress' ? 'กำลังดำเนินการ' : 'รอดำเนินการ';
    doc.history.push({
      date: new Date().toLocaleString('th-TH'),
      action: `อัปเดตสถานะเป็น: ${statusText}${notes ? ` (หมายเหตุ: ${notes})` : ''}`
    });

    writeDb(db);

    // ส่งแจ้งเตือน LINE Messaging API หากมีการตั้งค่าและมีการเปลี่ยนสถานะ
    const { lineChannelToken, lineUserId } = db.settings;
    if (lineChannelToken && lineUserId && prevStatus !== status) {
      let icon = '🔄';
      if (status === 'completed') icon = '✅';
      if (status === 'in-progress') icon = '⚡';

      const message = `${icon} อัปเดตสถานะเอกสาร!\n📝 เรื่อง: ${doc.title}\n🔢 เลขที่: ${doc.docNo}\n📈 สถานะใหม่: ${statusText}\n💬 หมายเหตุ: ${notes || '-'}`;
      const absoluteImagePath = doc.photoPath ? path.join(__dirname, 'public', doc.photoPath) : null;
      
      const baseUrl = getBaseUrl(req);
      const options = {
        title: `อัปเดต: ${doc.docNo || doc.title}`.substring(0, 40),
        linkLabel: doc.photoPath ? '📂 เปิดดูไฟล์เอกสาร' : '📋 เปิดดูระบบ',
        linkUrl: doc.photoPath ? `${baseUrl}${doc.photoPath}` : baseUrl
      };

      sendLineMessage(lineChannelToken, lineUserId, message, absoluteImagePath, options);
    }

    res.json({ success: true, document: doc });
  } catch (error) {
    console.error('Update document error:', error);
    res.status(500).json({ success: false, error: 'ไม่สามารถอัปเดตข้อมูลได้' });
  }
});

// 3.5 ลบเอกสาร
app.delete('/api/documents/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const db = readDb();
    const docIndex = db.documents.findIndex(d => d.id === id);

    if (docIndex === -1) {
      return res.status(404).json({ success: false, error: 'ไม่พบเอกสารที่ระบุ' });
    }

    const doc = db.documents[docIndex];
    // ลบไฟล์รูปภาพถ้ามี
    if (doc.photoPath) {
      const fs = await import('fs');
      const filePath = path.join(__dirname, 'public', doc.photoPath);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    }

    db.documents.splice(docIndex, 1);
    writeDb(db);

    res.json({ success: true });
  } catch (error) {
    console.error('Delete document error:', error);
    res.status(500).json({ success: false, error: 'ไม่สามารถลบเอกสารได้' });
  }
});

// 4. ดึงการตั้งค่า
app.get('/api/settings', (req, res) => {
  const db = readDb();
  res.json({
    isConfigured: !!(db.settings.lineChannelToken && db.settings.lineUserId),
    lineChannelToken: db.settings.lineChannelToken || '',
    lineUserId: db.settings.lineUserId || '',
    reminderMinutes: db.settings.reminderMinutes || 30
  });
});

// 5. บันทึกการตั้งค่า
app.post('/api/settings', (req, res) => {
  const { lineChannelToken, lineUserId, reminderMinutes } = req.body;
  const db = readDb();
  db.settings.lineChannelToken = lineChannelToken || '';
  db.settings.lineUserId = lineUserId || '';
  if (reminderMinutes !== undefined && reminderMinutes > 0) {
    db.settings.reminderMinutes = parseInt(reminderMinutes, 10);
  }
  writeDb(db);
  res.json({
    success: true,
    isConfigured: !!(lineChannelToken && lineUserId),
    reminderMinutes: db.settings.reminderMinutes
  });
});

// 6. ทดสอบส่งแจ้งเตือน LINE
app.post('/api/settings/test', async (req, res) => {
  const { lineChannelToken, lineUserId } = req.body;
  if (!lineChannelToken || !lineUserId) {
    return res.status(400).json({ success: false, error: 'กรุณาระบุ Channel Access Token และ User ID / Group ID' });
  }
  const message = '🧪 ทดสอบการแจ้งเตือนจากระบบ DocFlow RID\nฝ่ายสูบน้ำบำรุงรักษาน้ำที่ 1 ราษีไศล กรมชลประทาน\n✅ เชื่อมต่อสำเร็จ!';
  const result = await sendLineMessage(lineChannelToken, lineUserId, message);
  if (result.success) {
    res.json({ success: true });
  } else {
    res.status(500).json({ success: false, error: result.error });
  }
});

// 6.5 ทดสอบส่งแจ้งเตือนนัดประชุมล่วงหน้า (ตัวอย่าง)
app.post('/api/settings/test-reminder', async (req, res) => {
  const { lineChannelToken, lineUserId, reminderMinutes } = req.body;
  if (!lineChannelToken || !lineUserId) {
    return res.status(400).json({ success: false, error: 'กรุณาระบุ Channel Access Token และ User ID / Group ID' });
  }
  const mins = parseInt(reminderMinutes, 10) || 30;
  const now = new Date();
  const sampleTime = new Date(now.getTime() + (mins * 60 * 1000));
  const fmtDate = sampleTime.toLocaleString('th-TH', { dateStyle: 'long', timeStyle: 'short' });
  const baseUrl = `http://localhost:${PORT}`;
  const linkUrl = `${baseUrl}/#calendar`;

  const message = `🧪 [ทดสอบ] แจ้งเตือนนัดประชุมล่วงหน้า!\n📝 เรื่อง: ⭐ ประชุมตัวอย่าง (ทดสอบระบบ)\n🕐 เริ่ม: ${fmtDate}\n📍 สถานที่: ห้องประชุมตัวอย่าง\n👥 ผู้เข้าร่วม: ผู้ใช้งานทดสอบ\n⏳ อีก ${mins} นาทีจะถึงเวลาประชุม!`;

  const result = await sendLineMessage(lineChannelToken, lineUserId, message, null, {
    title: `⏰ ⭐ ทดสอบแจ้งเตือนนัดประชุม`,
    linkLabel: '📋 เปิดดูปฏิทินงาน',
    linkUrl: linkUrl
  });

  if (result.success) {
    res.json({ success: true });
  } else {
    res.status(500).json({ success: false, error: result.error });
  }
});

// ====== API: บันทึกข้อความ (Memo) ======

// 11. ส่งบันทึกข้อความเข้า LINE (เมื่อผู้ใช้กดบันทึกและแจ้งเตือน)
app.post('/api/memo/notify', async (req, res) => {
  try {
    const { dept, no, date, subject, to, body, signer, signerRole, docId } = req.body;
    const db = readDb();
    const { lineChannelToken, lineUserId } = db.settings;

    if (!lineChannelToken || !lineUserId) {
      return res.status(400).json({ success: false, error: 'ยังไม่ได้ตั้งค่า LINE Bot กรุณาไปตั้งค่าที่หน้าตั้งค่าก่อน' });
    }

    if (!subject || !body) {
      return res.status(400).json({ success: false, error: 'กรุณากรอกเรื่องและเนื้อหาบันทึกข้อความให้ครบ' });
    }

    // ประกอบข้อความบันทึก (จำกัดให้พอดีกับข้อความ LINE)
    const lines = [];
    lines.push('📝 บันทึกข้อความใหม่');
    if (dept) lines.push(`🏛️ ${dept}`);
    if (no) lines.push(`เลขที่: ${no}`);
    if (date) lines.push(`วันที่: ${date}`);
    lines.push(`📌 เรื่อง: ${subject}`);
    if (to) lines.push(`📨 เรียน: ${to}`);

    // เนื้อหา (ตัดบรรทัดว่างติด ๆ กัน และจำกัดความยาว)
    const cleanBody = String(body).replace(/\n{3,}/g, '\n\n').trim();
    const maxBodyLen = 800;
    const trimmedBody = cleanBody.length > maxBodyLen ? cleanBody.slice(0, maxBodyLen) + '...' : cleanBody;
    lines.push('');
    lines.push(trimmedBody);

    if (signer || signerRole) {
      lines.push('');
      if (signer) lines.push(`ลงชื่อ: ( ${signer} )`);
      if (signerRole) lines.push(signerRole);
    }

    const message = lines.join('\n');

    // ถ้ามี docId ผูกกับเอกสารเข้า ให้เพิ่มปุ่มลิงก์เปิดดูเอกสารด้วย
    const options = {};
    if (docId) {
      const doc = db.documents.find(d => d.id === docId);
      const baseUrl = getBaseUrl(req);
      if (doc) {
        options.title = `📝 บันทึกข้อความ: ${subject}`.slice(0, 40);
        options.linkLabel = '📄 เปิดดูเอกสารเข้า';
        options.linkUrl = `${baseUrl}/#calendar`;
      }
    }

    const result = await sendLineMessage(lineChannelToken, lineUserId, message, null, options);

    if (result.success) {
      // บันทึกประวัติลงในเอกสารเข้าที่ผูกไว้ (ถ้ามี)
      if (docId) {
        const doc = db.documents.find(d => d.id === docId);
        if (doc) {
          doc.history.push({
            date: new Date().toLocaleString('th-TH'),
            action: `ออกบันทึกข้อความและแจ้งเตือน LINE เรื่อง "${subject}"`
          });
          writeDb(db);
        }
      }
      res.json({ success: true });
    } else {
      res.status(500).json({ success: false, error: result.error || 'ไม่สามารถส่งแจ้งเตือนได้' });
    }
  } catch (error) {
    console.error('Memo notify error:', error);
    res.status(500).json({ success: false, error: 'เกิดข้อผิดพลาดในการส่งบันทึกข้อความเข้า LINE' });
  }
});

// (Duplicate route ถูกลบแล้ว — ใช้ route /api/memo/notify ด้านบนที่รองรับ docId + ลิงก์)

// ====== API: นัดหมาย / ประชุม (Meetings) ======

// 7. ดึงนัดหมาย/ประชุมทั้งหมด
app.get('/api/meetings', (req, res) => {
  const db = readDb();
  // เรียงจากวันที่ใกล้สุดก่อน
  const sorted = [...db.meetings].sort((a, b) => (a.startDateTime || '').localeCompare(b.startDateTime || ''));
  res.json(sorted);
});

// 8. สร้างนัดหมาย/ประชุมใหม่ พร้อมแจ้งเตือน LINE (มีปุ่มลิงก์)
app.post('/api/meetings', async (req, res) => {
  try {
    const { title, startDateTime, endDateTime, location, attendees, agenda, notes } = req.body;
    const db = readDb();

    const newMeeting = {
      id: 'mtg-' + Date.now(),
      title: title || 'นัดหมาย/ประชุม',
      startDateTime: startDateTime || '',
      endDateTime: endDateTime || '',
      location: location || '',
      attendees: attendees || '',
      agenda: agenda || '',
      notes: notes || '',
      status: 'upcoming', // upcoming, done, cancelled
      notifiedBefore: false, // แจ้งเตือนล่วงหน้าแล้วหรือยัง
      createdAt: new Date().toISOString(),
      history: [
        { date: new Date().toLocaleString('th-TH'), action: 'สร้างนัดหมาย/ประชุม' }
      ]
    };

    db.meetings.push(newMeeting);
    writeDb(db);

    // ส่งแจ้งเตือน LINE พร้อมปุ่มลิงก์กดเปิด
    const { lineChannelToken, lineUserId } = db.settings;
    if (lineChannelToken && lineUserId) {
      const fmtDate = newMeeting.startDateTime
        ? new Date(newMeeting.startDateTime).toLocaleString('th-TH', { dateStyle: 'long', timeStyle: 'short' })
        : 'ไม่ระบุเวลา';
      const message = `📅 นัดหมาย/ประชุมใหม่!\n📝 เรื่อง: ${newMeeting.title}\n🕐 เวลา: ${fmtDate}\n📍 สถานที่: ${newMeeting.location || '-'}\n👥 ผู้เข้าร่วม: ${newMeeting.attendees || '-'}\n📋 วาระ: ${newMeeting.agenda || '-'}`;

      // สร้างลิงก์กลับเข้าระบบ (กดเปิดดูรายละเอียดได้ใน LINE)
      const baseUrl = getBaseUrl(req);
      const linkUrl = `${baseUrl}/#calendar`;

      await sendLineMessage(lineChannelToken, lineUserId, message, null, {
        title: `📅 ${newMeeting.title}`,
        linkLabel: '📋 เปิดดูปฏิทินงาน',
        linkUrl: linkUrl
      });
    }

    res.status(201).json({ success: true, meeting: newMeeting });
  } catch (error) {
    console.error('Create meeting error:', error);
    res.status(500).json({ success: false, error: 'ไม่สามารถบันทึกนัดหมายได้' });
  }
});

// 9. อัปเดตสถานะนัดหมาย (เสร็จสิ้น/ยกเลิก)
app.put('/api/meetings/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { status, notes } = req.body;
    const db = readDb();
    const idx = db.meetings.findIndex(m => m.id === id);
    if (idx === -1) {
      return res.status(404).json({ success: false, error: 'ไม่พบนัดหมายที่ระบุ' });
    }
    const m = db.meetings[idx];
    const prevStatus = m.status;
    if (status) m.status = status;
    if (notes !== undefined) m.notes = notes;
    const statusText = status === 'done' ? 'เสร็จสิ้น' : status === 'cancelled' ? 'ยกเลิก' : 'กำลังจะถึง';
    m.history.push({
      date: new Date().toLocaleString('th-TH'),
      action: `อัปเดตสถานะเป็น: ${statusText}${notes ? ` (หมายเหตุ: ${notes})` : ''}`
    });
    writeDb(db);

    // ส่งแจ้งเตือนเมื่อสถานะเปลี่ยน
    const { lineChannelToken, lineUserId } = db.settings;
    if (lineChannelToken && lineUserId && prevStatus !== status) {
      let icon = '🔄';
      if (status === 'done') icon = '✅';
      if (status === 'cancelled') icon = '❌';
      const message = `${icon} อัปเดตนัดหมาย!\n📝 เรื่อง: ${m.title}\n📈 สถานะ: ${statusText}\n💬 หมายเหตุ: ${notes || '-'}`;
      await sendLineMessage(lineChannelToken, lineUserId, message);
    }

    res.json({ success: true, meeting: m });
  } catch (error) {
    console.error('Update meeting error:', error);
    res.status(500).json({ success: false, error: 'ไม่สามารถอัปเดตนัดหมายได้' });
  }
});

// 10. ลบนัดหมาย
app.delete('/api/meetings/:id', (req, res) => {
  try {
    const { id } = req.params;
    const db = readDb();
    const idx = db.meetings.findIndex(m => m.id === id);
    if (idx === -1) {
      return res.status(404).json({ success: false, error: 'ไม่พบนัดหมายที่ระบุ' });
    }
    db.meetings.splice(idx, 1);
    writeDb(db);
    res.json({ success: true });
  } catch (error) {
    console.error('Delete meeting error:', error);
    res.status(500).json({ success: false, error: 'ไม่สามารถลบนัดหมายได้' });
  }
});

// หน้าหลัก (Fallback ไปที่ index.html สำหรับ SPA)
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// จัดการ Error จาก Multer (ประเภทไฟล์ไม่รองรับ / ไฟล์ใหญ่เกินขนาด)
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ success: false, error: 'ขนาดไฟล์ใหญ่เกินกำหนด (สูงสุด 50 MB)' });
    }
    return res.status(400).json({ success: false, error: `เกิดข้อผิดพลาดในการอัปโหลด: ${err.message}` });
  }
  if (err) {
    return res.status(400).json({ success: false, error: err.message || 'เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ' });
  }
  next();
});

app.listen(PORT, () => {
  console.log(`Server is running at http://localhost:${PORT}`);

  // เริ่มระบบแจ้งเตือนนัดประชุมล่วงหน้าอัตโนมัติ (ตรวจสอบทุก 1 นาที)
  console.log('[Reminder] เริ่มต้นระบบแจ้งเตือนนัดประชุมล่วงหน้า...');
  checkMeetingReminders(); // ตรวจสอบครั้งแรกทันที
  setInterval(checkMeetingReminders, 60 * 1000); // ตรวจสอบทุก 1 นาที
});
