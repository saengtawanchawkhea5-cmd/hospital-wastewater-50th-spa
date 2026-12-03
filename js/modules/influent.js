/**
 * ============================================================================
 * ระบบบำบัดน้ำเสีย โรงพยาบาล ๕๐ พรรษา มหาวชิราลงกรณ (SPA)
 * INFLUENT.JS - บันทึกและจัดการปริมาณน้ำเสียเข้าระบบ (80% Wastewater)
 * ค้นหา & ปฏิบัติการข้อมูล, กรอง, นำเข้า, ส่งออก, พิมพ์ Excel/CSV, สร้างข้อมูลจำลอง
 * ============================================================================
 */

class InfluentModule {
    constructor() {
        this.items = [];
        this.filteredItems = [];
        this.editingId = null;
        this.eventsBound = false;
        this.isSaving = false;
        this.gwManualOverride = false;
        this.uploadedAttachments = [];
        this.sortField = 'recorded_at';
        this.sortDir = 'desc';
        this.currentPage = 1;
        this.pageSize = 10;
        this.sortOrder = 'date_desc';
        this.filters = {
            search: '',
            category: 'all',
            building: 'all',
            startDate: '',
            endDate: '',
            year: 'all',
            month: 'all'
        };
    }

    isGroundwaterEffectiveDate(dateVal) {
        const effDate = (window.APP_CONFIG && window.APP_CONFIG.groundwaterEffectiveDate) || '2026-12-01';
        const iso = (window.App && typeof window.App.normalizeDateISO === 'function')
            ? window.App.normalizeDateISO(dateVal)
            : String(dateVal || '').slice(0, 10);
        return Boolean(iso && iso >= effDate);
    }

    getGroundwaterRatio() {
        return (window.APP_CONFIG && typeof window.APP_CONFIG.groundwaterDefaultRatio === 'number')
            ? window.APP_CONFIG.groundwaterDefaultRatio : 0.20;
    }

    recalculateModalMetrics(forceAutoGw = false) {
        const startInput = document.getElementById('inf-form-meter-start') || document.getElementById('inf-meter-start');
        const endInput = document.getElementById('inf-form-meter-today') || document.getElementById('inf-meter-end');
        const dateInput = document.getElementById('inf-form-datetime') || document.getElementById('inf-form-date');
        const gwInput = document.getElementById('inf-form-groundwater');
        const usedEl = document.getElementById('inf-form-total-used') || document.getElementById('inf-calc-water-used');
        const wasteEl = document.getElementById('inf-form-wastewater') || document.getElementById('inf-calc-wastewater');

        const sRaw = startInput ? startInput.value.trim() : '';
        const enRaw = endInput ? endInput.value.trim() : '';
        const s = parseFloat(sRaw);
        const en = parseFloat(enRaw);
        const tapUsed = (!isNaN(s) && !isNaN(en)) ? Math.max(0, en - s) : (!isNaN(en) && sRaw === '' ? Math.max(0, en) : 0);

        const dtVal = dateInput ? dateInput.value : '';
        const isEff = this.isGroundwaterEffectiveDate(dtVal);
        let gwUsed = 0;

        if (gwInput) {
            if (forceAutoGw || !this.gwManualOverride) {
                gwUsed = (isEff || forceAutoGw) ? Math.round(tapUsed * this.getGroundwaterRatio() * 100) / 100 : 0;
                gwInput.value = gwUsed.toFixed(2);
            } else {
                gwUsed = Math.max(0, parseFloat(gwInput.value) || 0);
            }
        }

        const waste = Math.round(((tapUsed + gwUsed) * 0.80) * 100) / 100;

        if (usedEl) {
            if (usedEl.tagName === 'INPUT') usedEl.value = tapUsed.toFixed(2);
            else usedEl.textContent = tapUsed.toFixed(2);
        }
        if (wasteEl) {
            if (wasteEl.tagName === 'INPUT') wasteEl.value = waste.toFixed(2);
            else wasteEl.textContent = waste.toFixed(2);
        }
    }

    async init() {
        this.bindEvents();
        await this.loadData();
    }

    bindEvents() {
        if (this.eventsBound) return;
        this.eventsBound = true;
        // Table Sorting
        const thSortDate = document.getElementById('th-sort-date');
        if (thSortDate) {
            thSortDate.addEventListener('click', () => {
                this.sortDir = this.sortDir === 'desc' ? 'asc' : 'desc';
                this.sortField = 'recorded_at';
                this.sortOrder = this.sortDir === 'desc' ? 'date_desc' : 'date_asc';
                const sortSelect = document.getElementById('filter-inf-sort-order');
                if (sortSelect) sortSelect.value = this.sortOrder;
                this.applyFilters();
            });
        }

        // Sort Order Dropdown
        const sortOrderEl = document.getElementById('filter-inf-sort-order');
        if (sortOrderEl) {
            sortOrderEl.addEventListener('change', (e) => {
                this.sortOrder = e.target.value;
                if (this.sortOrder === 'date_desc') {
                    this.sortField = 'recorded_at';
                    this.sortDir = 'desc';
                } else if (this.sortOrder === 'date_asc') {
                    this.sortField = 'recorded_at';
                    this.sortDir = 'asc';
                }
                this.currentPage = 1;
                this.applyFilters();
            });
        }

        // Page Size Dropdown
        const pageSizeEl = document.getElementById('filter-inf-page-size');
        if (pageSizeEl) {
            pageSizeEl.addEventListener('change', (e) => {
                this.pageSize = e.target.value === 'all' ? 'all' : parseInt(e.target.value, 10);
                this.currentPage = 1;
                this.applyFilters();
            });
        }

        // Add Single Meter Modal Trigger
        const btnAdd = document.getElementById('btn-add-influent');
        if (btnAdd) btnAdd.addEventListener('click', () => this.openAddModal());

        // Add Auto-Gen Trigger
        const btnAddAuto = document.getElementById('btn-add-influent-auto');
        if (btnAddAuto) {
            btnAddAuto.addEventListener('click', () => {
                if (window.AutoGeneratorModule && typeof window.AutoGeneratorModule.openGeneratorModal === 'function') {
                    window.AutoGeneratorModule.openGeneratorModal('influent');
                } else if (window.App && typeof window.App.openModal === 'function') {
                    window.App.openModal('modal-auto-generator');
                }
            });
        }

        // Quick Action Toolbar Buttons
        const btnRefresh = document.getElementById('btn-inf-refresh');
        if (btnRefresh) btnRefresh.addEventListener('click', async () => {
            await this.loadData();
            Swal.fire({
                icon: 'success',
                title: 'รีเฟรชสำเร็จ',
                text: 'อัปเดตข้อมูลปริมาณน้ำเสียล่าสุดแล้ว',
                timer: 1000,
                showConfirmButton: false,
                toast: true,
                position: 'top-end'
            });
        });

        const btnPreview = document.getElementById('btn-inf-preview');
        if (btnPreview) btnPreview.addEventListener('click', () => this.previewData());

        const btnExcel = document.getElementById('btn-inf-excel');
        if (btnExcel) btnExcel.addEventListener('click', () => this.exportExcel());

        const btnPdf = document.getElementById('btn-inf-pdf');
        if (btnPdf) btnPdf.addEventListener('click', () => this.exportPDF());

        const btnCsv = document.getElementById('btn-inf-csv');
        if (btnCsv) btnCsv.addEventListener('click', () => this.exportCSV());

        const btnAutoGen = document.getElementById('btn-inf-auto-gen');
        if (btnAutoGen) {
            btnAutoGen.addEventListener('click', () => {
                if (window.AutoGeneratorModule && typeof window.AutoGeneratorModule.openGeneratorModal === 'function') {
                    window.AutoGeneratorModule.openGeneratorModal('influent');
                } else if (window.App && typeof window.App.openModal === 'function') {
                    window.App.openModal('modal-auto-generator');
                }
            });
        }

        const btnDummy = document.getElementById('btn-inf-dummy');
        if (btnDummy) btnDummy.addEventListener('click', async () => {
            if (window.ExportImportModule) {
                await window.ExportImportModule.seedSampleData();
                await this.loadData();
            }
        });

        const btnClear = document.getElementById('btn-inf-clear-all');
        if (btnClear) btnClear.addEventListener('click', () => this.clearAllData());

        // Filter Inputs
        const filterSearch = document.getElementById('filter-inf-search');
        if (filterSearch) {
            filterSearch.addEventListener('input', (e) => {
                this.filters.search = e.target.value.trim();
                this.currentPage = 1;
                this.applyFilters();
            });
        }

        const filterBuilding = document.getElementById('filter-inf-building');
        if (filterBuilding) {
            filterBuilding.addEventListener('change', (e) => {
                this.filters.building = e.target.value;
                this.currentPage = 1;
                this.applyFilters();
            });
        }

        const filterCategory = document.getElementById('filter-inf-category');
        if (filterCategory) {
            filterCategory.addEventListener('change', (e) => {
                this.filters.category = e.target.value;
                this.currentPage = 1;
                this.applyFilters();
            });
        }

        const filterStartDate = document.getElementById('filter-inf-start-date');
        if (filterStartDate) {
            filterStartDate.addEventListener('change', (e) => {
                this.filters.startDate = e.target.value;
                this.currentPage = 1;
                this.applyFilters();
            });
        }

        const filterEndDate = document.getElementById('filter-inf-end-date');
        if (filterEndDate) {
            filterEndDate.addEventListener('change', (e) => {
                this.filters.endDate = e.target.value;
                this.currentPage = 1;
                this.applyFilters();
            });
        }

        const filterYear = document.getElementById('filter-inf-year');
        if (filterYear) {
            filterYear.addEventListener('change', (e) => {
                this.filters.year = e.target.value;
                this.currentPage = 1;
                this.applyFilters();
            });
        }

        const filterMonth = document.getElementById('filter-inf-month');
        if (filterMonth) {
            filterMonth.addEventListener('change', (e) => {
                this.filters.month = e.target.value;
                this.currentPage = 1;
                this.applyFilters();
            });
        }

        // Quick Action Filter Pills
        const pillAll = document.getElementById('pill-inf-all');
        if (pillAll) pillAll.addEventListener('click', () => {
            this.resetFilters();
            this.setActivePill('pill-inf-all');
            this.applyFilters();
        });

        const pillThisYear = document.getElementById('pill-inf-this-year');
        if (pillThisYear) pillThisYear.addEventListener('click', () => {
            this.resetFilters();
            const now = new Date();
            const curY = String(now.getFullYear() + 543);
            this.filters.year = curY;
            const el = document.getElementById('filter-inf-year');
            if (el) el.value = curY;
            this.setActivePill('pill-inf-this-year');
            this.applyFilters();
        });

        const pillThisMonth = document.getElementById('pill-inf-this-month');
        if (pillThisMonth) pillThisMonth.addEventListener('click', () => {
            this.resetFilters();
            const now = new Date();
            const curM = String(now.getMonth() + 1);
            const curY = String(now.getFullYear() + 543);
            this.filters.month = curM;
            this.filters.year = curY;
            const elM = document.getElementById('filter-inf-month');
            if (elM) elM.value = curM;
            const elY = document.getElementById('filter-inf-year');
            if (elY) elY.value = curY;
            this.setActivePill('pill-inf-this-month');
            this.applyFilters();
        });

        const pillToday = document.getElementById('pill-inf-today');
        if (pillToday) pillToday.addEventListener('click', () => {
            this.resetFilters();
            const todayStr = (window.App && window.App.getLocalDateISO) ? window.App.getLocalDateISO() : new Date().toISOString().split('T')[0];
            this.filters.startDate = todayStr;
            this.filters.endDate = todayStr;
            const elStart = document.getElementById('filter-inf-start-date');
            if (elStart) elStart.value = todayStr;
            const elEnd = document.getElementById('filter-inf-end-date');
            if (elEnd) elEnd.value = todayStr;
            this.setActivePill('pill-inf-today');
            this.applyFilters();
        });

        // Form Submit
        const form = document.getElementById('form-influent');
        if (form) {
            form.addEventListener('submit', (e) => this.handleFormSubmit(e));
        }

        // Live calculation in add/edit modal (Tap water + Groundwater 20% from 2026-12-01 + 80% Wastewater)
        const startInput = document.getElementById('inf-form-meter-start') || document.getElementById('inf-meter-start');
        const endInput = document.getElementById('inf-form-meter-today') || document.getElementById('inf-meter-end');
        const dateInput = document.getElementById('inf-form-datetime') || document.getElementById('inf-form-date');
        const gwInput = document.getElementById('inf-form-groundwater');
        const btnGwAuto20 = document.getElementById('btn-inf-gw-auto20');

        if (startInput) startInput.addEventListener('input', () => this.recalculateModalMetrics(false));
        if (endInput) endInput.addEventListener('input', () => this.recalculateModalMetrics(false));
        if (dateInput) dateInput.addEventListener('change', () => this.recalculateModalMetrics(false));
        if (gwInput) {
            gwInput.addEventListener('input', () => {
                this.gwManualOverride = true;
                this.recalculateModalMetrics(false);
            });
        }
        if (btnGwAuto20) {
            btnGwAuto20.addEventListener('click', () => {
                this.gwManualOverride = false;
                this.recalculateModalMetrics(true);
            });
        }
    }

    setActivePill(activeId) {
        ['pill-inf-all', 'pill-inf-this-year', 'pill-inf-this-month', 'pill-inf-today'].forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                if (id === activeId) {
                    el.classList.add('active', 'border-emerald-500/40', 'text-emerald-400', 'bg-emerald-950/40');
                    el.classList.remove('border-slate-700', 'text-slate-300', 'bg-slate-900/60');
                } else {
                    el.classList.remove('active', 'border-emerald-500/40', 'text-emerald-400', 'bg-emerald-950/40');
                    el.classList.add('border-slate-700', 'text-slate-300', 'bg-slate-900/60');
                }
            }
        });
    }

    resetFilters() {
        this.filters = {
            search: '',
            category: 'all',
            building: 'all',
            startDate: '',
            endDate: '',
            year: 'all',
            month: 'all'
        };
        const ids = ['filter-inf-search', 'filter-inf-building', 'filter-inf-category', 'filter-inf-start-date', 'filter-inf-end-date', 'filter-inf-year', 'filter-inf-month'];
        ids.forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = el.tagName === 'SELECT' ? 'all' : '';
        });
    }

    async loadData() {
        this.items = await window.DataStore.getAll('influent_wastewater', { orderBy: 'recorded_at', ascending: false });
        this.applyFilters();
    }

    applyFilters() {
        this.filteredItems = this.items.filter(item => {
            if (this.filters.search) {
                const q = this.filters.search.toLowerCase();
                const matchSource = (item.water_source || item.sampling_point || '').toLowerCase().includes(q);
                const matchRecorder = (item.recorded_by || item.recorder_name || '').toLowerCase().includes(q);
                const matchNotes = (item.notes || item.note || '').toLowerCase().includes(q);
                if (!matchSource && !matchRecorder && !matchNotes) return false;
            }

            if (this.filters.building !== 'all') {
                const source = item.water_source || item.sampling_point || '';
                if (window.App && typeof window.App.matchBuildingFilter === 'function') {
                    if (!window.App.matchBuildingFilter(source, this.filters.building)) return false;
                } else if (!source.includes(this.filters.building)) {
                    return false;
                }
            }

            if (this.filters.category !== 'all') {
                const src = (item.water_source || item.sampling_point || '').toLowerCase();
                const gw = parseFloat(item.groundwater_used) || 0;
                if (this.filters.category === 'groundwater') {
                    if (gw <= 0) return false;
                } else if (this.filters.category === 'main') {
                    if (!src.includes('รวม') && !src.includes('บำบัด')) return false;
                } else if (this.filters.category === 'ward') {
                    if (!src.includes('ผู้ป่วย') && !src.includes('ipd') && !src.includes('opd')) return false;
                } else if (this.filters.category === 'support') {
                    if (!src.includes('บริการ') && !src.includes('สนับสนุน') && !src.includes('โภชนาการ') && !src.includes('ซักฟอก') && !src.includes('ห้องปฏิบัติการ')) return false;
                }
            }

            if (window.App && typeof window.App.matchDateFilter === 'function') {
                if (!window.App.matchDateFilter(item.recorded_at, this.filters)) return false;
            }

            return true;
        });

        // Sort items safely using universal App.sortData
        if (window.App && typeof window.App.sortData === 'function') {
            this.filteredItems = window.App.sortData(this.filteredItems, this.sortField, this.sortDir);
        }

        this.renderTable(this.filteredItems);
    }

    renderTable(list) {
        const tbody = document.getElementById('table-influent-body');
        if (!tbody) return;

        const totalItems = list ? list.length : 0;

        // Update count badge in panel header
        const countBadge = document.getElementById('inf-total-count-badge');
        if (countBadge) countBadge.textContent = totalItems.toLocaleString();

        // Calculate Totals & Unique Days (for accurate per-day averages)
        let totalWater = 0;
        let totalGroundwater = 0;
        let totalWastewater = 0;
        const uniqueDates = new Set();

        if (list && list.length > 0) {
            list.forEach(item => {
                const rawTap = item.total_water_used !== undefined && item.total_water_used !== null ? item.total_water_used : (item.tap_water_used !== undefined && item.tap_water_used !== null ? item.tap_water_used : 0);
                const waterUsed = parseFloat(rawTap) || 0;
                const gwUsed = parseFloat(item.groundwater_used) || 0;
                const rawWaste = item.wastewater_influent !== undefined && item.wastewater_influent !== null ? item.wastewater_influent : (item.wastewater_80 !== undefined && item.wastewater_80 !== null ? item.wastewater_80 : ((waterUsed + gwUsed) * 0.80));
                const wasteUsed = parseFloat(rawWaste) || 0;
                totalWater += waterUsed;
                totalGroundwater += gwUsed;
                totalWastewater += wasteUsed;
                const dayKey = (window.App && window.App.normalizeDateISO) ? window.App.normalizeDateISO(item.recorded_at) : String(item.recorded_at || '').slice(0, 10);
                if (dayKey) uniqueDates.add(dayKey);
            });
        }

        const uniqueDays = uniqueDates.size || (totalItems > 0 ? totalItems : 0);
        const totalAllWater = totalWater + totalGroundwater;
        const avgAllWaterPerDay = uniqueDays > 0 ? (totalAllWater / uniqueDays) : 0;
        const avgWastewaterPerDay = uniqueDays > 0 ? (totalWastewater / uniqueDays) : 0;
        const isFiltered = Boolean(
            this.filters.search || this.filters.building !== 'all' || this.filters.category !== 'all' ||
            this.filters.startDate || this.filters.endDate || this.filters.year !== 'all' || this.filters.month !== 'all'
        );

        if (!list || list.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="10" class="text-center py-8 text-slate-500">
                        <i class="fa-solid fa-inbox text-3xl mb-2"></i>
                        <div>ไม่พบรายการข้อมูลตามเงื่อนไขการค้นหา</div>
                    </td>
                </tr>
            `;
            const tfoot = document.getElementById('table-influent-foot');
            if (tfoot) tfoot.innerHTML = '';

            if (window.App && window.App.renderPagination) {
                window.App.renderPagination({
                    containerId: 'pagination-influent',
                    totalItems: 0,
                    currentPage: this.currentPage,
                    pageSize: this.pageSize,
                    summaryCards: [
                        { title: 'จำนวนรายการข้อมูลรวม', value: '0 รายการ', subText: 'ตามเงื่อนไขตัวกรองที่เลือก', icon: 'fa-solid fa-list-check', color: 'cyan' },
                        { title: 'น้ำประปา + น้ำบาดาลรวม', value: '0.00 ลบ.ม.', subText: 'ประปา 0.00 | บาดาล 0.00 ลบ.ม.', icon: 'fa-solid fa-faucet-drip', color: 'blue' },
                        { title: 'ปริมาณน้ำเสียประเมินรวม (80%)', value: '0.00 ลบ.ม.', subText: 'เฉลี่ย 0.00 ลบ.ม./วัน', icon: 'fa-solid fa-water', color: 'emerald' },
                        { title: 'สถานะการกรองข้อมูล', value: 'ไม่พบรายการ', subText: 'กรุณาปรับเปลี่ยนตัวกรอง', icon: 'fa-solid fa-filter', color: 'purple' }
                    ]
                });
            }
            return;
        }

        const isAll = this.pageSize === 'all' || parseInt(this.pageSize, 10) >= 99999;
        const actualPageSize = isAll ? totalItems : parseInt(this.pageSize, 10);
        const totalPages = isAll ? 1 : Math.ceil(totalItems / actualPageSize);
        if (this.currentPage > totalPages) this.currentPage = 1;

        const startIndex = (this.currentPage - 1) * actualPageSize;
        const pageItems = isAll ? list : list.slice(startIndex, startIndex + actualPageSize);

        tbody.innerHTML = pageItems.map((item, idx) => {
            const globalIdx = startIndex + idx + 1;
            const rawStart = item.meter_start !== undefined && item.meter_start !== null ? item.meter_start : item.meter_yesterday;
            const rawEnd = item.meter_today !== undefined && item.meter_today !== null ? item.meter_today : item.meter_end;
            const meterStart = rawStart !== undefined && rawStart !== null && rawStart !== '' ? parseFloat(rawStart) : null;
            const meterEnd = rawEnd !== undefined && rawEnd !== null && rawEnd !== '' ? parseFloat(rawEnd) : null;
            const waterUsed = parseFloat(item.total_water_used !== undefined && item.total_water_used !== null ? item.total_water_used : (item.tap_water_used || 0)) || 0;
            const groundwater = parseFloat(item.groundwater_used) || 0;
            const rawWw = item.wastewater_influent !== undefined && item.wastewater_influent !== null ? item.wastewater_influent : (item.wastewater_80 !== undefined && item.wastewater_80 !== null ? item.wastewater_80 : ((waterUsed + groundwater) * 0.80));
            const wastewater = parseFloat(rawWw) || 0;

            const sourceTitle = item.water_source || item.sampling_point || 'ระบบบำบัดรวมโรงพยาบาล';
            const sourceDetail = item.source_detail || item.notes || item.note || '(รวมทุกอาคารบริการผู้ป่วย, อาคารผู้ป่วยนอก, อาคารผู้ป่วยใน ฯลฯ)';
            const recorder = item.recorded_by || item.recorder_name || 'แสงตะวัน ชาวเขา';
            const hasImage = Boolean(item.meter_image_url && String(item.meter_image_url).trim());

            return `
            <tr class="hover:bg-slate-800/40 transition-colors">
                <td class="text-slate-400 font-mono text-center font-semibold text-xs">${globalIdx}</td>
                <td class="font-mono text-xs text-slate-300 whitespace-nowrap">${window.App ? window.App.formatDateTime(item.recorded_at) : item.recorded_at}</td>
                <td>
                    <div class="font-semibold text-slate-200 text-xs flex items-center gap-1.5">
                        <span>${sourceTitle}</span>
                        ${hasImage ? `<span class="inline-flex items-center px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-300 border border-blue-500/30 text-[9px]" title="มีไฟล์แนบ/รูปถ่ายมิเตอร์"><i class="fa-solid fa-paperclip"></i></span>` : ''}
                    </div>
                    <div class="text-[10px] text-slate-500 font-normal mt-0.5 leading-tight">${sourceDetail}</div>
                </td>
                <td class="font-mono text-right text-slate-300 text-xs">${meterStart !== null && !isNaN(meterStart) ? meterStart.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '-'}</td>
                <td class="font-mono text-right text-slate-200 font-semibold text-xs">${meterEnd !== null && !isNaN(meterEnd) ? meterEnd.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '-'}</td>
                <td class="font-mono text-right text-cyan-400 font-bold text-xs sm:text-sm">${waterUsed.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                <td class="font-mono text-right ${groundwater > 0 ? 'text-sky-400 font-bold' : 'text-slate-500'} text-xs sm:text-sm">${groundwater.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                <td class="font-mono text-right text-emerald-400 font-bold text-xs sm:text-sm">${wastewater.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                <td class="text-xs text-slate-300 text-center whitespace-nowrap">${recorder}</td>
                <td class="text-center">
                    <div class="flex items-center justify-center gap-1.5">
                        <button type="button" class="w-7 h-7 rounded-lg bg-blue-500/15 hover:bg-blue-500 text-blue-400 hover:text-white border border-blue-500/30 flex items-center justify-center transition" onclick="window.InfluentModule.viewDetails('${item.id}')" title="ดูรายละเอียด">
                            <i class="fa-solid fa-eye text-xs"></i>
                        </button>
                        <button type="button" class="w-7 h-7 rounded-lg bg-amber-500/15 hover:bg-amber-500 text-amber-400 hover:text-white border border-amber-500/30 flex items-center justify-center transition" onclick="window.InfluentModule.openEditModal('${item.id}')" title="แก้ไข">
                            <i class="fa-solid fa-pen-to-square text-xs"></i>
                        </button>
                        <button type="button" class="w-7 h-7 rounded-lg bg-rose-500/15 hover:bg-rose-500 text-rose-400 hover:text-white border border-rose-500/30 flex items-center justify-center transition" onclick="window.InfluentModule.deleteRecord('${item.id}')" title="ลบ">
                            <i class="fa-solid fa-trash-can text-xs"></i>
                        </button>
                    </div>
                </td>
            </tr>
            `;
        }).join('');

        // Table Summary Footer (10 columns matching thead)
        const tfoot = document.getElementById('table-influent-foot');
        if (tfoot) {
            tfoot.innerHTML = `
                <tr class="table-summary-row border-t-2 border-emerald-500/60 bg-emerald-950/20">
                    <td class="text-center font-bold text-emerald-400 py-3.5"><i class="fa-solid fa-calculator"></i></td>
                    <td colspan="4" class="font-bold text-emerald-300 py-3.5">
                        <span class="inline-flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span> ยอดรวมทั้งสิ้น (${totalItems.toLocaleString()} รายการ / ${uniqueDays.toLocaleString()} วัน):</span>
                    </td>
                    <td class="font-mono text-right text-cyan-400 font-bold py-3.5 text-sm">${totalWater.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ลบ.ม.</td>
                    <td class="font-mono text-right text-sky-400 font-bold py-3.5 text-sm">${totalGroundwater.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ลบ.ม.</td>
                    <td class="font-mono text-right text-emerald-400 font-bold py-3.5 text-sm">${totalWastewater.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ลบ.ม.</td>
                    <td colspan="2" class="text-center text-xs text-slate-300 py-3.5 font-mono">เฉลี่ย: ${avgWastewaterPerDay.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ลบ.ม. / วัน</td>
                </tr>
            `;
        }

        // Summary Cards Configuration
        const summaryCards = [
            {
                title: 'จำนวนรายการข้อมูลรวม',
                value: `${totalItems.toLocaleString()} รายการ`,
                subText: `ครอบคลุม ${uniqueDays.toLocaleString()} วันตามเงื่อนไข`,
                icon: 'fa-solid fa-list-check',
                color: 'cyan'
            },
            {
                title: 'น้ำประปา + น้ำบาดาลรวม',
                value: `${totalAllWater.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ลบ.ม.`,
                subText: `ประปา ${totalWater.toLocaleString('th-TH', { maximumFractionDigits: 2 })} | บาดาล ${totalGroundwater.toLocaleString('th-TH', { maximumFractionDigits: 2 })} (${avgAllWaterPerDay.toFixed(2)}/วัน)`,
                icon: 'fa-solid fa-faucet-drip',
                color: 'blue'
            },
            {
                title: 'ปริมาณน้ำเสียประเมินรวม (80%)',
                value: `${totalWastewater.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ลบ.ม.`,
                subText: `เฉลี่ย ${avgWastewaterPerDay.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ลบ.ม./วัน (${uniqueDays} วัน)`,
                icon: 'fa-solid fa-water',
                color: 'emerald'
            },
            {
                title: 'สถานะการกรองข้อมูล',
                value: isFiltered ? 'กำลังกรองข้อมูล' : 'แสดงข้อมูลทั้งหมด',
                subText: `ทั้งหมดตามเงื่อนไข (${totalItems.toLocaleString()} รายการ)`,
                icon: 'fa-solid fa-filter',
                color: 'purple'
            }
        ];

        if (window.App && window.App.renderPagination) {
            window.App.renderPagination({
                containerId: 'pagination-influent',
                totalItems: totalItems,
                currentPage: this.currentPage,
                pageSize: this.pageSize,
                summaryCards: summaryCards,
                onPageChange: (newPage) => {
                    this.currentPage = newPage;
                    this.renderTable(this.filteredItems);
                },
                onPageSizeChange: (newSize) => {
                    this.pageSize = newSize;
                    this.currentPage = 1;
                    const pageSizeEl = document.getElementById('filter-inf-page-size');
                    if (pageSizeEl) pageSizeEl.value = String(newSize);
                    this.renderTable(this.filteredItems);
                }
            });
        }
    }

    openAddModal() {
        this.editingId = null;
        this.gwManualOverride = false;
        const form = document.getElementById('form-influent');
        const title = document.getElementById('modal-influent-title');
        if (!form) return;

        form.reset();
        if (title) title.innerHTML = '<i class="fa-solid fa-plus-circle text-blue-400"></i> ลงบันทึกปริมาณน้ำเสียเข้าระบบ';

        const dateInput = document.getElementById('inf-form-datetime') || document.getElementById('inf-form-date');
        if (dateInput) {
            const now = new Date();
            const localIso = new Date(now.getTime() - (now.getTimezoneOffset() * 60000)).toISOString().slice(0, 16);
            dateInput.value = localIso;
        }

        const sourceInput = document.getElementById('inf-form-source');
        if (sourceInput) sourceInput.value = 'รวมทุกอาคารโรงพยาบาล';

        const recorderInput = document.getElementById('inf-form-recorded-by') || document.getElementById('inf-form-recorder');
        if (recorderInput && window.AuthService) {
            const user = window.AuthService.getCurrentUser();
            recorderInput.value = user ? (user.full_name || user.username) : 'แสงตะวัน ชาวเขา';
        }

        const startInput = document.getElementById('inf-form-meter-start') || document.getElementById('inf-meter-start');
        if (startInput) {
            let lastMeter = '';
            if (this.items && this.items.length > 0) {
                const found = this.items.find(x => (x.meter_today !== null && x.meter_today !== undefined) || (x.meter_end !== null && x.meter_end !== undefined));
                if (found) {
                    const v = parseFloat(found.meter_today ?? found.meter_end);
                    if (!isNaN(v)) lastMeter = v;
                }
            }
            startInput.value = lastMeter;
        }

        const endInput = document.getElementById('inf-form-meter-today') || document.getElementById('inf-meter-end');
        if (endInput) endInput.value = '';

        const gwInput = document.getElementById('inf-form-groundwater');
        if (gwInput) gwInput.value = '0.00';

        const usedEl = document.getElementById('inf-form-total-used') || document.getElementById('inf-calc-water-used');
        const wasteEl = document.getElementById('inf-form-wastewater') || document.getElementById('inf-calc-wastewater');
        if (usedEl) { if (usedEl.tagName === 'INPUT') usedEl.value = '0.00'; else usedEl.textContent = '0.00'; }
        if (wasteEl) { if (wasteEl.tagName === 'INPUT') wasteEl.value = '0.00'; else wasteEl.textContent = '0.00'; }

        const imgInput = document.getElementById('inf-form-image');
        if (imgInput) imgInput.value = '';
        if (window.AttachmentManager) {
            window.AttachmentManager.resetDropzone('inf', true, false);
        }

        window.App.openModal('modal-influent');
    }

    autoFillForm() {
        this.gwManualOverride = false;
        const startInput = document.getElementById('inf-form-meter-start') || document.getElementById('inf-meter-start');
        let startVal = parseFloat(startInput?.value);
        if (isNaN(startVal) || startVal < 0) {
            startVal = 0;
            if (this.items && this.items.length > 0) {
                const found = this.items.find(x => x.meter_today || x.meter_end);
                if (found) startVal = parseFloat(found.meter_today ?? found.meter_end) || 0;
            }
            if (startInput) startInput.value = startVal.toFixed(2);
        }

        const randVar = (Math.random() - 0.5) * 10;
        const waterUsed = Math.round((250.0 + randVar) * 100) / 100;
        const endVal = Math.round((startVal + waterUsed) * 100) / 100;

        const dateInput = document.getElementById('inf-form-datetime') || document.getElementById('inf-form-date');
        const isEff = this.isGroundwaterEffectiveDate(dateInput ? dateInput.value : '');
        const gwUsed = isEff ? Math.round((waterUsed * this.getGroundwaterRatio()) * 100) / 100 : 0;
        const wastewater = Math.round(((waterUsed + gwUsed) * 0.80) * 100) / 100;

        const endInput = document.getElementById('inf-form-meter-today') || document.getElementById('inf-meter-end');
        if (endInput) endInput.value = endVal.toFixed(2);

        const gwInput = document.getElementById('inf-form-groundwater');
        if (gwInput) gwInput.value = gwUsed.toFixed(2);

        const usedEl = document.getElementById('inf-form-total-used') || document.getElementById('inf-calc-water-used');
        const wasteEl = document.getElementById('inf-form-wastewater') || document.getElementById('inf-calc-wastewater');
        if (usedEl) {
            if (usedEl.tagName === 'INPUT') usedEl.value = waterUsed.toFixed(2);
            else usedEl.textContent = waterUsed.toFixed(2);
        }
        if (wasteEl) {
            if (wasteEl.tagName === 'INPUT') wasteEl.value = wastewater.toFixed(2);
            else wasteEl.textContent = wastewater.toFixed(2);
        }

        const notesInput = document.getElementById('inf-form-notes');
        if (notesInput && !notesInput.value) {
            notesInput.value = 'บันทึกอัตโนมัติประจำวัน น้ำเข้าสู่ระบบปกติ 100%';
        }

        const recorderInput = document.getElementById('inf-form-recorded-by') || document.getElementById('inf-form-recorder');
        if (recorderInput && !recorderInput.value && window.AuthService) {
            const user = window.AuthService.getCurrentUser();
            recorderInput.value = user ? (user.full_name || user.username) : 'แสงตะวัน ชาวเขา';
        }

        Swal.fire({
            icon: 'success',
            title: 'เติมค่าอัตโนมัติเรียบร้อย',
            html: `<div class="text-xs text-slate-300">น้ำประปา: <strong class="text-cyan-400 font-mono">${waterUsed.toFixed(2)}</strong> | น้ำบาดาล: <strong class="text-sky-400 font-mono">${gwUsed.toFixed(2)}</strong> | น้ำเสีย 80%: <strong class="text-emerald-400 font-mono">${wastewater.toFixed(2)}</strong> ลบ.ม.</div>`,
            timer: 1500,
            showConfirmButton: false,
            toast: true,
            position: 'top-end',
            background: '#0c1322',
            color: '#f8fafc'
        });
    }

    openEditModal(id) {
        const item = this.items.find(x => String(x.id) === String(id));
        if (!item) return;

        this.editingId = item.id;
        this.gwManualOverride = true; // คงค่าเดิมที่บันทึกไว้จนกว่าจะกดปุ่ม 20% อัตโนมัติหรือแก้ค่า
        const form = document.getElementById('form-influent');
        const title = document.getElementById('modal-influent-title');
        if (!form) return;

        if (title) title.innerHTML = '<i class="fa-solid fa-pen-to-square text-amber-400"></i> แก้ไขบันทึกปริมาณน้ำเสีย';

        const dateInput = document.getElementById('inf-form-datetime') || document.getElementById('inf-form-date');
        if (dateInput) {
            const d = new Date(item.recorded_at);
            const localIso = !isNaN(d.getTime()) ? new Date(d.getTime() - (d.getTimezoneOffset() * 60000)).toISOString().slice(0, 16) : (item.recorded_at || '').substring(0, 16);
            dateInput.value = localIso;
        }

        const sourceInput = document.getElementById('inf-form-source');
        const srcVal = item.water_source || item.sampling_point || 'รวมทุกอาคารโรงพยาบาล';
        if (sourceInput) {
            if (!Array.from(sourceInput.options).some(opt => opt.value === srcVal)) {
                const newOpt = document.createElement('option');
                newOpt.value = srcVal;
                newOpt.textContent = srcVal;
                sourceInput.appendChild(newOpt);
            }
            sourceInput.value = srcVal;
        }

        const startInput = document.getElementById('inf-form-meter-start') || document.getElementById('inf-meter-start');
        const endInput = document.getElementById('inf-form-meter-today') || document.getElementById('inf-meter-end');

        const sVal = item.meter_start !== undefined && item.meter_start !== null ? item.meter_start : (item.meter_yesterday ?? '');
        const eVal = item.meter_today !== undefined && item.meter_today !== null ? item.meter_today : (item.meter_end ?? '');

        if (startInput) startInput.value = sVal;
        if (endInput) endInput.value = eVal;

        const s = parseFloat(sVal) || 0;
        const en = parseFloat(eVal) || 0;
        const used = (item.total_water_used !== undefined && item.total_water_used !== null) ? parseFloat(item.total_water_used) : Math.max(0, en - s);
        let gw = parseFloat(item.groundwater_used);
        if (isNaN(gw)) {
            gw = this.isGroundwaterEffectiveDate(item.recorded_at) ? Math.round(used * this.getGroundwaterRatio() * 100) / 100 : 0;
        }
        const waste = (item.wastewater_influent !== undefined && item.wastewater_influent !== null) ? parseFloat(item.wastewater_influent) : Math.round(((used + gw) * 0.80) * 100) / 100;

        const gwInput = document.getElementById('inf-form-groundwater');
        if (gwInput) gwInput.value = gw.toFixed(2);

        const usedEl = document.getElementById('inf-form-total-used') || document.getElementById('inf-calc-water-used');
        const wasteEl = document.getElementById('inf-form-wastewater') || document.getElementById('inf-calc-wastewater');
        if (usedEl) {
            if (usedEl.tagName === 'INPUT') usedEl.value = used.toFixed(2);
            else usedEl.textContent = used.toFixed(2);
        }
        if (wasteEl) {
            if (wasteEl.tagName === 'INPUT') wasteEl.value = waste.toFixed(2);
            else wasteEl.textContent = waste.toFixed(2);
        }

        const notesInput = document.getElementById('inf-form-notes');
        if (notesInput) notesInput.value = item.notes || item.note || '';

        const recorderInput = document.getElementById('inf-form-recorded-by') || document.getElementById('inf-form-recorder');
        if (recorderInput) recorderInput.value = item.recorded_by || item.recorder_name || 'แสงตะวัน ชาวเขา';

        const imgInput = document.getElementById('inf-form-image');
        const imgVal = item.meter_image_url || '';
        if (imgInput) imgInput.value = imgVal;

        if (window.AttachmentManager) {
            if (imgVal) window.AttachmentManager.setDropzoneValue('inf', imgVal, null, false);
            else window.AttachmentManager.resetDropzone('inf', true, false);
        }

        window.App.openModal('modal-influent');
    }

    async handleFormSubmit(e) {
        e.preventDefault();
        if (this.isSaving) return;

        const dateInput = document.getElementById('inf-form-datetime') || document.getElementById('inf-form-date');
        const rawDateVal = dateInput?.value || '';
        const parsedDateObj = rawDateVal ? new Date(rawDateVal) : new Date();
        const isoDateVal = !isNaN(parsedDateObj.getTime()) ? parsedDateObj.toISOString() : new Date().toISOString();

        const sourceVal = document.getElementById('inf-form-source')?.value || 'รวมทุกอาคารโรงพยาบาล';
        const startInput = document.getElementById('inf-form-meter-start') || document.getElementById('inf-meter-start');
        const endInput = document.getElementById('inf-form-meter-today') || document.getElementById('inf-meter-end');
        const startRaw = (startInput?.value ?? '').trim();
        const endRaw = (endInput?.value ?? '').trim();
        const endVal = parseFloat(endRaw);
        const startVal = startRaw !== '' ? parseFloat(startRaw) : endVal;

        if (isNaN(endVal) || endVal < 0) {
            Swal.fire({ icon: 'warning', title: 'กรุณาระบุเลขมิเตอร์วันนี้ให้ถูกต้อง' });
            return;
        }
        if (startRaw !== '' && !isNaN(startVal) && endVal < startVal) {
            Swal.fire({
                icon: 'warning',
                title: 'เลขมิเตอร์ไม่ถูกต้อง',
                text: 'เลขมิเตอร์สิ้นสุดต้องมากกว่าหรือเท่ากับเลขมิเตอร์เริ่มต้น'
            });
            return;
        }

        const waterUsed = startRaw !== '' ? Math.round((endVal - startVal) * 100) / 100 : 0;
        const gwInput = document.getElementById('inf-form-groundwater');
        const gwRaw = gwInput ? gwInput.value.trim() : '';
        let groundwaterUsed = 0;
        if (gwRaw !== '' && !isNaN(parseFloat(gwRaw))) {
            groundwaterUsed = Math.max(0, Math.round(parseFloat(gwRaw) * 100) / 100);
        } else if (this.isGroundwaterEffectiveDate(isoDateVal) && waterUsed > 0) {
            groundwaterUsed = Math.round(waterUsed * this.getGroundwaterRatio() * 100) / 100;
        }
        const wastewater = Math.round(((waterUsed + groundwaterUsed) * 0.80) * 100) / 100;

        const notesVal = document.getElementById('inf-form-notes')?.value?.trim() || '';
        const recorderInput = document.getElementById('inf-form-recorded-by') || document.getElementById('inf-form-recorder');
        const recorderVal = recorderInput?.value?.trim() || 'แสงตะวัน ชาวเขา';
        const imgVal = window.AttachmentManager
            ? (window.AttachmentManager.getDropzoneValue('inf') || null)
            : (document.getElementById('inf-form-image')?.value?.trim() || null);

        const record = {
            recorded_at: isoDateVal,
            water_source: sourceVal,
            meter_start: startRaw !== '' ? startVal : null,
            meter_today: endVal,
            total_water_used: waterUsed,
            groundwater_used: groundwaterUsed,
            wastewater_influent: wastewater,
            notes: notesVal,
            meter_image_url: imgVal,
            recorded_by: recorderVal
        };

        this.isSaving = true;
        const submitBtn = document.querySelector('#form-influent button[type="submit"]');
        const origHtml = submitBtn ? submitBtn.innerHTML : '';
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> กำลังบันทึก...';
        }

        try {
            let res;
            if (this.editingId) {
                res = await window.DataStore.update('influent_wastewater', this.editingId, record);
            } else {
                res = await window.DataStore.insert('influent_wastewater', record);
            }

            if (res && res.success === false) {
                Swal.fire({
                    icon: 'warning',
                    title: 'บันทึกในเครื่องแล้ว แต่ซิงค์ Cloud ไม่สำเร็จ',
                    text: res.error || 'กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ตหรือสิทธิ์ฐานข้อมูล Supabase'
                });
            } else {
                Swal.fire({
                    icon: 'success',
                    title: 'บันทึกสำเร็จ',
                    text: this.editingId ? 'แก้ไขข้อมูลปริมาณน้ำเสียเรียบร้อยแล้ว' : 'เพิ่มข้อมูลปริมาณน้ำเสียใหม่เรียบร้อยแล้ว',
                    timer: 1300,
                    showConfirmButton: false
                });
            }

            window.App.closeModal('modal-influent');
            await this.loadData();
            if (window.DashboardModule && typeof window.DashboardModule.render === 'function') {
                await window.DashboardModule.render();
            }
        } catch (err) {
            console.error('Error saving influent record:', err);
            Swal.fire({
                icon: 'error',
                title: 'เกิดข้อผิดพลาด',
                text: err.message || 'ไม่สามารถบันทึกข้อมูลได้ กรุณาลองใหม่อีกครั้ง'
            });
        } finally {
            this.isSaving = false;
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.innerHTML = origHtml || '<i class="fa-solid fa-floppy-disk"></i> บันทึกข้อมูล';
            }
        }
    }

    viewDetails(id) {
        const item = this.items.find(x => String(x.id) === String(id));
        if (!item) return;

        const meterStart = parseFloat(item.meter_start !== undefined && item.meter_start !== null ? item.meter_start : (item.meter_yesterday || 0)) || 0;
        const meterEnd = parseFloat(item.meter_today !== undefined && item.meter_today !== null ? item.meter_today : (item.meter_end || 0)) || 0;
        const waterUsed = parseFloat(item.total_water_used !== undefined && item.total_water_used !== null ? item.total_water_used : (item.tap_water_used || 0)) || 0;
        const groundwater = parseFloat(item.groundwater_used) || 0;
        const wastewater = parseFloat(item.wastewater_influent !== undefined && item.wastewater_influent !== null ? item.wastewater_influent : ((waterUsed + groundwater) * 0.80)) || 0;

        const attachments = window.AttachmentManager
            ? window.AttachmentManager.normalizeAttachments(item.meter_image_url)
            : [];
        this._detailAttachments = attachments;

        let attachHtml = '';
        if (attachments.length > 0) {
            const thumbs = attachments.map((att, idx) => {
                const isImg = att.type === 'image' || (typeof att.data === 'string' && att.data.startsWith('data:image'));
                if (isImg) {
                    return `<div class="cursor-pointer rounded-lg overflow-hidden border border-slate-700 hover:border-cyan-400 transition" onclick="window.AttachmentManager.openMediaViewer(window.InfluentModule._detailAttachments[${idx}])">
                        <img src="${att.data}" class="w-full h-36 object-cover" alt="ภาพถ่ายมิเตอร์น้ำ" />
                    </div>`;
                }
                return `<button type="button" class="btn btn-outline btn-sm text-xs text-blue-300 border-blue-500/40 w-full justify-center" onclick="window.AttachmentManager.openMediaViewer(window.InfluentModule._detailAttachments[${idx}])">
                    <i class="fa-solid fa-file-lines mr-1"></i> เปิดดูไฟล์แนบ (${(window.App && window.App.escapeHtml) ? window.App.escapeHtml(att.name || 'เอกสาร') : 'เอกสาร'})
                </button>`;
            }).join('');
            attachHtml = `
                <div class="border-t border-slate-800 pt-2">
                    <span class="text-slate-400 block text-[10px] mb-1.5"><i class="fa-solid fa-paperclip mr-1"></i>รูปถ่ายหน้าปัดมิเตอร์ / เอกสารแนบ (คลิกเพื่อดูขยาย):</span>
                    <div class="grid grid-cols-1 gap-2">${thumbs}</div>
                </div>
            `;
        }

        Swal.fire({
            title: '<span class="text-lg font-bold text-white flex items-center gap-2 justify-center"><i class="fa-solid fa-faucet-drip text-cyan-400"></i> รายละเอียดบันทึกปริมาณน้ำเสีย</span>',
            html: `
                <div class="text-left text-xs text-slate-300 space-y-2.5 p-3 bg-slate-900/80 rounded-xl border border-slate-800">
                    <div class="flex justify-between border-b border-slate-800 pb-1.5">
                        <span class="text-slate-400">วัน/เวลาที่บันทึก:</span>
                        <span class="font-mono font-bold text-white">${window.App.formatDateTime(item.recorded_at)}</span>
                    </div>
                    <div class="flex justify-between border-b border-slate-800 pb-1.5">
                        <span class="text-slate-400">แหล่งที่มาของน้ำ:</span>
                        <span class="font-semibold text-emerald-300">${item.water_source || item.sampling_point || 'ระบบบำบัดรวมโรงพยาบาล'}</span>
                    </div>
                    <div class="grid grid-cols-2 gap-2 bg-slate-950/60 p-2.5 rounded-lg border border-slate-800">
                        <div>
                            <span class="text-slate-400 block text-[10px]">เลขมิเตอร์เริ่มต้น:</span>
                            <span class="font-mono font-bold text-slate-200">${meterStart.toLocaleString('th-TH', { minimumFractionDigits: 2 })}</span>
                        </div>
                        <div>
                            <span class="text-slate-400 block text-[10px]">เลขมิเตอร์สิ้นสุด:</span>
                            <span class="font-mono font-bold text-white">${meterEnd.toLocaleString('th-TH', { minimumFractionDigits: 2 })}</span>
                        </div>
                        <div>
                            <span class="text-cyan-400 block text-[10px]">น้ำใช้น้ำประปา:</span>
                            <span class="font-mono font-bold text-cyan-300">${waterUsed.toLocaleString('th-TH', { minimumFractionDigits: 2 })} ลบ.ม.</span>
                        </div>
                        <div>
                            <span class="text-sky-400 block text-[10px]">การใช้น้ำบาดาล:</span>
                            <span class="font-mono font-bold text-sky-300">${groundwater.toLocaleString('th-TH', { minimumFractionDigits: 2 })} ลบ.ม.</span>
                        </div>
                        <div class="col-span-2 pt-1.5 border-t border-slate-800 flex justify-between items-center">
                            <span class="text-emerald-400 text-[11px]">ปริมาณน้ำเสียเข้าระบบ (80% ของน้ำรวม):</span>
                            <span class="font-mono font-bold text-emerald-300 text-sm">${wastewater.toLocaleString('th-TH', { minimumFractionDigits: 2 })} ลบ.ม.</span>
                        </div>
                    </div>
                    <div class="flex justify-between border-b border-slate-800 pb-1.5">
                        <span class="text-slate-400">ผู้บันทึกข้อมูล:</span>
                        <span class="text-white font-medium">${item.recorded_by || item.recorder_name || '-'}</span>
                    </div>
                    ${item.notes || item.note ? `
                    <div class="border-t border-slate-800 pt-1.5">
                        <span class="text-slate-400 block text-[10px]">หมายเหตุ:</span>
                        <p class="text-slate-200 text-xs mt-0.5">${item.notes || item.note}</p>
                    </div>` : ''}
                    ${attachHtml}
                </div>
            `,
            showConfirmButton: true,
            confirmButtonText: 'ปิด',
            confirmButtonColor: '#059669',
            background: '#0c1322',
            color: '#f8fafc'
        });
    }

    async deleteRecord(id) {
        const item = this.items.find(x => String(x.id) === String(id));
        if (!item) return;

        const result = await Swal.fire({
            title: 'ยืนยันการลบรายการ?',
            text: `ต้องการลบข้อมูลวันที่ ${window.App.formatDateTime(item.recorded_at)} หรือไม่?`,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#e11d48',
            cancelButtonColor: '#334155',
            confirmButtonText: 'ใช่, ลบรายการ',
            cancelButtonText: 'ยกเลิก',
            background: '#0c1322',
            color: '#f8fafc'
        });

        if (result.isConfirmed) {
            await window.DataStore.delete('influent_wastewater', item.id);
            Swal.fire({
                icon: 'success',
                title: 'ลบสำเร็จ',
                text: 'ลบรายการข้อมูลเรียบร้อยแล้ว',
                timer: 1000,
                showConfirmButton: false,
                toast: true,
                position: 'top-end'
            });
            await this.loadData();
            if (window.DashboardModule && typeof window.DashboardModule.render === 'function') {
                await window.DashboardModule.render();
            }
        }
    }

    async clearAllData() {
        const result = await Swal.fire({
            title: 'ลบข้อมูลปริมาณน้ำเสียทั้งหมด?',
            text: 'การกระทำนี้จะลบรายการบันทึกปริมาณน้ำเสียทั้งหมดในระบบ และไม่สามารถกู้คืนได้!',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#e11d48',
            cancelButtonColor: '#334155',
            confirmButtonText: 'ลบทั้งหมด',
            cancelButtonText: 'ยกเลิก',
            background: '#0c1322',
            color: '#f8fafc'
        });

        if (result.isConfirmed) {
            await window.DataStore.clearTable('influent_wastewater');
            Swal.fire({
                icon: 'success',
                title: 'ล้างข้อมูลสำเร็จ',
                text: 'ล้างข้อมูลตารางปริมาณน้ำเสียเรียบร้อยแล้ว',
                timer: 1200,
                showConfirmButton: false
            });
            await this.loadData();
            if (window.DashboardModule && typeof window.DashboardModule.render === 'function') {
                await window.DashboardModule.render();
            }
        }
    }

    exportExcel() {
        if (!this.filteredItems || this.filteredItems.length === 0) {
            Swal.fire({ icon: 'info', title: 'ไม่มีข้อมูล', text: 'ไม่พบข้อมูลสำหรับส่งออก Excel' });
            return;
        }

        const data = this.filteredItems.map((item, idx) => ({
            'ลำดับ': idx + 1,
            'วัน/เวลา': window.App.formatDateTime(item.recorded_at),
            'แหล่งที่มาของน้ำ': item.water_source || item.sampling_point || 'ระบบบำบัดรวมโรงพยาบาล',
            'เลขมิเตอร์เริ่มต้น': item.meter_start !== undefined && item.meter_start !== null ? item.meter_start : (item.meter_yesterday || 0),
            'เลขมิเตอร์สิ้นสุด': item.meter_today !== undefined && item.meter_today !== null ? item.meter_today : (item.meter_end || 0),
            'น้ำใช้น้ำประปา (ลบ.ม.)': item.total_water_used !== undefined && item.total_water_used !== null ? item.total_water_used : (item.tap_water_used || 0),
            'การใช้น้ำบาดาล (ลบ.ม.)': parseFloat(item.groundwater_used) || 0,
            'น้ำเสีย 80% (ลบ.ม.)': item.wastewater_influent !== undefined && item.wastewater_influent !== null ? item.wastewater_influent : (item.wastewater_80 || 0),
            'ผู้บันทึก': item.recorded_by || item.recorder_name || '-',
            'หมายเหตุ': item.notes || item.note || ''
        }));

        if (typeof XLSX !== 'undefined') {
            const ws = XLSX.utils.json_to_sheet(data);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, 'Influent_Records');
            const dtStr = (window.App && window.App.getLocalDateISO) ? window.App.getLocalDateISO() : new Date().toISOString().substring(0, 10);
            XLSX.writeFile(wb, `Influent_Wastewater_50thHospital_${dtStr}.xlsx`);
        }
    }

    exportCSV() {
        if (!this.filteredItems || this.filteredItems.length === 0) {
            Swal.fire({ icon: 'info', title: 'ไม่มีข้อมูล', text: 'ไม่พบข้อมูลสำหรับส่งออก CSV' });
            return;
        }

        const csvEsc = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""').replace(/\r?\n/g, ' ')}"`;
        let csv = '\uFEFFลำดับ,วัน/เวลา,แหล่งที่มาของน้ำ,เลขมิเตอร์เริ่มต้น,เลขมิเตอร์สิ้นสุด,น้ำใช้น้ำประปา (ลบ.ม.),การใช้น้ำบาดาล (ลบ.ม.),น้ำเสีย 80% (ลบ.ม.),ผู้บันทึก,หมายเหตุ\n';
        this.filteredItems.forEach((item, idx) => {
            const start = item.meter_start !== undefined && item.meter_start !== null ? item.meter_start : (item.meter_yesterday || 0);
            const end = item.meter_today !== undefined && item.meter_today !== null ? item.meter_today : (item.meter_end || 0);
            const water = item.total_water_used !== undefined && item.total_water_used !== null ? item.total_water_used : (item.tap_water_used || 0);
            const gw = parseFloat(item.groundwater_used) || 0;
            const waste = item.wastewater_influent !== undefined && item.wastewater_influent !== null ? item.wastewater_influent : (item.wastewater_80 || 0);

            csv += `${idx + 1},${csvEsc(window.App.formatDateTime(item.recorded_at))},${csvEsc(item.water_source || item.sampling_point || '')},${start},${end},${water},${gw},${waste},${csvEsc(item.recorded_by || '')},${csvEsc(item.notes || '')}\n`;
        });

        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        const dtStr = (window.App && window.App.getLocalDateISO) ? window.App.getLocalDateISO() : new Date().toISOString().substring(0, 10);
        link.download = `Influent_Wastewater_${dtStr}.csv`;
        link.click();
    }

    exportPDF() {
        if (window.App && typeof window.App.exportModulePDF === 'function') {
            window.App.exportModulePDF('influent');
        } else {
            window.print();
        }
    }

    previewData() {
        if (window.App && typeof window.App.showExecutivePreview === 'function') {
            window.App.showExecutivePreview('influent');
        } else {
            window.print();
        }
    }
}

window.InfluentModule = new InfluentModule();
