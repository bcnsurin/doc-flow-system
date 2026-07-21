/**
 * CameraManager - ควบคุมการทำงานของกล้องถ่ายรูปและพรีวิวไฟล์อัปโหลด
 * รองรับทั้งรูปภาพและไฟล์ PDF
 */
const CameraManager = {
  stream: null,
  capturedBlob: null,

  // อิลิเมนต์ต่าง ๆ ของระบบกล้อง
  video: null,
  canvas: null,
  imgPreview: null,
  videoWrapper: null,
  photoWrapper: null,

  // อิลิเมนต์พรีวิว PDF
  pdfWrapper: null,
  pdfPreviewName: null,
  pdfPreviewLink: null,

  btnStart: null,
  btnCapture: null,
  btnRetake: null,

  init() {
    this.video = document.getElementById('video-stream');
    this.canvas = document.getElementById('photo-canvas');
    this.imgPreview = document.getElementById('photo-img-preview');
    this.videoWrapper = document.getElementById('video-preview-wrapper');
    this.photoWrapper = document.getElementById('photo-preview-wrapper');

    // อิลิเมนต์พรีวิว PDF
    this.pdfWrapper = document.getElementById('pdf-preview-wrapper');
    this.pdfPreviewName = document.getElementById('pdf-preview-name');
    this.pdfPreviewLink = document.getElementById('pdf-preview-link');

    this.btnStart = document.getElementById('btn-start-camera');
    this.btnCapture = document.getElementById('btn-capture');
    this.btnRetake = document.getElementById('btn-retake');

    // ผูก Event Listeners สำหรับปุ่มควบคุมกล้อง
    this.btnStart.addEventListener('click', () => this.startCamera());
    this.btnCapture.addEventListener('click', () => this.capture());
    this.btnRetake.addEventListener('click', () => this.retake());

    // ตั้งค่าตัวเลือกอัปโหลดไฟล์จากเครื่อง (ถ้าใช้ไฟล์จะล้างภาพถ่าย)
    const fileInput = document.getElementById('file-upload-input');
    const fileNameDisplay = document.getElementById('selected-file-name');

    fileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) {
        const file = e.target.files[0];
        fileNameDisplay.textContent = file.name;
        this.capturedBlob = file; // ใช้ไฟล์ที่อัปโหลดแทน

        // แยกการพรีวิวตามประเภทไฟล์
        if (file.type === 'application/pdf') {
          this.showPdfPreview(file);
        } else {
          this.showImagePreview(file);
        }

        // ปิดกล้องถ้าเปิดอยู่
        this.stopCamera();

        // ส่งไฟล์ไปให้ AI สกัดข้อมูล
        this.extractDocumentData(file);
      }
    });
  },

  async extractDocumentData(file) {
    const loadingEl = document.getElementById('ai-loading');
    if (!loadingEl) return;
    
    loadingEl.style.display = 'block';
    
    try {
      const formData = new FormData();
      formData.append('file', file);
      
      const res = await fetch('/api/extract-doc', {
        method: 'POST',
        body: formData
      });
      const result = await res.json();
      
      if (res.ok && result.success && result.data) {
        const d = result.data;
        if (d.docNo) document.getElementById('docNo').value = d.docNo;
        if (d.title) document.getElementById('title').value = d.title;
        if (d.dateDue) document.getElementById('dateDue').value = d.dateDue;
        if (d.sender) document.getElementById('sender').value = d.sender;
        if (d.details) document.getElementById('details').value = d.details;
        console.log('AI Extraction Success:', d);
      } else {
        console.warn('AI Extraction failed:', result.error);
      }
    } catch (e) {
      console.error('AI Request Error:', e);
    } finally {
      loadingEl.style.display = 'none';
    }
  },

  // แสดงพรีวิวสำหรับไฟล์รูปภาพ
  showImagePreview(file) {
    const reader = new FileReader();
    reader.onload = (event) => {
      this.imgPreview.src = event.target.result;
      this.videoWrapper.classList.add('hidden');
      this.photoWrapper.classList.remove('hidden');
      this.pdfWrapper.classList.add('hidden');
      this.btnStart.classList.remove('hidden');
      this.btnCapture.classList.add('hidden');
      this.btnRetake.classList.add('hidden');
    };
    reader.readAsDataURL(file);
  },

  // แสดงพรีวิวสำหรับไฟล์ PDF
  showPdfPreview(file) {
    this.pdfPreviewName.textContent = file.name;
    const pdfUrl = URL.createObjectURL(file);
    this.pdfPreviewLink.href = pdfUrl;

    this.videoWrapper.classList.add('hidden');
    this.photoWrapper.classList.add('hidden');
    this.pdfWrapper.classList.remove('hidden');
    this.btnStart.classList.remove('hidden');
    this.btnCapture.classList.add('hidden');
    this.btnRetake.classList.add('hidden');
  },

  // เริ่มเปิดกล้อง
  async startCamera() {
    try {
      this.capturedBlob = null;
      document.getElementById('file-upload-input').value = '';
      document.getElementById('selected-file-name').textContent = 'ยังไม่ได้เลือกไฟล์';

      const constraints = {
        video: {
          facingMode: 'environment', // ใช้กล้องหลังถ้าเป็นมือถือ
          width: { ideal: 1024 },
          height: { ideal: 768 }
        },
        audio: false
      };

      this.stream = await navigator.mediaDevices.getUserMedia(constraints);
      this.video.srcObject = this.stream;

      // สลับหน้าจอพรีวิว
      this.videoWrapper.classList.remove('hidden');
      this.photoWrapper.classList.add('hidden');
      this.pdfWrapper.classList.add('hidden');

      // สลับปุ่มควบคุม
      this.btnStart.classList.add('hidden');
      this.btnCapture.classList.remove('hidden');
      this.btnRetake.classList.add('hidden');
    } catch (error) {
      console.error('ไม่สามารถเปิดใช้งานกล้องได้:', error);
      alert('ไม่สามารถเชื่อมต่อกล้องถ่ายรูปได้ กรุณาอัปโหลดไฟล์ผ่านปุ่มเลือกไฟล์ด้านล่างแทน');
    }
  },

  // หยุดการทำงานกล้อง
  stopCamera() {
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
      this.stream = null;
      this.video.srcObject = null;
    }
  },

  // ถ่ายรูป
  capture() {
    if (!this.stream) return;

    const width = this.video.videoWidth;
    const height = this.video.videoHeight;
    this.canvas.width = width;
    this.canvas.height = height;

    const ctx = this.canvas.getContext('2d');
    ctx.drawImage(this.video, 0, 0, width, height);

    // แปลงภาพเป็น DataURL และ Blob เพื่อใช้งานส่ง API
    const dataURL = this.canvas.toDataURL('image/jpeg', 0.92);
    this.imgPreview.src = dataURL;

    this.capturedBlob = this.dataURLtoBlob(dataURL);

    // ปิดกล้องสตรีมสด
    this.stopCamera();

    // ส่งไฟล์ไปให้ AI สกัดข้อมูล
    this.extractDocumentData(this.capturedBlob);

    // สลับหน้าจอแสดงผล
    this.videoWrapper.classList.add('hidden');
    this.photoWrapper.classList.remove('hidden');
    this.pdfWrapper.classList.add('hidden');

    // สลับปุ่มควบคุม
    this.btnCapture.classList.add('hidden');
    this.btnRetake.classList.remove('hidden');
    this.btnStart.classList.remove('hidden');
  },

  // กดถ่ายใหม่
  retake() {
    this.startCamera();
  },

  // ล้างการทำงานและรีเซ็ตทุกฟิลด์กล้อง
  reset() {
    this.stopCamera();
    this.capturedBlob = null;
    this.videoWrapper.classList.remove('hidden');
    this.photoWrapper.classList.add('hidden');
    this.pdfWrapper.classList.add('hidden');
    this.btnStart.classList.remove('hidden');
    this.btnCapture.classList.add('hidden');
    this.btnRetake.classList.add('hidden');
    this.imgPreview.src = '';
    document.getElementById('file-upload-input').value = '';
    document.getElementById('selected-file-name').textContent = 'ยังไม่ได้เลือกไฟล์';
  },

  // ฟังก์ชันย่อยแปลง DataURL เป็น Blob
  dataURLtoBlob(dataurl) {
    let arr = dataurl.split(','),
        mime = arr[0].match(/:(.*?);/)[1],
        bstr = atob(arr[1]),
        n = bstr.length,
        u8arr = new Uint8Array(n);
    while (n--) {
      u8arr[n] = bstr.charCodeAt(n);
    }
    return new Blob([u8arr], { type: mime });
  },

  // ดึงไฟล์รูปปัจจุบัน ไม่ว่าจะมาจากการถ่ายภาพหรืออัปโหลด
  getFile() {
    if (!this.capturedBlob) return null;

    // หากเป็นประเภท Blob แปลงเป็นไฟล์สำหรับส่ง API
    if (this.capturedBlob instanceof Blob && !(this.capturedBlob instanceof File)) {
      return new File([this.capturedBlob], 'captured-document.jpg', { type: 'image/jpeg' });
    }
    return this.capturedBlob; // ถ้าเป็น File (จาก Input) คืนค่าได้เลย
  }
};
