/* 🔧 CONFIGURATION */
const API_URL = "http://192.168.254.179:5000/status"; 
const SAVE_EXCEL_URL = "http://192.168.254.179:5000/save_to_excel";
const REFRESH_RATE = 2000;
let SETUP_MODE = false; // 🚩 ตั้งเป็น false เพื่อล็อกตำแหน่งเครื่องจักร
let logCounter = 0; 

/**
 * ฟังก์ชันสำหรับการจัดการลากวาง (Draggable) 
 * จะทำงานเฉพาะเมื่อ SETUP_MODE = true เท่านั้น
 */
function makeDraggable(wrap) {
    wrap.addEventListener('contextmenu', (e) => {
        if (SETUP_MODE) {
            e.preventDefault();
            if (confirm(`Delete ${wrap.id}?`)) wrap.remove();
        }
    });

    wrap.addEventListener('dblclick', (e) => {
        if (SETUP_MODE) {
            e.stopPropagation();
            const newLabel = prompt("New Label:", wrap.querySelector('.label').innerText);
            if (newLabel) wrap.querySelector('.label').innerText = newLabel;
        }
    });

    let isDragging = false;
    wrap.addEventListener('mousedown', (e) => {
        if (e.button !== 0 || !SETUP_MODE) return; 
        
        isDragging = false;
        const rect = document.getElementById('factory').getBoundingClientRect();
        wrap.style.zIndex = 1000;

        const onMouseMove = (ev) => {
            isDragging = true;
            wrap.style.left = `${ev.clientX - rect.left}px`;
            wrap.style.top = `${ev.clientY - rect.top}px`;
        };

        const onMouseUp = () => {
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);
            wrap.style.zIndex = 10;
        };
        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
    });

    wrap.onclick = (e) => { if (isDragging) e.preventDefault(); };
}

/**
 * สร้างปุ่มสำหรับ Copy HTML Code (ใช้ตอนจัดตำแหน่งเครื่องจักรเสร็จแล้ว)
 */
function createExportButton() {
    if (!SETUP_MODE) return; 

    const btn = document.createElement('button');
    btn.innerText = "Copy code";
    btn.style.cssText = "position:fixed; top:20px; right:20px; z-index:9999; padding:12px 20px; background:#28a745; color:white; border:none; cursor:pointer; border-radius:5px; font-weight:bold;";
    document.body.appendChild(btn);

    btn.onclick = () => {
        let html = "";
        document.querySelectorAll(".machine-wrap").forEach(wrap => {
            html += `<div class="machine-wrap" id="${wrap.id}" style="top:${wrap.style.top}; left:${wrap.style.left};">\n`;
            html += `  <div class="machine"></div><div class="label">${wrap.querySelector('.label').innerText}</div>\n</div>\n\n`;
        });
        navigator.clipboard.writeText(html).then(() => alert("Copied!"));
    };
}

/**
 * ฟังก์ชันบันทึกข้อมูลสรุปลง Excel ผ่าน API
 */
async function saveSummaryToExcel(counts) {
    try {
        const res = await fetch(SAVE_EXCEL_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(counts)
        });
        if (res.ok) console.log("📊 Excel Logged Successfully");
    } catch (err) { console.error("Excel Error:", err); }
}

/**
 * ฟังก์ชันหลักในการ Sync ข้อมูลจาก Server และอัปเดตหน้าจอ
 */
async function syncFactoryPage() {
    // ตรวจสอบเครื่องจักรใหม่ๆ และทำให้ลากวางได้ (ถ้าเปิดโหมด Setup)
    document.querySelectorAll(".machine-wrap").forEach(wrap => {
        if (!wrap.dataset.dragInitialized) {
            makeDraggable(wrap);
            wrap.dataset.dragInitialized = "true";
        }
    });

    if (SETUP_MODE) return; 

    try {
        const res = await fetch(API_URL);
        const data = await res.json();
        
        // ตัวแปรเก็บจำนวนเครื่องจักรแต่ละสถานะ
        let counts = { run: 0, idle: 0, stop: 0, offline: 0 };
        
        const allMachineWraps = document.querySelectorAll(".machine-wrap");
        const totalMachines = allMachineWraps.length; // จำนวนเครื่องจักรทั้งหมดในระบบ

        allMachineWraps.forEach(wrap => {
            const dot = wrap.querySelector(".machine");
            const status = data[wrap.id]?.status;

            // อัปเดตสีของจุดบนแผนผัง (Dot)
            dot.className = "machine " + (status ? status.toLowerCase() : "offline");
            
            // นับจำนวนตามสถานะที่ได้รับจาก API
            if (status === "RUN") counts.run++;
            else if (status === "IDLE") counts.idle++;
            else if (status === "STOP") counts.stop++;
            else counts.offline++;
        });

        // --- 📊 ส่วนการอัปเดตตัวเลขและคำนวณเปอร์เซ็นต์ ---
        updateDashboardUI("run", counts.run, totalMachines);
        updateDashboardUI("idle", counts.idle, totalMachines);
        updateDashboardUI("stop", counts.stop, totalMachines);
        updateDashboardUI("offline", counts.offline, totalMachines);

        // ระบบบันทึก Log ลง Excel ทุกๆ 1 นาที (ถ้ารีเฟรชทุก 2 วินาที, 30 รอบ = 60 วินาที)
        logCounter++;
        if (logCounter >= 30) { 
            saveSummaryToExcel(counts);
            logCounter = 0;
        }
    } catch (err) { console.error("Sync Error:", err); }
}

/**
 * ฟังก์ชันตัวช่วยสำหรับแสดงผลตัวเลขและเปอร์เซ็นต์
 * @param {string} type - ประเภทสถานะ (run, idle, stop, offline)
 * @param {number} count - จำนวนเครื่องจักรที่นับได้
 * @param {number} total - จำนวนเครื่องจักรทั้งหมด
 */
function updateDashboardUI(type, count, total) {
    const countEl = document.getElementById(`count-${type}`);
    const percentEl = document.getElementById(`percent-${type}`);
    
    if (countEl) countEl.innerText = count;
    
    if (percentEl) {
        const percentage = total > 0 ? ((count / total) * 100).toFixed(1) : 0;
        percentEl.innerText = `(${percentage}%)`;
    }
}

// เริ่มต้นทำงานเมื่อโหลดหน้าเว็บ
window.onload = () => {
    createExportButton();
    setInterval(syncFactoryPage, REFRESH_RATE);
};