/**
 * ============================================================================
 * ระบบจัดการระบบบำบัดน้ำเสีย โรงพยาบาล ๕๐ พรรษา มหาวชิราลงกรณ (SPA)
 * MONTHLY-REPORT.JS - รายงานสรุปประจำเดือน & ประมวลผลอัตโนมัติ (Anti-Duplicate v3.6.0)
 * รองรับการรวมน้ำประปา + น้ำบาดาล และคำนวณด้วยเวลาท้องถิ่น (Asia/Bangkok) แม่นยำ 100%
 * ============================================================================
 */

class MonthlyReportModule {
    constructor() {
        this.items = [];
        this.filteredItems = [];
        this.editingId = null;
        this.sortField = 'report_month';
        this.sortDir = 'desc';
        this.currentPage = 1;
        this.pageSize = 10;
        this.eventsBound = false;
        this.isSaving = false;
    }

    async init() {
        this.bindEvents();
        this._syncInitialFilterControls();
        await this.loadData();
    }

    _syncInitialFilterControls() {
        const sizeEl = document.getElementById('filter-monthly-page-size');
        if (sizeEl) {
            this.pageSize = sizeEl.value === 'all' ? 'all' : (parseInt(sizeEl.value, 10) || 10);
        }
    }

    _numOr(val, fallback = 0) {
        if (val === undefined || val === null || val === '') return fallback;
        const n = parseFloat(val);
        return isNaN(n) ? fallback : n;
    }

    _extractRecordMonth(dateVal) {
        if (!dateVal) return '';
        const localDate = (window.App && typeof window.App.normalizeDateISO === 'function')
            ? window.App.normalizeDateISO(dateVal)
            : String(dateVal).slice(0, 10);
        return (localDate && localDate.length >= 7) ? this.normalizeMonth(localDate.slice(0, 7)) : '';
    }

    normalizeMonth(monthStr) {
        if (!monthStr) return '';
        const s = String(monthStr).trim();
        const match = s.match(/^(\d{4})-(\d{1,2})/);
        if (match) {
            let y = parseInt(match[1], 10);
            if (y > 2400) y = y - 543;
            return `${y}-${match[2].padStart(2, '0')}`;
        }
        return s;
    }

    getDaysInMonth(monthStr) {
        if (!monthStr) return 30;
        const norm = this.normalizeMonth(monthStr);
        const parts = norm.split('-');
        const y = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10);
        if (isNaN(y) || isNaN(m) || m < 1 || m > 12) return 30;
        return new Date(y, m, 0).getDate();
    }

    setActivePill(activeId) {
        ['pill-monthly-all', 'pill-monthly-this-year', 'pill-monthly-this-month', 'pill-monthly-today'].forEach(id => {
            const el = document.getElementById(id);
            if (!el) return;
            if (id === activeId) {
                el.classList.add('active', 'tag-emerald-glow', 'border-emerald-500/40', 'text-emerald-400', 'bg-emerald-950/40');
                el.classList.remove('border-slate-700', 'text-slate-300', 'bg-slate-900/60');
            } else {
                el.classList.remove('active', 'tag-emerald-glow', 'border-emerald-500/40', 'text-emerald-400', 'bg-emerald-950/40');
                el.classList.add('border-slate-700', 'text-slate-300', 'bg-slate-900/60');
            }
        });
    }

    bindEvents() {
        if (this.eventsBound) return;
        this.eventsBound = true;

        // ผูกการคลิกจัดเรียงหัวตารางอัตโนมัติ
        if (window.App && window.App.bindTableSorting) {
            window.App.bindTableSorting('table-monthly-body', this, 'report_month', 'desc');
        }

        const btnAdd = document.getElementById('btn-add-monthly-report');
        if (btnAdd) btnAdd.addEventListener('click', () => this.openAddModal());

        const btnAutoCalc = document.getElementById('btn-auto-calc-month');
        if (btnAutoCalc) btnAutoCalc.addEventListener('click', () => this.autoCalculateFromMonth(true));

        const form = document.getElementById('form-monthly-report');
        if (form) {
            form.addEventListener('submit', (e) => {
                e.preventDefault();
                this.saveData();
            });
        }

        // เมื่อเลือกหรือเปลี่ยนเดือนใน Modal ตรวจสอบข้อมูลเดิมและคำนวณใหม่ทันที
        const inpMonth = document.getElementById('mrep-form-month');
        if (inpMonth) {
            inpMonth.addEventListener('change', () => this.onMonthChange(inpMonth.value));
        }

        const inpWaterSupply = document.getElementById('mrep-form-water-supply');
        if (inpWaterSupply) {
            inpWaterSupply.addEventListener('input', () => {
                const ws = parseFloat(inpWaterSupply.value) || 0;
                const inpWw = document.getElementById('mrep-form-water');
                if (inpWw) {
                    inpWw.value = (ws * 0.80).toFixed(2);
                }
                this.recalculateDailyAverages();
            });
        }

        const inpWw = document.getElementById('mrep-form-water');
        if (inpWw) {
            inpWw.addEventListener('input', () => this.recalculateDailyAverages());
        }

        const inpKwh = document.getElementById('mrep-form-kwh');
        if (inpKwh) {
            inpKwh.addEventListener('input', () => this.recalculateDailyAverages());
        }

        // Wire Universal Operations Filter Inputs (รีเซ็ต currentPage = 1 ทุกครั้ง)
        ['filter-monthly-search', 'filter-monthly-start-date', 'filter-monthly-end-date', 'filter-monthly-year', 'filter-monthly-month', 'filter-monthly-category', 'filter-monthly-status', 'filter-monthly-building', 'filter-monthly-sort-order'].forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => {
                    this.currentPage = 1;
                    this.applyFilters();
                });
            }
        });

        const pageSizeEl = document.getElementById('filter-monthly-page-size');
        if (pageSizeEl) {
            pageSizeEl.addEventListener('change', (e) => {
                this.pageSize = e.target.value === 'all' ? 'all' : (parseInt(e.target.value, 10) || 10);
                this.currentPage = 1;
                this.applyFilters();
            });
        }

        const pillAll = document.getElementById('pill-monthly-all');
        if (pillAll) pillAll.addEventListener('click', () => this.resetFilters());

        const pillYear = document.getElementById('pill-monthly-this-year');
        if (pillYear) pillYear.addEventListener('click', () => {
            const fy = document.getElementById('filter-monthly-year');
            const fm = document.getElementById('filter-monthly-month');
            if (fy) {
                const curCE = new Date().getFullYear();
                const curBE = String(curCE + 543);
                if (!fy.querySelector(`option[value="${curBE}"]`)) {
                    const opt = document.createElement('option');
                    opt.value = curBE;
                    opt.textContent = curBE;
                    fy.appendChild(opt);
                }
                fy.value = curBE;
            }
            if (fm) fm.value = 'all';
            this.currentPage = 1;
            this.setActivePill('pill-monthly-this-year');
            this.applyFilters();
        });

        const pillMonth = document.getElementById('pill-monthly-this-month');
        if (pillMonth) pillMonth.addEventListener('click', () => {
            const now = new Date();
            const fy = document.getElementById('filter-monthly-year');
            const fm = document.getElementById('filter-monthly-month');
            if (fy) {
                const curBE = String(now.getFullYear() + 543);
                if (!fy.querySelector(`option[value="${curBE}"]`)) {
                    const opt = document.createElement('option');
                    opt.value = curBE;
                    opt.textContent = curBE;
                    fy.appendChild(opt);
                }
                fy.value = curBE;
            }
            if (fm) fm.value = String(now.getMonth() + 1);
            this.currentPage = 1;
            this.setActivePill('pill-monthly-this-month');
            this.applyFilters();
        });

        const pillToday = document.getElementById('pill-monthly-today');
        if (pillToday) pillToday.addEventListener('click', () => {
            const now = new Date();
            const fy = document.getElementById('filter-monthly-year');
            const fm = document.getElementById('filter-monthly-month');
            if (fy) {
                const curBE = String(now.getFullYear() + 543);
                if (fy.querySelector(`option[value="${curBE}"]`)) fy.value = curBE;
            }
            if (fm) fm.value = String(now.getMonth() + 1);
            this.currentPage = 1;
            this.setActivePill('pill-monthly-today');
            this.applyFilters();
        });
    }

    resetFilters() {
        const s = document.getElementById('filter-monthly-search'); if (s) s.value = '';
        const sd = document.getElementById('filter-monthly-start-date'); if (sd) sd.value = '';
        const ed = document.getElementById('filter-monthly-end-date'); if (ed) ed.value = '';
        const y = document.getElementById('filter-monthly-year'); if (y) y.value = 'all';
        const m = document.getElementById('filter-monthly-month'); if (m) m.value = 'all';
        const cat = document.getElementById('filter-monthly-category'); if (cat) cat.value = 'all';
        const bld = document.getElementById('filter-monthly-building'); if (bld) bld.value = 'all';
        const st = document.getElementById('filter-monthly-status'); if (st) st.value = 'all';
        this.currentPage = 1;
        this.setActivePill('pill-monthly-all');
        this.applyFilters();
    }

    recalculateDailyAverages() {
        const monthStr = document.getElementById('mrep-form-month')?.value;
        const days = this.getDaysInMonth(monthStr);

        const badge = document.getElementById('mrep-days-badge');
        if (badge) badge.innerHTML = `<i class="fa-solid fa-calendar-day"></i> ${days} วัน`;

        const waterSupply = parseFloat(document.getElementById('mrep-form-water-supply')?.value) || 0;
        const wastewater80 = parseFloat(document.getElementById('mrep-form-water')?.value) || 0;
        const kwh = parseFloat(document.getElementById('mrep-form-kwh')?.value) || 0;

        const dailyWater = days > 0 ? (waterSupply / days).toFixed(2) : '0.00';
        const dailyWw = days > 0 ? (wastewater80 / days).toFixed(2) : '0.00';
        const dailyKwh = days > 0 ? (kwh / days).toFixed(2) : '0.00';

        const inpDailyWater = document.getElementById('mrep-form-daily-water');
        const inpDailyWw = document.getElementById('mrep-form-daily-wastewater');
        const inpDailyKwh = document.getElementById('mrep-form-daily-kwh');

        if (inpDailyWater) inpDailyWater.value = dailyWater;
        if (inpDailyWw) inpDailyWw.value = dailyWw;
        if (inpDailyKwh) inpDailyKwh.value = dailyKwh;
    }

    onMonthChange(monthStr) {
        const norm = this.normalizeMonth(monthStr);
        const days = this.getDaysInMonth(norm);

        const badge = document.getElementById('mrep-days-badge');
        if (badge) badge.innerHTML = `<i class="fa-solid fa-calendar-day"></i> ${days} วัน`;

        const alertBox = document.getElementById('mrep-existing-alert');
        const modalTitle = document.getElementById('modal-monthly-title');

        const existing = (this.items || []).find(x => this.normalizeMonth(x.report_month) === norm);

        if (existing) {
            this.editingId = existing.id;
            if (modalTitle) {
                modalTitle.innerHTML = `<i class="fa-solid fa-pen-to-square text-amber-400"></i> ปรับปรุงรายงานประจำเดือน ${norm} (พบข้อมูลเดิม)`;
            }
            if (alertBox) {
                alertBox.innerHTML = `
                    <div class="flex items-center justify-between text-xs text-amber-300 bg-amber-500/15 border border-amber-500/40 rounded-lg px-3 py-2">
                        <div class="flex items-center gap-2">
                            <i class="fa-solid fa-circle-info text-amber-400 text-sm"></i>
                            <span>พบข้อมูลของรอบเดือน <strong>${norm}</strong> แล้วในระบบ (การบันทึกจะอัปเดตทับข้อมูลเดิม ไม่เพิ่มแถวซ้ำ)</span>
                        </div>
                        <span class="badge badge-warning text-[11px] font-bold px-2 py-0.5">อัปเดตข้อมูลเดิม</span>
                    </div>
                `;
                alertBox.style.display = 'block';
            }
            this.populateFormWithItem(existing);
        } else {
            this.editingId = null;
            if (modalTitle) {
                modalTitle.innerHTML = `<i class="fa-solid fa-file-invoice text-emerald-400"></i> สร้างรายงานสรุปรายเดือน ${norm}`;
            }
            if (alertBox) {
                alertBox.innerHTML = `
                    <div class="flex items-center gap-2 text-xs text-emerald-300 bg-emerald-500/15 border border-emerald-500/40 rounded-lg px-3 py-2">
                        <i class="fa-solid fa-sparkles text-emerald-400 text-sm"></i>
                        <span>รอบเดือนใหม่ <strong>${norm}</strong> (สามารถกรอกตัวเลขเอง หรือกดปุ่ม "คำนวณจากข้อมูลจริง" ด้านบนได้)</span>
                    </div>
                `;
                alertBox.style.display = 'block';
            }
            this.recalculateDailyAverages();
        }
    }

    populateFormWithItem(item) {
        if (!item) return;

        const rawSupply = this._numOr(item.total_water_supply ?? item.total_water_m3, NaN);
        const rawWw = this._numOr(item.total_wastewater_inflow ?? item.wastewater_80_m3, NaN);
        const waterSupply = !isNaN(rawSupply) ? rawSupply : (!isNaN(rawWw) ? Number((rawWw / 0.80).toFixed(2)) : 0);
        const wastewater80 = !isNaN(rawWw) ? rawWw : Number((waterSupply * 0.80).toFixed(2));
        const kwh = this._numOr(item.total_electricity_kwh ?? item.total_kwh, 0);
        const cost = this._numOr(item.total_cost ?? item.total_cost_thb, 0);

        const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };

        setVal('mrep-form-water-supply', waterSupply.toFixed(2));
        setVal('mrep-form-water', wastewater80.toFixed(2));
        setVal('mrep-form-kwh', kwh.toFixed(2));
        setVal('mrep-form-cost', cost.toFixed(2));
        setVal('mrep-form-ph', this._numOr(item.avg_ph, 0));
        setVal('mrep-form-do', this._numOr(item.avg_do, 0));
        setVal('mrep-form-tds', this._numOr(item.avg_tds, 0));
        setVal('mrep-form-sediment', this._numOr(item.avg_sediment, 0));
        setVal('mrep-form-chlorine', this._numOr(item.avg_chlorine, 0));
        setVal('mrep-form-pass-rate', this._numOr(item.standard_pass_rate ?? item.compliance_rate, 0));

        this.recalculateDailyAverages();
    }

    populateYearFilter() {
        const fy = document.getElementById('filter-monthly-year');
        if (!fy) return;
        const currentVal = fy.value || 'all';
        const yearSet = new Set(['all']);
        const nowCE = new Date().getFullYear();
        yearSet.add(String(nowCE + 543));
        yearSet.add(String(nowCE + 543 - 1));
        yearSet.add(String(nowCE + 543 - 2));

        (this.items || []).forEach(item => {
            const norm = this.normalizeMonth(item.report_month);
            if (norm) {
                const y = parseInt(norm.split('-')[0], 10);
                if (!isNaN(y)) yearSet.add(String(y + 543));
            }
        });

        const sortedYears = Array.from(yearSet).filter(x => x !== 'all').sort().reverse();
        let optionsHtml = '<option value="all">ทุกปี</option>';
        sortedYears.forEach(y => {
            optionsHtml += `<option value="${y}">${y}</option>`;
        });
        fy.innerHTML = optionsHtml;
        fy.value = yearSet.has(currentVal) ? currentVal : 'all';
    }

    processLoadedItems(rawItems) {
        if (!rawItems) return;
        const uniqueMap = new Map();
        const duplicateIdsToDelete = [];

        for (const item of (rawItems || [])) {
            const norm = this.normalizeMonth(item.report_month);
            if (!norm) continue;
            if (!uniqueMap.has(norm)) {
                uniqueMap.set(norm, item);
            } else {
                const existing = uniqueMap.get(norm);
                const itemTime = new Date(item.updated_at || item.created_at || 0).getTime();
                const existTime = new Date(existing.updated_at || existing.created_at || 0).getTime();
                if (itemTime > existTime) {
                    duplicateIdsToDelete.push(existing.id);
                    uniqueMap.set(norm, item);
                } else {
                    duplicateIdsToDelete.push(item.id);
                }
            }
        }

        this.items = Array.from(uniqueMap.values());

        if (duplicateIdsToDelete.length > 0) {
            console.warn('[MonthlyReport] พบข้อมูลรายงานเดือนซ้ำ กำลังลบ ID ส่วนเกินอัตโนมัติ:', duplicateIdsToDelete);
            for (const dupId of duplicateIdsToDelete) {
                window.DataStore.delete('monthly_reports', dupId).catch(err => console.warn(err));
            }
        }

        this.populateYearFilter();
        this.applyFilters();
    }

    async loadData() {
        const localDb = (window.DataStore && window.DataStore.getLocalDatabase) ? window.DataStore.getLocalDatabase() : {};
        if (localDb.monthly_reports && localDb.monthly_reports.length > 0 && (!this.items || this.items.length === 0)) {
            this.processLoadedItems(localDb.monthly_reports);
        }

        const rawItems = await window.DataStore.getAll('monthly_reports', { orderBy: 'report_month', ascending: false }) || [];
        this.processLoadedItems(rawItems);
    }

    applyFilters() {
        let list = [...this.items];
        const searchVal = (document.getElementById('filter-monthly-search')?.value || '').trim().toLowerCase();
        const yearVal = document.getElementById('filter-monthly-year')?.value || 'all';
        const monthVal = document.getElementById('filter-monthly-month')?.value || 'all';
        const statusVal = document.getElementById('filter-monthly-category')?.value ||
                          document.getElementById('filter-monthly-status')?.value || 'all';
        const startDate = document.getElementById('filter-monthly-start-date')?.value || '';
        const endDate = document.getElementById('filter-monthly-end-date')?.value || '';
        const sortOrder = document.getElementById('filter-monthly-sort-order')?.value || '';

        const thaiMonths = ['', 'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
        const thaiShortMonths = ['', 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

        if (searchVal) {
            list = list.filter(item => {
                const norm = this.normalizeMonth(item.report_month);
                const [yStr, mStr] = norm.split('-');
                const mInt = parseInt(mStr, 10);
                const yBE = String(parseInt(yStr, 10) + 543);
                const thaiName = (mInt >= 1 && mInt <= 12) ? thaiMonths[mInt].toLowerCase() : '';
                const thaiShort = (mInt >= 1 && mInt <= 12) ? thaiShortMonths[mInt].toLowerCase() : '';

                const m = (item.report_month || '').toLowerCase();
                const n = (item.notes || '').toLowerCase();
                const rb = (item.recorded_by || item.approved_by || '').toLowerCase();
                const cost = String(item.total_cost || item.total_cost_thb || '');

                return m.includes(searchVal) ||
                       norm.includes(searchVal) ||
                       yBE.includes(searchVal) ||
                       thaiName.includes(searchVal) ||
                       thaiShort.includes(searchVal) ||
                       n.includes(searchVal) ||
                       rb.includes(searchVal) ||
                       cost.includes(searchVal);
            });
        }

        if (startDate) {
            const startMonth = startDate.slice(0, 7);
            list = list.filter(item => this.normalizeMonth(item.report_month) >= startMonth);
        }
        if (endDate) {
            const endMonth = endDate.slice(0, 7);
            list = list.filter(item => this.normalizeMonth(item.report_month) <= endMonth);
        }

        if (yearVal !== 'all' && yearVal) {
            const targetYears = [yearVal];
            const numY = parseInt(yearVal, 10);
            if (!isNaN(numY)) {
                targetYears.push(String(numY > 2400 ? (numY - 543) : (numY + 543)));
            }
            list = list.filter(item => {
                if (!item.report_month) return false;
                const norm = this.normalizeMonth(item.report_month);
                return targetYears.some(y => norm.startsWith(y) || String(item.report_month).startsWith(y));
            });
        }

        if (monthVal !== 'all' && monthVal) {
            const mPad = String(monthVal).padStart(2, '0');
            list = list.filter(item => {
                const norm = this.normalizeMonth(item.report_month);
                const parts = norm.split('-');
                return parts.length >= 2 && parts[1] === mPad;
            });
        }

        if (statusVal !== 'all' && statusVal) {
            if (statusVal === 'verified' || statusVal === 'approved' || statusVal === 'pass' || statusVal === 'normal') {
                list = list.filter(item => {
                    const st = String(item.status || '').toLowerCase();
                    if (st === 'pending' || st === 'draft') return false;
                    return st === 'verified' || st === 'approved' || this._numOr(item.standard_pass_rate ?? item.compliance_rate, 0) >= 95;
                });
            } else if (statusVal === 'pending' || statusVal === 'warning') {
                list = list.filter(item => {
                    const st = String(item.status || '').toLowerCase();
                    return st === 'pending' || st === 'draft' || this._numOr(item.standard_pass_rate ?? item.compliance_rate, 100) < 95;
                });
            }
        }

        if (sortOrder === 'date_asc') {
            this.sortField = 'report_month'; this.sortDir = 'asc';
        } else if (sortOrder === 'date_desc') {
            this.sortField = 'report_month'; this.sortDir = 'desc';
        }

        if (window.App && window.App.sortData) {
            list = window.App.sortData(list, this.sortField, this.sortDir);
            window.App.updateTableSortUI('table-monthly-body', this.sortField, this.sortDir);
        }

        // เก็บ filteredItems แบบเต็ม (ไม่ slice ก่อนคิดผลรวม/KPI!)
        this.filteredItems = list;
        this.renderTable(this.filteredItems);
    }

    async openAddModal() {
        this.editingId = null;
        const form = document.getElementById('form-monthly-report');
        if (!form) return;

        form.reset();

        const now = new Date();
        const monthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        const inpMonth = document.getElementById('mrep-form-month');
        if (inpMonth) inpMonth.value = monthStr;

        this.onMonthChange(monthStr);
        window.App.openModal('modal-monthly-report');

        if (!this.editingId) {
            await this.autoCalculateFromMonth(false);
        }
    }

    async openEditModal(id) {
        const item = this.items.find(x => String(x.id) === String(id));
        if (!item) return;

        this.editingId = item.id;
        const form = document.getElementById('form-monthly-report');
        if (!form) return;

        form.reset();

        const monthStr = this.normalizeMonth(item.report_month || '');
        const inpMonth = document.getElementById('mrep-form-month');
        if (inpMonth) inpMonth.value = monthStr;

        this.onMonthChange(monthStr);
        window.App.openModal('modal-monthly-report');
    }

    /**
     * คำนวณสรุปสถิติประจำเดือนจากข้อมูลรายวันจริง (รวมน้ำประปา + น้ำบาดาล และใช้เวลาท้องถิ่น)
     */
    _computeMonthlyMetrics(normMonth, waterList, elecList, qualityList) {
        const daysInMonth = this.getDaysInMonth(normMonth);
        const defaultRate = (window.APP_CONFIG && window.APP_CONFIG.defaultElectricityRate) || 4.50;

        const monthWater = (waterList || []).filter(item => this._extractRecordMonth(item.recorded_at) === normMonth);
        const monthElec = (elecList || []).filter(item => this._extractRecordMonth(item.recorded_at) === normMonth);
        const monthQuality = (qualityList || []).filter(item => this._extractRecordMonth(item.recorded_at) === normMonth);

        let totalWaterSupply = 0;
        let totalWastewater80 = 0;
        monthWater.forEach(cur => {
            const tap = this._numOr(cur.total_water_used ?? cur.tap_water_used, 0);
            const gw = this._numOr(cur.groundwater_used, 0);
            const ww = this._numOr(cur.wastewater_influent ?? cur.wastewater_80, 0);
            const inputWater = (tap + gw) > 0 ? (tap + gw) : (ww > 0 ? (ww / 0.80) : 0);
            const effWw = ww > 0 ? ww : (inputWater * 0.80);
            totalWaterSupply += inputWater;
            totalWastewater80 += effWw;
        });

        let totalElec = 0;
        let totalCost = 0;
        monthElec.forEach(cur => {
            const kwh = this._numOr(cur.total_kwh ?? cur.kwh_used, 0);
            const rate = this._numOr(cur.unit_price ?? cur.rate_per_kwh, defaultRate);
            const cost = this._numOr(cur.electricity_cost ?? cur.cost_thb, kwh * rate);
            totalElec += kwh;
            totalCost += cost;
        });

        let sumPh = 0, cPh = 0;
        let sumDo = 0, cDo = 0;
        let sumTds = 0, cTds = 0;
        let sumSed = 0, cSed = 0;
        let sumCl = 0, cCl = 0;
        let passed = 0;

        monthQuality.forEach(c => {
            const ph = this._numOr(c.ph_value ?? c.ph, NaN);
            const doVal = this._numOr(c.do_value ?? c.do, NaN);
            const tds = this._numOr(c.tds_value ?? c.tds, NaN);
            const sed = this._numOr(c.sediment ?? c.ss_value ?? c.sed, NaN);
            const cl = this._numOr(c.chlorine ?? c.cl_value, NaN);

            if (!isNaN(ph)) { sumPh += ph; cPh++; }
            if (!isNaN(doVal)) { sumDo += doVal; cDo++; }
            if (!isNaN(tds)) { sumTds += tds; cTds++; }
            if (!isNaN(sed)) { sumSed += sed; cSed++; }
            if (!isNaN(cl)) { sumCl += cl; cCl++; }

            const isPass = (window.DashboardModule && typeof window.DashboardModule.checkQualityPass === 'function')
                ? window.DashboardModule.checkQualityPass(c)
                : (c.status === 'ผ่านเกณฑ์');
            if (isPass) passed++;
        });

        const avgPh = cPh > 0 ? Number((sumPh / cPh).toFixed(2)) : 0;
        const avgDo = cDo > 0 ? Number((sumDo / cDo).toFixed(2)) : 0;
        const avgTds = cTds > 0 ? Number((sumTds / cTds).toFixed(1)) : 0;
        const avgSed = cSed > 0 ? Number((sumSed / cSed).toFixed(1)) : 0;
        const avgCl = cCl > 0 ? Number((sumCl / cCl).toFixed(2)) : 0;
        const passRate = monthQuality.length > 0 ? Number(((passed / monthQuality.length) * 100).toFixed(1)) : 0;

        return {
            daysInMonth,
            hasData: (monthWater.length + monthElec.length + monthQuality.length) > 0,
            waterRecords: monthWater.length,
            elecRecords: monthElec.length,
            qualityRecords: monthQuality.length,
            totalWaterSupply: Number(totalWaterSupply.toFixed(2)),
            totalWastewater80: Number(totalWastewater80.toFixed(2)),
            totalElec: Number(totalElec.toFixed(2)),
            totalCost: Number(totalCost.toFixed(2)),
            dailyWater: Number((totalWaterSupply / daysInMonth).toFixed(2)),
            dailyWw: Number((totalWastewater80 / daysInMonth).toFixed(2)),
            dailyKwh: Number((totalElec / daysInMonth).toFixed(2)),
            avgPh, avgDo, avgTds, avgSed, avgCl, passRate
        };
    }

    async autoCalculateFromMonth(showToast = true) {
        const selectedMonth = document.getElementById('mrep-form-month')?.value;
        if (!selectedMonth) return;

        const normMonth = this.normalizeMonth(selectedMonth);
        const daysInMonth = this.getDaysInMonth(normMonth);
        const badge = document.getElementById('mrep-days-badge');
        if (badge) badge.innerHTML = `<i class="fa-solid fa-calendar-day"></i> ${daysInMonth} วัน`;

        const existing = (this.items || []).find(x => this.normalizeMonth(x.report_month) === normMonth);
        if (existing) {
            this.editingId = existing.id;
        }

        if (showToast) {
            Swal.fire({
                title: 'กำลังประมวลผลข้อมูลประจำเดือน...',
                text: `ดึงข้อมูลบันทึกจริงรอบเดือน ${normMonth} (${daysInMonth} วัน)`,
                allowOutsideClick: false,
                didOpen: () => Swal.showLoading()
            });
        }

        const [waterList, elecList, qualityList] = await Promise.all([
            window.DataStore.getAll('influent_wastewater'),
            window.DataStore.getAll('electricity_consumption'),
            window.DataStore.getAll('preliminary_water_quality')
        ]);

        const m = this._computeMonthlyMetrics(normMonth, waterList, elecList, qualityList);

        const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
        setVal('mrep-form-water-supply', m.totalWaterSupply.toFixed(2));
        setVal('mrep-form-water', m.totalWastewater80.toFixed(2));
        setVal('mrep-form-kwh', m.totalElec.toFixed(2));
        setVal('mrep-form-cost', m.totalCost.toFixed(2));
        setVal('mrep-form-daily-water', m.dailyWater.toFixed(2));
        setVal('mrep-form-daily-wastewater', m.dailyWw.toFixed(2));
        setVal('mrep-form-daily-kwh', m.dailyKwh.toFixed(2));
        setVal('mrep-form-ph', m.avgPh);
        setVal('mrep-form-do', m.avgDo);
        setVal('mrep-form-tds', m.avgTds);
        setVal('mrep-form-sediment', m.avgSed);
        setVal('mrep-form-chlorine', m.avgCl);
        setVal('mrep-form-pass-rate', m.passRate);

        if (showToast) {
            Swal.close();
            Swal.fire({
                icon: m.hasData ? 'success' : 'info',
                title: m.hasData ? `คำนวณข้อมูลรอบเดือน ${normMonth} สำเร็จ` : `ไม่พบบันทึกรายวันในเดือน ${normMonth}`,
                text: m.hasData
                    ? `ประมวลผลจากน้ำ ${m.waterRecords} รายการ, ไฟ ${m.elecRecords} รายการ, คุณภาพน้ำ ${m.qualityRecords} รายการ`
                    : 'ตั้งค่าเริ่มต้นเป็น 0.00 (คุณสามารถกรอกข้อมูลด้วยตนเองได้)',
                timer: 1800,
                showConfirmButton: false,
                toast: true,
                position: 'top-end'
            });
        }
    }

    async autoCalculateAllMonths() {
        const result = await Swal.fire({
            title: 'คำนวณสรุปข้อมูลทุกเดือนอัตโนมัติ',
            text: 'ระบบจะประมวลผลข้อมูลน้ำประปา+น้ำบาดาล, น้ำเสีย 80%, การใช้ไฟฟ้า และคุณภาพน้ำจากบันทึกรายวันทั้งหมด เพื่อสรุปเป็นรายงานประจำเดือน',
            icon: 'question',
            showCancelButton: true,
            confirmButtonColor: '#10b981',
            cancelButtonColor: '#64748b',
            confirmButtonText: '🚀 เริ่มประมวลผล',
            cancelButtonText: 'ยกเลิก'
        });
        if (!result.isConfirmed) return;

        Swal.fire({
            title: 'กำลังประมวลผลรายงานทุกเดือน...',
            text: 'กำลังรวบรวมข้อมูลจากบันทึกรายวันและสรุปตัวเลขสถิติ...',
            allowOutsideClick: false,
            didOpen: () => Swal.showLoading()
        });

        try {
            const [waterList, elecList, qualityList] = await Promise.all([
                window.DataStore.getAll('influent_wastewater'),
                window.DataStore.getAll('electricity_consumption'),
                window.DataStore.getAll('preliminary_water_quality')
            ]);

            const monthSet = new Set();
            (waterList || []).forEach(x => { const m = this._extractRecordMonth(x.recorded_at); if (m) monthSet.add(m); });
            (elecList || []).forEach(x => { const m = this._extractRecordMonth(x.recorded_at); if (m) monthSet.add(m); });
            (qualityList || []).forEach(x => { const m = this._extractRecordMonth(x.recorded_at); if (m) monthSet.add(m); });

            const sortedMonths = Array.from(monthSet).filter(Boolean).sort().reverse();
            if (sortedMonths.length === 0) {
                Swal.fire({ icon: 'info', title: 'ไม่พบข้อมูลรายวันสำหรับประมวลผล', text: 'กรุณาบันทึกข้อมูลน้ำเสีย ไฟฟ้า หรือคุณภาพน้ำก่อน' });
                return;
            }

            let processedCount = 0;

            for (const normMonth of sortedMonths) {
                const m = this._computeMonthlyMetrics(normMonth, waterList, elecList, qualityList);

                const payload = {
                    report_month: normMonth,
                    total_water_supply: m.totalWaterSupply,
                    total_wastewater_inflow: m.totalWastewater80,
                    total_electricity_kwh: m.totalElec,
                    daily_water_avg: m.dailyWater,
                    daily_wastewater_avg: m.dailyWw,
                    daily_kwh_avg: m.dailyKwh,
                    avg_ph: m.avgPh,
                    avg_do: m.avgDo,
                    avg_tds: m.avgTds,
                    avg_sediment: m.avgSed,
                    avg_chlorine: m.avgCl,
                    standard_pass_rate: m.passRate,
                    total_cost: m.totalCost,
                    status: 'verified',
                    recorded_by: 'ระบบคำนวณอัตโนมัติ'
                };

                const existing = (this.items || []).find(x => this.normalizeMonth(x.report_month) === normMonth);
                if (existing) {
                    await window.DataStore.update('monthly_reports', existing.id, payload);
                } else {
                    await window.DataStore.insert('monthly_reports', payload);
                }
                processedCount++;
            }

            await this.loadData();
            if (window.DashboardModule && window.DashboardModule.render) {
                window.DashboardModule.render();
            }
            Swal.fire({
                icon: 'success',
                title: 'ประมวลผลสรุปข้อมูลประจำเดือนสำเร็จ!',
                text: `คำนวณสรุปข้อมูลครบถ้วนทั้งหมด ${processedCount} เดือน เรียบร้อยแล้ว`,
                confirmButtonColor: '#10b981'
            });
        } catch (err) {
            console.error('[autoCalculateAllMonths] Error:', err);
            Swal.fire({
                icon: 'error',
                title: 'เกิดข้อผิดพลาดในการประมวลผล',
                text: err.message || 'ไม่สามารถคำนวณข้อมูลได้'
            });
        }
    }

    async saveData() {
        if (this.isSaving) return;

        const form = document.getElementById('form-monthly-report');
        if (!form || !form.checkValidity()) {
            if (form) form.reportValidity();
            return;
        }

        const month = this.normalizeMonth(document.getElementById('mrep-form-month')?.value);
        if (!month) {
            Swal.fire({ icon: 'warning', title: 'กรุณาเลือกเดือน/ปี รายงาน' });
            return;
        }

        this.isSaving = true;
        const submitBtn = form.querySelector('button[type="submit"]');
        let origBtnHtml = '';
        if (submitBtn) {
            origBtnHtml = submitBtn.innerHTML;
            submitBtn.disabled = true;
            submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-1"></i> กำลังบันทึก...';
        }

        const days = this.getDaysInMonth(month);
        const waterSupply = this._numOr(document.getElementById('mrep-form-water-supply')?.value, 0);
        const rawWw = this._numOr(document.getElementById('mrep-form-water')?.value, NaN);
        const wastewater = !isNaN(rawWw) ? rawWw : (waterSupply * 0.80);
        const kwh = this._numOr(document.getElementById('mrep-form-kwh')?.value, 0);
        const currentUser = window.AuthService?.getCurrentUser?.();

        const payload = {
            report_month: month,
            total_water_supply: Number(waterSupply.toFixed(2)),
            total_wastewater_inflow: Number(wastewater.toFixed(2)),
            total_electricity_kwh: Number(kwh.toFixed(2)),
            daily_water_avg: Number((waterSupply / days).toFixed(2)),
            daily_wastewater_avg: Number((wastewater / days).toFixed(2)),
            daily_kwh_avg: Number((kwh / days).toFixed(2)),
            avg_ph: this._numOr(document.getElementById('mrep-form-ph')?.value, 0),
            avg_do: this._numOr(document.getElementById('mrep-form-do')?.value, 0),
            avg_tds: this._numOr(document.getElementById('mrep-form-tds')?.value, 0),
            avg_sediment: this._numOr(document.getElementById('mrep-form-sediment')?.value, 0),
            avg_chlorine: this._numOr(document.getElementById('mrep-form-chlorine')?.value, 0),
            standard_pass_rate: this._numOr(document.getElementById('mrep-form-pass-rate')?.value, 0),
            total_cost: Number(this._numOr(document.getElementById('mrep-form-cost')?.value, 0).toFixed(2)),
            status: 'verified',
            recorded_by: currentUser ? (currentUser.full_name || currentUser.username) : 'เจ้าหน้าที่'
        };

        try {
            let targetId = this.editingId;
            if (!targetId) {
                const existing = (this.items || []).find(x => this.normalizeMonth(x.report_month) === month);
                if (existing) targetId = existing.id;
            }

            let saveRes = null;
            if (targetId) {
                payload.id = targetId;
                saveRes = await window.DataStore.update('monthly_reports', targetId, payload);
                this.editingId = null;
            } else {
                saveRes = await window.DataStore.insert('monthly_reports', payload);
            }

            if (saveRes && saveRes.success === false && !saveRes.savedLocal) {
                throw new Error(saveRes.error || 'ไม่สามารถบันทึกรายงานรายเดือนได้');
            }

            window.App.closeModal('modal-monthly-report');

            // ปรับตัวกรองให้แสดงเดือนที่เพิ่งบันทึกทันที
            const [yStr, mStr] = month.split('-');
            const yBE = String(parseInt(yStr, 10) + 543);
            const fy = document.getElementById('filter-monthly-year');
            const fm = document.getElementById('filter-monthly-month');
            if (fy && fy.value !== 'all' && fy.value !== yBE) fy.value = yBE;
            if (fm && fm.value !== 'all' && fm.value !== String(parseInt(mStr, 10))) fm.value = 'all';
            const sSearch = document.getElementById('filter-monthly-search'); if (sSearch) sSearch.value = '';
            const sDate = document.getElementById('filter-monthly-start-date'); if (sDate) sDate.value = '';
            const eDate = document.getElementById('filter-monthly-end-date'); if (eDate) eDate.value = '';

            await this.loadData();
            if (window.DashboardModule && window.DashboardModule.render) {
                window.DashboardModule.render();
            }

            if (saveRes && saveRes.savedSupabase) {
                Swal.fire({
                    icon: 'success',
                    title: targetId ? 'อัปเดตข้อมูลรายงานสำเร็จ!' : 'บันทึกรายงานใหม่สำเร็จ!',
                    html: `<div class="text-xs text-emerald-400 font-bold"><i class="fa-solid fa-cloud-arrow-up"></i> บันทึกลงฐานข้อมูล Supabase Cloud เรียบร้อย (${month})</div>`,
                    timer: 2000,
                    showConfirmButton: false,
                    toast: true,
                    position: 'top-end'
                });
            } else if (saveRes && saveRes.error) {
                Swal.fire({
                    icon: 'warning',
                    title: 'บันทึกข้อมูลในเครื่องแล้ว',
                    html: `
                        <div class="text-left text-xs space-y-1 p-3 bg-slate-900 rounded border border-slate-800 text-slate-300">
                            <div class="text-amber-400 font-bold"><i class="fa-solid fa-triangle-exclamation"></i> ไม่สามารถส่งไป Supabase Cloud ได้</div>
                            <div class="text-rose-400 font-mono text-[11px]">${saveRes.error}</div>
                            <div class="text-slate-400 text-[11px] pt-1">ข้อมูลถูกบันทึกไว้ใน Local Storage ชั่วคราวและแสดงในตารางเรียบร้อย</div>
                        </div>
                    `,
                    confirmButtonText: 'รับทราบ',
                    confirmButtonColor: '#3b82f6'
                });
            } else {
                Swal.fire({
                    icon: 'success',
                    title: targetId ? 'อัปเดตข้อมูลรายงานสำเร็จ!' : 'บันทึกรายงานใหม่สำเร็จ!',
                    text: `รอบเดือน ${month} เรียบร้อยแล้ว ข้อมูลแสดงในตารางแล้ว`,
                    timer: 1800,
                    showConfirmButton: false,
                    toast: true,
                    position: 'top-end'
                });
            }
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'เกิดข้อผิดพลาด', text: err.message });
        } finally {
            this.isSaving = false;
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.innerHTML = origBtnHtml || '<i class="fa-solid fa-floppy-disk mr-1"></i> บันทึกรายงานรายเดือน';
            }
        }
    }

    async deleteItem(id) {
        const result = await Swal.fire({
            title: 'ยืนยันการลบรายงานรายเดือน?',
            text: 'คุณต้องการลบข้อมูลสรุปประจำเดือนนี้หรือไม่?',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#ef4444',
            cancelButtonColor: '#334155',
            confirmButtonText: 'ลบรายงาน',
            cancelButtonText: 'ยกเลิก'
        });

        if (result.isConfirmed) {
            await window.DataStore.delete('monthly_reports', id);
            Swal.fire({ icon: 'success', title: 'ลบสำเร็จ', timer: 1200, showConfirmButton: false });
            await this.loadData();
            if (window.DashboardModule && window.DashboardModule.render) {
                window.DashboardModule.render();
            }
        }
    }

    printSingleReport(id) {
        if (window.ExportImportModule && typeof window.ExportImportModule.exportSingleMonthlyPDF === 'function') {
            window.ExportImportModule.exportSingleMonthlyPDF(id);
        } else {
            this.openSingleReportPreview(id);
        }
    }

    openSingleReportPreview(id) {
        const item = this.items.find(x => String(x.id) === String(id));
        if (!item) return;

        if (window.App && typeof window.App.showExecutivePreview === 'function') {
            window.App.showExecutivePreview('monthly-report');
        } else {
            window.print();
        }
    }

    renderTable(list) {
        const tbody = document.getElementById('table-monthly-body');
        if (!tbody) return;

        const badge = document.getElementById('monthly-total-count-badge');
        if (badge) badge.textContent = (this.items || []).length.toLocaleString('th-TH');

        const fullList = list || [];
        const totalItems = fullList.length;

        const factors = (window.APP_CONFIG && window.APP_CONFIG.carbonCreditFactors) || {
            wastewaterTreatmentFactor: 0.65,
            treeAbsorptionPerYear: 9.5
        };

        // คำนวณยอดรวมจากรายการที่กรองทั้งหมด (ก่อนตัดหน้า Pagination!)
        const totalWaterSupply = fullList.reduce((s, c) => {
            const rawSup = this._numOr(c.total_water_supply ?? c.total_water_m3, NaN);
            const rawWw = this._numOr(c.total_wastewater_inflow ?? c.wastewater_80_m3, 0);
            const v = !isNaN(rawSup) ? rawSup : (rawWw > 0 ? (rawWw / 0.80) : 0);
            return s + v;
        }, 0);

        const totalWastewater = fullList.reduce((s, c) => {
            const rawWw = this._numOr(c.total_wastewater_inflow ?? c.wastewater_80_m3, NaN);
            const rawSup = this._numOr(c.total_water_supply ?? c.total_water_m3, 0);
            const v = !isNaN(rawWw) ? rawWw : (rawSup * 0.80);
            return s + v;
        }, 0);

        const totalKwh = fullList.reduce((s, c) => s + this._numOr(c.total_electricity_kwh ?? c.total_kwh, 0), 0);
        const totalCost = fullList.reduce((s, c) => s + this._numOr(c.total_cost ?? c.total_cost_thb, 0), 0);
        const avgPassRate = totalItems > 0
            ? (fullList.reduce((s, c) => s + this._numOr(c.standard_pass_rate ?? c.compliance_rate, 0), 0) / totalItems).toFixed(1)
            : '0.0';

        const totalDaysAll = fullList.reduce((s, c) => s + this.getDaysInMonth(c.report_month), 0);
        const overallDays = totalDaysAll > 0 ? totalDaysAll : (totalItems * 30 || 30);

        const totalGhgsKg = totalWastewater * (factors.wastewaterTreatmentFactor || 0.65);
        const totalGhgs = totalGhgsKg / 1000;
        const treeEquiv = Math.round(totalGhgsKg / (factors.treeAbsorptionPerYear || 9.5));

        if (totalItems === 0) {
            tbody.innerHTML = `<tr><td colspan="9" class="text-center py-8 text-slate-500">ไม่พบรายงานสรุปรายเดือน</td></tr>`;
            const tfoot = document.getElementById('table-monthly-foot');
            if (tfoot) tfoot.innerHTML = '';

            if (window.App && window.App.renderPagination) {
                window.App.renderPagination({
                    containerId: 'pagination-monthly',
                    totalItems: 0,
                    currentPage: this.currentPage,
                    pageSize: this.pageSize,
                    summaryCards: [
                        { title: 'การใช้น้ำทั้งหมดสะสม', value: '0.00 ลบ.ม.', subText: 'เฉลี่ย 0.00 ลบ.ม./วัน', icon: 'fa-solid fa-faucet-drip', color: 'cyan' },
                        { title: 'น้ำเสียรวม 80% สะสม', value: '0.00 ลบ.ม.', subText: 'เฉลี่ย 0.00 ลบ.ม./วัน', icon: 'fa-solid fa-water', color: 'blue' },
                        { title: 'ไฟฟ้ารวม & ค่าใช้จ่ายสะสม', value: '0.00 kWh | ฿0.00', subText: 'เฉลี่ย 0.00 kWh/วัน', icon: 'fa-solid fa-bolt', color: 'amber' },
                        { title: 'ลดก๊าซเรือนกระจกสะสม', value: '0.000 tCO2e', subText: 'เกณฑ์ Green Hospital', icon: 'fa-solid fa-leaf', color: 'emerald' }
                    ]
                });
            }
            return;
        }

        const isAll = this.pageSize === 'all' || parseInt(this.pageSize, 10) >= 99999;
        const actualPageSize = isAll ? totalItems : (parseInt(this.pageSize, 10) || 10);
        const totalPages = isAll ? 1 : Math.ceil(totalItems / actualPageSize);
        if (this.currentPage > totalPages) this.currentPage = 1;
        const startIndex = (this.currentPage - 1) * actualPageSize;
        const pageItems = isAll ? fullList : fullList.slice(startIndex, startIndex + actualPageSize);

        const isAdmin = window.AuthService ? window.AuthService.isAdmin() : true;
        const thaiMonths = ['', 'มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];

        tbody.innerHTML = pageItems.map((item, idx) => {
            const globalIdx = startIndex + idx + 1;
            const days = this.getDaysInMonth(item.report_month);
            const norm = this.normalizeMonth(item.report_month);
            const [yStr, mStr] = norm.split('-');
            const mInt = parseInt(mStr, 10);
            const yBE = String(parseInt(yStr, 10) + 543);
            const thaiMonthLabel = (mInt >= 1 && mInt <= 12) ? `${thaiMonths[mInt]} ${yBE}` : norm;

            const rawSup = this._numOr(item.total_water_supply ?? item.total_water_m3, NaN);
            const rawWw = this._numOr(item.total_wastewater_inflow ?? item.wastewater_80_m3, NaN);
            const waterSupply = !isNaN(rawSup) ? rawSup : (!isNaN(rawWw) ? Number((rawWw / 0.80).toFixed(2)) : 0);
            const wastewater80 = !isNaN(rawWw) ? rawWw : Number((waterSupply * 0.80).toFixed(2));
            const kwh = this._numOr(item.total_electricity_kwh ?? item.total_kwh, 0);
            const cost = this._numOr(item.total_cost ?? item.total_cost_thb, 0);

            const dailyWater = (waterSupply / days).toFixed(2);
            const dailyWw = (wastewater80 / days).toFixed(2);
            const dailyKwh = (kwh / days).toFixed(2);

            const passRateVal = this._numOr(item.standard_pass_rate ?? item.compliance_rate, 0);
            const passBadgeCls = passRateVal >= 95 ? 'badge-success' : (passRateVal >= 80 ? 'badge-warning' : 'badge-danger');

            const phDisp = (item.avg_ph !== undefined && item.avg_ph !== null && item.avg_ph !== '') ? Number(item.avg_ph).toFixed(2) : '-';
            const doDisp = (item.avg_do !== undefined && item.avg_do !== null && item.avg_do !== '') ? Number(item.avg_do).toFixed(2) : '-';
            const tdsDisp = (item.avg_tds !== undefined && item.avg_tds !== null && item.avg_tds !== '') ? Number(item.avg_tds).toFixed(1) : '-';

            return `
                <tr>
                    <td class="text-slate-400 font-mono text-xs text-center">${globalIdx}</td>
                    <td class="font-bold text-white whitespace-nowrap">
                        <div class="flex flex-col">
                            <div class="flex items-center gap-1.5">
                                <span class="text-white text-sm font-semibold">${thaiMonthLabel}</span>
                                <span class="badge badge-info text-[10px] py-0.5 px-1.5">${days} วัน</span>
                            </div>
                            <span class="font-mono text-[11px] text-slate-400">รอบเดือน: ${norm}</span>
                        </div>
                    </td>
                    <td>
                        <div class="font-mono text-cyan-300 font-bold">${waterSupply.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ลบ.ม.</div>
                        <div class="text-[11px] text-cyan-400/80 font-mono flex items-center gap-1 mt-0.5">
                            <i class="fa-solid fa-angles-right text-[9px]"></i>
                            <span>เฉลี่ย: <strong>${parseFloat(dailyWater).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong> ลบ.ม./วัน</span>
                        </div>
                    </td>
                    <td>
                        <div class="font-mono text-sky-300 font-bold">${wastewater80.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ลบ.ม.</div>
                        <div class="text-[11px] text-sky-400/80 font-mono flex items-center gap-1 mt-0.5">
                            <i class="fa-solid fa-angles-right text-[9px]"></i>
                            <span>เฉลี่ย: <strong>${parseFloat(dailyWw).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong> ลบ.ม./วัน</span>
                        </div>
                    </td>
                    <td>
                        <div class="font-mono text-amber-300 font-bold">${kwh.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kWh</div>
                        <div class="text-[11px] text-amber-400/80 font-mono flex items-center gap-1 mt-0.5">
                            <i class="fa-solid fa-angles-right text-[9px]"></i>
                            <span>เฉลี่ย: <strong>${parseFloat(dailyKwh).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong> kWh/วัน</span>
                        </div>
                    </td>
                    <td class="font-mono text-xs text-slate-300 whitespace-nowrap">
                        pH: ${phDisp} | DO: ${doDisp} | TDS: ${tdsDisp}
                    </td>
                    <td class="text-center"><span class="badge ${passBadgeCls}">${passRateVal.toFixed(1)}%</span></td>
                    <td class="font-mono text-emerald-400 font-bold whitespace-nowrap">฿${cost.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    <td class="text-center">
                        <div class="flex items-center justify-center gap-1.5">
                            <button class="btn btn-secondary btn-icon btn-sm" onclick="window.MonthlyReportModule.printSingleReport('${item.id}')" title="พิมพ์รายงานสรุปประจำเดือน">
                                <i class="fa-solid fa-print text-blue-400"></i>
                            </button>
                            <button class="btn btn-secondary btn-icon btn-sm" onclick="window.MonthlyReportModule.openEditModal('${item.id}')" title="แก้ไข">
                                <i class="fa-solid fa-pen-to-square text-amber-400"></i>
                            </button>
                            ${isAdmin ? `
                            <button class="btn btn-danger btn-icon btn-sm" onclick="window.MonthlyReportModule.deleteItem('${item.id}')" title="ลบ">
                                <i class="fa-solid fa-trash"></i>
                            </button>
                            ` : ''}
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

        // Render Table Footer Summary Row (คำนวณจาก filteredItems ทั้งหมด)
        const tfoot = document.getElementById('table-monthly-foot');
        const overallDailyWater = (totalWaterSupply / overallDays).toFixed(2);
        const overallDailyWw = (totalWastewater / overallDays).toFixed(2);
        const overallDailyKwh = (totalKwh / overallDays).toFixed(2);

        if (tfoot) {
            tfoot.innerHTML = `
                <tr class="table-summary-row border-t-2 border-emerald-500/50 bg-slate-900/80">
                    <td class="text-center font-bold text-emerald-400 py-3.5"><i class="fa-solid fa-calculator"></i> รวม</td>
                    <td class="font-bold text-emerald-300 py-3.5 whitespace-nowrap">
                        <span class="inline-flex items-center gap-1.5">
                            <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                            ผลรวม (${totalItems.toLocaleString('th-TH')} เดือน, ${overallDays.toLocaleString('th-TH')} วัน):
                        </span>
                    </td>
                    <td class="py-3">
                        <div class="font-mono text-cyan-300 font-bold text-xs">${totalWaterSupply.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ลบ.ม.</div>
                        <div class="text-[10px] text-cyan-400/80 font-mono mt-0.5">เฉลี่ย ${parseFloat(overallDailyWater).toLocaleString('th-TH', { minimumFractionDigits: 2 })} ลบ.ม./วัน</div>
                    </td>
                    <td class="py-3">
                        <div class="font-mono text-sky-300 font-bold text-xs">${totalWastewater.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ลบ.ม.</div>
                        <div class="text-[10px] text-sky-400/80 font-mono mt-0.5">เฉลี่ย ${parseFloat(overallDailyWw).toLocaleString('th-TH', { minimumFractionDigits: 2 })} ลบ.ม./วัน</div>
                    </td>
                    <td class="py-3">
                        <div class="font-mono text-amber-400 font-bold text-xs">${totalKwh.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kWh</div>
                        <div class="text-[10px] text-amber-400/80 font-mono mt-0.5">เฉลี่ย ${parseFloat(overallDailyKwh).toLocaleString('th-TH', { minimumFractionDigits: 2 })} kWh/วัน</div>
                    </td>
                    <td class="text-xs text-slate-400 py-3 text-center">สถิติรวม ${totalItems} รอบ</td>
                    <td class="font-bold text-emerald-400 py-3 text-xs text-center">${avgPassRate}%</td>
                    <td class="font-mono text-emerald-400 font-bold py-3 text-sm bg-emerald-950/40 px-2 rounded whitespace-nowrap">
                        ฿${totalCost.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td></td>
                </tr>
            `;
        }

        const summaryCards = [
            {
                title: 'การใช้น้ำทั้งหมดสะสม (ประปา+บาดาล)',
                value: `${totalWaterSupply.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ลบ.ม.`,
                subText: `เฉลี่ย ${parseFloat(overallDailyWater).toLocaleString('th-TH', { minimumFractionDigits: 2 })} ลบ.ม./วัน (${totalItems} เดือน)`,
                icon: 'fa-solid fa-faucet-drip',
                color: 'cyan'
            },
            {
                title: 'ปริมาณน้ำเสียรวม 80% สะสม',
                value: `${totalWastewater.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ลบ.ม.`,
                subText: `เฉลี่ย ${parseFloat(overallDailyWw).toLocaleString('th-TH', { minimumFractionDigits: 2 })} ลบ.ม./วัน (สูตร สธ. 80%)`,
                icon: 'fa-solid fa-water',
                color: 'blue'
            },
            {
                title: 'ไฟฟ้ารวม & ค่าใช้จ่ายสะสม',
                value: `${totalKwh.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kWh | ฿${totalCost.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
                subText: `เฉลี่ย ${parseFloat(overallDailyKwh).toLocaleString('th-TH', { minimumFractionDigits: 2 })} kWh/วัน (฿${(totalCost / overallDays).toFixed(2)}/วัน)`,
                icon: 'fa-solid fa-bolt',
                color: 'amber'
            },
            {
                title: 'การลดก๊าซเรือนกระจกสะสม',
                value: `${totalGhgs.toFixed(3)} tCO2e (ผ่าน ${avgPassRate}%)`,
                subText: `เทียบเท่าปลูกต้นไม้ ${treeEquiv.toLocaleString('th-TH')} ต้น (GREEN Hospital)`,
                icon: 'fa-solid fa-leaf',
                color: 'emerald'
            }
        ];

        if (window.App && window.App.renderPagination) {
            window.App.renderPagination({
                containerId: 'pagination-monthly',
                totalItems: totalItems,
                currentPage: this.currentPage,
                pageSize: this.pageSize,
                summaryCards: summaryCards,
                onPageChange: (p) => {
                    this.currentPage = p;
                    this.renderTable(this.filteredItems);
                },
                onPageSizeChange: (s) => {
                    this.pageSize = s;
                    this.currentPage = 1;
                    const sizeEl = document.getElementById('filter-monthly-page-size');
                    if (sizeEl) sizeEl.value = String(s);
                    this.renderTable(this.filteredItems);
                }
            });
        }
    }
}

window.MonthlyReportModule = new MonthlyReportModule();
