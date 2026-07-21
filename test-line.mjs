// สคริปต์ทดสอบ: เรียก LINE Push Message จำลองแบบ sendLineMessage ใน server.js
import fs from 'fs';

const db = JSON.parse(fs.readFileSync('./data/database.json', 'utf-8'));
const token = db.settings.lineChannelToken;
const userId = db.settings.lineUserId;

console.log('token length:', token ? token.length : 'NONE');
console.log('userId:', userId);

const message = '📄 มีหนังสือเข้าใหม่!\n📝 เรื่อง: ทดสอบแจ้งเตือน (direct test)\n🔢 เลขที่: TEST-DEBUG-001\n📅 รับเมื่อ: 2026-07-16\n⏰ กำหนดส่ง: 2026-07-20\n👤 ผู้ส่ง: ทดสอบระบบ\n💬 สถานะ: รอดำเนินการ';

try {
  const r = await fetch('https://api.line.me/v2/bot/message/push', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
    body: JSON.stringify({ to: userId, messages: [{ type: 'text', text: message }] })
  });
  console.log('LINE status:', r.status);
  const t = await r.text();
  console.log('LINE response:', t);
} catch (e) {
  console.error('ERR:', e.message);
}
