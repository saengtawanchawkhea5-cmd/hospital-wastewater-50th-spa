/**
 * ============================================================================
 * ระบบจัดการระบบบำบัดน้ำเสีย โรงพยาบาล ๕๐ พรรษา มหาวชิราลงกรณ (SPA)
 * EXPORT-IMPORT.JS - ส่งออก Excel/PDF, พิมพ์รายงาน, นำเข้า และสำรอง/กู้คืนข้อมูล (Backup & Restore)
 * ============================================================================
 */

class ExportImportModule {
    constructor() {
        this.backupHistoryKey = 'spa_50th_backup_history';
        this.eventsBound = false;
    }

    _esc(val) {
        if (window.App && typeof window.App.escapeHtml === 'function') {
            return window.App.escapeHtml(val);
        }
        return String(val ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    _todayISO() {
        return (window.App && typeof window.App.getLocalDateISO === 'function')
            ? window.App.getLocalDateISO()
            : new Date().toISOString().split('T')[0];
    }

    _pickNum(row, keys, fallback = 0) {
        for (const k of keys) {
            if (row[k] !== undefined && row[k] !== null && String(row[k]).trim() !== '') {
                const n = parseFloat(String(row[k]).replace(/,/g, ''));
                if (!isNaN(n)) return n;
            }
        }
        return fallback;
    }

    _pickStr(row, keys, fallback = '') {
        for (const k of keys) {
            if (row[k] !== undefined && row[k] !== null && String(row[k]).trim() !== '') {
                return String(row[k]).trim();
            }
        }
        return fallback;
    }

    init() {
        this.bindEvents();
        this.renderBackupHistory();
    }

    bindEvents() {
        if (this.eventsBound) return;
        this.eventsBound = true;

        const btnExportExcelAll = document.getElementById('btn-export-excel-all');
        if (btnExportExcelAll) btnExportExcelAll.addEventListener('click', () => this.backupAllToExcel());

        const btnExportPdfSummary = document.getElementById('btn-export-pdf-summary');
        if (btnExportPdfSummary) btnExportPdfSummary.addEventListener('click', () => this.exportSummaryPDF());

        const btnSeedData = document.getElementById('btn-seed-sample-data');
        if (btnSeedData) btnSeedData.addEventListener('click', () => this.seedSampleData());

        const btnClearData = document.getElementById('btn-clear-all-data');
        if (btnClearData) btnClearData.addEventListener('click', () => this.clearAllData());

        const fileImportInput = document.getElementById('file-import-input');
        if (fileImportInput) {
            fileImportInput.addEventListener('change', (e) => this.handleFileImport(e));
        }

        const fileBackupRestoreInput = document.getElementById('file-backup-restore-input');
        if (fileBackupRestoreInput) {
            fileBackupRestoreInput.addEventListener('change', (e) => this.handleBackupRestore(e));
        }

        const btnPrintCurrent = document.getElementById('btn-print-current-view');
        if (btnPrintCurrent) btnPrintCurrent.addEventListener('click', () => window.print());

        // ตัวกรองประวัติการสำรองข้อมูล
        ['filter-backup-search', 'filter-backup-building', 'filter-backup-category', 'filter-backup-start-date', 'filter-backup-end-date', 'filter-backup-year', 'filter-backup-month', 'filter-backup-sort-order', 'filter-backup-page-size'].forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => this.renderBackupHistory());
            }
        });

        const pillAll = document.getElementById('pill-backup-all');
        if (pillAll) pillAll.addEventListener('click', () => {
            ['filter-backup-search', 'filter-backup-start-date', 'filter-backup-end-date'].forEach(id => {
                const el = document.getElementById(id); if (el) el.value = '';
            });
            ['filter-backup-building', 'filter-backup-category', 'filter-backup-year', 'filter-backup-month'].forEach(id => {
                const el = document.getElementById(id); if (el) el.value = 'all';
            });
            this.renderBackupHistory();
        });

        const pillYear = document.getElementById('pill-backup-this-year');
        if (pillYear) pillYear.addEventListener('click', () => {
            const y = document.getElementById('filter-backup-year');
            if (y) y.value = String(new Date().getFullYear() + 543);
            this.renderBackupHistory();
        });

        const pillMonth = document.getElementById('pill-backup-this-month');
        if (pillMonth) pillMonth.addEventListener('click', () => {
            const now = new Date();
            const y = document.getElementById('filter-backup-year');
            const m = document.getElementById('filter-backup-month');
            if (y) y.value = String(now.getFullYear() + 543);
            if (m) m.value = String(now.getMonth() + 1);
            this.renderBackupHistory();
        });

        const pillToday = document.getElementById('pill-backup-today');
        if (pillToday) pillToday.addEventListener('click', () => {
            const today = this._todayISO();
            const sd = document.getElementById('filter-backup-start-date');
            const ed = document.getElementById('filter-backup-end-date');
            const y = document.getElementById('filter-backup-year');
            const m = document.getElementById('filter-backup-month');
            if (sd) sd.value = today;
            if (ed) ed.value = today;
            if (y) y.value = 'all';
            if (m) m.value = 'all';
            this.renderBackupHistory();
        });
    }

    async exportSummaryPDF() {
        if (window.App && typeof window.App.showExecutivePreview === 'function') {
            await window.App.showExecutivePreview('dashboard');
            return;
        }
        window.print();
    }

    // =========================================================================
    // ฟังก์ชันความปลอดภัยสำหรับ Cell ข้อมูลใน Excel ป้องกันเกิน 32,767 ตัวอักษร
    // =========================================================================
    sanitizeExcelCell(val) {
        if (val === null || val === undefined) return '';
        if (typeof val === 'object') {
            try {
                val = JSON.stringify(val);
            } catch (e) {
                val = String(val);
            }
        }
        const str = String(val);
        if (str.length > 32000) {
            if (str.startsWith('data:image/') || str.startsWith('data:application/pdf') || str.startsWith('data:')) {
                return `[ไฟล์แนบ Base64 ขนาด ${Math.round(str.length / 1024)} KB - ดูไฟล์เต็มได้ที่ระบบหรือไฟล์สำรอง JSON 1:1]`;
            }
            if (str.startsWith('[{') || str.startsWith('[')) {
                return '[ไฟล์แนบหลายรายการ - ดูไฟล์เต็มได้ที่ระบบหรือไฟล์สำรอง JSON 1:1]';
            }
            return str.substring(0, 32000) + '... (ตัดทอนเพื่อรองรับขีดจำกัดเซลล์ Excel)';
        }
        return val;
    }

    // =========================================================================
    // 1. สำรองทุกตารางเป็น Excel (.xlsx รวมทุกตารางใน 1 ไฟล์)
    // =========================================================================
    async backupAllToExcel() {
        Swal.fire({
            title: 'กำลังสำรองข้อมูลทุกตาราง (Excel)...',
            text: 'กำลังรวบรวมข้อมูลจากฐานข้อมูล Supabase Cloud',
            allowOutsideClick: false,
            didOpen: () => Swal.showLoading()
        });

        try {
            const [
                influentData, elecData, prelimData, quarterlyData,
                machineryData, maintData, equipData, riskData,
                incidentData, monthlyData, reportDocs, manualDocs, usersData
            ] = await Promise.all([
                window.DataStore.getAll('influent_wastewater', { orderBy: 'recorded_at', ascending: true }),
                window.DataStore.getAll('electricity_consumption', { orderBy: 'recorded_at', ascending: true }),
                window.DataStore.getAll('preliminary_water_quality', { orderBy: 'recorded_at', ascending: true }),
                window.DataStore.getAll('quarterly_water_quality', { orderBy: 'sampling_date', ascending: true }),
                window.DataStore.getAll('machinery_inspection', { orderBy: 'recorded_at', ascending: true }),
                window.DataStore.getAll('maintenance_records', { orderBy: 'recorded_at', ascending: true }),
                window.DataStore.getAll('equipment_ref', { orderBy: 'equipment_name', ascending: true }),
                window.DataStore.getAll('risk_management', { orderBy: 'recorded_at', ascending: true }),
                window.DataStore.getAll('incident_records', { orderBy: 'recorded_at', ascending: true }),
                window.DataStore.getAll('monthly_reports', { orderBy: 'report_month', ascending: true }),
                window.DataStore.getAll('report_storage', { orderBy: 'report_date', ascending: true }),
                window.DataStore.getAll('treatment_manuals', { orderBy: 'created_at', ascending: true }),
                window.DataStore.getAll('users', { orderBy: 'username', ascending: true })
            ]);

            const wb = XLSX.utils.book_new();
            let totalRecordsCount = 0;
            let sheetCount = 0;

            const appendCleanSheet = (arr, sheetName) => {
                if (!arr || arr.length === 0) return;
                const cleanRows = arr.map(row => {
                    const cleanRow = {};
                    for (const [k, v] of Object.entries(row)) {
                        cleanRow[k] = this.sanitizeExcelCell(v);
                    }
                    return cleanRow;
                });
                const ws = XLSX.utils.json_to_sheet(cleanRows);
                XLSX.utils.book_append_sheet(wb, ws, sheetName);
                sheetCount++;
            };

            // 1. ปริมาณน้ำเสีย (รวมน้ำบาดาล)
            if (influentData && influentData.length > 0) {
                totalRecordsCount += influentData.length;
                appendCleanSheet(influentData.map(item => ({
                    'ID': item.id,
                    'วัน-เวลาที่บันทึก': window.App.formatDateTime(item.recorded_at),
                    'แหล่งที่มาของน้ำ': item.water_source || 'รวมทุกอาคารโรงพยาบาล',
                    'เลขมิเตอร์เริ่มต้น': parseFloat(item.meter_start) || 0,
                    'เลขมิเตอร์วันนี้': parseFloat(item.meter_today) || 0,
                    'น้ำใช้น้ำประปา (ลบ.ม.)': parseFloat(item.total_water_used) || 0,
                    'การใช้น้ำบาดาล (ลบ.ม.)': parseFloat(item.groundwater_used) || 0,
                    'ปริมาณน้ำเสีย 80% (ลบ.ม.)': parseFloat(item.wastewater_influent) || 0,
                    'รูปภาพมิเตอร์/เอกสาร': item.meter_image_url || '',
                    'ผู้บันทึก': item.recorded_by || '',
                    'หมายเหตุ': item.notes || ''
                })), '1.น้ำเสียเข้าระบบ');
            }

            // 2. การใช้ไฟฟ้า
            if (elecData && elecData.length > 0) {
                totalRecordsCount += elecData.length;
                appendCleanSheet(elecData.map(item => ({
                    'ID': item.id,
                    'วัน-เวลาที่บันทึก': window.App.formatDateTime(item.recorded_at),
                    'เลขมิเตอร์เริ่มต้น': parseFloat(item.meter_start) || 0,
                    'เลขมิเตอร์วันนี้': parseFloat(item.meter_today) || 0,
                    'หน่วยไฟฟ้ารวม (kWh)': parseFloat(item.total_kwh) || 0,
                    'อัตราค่าไฟฟ้าต่อหน่วย': parseFloat(item.unit_price) || 4.5,
                    'คิดเป็นค่าไฟ (บาท)': parseFloat(item.electricity_cost) || 0,
                    'รูปภาพมิเตอร์/เอกสาร': item.meter_image_url || '',
                    'ผู้บันทึก': item.recorded_by || '',
                    'หมายเหตุ': item.notes || ''
                })), '2.การใช้ไฟฟ้า');
            }

            // 3. คุณภาพน้ำเบื้องต้น
            if (prelimData && prelimData.length > 0) {
                totalRecordsCount += prelimData.length;
                appendCleanSheet(prelimData.map(item => ({
                    'ID': item.id,
                    'วัน-เวลา': window.App.formatDateTime(item.recorded_at),
                    'จุดเก็บตัวอย่าง': item.sampling_point || '',
                    'pH (5.5-9.0)': item.ph ?? '',
                    'DO (2-4 mg/L)': item.do_value ?? '',
                    'TDS (<=500)': item.tds ?? '',
                    'คลอรีน (1-2 mg/L)': item.chlorine ?? '',
                    'ตะกอน VS30 (<=300)': item.sediment ?? '',
                    'สถานะ': item.status || '',
                    'รูปภาพ/เอกสาร': item.image_url || '',
                    'ผู้ตรวจสอบ': item.inspector || '',
                    'หมายเหตุ': item.remarks || item.notes || ''
                })), '3.คุณภาพน้ำเบื้องต้น');
            }

            // 4. คุณภาพน้ำประจำไตรมาส (คอลัมน์ตรงกับ DB จริง)
            if (quarterlyData && quarterlyData.length > 0) {
                totalRecordsCount += quarterlyData.length;
                appendCleanSheet(quarterlyData.map(item => ({
                    'ID': item.id,
                    'วันที่เก็บตัวอย่าง': item.sampling_date || '',
                    'จุดเก็บตัวอย่าง': item.sampling_point || '',
                    'pH (5.5-9.0)': item.ph ?? '',
                    'SS (<=30)': item.ss ?? '',
                    'TDS (<=500)': item.tds ?? '',
                    'TSS (<=30)': item.tss ?? '',
                    'TKN (<=35)': item.tkn ?? '',
                    'Oil & Grease (<=20)': item.go ?? '',
                    'Sulfide (<=1.0)': item.sulfide ?? '',
                    'BOD (<=20)': item.bod ?? '',
                    'COD (<=120)': item.cod ?? '',
                    'TCB': item.tcb ?? '',
                    'FCB': item.fcb ?? '',
                    'สถานะ': item.status || '',
                    'การปฏิบัติการ': item.action_taken || '',
                    'ไฟล์รายงานแล็บ': item.lab_report_file || item.image_url || item.file_url || '',
                    'ผู้ตรวจสอบ': item.inspector || '',
                    'หมายเหตุ': item.remarks || ''
                })), '4.คุณภาพน้ำไตรมาส');
            }

            // 5. ตรวจสอบเครื่องจักร (คอลัมน์ตรงกับ DB จริง)
            if (machineryData && machineryData.length > 0) {
                totalRecordsCount += machineryData.length;
                appendCleanSheet(machineryData.map(item => ({
                    'ID': item.id,
                    'วัน-เวลาตรวจ': window.App.formatDateTime(item.recorded_at),
                    'รายการอุปกรณ์ที่ตรวจ': Array.isArray(item.equipment_list) ? item.equipment_list.join(', ') : (item.equipment_list || ''),
                    'สถานะการทำงาน': item.status || '',
                    'อุปกรณ์ที่ผิดปกติ': item.abnormal_equipment || '',
                    'สาเหตุ': item.cause || '',
                    'วิธีแก้ไข': item.solution || '',
                    'รูปภาพสภาพเครื่องจักร': item.image_url || '',
                    'ผู้ตรวจเช็ค': item.inspector || '',
                    'หมายเหตุ': item.remarks || ''
                })), '5.ตรวจสภาพเครื่องจักร');
            }

            // 6. งานซ่อมบำรุง
            if (maintData && maintData.length > 0) {
                totalRecordsCount += maintData.length;
                appendCleanSheet(maintData.map(item => ({
                    'ID': item.id,
                    'วันที่': window.App.formatDateTime(item.recorded_at),
                    'สถานที่': item.location || '',
                    'อุปกรณ์': Array.isArray(item.equipment_list) ? item.equipment_list.join(', ') : (item.equipment_list || ''),
                    'ประเภทงาน': item.job_type || '',
                    'ปัญหา/อาการ': item.problem || '',
                    'สาเหตุ': item.cause || '',
                    'วิธีการแก้ไข': item.fix_method || '',
                    'ผลการซ่อม': item.fix_result || '',
                    'สถานะ': item.status || 'เสร็จสิ้น',
                    'ค่าใช้จ่าย (บาท)': parseFloat(item.cost) || 0,
                    'รูปภาพก่อน-หลังซ่อม': item.image_url || '',
                    'ผู้ดำเนินการ': item.operator || '',
                    'หมายเหตุ': item.remarks || ''
                })), '6.ประวัติซ่อมบำรุง');
            }

            // 7. ฐานข้อมูลอ้างอิงอุปกรณ์ (คอลัมน์ตรงกับ DB จริง)
            if (equipData && equipData.length > 0) {
                totalRecordsCount += equipData.length;
                appendCleanSheet(equipData.map(item => ({
                    'ID': item.id,
                    'ชื่ออุปกรณ์ / เครื่องจักร': item.equipment_name || '',
                    'เลขครุภัณฑ์': item.asset_number || '',
                    'หมวดหมู่ระบบ': item.category || '',
                    'ยี่ห้อ': item.brand || '',
                    'รุ่น': item.model || '',
                    'ชนิดอุปกรณ์': item.equipment_type || '',
                    'ขนาด / พิกัดสเปก': item.capacity || '',
                    'อายุการใช้งาน': item.lifespan || '',
                    'สถานที่ติดตั้ง': item.installation_location || '',
                    'วิธีการใช้งาน': item.usage_instructions || '',
                    'ประวัติการซ่อมบำรุง': item.maintenance_history || '',
                    'สถานะความพร้อม': item.status || '',
                    'รูปภาพ/คู่มือแนบ': item.image_url || ''
                })), '7.อ้างอิงอุปกรณ์');
            }

            // 8. บริหารความเสี่ยง
            if (riskData && riskData.length > 0) {
                totalRecordsCount += riskData.length;
                appendCleanSheet(riskData.map(item => ({
                    'ID': item.id,
                    'วัน-เวลาที่บันทึก': window.App.formatDateTime(item.recorded_at || item.created_at),
                    'ชื่อความเสี่ยง': item.risk_name || '',
                    'ระดับความรุนแรง': item.severity_level || 'ปานกลาง',
                    'ผลกระทบต่อ': item.impact || '',
                    'โอกาสเกิด': item.likelihood || '',
                    'แผนป้องกันและแก้ไข': item.prevention_plan || '',
                    'ผู้รับผิดชอบ': item.risk_manager || '',
                    'สถานะ': item.status || 'ควบคุมได้',
                    'ไฟล์แนบ': item.image_url || ''
                })), '8.บริหารความเสี่ยง');
            }

            // 9. รายงานเหตุการณ์ผิดปกติ (คอลัมน์ตรงกับ DB จริง)
            if (incidentData && incidentData.length > 0) {
                totalRecordsCount += incidentData.length;
                appendCleanSheet(incidentData.map(item => ({
                    'ID': item.id,
                    'วัน-เวลาเกิดเหตุ': window.App.formatDateTime(item.recorded_at || item.incident_date),
                    'ประเภทเหตุการณ์': item.incident_type || '',
                    'ระดับความรุนแรง': item.severity || '',
                    'รายละเอียดเหตุการณ์': item.description || '',
                    'การดำเนินการแก้ไข': item.action_taken || '',
                    'สถานะการแก้ไข': item.resolution_status || '',
                    'รูปภาพเหตุการณ์': item.image_url || '',
                    'ผู้รายงาน': item.reporter || ''
                })), '9.เหตุการณ์ผิดปกติ');
            }

            // 10. รายงานสรุปประจำเดือน
            if (monthlyData && monthlyData.length > 0) {
                totalRecordsCount += monthlyData.length;
                appendCleanSheet(monthlyData.map(item => ({
                    'ID': item.id,
                    'เดือน (YYYY-MM)': item.report_month || '',
                    'การใช้น้ำทั้งหมด (ลบ.ม.)': parseFloat(item.total_water_supply) || 0,
                    'ปริมาณน้ำเสีย 80% (ลบ.ม.)': parseFloat(item.total_wastewater_inflow) || 0,
                    'หน่วยไฟฟ้ารวม (kWh)': parseFloat(item.total_electricity_kwh) || 0,
                    'ค่าเฉลี่ย pH': item.avg_ph ?? '',
                    'ค่าเฉลี่ย DO': item.avg_do ?? '',
                    'ค่าเฉลี่ย TDS': item.avg_tds ?? '',
                    'ค่าเฉลี่ยตะกอน VS30': item.avg_sediment ?? '',
                    'ค่าเฉลี่ยคลอรีน': item.avg_chlorine ?? '',
                    'อัตราผ่านมาตรฐาน (%)': item.standard_pass_rate ?? 0,
                    'ค่าใช้จ่ายรวม (บาท)': parseFloat(item.total_cost) || 0
                })), '10.รายงานประจำเดือน');
            }

            // 11. คลังเอกสารรายงาน
            if (reportDocs && reportDocs.length > 0) {
                totalRecordsCount += reportDocs.length;
                appendCleanSheet(reportDocs.map(item => ({
                    'ID': item.id,
                    'วันที่เอกสาร': item.report_date || '',
                    'ชื่อรายงาน': item.title || '',
                    'หมวดหมู่': item.category || '',
                    'ลิงก์ไฟล์เอกสาร': item.file_url || '',
                    'ขนาดไฟล์': item.file_size || '',
                    'ผู้อัปโหลด': item.uploaded_by || ''
                })), '11.คลังเอกสารรายงาน');
            }

            // 12. คู่มือระบบบำบัด (SOP)
            if (manualDocs && manualDocs.length > 0) {
                totalRecordsCount += manualDocs.length;
                appendCleanSheet(manualDocs.map(item => ({
                    'ID': item.id,
                    'ชื่อคู่มือ': item.title || '',
                    'หมวดหมู่': item.category || '',
                    'ลิงก์ไฟล์คู่มือ/SOP': item.file_url || '',
                    'ขนาดไฟล์': item.file_size || '',
                    'ผู้อัปโหลด': item.uploaded_by || ''
                })), '12.คู่มือระบบบำบัด');
            }

            // 13. บัญชีผู้ใช้งาน
            if (usersData && usersData.length > 0) {
                totalRecordsCount += usersData.length;
                appendCleanSheet(usersData.map(item => ({
                    'ID': item.id,
                    'ชื่อผู้ใช้งาน (Username)': item.username || '',
                    'ชื่อ-นามสกุล': item.full_name || '',
                    'สิทธิ์ (Role)': item.role || 'user',
                    'หน่วยงาน': item.department || '',
                    'สถานะ': item.status || 'active'
                })), '13.บัญชีผู้ใช้งาน');
            }

            // 14. การวิเคราะห์คาร์บอนเครดิต & ESG (T-VER / TGO)
            const totalTap = (influentData || []).reduce((a, b) => a + (parseFloat(b.total_water_used) || 0), 0);
            const totalGw = (influentData || []).reduce((a, b) => a + (parseFloat(b.groundwater_used) || 0), 0);
            const totalWastewater = (influentData || []).reduce((a, b) => a + (parseFloat(b.wastewater_influent) || 0), 0);
            const factors = (window.APP_CONFIG && window.APP_CONFIG.carbonCreditFactors) || {
                defaultWaterRecycleRate: 0.25,
                wastewaterTreatmentFactor: 0.65,
                recycledWaterFactor: 0.15,
                carbonCreditPricePerTon: 250,
                tapWaterPricePerM3: 18,
                treeAbsorptionPerYear: 9.5
            };
            const recycledM3 = totalWastewater * factors.defaultWaterRecycleRate;
            const ghgAvoidedKg = (totalWastewater * factors.wastewaterTreatmentFactor) + (recycledM3 * factors.recycledWaterFactor);
            const carbonCreditsTons = ghgAvoidedKg / 1000;
            const treeEquiv = factors.treeAbsorptionPerYear > 0 ? (ghgAvoidedKg / factors.treeAbsorptionPerYear) : 0;

            appendCleanSheet([
                { 'ดัชนีชี้วัด ESG / GREEN Hospital': 'ปริมาณน้ำประปาสะสม (ลบ.ม.)', 'ค่าที่ประเมินได้': totalTap.toFixed(2), 'หน่วย': 'ลบ.ม.' },
                { 'ดัชนีชี้วัด ESG / GREEN Hospital': 'ปริมาณน้ำบาดาลสะสม (ลบ.ม.)', 'ค่าที่ประเมินได้': totalGw.toFixed(2), 'หน่วย': 'ลบ.ม.' },
                { 'ดัชนีชี้วัด ESG / GREEN Hospital': 'ปริมาณน้ำเสียที่บำบัดสะสม 80% (ลบ.ม.)', 'ค่าที่ประเมินได้': totalWastewater.toFixed(2), 'หน่วย': 'ลบ.ม.' },
                { 'ดัชนีชี้วัด ESG / GREEN Hospital': `น้ำที่นำกลับมาใช้ประโยชน์ซ้ำ (${Math.round(factors.defaultWaterRecycleRate * 100)}%)`, 'ค่าที่ประเมินได้': recycledM3.toFixed(2), 'หน่วย': 'ลบ.ม.' },
                { 'ดัชนีชี้วัด ESG / GREEN Hospital': 'ก๊าซเรือนกระจกที่ลดได้รวม (GHG Avoided)', 'ค่าที่ประเมินได้': ghgAvoidedKg.toFixed(2), 'หน่วย': 'kgCO2e' },
                { 'ดัชนีชี้วัด ESG / GREEN Hospital': 'คาร์บอนเครดิตสะสม (T-VER Offsets)', 'ค่าที่ประเมินได้': carbonCreditsTons.toFixed(3), 'หน่วย': 'tCO2e' },
                { 'ดัชนีชี้วัด ESG / GREEN Hospital': 'เทียบเท่าการปลูกต้นไม้สะสม', 'ค่าที่ประเมินได้': Math.round(treeEquiv), 'หน่วย': 'ต้น' },
                { 'ดัชนีชี้วัด ESG / GREEN Hospital': 'มูลค่าคาร์บอนเครดิตและสิ่งแวดล้อม', 'ค่าที่ประเมินได้': (carbonCreditsTons * factors.carbonCreditPricePerTon + recycledM3 * factors.tapWaterPricePerM3).toFixed(2), 'หน่วย': 'บาท' }
            ], '14.คาร์บอนเครดิตและESG');

            const filename = `Wastewater_50th_Full_Backup_${this._todayISO()}.xlsx`;
            XLSX.writeFile(wb, filename);

            this.recordBackupHistory('Excel (.xlsx)', filename, `รวม ${sheetCount} แผ่นงาน (${totalRecordsCount.toLocaleString()} รายการ)`, 'สำเร็จ (Success)');

            Swal.fire({
                icon: 'success',
                title: 'สำรองข้อมูลทุกตาราง (Excel) สำเร็จ!',
                html: `ดาวน์โหลดไฟล์ <strong>${this._esc(filename)}</strong> ครบ ${sheetCount} แผ่นงาน รวม ${totalRecordsCount.toLocaleString()} รายการ เรียบร้อยแล้ว`,
                timer: 2500,
                showConfirmButton: true,
                confirmButtonColor: '#10b981'
            });
        } catch (err) {
            this.recordBackupHistory('Excel (.xlsx)', 'Full_Backup.xlsx', err.message, 'ผิดพลาด (Failed)');
            Swal.fire({ icon: 'error', title: 'ไม่สามารถสำรอง Excel ได้', text: err.message });
        }
    }

    // =========================================================================
    // 2. สำรองทุกตารางเป็น CSV (แต่ละตารางเป็น 1 ไฟล์ .csv)
    // =========================================================================
    async backupAllToCSV() {
        Swal.fire({
            title: 'กำลังสำรองข้อมูลเป็น CSV...',
            text: 'กำลังแปลงตารางข้อมูลทั้งหมดเป็นไฟล์ CSV',
            allowOutsideClick: false,
            didOpen: () => Swal.showLoading()
        });

        try {
            const tables = [
                { name: 'influent_wastewater', label: '1_influent_wastewater' },
                { name: 'electricity_consumption', label: '2_electricity_consumption' },
                { name: 'preliminary_water_quality', label: '3_preliminary_water_quality' },
                { name: 'quarterly_water_quality', label: '4_quarterly_water_quality' },
                { name: 'machinery_inspection', label: '5_machinery_inspection' },
                { name: 'maintenance_records', label: '6_maintenance_records' },
                { name: 'equipment_ref', label: '7_equipment_ref' },
                { name: 'risk_management', label: '8_risk_management' },
                { name: 'incident_records', label: '9_incident_records' },
                { name: 'monthly_reports', label: '10_monthly_reports' },
                { name: 'report_storage', label: '11_report_storage' },
                { name: 'treatment_manuals', label: '12_treatment_manuals' },
                { name: 'users', label: '13_users' }
            ];

            let exportedCount = 0;
            let totalRows = 0;
            const today = this._todayISO();

            for (const t of tables) {
                const data = await window.DataStore.getAll(t.name);
                if (data && data.length > 0) {
                    totalRows += data.length;
                    const cleanRows = data.map(row => {
                        const cleanRow = {};
                        for (const [k, v] of Object.entries(row)) {
                            cleanRow[k] = this.sanitizeExcelCell(v);
                        }
                        return cleanRow;
                    });
                    const ws = XLSX.utils.json_to_sheet(cleanRows);
                    const csv = XLSX.utils.sheet_to_csv(ws);

                    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
                    const link = document.createElement('a');
                    link.href = URL.createObjectURL(blob);
                    link.setAttribute('download', `${t.label}_${today}.csv`);
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                    setTimeout(() => URL.revokeObjectURL(link.href), 5000);
                    exportedCount++;
                }
            }

            const filename = `CSV_Batch_Export_${exportedCount}_Tables.csv`;
            this.recordBackupHistory('CSV (รายตาราง)', filename, `${exportedCount} ตาราง (${totalRows.toLocaleString()} รายการ)`, 'สำเร็จ (Success)');

            Swal.fire({
                icon: 'success',
                title: 'ส่งออก CSV ทุกตารางสำเร็จ!',
                html: `ดาวน์โหลดไฟล์ CSV เรียบร้อยแล้ว จำนวน ${exportedCount} ตาราง รวม ${totalRows.toLocaleString()} รายการ`,
                timer: 2500,
                showConfirmButton: true,
                confirmButtonColor: '#06b6d4'
            });
        } catch (err) {
            this.recordBackupHistory('CSV (รายตาราง)', 'CSV_Batch.csv', err.message, 'ผิดพลาด (Failed)');
            Swal.fire({ icon: 'error', title: 'เกิดข้อผิดพลาดในการส่งออก CSV', text: err.message });
        }
    }

    // =========================================================================
    // 3. สำรองฐานข้อมูล 1:1 แบบตรงตาม Supabase 100% (JSON Full Database Dump)
    // =========================================================================
    async backupAllToJSON() {
        Swal.fire({
            title: 'กำลังสร้าง Database Dump 1:1 (JSON)...',
            text: 'กำลังอ่านโครงสร้างและเรคอร์ดทุกตารางจาก Supabase',
            allowOutsideClick: false,
            didOpen: () => Swal.showLoading()
        });

        try {
            const tableNames = [
                'influent_wastewater',
                'electricity_consumption',
                'preliminary_water_quality',
                'quarterly_water_quality',
                'machinery_inspection',
                'maintenance_records',
                'equipment_ref',
                'risk_management',
                'incident_records',
                'monthly_reports',
                'report_storage',
                'treatment_manuals',
                'users'
            ];

            const dbDump = {
                app: 'Hospital Wastewater 50th SPA',
                hospital: 'โรงพยาบาล ๕๐ พรรษา มหาวชิราลงกรณ',
                version: (window.APP_CONFIG && window.APP_CONFIG.version) || '2.4.0',
                backup_type: 'exact_database_dump_1_to_1',
                exported_at: new Date().toISOString(),
                exported_by: window.AuthService?.getCurrentUser()?.username || 'Sangtawan',
                tables: {}
            };

            let totalRecords = 0;

            for (const tbl of tableNames) {
                const rows = await window.DataStore.getAll(tbl);
                dbDump.tables[tbl] = Array.isArray(rows) ? rows : [];
                totalRecords += dbDump.tables[tbl].length;
            }

            const jsonString = JSON.stringify(dbDump, null, 2);
            const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8;' });
            const filename = `Wastewater_50th_Database_Dump_${this._todayISO()}.json`;

            const link = document.createElement('a');
            link.href = URL.createObjectURL(blob);
            link.setAttribute('download', filename);
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            setTimeout(() => URL.revokeObjectURL(link.href), 5000);

            this.recordBackupHistory('JSON (1:1 DB Dump)', filename, `ตรงตาม Supabase ${tableNames.length} ตาราง (${totalRecords.toLocaleString()} รายการ)`, 'สำเร็จ (Success)');

            Swal.fire({
                icon: 'success',
                title: 'สำรองฐานข้อมูล JSON 1:1 สำเร็จ!',
                html: `สร้างไฟล์ Backup <strong>${this._esc(filename)}</strong> ครบทั้ง <strong>${tableNames.length} ตาราง</strong> (${totalRecords.toLocaleString()} รายการ) ตรงตามฐานข้อมูล Supabase 100%`,
                timer: 2500,
                showConfirmButton: true,
                confirmButtonColor: '#f59e0b'
            });
        } catch (err) {
            this.recordBackupHistory('JSON (1:1 DB Dump)', 'Database_Dump.json', err.message, 'ผิดพลาด (Failed)');
            Swal.fire({ icon: 'error', title: 'เกิดข้อผิดพลาดในการสร้าง JSON Dump', text: err.message });
        }
    }

    // =========================================================================
    // 4. สำรองโค้ดระบบทั้งไฟล์ (HTML Source Backup)
    // =========================================================================
    async backupSystemHTML() {
        try {
            Swal.fire({
                title: 'กำลังดาวน์โหลดโค้ดระบบ (HTML)...',
                allowOutsideClick: false,
                didOpen: () => Swal.showLoading()
            });

            const htmlContent = document.documentElement.outerHTML;
            const fullHtml = '<!DOCTYPE html>\n' + htmlContent;
            const blob = new Blob([fullHtml], { type: 'text/html;charset=utf-8;' });
            const filename = `hospital_wastewater_50th_system_${this._todayISO()}.html`;

            const link = document.createElement('a');
            link.href = URL.createObjectURL(blob);
            link.setAttribute('download', filename);
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            setTimeout(() => URL.revokeObjectURL(link.href), 5000);

            this.recordBackupHistory('HTML Code', filename, `โค้ดระบบ index.html (${(blob.size / 1024).toFixed(0)} KB)`, 'สำเร็จ (Success)');

            Swal.fire({
                icon: 'success',
                title: 'สำรองโค้ดระบบสำเร็จ!',
                html: `ดาวน์โหลดไฟล์ <strong>${this._esc(filename)}</strong> เรียบร้อยแล้ว`,
                timer: 2000,
                showConfirmButton: false
            });
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'ไม่สามารถดาวน์โหลดไฟล์ HTML ได้', text: err.message });
        }
    }

    // =========================================================================
    // Unified Row Mapper (รองรับทั้ง Restore .xlsx และ Import Excel/CSV รายโมดูล)
    // =========================================================================
    _buildRowPayload(targetTable, row) {
        const defaultUser = window.AuthService?.getCurrentUser()?.full_name || 'แสงตะวัน ชาวเขา';
        const rowId = this.extractRowId(row);
        let payload = null;

        if (targetTable === 'influent_wastewater') {
            const recDate = this.extractRowDate(row);
            const startM = this._pickNum(row, ['เลขมิเตอร์เริ่มต้น', 'meter_start', 'มิเตอร์เริ่มต้น'], 0);
            const todayM = this._pickNum(row, ['เลขมิเตอร์วันนี้', 'เลขมิเตอร์สิ้นสุด', 'meter_today', 'มิเตอร์วันนี้', 'มิเตอร์ปัจจุบัน'], 0);
            const explicitTap = this._pickNum(row, ['น้ำใช้น้ำประปา (ลบ.ม.)', 'ปริมาณน้ำประปา (ลบ.ม.)', 'ปริมาณน้ำใช้ทั้งหมด (ลบ.ม.)', 'total_water_used'], NaN);
            const tapWater = !isNaN(explicitTap) ? explicitTap : parseFloat(Math.max(todayM - startM, 0).toFixed(2));

            const explicitGw = this._pickNum(row, ['การใช้น้ำบาดาล (ลบ.ม.)', 'น้ำบาดาล (ลบ.ม.)', 'groundwater_used'], NaN);
            const explicitWw = this._pickNum(row, ['ปริมาณน้ำเสีย 80% (ลบ.ม.)', 'น้ำเสีย 80% (ลบ.ม.)', 'wastewater_influent'], NaN);

            const draft = {
                recorded_at: recDate,
                meter_start: startM,
                meter_today: todayM,
                total_water_used: tapWater,
                water_source: this._pickStr(row, ['แหล่งที่มาของน้ำ', 'water_source', 'แหล่งน้ำ'], 'รวมทุกอาคารโรงพยาบาล'),
                recorded_by: this._pickStr(row, ['ผู้บันทึก', 'recorded_by'], defaultUser),
                meter_image_url: this._pickStr(row, ['meter_image_url', 'รูปภาพมิเตอร์/เอกสาร', 'รูปภาพ'], '') || null,
                notes: this._pickStr(row, ['หมายเหตุ', 'notes'], 'นำเข้าจากไฟล์ Excel/CSV')
            };
            if (!isNaN(explicitGw)) draft.groundwater_used = explicitGw;

            if (window.DataStore && typeof window.DataStore.applyInfluentCalculations === 'function') {
                payload = window.DataStore.applyInfluentCalculations(draft, {
                    preserveExplicitGroundwater: !isNaN(explicitGw)
                });
            } else {
                const gw = !isNaN(explicitGw) ? explicitGw : 0;
                payload = {
                    ...draft,
                    groundwater_used: gw,
                    wastewater_influent: !isNaN(explicitWw) ? explicitWw : parseFloat(((tapWater + gw) * 0.80).toFixed(2))
                };
            }
            if (!isNaN(explicitWw) && !isNaN(explicitGw)) {
                payload.wastewater_influent = explicitWw;
            }
        } else if (targetTable === 'electricity_consumption') {
            const recDate = this.extractRowDate(row);
            const startM = this._pickNum(row, ['เลขมิเตอร์เริ่มต้น', 'meter_start', 'มิเตอร์เริ่มต้น'], 0);
            const todayM = this._pickNum(row, ['เลขมิเตอร์วันนี้', 'เลขมิเตอร์สิ้นสุด', 'meter_today', 'มิเตอร์วันนี้', 'มิเตอร์ปัจจุบัน'], 0);
            const explicitKwh = this._pickNum(row, ['หน่วยไฟฟ้ารวม (kWh)', 'หน่วยไฟฟ้าที่ใช้ (kWh)', 'total_kwh', 'หน่วยไฟฟ้า'], NaN);
            const kwh = !isNaN(explicitKwh) ? explicitKwh : parseFloat(Math.max(todayM - startM, 0).toFixed(2));
            const price = this._pickNum(row, ['อัตราค่าไฟฟ้าต่อหน่วย (บาท)', 'อัตราค่าไฟฟ้าต่อหน่วย', 'อัตรา (บาท/หน่วย)', 'unit_price'], 4.50);
            const explicitCost = this._pickNum(row, ['คิดเป็นค่าไฟ (บาท)', 'ค่าไฟฟ้า (บาท)', 'electricity_cost'], NaN);
            const cost = !isNaN(explicitCost) ? explicitCost : parseFloat((kwh * price).toFixed(2));

            payload = {
                recorded_at: recDate,
                meter_start: startM,
                meter_today: todayM,
                total_kwh: kwh,
                unit_price: price,
                electricity_cost: cost,
                recorded_by: this._pickStr(row, ['ผู้บันทึก', 'recorded_by'], defaultUser),
                meter_image_url: this._pickStr(row, ['meter_image_url', 'รูปภาพมิเตอร์/เอกสาร', 'รูปภาพ'], '') || null,
                notes: this._pickStr(row, ['หมายเหตุ', 'notes'], 'นำเข้าจากไฟล์ Excel/CSV')
            };
        } else if (targetTable === 'preliminary_water_quality') {
            const recDate = this.extractRowDate(row);
            const ph = this._pickNum(row, ['pH (5.5-9.0)', 'pH', 'ph'], 7.2);
            const doVal = this._pickNum(row, ['DO (2.0-4.0 mg/L)', 'DO (2-4 mg/L)', 'DO', 'do_value', 'do'], 3.0);
            const tds = this._pickNum(row, ['TDS (<=500 mg/L)', 'TDS (<=500)', 'TDS', 'tds'], 300);
            const cl = this._pickNum(row, ['คลอรีนอิสระ (1.0-2.0 mg/L)', 'คลอรีน (1-2 mg/L)', 'คลอรีน', 'chlorine'], 1.5);
            const sed = this._pickNum(row, ['ตะกอน VS30 (<=300 mL/L)', 'ตะกอน VS30 (<=300)', 'ตะกอน', 'sediment'], 150);
            const isPass = (ph >= 5.5 && ph <= 9.0 && doVal >= 2.0 && doVal <= 4.0 && tds <= 500 && cl >= 1.0 && cl <= 2.0 && sed <= 300);

            payload = {
                recorded_at: recDate,
                sampling_point: this._pickStr(row, ['จุดเก็บตัวอย่าง', 'sampling_point'], 'จุดปลายท่อออกจากระบบบำบัด'),
                ph,
                do_value: doVal,
                tds,
                chlorine: cl,
                sediment: sed,
                status: this._pickStr(row, ['สถานะ', 'status'], isPass ? 'ผ่านเกณฑ์' : 'เกินเกณฑ์'),
                image_url: this._pickStr(row, ['image_url', 'รูปภาพ/เอกสาร', 'รูปภาพ'], '') || null,
                inspector: this._pickStr(row, ['ผู้ตรวจสอบ', 'inspector'], defaultUser),
                remarks: this._pickStr(row, ['หมายเหตุ', 'remarks', 'notes'], 'นำเข้าจากไฟล์ Excel/CSV')
            };
        } else if (targetTable === 'quarterly_water_quality') {
            const sampDate = this.extractRowDate(row, null, true);
            const labFile = this._pickStr(row, ['lab_report_file', 'ไฟล์รายงานแล็บ', 'เอกสารผลตรวจ/รายงาน', 'image_url', 'file_url', 'ไฟล์แนบ'], '') || null;
            payload = {
                sampling_date: sampDate,
                sampling_point: this._pickStr(row, ['จุดเก็บตัวอย่าง', 'sampling_point'], 'จุดปลายท่อออกจากระบบบำบัดน้ำเสีย'),
                ph: this._pickNum(row, ['pH (5.5-9.0)', 'pH', 'ph'], 7.2),
                ss: this._pickNum(row, ['SS (<=30)', 'SS', 'ss'], 15),
                tds: this._pickNum(row, ['TDS (<=500)', 'TDS', 'tds'], 350),
                tss: this._pickNum(row, ['TSS (<=30)', 'TSS', 'tss'], 10),
                tkn: this._pickNum(row, ['TKN (<=35)', 'Total Nitrogen (<=20)', 'TKN', 'tkn'], 12),
                go: this._pickNum(row, ['Oil & Grease (<=20)', 'Oil & Grease (<=5)', 'GO', 'go'], 3),
                sulfide: this._pickNum(row, ['Sulfide (<=1.0)', 'Sulfide', 'sulfide'], 0.1),
                bod: this._pickNum(row, ['BOD (<=20)', 'BOD', 'bod'], 8),
                cod: this._pickNum(row, ['COD (<=120)', 'COD', 'cod'], 30),
                tcb: this._pickNum(row, ['TCB', 'tcb'], 200),
                fcb: this._pickNum(row, ['FCB', 'fcb'], 30),
                status: this._pickStr(row, ['สถานะ', 'status'], 'ผ่านเกณฑ์มาตรฐาน'),
                action_taken: this._pickStr(row, ['การปฏิบัติการ', 'action_taken'], 'ผลตรวจอยู่ในเกณฑ์มาตรฐาน'),
                lab_report_file: labFile,
                image_url: labFile,
                inspector: this._pickStr(row, ['ผู้ตรวจสอบ', 'ผู้รับผิดชอบ', 'inspector'], defaultUser),
                remarks: this._pickStr(row, ['หมายเหตุ', 'remarks'], 'นำเข้าจากไฟล์')
            };
        } else if (targetTable === 'machinery_inspection') {
            const recDate = this.extractRowDate(row);
            const rawEq = row['รายการอุปกรณ์ที่ตรวจ (คั่นด้วยจุลภาค)'] || row['รายการอุปกรณ์ที่ตรวจ'] || row['อุปกรณ์'] || row['equipment_list'] || 'เครื่องสูบน้ำ SP 1';
            const eqArr = Array.isArray(rawEq)
                ? rawEq
                : String(rawEq).split(',').map(s => s.trim()).filter(Boolean);
            payload = {
                recorded_at: recDate,
                equipment_list: eqArr,
                status: this._pickStr(row, ['สถานะ (ปกติทุกรายการ / ผิดปกติ 1 รายการ)', 'สถานะการทำงาน', 'สถานะ', 'status'], 'ปกติทุกรายการ'),
                abnormal_equipment: this._pickStr(row, ['อุปกรณ์ที่ผิดปกติ', 'abnormal_equipment'], '') || null,
                cause: this._pickStr(row, ['สาเหตุ', 'cause'], '') || null,
                solution: this._pickStr(row, ['วิธีแก้ไข', 'solution'], '') || null,
                image_url: this._pickStr(row, ['image_url', 'รูปภาพสภาพเครื่องจักร', 'รูปภาพ'], '') || null,
                inspector: this._pickStr(row, ['ผู้ตรวจเช็ค', 'inspector'], defaultUser),
                remarks: this._pickStr(row, ['หมายเหตุ', 'remarks', 'notes'], 'นำเข้าจากไฟล์ Excel/CSV')
            };
        } else if (targetTable === 'maintenance_records') {
            const recDate = this.extractRowDate(row);
            const rawEq = row['อุปกรณ์'] || row['equipment_list'] || 'เครื่องสูบน้ำ SP 1';
            const eqArr = Array.isArray(rawEq)
                ? rawEq
                : String(rawEq).split(',').map(s => s.trim()).filter(Boolean);
            payload = {
                recorded_at: recDate,
                location: this._pickStr(row, ['สถานที่', 'location'], 'อาคารระบบบำบัดน้ำเสีย'),
                equipment_list: eqArr,
                job_type: this._pickStr(row, ['ประเภทงาน (ตรวจสอบ/ป้องกัน/แก้ไข/ซ่อมบำรุง)', 'ประเภทงาน', 'job_type'], 'ป้องกัน'),
                problem: this._pickStr(row, ['ปัญหาที่พบ', 'ปัญหา/อาการ', 'ปัญหา', 'problem'], 'ซ่อมบำรุงตามรอบ'),
                cause: this._pickStr(row, ['สาเหตุ', 'cause'], 'ตามแผนงาน PM'),
                fix_method: this._pickStr(row, ['วิธีการแก้ไข', 'วิธีแก้ไข', 'fix_method'], 'ตรวจเช็คและบำรุงรักษา'),
                fix_result: this._pickStr(row, ['ผลการซ่อม', 'ผลการแก้ไข', 'fix_result'], 'ทำงานปกติ'),
                status: this._pickStr(row, ['สถานะ', 'status'], 'เสร็จสิ้น'),
                cost: this._pickNum(row, ['ค่าใช้จ่าย (บาท)', 'ค่าใช้จ่าย', 'cost'], 0),
                image_url: this._pickStr(row, ['image_url', 'รูปภาพก่อน-หลังซ่อม', 'รูปภาพ'], '') || null,
                operator: this._pickStr(row, ['ผู้ดำเนินการ', 'ผู้ซ่อม', 'operator'], defaultUser),
                remarks: this._pickStr(row, ['หมายเหตุ', 'remarks'], 'นำเข้าจากไฟล์ Excel/CSV')
            };
        } else if (targetTable === 'equipment_ref') {
            const eqName = this._pickStr(row, ['ชื่ออุปกรณ์ / เครื่องจักร', 'ชื่ออุปกรณ์', 'equipment_name', 'name'], '');
            if (!eqName) return null;
            payload = {
                equipment_name: eqName,
                category: this._pickStr(row, ['หมวดหมู่ระบบ (ระบบสูบน้ำ/ระบบเติมอากาศ/ระบบฆ่าเชื้อ/ระบบตกตะกอน/ระบบควบคุมไฟฟ้า/ระบบตรวจวัด)', 'หมวดหมู่ระบบ', 'หมวดหมู่', 'category'], 'อุปกรณ์หลัก'),
                brand: this._pickStr(row, ['ยี่ห้อ (Brand)', 'ยี่ห้อ', 'brand'], '') || null,
                model: this._pickStr(row, ['รุ่น (Model)', 'รุ่น', 'model'], '') || null,
                asset_number: this._pickStr(row, ['เลขครุภัณฑ์ (Asset Number)', 'เลขครุภัณฑ์', 'รหัสครุภัณฑ์', 'asset_number'], '') || null,
                equipment_type: this._pickStr(row, ['ชนิดอุปกรณ์ (Type)', 'ชนิดอุปกรณ์', 'ชนิด', 'equipment_type'], '') || null,
                capacity: this._pickStr(row, ['ขนาด / พิกัดสเปก', 'พิกัด / สมรรถนะ', 'ขนาด', 'พิกัด', 'capacity'], '') || null,
                lifespan: this._pickStr(row, ['อายุการใช้งาน', 'อายุใช้งาน', 'lifespan'], '') || null,
                installation_location: this._pickStr(row, ['สถานที่ / จุดติดตั้งอุปกรณ์', 'สถานที่ติดตั้ง', 'ตำแหน่งติดตั้ง', 'จุดติดตั้ง', 'installation_location'], '') || null,
                usage_instructions: this._pickStr(row, ['วิธีการใช้งาน', 'คำแนะนำ', 'usage_instructions'], '') || null,
                maintenance_history: this._pickStr(row, ['ประวัติการซ่อมบำรุง', 'ประวัติการซ่อม', 'maintenance_history'], '') || null,
                status: this._pickStr(row, ['สถานะ (พร้อมใช้งาน / อยู่ระหว่างซ่อมบำรุง / ชำรุด/รอซ่อม / สำรองพร้อมใช้งาน)', 'สถานะความพร้อม', 'สถานะ', 'status'], 'พร้อมใช้งาน'),
                image_url: this._pickStr(row, ['รูปภาพ/คู่มือแนบ', 'image_url'], '') || null
            };
        } else if (targetTable === 'risk_management') {
            const recDate = this.extractRowDate(row);
            payload = {
                recorded_at: recDate,
                risk_name: this._pickStr(row, ['ชื่อความเสี่ยง', 'ความเสี่ยงที่เกิดขึ้น', 'risk_name'], 'ความเสี่ยงทั่วไป'),
                severity_level: this._pickStr(row, ['ระดับความรุนแรง (ต่ำ/กลาง/ปานกลาง/สูง/สูงมาก)', 'ระดับความรุนแรง', 'severity_level'], 'ปานกลาง'),
                impact: this._pickStr(row, ['ผลกระทบต่อ', 'ผลกระทบ', 'impact'], 'ไม่มีผลกระทบต่อระบบหลัก'),
                likelihood: this._pickStr(row, ['โอกาสเกิด (ต่ำ/กลาง/ปานกลาง/สูง)', 'โอกาสเกิด', 'likelihood'], 'ปานกลาง'),
                prevention_plan: this._pickStr(row, ['แผนป้องกันและแก้ไข', 'แผนป้องกัน', 'วิธีการป้องกัน', 'prevention_plan'], 'ตรวจเช็คตาม SOP'),
                status: this._pickStr(row, ['สถานะ (ควบคุมได้ / กำลังดำเนินการ)', 'สถานะ', 'status'], 'ควบคุมได้'),
                risk_manager: this._pickStr(row, ['ผู้รับผิดชอบ', 'risk_manager'], defaultUser),
                image_url: this._pickStr(row, ['ไฟล์แนบ', 'image_url'], '') || null
            };
        } else if (targetTable === 'incident_records') {
            const recDate = this.extractRowDate(row);
            payload = {
                recorded_at: recDate,
                incident_date: recDate,
                incident_type: this._pickStr(row, ['ประเภทเหตุการณ์', 'หัวข้อเหตุการณ์', 'incident_type'], 'เหตุการณ์ทั่วไป'),
                description: this._pickStr(row, ['รายละเอียดเหตุการณ์', 'รายละเอียด', 'description'], 'ระบบทำงานปกติ'),
                severity: this._pickStr(row, ['ระดับความรุนแรง', 'severity'], 'เล็กน้อย'),
                resolution_status: this._pickStr(row, ['สถานะการแก้ไข', 'สถานะ', 'resolution_status'], 'แก้ไขแล้วเสร็จ'),
                action_taken: this._pickStr(row, ['การดำเนินการแก้ไข', 'การแก้ไขเบื้องต้น', 'action_taken'], '') || null,
                reporter: this._pickStr(row, ['ผู้รายงาน', 'reporter'], defaultUser),
                image_url: this._pickStr(row, ['รูปภาพเหตุการณ์', 'image_url'], '') || null
            };
        } else if (targetTable === 'monthly_reports') {
            const totalWaterSupply = this._pickNum(row, ['การใช้น้ำทั้งหมด (ลบ.ม.)', 'ปริมาณน้ำประปารวม (ลบ.ม.)', 'total_water_supply'], 0);
            const wwInflow = this._pickNum(row, ['ปริมาณน้ำเสีย 80% (ลบ.ม.)', 'ปริมาณน้ำเสียรวม', 'total_wastewater_inflow'], parseFloat((totalWaterSupply * 0.80).toFixed(2)));
            payload = {
                report_month: this._pickStr(row, ['เดือน (YYYY-MM)', 'report_month', 'เดือนรายงาน', 'เดือน'], this._todayISO().slice(0, 7)),
                total_water_supply: totalWaterSupply || parseFloat((wwInflow / 0.80).toFixed(2)),
                total_wastewater_inflow: wwInflow,
                total_electricity_kwh: this._pickNum(row, ['หน่วยไฟฟ้ารวม (kWh)', 'หน่วยไฟฟ้ารวม', 'total_electricity_kwh'], 0),
                avg_ph: this._pickNum(row, ['ค่าเฉลี่ย pH', 'avg_ph'], 7.2),
                avg_do: this._pickNum(row, ['ค่าเฉลี่ย DO', 'avg_do'], 3.1),
                avg_tds: this._pickNum(row, ['ค่าเฉลี่ย TDS', 'avg_tds'], 340),
                avg_sediment: this._pickNum(row, ['ค่าเฉลี่ยตะกอน VS30', 'avg_sediment'], 180),
                avg_chlorine: this._pickNum(row, ['ค่าเฉลี่ยคลอรีน', 'avg_chlorine'], 1.45),
                standard_pass_rate: this._pickNum(row, ['อัตราผ่านเกณฑ์คุณภาพน้ำ (%)', 'อัตราผ่านมาตรฐาน (%)', 'standard_pass_rate'], 100),
                total_cost: this._pickNum(row, ['ค่าใช้จ่ายรวม (บาท)', 'ค่าไฟฟ้ารวม (บาท)', 'ค่าใช้จ่ายรวม', 'total_cost'], 0)
            };
        } else if (targetTable === 'report_storage') {
            const docTitle = this._pickStr(row, ['ชื่อเอกสาร / รายงาน', 'ชื่อเรื่องรายงาน', 'ชื่อรายงาน', 'title', 'doc_title'], '');
            if (!docTitle) return null;
            payload = {
                report_date: this.extractRowDate(row, this._todayISO(), true),
                title: docTitle,
                category: this._pickStr(row, ['หมวดหมู่เอกสาร', 'หมวดหมู่', 'ประเภทรายงาน', 'category'], 'รายงานวิเคราะห์คุณภาพน้ำ'),
                file_url: this._pickStr(row, ['ลิงก์ไฟล์เอกสาร', 'file_url'], '') || '#',
                file_size: this._pickStr(row, ['ขนาดไฟล์', 'file_size'], '-'),
                uploaded_by: this._pickStr(row, ['ผู้อัปโหลด', 'ผู้จัดทำ / เจ้าของเอกสาร', 'uploaded_by', 'author'], defaultUser)
            };
        } else if (targetTable === 'treatment_manuals') {
            const manTitle = this._pickStr(row, ['ชื่อคู่มือ', 'ชื่อคู่มือเอกสาร', 'ชื่อเอกสาร / รายงาน', 'title'], '');
            if (!manTitle) return null;
            payload = {
                title: manTitle,
                category: this._pickStr(row, ['หมวดหมู่', 'หมวดหมู่คู่มือ', 'หมวดหมู่เอกสาร', 'category'], 'คู่มือการปฏิบัติงาน (SOP)'),
                file_url: this._pickStr(row, ['ลิงก์ไฟล์คู่มือ/SOP', 'ลิงก์ไฟล์เอกสาร', 'file_url'], '') || '#',
                file_size: this._pickStr(row, ['ขนาดไฟล์', 'file_size'], '-'),
                uploaded_by: this._pickStr(row, ['ผู้อัปโหลด', 'ผู้จัดทำ / เจ้าของเอกสาร', 'uploaded_by'], defaultUser)
            };
        } else if (targetTable === 'users') {
            const uname = this._pickStr(row, ['ชื่อผู้ใช้งาน (Username)', 'username'], '');
            if (!uname) return null;
            let roleVal = this._pickStr(row, ['บทบาท (admin / user)', 'บทบาท (admin / staff)', 'สิทธิ์ (Role)', 'บทบาท (Role)', 'role'], 'user').toLowerCase();
            if (roleVal === 'staff') roleVal = 'user';
            payload = {
                username: uname,
                password_hash: this._pickStr(row, ['รหัสผ่าน', 'password_hash', 'password'], '123456'),
                full_name: this._pickStr(row, ['ชื่อ-นามสกุล', 'full_name'], uname),
                role: roleVal,
                department: this._pickStr(row, ['หน่วยงาน/กลุ่มงาน', 'หน่วยงาน', 'แผนก / ฝ่าย', 'department'], 'หน่วยบำบัดน้ำเสีย'),
                status: this._pickStr(row, ['สถานะ (active / inactive)', 'สถานะ', 'status'], 'active')
            };
        }

        if (payload && rowId) {
            payload.id = rowId;
        }
        return payload;
    }

    // =========================================================================
    // 5. กู้คืนข้อมูลจากไฟล์ Backup (.xlsx หรือ .json - ซิงค์ลง Supabase และ LocalStore)
    // =========================================================================
    async handleBackupRestore(event) {
        const file = event.target.files[0];
        if (!file) return;
        event.target.value = '';

        const fileName = file.name.toLowerCase();
        const isJson = fileName.endsWith('.json');
        const isXlsx = fileName.endsWith('.xlsx') || fileName.endsWith('.xls');

        if (!isJson && !isXlsx) {
            Swal.fire({
                icon: 'error',
                title: 'ประเภทไฟล์ไม่รองรับ',
                text: 'กรุณาเลือกไฟล์ .json หรือ .xlsx ที่สำรองจากระบบนี้เท่านั้น'
            });
            return;
        }

        const confirmRes = await Swal.fire({
            title: 'ยืนยันการกู้คืนข้อมูล (Restore)?',
            html: `
                <div class="text-left text-xs text-slate-300 space-y-2 p-3.5 bg-slate-900 rounded-xl border border-slate-800">
                    <p>ระบบจะอ่านไฟล์ <strong>${this._esc(file.name)}</strong> และนำเข้าเรคอร์ดทั้งหมดกลับคืนสู่ฐานข้อมูล Supabase และ LocalStore</p>
                    <p class="text-amber-400 font-semibold">⚠️ ข้อมูลเดิมที่มีอยู่ในตารางจะถูกอัปเดต/นำเข้าทับตามข้อมูลในไฟล์ Backup</p>
                </div>
            `,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: '⚡ ยืนยันกู้คืนข้อมูลทันที',
            cancelButtonText: 'ยกเลิก',
            confirmButtonColor: '#f59e0b',
            cancelButtonColor: '#334155'
        });

        if (!confirmRes.isConfirmed) return;

        Swal.fire({
            title: 'กำลังกู้คืนข้อมูล...',
            text: 'กำลังประมวลผลไฟล์และซิงค์ข้อมูลลงฐานข้อมูล Supabase',
            allowOutsideClick: false,
            didOpen: () => Swal.showLoading()
        });

        const reader = new FileReader();

        if (isJson) {
            reader.onload = async (e) => {
                try {
                    const parsed = JSON.parse(e.target.result);
                    const tablesToImport = (parsed.tables && typeof parsed.tables === 'object')
                        ? parsed.tables
                        : (typeof parsed === 'object' ? parsed : {});

                    let restoredTables = 0;
                    let restoredRecords = 0;

                    for (const [tblName, rows] of Object.entries(tablesToImport)) {
                        if (Array.isArray(rows) && rows.length > 0) {
                            for (const row of rows) {
                                if (!row || typeof row !== 'object') continue;
                                if (row.id) {
                                    await window.DataStore.set(tblName, row.id, row);
                                } else {
                                    await window.DataStore.insert(tblName, row);
                                }
                                restoredRecords++;
                            }
                            restoredTables++;
                        }
                    }

                    this.recordBackupHistory('กู้คืนข้อมูล (JSON)', file.name, `กู้คืน ${restoredTables} ตาราง (${restoredRecords.toLocaleString()} รายการ)`, 'สำเร็จ (Success)');

                    Swal.fire({
                        icon: 'success',
                        title: 'กู้คืนข้อมูลสำเร็จ!',
                        html: `นำเข้าข้อมูลเรียบร้อยแล้ว จำนวน <strong>${restoredTables} ตาราง</strong> รวม <strong>${restoredRecords.toLocaleString()} รายการ</strong>`,
                        confirmButtonText: 'รีโหลดระบบทันที',
                        confirmButtonColor: '#10b981'
                    }).then(() => window.location.reload());
                } catch (err) {
                    this.recordBackupHistory('กู้คืนข้อมูล (JSON)', file.name, err.message, 'ผิดพลาด (Failed)');
                    Swal.fire({ icon: 'error', title: 'กู้คืนข้อมูลไม่สำเร็จ', text: err.message });
                }
            };
            reader.readAsText(file);
        } else if (isXlsx) {
            reader.onload = async (e) => {
                try {
                    const data = new Uint8Array(e.target.result);
                    const workbook = XLSX.read(data, { type: 'array' });

                    const sheetToTableMap = {
                        '1.น้ำเสียเข้าระบบ': 'influent_wastewater',
                        'ปริมาณน้ำเสียเข้า': 'influent_wastewater',
                        'influent_wastewater': 'influent_wastewater',
                        '2.การใช้ไฟฟ้า': 'electricity_consumption',
                        'การใช้พลังงานไฟฟ้า': 'electricity_consumption',
                        'electricity_consumption': 'electricity_consumption',
                        '3.คุณภาพน้ำเบื้องต้น': 'preliminary_water_quality',
                        'คุณภาพน้ำเบื้องต้น': 'preliminary_water_quality',
                        'preliminary_water_quality': 'preliminary_water_quality',
                        '4.คุณภาพน้ำไตรมาส': 'quarterly_water_quality',
                        'quarterly_water_quality': 'quarterly_water_quality',
                        '5.ตรวจสภาพเครื่องจักร': 'machinery_inspection',
                        'machinery_inspection': 'machinery_inspection',
                        '6.ประวัติซ่อมบำรุง': 'maintenance_records',
                        'maintenance_records': 'maintenance_records',
                        '7.อ้างอิงอุปกรณ์': 'equipment_ref',
                        'equipment_ref': 'equipment_ref',
                        '8.บริหารความเสี่ยง': 'risk_management',
                        'risk_management': 'risk_management',
                        '9.เหตุการณ์ผิดปกติ': 'incident_records',
                        'incident_records': 'incident_records',
                        '10.รายงานประจำเดือน': 'monthly_reports',
                        'รายงานประจำเดือน': 'monthly_reports',
                        'monthly_reports': 'monthly_reports',
                        '10.คลังเอกสารรายงาน': 'report_storage',
                        '11.คลังเอกสารรายงาน': 'report_storage',
                        'report_storage': 'report_storage',
                        '11.คู่มือระบบบำบัด': 'treatment_manuals',
                        '12.คู่มือระบบบำบัด': 'treatment_manuals',
                        'treatment_manuals': 'treatment_manuals',
                        '12.บัญชีผู้ใช้งาน': 'users',
                        '13.บัญชีผู้ใช้งาน': 'users',
                        'users': 'users'
                    };

                    let restoredTables = 0;
                    let restoredRecords = 0;

                    for (const sheetName of workbook.SheetNames) {
                        const tblKey = Object.keys(sheetToTableMap).find(k => sheetName.includes(k) || k.includes(sheetName));
                        if (!tblKey) continue;

                        const targetTable = sheetToTableMap[tblKey];
                        const ws = workbook.Sheets[sheetName];
                        const jsonRows = XLSX.utils.sheet_to_json(ws);

                        if (jsonRows && jsonRows.length > 0) {
                            let tblCount = 0;
                            for (const rawRow of jsonRows) {
                                const payload = this._buildRowPayload(targetTable, rawRow);
                                if (!payload) continue;
                                if (payload.id) {
                                    await window.DataStore.set(targetTable, payload.id, payload);
                                } else {
                                    await window.DataStore.insert(targetTable, payload);
                                }
                                restoredRecords++;
                                tblCount++;
                            }
                            if (tblCount > 0) restoredTables++;
                        }
                    }

                    this.recordBackupHistory('กู้คืนข้อมูล (Excel)', file.name, `กู้คืน ${restoredTables} ตาราง (${restoredRecords.toLocaleString()} รายการ)`, 'สำเร็จ (Success)');

                    Swal.fire({
                        icon: 'success',
                        title: 'กู้คืนข้อมูล Excel สำเร็จ!',
                        html: `อ่านและกู้คืนข้อมูล <strong>${restoredTables} ตาราง</strong> รวม <strong>${restoredRecords.toLocaleString()} รายการ</strong> สู่ฐานข้อมูลเรียบร้อยแล้ว`,
                        confirmButtonText: 'รีโหลดระบบทันที',
                        confirmButtonColor: '#10b981'
                    }).then(() => window.location.reload());
                } catch (err) {
                    this.recordBackupHistory('กู้คืนข้อมูล (Excel)', file.name, err.message, 'ผิดพลาด (Failed)');
                    Swal.fire({ icon: 'error', title: 'กู้คืนไฟล์ Excel ไม่สำเร็จ', text: err.message });
                }
            };
            reader.readAsArrayBuffer(file);
        }
    }

    // =========================================================================
    // 6. ล้างข้อมูลทุกตารางในระบบ (Factory Reset - เฉพาะ Admin)
    // =========================================================================
    async factoryResetAllTables() {
        const { value: confirmText } = await Swal.fire({
            title: '⚠️ ยืนยันการล้างข้อมูลทุกตารางในระบบ (Factory Reset)?',
            html: `
                <div class="text-left text-xs text-slate-300 space-y-2.5 p-3.5 bg-rose-950/40 rounded-xl border border-rose-800/80">
                    <p class="text-rose-300 font-bold">คำเตือนระดับสูงสุด: การดำเนินการนี้จะลบข้อมูลธุรกรรมทั้งหมด 12 ตารางออกจาก Supabase Cloud และ LocalStore ถาวร (บัญชีผู้ใช้ยังคงอยู่)</p>
                    <p>หากต้องการดำเนินการต่อ กรุณาพิมพ์คำว่า <code class="text-amber-400 font-mono font-bold">RESET</code> ในช่องด้านล่าง</p>
                </div>
            `,
            input: 'text',
            inputPlaceholder: 'พิมพ์ RESET เพื่อยืนยัน',
            icon: 'error',
            showCancelButton: true,
            confirmButtonText: '🧨 ยืนยันล้างข้อมูลทั้งหมด',
            cancelButtonText: 'ยกเลิก',
            confirmButtonColor: '#ef4444',
            cancelButtonColor: '#334155',
            inputValidator: (val) => {
                if (val !== 'RESET') return 'กรุณาพิมพ์คำว่า RESET ให้ถูกต้อง';
            }
        });

        if (confirmText === 'RESET') {
            Swal.fire({
                title: 'กำลังล้างข้อมูลทุกตาราง...',
                text: 'กำลังล้างเรคอร์ดใน Supabase Cloud และจัดเตรียมระบบเริ่มต้นใหม่',
                allowOutsideClick: false,
                didOpen: () => Swal.showLoading()
            });

            try {
                const tables = [
                    'influent_wastewater',
                    'electricity_consumption',
                    'preliminary_water_quality',
                    'quarterly_water_quality',
                    'machinery_inspection',
                    'maintenance_records',
                    'equipment_ref',
                    'risk_management',
                    'incident_records',
                    'monthly_reports',
                    'report_storage',
                    'treatment_manuals'
                ];

                for (const t of tables) {
                    await window.DataStore.clearTable(t);
                }

                this.recordBackupHistory('ล้างข้อมูล (Factory Reset)', 'All Tables', 'ล้างข้อมูล 12 ตารางธุรกรรมเริ่มต้นใหม่', 'สำเร็จ (Success)');

                Swal.fire({
                    icon: 'success',
                    title: 'ล้างข้อมูลทุกตารางเรียบร้อยแล้ว!',
                    text: 'ระบบได้ถูกรีเซ็ตพร้อมใช้งานใหม่',
                    timer: 2000,
                    showConfirmButton: false
                });

                setTimeout(() => window.location.reload(), 1500);
            } catch (err) {
                Swal.fire({ icon: 'error', title: 'ล้างข้อมูลไม่สำเร็จ', text: err.message });
            }
        }
    }

    // =========================================================================
    // 7. ประวัติการสำรองข้อมูล (Backup History Management)
    // =========================================================================
    recordBackupHistory(type, filename, details, status) {
        try {
            let history = JSON.parse(localStorage.getItem(this.backupHistoryKey) || '[]');
            const newRecord = {
                id: 'bk-' + Date.now(),
                timestamp: new Date().toISOString(),
                type,
                filename,
                details,
                status
            };
            history.unshift(newRecord);
            if (history.length > 50) history = history.slice(0, 50);
            localStorage.setItem(this.backupHistoryKey, JSON.stringify(history));
            this.renderBackupHistory();
        } catch (e) {
            console.warn('Could not save backup history:', e);
        }
    }

    renderBackupHistory() {
        const tbody = document.getElementById('table-backup-history-body');
        if (!tbody) return;

        let history = [];
        try {
            history = JSON.parse(localStorage.getItem(this.backupHistoryKey) || '[]');
        } catch (e) {
            history = [];
        }

        const searchVal = (document.getElementById('filter-backup-search')?.value || '').trim().toLowerCase();
        const startDate = document.getElementById('filter-backup-start-date')?.value || '';
        const endDate = document.getElementById('filter-backup-end-date')?.value || '';
        const yearVal = document.getElementById('filter-backup-year')?.value || 'all';
        const monthVal = document.getElementById('filter-backup-month')?.value || 'all';
        const sortOrder = document.getElementById('filter-backup-sort-order')?.value || 'date_desc';

        let filtered = [...history];
        if (searchVal) {
            filtered = filtered.filter(item =>
                `${item.type} ${item.filename} ${item.details} ${item.status}`.toLowerCase().includes(searchVal)
            );
        }
        const hasDate = Boolean(startDate || endDate || (yearVal && yearVal !== 'all') || (monthVal && monthVal !== 'all'));
        if (hasDate && window.App && window.App.matchDateFilter) {
            filtered = filtered.filter(item => window.App.matchDateFilter(item.timestamp, { startDate, endDate, year: yearVal, month: monthVal }));
        }
        if (sortOrder === 'date_asc') {
            filtered.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
        } else {
            filtered.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        }

        const badge = document.getElementById('backup-total-count-badge');
        if (badge) badge.textContent = filtered.length.toLocaleString('th-TH');

        if (!filtered || filtered.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="5" class="text-center py-6 text-slate-500 text-xs italic">
                        <i class="fa-solid fa-database mr-1.5"></i> ยังไม่มีประวัติการสำรองข้อมูล
                    </td>
                </tr>
            `;
            return;
        }

        tbody.innerHTML = filtered.map(item => {
            const isSuccess = String(item.status || '').includes('สำเร็จ') || String(item.status || '').includes('Success');
            const statusBadge = isSuccess
                ? `<span class="badge bg-emerald-950/80 text-emerald-400 border border-emerald-500/40 text-[11px] py-0.5 px-2.5 rounded-full"><i class="fa-solid fa-check mr-1"></i>${this._esc(item.status)}</span>`
                : `<span class="badge bg-rose-950/80 text-rose-400 border border-rose-500/40 text-[11px] py-0.5 px-2.5 rounded-full"><i class="fa-solid fa-xmark mr-1"></i>${this._esc(item.status)}</span>`;

            return `
                <tr class="hover:bg-slate-800/40 transition-colors">
                    <td class="font-mono text-xs text-slate-300">${this._esc(window.App ? window.App.formatDateTime(item.timestamp) : item.timestamp)}</td>
                    <td><span class="badge bg-slate-800 text-cyan-300 border border-cyan-800/50 text-[11px] py-0.5 px-2 font-bold">${this._esc(item.type)}</span></td>
                    <td class="font-mono text-xs text-white font-medium">${this._esc(item.filename)}</td>
                    <td class="text-xs text-slate-300">${this._esc(item.details)}</td>
                    <td class="text-center">${statusBadge}</td>
                </tr>
            `;
        }).join('');
    }

    clearBackupHistory() {
        Swal.fire({
            title: 'ต้องการล้างประวัติการสำรองข้อมูลหรือไม่?',
            icon: 'question',
            showCancelButton: true,
            confirmButtonText: 'ล้างประวัติ',
            cancelButtonText: 'ยกเลิก',
            confirmButtonColor: '#ef4444',
            cancelButtonColor: '#334155'
        }).then((res) => {
            if (res.isConfirmed) {
                localStorage.removeItem(this.backupHistoryKey);
                this.renderBackupHistory();
                Swal.fire({ icon: 'success', title: 'ล้างประวัติเรียบร้อย', timer: 1200, showConfirmButton: false });
            }
        });
    }

    // =========================================================================
    // 8. ดาวน์โหลดไฟล์แม่แบบ Excel (.xlsx) สำหรับแต่ละโมดูล
    // =========================================================================
    downloadModuleTemplate(moduleType) {
        const templates = {
            influent: {
                filename: 'แม่แบบ_บันทึกน้ำเสียเข้า_รพ.๕๐พรรษา.xlsx',
                sheetName: 'น้ำเสียเข้าสู่ระบบ',
                sample: [
                    {
                        'วัน-เวลาที่บันทึก (YYYY-MM-DD HH:mm)': '2026-12-01 08:30',
                        'แหล่งที่มาของน้ำ': 'รวมทุกอาคารโรงพยาบาล',
                        'เลขมิเตอร์เริ่มต้น': 465138.51,
                        'เลขมิเตอร์วันนี้': 465404.46,
                        'น้ำใช้น้ำประปา (ลบ.ม.)': 265.95,
                        'การใช้น้ำบาดาล (ลบ.ม.)': 53.19,
                        'ปริมาณน้ำเสีย 80% (ลบ.ม.)': 255.31,
                        'ผู้บันทึก': 'แสงตะวัน ชาวเขา',
                        'หมายเหตุ': 'เริ่มคำนวณน้ำบาดาล 20% ตั้งแต่ 1 ธ.ค. 2569'
                    }
                ]
            },
            electricity: {
                filename: 'แม่แบบ_บันทึกการใช้ไฟฟ้า_รพ.๕๐พรรษา.xlsx',
                sheetName: 'การใช้ไฟฟ้า',
                sample: [
                    {
                        'วัน-เวลาที่บันทึก (YYYY-MM-DD HH:mm)': '2026-12-01 08:30',
                        'เลขมิเตอร์เริ่มต้น': 46810.00,
                        'เลขมิเตอร์วันนี้': 47120.00,
                        'อัตราค่าไฟฟ้าต่อหน่วย (บาท)': 4.50,
                        'ผู้บันทึก': 'แสงตะวัน ชาวเขา',
                        'หมายเหตุ': 'เครื่องเติมอากาศเดิน 24 ชม.'
                    }
                ]
            },
            water_quality: {
                filename: 'แม่แบบ_ตรวจวัดคุณภาพน้ำเบื้องต้น_รพ.๕๐พรรษา.xlsx',
                sheetName: 'คุณภาพน้ำ',
                sample: [
                    {
                        'วัน-เวลาที่บันทึก (YYYY-MM-DD HH:mm)': '2026-12-01 09:00',
                        'จุดเก็บตัวอย่าง': 'จุดปลายท่อออกจากระบบบำบัด',
                        'pH (5.5-9.0)': 7.35,
                        'DO (2.0-4.0 mg/L)': 3.40,
                        'TDS (<=500 mg/L)': 325.0,
                        'คลอรีนอิสระ (1.0-2.0 mg/L)': 1.50,
                        'ตะกอน VS30 (<=300 mL/L)': 175.0,
                        'ผู้ตรวจสอบ': 'แสงตะวัน ชาวเขา',
                        'หมายเหตุ': 'ผลตรวจปกติ'
                    }
                ]
            },
            machinery: {
                filename: 'แม่แบบ_ตรวจเช็คเครื่องจักร_รพ.๕๐พรรษา.xlsx',
                sheetName: 'ตรวจเครื่องจักร',
                sample: [
                    {
                        'วัน-เวลาที่ตรวจ (YYYY-MM-DD HH:mm)': '2026-12-01 08:00',
                        'รายการอุปกรณ์ที่ตรวจ (คั่นด้วยจุลภาค)': 'ความสะอาดอาคาร, เครื่องสูบน้ำ SP 1, เครื่องสูบน้ำ SP 2, เครื่องสูบน้ำ SP 3, เครื่องเติมอากาศ B1, เครื่องเติมอากาศ B2, เครื่องเติมอากาศ B3',
                        'สถานะ (ปกติทุกรายการ / ผิดปกติ 1 รายการ)': 'ปกติทุกรายการ',
                        'อุปกรณ์ที่ผิดปกติ': '',
                        'สาเหตุ': '',
                        'วิธีแก้ไข': '',
                        'ผู้ตรวจเช็ค': 'แสงตะวัน ชาวเขา',
                        'หมายเหตุ': 'ตรวจเช็คประจำวัน'
                    }
                ]
            },
            maintenance: {
                filename: 'แม่แบบ_บันทึกงานซ่อมบำรุง_รพ.๕๐พรรษา.xlsx',
                sheetName: 'ซ่อมบำรุง',
                sample: [
                    {
                        'วัน-เวลาที่ซ่อม (YYYY-MM-DD HH:mm)': '2026-12-01 10:30',
                        'สถานที่': 'บ่อเติมอากาศ Aeration Tank',
                        'อุปกรณ์': 'เครื่องเติมอากาศ B1',
                        'ประเภทงาน (ตรวจสอบ/ป้องกัน/แก้ไข/ซ่อมบำรุง)': 'ป้องกัน',
                        'ปัญหาที่พบ': 'บำรุงรักษาเชิงป้องกันตามรอบ 6 เดือน',
                        'วิธีการแก้ไข': 'เปลี่ยนถ่ายน้ำมันหล่อลื่นเกียร์และอัดจาระบี',
                        'ผลการซ่อม': 'ทำงานปกติ',
                        'ค่าใช้จ่าย (บาท)': 3500.00,
                        'ผู้ดำเนินการ': 'แสงตะวัน ชาวเขา',
                        'หมายเหตุ': 'เรียบร้อย'
                    }
                ]
            },
            risk: {
                filename: 'แม่แบบ_บริหารความเสี่ยง_รพ.๕๐พรรษา.xlsx',
                sheetName: 'ความเสี่ยง',
                sample: [
                    {
                        'วัน-เวลาที่บันทึก (YYYY-MM-DD HH:mm)': '2026-12-01 10:00',
                        'ชื่อความเสี่ยง': 'ความเสี่ยงไฟฟ้าดับในโรงพยาบาลกระทบระบบบำบัดน้ำเสีย',
                        'ระดับความรุนแรง (ต่ำ/กลาง/ปานกลาง/สูง/สูงมาก)': 'สูง',
                        'ผลกระทบ': 'เครื่องเติมอากาศหยุดทำงาน จุลินทรีย์ขาดออกซิเจน',
                        'โอกาสเกิด (ต่ำ/กลาง/ปานกลาง/สูง)': 'ปานกลาง',
                        'แผนป้องกันและแก้ไข': 'เชื่อมต่อระบบไฟฟ้าฉุกเฉิน Generator Backup',
                        'สถานะ (ควบคุมได้ / กำลังดำเนินการ)': 'ควบคุมได้',
                        'ผู้รับผิดชอบ': 'แสงตะวัน ชาวเขา'
                    }
                ]
            },
            equipment: {
                filename: 'แม่แบบ_ฐานข้อมูลอุปกรณ์_รพ.๕๐พรรษา.xlsx',
                sheetName: 'อุปกรณ์และเครื่องจักร',
                sample: [
                    {
                        'ชื่ออุปกรณ์ / เครื่องจักร': 'เครื่องสูบน้ำ SP 1',
                        'ยี่ห้อ': 'ShinMaywa Pump',
                        'รุ่น': 'CVC651-P65',
                        'เลขครุภัณฑ์': 'พ.50/66-001',
                        'ชนิดอุปกรณ์': 'ปั๊มมาตรฐานแบบจุ่มใต้น้ำ',
                        'หมวดหมู่ระบบ': 'ระบบสูบน้ำ',
                        'ขนาด / พิกัดสเปก': 'ขนาดมอเตอร์ 1.5 KW 380V 3 เฟส',
                        'อายุการใช้งาน': '4 - 10 ปี',
                        'สถานที่ / จุดติดตั้งอุปกรณ์': 'บ่อรวบรวมน้ำเสีย บ่อสูบ 1',
                        'วิธีการใช้งาน': 'เดินเครื่องสลับตัวไม่เกิน 12 ชม./วัน',
                        'ประวัติการซ่อมบำรุง': 'เปลี่ยนแมคคานิคอลซีล มิ.ย. 2569',
                        'สถานะ (พร้อมใช้งาน / อยู่ระหว่างซ่อมบำรุง / ชำรุด/รอซ่อม / สำรองพร้อมใช้งาน)': 'พร้อมใช้งาน'
                    }
                ]
            },
            monthly_report: {
                filename: 'แม่แบบ_รายงานประจำเดือน_รพ.๕๐พรรษา.xlsx',
                sheetName: 'รายงานประจำเดือน',
                sample: [
                    {
                        'เดือน (YYYY-MM)': '2026-12',
                        'การใช้น้ำทั้งหมด (ลบ.ม.)': 9890.00,
                        'ปริมาณน้ำเสีย 80% (ลบ.ม.)': 7912.00,
                        'หน่วยไฟฟ้ารวม (kWh)': 2850.00,
                        'ค่าไฟฟ้ารวม (บาท)': 12825.00,
                        'อัตราผ่านเกณฑ์คุณภาพน้ำ (%)': 100.0,
                        'หมายเหตุ': 'ผลการดำเนินงานปกติ (รวมน้ำประปาและน้ำบาดาล)'
                    }
                ]
            },
            documents: {
                filename: 'แม่แบบ_คลังเอกสารและSOP_รพ.๕๐พรรษา.xlsx',
                sheetName: 'คลังเอกสาร',
                sample: [
                    {
                        'วันที่เอกสาร (YYYY-MM-DD)': '2026-12-01',
                        'ชื่อเอกสาร / รายงาน': 'รายงานระบบบำบัดน้ำเสีย (ทส.2) ประจำเดือนธันวาคม 2569',
                        'หมวดหมู่เอกสาร': 'รายงานระบบบำบัดน้ำเสีย(ทส.2)ส่งกระทรวงทรัพยากรธรรมชาติและสิ่งแวดล้อม',
                        'ลิงก์ไฟล์เอกสาร': 'https://example.com/report.pdf',
                        'ขนาดไฟล์': '2.1 MB',
                        'ผู้อัปโหลด': 'แสงตะวัน ชาวเขา'
                    }
                ]
            },
            users: {
                filename: 'แม่แบบ_ข้อมูลผู้ใช้งานระบบ_รพ.๕๐พรรษา.xlsx',
                sheetName: 'ผู้ใช้งานระบบ',
                sample: [
                    {
                        'ชื่อผู้ใช้งาน (Username)': 'operator01',
                        'รหัสผ่าน': '123456',
                        'ชื่อ-นามสกุล': 'นายสมบูรณ์ พร้อมเพรียง',
                        'บทบาท (admin / user)': 'user',
                        'หน่วยงาน/กลุ่มงาน': 'หน่วยบำบัดน้ำเสีย',
                        'สถานะ (active / inactive)': 'active'
                    }
                ]
            }
        };

        const cleanType = String(moduleType || '').replace(/-/g, '_');
        let tpl = templates[cleanType];
        if (!tpl) {
            if (cleanType.includes('equip')) tpl = templates.equipment;
            else if (cleanType.includes('risk') || cleanType.includes('incident')) tpl = templates.risk;
            else if (cleanType.includes('water') || cleanType.includes('quality')) tpl = templates.water_quality;
            else if (cleanType.includes('user')) tpl = templates.users;
            else if (cleanType.includes('doc')) tpl = templates.documents;
            else if (cleanType.includes('month')) tpl = templates.monthly_report;
            else tpl = templates.influent;
        }

        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.json_to_sheet(tpl.sample);
        XLSX.utils.book_append_sheet(wb, ws, tpl.sheetName);
        XLSX.writeFile(wb, tpl.filename);

        Swal.fire({
            icon: 'success',
            title: 'ดาวน์โหลดแม่แบบสำเร็จ!',
            text: `ดาวน์โหลด ${tpl.filename} เรียบร้อยแล้ว`,
            timer: 1500,
            showConfirmButton: false
        });
    }

    extractRowDate(row, defaultVal = null, returnDateOnly = false) {
        const raw = row['วัน-เวลาที่บันทึก (YYYY-MM-DD HH:mm)'] ||
            row['วัน-เวลาที่ตรวจ (YYYY-MM-DD HH:mm)'] ||
            row['วัน-เวลาที่ซ่อม (YYYY-MM-DD HH:mm)'] ||
            row['วันที่เอกสาร (YYYY-MM-DD)'] ||
            row['วันที่เก็บตัวอย่าง'] ||
            row['วัน-เวลาเกิดเหตุ'] ||
            row['วัน-เวลาที่บันทึก'] ||
            row['วัน-เวลาตรวจ'] ||
            row['วัน-เวลา'] ||
            row['วันที่เอกสาร'] ||
            row['วันที่'] ||
            row['วันเวลา'] ||
            row['recorded_at'] ||
            row['sampling_date'] ||
            row['report_date'] ||
            row['incident_date'] ||
            row['date'] ||
            row['created_at'] ||
            defaultVal;
        return window.App.parseDateSmart(raw, returnDateOnly);
    }

    // ดึงเฉพาะ ID ที่แท้จริงเท่านั้น ห้ามนำลำดับแถว ('ลำดับ', 'No', '#') มาเป็น UUID!
    extractRowId(row) {
        const rawId = row['id'] !== undefined ? row['id'] : row['ID'];
        if (rawId === undefined || rawId === null) return undefined;
        const s = String(rawId).trim();
        if (!s || /^\d+$/.test(s)) return undefined;
        return s;
    }

    // =========================================================================
    // 9. นำเข้าไฟล์ Excel หรือ CSV เข้าสู่โมดูลที่เลือก
    // =========================================================================
    async importModuleExcelOrCSV(file, moduleType, onSuccess) {
        if (!file) return;
        Swal.fire({ title: 'กำลังประมวลผลและนำเข้าข้อมูล...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

        const cleanMod = String(moduleType || '').replace(/-/g, '_');

        const resolveTargetTable = (row) => {
            if (cleanMod === 'influent') return 'influent_wastewater';
            if (cleanMod === 'electricity') return 'electricity_consumption';
            if (cleanMod === 'water_quality') {
                if (window.WaterQualityModule && window.WaterQualityModule.activeTab === 'quarterly') {
                    return 'quarterly_water_quality';
                }
                if (row['BOD (<=20)'] !== undefined || row['bod'] !== undefined || row['sampling_date'] !== undefined) {
                    return 'quarterly_water_quality';
                }
                return 'preliminary_water_quality';
            }
            if (cleanMod === 'quarterly_water_quality') return 'quarterly_water_quality';
            if (cleanMod === 'machinery') return 'machinery_inspection';
            if (cleanMod === 'maintenance') return 'maintenance_records';
            if (cleanMod === 'risk' || cleanMod === 'risk_incident') {
                if (window.RiskIncidentModule && window.RiskIncidentModule.activeTab === 'incident') {
                    return 'incident_records';
                }
                if (row['ประเภทเหตุการณ์'] !== undefined || row['incident_type'] !== undefined) {
                    return 'incident_records';
                }
                return 'risk_management';
            }
            if (cleanMod === 'incident') return 'incident_records';
            if (cleanMod === 'equipment' || cleanMod === 'equipment_ref') return 'equipment_ref';
            if (cleanMod === 'monthly_report' || cleanMod === 'monthly_reports') return 'monthly_reports';
            if (cleanMod === 'documents') {
                if (window.DocumentsModule && window.DocumentsModule.activeTab === 'manuals') {
                    return 'treatment_manuals';
                }
                return 'report_storage';
            }
            if (cleanMod === 'users' || cleanMod === 'users_admin') return 'users';
            return null;
        };

        const reader = new FileReader();
        reader.onload = async (e) => {
            try {
                const data = new Uint8Array(e.target.result);
                const workbook = XLSX.read(data, { type: 'array' });
                const firstSheetName = workbook.SheetNames[0];
                const worksheet = workbook.Sheets[firstSheetName];
                const rows = XLSX.utils.sheet_to_json(worksheet);

                if (!rows || rows.length === 0) {
                    throw new Error('ไม่พบข้อมูลในไฟล์ Excel/CSV');
                }

                let importedCount = 0;
                let cloudOkCount = 0;
                let localOnlyCount = 0;

                for (const row of rows) {
                    const targetTable = resolveTargetTable(row);
                    if (!targetTable) continue;
                    const payload = this._buildRowPayload(targetTable, row);
                    if (!payload) continue;

                    const res = payload.id
                        ? await window.DataStore.set(targetTable, payload.id, payload)
                        : await window.DataStore.insert(targetTable, payload);

                    importedCount++;
                    if (res && res.savedSupabase) cloudOkCount++;
                    else localOnlyCount++;
                }

                if (importedCount === 0) {
                    throw new Error('ไม่พบแถวข้อมูลที่ถูกต้องตามโครงสร้างของโมดูลนี้');
                }

                Swal.fire({
                    icon: localOnlyCount > 0 && cloudOkCount === 0 ? 'warning' : 'success',
                    title: 'นำเข้าข้อมูลสำเร็จ!',
                    html: `นำเข้าข้อมูลทั้งหมด <strong>${importedCount}</strong> รายการ${cloudOkCount > 0 ? `<br><span class="text-xs text-emerald-400">ซิงค์ขึ้น Supabase Cloud: ${cloudOkCount} รายการ</span>` : ''}${localOnlyCount > 0 ? `<br><span class="text-xs text-amber-400">บันทึกในเครื่อง (รอซิงค์): ${localOnlyCount} รายการ</span>` : ''}`,
                    timer: 2500,
                    showConfirmButton: true,
                    confirmButtonColor: '#10b981'
                });

                if (onSuccess) await onSuccess();
                if (window.DashboardModule && typeof window.DashboardModule.render === 'function') {
                    window.DashboardModule.render();
                }
            } catch (err) {
                Swal.fire({
                    icon: 'error',
                    title: 'ไม่สามารถนำเข้าข้อมูลได้',
                    text: err.message
                });
            }
        };
        reader.readAsArrayBuffer(file);
    }

    // =========================================================================
    // 10. ส่งออก CSV สำหรับแต่ละตาราง
    // =========================================================================
    exportModuleCSV(filename, dataRows) {
        if (!dataRows || dataRows.length === 0) {
            Swal.fire({ icon: 'info', title: 'ไม่มีข้อมูลสำหรับส่งออก CSV' });
            return;
        }

        const cleanRows = dataRows.map(row => {
            const cleanRow = {};
            for (const [k, v] of Object.entries(row)) {
                cleanRow[k] = this.sanitizeExcelCell(v);
            }
            return cleanRow;
        });

        const ws = XLSX.utils.json_to_sheet(cleanRows);
        const csv = XLSX.utils.sheet_to_csv(ws);
        const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.setAttribute('download', `${filename}_${this._todayISO()}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(link.href), 5000);

        Swal.fire({ icon: 'success', title: 'ส่งออก CSV สำเร็จ!', timer: 1500, showConfirmButton: false });
    }

    // =========================================================================
    // 11. ล้างข้อมูลเฉพาะโมดูล (พร้อม SweetAlert2 Confirm)
    // =========================================================================
    async clearModuleData(moduleType, tableName, onSuccess) {
        const cleanMod = String(moduleType || '').replace(/-/g, '_');
        const result = await Swal.fire({
            title: 'ยืนยันการล้างข้อมูลในตารางนี้?',
            text: 'ข้อมูลทั้งหมดในหน้านี้จะถูกลบออกจากฐานข้อมูลและไม่สามารถเรียกคืนได้!',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#ef4444',
            cancelButtonColor: '#334155',
            confirmButtonText: 'ยืนยันลบทั้งหมด',
            cancelButtonText: 'ยกเลิก'
        });

        if (result.isConfirmed) {
            Swal.fire({
                title: 'กำลังล้างข้อมูล...',
                allowOutsideClick: false,
                didOpen: () => Swal.showLoading()
            });

            await window.DataStore.clearTable(tableName);

            if (cleanMod === 'water_quality') {
                await window.DataStore.clearTable('quarterly_water_quality');
            } else if (cleanMod === 'risk' || cleanMod === 'risk_incident') {
                await window.DataStore.clearTable('incident_records');
            } else if (cleanMod === 'documents') {
                await window.DataStore.clearTable('treatment_manuals');
            }

            Swal.fire({
                icon: 'success',
                title: 'ล้างข้อมูลเรียบร้อยแล้ว',
                timer: 1200,
                showConfirmButton: false
            });

            if (onSuccess) await onSuccess();
            if (window.DashboardModule && typeof window.DashboardModule.render === 'function') {
                window.DashboardModule.render();
            }
        }
    }

    // =========================================================================
    // 12. นำเข้าไฟล์ข้อมูล JSON
    // =========================================================================
    async handleFileImport(e) {
        const file = e.target.files[0];
        if (!file) return;
        e.target.value = '';

        const reader = new FileReader();
        reader.onload = async (event) => {
            try {
                const parsed = JSON.parse(event.target.result);
                await window.DataStore.importData(parsed);
                Swal.fire({
                    icon: 'success',
                    title: 'นำเข้าข้อมูลสำเร็จ!',
                    timer: 1500,
                    showConfirmButton: false
                });
                setTimeout(() => window.location.reload(), 1500);
            } catch (err) {
                Swal.fire({ icon: 'error', title: 'ไฟล์ JSON ไม่ถูกต้อง', text: err.message });
            }
        };
        reader.readAsText(file);
    }

    // =========================================================================
    // 13. ดึงข้อมูลตัวอย่างดั้งเดิมสมบูรณ์ครบทุกหน้า (Restore & Seed Original Data)
    // =========================================================================
    async seedSampleData() {
        const result = await Swal.fire({
            title: 'ดึงข้อมูลตัวอย่างตั้งต้นทั้งหมด?',
            html: `ระบบจะทำการโหลดข้อมูลดั้งเดิมที่สมบูรณ์แบบครบทั้ง <strong>13 หมวดหมู่</strong>:<br>
                   <ul class="text-left text-xs text-slate-300 mt-2 space-y-1 pl-4">
                       <li>💧 บันทึกน้ำเสียเข้าระบบ (พร้อมรองรับน้ำบาดาล)</li>
                       <li>⚡ การใช้พลังงานไฟฟ้า &amp; ค่าไฟ</li>
                       <li>🧪 ผลตรวจคุณภาพน้ำ DO, BOD, pH, SS</li>
                       <li>⚙️ ตรวจสอบเครื่องจักร &amp; ระบบเติมอากาศ</li>
                       <li>🛠️ ประวัติงานซ่อมบำรุง PM/CM</li>
                       <li>📦 ฐานข้อมูลอุปกรณ์อ้างอิง</li>
                       <li>🛡️ บันทึกความเสี่ยง &amp; อุบัติการณ์</li>
                       <li>📑 รายงานสรุปรายเดือน &amp; คลังเอกสาร SOP</li>
                       <li>👥 บัญชีผู้ใช้งานระบบ &amp; Super Admin</li>
                   </ul>`,
            icon: 'question',
            showCancelButton: true,
            confirmButtonText: '<i class="fa-solid fa-wand-magic-sparkles mr-1"></i> ยืนยันดึงข้อมูล',
            cancelButtonText: 'ยกเลิก',
            confirmButtonColor: '#10b981',
            cancelButtonColor: '#64748b'
        });

        if (!result.isConfirmed) return;

        Swal.fire({
            title: 'กำลังดึงและประมวลผลข้อมูล...',
            text: 'กรุณารอสักครู่ กำลังจัดโครงสร้างข้อมูลทุกตาราง',
            allowOutsideClick: false,
            didOpen: () => Swal.showLoading()
        });

        try {
            const rawSample = window.SAMPLE_DATABASE || (typeof SAMPLE_DATABASE !== 'undefined' ? SAMPLE_DATABASE : {});
            const cleanedDb = {};

            for (const [tbl, rows] of Object.entries(rawSample)) {
                if (!Array.isArray(rows)) continue;
                const seenIds = new Set();
                cleanedDb[tbl] = rows.map(r => {
                    const copy = { ...r };
                    if (copy.id && seenIds.has(String(copy.id))) {
                        copy.id = window.DataStore?.generateUUID ? window.DataStore.generateUUID() : `${copy.id}-${Math.random().toString(36).slice(2, 6)}`;
                    }
                    if (copy.id) seenIds.add(String(copy.id));
                    return copy;
                });
            }

            if (window.DataStore) {
                localStorage.setItem('wwtp_sample_data_seeded', 'true');
                window.DataStore.saveLocalDatabase(cleanedDb);

                if (window.DataStore.supabaseClient && window.DataStore.isSupabaseConnected) {
                    for (const [tbl, rows] of Object.entries(cleanedDb)) {
                        if (!Array.isArray(rows) || rows.length === 0) continue;
                        try {
                            const sanitized = rows.map(r => {
                                const clean = window.DataStore.sanitizePayload ? window.DataStore.sanitizePayload(tbl, r) : { ...r };
                                // หาก ID ไม่ใช่ UUID มาตรฐาน ลบออกให้ DB สร้างหรือใช้ insert ปกติ
                                if (clean.id && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(clean.id))) {
                                    delete clean.id;
                                }
                                return clean;
                            });
                            await window.DataStore.supabaseClient.from(tbl).insert(sanitized);
                        } catch (e) {
                            console.warn(`Cloud seed notice for ${tbl}:`, e);
                        }
                    }
                }

                if (window.DataStore.logAction) {
                    window.DataStore.logAction('ดึงข้อมูลตัวอย่าง', 'ดึงชุดข้อมูลตั้งต้นของ รพ.๕๐ พรรษาฯ ครบทุกตาราง');
                }
            }

            if (window.DashboardModule) await window.DashboardModule.init();
            if (window.InfluentModule) await window.InfluentModule.loadData();
            if (window.ElectricityModule) await window.ElectricityModule.loadData();
            if (window.WaterQualityModule) await window.WaterQualityModule.loadData();
            if (window.MachineryModule) await window.MachineryModule.loadData();
            if (window.MaintenanceModule) await window.MaintenanceModule.loadData();
            if (window.EquipmentRefModule) await window.EquipmentRefModule.loadData();
            if (window.RiskIncidentModule) await window.RiskIncidentModule.loadData();
            if (window.MonthlyReportModule) await window.MonthlyReportModule.loadData();
            if (window.DocumentsModule) await window.DocumentsModule.loadData();
            if (window.UsersAdminModule) await window.UsersAdminModule.loadData();

            await Swal.fire({
                icon: 'success',
                title: 'ดึงข้อมูลดั้งเดิมสำเร็จครบถ้วน!',
                text: 'ข้อมูลในทุกๆ หน้าจอ แดชบอร์ด ตาราง และสถิติกลับมาสมบูรณ์ 100% แล้ว',
                confirmButtonColor: '#10b981'
            });
        } catch (err) {
            console.error('Seed error:', err);
            Swal.fire({
                icon: 'error',
                title: 'เกิดข้อผิดพลาด',
                text: err.message || 'ไม่สามารถดึงข้อมูลได้',
                confirmButtonColor: '#f43f5e'
            });
        }
    }

    // =========================================================================
    // 14. ล้างข้อมูลทั้งหมดในระบบ (Clear All Operational Data - Cloud + Local)
    // =========================================================================
    async clearAllData() {
        const result = await Swal.fire({
            title: 'ต้องการล้างข้อมูลทั้งหมด?',
            text: 'ข้อมูลในตารางปฏิบัติงานทั้งหมด 12 ตารางจะถูกลบออกจากทั้ง Supabase Cloud และแคชในเครื่อง (ยกเว้นบัญชีผู้ใช้งาน)',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'ยืนยันล้างข้อมูล',
            cancelButtonText: 'ยกเลิก',
            confirmButtonColor: '#f43f5e',
            cancelButtonColor: '#64748b'
        });

        if (!result.isConfirmed) return;

        Swal.fire({ title: 'กำลังล้างข้อมูลทั้งหมด...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

        try {
            const tables = [
                'influent_wastewater',
                'electricity_consumption',
                'preliminary_water_quality',
                'quarterly_water_quality',
                'machinery_inspection',
                'maintenance_records',
                'equipment_ref',
                'risk_management',
                'incident_records',
                'monthly_reports',
                'report_storage',
                'treatment_manuals'
            ];

            if (window.DataStore) {
                localStorage.removeItem('wwtp_sample_data_seeded');
                for (const t of tables) {
                    await window.DataStore.clearTable(t);
                }
            }

            if (window.DashboardModule) await window.DashboardModule.render();
            if (window.InfluentModule) await window.InfluentModule.loadData();
            if (window.ElectricityModule) await window.ElectricityModule.loadData();
            if (window.WaterQualityModule) await window.WaterQualityModule.loadData();
            if (window.MachineryModule) await window.MachineryModule.loadData();
            if (window.MaintenanceModule) await window.MaintenanceModule.loadData();
            if (window.EquipmentRefModule) await window.EquipmentRefModule.loadData();
            if (window.RiskIncidentModule) await window.RiskIncidentModule.loadData();
            if (window.MonthlyReportModule) await window.MonthlyReportModule.loadData();
            if (window.DocumentsModule) await window.DocumentsModule.loadData();
            if (window.UsersAdminModule) await window.UsersAdminModule.loadData();

            Swal.fire({
                icon: 'info',
                title: 'ล้างข้อมูลเรียบร้อย',
                text: 'ลบข้อมูลปฏิบัติงานทั้งหมดออกจากระบบเรียบร้อยแล้ว',
                confirmButtonColor: '#10b981'
            });
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'ล้างข้อมูลไม่สำเร็จ', text: err.message });
        }
    }

    // =========================================================================
    // 15. ส่งออก/พรีวิวรายงานสรุปประจำเดือนรายฉบับ (PDF / Print)
    // =========================================================================
    async exportSingleMonthlyPDF(id) {
        let item = null;
        if (window.MonthlyReportModule && window.MonthlyReportModule.items) {
            item = window.MonthlyReportModule.items.find(x => String(x.id) === String(id));
        }
        if (!item && window.DataStore) {
            item = await window.DataStore.getById('monthly_reports', id);
        }
        if (!item) {
            Swal.fire({ icon: 'warning', title: 'ไม่พบข้อมูลรายงานประจำเดือนนี้' });
            return;
        }

        const modal = document.getElementById('modal-document-preview');
        const sheet = document.getElementById('document-preview-printable-sheet');
        if (!modal || !sheet) {
            window.print();
            return;
        }

        const monthStr = item.report_month || this._todayISO().slice(0, 7);
        const parts = monthStr.split('-');
        const y = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10);
        const thaiMonths = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
        const monthName = (!isNaN(m) && m >= 1 && m <= 12) ? thaiMonths[m - 1] : monthStr;
        const thaiYear = !isNaN(y) ? (y + 543) : '';
        const daysInMonth = (!isNaN(y) && !isNaN(m)) ? new Date(y, m, 0).getDate() : 30;

        const rawSupply = item.total_water_supply ?? item.total_water_m3;
        const rawWw = item.total_wastewater_inflow ?? item.wastewater_80_m3;
        const waterSupply = (rawSupply !== undefined && rawSupply !== null && !isNaN(parseFloat(rawSupply)))
            ? parseFloat(rawSupply)
            : (rawWw ? parseFloat((parseFloat(rawWw) / 0.80).toFixed(2)) : 0);
        const wastewater80 = (rawWw !== undefined && rawWw !== null && !isNaN(parseFloat(rawWw)))
            ? parseFloat(rawWw)
            : parseFloat((waterSupply * 0.80).toFixed(2));
        const kwh = parseFloat(item.total_electricity_kwh ?? item.total_kwh) || 0;
        const cost = parseFloat(item.total_cost ?? item.total_cost_thb) || 0;

        const dailyWater = waterSupply / daysInMonth;
        const dailyWw = wastewater80 / daysInMonth;
        const dailyKwh = kwh / daysInMonth;

        // ใช้ค่าสัมประสิทธิ์จาก APP_CONFIG.carbonCreditFactors ให้ตรงกันทั้งระบบ
        const factors = (window.APP_CONFIG && window.APP_CONFIG.carbonCreditFactors) || {
            defaultWaterRecycleRate: 0.25,
            wastewaterTreatmentFactor: 0.65,
            recycledWaterFactor: 0.15,
            treeAbsorptionPerYear: 9.5
        };
        const recycledM3 = wastewater80 * factors.defaultWaterRecycleRate;
        const ghgAvoidedKg = (wastewater80 * factors.wastewaterTreatmentFactor) + (recycledM3 * factors.recycledWaterFactor);
        const co2eTons = ghgAvoidedKg / 1000;
        const treeCount = factors.treeAbsorptionPerYear > 0 ? Math.round(ghgAvoidedKg / factors.treeAbsorptionPerYear) : 0;

        const phVal = (item.avg_ph !== undefined && item.avg_ph !== null && item.avg_ph !== '') ? parseFloat(item.avg_ph) : null;
        const doVal = (item.avg_do !== undefined && item.avg_do !== null && item.avg_do !== '') ? parseFloat(item.avg_do) : null;
        const tdsVal = (item.avg_tds !== undefined && item.avg_tds !== null && item.avg_tds !== '') ? parseFloat(item.avg_tds) : null;
        const sedVal = (item.avg_sediment !== undefined && item.avg_sediment !== null && item.avg_sediment !== '') ? parseFloat(item.avg_sediment) : null;
        const clVal = (item.avg_chlorine !== undefined && item.avg_chlorine !== null && item.avg_chlorine !== '') ? parseFloat(item.avg_chlorine) : null;
        const passRate = (item.standard_pass_rate !== undefined && item.standard_pass_rate !== null && item.standard_pass_rate !== '')
            ? parseFloat(item.standard_pass_rate)
            : 0;

        const evalBadge = (val, isOk) => {
            if (val === null || isNaN(val)) return '<span class="px-2 py-0.5 rounded bg-slate-200 text-slate-600 text-[10px] font-bold">ไม่มีข้อมูล</span>';
            return isOk
                ? '<span class="badge-doc-pass">ผ่านเกณฑ์</span>'
                : '<span class="px-2 py-0.5 rounded bg-rose-100 text-rose-700 border border-rose-300 text-[10px] font-bold">เกินเกณฑ์</span>';
        };

        const currentUser = window.AuthService?.getCurrentUser();
        const authorName = (currentUser && (currentUser.full_name || currentUser.username)) || 'แสงตะวัน ชาวเขา';
        const now = new Date();
        const issueDate = `${now.getDate()} ${thaiMonths[now.getMonth()]} ${now.getFullYear() + 543}`;
        const docCode = `MREP-${monthStr}-${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}`;

        const passHeaderClass = passRate >= 90 ? 'badge-doc-pass' : 'px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 font-bold';

        sheet.innerHTML = `
            <div class="flex items-start justify-between pb-3.5 border-b border-slate-200 gap-4">
                <div class="flex items-center gap-3.5">
                    <div class="w-14 h-14 rounded-full border-2 border-emerald-600 p-1 flex items-center justify-center bg-emerald-50 shrink-0 shadow-sm">
                        <div class="w-full h-full rounded-full bg-emerald-600 text-white flex flex-col items-center justify-center font-bold">
                            <span class="text-xs leading-none font-extrabold">๕๐</span>
                            <span class="text-[8px] leading-none tracking-tighter">พรรษา</span>
                        </div>
                    </div>
                    <div>
                        <h1 class="text-base sm:text-lg font-black text-emerald-800 tracking-tight leading-snug">
                            ระบบบำบัดน้ำเสีย โรงพยาบาล ๕๐ พรรษา มหาวชิราลงกรณ
                        </h1>
                        <p class="text-[11px] sm:text-xs text-slate-600 font-medium mt-0.5 leading-relaxed">
                            รายงานสรุปผลการเดินระบบประจำเดือน ${this._esc(monthName)} พ.ศ. ${this._esc(thaiYear)} (${daysInMonth} วัน)
                        </p>
                    </div>
                </div>
                <div class="text-right shrink-0 text-[11px] text-slate-600 leading-snug">
                    <div>วันที่ออกเอกสาร: <strong class="text-slate-800 font-bold">${this._esc(issueDate)}</strong></div>
                    <div class="mt-0.5">ผู้ออกรายงาน: <strong class="text-slate-800 font-bold">${this._esc(authorName)}</strong></div>
                    <div class="mt-0.5">รหัสเอกสาร: <strong class="font-mono text-emerald-700 font-bold">${this._esc(docCode)}</strong></div>
                </div>
            </div>

            <div class="bg-slate-50 border-y border-emerald-600/30 px-3.5 py-1.5 rounded flex items-center justify-between mt-3.5 mb-4">
                <div class="font-bold text-slate-800 text-xs sm:text-sm flex items-center gap-2">
                    <i class="fa-solid fa-file-invoice text-emerald-600"></i>
                    <span>รายงานสรุปการเดินระบบประจำเดือน: ${this._esc(monthName)} ${this._esc(thaiYear)} (${this._esc(monthStr)})</span>
                </div>
                <div class="text-[11px] font-bold text-emerald-700 hidden sm:block">
                    GREEN &amp; CLEAN Hospital Standard
                </div>
            </div>

            <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
                <div class="doc-kpi-card doc-kpi-blue">
                    <div class="text-[11px] font-bold text-blue-800">การใช้น้ำทั้งหมด (ประปา+บาดาล)</div>
                    <div class="text-xl font-black text-blue-900 font-mono mt-1">${waterSupply.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} <span class="text-xs font-normal">ลบ.ม.</span></div>
                    <div class="text-[10px] text-blue-700 mt-0.5">เฉลี่ย <strong>${dailyWater.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong> ลบ.ม./วัน</div>
                </div>
                <div class="doc-kpi-card doc-kpi-blue">
                    <div class="text-[11px] font-bold text-sky-800">น้ำเสียรวม 80% เข้าระบบ</div>
                    <div class="text-xl font-black text-sky-900 font-mono mt-1">${wastewater80.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} <span class="text-xs font-normal">ลบ.ม.</span></div>
                    <div class="text-[10px] text-sky-700 mt-0.5">เฉลี่ย <strong>${dailyWw.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong> ลบ.ม./วัน</div>
                </div>
                <div class="doc-kpi-card doc-kpi-amber">
                    <div class="text-[11px] font-bold text-amber-800">การใช้ไฟฟ้า (kWh)</div>
                    <div class="text-xl font-black text-amber-900 font-mono mt-1">${kwh.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} <span class="text-xs font-normal">kWh</span></div>
                    <div class="text-[10px] text-amber-700 mt-0.5">เฉลี่ย <strong>${dailyKwh.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong> kWh/วัน</div>
                </div>
                <div class="doc-kpi-card doc-kpi-green">
                    <div class="text-[11px] font-bold text-emerald-800">ค่าไฟฟ้ารวมทั้งสิ้น</div>
                    <div class="text-xl font-black text-emerald-900 font-mono mt-1">฿${cost.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                    <div class="text-[10px] text-emerald-700 mt-0.5">ลดก๊าซ <strong>${co2eTons.toFixed(3)}</strong> tCO2e (${treeCount.toLocaleString('th-TH')} ต้น)</div>
                </div>
            </div>

            <div class="mb-4 border border-slate-200 rounded-lg overflow-hidden bg-white shadow-xs">
                <div class="bg-slate-50/80 px-3.5 py-2 border-b border-slate-200 flex items-center justify-between">
                    <div class="flex items-center gap-2">
                        <i class="fa-solid fa-flask-vial text-emerald-600 text-xs"></i>
                        <span class="font-bold text-slate-800 text-xs">ผลการตรวจสอบคุณภาพน้ำและเกณฑ์มาตรฐานน้ำทิ้ง</span>
                    </div>
                    <span class="${passHeaderClass} text-[10px]"><i class="fa-solid fa-circle-check"></i> ผ่านเกณฑ์ ${passRate.toFixed(1)}%</span>
                </div>
                <div class="overflow-x-auto">
                    <table class="doc-table-clean">
                        <thead>
                            <tr>
                                <th class="text-left">พารามิเตอร์ตรวจวัด</th>
                                <th class="text-center">ค่าเฉลี่ยประจำเดือน</th>
                                <th class="text-center">เกณฑ์มาตรฐาน สธ. / สวล.</th>
                                <th class="text-center">สถานะการประเมิน</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr>
                                <td class="font-medium text-slate-800">ความเป็นกรด-ด่าง (pH)</td>
                                <td class="text-center font-mono font-bold text-slate-800">${phVal !== null ? phVal.toFixed(2) : '-'}</td>
                                <td class="text-center text-slate-600">5.5 - 9.0</td>
                                <td class="text-center">${evalBadge(phVal, phVal !== null && phVal >= 5.5 && phVal <= 9.0)}</td>
                            </tr>
                            <tr>
                                <td class="font-medium text-slate-800">ออกซิเจนละลาย (DO)</td>
                                <td class="text-center font-mono font-bold text-slate-800">${doVal !== null ? `${doVal.toFixed(2)} mg/L` : '-'}</td>
                                <td class="text-center text-slate-600">2.0 - 4.0 mg/L</td>
                                <td class="text-center">${evalBadge(doVal, doVal !== null && doVal >= 2.0 && doVal <= 4.0)}</td>
                            </tr>
                            <tr>
                                <td class="font-medium text-slate-800">ของแข็งละลายน้ำทั้งหมด (TDS)</td>
                                <td class="text-center font-mono font-bold text-slate-800">${tdsVal !== null ? `${tdsVal.toFixed(1)} mg/L` : '-'}</td>
                                <td class="text-center text-slate-600">&le; 500 mg/L</td>
                                <td class="text-center">${evalBadge(tdsVal, tdsVal !== null && tdsVal <= 500)}</td>
                            </tr>
                            <tr>
                                <td class="font-medium text-slate-800">ปริมาตรตะกอน 30 นาที (VS30)</td>
                                <td class="text-center font-mono font-bold text-slate-800">${sedVal !== null ? `${sedVal.toFixed(1)} mL/L` : '-'}</td>
                                <td class="text-center text-slate-600">&le; 300 mL/L</td>
                                <td class="text-center">${evalBadge(sedVal, sedVal !== null && sedVal <= 300)}</td>
                            </tr>
                            <tr>
                                <td class="font-medium text-slate-800">คลอรีนอิสระคงเหลือ (Residual Chlorine)</td>
                                <td class="text-center font-mono font-bold text-slate-800">${clVal !== null ? `${clVal.toFixed(2)} mg/L` : '-'}</td>
                                <td class="text-center text-slate-600">1.0 - 2.0 mg/L</td>
                                <td class="text-center">${evalBadge(clVal, clVal !== null && clVal >= 1.0 && clVal <= 2.0)}</td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </div>

            <div class="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 mb-6 leading-relaxed">
                <strong>สรุปข้อคิดเห็นเชิงปฏิบัติการ:</strong> ในรอบเดือน ${this._esc(monthName)} พ.ศ. ${this._esc(thaiYear)} (${daysInMonth} วัน) ปริมาณการใช้น้ำทั้งหมด (ประปา+บาดาล) เท่ากับ ${waterSupply.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ลบ.ม. คิดเป็นปริมาณน้ำเสีย 80% เข้าระบบรวม ${wastewater80.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ลบ.ม. (เฉลี่ย ${dailyWw.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ลบ.ม./วัน) ใช้พลังงานไฟฟ้า ${kwh.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kWh ค่าใช้จ่ายรวม ฿${cost.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} และอัตราผ่านเกณฑ์มาตรฐานคุณภาพน้ำ ${passRate.toFixed(1)}%
            </div>

            <div class="grid grid-cols-3 gap-6 pt-4 border-t border-slate-200 text-center text-xs">
                <div>
                    <div class="h-10"></div>
                    <div class="border-t border-dashed border-slate-400 pt-1.5 font-bold text-slate-800">${this._esc(authorName)}</div>
                    <div class="text-[10px] text-slate-500">ผู้จัดทำรายงาน</div>
                </div>
                <div>
                    <div class="h-10"></div>
                    <div class="border-t border-dashed border-slate-400 pt-1.5 font-bold text-slate-800">หัวหน้ากลุ่มงานบริหารสิ่งแวดล้อม</div>
                    <div class="text-[10px] text-slate-500">ผู้ตรวจสอบความถูกต้อง</div>
                </div>
                <div>
                    <div class="h-10"></div>
                    <div class="border-t border-dashed border-slate-400 pt-1.5 font-bold text-slate-800">ผู้อำนวยการโรงพยาบาล ๕๐ พรรษาฯ</div>
                    <div class="text-[10px] text-slate-500">ผู้อนุมัติรายงาน</div>
                </div>
            </div>
        `;

        window.App.openModal('modal-document-preview');
    }
}

window.ExportImportModule = new ExportImportModule();
