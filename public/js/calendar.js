/**
 * CalendarManager - ควบคุมระบบปฏิทินและการแสดงผลหมุดนัดหมายของเอกสาร
 */
const CalendarManager = {
  currentDate: new Date(),
  documents: [],
  onEventClick: null,

  // อิลิเมนต์ปฏิทิน
  monthYearLabel: null,
  daysContainer: null,
  btnPrev: null,
  btnNext: null,
  btnToday: null,
  
  // ตัวเลือกตัวกรอง
  filterPending: null,
  filterProgress: null,
  filterCompleted: null,

  thaiMonths: [
    'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
    'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'
  ],

  init(onEventClickCallback) {
    this.onEventClick = onEventClickCallback;

    this.monthYearLabel = document.getElementById('calendar-month-year');
    this.daysContainer = document.getElementById('calendar-days');
    this.btnPrev = document.getElementById('btn-prev-month');
    this.btnNext = document.getElementById('btn-next-month');
    this.btnToday = document.getElementById('btn-today');

    this.filterPending = document.getElementById('cal-filter-pending');
    this.filterProgress = document.getElementById('cal-filter-progress');
    this.filterCompleted = document.getElementById('cal-filter-completed');

    // ผูก Event ปุ่มย้ายเดือน
    this.btnPrev.addEventListener('click', () => {
      this.currentDate.setMonth(this.currentDate.getMonth() - 1);
      this.render();
    });

    this.btnNext.addEventListener('click', () => {
      this.currentDate.setMonth(this.currentDate.getMonth() + 1);
      this.render();
    });

    this.btnToday.addEventListener('click', () => {
      this.currentDate = new Date();
      this.render();
    });

    // ผูก Event ตัวกรอง
    const reRender = () => this.render();
    this.filterPending.addEventListener('change', reRender);
    this.filterProgress.addEventListener('change', reRender);
    this.filterCompleted.addEventListener('change', reRender);

    this.render();
  },

  // รับรายการเอกสารใหม่เพื่อนำไปคำนวณปฏิทิน
  setDocuments(docs) {
    this.documents = docs;
    this.render();
  },

  // เรนเดอร์ตารางปฏิทิน
  render() {
    if (!this.daysContainer) return;
    this.daysContainer.innerHTML = '';

    const year = this.currentDate.getFullYear();
    const month = this.currentDate.getMonth();

    // แสดงชื่อเดือนและ ปี พ.ศ. (ค.ศ. + 543)
    this.monthYearLabel.textContent = `${this.thaiMonths[month]} ${year + 543}`;

    // วันแรกของเดือนปัจจุบัน
    const firstDayIndex = new Date(year, month, 1).getDay(); // 0 = อาทิตย์, 1 = จันทร์...
    
    // วันสุดท้ายของเดือนปัจจุบัน
    const lastDay = new Date(year, month + 1, 0).getDate();
    
    // วันสุดท้ายของเดือนที่แล้ว
    const prevLastDay = new Date(year, month, 0).getDate();
    
    // วันสุดท้ายของเดือนปัจจุบันตรงกับวันอะไรในสัปดาห์
    const lastDayIndex = new Date(year, month, lastDay).getDay();
    
    // คำนวณวันเติมหลังจากสิ้นเดือนเพื่อให้เต็ม grid 6 สัปดาห์ (42 วัน)
    const nextDays = 42 - (firstDayIndex + lastDay);

    const today = new Date();

    // 1. เรนเดอร์วันของเดือนก่อนหน้า (จาง ๆ)
    for (let x = firstDayIndex; x > 0; x--) {
      const dayNum = prevLastDay - x + 1;
      const cellDate = new Date(year, month - 1, dayNum);
      const cell = this.createDayCell(dayNum, cellDate, true);
      this.daysContainer.appendChild(cell);
    }

    // 2. เรนเดอร์วันของเดือนปัจจุบัน
    for (let i = 1; i <= lastDay; i++) {
      const cellDate = new Date(year, month, i);
      const isToday = i === today.getDate() && month === today.getMonth() && year === today.getFullYear();
      const cell = this.createDayCell(i, cellDate, false, isToday);
      this.daysContainer.appendChild(cell);
    }

    // 3. เรนเดอร์วันของเดือนถัดไป (จาง ๆ)
    for (let j = 1; j <= nextDays; j++) {
      const cellDate = new Date(year, month + 1, j);
      const cell = this.createDayCell(j, cellDate, true);
      this.daysContainer.appendChild(cell);
    }

    // อัปเดตเมนูกำหนดส่งด้านข้าง (Calendar Sidebar List)
    this.renderSidebarUpcoming(year, month);
  },

  // สร้างอ็อบเจกต์เซลล์วันในปฏิทิน
  createDayCell(dayNum, date, isOtherMonth = false, isToday = false) {
    const cell = document.createElement('div');
    cell.className = 'calendar-day-cell';
    if (isOtherMonth) cell.classList.add('other-month');
    if (isToday) cell.classList.add('today');

    const numSpan = document.createElement('span');
    numSpan.className = 'calendar-day-num';
    numSpan.textContent = dayNum;
    cell.appendChild(numSpan);

    // ค้นหางานที่มีกำหนดส่งในวันนี้
    const formattedDate = this.formatDateString(date);
    const dayDocs = this.documents.filter(doc => doc.dateDue === formattedDate);

    // ตรวจสอบตัวกรองสถานะ
    const showPending = this.filterPending.checked;
    const showProgress = this.filterProgress.checked;
    const showCompleted = this.filterCompleted.checked;

    dayDocs.forEach(doc => {
      if (doc.status === 'pending' && !showPending) return;
      if (doc.status === 'in-progress' && !showProgress) return;
      if (doc.status === 'completed' && !showCompleted) return;

      const eventNode = document.createElement('div');
      eventNode.className = `calendar-event-node event-${doc.status}`;
      eventNode.textContent = doc.title;
      eventNode.title = `[เลขที่ ${doc.docNo}] ${doc.title} (${this.getStatusText(doc.status)})`;
      
      // ดับเบิลคลิกหรือคลิกเพื่อเรียกเปิดดูรายละเอียด
      eventNode.addEventListener('click', (e) => {
        e.stopPropagation(); // ไม่ให้ทริกเกอร์ event อื่นบนเซลล์
        if (this.onEventClick) this.onEventClick(doc.id);
      });

      cell.appendChild(eventNode);
    });

    return cell;
  },

  // อัปเดตแผงแถบข้างสำหรับงานกำหนดส่งใกล้ถึงในเดือนนั้น ๆ
  renderSidebarUpcoming(year, month) {
    const listContainer = document.getElementById('calendar-upcoming-list');
    if (!listContainer) return;
    listContainer.innerHTML = '';

    // ดึงงานที่มีกำหนดส่งภายในช่วงเดือนปัจจุบัน
    const monthDocs = this.documents.filter(doc => {
      if (!doc.dateDue) return false;
      const due = new Date(doc.dateDue);
      return due.getMonth() === month && due.getFullYear() === year;
    });

    // เรียงตามวันกำหนดส่งจากใกล้สุด
    monthDocs.sort((a, b) => new Date(a.dateDue) - new Date(b.dateDue));

    if (monthDocs.length === 0) {
      listContainer.innerHTML = '<div class="empty-state">ไม่มีกำหนดส่งงานในเดือนนี้</div>';
      return;
    }

    monthDocs.forEach(doc => {
      const item = document.createElement('div');
      item.className = 'deadline-item';
      
      const statusIcon = doc.status === 'completed' ? '🟢' : doc.status === 'in-progress' ? '🟡' : '🔴';
      
      // ฟอร์แมตวันที่แบบไทย
      const due = new Date(doc.dateDue);
      const thaiDate = `${due.getDate()} ${this.thaiMonths[due.getMonth()]} ${due.getFullYear() + 543}`;

      item.innerHTML = `
        <span class="deadline-date">${statusIcon} ครบกำหนด: ${thaiDate}</span>
        <strong>${doc.title}</strong>
        <span style="font-size: 11px; display: block; color: var(--text-muted);">เลขที่: ${doc.docNo}</span>
      `;

      item.addEventListener('click', () => {
        if (this.onEventClick) this.onEventClick(doc.id);
      });

      listContainer.appendChild(item);
    });
  },

  // ฟังก์ชันย่อยแปลงวันที่เป็นสตริง format YYYY-MM-DD
  formatDateString(date) {
    const offset = date.getTimezoneOffset();
    const localDate = new Date(date.getTime() - (offset * 60 * 1000));
    return localDate.toISOString().split('T')[0];
  },

  // ฟังก์ชันย่อยแปลงข้อความสถานะภาษาไทย
  getStatusText(status) {
    switch (status) {
      case 'completed': return 'เสร็จสิ้น';
      case 'in-progress': return 'กำลังทำ';
      default: return 'รอดำเนินการ';
    }
  }
};
