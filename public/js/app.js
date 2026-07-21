/**
 * DocFlow - ตัวจัดการแอปพลิเคชันหลัก (Main Application Controller)
 */
const App = {
  documents: [],
  meetings: [],
  settings: { isConfigured: false, lineChannelToken: '', lineUserId: '', reminderMinutes: 30 },
  currentSelectedDocId: null,
  currentSelectedMeetingId: null,

  async init() {
    console.log('ระบบจัดการเอกสาร DocFlow กำลังเริ่มต้น...');
    
    // ตั้งค่าเวลาของระบบให้เป็นแบบไทย ณ ปัจจุบัน
    this.updateClock();
    setInterval(() => this.updateClock(), 60000); // อัปเดตทุก 1 นาที

    // ตั้งค่าเริ่มต้นกล้องและปฏิทิน
    CameraManager.init();
    CalendarManager.init((docId) => this.openDocumentModal(docId));

    // ผูกหน้าจอเมนู (SPA Routing)
    this.bindNavigation();

    // ดึงข้อมูลการตั้งค่าและเอกสารจาก API หลังบ้าน
    await this.fetchSettings();
    await this.fetchDocuments();
    await this.fetchMeetings();

    // ผูก Event ฟอร์มบันทึกเอกสารเข้า
    document.getElementById('add-document-form').addEventListener('submit', (e) => this.handleSaveDocument(e));
    
    // ผูก Event ฟอร์มสร้างนัดหมาย/ประชุม
    document.getElementById('add-meeting-form').addEventListener('submit', (e) => this.handleSaveMeeting(e));
    
    // ผูก Event ตารางค้นหาและการกรองข้อมูล
    document.getElementById('table-search').addEventListener('input', () => this.renderDocumentTable());
    document.getElementById('table-filter-status').addEventListener('change', () => this.renderDocumentTable());

    // ผูก Event หน้าจอการตั้งค่า Line
    this.bindSettingsForm();

    // ผูก Event ปุ่มและฟอร์มใน Modal อัปเดตงาน
    this.bindModalEvents();
    
    // ตั้งค่าววันที่เริ่มต้นของฟิลด์ฟอร์มในหน้าบันทึกเอกสารเข้า
    const todayStr = new Date().toISOString().split('T')[0];
    document.getElementById('dateReceived').value = todayStr;
    document.getElementById('dateDue').value = todayStr;
  },

  // --- ระบบนำทางหน้าเว็บ (Single Page Routing) ---
  bindNavigation() {
    const navItems = document.querySelectorAll('.nav-item');
    const sections = document.querySelectorAll('.view-section');
    const viewTitle = document.getElementById('view-title');

    navItems.forEach(item => {
      item.addEventListener('click', (e) => {
        e.preventDefault();
        const targetView = item.getAttribute('data-view');
        
        // สลับสถานะ active ที่ปุ่มเมนู
        navItems.forEach(nav => nav.classList.remove('active'));
        item.classList.add('active');

        // สลับหน้าจอแสดงผล
        sections.forEach(sec => sec.classList.remove('active'));
        const targetSection = document.getElementById(`view-${targetView}`);
        if (targetSection) targetSection.classList.add('active');

        // เปลี่ยนหัวข้อด้านบน
        const viewsThai = {
          'dashboard': 'ภาพรวมระบบ (Dashboard)',
          'add-doc': 'รับหนังสือเข้าสู่ระบบ',
          'calendar': 'ปฏิทินงาน & ตารางกำหนดส่ง',
          'meetings': 'นัดหมาย / ประชุม',
          'settings': 'ตั้งค่าการเชื่อมต่อ Line Notify'
        };
        viewTitle.textContent = viewsThai[targetView] || 'ระบบจัดการเอกสาร';

        // ปิดกล้องถ่ายรูปหากย้ายออกจากหน้าบันทึกเอกสาร
        if (targetView !== 'add-doc') {
          CameraManager.reset();
        }

        // จัดการฟังก์ชันรีเฟรชเฉพาะของบางหน้าจอ
        if (targetView === 'dashboard') {
          this.renderDashboard();
        } else if (targetView === 'calendar') {
          CalendarManager.render();
        } else if (targetView === 'meetings') {
          this.renderMeetingsPage();
        }
      });
    });
  },

  // --- อัปเดตข้อมูลนาฬิกาของหน้าเว็บ ---
  updateClock() {
    const timeEl = document.getElementById('system-time');
    if (!timeEl) return;
    
    const days = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
    const now = new Date();
    const dayName = days[now.getDay()];
    const date = now.getDate();
    const thaiYear = now.getFullYear() + 543;
    
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    
    timeEl.innerHTML = `<i class="fa-regular fa-clock"></i> <span>วัน${dayName}ที่ ${date} ${CalendarManager.thaiMonths[now.getMonth()]} ${thaiYear} | ${hours}:${minutes} น.</span>`;
  },

  // --- ระบบแจ้งเตือนแบบ Toast (แทน alert) ---
  toast(message, type = 'info', title = null, duration = 4500) {
    const titles = {
      success: 'สำเร็จ',
      error: 'เกิดข้อผิดพลาด',
      warning: 'คำเตือน',
      info: 'แจ้งเตือน'
    };
    const icons = {
      success: '<i class="fa-solid fa-check"></i>',
      error: '<i class="fa-solid fa-xmark"></i>',
      warning: '<i class="fa-solid fa-triangle-exclamation"></i>',
      info: '<i class="fa-solid fa-circle-info"></i>'
    };

    // สร้าง container ถ้ายังไม่มี
    let container = document.querySelector('.toast-container');
    if (!container) {
      container = document.createElement('div');
      container.className = 'toast-container';
      document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `
      <div class="toast-icon">${icons[type] || icons.info}</div>
      <div class="toast-body">
        <div class="toast-title">${title || titles[type] || 'แจ้งเตือน'}</div>
        <div class="toast-message"></div>
      </div>
      <button class="toast-close" aria-label="ปิด">&times;</button>
      <div class="toast-progress" style="animation-duration:${duration}ms"></div>
    `;
    // ใส่ข้อความแบบ textContent เพื่อความปลอดภัย (ป้องกัน XSS)
    toast.querySelector('.toast-message').textContent = message;

    container.appendChild(toast);
    // trigger animation เข้า
    requestAnimationFrame(() => toast.classList.add('show'));

    const removeToast = () => {
      toast.classList.remove('show');
      toast.classList.add('hide');
      setTimeout(() => toast.remove(), 350);
    };

    toast.querySelector('.toast-close').addEventListener('click', removeToast);
    setTimeout(removeToast, duration);
  },

  // --- ดึงข้อมูล API เอกสาร ---
  async fetchDocuments() {
    try {
      const response = await fetch('/api/documents');
      if (response.ok) {
        this.documents = await response.json();
        this.renderDashboard();
        CalendarManager.setDocuments(this.documents);
      }
    } catch (error) {
      console.error('ไม่สามารถเรียกข้อมูลเอกสารได้:', error);
    }
  },

  // --- ดึงข้อมูล API นัดหมาย/ประชุม ---
  async fetchMeetings() {
    try {
      const response = await fetch('/api/meetings');
      if (response.ok) {
        this.meetings = await response.json();
        this.renderUpcomingMeetings();
        this.renderMeetingsPage();
      }
    } catch (error) {
      console.error('ไม่สามารถเรียกข้อมูลนัดหมายได้:', error);
    }
  },

  // --- ดึงข้อมูล API การตั้งค่าระบบ ---
  async fetchSettings() {
    try {
      const response = await fetch('/api/settings');
      if (response.ok) {
        this.settings = await response.json();
        this.updateSettingsUI();
      }
    } catch (error) {
      console.error('ไม่สามารถดึงค่าระบบได้:', error);
    }
  },

  // --- แสดงผล Dashboard & สถิติ ---
  renderDashboard() {
    // 1. คำนวณจำนวนสถิติต่าง ๆ
    const total = this.documents.length;
    const pending = this.documents.filter(d => d.status === 'pending').length;
    const progress = this.documents.filter(d => d.status === 'in-progress').length;
    const completed = this.documents.filter(d => d.status === 'completed').length;

    document.getElementById('count-all').textContent = total;
    document.getElementById('count-pending').textContent = pending;
    document.getElementById('count-progress').textContent = progress;
    document.getElementById('count-completed').textContent = completed;

    // นับนัดหมายที่กำลังจะถึง
    const upcomingMeetings = this.meetings.filter(m => m.status === 'upcoming');
    const countMeetingsEl = document.getElementById('count-meetings');
    if (countMeetingsEl) countMeetingsEl.textContent = upcomingMeetings.length;

    // 2. คำนวณเปอร์เซ็นต์ผลการดำเนินงาน
    const percentage = total > 0 ? Math.round((completed / total) * 100) : 0;
    document.getElementById('completion-percentage').textContent = `${percentage}%`;
    document.getElementById('completion-progress-bar').style.width = `${percentage}%`;

    // คำนวณสัดส่วนรายสถานะ
    const pctPending = total > 0 ? Math.round((pending / total) * 100) : 0;
    const pctProgress = total > 0 ? Math.round((progress / total) * 100) : 0;
    const pctCompleted = total > 0 ? Math.round((completed / total) * 100) : 0;

    document.getElementById('pct-pending').textContent = pctPending;
    document.getElementById('pct-progress').textContent = pctProgress;
    document.getElementById('pct-completed').textContent = pctCompleted;

    // 3. กรองและเรนเดอร์งานเร่งด่วน & ค้างส่ง
    this.renderUrgentPanel();

    // 4. เรนเดอร์นัดหมายที่ใกล้จะถึงบน Dashboard
    this.renderUpcomingMeetings();

    // 5. เรนเดอร์ตารางทะเบียนหลัก
    this.renderDocumentTable();
  },

  // เรนเดอร์แผงรายงานเอกสารด่วนและค้างส่ง (Supervisor Monitor Panel)
  renderUrgentPanel() {
    const listContainer = document.getElementById('urgent-list');
    const badgeCount = document.getElementById('count-urgent-alert');
    if (!listContainer) return;

    listContainer.innerHTML = '';
    const todayStr = new Date().toISOString().split('T')[0];

    // เงื่อนไข: สถานะไม่เสร็จสิ้น และ (มีความด่วนเป็น "ด่วนที่สุด" หรือ "ด่วน" หรือเลยกำหนดส่ง)
    const urgentDocs = this.documents.filter(doc => {
      if (doc.status === 'completed') return false;
      const isUrgent = doc.urgency === 'ด่วนที่สุด' || doc.urgency === 'ด่วน';
      const isOverdue = doc.dateDue && doc.dateDue < todayStr;
      return isUrgent || isOverdue;
    });

    badgeCount.textContent = `${urgentDocs.length} งาน`;
    if (urgentDocs.length === 0) {
      listContainer.innerHTML = '<div class="empty-state">ไม่มีเอกสารเร่งด่วนหรือค้างส่งในขณะนี้</div>';
      badgeCount.className = 'badge badge-primary';
      return;
    }

    badgeCount.className = 'badge badge-danger';

    urgentDocs.forEach(doc => {
      const item = document.createElement('div');
      item.className = 'urgent-item';
      
      const isOverdue = doc.dateDue && doc.dateDue < todayStr;
      if (isOverdue) {
        item.style.borderLeftColor = 'var(--color-danger)';
      } else if (doc.urgency === 'ด่วนที่สุด') {
        item.style.borderLeftColor = 'var(--color-danger)';
      } else {
        item.style.borderLeftColor = 'var(--color-warning)';
      }

      // หาวันที่ครบกำหนดแบบไทย
      const dueText = doc.dateDue ? this.formatThaiDate(doc.dateDue) : 'ไม่ระบุ';
      const overdueText = isOverdue ? ' <span class="text-danger" style="font-weight:700;">(เลยกำหนดส่ง!)</span>' : '';

      item.innerHTML = `
        <div>
          <div class="urgent-title">${doc.title}</div>
          <div class="urgent-meta">
            <span>เลขที่: ${doc.docNo}</span> | 
            <span>ความเร่งด่วน: <span style="font-weight:600;">${doc.urgency}</span></span>
          </div>
        </div>
        <div class="urgent-meta" style="text-align: right;">
          <span>กำหนดส่ง: ${dueText}${overdueText}</span><br>
          <span>ผู้ส่ง: ${doc.sender}</span>
        </div>
      `;

      item.addEventListener('click', () => this.openDocumentModal(doc.id));
      listContainer.appendChild(item);
    });
  },

  // เรนเดอร์ตารางทะเบียนเอกสาร
  renderDocumentTable() {
    const tbody = document.getElementById('document-table-body');
    if (!tbody) return;
    tbody.innerHTML = '';

    const searchQuery = document.getElementById('table-search').value.toLowerCase().trim();
    const filterStatus = document.getElementById('table-filter-status').value;

    const filtered = this.documents.filter(doc => {
      // ตัวกรองสถานะ
      if (filterStatus !== 'all' && doc.status !== filterStatus) return false;

      // ตัวค้นหาข้อมูล
      if (searchQuery) {
        const matchesDocNo = doc.docNo.toLowerCase().includes(searchQuery);
        const matchesTitle = doc.title.toLowerCase().includes(searchQuery);
        const matchesSender = doc.sender.toLowerCase().includes(searchQuery);
        const matchesDetails = doc.details.toLowerCase().includes(searchQuery);
        return matchesDocNo || matchesTitle || matchesSender || matchesDetails;
      }

      return true;
    });

    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" class="empty-state">ไม่พบเอกสารตามเงื่อนไขที่เลือก</td></tr>`;
      return;
    }

    filtered.forEach(doc => {
      const tr = document.createElement('tr');
      
      // บ่งบอกสีของสถานะความเร่งด่วน
      let urgencyBadge = `<span class="badge">${doc.urgency}</span>`;
      if (doc.urgency === 'ด่วนที่สุด') {
        urgencyBadge = `<span class="badge badge-danger">🚨 ด่วนที่สุด</span>`;
      } else if (doc.urgency === 'ด่วน') {
        urgencyBadge = `<span class="badge badge-warning">⚠️ ด่วน</span>`;
      } else {
        urgencyBadge = `<span class="badge badge-primary">ปกติ</span>`;
      }

      // แสดงสัญลักษณ์สถานะงาน
      let statusBadge = '';
      if (doc.status === 'completed') {
        statusBadge = `<span class="badge badge-success"><i class="fa-solid fa-check-double"></i> เสร็จสิ้น</span>`;
      } else if (doc.status === 'in-progress') {
        statusBadge = `<span class="badge badge-warning"><i class="fa-solid fa-spinner fa-spin-pulse"></i> กำลังทำ</span>`;
      } else {
        statusBadge = `<span class="badge badge-danger"><i class="fa-solid fa-hourglass-start"></i> รอดำเนินการ</span>`;
      }

      tr.innerHTML = `
        <td style="font-weight:600;">${doc.docNo}</td>
        <td>${doc.title}</td>
        <td>${doc.sender}</td>
        <td>${this.formatThaiDate(doc.dateReceived)}</td>
        <td style="font-weight:600;">${this.formatThaiDate(doc.dateDue)}</td>
        <td>${urgencyBadge}</td>
        <td>${statusBadge}</td>
        <td>
          <button class="btn btn-secondary btn-sm btn-view-detail" data-id="${doc.id}">
            <i class="fa-solid fa-magnifying-glass-plus"></i> ตรวจสอบ
          </button>
        </td>
      `;

      // กดเปิด Modal ได้จากทั่งทั้งแถว
      tr.addEventListener('click', (e) => {
        // หากคลิกที่ปุ่มตรวจสอบก็ไม่ให้ซ้ำซ้อน
        this.openDocumentModal(doc.id);
      });

      tbody.appendChild(tr);
    });
  },

  // --- หน้าฟอร์มบันทึกเอกสารเข้า (Add Document Handler) ---
  async handleSaveDocument(e) {
    e.preventDefault();
    const form = e.target;
    const btnSave = document.getElementById('btn-save-doc');
    const originalText = btnSave.innerHTML;

    btnSave.disabled = true;
    btnSave.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> กำลังบันทึกและส่ง Line...';

    try {
      const formData = new FormData(form);
      
      // ตรวจสอบรูปภาพเอกสารจากการถ่ายรูปหรือการอัปโหลดไฟล์
      const photoFile = CameraManager.getFile();
      if (photoFile) {
        formData.append('photo', photoFile);
      }

      const response = await fetch('/api/documents', {
        method: 'POST',
        body: formData
      });

      const result = await response.json();
      if (response.ok && result.success) {
        alert('บันทึกหนังสือเข้าสู่ระบบ และแจ้งเตือนไปยังแชทไลน์เรียบร้อยแล้ว!');
        form.reset();
        CameraManager.reset();
        
        // อัปเดตวันที่เป็นวันนี้อีกครั้ง
        const todayStr = new Date().toISOString().split('T')[0];
        document.getElementById('dateReceived').value = todayStr;
        document.getElementById('dateDue').value = todayStr;

        // ดึงเอกสารใหม่ และลิงก์ไปยังหน้าภาพรวม
        await this.fetchDocuments();
        document.querySelector('.nav-item[data-view="dashboard"]').click();
      } else {
        alert(`เกิดข้อผิดพลาด: ${result.error || 'ไม่สามารถบันทึกได้'}`);
      }
    } catch (error) {
      console.error('Error saving document:', error);
      alert('ไม่สามารถส่งคำขอไปยังเซิร์ฟเวอร์ได้');
    } finally {
      btnSave.disabled = false;
      btnSave.innerHTML = originalText;
    }
  },


  // --- หน้าตั้งค่าระบบ (Settings Handler) ---
  bindSettingsForm() {
    const tokenInput = document.getElementById('settings-line-token');
    const userIdInput = document.getElementById('settings-line-userid');
    const reminderInput = document.getElementById('settings-reminder-minutes');
    const btnSave = document.getElementById('btn-save-settings');
    const btnTest = document.getElementById('btn-test-line');
    const btnTestReminder = document.getElementById('btn-test-reminder');
    const btnToggleVis = document.getElementById('btn-toggle-token-visibility');
    const statusLabel = document.getElementById('token-status-label');

    // ซ่อน/แสดง Token
    btnToggleVis.addEventListener('click', () => {
      const isPassword = tokenInput.type === 'password';
      tokenInput.type = isPassword ? 'text' : 'password';
      btnToggleVis.innerHTML = isPassword ? '<i class="fa-regular fa-eye-slash"></i>' : '<i class="fa-regular fa-eye"></i>';
    });

    // กดปุ่มบันทึก
    btnSave.addEventListener('click', async () => {
      const token = tokenInput.value.trim();
      const userId = userIdInput ? userIdInput.value.trim() : '';
      const reminderMins = reminderInput ? parseInt(reminderInput.value, 10) || 30 : 30;
      btnSave.disabled = true;
      btnSave.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> กำลังบันทึก...';

      try {
        const response = await fetch('/api/settings', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lineChannelToken: token, lineUserId: userId, reminderMinutes: reminderMins })
        });
        
        const result = await response.json();
        if (response.ok && result.success) {
          alert('บันทึกการตั้งค่า LINE และเวลาแจ้งเตือนเรียบร้อยแล้ว!');
          await this.fetchSettings();
        } else {
          alert('ไม่สามารถบันทึกข้อมูลตั้งค่าได้');
        }
      } catch (error) {
        console.error('Error saving settings:', error);
        alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
      } finally {
        btnSave.disabled = false;
        btnSave.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> บันทึกการตั้งค่า';
      }
    });

    // กดปุ่มทดสอบ LINE
    btnTest.addEventListener('click', async () => {
      const token = tokenInput.value.trim();
      const userId = userIdInput ? userIdInput.value.trim() : '';
      if (!token || !userId) {
        alert('กรุณาเติม Channel Access Token และ User ID / Group ID ให้ครบถ้วนก่อน');
        return;
      }

      btnTest.disabled = true;
      btnTest.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> กำลังส่งข้อความทดสอบ...';

      try {
        const response = await fetch('/api/settings/test', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lineChannelToken: token, lineUserId: userId })
        });
        
        const result = await response.json();
        if (response.ok && result.success) {
          alert('ส่งการแจ้งเตือนทดสอบเข้า LINE สำเร็จ! กรุณาตรวจสอบโทรศัพท์ของคุณ');
        } else {
          alert(`การทดสอบล้มเหลว: ${result.error || 'กรุณาตรวจสอบความถูกต้องของ Token และ User ID'}`);
        }
      } catch (error) {
        console.error('Error testing LINE:', error);
        alert('ไม่สามารถส่งคำขอทดสอบไปยังเซิร์ฟเวอร์ได้');
      } finally {
        btnTest.disabled = false;
        btnTest.innerHTML = '<i class="fa-brands fa-line"></i> ทดสอบส่งข้อความเข้า LINE';
      }
    });

    // กดปุ่มทดสอบแจ้งเตือนนัดประชุมล่วงหน้า
    if (btnTestReminder) {
      btnTestReminder.addEventListener('click', async () => {
        const token = tokenInput.value.trim();
        const userId = userIdInput ? userIdInput.value.trim() : '';
        const reminderMins = reminderInput ? parseInt(reminderInput.value, 10) || 30 : 30;
        if (!token || !userId) {
          alert('กรุณาเติม Channel Access Token และ User ID / Group ID ให้ครบถ้วนก่อน');
          return;
        }

        btnTestReminder.disabled = true;
        btnTestReminder.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> กำลังส่ง...';

        try {
          const response = await fetch('/api/settings/test-reminder', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ lineChannelToken: token, lineUserId: userId, reminderMinutes: reminderMins })
          });
          
          const result = await response.json();
          if (response.ok && result.success) {
            alert(`ส่งการแจ้งเตือนนัดประชุมทดสอบ (ก่อน ${reminderMins} นาที) เข้า LINE สำเร็จ! กรุณาตรวจสอบโทรศัพท์`);
          } else {
            alert(`การทดสอบล้มเหลว: ${result.error || 'ไม่สามารถส่งได้'}`);
          }
        } catch (error) {
          console.error('Error testing reminder:', error);
          alert('ไม่สามารถส่งคำขอทดสอบไปยังเซิร์ฟเวอร์ได้');
        } finally {
          btnTestReminder.disabled = false;
          btnTestReminder.innerHTML = '<i class="fa-solid fa-bell"></i> ทดสอบแจ้งเตือนนัด';
        }
      });
    }
  },

  // อัปเดต UI หน้าการตั้งค่าตามสถานะที่มี
  updateSettingsUI() {
    const tokenInput = document.getElementById('settings-line-token');
    const userIdInput = document.getElementById('settings-line-userid');
    const reminderInput = document.getElementById('settings-reminder-minutes');
    const btnTest = document.getElementById('btn-test-line');
    const btnTestReminder = document.getElementById('btn-test-reminder');
    const statusLabel = document.getElementById('token-status-label');

    if (this.settings.isConfigured) {
      tokenInput.value = this.settings.lineChannelToken;
      if (userIdInput) userIdInput.value = this.settings.lineUserId;
      if (reminderInput) reminderInput.value = this.settings.reminderMinutes || 30;
      statusLabel.textContent = 'สถานะ: 🟢 เชื่อมต่อ LINE Bot เรียบร้อย พร้อมแจ้งเตือน';
      statusLabel.style.color = 'var(--color-success)';
      btnTest.removeAttribute('disabled');
      if (btnTestReminder) btnTestReminder.removeAttribute('disabled');
    } else {
      tokenInput.value = '';
      if (userIdInput) userIdInput.value = '';
      if (reminderInput) reminderInput.value = this.settings.reminderMinutes || 30;
      statusLabel.textContent = 'สถานะ: 🔴 ยังไม่ได้ตั้งค่า LINE Bot';
      statusLabel.style.color = 'var(--color-danger)';
      btnTest.setAttribute('disabled', 'true');
      if (btnTestReminder) btnTestReminder.setAttribute('disabled', 'true');
    }
  },

  // --- ระบบเปิดตรวจดูและแก้ไขในกล่องรายละเอียด (Modal Dialog Handler) ---
  openDocumentModal(docId) {
    const doc = this.documents.find(d => d.id === docId);
    if (!doc) return;

    this.currentSelectedDocId = docId;

    // เติมข้อมูลลงฟิลด์ใน Modal
    document.getElementById('modal-docNo').textContent = doc.docNo;
    document.getElementById('modal-dateReceived').textContent = this.formatThaiDate(doc.dateReceived);
    document.getElementById('modal-dateDue').textContent = doc.dateDue ? this.formatThaiDate(doc.dateDue) : 'ไม่ระบุ';
    document.getElementById('modal-sender').textContent = doc.sender;
    document.getElementById('modal-details').textContent = doc.details || 'ไม่มีรายละเอียดเพิ่มเติม';
    document.getElementById('modal-status-select').value = doc.status;
    document.getElementById('modal-notes-input').value = doc.notes || '';

    // แสดงค่าความเร่งด่วนใน Modal
    const urgencyEl = document.getElementById('modal-urgency');
    if (doc.urgency === 'ด่วนที่สุด') {
      urgencyEl.innerHTML = '<span class="badge badge-danger">🚨 ด่วนที่สุด</span>';
    } else if (doc.urgency === 'ด่วน') {
      urgencyEl.innerHTML = '<span class="badge badge-warning">⚠️ ด่วน</span>';
    } else {
      urgencyEl.innerHTML = '<span class="badge badge-primary">ปกติ</span>';
    }

    // แสดงรูปภาพ / ไฟล์ PDF เอกสารประกอบ
    const imgEl = document.getElementById('modal-doc-image');
    const pdfEl = document.getElementById('modal-doc-pdf');
    const placeholderEl = document.getElementById('modal-image-placeholder');
    const attachmentLabel = document.getElementById('modal-attachment-label');
    const downloadLink = document.getElementById('modal-download-link');

    // รีเซ็ตการแสดงผลทั้งหมดก่อน
    imgEl.classList.add('hidden');
    pdfEl.classList.add('hidden');
    placeholderEl.classList.add('hidden');
    downloadLink.classList.add('hidden');
    imgEl.src = '';
    pdfEl.src = '';

    if (doc.photoPath) {
      // กรณีเป็นไฟล์ PDF
      if (doc.fileType === 'pdf') {
        attachmentLabel.textContent = 'ไฟล์ PDF แนบเอกสารเข้า';
        pdfEl.src = doc.photoPath;
        pdfEl.classList.remove('hidden');
      } else {
        // กรณีเป็นรูปภาพ
        attachmentLabel.textContent = 'ภาพถ่ายประกอบเอกสารเข้า';
        imgEl.src = doc.photoPath;
        imgEl.classList.remove('hidden');
      }
      // แสดงปุ่มดาวน์โหลด
      downloadLink.href = doc.photoPath;
      if (doc.originalFileName) {
        downloadLink.download = doc.originalFileName;
      }
      downloadLink.classList.remove('hidden');
    } else {
      attachmentLabel.textContent = 'ไฟล์แนบเอกสารเข้า';
      placeholderEl.classList.remove('hidden');
    }

    // เรนเดอร์ไทม์ไลน์การเปลี่ยนแปลง
    this.renderTimeline(doc.history);

    // สั่งเปิดแสดงผล Modal
    document.getElementById('doc-modal').classList.add('open');
  },

  // แสดงผลลำดับประวัติการทำงานในช่องประวัติ Modal
  renderTimeline(history) {
    const container = document.getElementById('modal-history-timeline');
    if (!container) return;
    container.innerHTML = '';

    if (!history || history.length === 0) {
      container.innerHTML = '<div style="color: var(--text-muted); font-size:12px;">ไม่มีประวัติย้อนหลัง</div>';
      return;
    }

    // แสดงประวัติจากหลังไปหน้า (ล่าสุดอยู่บน)
    const reversed = [...history].reverse();

    reversed.forEach(event => {
      const el = document.createElement('div');
      el.className = 'timeline-event';
      el.innerHTML = `
        <span class="timeline-time">${event.date}</span><br>
        <span class="timeline-desc">${event.action}</span>
      `;
      container.appendChild(el);
    });
  },

  // ผูก Event ปุ่มกดและการสั่งเซฟข้อมูลใน Modal
  bindModalEvents() {
    const modal = document.getElementById('doc-modal');
    const btnClose = document.getElementById('btn-close-modal');

    // ปิด Modal
    const closeModal = () => {
      modal.classList.remove('open');
      this.currentSelectedDocId = null;
    };

    btnClose.addEventListener('click', closeModal);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal(); // กดพื้นที่ข้างนอก Modal เพื่อปิดได้
    });

    // ปุ่มกดบันทึกความคืบหน้างานและอัปเดตลงไลน์
    document.getElementById('btn-save-modal-status').addEventListener('click', async () => {
      if (!this.currentSelectedDocId) return;

      const selectStatus = document.getElementById('modal-status-select').value;
      const inputNotes = document.getElementById('modal-notes-input').value.trim();

      const btnSave = document.getElementById('btn-save-modal-status');
      const originalText = btnSave.innerHTML;
      btnSave.disabled = true;
      btnSave.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> กำลังดำเนินการ...';

      try {
        const response = await fetch(`/api/documents/${this.currentSelectedDocId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: selectStatus, notes: inputNotes })
        });

        const result = await response.json();
        if (response.ok && result.success) {
          alert('บันทึกการอัปเดตและแจ้งเตือน Line เรียบร้อยแล้ว!');
          closeModal();
          await this.fetchDocuments(); // รีโหลดข้อมูลตารางปฏิทิน
        } else {
          alert('ไม่สามารถอัปเดตสถานะงานได้');
        }
      } catch (error) {
        console.error('Error updating status in modal:', error);
        alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
      } finally {
        btnSave.disabled = false;
        btnSave.innerHTML = originalText;
      }
    });

    // ลบเอกสาร
    document.getElementById('btn-delete-doc').addEventListener('click', async () => {
      if (!this.currentSelectedDocId) return;

      if (!confirm('คุณแน่ใจหรือไม่ว่าต้องการลบข้อมูลนี้? การกระทำนี้ไม่สามารถย้อนกลับได้')) {
        return;
      }

      const btnDelete = document.getElementById('btn-delete-doc');
      const originalText = btnDelete.innerHTML;
      btnDelete.disabled = true;
      btnDelete.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> กำลังลบ...';

      try {
        const response = await fetch(`/api/documents/${this.currentSelectedDocId}`, {
          method: 'DELETE'
        });

        const result = await response.json();
        if (response.ok && result.success) {
          alert('ลบข้อมูลสำเร็จ!');
          closeModal();
          await this.fetchDocuments(); // โหลดข้อมูลใหม่
        } else {
          alert(`เกิดข้อผิดพลาด: ${result.error}`);
        }
      } catch (error) {
        console.error('Error deleting document:', error);
        alert('ไม่สามารถลบข้อมูลได้');
      } finally {
        btnDelete.disabled = false;
        btnDelete.innerHTML = originalText;
      }
    });
  },

  // ====== ระบบนัดหมาย/ประชุม (Meetings) ======

  // เรนเดอร์นัดหมายที่กำลังจะถึงบน Dashboard
  renderUpcomingMeetings() {
    const container = document.getElementById('upcoming-meetings-list');
    const badge = document.getElementById('count-upcoming-meetings');
    if (!container) return;
    container.innerHTML = '';

    const now = new Date();
    const upcoming = this.meetings
      .filter(m => m.status === 'upcoming' && new Date(m.startDateTime) >= now)
      .sort((a, b) => new Date(a.startDateTime) - new Date(b.startDateTime))
      .slice(0, 5); // แสดง 5 รายการล่าสุด

    const allUpcoming = this.meetings.filter(m => m.status === 'upcoming').length;
    badge.textContent = `${allUpcoming} นัด`;
    badge.className = allUpcoming > 0 ? 'badge badge-warning' : 'badge badge-primary';

    if (upcoming.length === 0) {
      container.innerHTML = '<div class="empty-state">ไม่มีนัดหมายที่กำลังจะถึง</div>';
      return;
    }

    upcoming.forEach(m => {
      const item = document.createElement('div');
      item.className = 'upcoming-meeting-item';

      const startDate = new Date(m.startDateTime);
      const fmtDate = startDate.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
      const fmtTime = startDate.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });

      item.innerHTML = `
        <div class="meeting-item-datetime">
          <i class="fa-regular fa-calendar"></i>
          <span>${fmtDate}</span>
          <i class="fa-regular fa-clock" style="margin-left: 10px;"></i>
          <span>${fmtTime} น.</span>
        </div>
        <div class="meeting-item-title">${m.title}</div>
        <div class="meeting-item-meta">
          ${m.location ? '<i class="fa-solid fa-location-dot"></i> ' + m.location : ''}
          ${m.attendees ? '<br><i class="fa-solid fa-users"></i> ' + m.attendees : ''}
        </div>
      `;

      container.appendChild(item);
    });
  },

  // เรนเดอร์หน้ารายการนัดหมาย/ประชุมเต็ม
  renderMeetingsPage() {
    const container = document.getElementById('meeting-list');
    const badge = document.getElementById('meetings-count-badge');
    if (!container) return;
    container.innerHTML = '';

    const now = new Date();
    const sorted = [...this.meetings].sort((a, b) => {
      // upcoming ก่อน แล้วเรียงตามวันที่
      if (a.status === 'upcoming' && b.status !== 'upcoming') return -1;
      if (b.status === 'upcoming' && a.status !== 'upcoming') return 1;
      return new Date(b.startDateTime) - new Date(a.startDateTime);
    });

    const upcomingCount = this.meetings.filter(m => m.status === 'upcoming').length;
    badge.textContent = `${upcomingCount} นัด`;

    if (sorted.length === 0) {
      container.innerHTML = '<div class="empty-state">ยังไม่มีนัดหมายในระบบ</div>';
      return;
    }

    sorted.forEach(m => {
      const item = document.createElement('div');
      item.className = 'meeting-card-item';

      const startDate = new Date(m.startDateTime);
      const fmtDate = startDate.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' });
      const fmtTime = startDate.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
      const isPast = new Date(m.startDateTime) < now;

      let statusBadge = '';
      if (m.status === 'done') {
        statusBadge = '<span class="badge badge-success"><i class="fa-solid fa-check"></i> เสร็จสิ้น</span>';
      } else if (m.status === 'cancelled') {
        statusBadge = '<span class="badge badge-danger"><i class="fa-solid fa-xmark"></i> ยกเลิก</span>';
      } else if (isPast) {
        statusBadge = '<span class="badge badge-danger">⏰ เลยเวลา</span>';
      } else {
        statusBadge = '<span class="badge badge-warning"><i class="fa-solid fa-clock"></i> กำลังจะถึง</span>';
      }

      item.innerHTML = `
        <div class="meeting-card-header">
          <div class="meeting-card-title">${m.title}</div>
          ${statusBadge}
        </div>
        <div class="meeting-card-body">
          <div><i class="fa-regular fa-calendar"></i> ${fmtDate} &nbsp; <i class="fa-regular fa-clock"></i> ${fmtTime} น.</div>
          ${m.location ? '<div><i class="fa-solid fa-location-dot"></i> ' + m.location + '</div>' : ''}
          ${m.attendees ? '<div><i class="fa-solid fa-users"></i> ' + m.attendees + '</div>' : ''}
          ${m.agenda ? '<div style="margin-top: 6px;"><i class="fa-solid fa-list-check"></i> ' + m.agenda + '</div>' : ''}
        </div>
        <div class="meeting-card-actions">
          ${m.status === 'upcoming' ? `
            <button class="btn btn-success btn-sm btn-meeting-done" data-id="${m.id}"><i class="fa-solid fa-check"></i> เสร็จสิ้น</button>
            <button class="btn btn-danger btn-sm btn-meeting-cancel" data-id="${m.id}"><i class="fa-solid fa-xmark"></i> ยกเลิก</button>
          ` : ''}
          <button class="btn btn-secondary btn-sm btn-meeting-delete" data-id="${m.id}"><i class="fa-solid fa-trash-can"></i> ลบ</button>
        </div>
      `;

      // ผูก Event ปุ่มต่าง ๆ
      const btnDone = item.querySelector('.btn-meeting-done');
      const btnCancel = item.querySelector('.btn-meeting-cancel');
      const btnDelete = item.querySelector('.btn-meeting-delete');

      if (btnDone) btnDone.addEventListener('click', (e) => {
        e.stopPropagation();
        this.updateMeetingStatus(m.id, 'done');
      });
      if (btnCancel) btnCancel.addEventListener('click', (e) => {
        e.stopPropagation();
        this.updateMeetingStatus(m.id, 'cancelled');
      });
      if (btnDelete) btnDelete.addEventListener('click', (e) => {
        e.stopPropagation();
        this.deleteMeeting(m.id);
      });

      container.appendChild(item);
    });
  },

  // บันทึกนัดหมาย/ประชุมใหม่
  async handleSaveMeeting(e) {
    e.preventDefault();
    const form = e.target;
    const btnSave = document.getElementById('btn-save-meeting');
    const originalText = btnSave.innerHTML;

    btnSave.disabled = true;
    btnSave.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> กำลังบันทึกและแจ้งเตือน LINE...';

    try {
      const formData = {
        title: form.title.value.trim(),
        startDateTime: form.startDateTime.value,
        endDateTime: form.endDateTime.value,
        location: form.location.value.trim(),
        attendees: form.attendees.value.trim(),
        agenda: form.agenda.value.trim(),
        notes: form.notes.value.trim()
      };

      const response = await fetch('/api/meetings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData)
      });

      const result = await response.json();
      if (response.ok && result.success) {
        this.toast('บันทึกนัดหมายและแจ้งเตือนเข้า LINE เรียบร้อยแล้ว!', 'success', '📅 บันทึกนัดหมายสำเร็จ');
        form.reset();
        await this.fetchMeetings();
        this.renderDashboard();
      } else {
        this.toast(result.error || 'ไม่สามารถบันทึกได้', 'error');
      }
    } catch (error) {
      console.error('Error saving meeting:', error);
      this.toast('ไม่สามารถส่งคำขอไปยังเซิร์ฟเวอร์ได้', 'error');
    } finally {
      btnSave.disabled = false;
      btnSave.innerHTML = originalText;
    }
  },

  // อัปเดตสถานะนัดหมาย
  async updateMeetingStatus(id, status) {
    try {
      const response = await fetch(`/api/meetings/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status })
      });

      const result = await response.json();
      if (response.ok && result.success) {
        const statusText = status === 'done' ? 'เสร็จสิ้น' : 'ยกเลิก';
        alert(`อัปเดตสถานะนัดหมายเป็น "${statusText}" เรียบร้อยแล้ว`);
        await this.fetchMeetings();
        this.renderDashboard();
      } else {
        alert('ไม่สามารถอัปเดตสถานะได้');
      }
    } catch (error) {
      console.error('Error updating meeting:', error);
      alert('เกิดข้อผิดพลาดในการเชื่อมต่อเซิร์ฟเวอร์');
    }
  },

  // ลบนัดหมาย
  async deleteMeeting(id) {
    if (!confirm('คุณแน่ใจหรือไม่ว่าต้องการลบนัดหมายนี้?')) return;

    try {
      const response = await fetch(`/api/meetings/${id}`, { method: 'DELETE' });
      const result = await response.json();
      if (response.ok && result.success) {
        alert('ลบนัดหมายสำเร็จ!');
        await this.fetchMeetings();
        this.renderDashboard();
      } else {
        alert(`เกิดข้อผิดพลาด: ${result.error}`);
      }
    } catch (error) {
      console.error('Error deleting meeting:', error);
      alert('ไม่สามารถลบนัดหมายได้');
    }
  },

  // --- ฟังก์ชันช่วยเหลือเกี่ยวกับจัดฟอร์แมตวันที่ไทย ---
  formatThaiDate(dateStr) {
    if (!dateStr) return '-';
    
    // คาดหวังรูปแบบ "YYYY-MM-DD" หรือ Date String
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;

    const day = d.getDate();
    const monthIndex = d.getMonth();
    const thaiYear = d.getFullYear() + 543;

    return `${day} ${CalendarManager.thaiMonths[monthIndex]} ${thaiYear}`;
  }
};

// เริ่มต้นระบบเมื่อเว็บโหลดเสร็จสมบูรณ์
window.addEventListener('DOMContentLoaded', () => {
  App.init();
});
