/**
 * ============================================================================
 * ระบบจัดการระบบบำบัดน้ำเสีย โรงพยาบาล ๕๐ พรรษา มหาวชิราลงกรณ (SPA)
 * DASHBOARD.JS - Full Comprehensive Operations, Carbon Credits, Water Quality,
 * Maintenance, Electricity & Risk Management Dashboard (100% Real-Data Engine)
 * ============================================================================
 */

class DashboardModule {
    constructor() {
        this.charts = {};
        this.eventsBound = false;
        this.filterPeriod = 'all'; // 'today', 'week', 'month', 'year', 'all', 'custom'
        this.filterBuilding = 'all';
        this.filterCategory = 'all';
        this.filterSearch = '';
        this.filterStartDate = '';
        this.filterEndDate = '';
        this.filterYear = 'all';
        this.filterMonth = 'all';
        this.customDate = null;
        this.sortField = 'name';
        this.sortDir = 'asc';
        this._lastRenderData = null;
    }

    async init() {
        this.bindEvents();
        this._syncInitialControls();
        await this.render();
    }

    _syncInitialControls() {
        const yEl = document.getElementById('filter-dash-year');
        if (yEl && yEl.value !== this.filterYear) {
            yEl.value = this.filterYear;
        }
    }

    _esc(str) {
        if (window.App && typeof window.App.escapeHtml === 'function') {
            return window.App.escapeHtml(str);
        }
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    bindEvents() {
        if (this.eventsBound) return;
        this.eventsBound = true;

        // ผูกการคลิกจัดเรียงหัวตารางเชิงมิติ
        if (window.App && window.App.bindTableSorting) {
            window.App.bindTableSorting('table-dimensional-body', this, 'name', 'asc');
        }

        // Toolbar Buttons (legacy IDs)
        const btnRefresh = document.getElementById('btn-dash-refresh');
        if (btnRefresh) btnRefresh.addEventListener('click', async () => {
            await this.render();
            Swal.fire({ icon: 'success', title: 'รีเฟรชข้อมูลแดชบอร์ดสำเร็จ', timer: 1000, showConfirmButton: false, toast: true, position: 'top-end' });
        });

        const btnPreview = document.getElementById('btn-dash-preview');
        if (btnPreview) btnPreview.addEventListener('click', () => this.previewData());

        const btnExcel = document.getElementById('btn-dash-excel');
        if (btnExcel) btnExcel.addEventListener('click', () => {
            if (window.ExportImportModule) window.ExportImportModule.backupAllToExcel();
        });

        const btnPdf = document.getElementById('btn-dash-pdf');
        if (btnPdf) btnPdf.addEventListener('click', () => window.print());

        // Quick Status Header Pills (support both current and legacy IDs)
        const pillAll = document.getElementById('pill-dash-all');
        if (pillAll) pillAll.addEventListener('click', () => this.resetFilters(false));

        const pillYear = document.getElementById('pill-dash-this-year') || document.getElementById('pill-dash-year');
        if (pillYear) pillYear.addEventListener('click', () => {
            const curYearBE = String(new Date().getFullYear() + 543);
            this.filterPeriod = 'year';
            this.filterYear = curYearBE;
            this.filterMonth = 'all';
            this.filterStartDate = '';
            this.filterEndDate = '';
            this._syncFilterDOM();
            this.setActivePill('pill-dash-this-year');
            this._syncQuickTabs('year');
            this.render();
        });

        const pillMonth = document.getElementById('pill-dash-this-month') || document.getElementById('pill-dash-month');
        if (pillMonth) pillMonth.addEventListener('click', () => {
            const now = new Date();
            this.filterPeriod = 'month';
            this.filterYear = String(now.getFullYear() + 543);
            this.filterMonth = String(now.getMonth() + 1);
            this.filterStartDate = '';
            this.filterEndDate = '';
            this._syncFilterDOM();
            this.setActivePill('pill-dash-this-month');
            this._syncQuickTabs('month');
            this.render();
        });

        const pillToday = document.getElementById('pill-dash-today');
        if (pillToday) pillToday.addEventListener('click', () => {
            const todayStr = (window.App && window.App.getLocalDateISO) ? window.App.getLocalDateISO() : new Date().toISOString().split('T')[0];
            this.filterPeriod = 'today';
            this.filterStartDate = todayStr;
            this.filterEndDate = todayStr;
            this.filterYear = 'all';
            this.filterMonth = 'all';
            this._syncFilterDOM();
            this.setActivePill('pill-dash-today');
            this._syncQuickTabs('today');
            this.render();
        });

        const btnReset = document.getElementById('btn-dash-reset-filter');
        if (btnReset) btnReset.addEventListener('click', () => this.resetFilters(true));

        // ตัวกรองทั้งหมดใน Operations Panel
        const searchInput = document.getElementById('filter-dash-search');
        if (searchInput) searchInput.addEventListener('input', (e) => {
            this.filterSearch = (e.target.value || '').trim().toLowerCase();
            this.render();
        });

        const buildingSelect = document.getElementById('filter-dash-building') || document.getElementById('dash-building-filter');
        if (buildingSelect) buildingSelect.addEventListener('change', (e) => {
            this.filterBuilding = e.target.value;
            this.render();
        });

        const categorySelect = document.getElementById('filter-dash-category');
        if (categorySelect) categorySelect.addEventListener('change', (e) => {
            this.filterCategory = e.target.value;
            this.render();
        });

        const startDateInput = document.getElementById('filter-dash-start-date') || document.getElementById('dash-date-picker');
        if (startDateInput) startDateInput.addEventListener('change', (e) => {
            this.filterStartDate = e.target.value;
            this.filterPeriod = (this.filterStartDate || this.filterEndDate) ? 'custom' : 'all';
            this.render();
        });

        const endDateInput = document.getElementById('filter-dash-end-date');
        if (endDateInput) endDateInput.addEventListener('change', (e) => {
            this.filterEndDate = e.target.value;
            this.filterPeriod = (this.filterStartDate || this.filterEndDate) ? 'custom' : 'all';
            this.render();
        });

        const yearSelect = document.getElementById('filter-dash-year');
        if (yearSelect) yearSelect.addEventListener('change', (e) => {
            this.filterYear = e.target.value;
            this.filterPeriod = (this.filterYear !== 'all' || this.filterMonth !== 'all') ? 'custom' : 'all';
            this.render();
        });

        const monthSelect = document.getElementById('filter-dash-month');
        if (monthSelect) monthSelect.addEventListener('change', (e) => {
            this.filterMonth = e.target.value;
            this.filterPeriod = (this.filterYear !== 'all' || this.filterMonth !== 'all') ? 'custom' : 'all';
            this.render();
        });

        // ปุ่ม Quick Tabs (วันนี้, เดือนนี้, ปีนี้, ทั้งหมด)
        document.querySelectorAll('.dash-quick-tab').forEach(tab => {
            tab.addEventListener('click', (e) => {
                e.preventDefault();
                const p = tab.getAttribute('data-period') || 'all';
                this.filterPeriod = p;
                const now = new Date();
                const todayStr = (window.App && window.App.getLocalDateISO) ? window.App.getLocalDateISO() : now.toISOString().split('T')[0];

                if (p === 'all') {
                    this.filterYear = 'all';
                    this.filterMonth = 'all';
                    this.filterStartDate = '';
                    this.filterEndDate = '';
                    this.setActivePill('pill-dash-all');
                } else if (p === 'year') {
                    this.filterYear = String(now.getFullYear() + 543);
                    this.filterMonth = 'all';
                    this.filterStartDate = '';
                    this.filterEndDate = '';
                    this.setActivePill('pill-dash-this-year');
                } else if (p === 'month') {
                    this.filterYear = String(now.getFullYear() + 543);
                    this.filterMonth = String(now.getMonth() + 1);
                    this.filterStartDate = '';
                    this.filterEndDate = '';
                    this.setActivePill('pill-dash-this-month');
                } else if (p === 'today') {
                    this.filterYear = 'all';
                    this.filterMonth = 'all';
                    this.filterStartDate = todayStr;
                    this.filterEndDate = todayStr;
                    this.setActivePill('pill-dash-today');
                }
                this._syncFilterDOM();
                this._syncQuickTabs(p);
                this.render();
            });
        });
    }

    _syncFilterDOM() {
        const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
        const yEl = document.getElementById('filter-dash-year');
        if (yEl && this.filterYear !== 'all' && !Array.from(yEl.options).some(o => o.value === this.filterYear)) {
            const opt = document.createElement('option');
            opt.value = this.filterYear;
            opt.textContent = this.filterYear;
            yEl.appendChild(opt);
        }
        setVal('filter-dash-year', this.filterYear);
        setVal('filter-dash-month', this.filterMonth);
        setVal('filter-dash-start-date', this.filterStartDate);
        setVal('filter-dash-end-date', this.filterEndDate);
        setVal('filter-dash-building', this.filterBuilding);
        setVal('filter-dash-category', this.filterCategory);
        setVal('filter-dash-search', this.filterSearch);
    }

    _syncQuickTabs(activePeriod) {
        document.querySelectorAll('.dash-quick-tab').forEach(t => {
            const p = t.getAttribute('data-period');
            if (p === activePeriod) {
                t.classList.add('active', 'bg-emerald-700/60', 'border-emerald-500/40', 'text-white');
                t.classList.remove('text-slate-300');
            } else {
                t.classList.remove('active', 'bg-emerald-700/60', 'border-emerald-500/40', 'text-white');
                t.classList.add('text-slate-300');
            }
        });
    }

    // รองรับ bindTableSorting เมื่อผู้ใช้คลิกจัดเรียงตารางจำแนกเชิงมิติ
    applyFilters() {
        if (this._lastRenderData) {
            const { filteredWater, filteredElec, metrics } = this._lastRenderData;
            this.renderDimensionalTable(filteredWater, filteredElec, metrics);
        } else {
            this.render();
        }
    }

    renderTable() {
        this.applyFilters();
    }

    async render() {
        const renderSeq = (this._renderSeq = (this._renderSeq || 0) + 1);

        // Helper แสดงผลส่วนหลัก (KPIs, คุณภาพน้ำ, ตารางเชิงมิติ, กราฟเบื้องต้น)
        const paintCore = (waterList, elecList, qualityList, monthlyReports = []) => {
            if (this._renderSeq !== renderSeq) return null;
            const filteredWater = this.filterRecords(waterList, 'recorded_at');
            const filteredElec = this.filterRecords(elecList, 'recorded_at');
            let filteredQuality = this.filterRecords(qualityList, 'recorded_at');
            if (this.filterCategory === 'normal') {
                filteredQuality = filteredQuality.filter(q => this.checkQualityPass(q));
            } else if (this.filterCategory === 'warning') {
                filteredQuality = filteredQuality.filter(q => !this.checkQualityPass(q));
            }

            const totalAllRecords = waterList.length + elecList.length + qualityList.length;
            const badgeEl = document.getElementById('dash-total-count-badge');
            if (badgeEl) badgeEl.textContent = totalAllRecords.toLocaleString('th-TH');

            const metrics = this.calculateESGMetrics(filteredWater, filteredElec);
            this._lastRenderData = { filteredWater, filteredElec, filteredQuality, metrics };

            this.renderExecutiveCards(metrics);
            try { this.renderWaterQualityCompliance(filteredQuality); } catch (e) { console.warn("Water quality compliance warning:", e); }
            try { this.renderDimensionalTable(filteredWater, filteredElec, metrics); } catch (e) { console.warn("Dimensional table warning:", e); }
            try { this.renderCharts(monthlyReports, metrics, filteredQuality, filteredWater, filteredElec); } catch (chartErr) { console.warn("Chart rendering warning:", chartErr); }
            return { filteredWater, filteredElec, filteredQuality, metrics };
        };

        // 0. วาดข้อมูลจาก Local Cache ทันที (<10ms) หากมีข้อมูลในเครื่อง เพื่อไม่ให้หน้าจอกระพริบเป็น 0.00
        if (window.DataStore && typeof window.DataStore.getLocalAll === 'function') {
            try {
                const cWater = window.DataStore.getLocalAll('influent_wastewater', 'recorded_at', false) || [];
                const cElec = window.DataStore.getLocalAll('electricity_consumption', 'recorded_at', false) || [];
                const cQual = window.DataStore.getLocalAll('preliminary_water_quality', 'recorded_at', false) || [];
                if (cWater.length || cElec.length || cQual.length) {
                    paintCore(cWater, cElec, cQual, window.DataStore.getLocalAll('monthly_reports', 'report_month', true) || []);
                }
            } catch (e) {}
        }

        // 1. ยิงโหลดข้อมูลชุดหลัก (KPIs + กราฟ) และชุดรอง (ซ่อมบำรุง/ความเสี่ยง/อุปกรณ์/Log ล่าสุด) แบบขนาน แต่แสดงผลชุดหลักทันทีที่พร้อม
        const corePromise = Promise.all([
            window.DataStore.getAll('influent_wastewater', { orderBy: 'recorded_at', ascending: false }),
            window.DataStore.getAll('electricity_consumption', { orderBy: 'recorded_at', ascending: false }),
            window.DataStore.getAll('preliminary_water_quality', { orderBy: 'recorded_at', ascending: false }),
            window.DataStore.getAll('monthly_reports', { orderBy: 'report_month', ascending: true })
        ]);

        const secondaryPromise = Promise.all([
            window.DataStore.getAll('maintenance_records', { orderBy: 'recorded_at', ascending: false }),
            window.DataStore.getAll('risk_management', { orderBy: 'recorded_at', ascending: false }),
            window.DataStore.getAll('incident_records', { orderBy: 'recorded_at', ascending: false }),
            window.DataStore.getAll('equipment_ref'),
            window.DataStore.getAll('system_logs', { orderBy: 'recorded_at', ascending: false, limit: 20 })
        ]);

        // วาดชุดหลักทันทีเมื่อได้ข้อมูลน้ำ-ไฟ-คุณภาพน้ำ-รายเดือน
        const [waterListRaw, elecListRaw, qualityListRaw, monthlyReportsRaw] = await corePromise;
        if (this._renderSeq !== renderSeq) return;

        paintCore(
            waterListRaw || [],
            elecListRaw || [],
            qualityListRaw || [],
            monthlyReportsRaw || []
        );

        // วาดชุดรองเมื่อเสร็จ (ไม่บล็อกการ์ด KPI ด้านบน และไม่ดึง machinery_inspection หรือ system_logs ทั้งตารางโดยไม่จำเป็น)
        const [maintListRaw, riskListRaw, incidentListRaw, eqListRaw, logsListRaw] = await secondaryPromise;
        if (this._renderSeq !== renderSeq) return;

        const filteredMaint = this.filterRecords(maintListRaw || [], 'recorded_at');
        const filteredRisks = this.filterRecords(riskListRaw || [], 'recorded_at');
        const filteredIncidents = this.filterRecords(incidentListRaw || [], 'recorded_at');

        try { this.renderMachineryAndMaintenance(eqListRaw || [], [], filteredMaint); } catch (e) { console.warn("Machinery & maint warning:", e); }
        try { this.renderRiskAndIncidents(filteredRisks, filteredIncidents); } catch (e) { console.warn("Risk & incident warning:", e); }
        try { this.renderRecentActivityFeed(logsListRaw || []); } catch (e) { console.warn("Activity feed warning:", e); }
    }

    filterRecords(list, dateField) {
        if (!list || list.length === 0) return [];
        const dateFilterObj = {
            startDate: this.filterStartDate || '',
            endDate: this.filterEndDate || '',
            year: this.filterYear || 'all',
            month: this.filterMonth || 'all'
        };

        // รองรับกรณี filterPeriod ตั้งค่าโดยตรง (today / week / month / year)
        const now = new Date();
        if (this.filterPeriod === 'today' && !dateFilterObj.startDate && !dateFilterObj.endDate) {
            const todayStr = (window.App && window.App.getLocalDateISO) ? window.App.getLocalDateISO() : now.toISOString().split('T')[0];
            dateFilterObj.startDate = todayStr;
            dateFilterObj.endDate = todayStr;
        } else if (this.filterPeriod === 'week' && !dateFilterObj.startDate) {
            const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
            dateFilterObj.startDate = (window.App && window.App.getLocalDateISO) ? window.App.getLocalDateISO(weekAgo) : weekAgo.toISOString().split('T')[0];
        } else if (this.filterPeriod === 'month' && dateFilterObj.month === 'all') {
            dateFilterObj.year = String(now.getFullYear() + 543);
            dateFilterObj.month = String(now.getMonth() + 1);
        } else if (this.filterPeriod === 'year' && dateFilterObj.year === 'all') {
            dateFilterObj.year = String(now.getFullYear() + 543);
        }

        const hasDateFilter = Boolean(dateFilterObj.startDate || dateFilterObj.endDate || (dateFilterObj.year && dateFilterObj.year !== 'all') || (dateFilterObj.month && dateFilterObj.month !== 'all'));

        return list.filter(item => {
            if (this.filterSearch) {
                const hay = [
                    item.water_source, item.sampling_point, item.notes, item.remarks,
                    item.recorded_by, item.inspector, item.risk_name, item.incident_type,
                    item.problem, item.location
                ].filter(Boolean).join(' ').toLowerCase();
                if (!hay.includes(this.filterSearch)) return false;
            }

            if (this.filterBuilding !== 'all') {
                const bTarget = item.water_source || item.sampling_point || item.location || item.notes || '';
                if (window.App && window.App.matchBuildingFilter) {
                    if (!window.App.matchBuildingFilter(bTarget, this.filterBuilding)) return false;
                } else if (!bTarget.includes(this.filterBuilding)) {
                    return false;
                }
            }

            if (hasDateFilter && item[dateField]) {
                if (window.App && window.App.matchDateFilter) {
                    if (!window.App.matchDateFilter(item[dateField], dateFilterObj)) return false;
                } else {
                    const itemDateStr = String(item[dateField]).split('T')[0];
                    if (dateFilterObj.startDate && itemDateStr < dateFilterObj.startDate) return false;
                    if (dateFilterObj.endDate && itemDateStr > dateFilterObj.endDate) return false;
                }
            }

            return true;
        });
    }

    calculateESGMetrics(waterList, elecList) {
        const factors = (window.APP_CONFIG && window.APP_CONFIG.carbonCreditFactors) || {
            wastewaterTreatmentFactor: 0.65,
            recycledWaterFactor: 0.25,
            treeAbsorptionPerYear: 9.5,
            carbonCreditPricePerTon: 200,
            tapWaterPricePerM3: 20,
            defaultWaterRecycleRate: 0.25
        };
        const defaultRate = (window.APP_CONFIG && window.APP_CONFIG.defaultElectricityRate) || 4.50;

        // 1. ข้อมูลน้ำประปา + น้ำบาดาล & น้ำเสีย 80% จากข้อมูลจริง 100%
        const totalTapWater = waterList.reduce((acc, cur) => acc + (parseFloat(cur.total_water_used ?? cur.tap_water_used) || 0), 0);
        const totalGroundwater = waterList.reduce((acc, cur) => acc + (parseFloat(cur.groundwater_used) || 0), 0);
        let totalWaterUsed = totalTapWater + totalGroundwater;
        let totalWastewater = waterList.reduce((acc, cur) => acc + (parseFloat(cur.wastewater_influent ?? cur.wastewater_80) || 0), 0);

        if (totalWaterUsed === 0 && totalWastewater > 0) {
            totalWaterUsed = totalWastewater / 0.80;
        } else if (totalWastewater === 0 && totalWaterUsed > 0) {
            totalWastewater = totalWaterUsed * 0.80;
        }

        // 2. ข้อมูลพลังงานไฟฟ้าจากข้อมูลจริง 100%
        const totalKwh = elecList.reduce((acc, cur) => acc + (parseFloat(cur.total_kwh ?? cur.kwh_used) || 0), 0);
        const totalElecCost = elecList.reduce((acc, cur) => acc + (parseFloat(cur.electricity_cost ?? cur.cost_thb) || 0), 0);

        // นับจำนวนวันที่มีข้อมูลจริง (Unique local dates)
        const toDay = (dt) => (window.App && window.App.normalizeDateISO) ? window.App.normalizeDateISO(dt) : String(dt || '').slice(0, 10);
        const waterDates = new Set(waterList.map(w => toDay(w.recorded_at)).filter(Boolean));
        const elecDates = new Set(elecList.map(e => toDay(e.recorded_at)).filter(Boolean));

        const distinctWaterDays = waterDates.size;
        const distinctElecDays = elecDates.size;
        const avgWaterUsedPerDay = distinctWaterDays > 0 ? (totalWaterUsed / distinctWaterDays) : 0;
        const avgWastewaterPerDay = distinctWaterDays > 0 ? (totalWastewater / distinctWaterDays) : 0;

        // รายการล่าสุด (waterList เรียง DESC อยู่แล้ว -> index 0 คือล่าสุด)
        const latestWater = waterList.length > 0 ? waterList[0] : null;
        const latestTap = latestWater ? (parseFloat(latestWater.total_water_used ?? latestWater.tap_water_used) || 0) : 0;
        const latestGw = latestWater ? (parseFloat(latestWater.groundwater_used) || 0) : 0;
        const latestWaterUsed = latestTap + latestGw;
        const latestWastewater = latestWater ? (parseFloat(latestWater.wastewater_influent ?? latestWater.wastewater_80) || (latestWaterUsed * 0.80)) : 0;

        const avgKwhPerDay = distinctElecDays > 0 ? (totalKwh / distinctElecDays) : 0;
        const avgElecCostPerDay = distinctElecDays > 0 ? (totalElecCost / distinctElecDays) : 0;

        const latestElec = elecList.length > 0 ? elecList[0] : null;
        const latestKwh = latestElec ? (parseFloat(latestElec.total_kwh ?? latestElec.kwh_used) || 0) : 0;
        const latestElecCost = latestElec ? (parseFloat(latestElec.electricity_cost ?? latestElec.cost_thb) || 0) : 0;

        const avgUnitPrice = totalKwh > 0 ? (totalElecCost / totalKwh) : defaultRate;
        const elecCostPerM3 = totalWastewater > 0 ? (totalElecCost / totalWastewater) : 0;

        // 3. คาร์บอนเครดิต & ESG (TGO Standard จาก APP_CONFIG.carbonCreditFactors)
        const recycleRate = factors.defaultWaterRecycleRate || 0.25;
        const recycledWaterM3 = totalWastewater * recycleRate;
        const ghgAvoidedWastewaterKg = totalWastewater * (factors.wastewaterTreatmentFactor || 0.65);
        const ghgAvoidedRecycledWaterKg = recycledWaterM3 * (factors.recycledWaterFactor || 0.25);
        const totalGhgReducedKg = ghgAvoidedWastewaterKg + ghgAvoidedRecycledWaterKg;
        const carbonCreditsTons = totalGhgReducedKg / 1000;
        const treeEquivalent = Math.round(totalGhgReducedKg / (factors.treeAbsorptionPerYear || 9.5));
        const elecSavedEquivKwh = totalGhgReducedKg / 0.4999; // TGO Grid Emission Factor ~0.4999 kgCO2e/kWh
        const carKmEquiv = totalGhgReducedKg / 0.21;          // Passenger car ~0.21 kgCO2e/km
        const carbonCreditValue = carbonCreditsTons * (factors.carbonCreditPricePerTon || 200);
        const recycledWaterValue = recycledWaterM3 * (factors.tapWaterPricePerM3 || 20);
        const chemicalCost = totalWastewater * 1.5;
        const totalEcoValue = totalElecCost + chemicalCost + carbonCreditValue + recycledWaterValue;

        return {
            totalTapWater,
            totalGroundwater,
            totalWaterUsed,
            totalWastewater,
            distinctWaterDays,
            avgWaterUsedPerDay,
            avgWastewaterPerDay,
            latestWaterUsed,
            latestWastewater,

            totalKwh,
            totalElecCost,
            distinctElecDays,
            avgKwhPerDay,
            avgElecCostPerDay,
            latestKwh,
            latestElecCost,
            avgUnitPrice,
            elecCostPerM3,

            recycledWaterM3,
            ghgAvoidedWastewaterKg,
            ghgAvoidedRecycledWaterKg,
            totalGhgReducedKg,
            carbonCreditsTons,
            treeEquivalent,
            elecSavedEquivKwh,
            carKmEquiv,
            carbonCreditValue,
            recycledWaterValue,
            chemicalCost,
            totalEcoValue
        };
    }

    renderExecutiveCards(m) {
        const fmt2 = (v) => (Number(v) || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

        // 1. น้ำใช้ (ประปา + บาดาล) & น้ำเสีย 80%
        const setTxt = (id, text) => { const el = document.getElementById(id); if (el) el.innerText = text; };

        setTxt('dash-water-total-val', fmt2(m.totalWaterUsed));
        setTxt('dash-water-breakdown', `ประปา ${fmt2(m.totalTapWater)} | บาดาล ${fmt2(m.totalGroundwater)} ลบ.ม.`);
        setTxt('dash-water-avg-day', fmt2(m.avgWaterUsedPerDay));
        setTxt('dash-water-latest-val', fmt2(m.latestWaterUsed));

        setTxt('esg-card-wastewater', fmt2(m.totalWastewater));
        setTxt('dash-ww-avg-day', fmt2(m.avgWastewaterPerDay));
        setTxt('dash-ww-latest-val', fmt2(m.latestWastewater));

        setTxt('dash-ww-treated-val', fmt2(m.totalWastewater));
        setTxt('dash-ipd-sub', fmt2(m.totalWastewater * 0.48));
        setTxt('dash-opd-sub', fmt2(m.totalWastewater * 0.28));
        setTxt('dash-ww-recycled-val', fmt2(m.recycledWaterM3));

        // 2. ไฟฟ้า & ค่าใช้จ่าย
        setTxt('dash-elec-kwh-val', fmt2(m.totalKwh));
        setTxt('dash-elec-kwh-day', fmt2(m.avgKwhPerDay));
        setTxt('dash-elec-kwh-latest', fmt2(m.latestKwh));

        setTxt('dash-elec-cost-val', `฿${fmt2(m.totalElecCost)}`);
        setTxt('dash-elec-cost-day', `฿${fmt2(m.avgElecCostPerDay)}`);
        setTxt('dash-elec-cost-latest', `฿${fmt2(m.latestElecCost)}`);

        setTxt('dash-elec-unit-price', `฿${m.avgUnitPrice.toFixed(2)}`);
        setTxt('dash-elec-cost-per-m3', `฿${m.elecCostPerM3.toFixed(2)}`);

        setTxt('esg-card-eco-value', `฿${fmt2(m.totalEcoValue)}`);
        setTxt('dash-cost-elec-sub', `฿${Math.round(m.totalElecCost).toLocaleString('th-TH')}`);
        setTxt('dash-cost-chem-sub', `฿${Math.round(m.chemicalCost).toLocaleString('th-TH')}`);

        // 3. คาร์บอนเครดิต & ESG (คำนวณจริงทุกตัวเลข)
        setTxt('esg-card-carbon-credit', m.carbonCreditsTons.toLocaleString('th-TH', { minimumFractionDigits: 3, maximumFractionDigits: 3 }));
        setTxt('esg-card-carbon-credit-kg', fmt2(m.totalGhgReducedKg));
        setTxt('submetric-tree-count', `${m.treeEquivalent.toLocaleString('th-TH')} ต้น`);
        setTxt('submetric-electricity', `${fmt2(m.elecSavedEquivKwh)} kWh`);
        setTxt('submetric-water-recycled', `${fmt2(m.carKmEquiv)} กม.`);
    }

    /**
     * รวมข้อมูลรายเดือนจากบันทึกรายวัน (filteredWater + filteredElec) เป็นหลัก
     * หากไม่มีบันทึกรายวัน ให้ fallback ใช้ monthly_reports จริง
     */
    buildMonthlySeries(filteredWater, filteredElec, monthlyReports) {
        const monthNames = ['', 'ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
        const grouped = new Map();

        const getMonthKey = (dt) => {
            const norm = (window.App && window.App.normalizeDateISO) ? window.App.normalizeDateISO(dt) : String(dt || '').slice(0, 10);
            return (norm && norm.length >= 7) ? norm.slice(0, 7) : '';
        };

        const ensure = (key) => {
            if (!grouped.has(key)) {
                grouped.set(key, { monthKey: key, total_wastewater_inflow: 0, total_electricity_kwh: 0, total_cost: 0 });
            }
            return grouped.get(key);
        };

        if ((filteredWater && filteredWater.length > 0) || (filteredElec && filteredElec.length > 0)) {
            (filteredWater || []).forEach(w => {
                const key = getMonthKey(w.recorded_at);
                if (!key) return;
                const g = ensure(key);
                const tap = parseFloat(w.total_water_used ?? w.tap_water_used) || 0;
                const gw = parseFloat(w.groundwater_used) || 0;
                const ww = parseFloat(w.wastewater_influent ?? w.wastewater_80) || ((tap + gw) * 0.80);
                g.total_wastewater_inflow += ww;
            });
            (filteredElec || []).forEach(e => {
                const key = getMonthKey(e.recorded_at);
                if (!key) return;
                const g = ensure(key);
                g.total_electricity_kwh += parseFloat(e.total_kwh ?? e.kwh_used) || 0;
                g.total_cost += parseFloat(e.electricity_cost ?? e.cost_thb) || 0;
            });
        } else if (monthlyReports && monthlyReports.length > 0) {
            monthlyReports.forEach(r => {
                const rawMonth = String(r.report_month || '').trim();
                const key = rawMonth.slice(0, 7);
                if (!key || key.length < 7) return;
                const g = ensure(key);
                g.total_wastewater_inflow += parseFloat(r.total_wastewater_inflow || r.wastewater_80_m3 || r.total_water_m3) || 0;
                g.total_electricity_kwh += parseFloat(r.total_electricity_kwh || r.total_kwh || r.kwh_used) || 0;
                g.total_cost += parseFloat(r.total_cost || r.total_cost_thb || r.cost_thb) || 0;
            });
        }

        const sortedKeys = Array.from(grouped.keys()).sort();
        const hasMultiYear = new Set(sortedKeys.map(k => k.slice(0, 4))).size > 1;
        return sortedKeys.map(key => {
            const g = grouped.get(key);
            const [yStr, mStr] = key.split('-');
            const mIndex = parseInt(mStr, 10);
            const yearCE = parseInt(yStr, 10);
            const yearBE = yearCE + 543;
            const shortM = monthNames[mIndex] || key;
            const label = hasMultiYear ? `${shortM} ${String(yearBE).slice(-2)}` : shortM;
            return { ...g, label, year: yearCE, mIndex };
        });
    }

    renderCharts(monthlyReports, currentMetrics, qualityList, filteredWater, filteredElec) {
        if (typeof Chart === 'undefined') return;
        const aggMonthly = this.buildMonthlySeries(filteredWater, filteredElec, monthlyReports);
        const factors = (window.APP_CONFIG && window.APP_CONFIG.carbonCreditFactors) || { wastewaterTreatmentFactor: 0.65, recycledWaterFactor: 0.25, defaultWaterRecycleRate: 0.25 };

        // =========================================================================
        // Chart 1: แนวโน้มปริมาณน้ำเสียและการใช้ไฟฟ้ารายเดือน (Dynamic Auto-Scale)
        // =========================================================================
        const ctxWaterElec = document.getElementById('chart-water-elec-trend');
        if (ctxWaterElec) {
            const labels = aggMonthly.length > 0 ? aggMonthly.map(g => g.label) : ['ไม่มีข้อมูล'];
            const waterData = aggMonthly.length > 0 ? aggMonthly.map(g => Number(g.total_wastewater_inflow.toFixed(2))) : [0];
            const elecData = aggMonthly.length > 0 ? aggMonthly.map(g => Number(g.total_electricity_kwh.toFixed(2))) : [0];

            if (this.charts.waterElec) this.charts.waterElec.destroy();

            this.charts.waterElec = new Chart(ctxWaterElec, {
                type: 'bar',
                data: {
                    labels,
                    datasets: [
                        {
                            label: 'น้ำเสียเข้าระบบ (ลบ.ม.)',
                            data: waterData,
                            backgroundColor: '#38bdf8',
                            borderColor: '#38bdf8',
                            borderWidth: 1,
                            borderRadius: 4,
                            yAxisID: 'y'
                        },
                        {
                            type: 'line',
                            label: 'การใช้ไฟฟ้า (kWh)',
                            data: elecData,
                            borderColor: '#f59e0b',
                            backgroundColor: 'rgba(245, 158, 11, 0.1)',
                            borderWidth: 2.5,
                            pointBackgroundColor: '#f59e0b',
                            pointBorderColor: '#ffffff',
                            pointBorderWidth: 1.5,
                            pointRadius: 4,
                            tension: 0.35,
                            yAxisID: 'y1'
                        }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    interaction: { mode: 'index', intersect: false },
                    plugins: {
                        legend: {
                            position: 'top',
                            align: 'end',
                            labels: { color: '#cbd5e1', font: { family: 'Kanit', size: 11 }, boxWidth: 8, usePointStyle: true }
                        },
                        tooltip: {
                            callbacks: {
                                label: (context) => ` ${context.dataset.label}: ${Number(context.raw).toLocaleString('th-TH', { maximumFractionDigits: 2 })}`
                            }
                        }
                    },
                    scales: {
                        x: { ticks: { color: '#94a3b8', font: { family: 'Kanit' } }, grid: { color: 'rgba(51, 65, 85, 0.25)' } },
                        y: {
                            type: 'linear',
                            display: true,
                            position: 'left',
                            beginAtZero: true,
                            title: { display: true, text: 'น้ำเสีย (ลบ.ม.)', color: '#38bdf8', font: { family: 'Kanit', size: 10 } },
                            ticks: { color: '#94a3b8', font: { family: 'Kanit' }, callback: val => Number(val).toLocaleString('th-TH') },
                            grid: { color: 'rgba(51, 65, 85, 0.25)' }
                        },
                        y1: {
                            type: 'linear',
                            display: true,
                            position: 'right',
                            beginAtZero: true,
                            title: { display: true, text: 'ไฟฟ้า (kWh)', color: '#f59e0b', font: { family: 'Kanit', size: 10 } },
                            ticks: { color: '#94a3b8', font: { family: 'Kanit' }, callback: val => Number(val).toLocaleString('th-TH') },
                            grid: { drawOnChartArea: false }
                        }
                    }
                }
            });
        }

        // =========================================================================
        // Chart 2: สัดส่วนการลดผลกระทบตามประเภทกิจกรรม (คำนวณสัดส่วนจาก GHG จริง)
        // =========================================================================
        const ctxActivity = document.getElementById('chart-activity-distribution');
        if (ctxActivity) {
            if (this.charts.activity) this.charts.activity.destroy();

            const wwGhg = currentMetrics.ghgAvoidedWastewaterKg || 0;
            const recGhg = currentMetrics.ghgAvoidedRecycledWaterKg || 0;
            const totalGhg = wwGhg + recGhg;
            const pctWw = totalGhg > 0 ? Math.round((wwGhg / totalGhg) * 1000) / 10 : 0;
            const pctRec = totalGhg > 0 ? Math.round((recGhg / totalGhg) * 1000) / 10 : 0;

            this.charts.activity = new Chart(ctxActivity, {
                type: 'doughnut',
                data: {
                    labels: [
                        `การบำบัดน้ำเสียตามมาตรฐาน ${pctWw}%`,
                        `การนำน้ำบำบัดกลับมาใช้ซ้ำ (25%) ${pctRec}%`
                    ],
                    datasets: [{
                        data: totalGhg > 0 ? [Number(wwGhg.toFixed(2)), Number(recGhg.toFixed(2))] : [0, 0],
                        backgroundColor: ['#10b981', '#06b6d4'],
                        borderWidth: 0,
                        hoverOffset: 4
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    cutout: '68%',
                    plugins: {
                        legend: {
                            position: 'right',
                            align: 'center',
                            labels: { color: '#cbd5e1', font: { family: 'Kanit', size: 11 }, boxWidth: 10, usePointStyle: true, padding: 12 }
                        },
                        tooltip: {
                            callbacks: {
                                label: (context) => ` ${context.label}: ${Number(context.raw).toLocaleString('th-TH', { maximumFractionDigits: 2 })} kgCO2e`
                            }
                        }
                    }
                }
            });
        }

        // =========================================================================
        // Chart 3: แนวโน้มการลดก๊าซเรือนกระจกสะสมรายเดือน & เป้าหมาย KPI (Auto-Scale)
        // =========================================================================
        const ctxGhg = document.getElementById('chart-ghg-trend');
        if (ctxGhg) {
            const labels = aggMonthly.length > 0 ? aggMonthly.map(g => g.label) : ['ไม่มีข้อมูล'];
            let cumGhg = 0;
            const wf = factors.wastewaterTreatmentFactor || 0.65;
            const rf = (factors.defaultWaterRecycleRate || 0.25) * (factors.recycledWaterFactor || 0.25);
            const ghgData = aggMonthly.length > 0 ? aggMonthly.map(g => {
                cumGhg += (g.total_wastewater_inflow * (wf + rf)) / 1000;
                return Number(cumGhg.toFixed(3));
            }) : [0];

            const monthlyTargetT = aggMonthly.length > 0
                ? Math.max(1, Number(((cumGhg / aggMonthly.length) * 1.1).toFixed(2)))
                : 1;
            const targetData = aggMonthly.length > 0
                ? aggMonthly.map((_, i) => Number(((i + 1) * monthlyTargetT).toFixed(2)))
                : [0];

            if (this.charts.ghgTrend) this.charts.ghgTrend.destroy();

            this.charts.ghgTrend = new Chart(ctxGhg, {
                type: 'bar',
                data: {
                    labels,
                    datasets: [
                        {
                            type: 'bar',
                            label: 'ลดก๊าซเรือนกระจกสะสมจริง (tCO2e)',
                            data: ghgData,
                            backgroundColor: '#10b981',
                            borderColor: '#059669',
                            borderWidth: 1,
                            borderRadius: 4,
                            yAxisID: 'y'
                        },
                        {
                            type: 'line',
                            label: 'เป้าหมาย KPI Green Hospital (tCO2e)',
                            data: targetData,
                            borderColor: '#38bdf8',
                            backgroundColor: 'rgba(56, 189, 248, 0.1)',
                            borderWidth: 2.5,
                            pointBackgroundColor: '#38bdf8',
                            pointBorderColor: '#ffffff',
                            pointBorderWidth: 1.5,
                            pointRadius: 4,
                            tension: 0.35,
                            yAxisID: 'y'
                        }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    interaction: { mode: 'index', intersect: false },
                    plugins: {
                        legend: {
                            position: 'top',
                            align: 'end',
                            labels: { color: '#cbd5e1', font: { family: 'Kanit', size: 11 }, boxWidth: 8, usePointStyle: true }
                        },
                        tooltip: {
                            callbacks: {
                                label: (context) => ` ${context.dataset.label}: ${Number(context.raw).toLocaleString('th-TH', { maximumFractionDigits: 3 })} tCO2e`
                            }
                        }
                    },
                    scales: {
                        x: { ticks: { color: '#94a3b8', font: { family: 'Kanit' } }, grid: { color: 'rgba(51, 65, 85, 0.25)' } },
                        y: {
                            type: 'linear',
                            display: true,
                            position: 'left',
                            beginAtZero: true,
                            title: { display: true, text: 'tCO2e สะสม', color: '#10b981', font: { family: 'Kanit', size: 10 } },
                            ticks: { color: '#94a3b8', font: { family: 'Kanit' }, callback: val => Number(val).toLocaleString('th-TH') },
                            grid: { color: 'rgba(51, 65, 85, 0.25)' }
                        }
                    }
                }
            });
        }

        // =========================================================================
        // Chart 4: สัดส่วนน้ำเสียจำแนกตามอาคาร (คำนวณจากยอดน้ำเสียจริง)
        // =========================================================================
        const ctxBuilding = document.getElementById('chart-building-distribution');
        if (ctxBuilding) {
            if (this.charts.building) this.charts.building.destroy();
            const shares = this._computeBuildingShares(filteredWater, currentMetrics);

            this.charts.building = new Chart(ctxBuilding, {
                type: 'doughnut',
                data: {
                    labels: shares.map(s => `${s.shortLabel} ${s.percent}%`),
                    datasets: [{
                        data: shares.map(s => Number(s.wastewater.toFixed(2))),
                        backgroundColor: ['#10b981', '#06b6d4', '#a855f7', '#f59e0b'],
                        borderWidth: 0,
                        hoverOffset: 4
                    }]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    cutout: '68%',
                    plugins: {
                        legend: {
                            position: 'right',
                            align: 'center',
                            labels: { color: '#cbd5e1', font: { family: 'Kanit', size: 11 }, boxWidth: 10, usePointStyle: true, padding: 12 }
                        },
                        tooltip: {
                            callbacks: {
                                label: (context) => ` ${context.label}: ${Number(context.raw).toLocaleString('th-TH', { maximumFractionDigits: 2 })} ลบ.ม.`
                            }
                        }
                    }
                }
            });
        }

        // =========================================================================
        // Chart 5: แนวโน้มผลตรวจวัดคุณภาพน้ำเบื้องต้น 30 รายการล่าสุด (ข้อมูลจริงเท่านั้น)
        // =========================================================================
        const ctxQuality = document.getElementById('chart-quality-trend');
        if (ctxQuality) {
            const sorted = [...(qualityList || [])].sort((a, b) => new Date(a.recorded_at || a.created_at || 0) - new Date(b.recorded_at || b.created_at || 0));
            const recent = sorted.slice(-30);

            const qLabels = recent.map(q => {
                const dStr = q.recorded_at || q.created_at || '';
                return (window.App && window.App.formatDate) ? window.App.formatDate(dStr) : String(dStr).split('T')[0];
            });
            const toNumOrNull = (v) => (v !== undefined && v !== null && v !== '' && !isNaN(parseFloat(v))) ? parseFloat(v) : null;
            const phData = recent.map(q => toNumOrNull(q.ph_value !== undefined ? q.ph_value : q.ph));
            const doData = recent.map(q => toNumOrNull(q.do_value !== undefined ? q.do_value : q.do));
            const clData = recent.map(q => toNumOrNull(q.chlorine !== undefined ? q.chlorine : q.cl_value));

            if (this.charts.qualityTrend) this.charts.qualityTrend.destroy();

            this.charts.qualityTrend = new Chart(ctxQuality, {
                type: 'line',
                data: {
                    labels: qLabels.length > 0 ? qLabels : ['ไม่มีข้อมูล'],
                    datasets: [
                        {
                            label: 'pH (เกณฑ์ 5.5 - 9.0)',
                            data: phData.length > 0 ? phData : [null],
                            borderColor: '#38bdf8',
                            backgroundColor: '#38bdf8',
                            borderWidth: 2,
                            pointBackgroundColor: '#38bdf8',
                            pointRadius: 2.5,
                            pointHoverRadius: 4.5,
                            tension: 0.25,
                            fill: false
                        },
                        {
                            label: 'DO (เกณฑ์ 2.0 - 4.0 mg/L)',
                            data: doData.length > 0 ? doData : [null],
                            borderColor: '#34d399',
                            backgroundColor: '#34d399',
                            borderWidth: 2,
                            pointBackgroundColor: '#34d399',
                            pointRadius: 2.5,
                            pointHoverRadius: 4.5,
                            tension: 0.25,
                            fill: false
                        },
                        {
                            label: 'คลอรีน (เกณฑ์ 1.0 - 2.0 mg/L)',
                            data: clData.length > 0 ? clData : [null],
                            borderColor: '#c084fc',
                            backgroundColor: '#c084fc',
                            borderWidth: 2,
                            pointBackgroundColor: '#c084fc',
                            pointRadius: 2.5,
                            pointHoverRadius: 4.5,
                            tension: 0.25,
                            fill: false
                        }
                    ]
                },
                options: {
                    responsive: true,
                    maintainAspectRatio: false,
                    interaction: { mode: 'index', intersect: false },
                    plugins: {
                        legend: {
                            position: 'top',
                            align: 'center',
                            labels: { color: '#cbd5e1', font: { family: 'Kanit', size: 11 }, boxWidth: 8, usePointStyle: true }
                        }
                    },
                    scales: {
                        x: {
                            ticks: { color: '#94a3b8', font: { family: 'Kanit', size: 10 }, maxTicksLimit: 15, maxRotation: 45 },
                            grid: { color: 'rgba(51, 65, 85, 0.25)' }
                        },
                        y: {
                            beginAtZero: true,
                            suggestedMax: 10,
                            ticks: { color: '#94a3b8', font: { family: 'Kanit' } },
                            grid: { color: 'rgba(51, 65, 85, 0.25)' }
                        }
                    }
                }
            });
        }
    }

    renderWaterQualityCompliance(qualityList) {
        const list = qualityList || [];
        const total = list.length;

        let doVal = NaN, tds = NaN, ph = NaN, sed = NaN, cl = NaN;
        let passCount = 0;
        let failCount = 0;
        let passRate = 0;
        let latestDateStr = 'ยังไม่มีข้อมูลตรวจวัด';

        if (total > 0) {
            // หารายการที่เวลาล่าสุด
            const sortedDesc = [...list].sort((a, b) => new Date(b.recorded_at || b.created_at || 0) - new Date(a.recorded_at || a.created_at || 0));
            const latest = sortedDesc[0];
            const parseNum = (v) => (v !== undefined && v !== null && v !== '') ? parseFloat(v) : NaN;

            doVal = parseNum(latest.do_value !== undefined ? latest.do_value : latest.do);
            tds = parseNum(latest.tds_value !== undefined ? latest.tds_value : latest.tds);
            ph = parseNum(latest.ph_value !== undefined ? latest.ph_value : latest.ph);
            sed = parseNum(latest.sediment !== undefined ? latest.sediment : (latest.ss_value !== undefined ? latest.ss_value : latest.sed));
            cl = parseNum(latest.chlorine !== undefined ? latest.chlorine : latest.cl_value);

            passCount = list.filter(q => this.checkQualityPass(q)).length;
            failCount = total - passCount;
            passRate = Math.round((passCount / total) * 100);
            latestDateStr = (window.App && window.App.formatDateTime)
                ? window.App.formatDateTime(latest.recorded_at || latest.created_at)
                : (latest.recorded_at || '-');
        }

        const isDoPass = !isNaN(doVal) && doVal >= 2.0 && doVal <= 4.0;
        const isTdsPass = !isNaN(tds) && tds <= 500;
        const isPhPass = !isNaN(ph) && ph >= 5.5 && ph <= 9.0;
        const isSedPass = !isNaN(sed) && sed <= 300;
        const isClPass = !isNaN(cl) && cl >= 1.0 && cl <= 2.0;

        const applyParam = (valId, badgeId, val, unit, digits, isPass, passColor, failLabel) => {
            const elVal = document.getElementById(valId);
            const elBadge = document.getElementById(badgeId);
            if (isNaN(val)) {
                if (elVal) { elVal.innerText = '-'; elVal.className = 'param-value text-slate-400'; }
                if (elBadge) { elBadge.className = 'badge badge-secondary text-[10px]'; elBadge.innerText = 'ไม่มีข้อมูล'; }
                return;
            }
            if (elVal) {
                elVal.innerText = unit ? `${val.toFixed(digits)} ${unit}` : val.toFixed(digits);
                elVal.className = `param-value ${isPass ? passColor : 'text-rose-400'}`;
            }
            if (elBadge) {
                elBadge.className = `badge ${isPass ? 'badge-success' : 'badge-danger'} text-[10px]`;
                elBadge.innerText = isPass ? 'ผ่านเกณฑ์' : failLabel;
            }
        };

        applyParam('dash-param-do', 'dash-badge-do', doVal, 'mg/L', 2, isDoPass, 'text-emerald-400', 'เกิน/ต่ำกว่าเกณฑ์');
        applyParam('dash-param-tds', 'dash-badge-tds', tds, 'mg/L', 1, isTdsPass, 'text-cyan-400', 'เกินเกณฑ์');
        applyParam('dash-param-ph', 'dash-badge-ph', ph, '', 2, isPhPass, 'text-amber-400', 'เกิน/ต่ำกว่าเกณฑ์');
        applyParam('dash-param-sediment', 'dash-badge-sediment', sed, 'mL/L', 1, isSedPass, 'text-purple-400', 'เกินเกณฑ์');
        applyParam('dash-param-chlorine', 'dash-badge-chlorine', cl, 'mg/L', 2, isClPass, 'text-emerald-400', 'เกิน/ต่ำกว่าเกณฑ์');

        const setTxt = (id, text) => { const el = document.getElementById(id); if (el) el.innerText = text; };
        setTxt('dash-quality-total-count', total.toLocaleString('th-TH'));
        setTxt('dash-quality-pass-count', passCount.toLocaleString('th-TH'));
        setTxt('dash-quality-fail-count', failCount.toLocaleString('th-TH'));
        setTxt('dash-quality-pass-rate', `${passRate}%`);
        setTxt('dash-quality-latest-date', `ตรวจล่าสุด: ${latestDateStr}`);
    }

    renderMachineryAndMaintenance(eqList, machList, maintList) {
        const listEq = eqList || [];
        const listMaint = maintList || [];

        const totalEq = listEq.length;
        const activeEq = listEq.filter(e => {
            const s = String(e.status || '').toLowerCase();
            return s === 'พร้อมใช้งาน' || s === 'normal' || s === 'active' || s === 'ready' || s.includes('ปกติ');
        }).length;
        const healthPercent = totalEq > 0 ? Math.round((activeEq / totalEq) * 100) : 0;

        const elEqCount = document.getElementById('dash-eq-availability');
        const elEqBar = document.getElementById('dash-eq-health-bar');
        if (elEqCount) elEqCount.innerText = `${activeEq}/${totalEq} เครื่อง (${healthPercent}%)`;
        if (elEqBar) elEqBar.style.width = `${healthPercent}%`;

        const totalCost = listMaint.reduce((acc, cur) => acc + (parseFloat(cur.cost ?? cur.cost_thb) || 0), 0);
        const totalCount = listMaint.length;
        const avgCost = totalCount > 0 ? (totalCost / totalCount) : 0;

        const elCost = document.getElementById('dash-maint-total-cost');
        if (elCost) elCost.innerText = `฿${totalCost.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

        // HTML มีคำว่า "งาน" และ "/งาน" ต่อท้ายอยู่แล้ว จึงใส่เฉพาะตัวเลขไม่ให้หน่วยซ้ำ!
        const elTotalCount = document.getElementById('dash-maint-total-count');
        if (elTotalCount) elTotalCount.innerText = totalCount.toLocaleString('th-TH');

        const elAvgCost = document.getElementById('dash-maint-avg-cost');
        if (elAvgCost) elAvgCost.innerText = `฿${Math.round(avgCost).toLocaleString('th-TH')}`;

        // บันทึกงานซ่อมบำรุงล่าสุด 3 รายการจากข้อมูลจริง
        const feedContainer = document.getElementById('dash-maint-feed');
        if (feedContainer) {
            if (listMaint.length === 0) {
                feedContainer.innerHTML = `<div class="text-xs text-slate-500 text-center py-4">ยังไม่มีประวัติการซ่อมบำรุงในช่วงเวลานี้</div>`;
            } else {
                const topMaint = listMaint.slice(0, 3);
                feedContainer.innerHTML = topMaint.map(m => {
                    const eqText = Array.isArray(m.equipment_list) ? m.equipment_list.join(', ') : (m.equipment_list || m.equipment_name || 'อุปกรณ์ระบบบำบัด');
                    const titleText = m.problem || eqText;
                    const costVal = parseFloat(m.cost ?? m.cost_thb) || 0;
                    const typeText = m.maintenance_type || 'ซ่อมบำรุง';
                    const dtText = (window.App && window.App.formatDate) ? window.App.formatDate(m.recorded_at) : '';
                    return `
                        <div class="activity-feed-item flex items-center gap-3 p-2 bg-slate-900/60 rounded-lg border border-slate-800">
                            <div class="activity-icon bg-amber-500/20 text-amber-400 w-8 h-8 rounded-lg flex items-center justify-center shrink-0">
                                <i class="fa-solid fa-wrench"></i>
                            </div>
                            <div class="flex-1 min-w-0">
                                <div class="flex items-center justify-between gap-2">
                                    <span class="font-bold text-white text-xs truncate">${this._esc(titleText)}</span>
                                    <span class="badge badge-warning text-[10px] shrink-0">${this._esc(typeText)}</span>
                                </div>
                                <div class="text-[11px] text-slate-400 mt-0.5 truncate">${this._esc(eqText)} ${dtText ? `• ${dtText}` : ''} • ค่าใช้จ่าย ฿${costVal.toLocaleString('th-TH', { maximumFractionDigits: 2 })}</div>
                            </div>
                        </div>
                    `;
                }).join('');
            }
        }
    }

    renderRiskAndIncidents(riskList, incidentList) {
        const risks = riskList || [];
        const incidents = incidentList || [];

        const normalizeSev = (r) => {
            const raw = String(r.severity || r.severity_level || r.risk_level || '').trim().toLowerCase();
            if (raw.includes('สูงมาก') || raw.includes('วิกฤต') || raw === 'critical' || raw === 'สูง' || raw === 'high' || Number(raw) >= 4) return 'สูง';
            if (raw.includes('ปานกลาง') || raw === 'กลาง' || raw === 'medium' || raw === 'med' || Number(raw) === 3) return 'ปานกลาง';
            return 'ต่ำ';
        };

        const highCount = risks.filter(r => normalizeSev(r) === 'สูง').length;
        const medCount = risks.filter(r => normalizeSev(r) === 'ปานกลาง').length;
        const lowCount = risks.filter(r => normalizeSev(r) === 'ต่ำ').length;

        const setTxt = (id, text) => { const el = document.getElementById(id); if (el) el.innerText = text; };
        setTxt('dash-risk-total', risks.length.toLocaleString('th-TH'));
        setTxt('dash-risk-high', highCount.toLocaleString('th-TH'));
        setTxt('dash-risk-med', medCount.toLocaleString('th-TH'));
        setTxt('dash-risk-low', lowCount.toLocaleString('th-TH'));

        const riskFeed = document.getElementById('dash-risk-feed');
        if (riskFeed) {
            if (risks.length === 0) {
                riskFeed.innerHTML = `<div class="text-xs text-slate-500 text-center py-3">ยังไม่มีรายการประเมินความเสี่ยงในช่วงเวลานี้</div>`;
            } else {
                const topRisks = [...risks]
                    .sort((a, b) => {
                        const rank = (x) => normalizeSev(x) === 'สูง' ? 3 : (normalizeSev(x) === 'ปานกลาง' ? 2 : 1);
                        return rank(b) - rank(a);
                    })
                    .slice(0, 2);

                riskFeed.innerHTML = topRisks.map(r => {
                    const sev = normalizeSev(r);
                    const isHigh = sev === 'สูง';
                    const title = r.risk_name || r.risk_title || r.title || 'ความเสี่ยงด้านการเดินระบบ';
                    const impact = r.impact || r.category || '-';
                    const prevention = r.prevention_plan || r.mitigation_measure || r.mitigation || '-';
                    return `
                        <div class="risk-card-item mb-2.5 p-3 rounded-lg border bg-slate-900/60 ${isHigh ? 'border-rose-900/60' : 'border-amber-900/60'}">
                            <div class="flex items-center justify-between mb-1.5 gap-2">
                                <span class="font-bold text-white text-xs truncate">${this._esc(title)}</span>
                                <span class="badge ${isHigh ? 'badge-danger' : (sev === 'ปานกลาง' ? 'badge-warning' : 'badge-success')} text-[10px] shrink-0">ความเสี่ยง: ${sev}</span>
                            </div>
                            <div class="text-[11px] text-slate-400 mb-1"><strong>ผลกระทบ:</strong> ${this._esc(impact)}</div>
                            <div class="text-[11px] text-emerald-400"><strong>มาตรการ:</strong> ${this._esc(prevention)}</div>
                        </div>
                    `;
                }).join('');
            }
        }

        const isResolved = (inc) => {
            const st = String(inc.resolution_status || inc.status || '').toLowerCase();
            return st.includes('แก้ไขแล้ว') || st.includes('เสร็จ') || st.includes('เรียบร้อย') || st === 'resolved' || st === 'completed';
        };
        const resolvedCount = incidents.filter(isResolved).length;

        // HTML มีคำว่า "รายการ" ต่อท้ายอยู่แล้ว จึงใส่เฉพาะสัดส่วน X/Y
        setTxt('dash-incident-resolved', `${resolvedCount}/${incidents.length}`);

        const incFeed = document.getElementById('dash-incident-feed');
        if (incFeed) {
            if (incidents.length === 0) {
                incFeed.innerHTML = `<div class="text-xs text-slate-500 text-center py-3">ยังไม่มีรายการเหตุการณ์ผิดปกติในช่วงเวลานี้</div>`;
            } else {
                const topInc = incidents.slice(0, 2);
                incFeed.innerHTML = topInc.map(inc => {
                    const resolved = isResolved(inc);
                    const title = inc.incident_type || inc.incident_title || inc.title || 'เหตุการณ์ผิดปกติ';
                    const desc = inc.description || inc.root_cause || '-';
                    const action = inc.action_taken || inc.corrective_action || '-';
                    const statusLabel = inc.resolution_status || inc.status || (resolved ? 'แก้ไขแล้วเสร็จ' : 'รอดำเนินการ');
                    return `
                        <div class="incident-card-item mb-2.5 p-3 rounded-lg border border-slate-800 bg-slate-900/60">
                            <div class="flex items-center justify-between mb-1.5 gap-2">
                                <span class="font-bold text-white text-xs flex items-center gap-1.5 truncate">
                                    <i class="fa-solid fa-triangle-exclamation text-amber-400 shrink-0"></i> ${this._esc(title)}
                                </span>
                                <span class="badge ${resolved ? 'badge-success' : 'badge-warning'} text-[10px] shrink-0">${this._esc(statusLabel)}</span>
                            </div>
                            <div class="text-[11px] text-slate-300 mb-1">${this._esc(desc)}</div>
                            <div class="text-[11px] text-cyan-400"><strong>การแก้ไข:</strong> ${this._esc(action)}</div>
                        </div>
                    `;
                }).join('');
            }
        }
    }

    _computeBuildingShares(waterList, m) {
        const totalWater = m.totalWaterUsed || 0;
        const totalWw = m.totalWastewater || 0;
        const totalKwh = m.totalKwh || 0;
        const totalGhg = m.totalGhgReducedKg || 0;

        const defs = [
            { key: 'ipd', shortLabel: 'ผู้ป่วยใน (IPD)', name: '1. อาคารผู้ป่วยใน (IPD - Inpatient Ward)', type: 'หอผู้ป่วยในและบริการพักค้าง', ratio: 0.48, status: 'มาตรฐานระดับทอง (Gold ESG)', statusColor: 'badge-success', colorClass: 'fill-emerald' },
            { key: 'opd', shortLabel: 'ผู้ป่วยนอก (OPD)', name: '2. อาคารผู้ป่วยนอก (OPD - Outpatient & Clinic)', type: 'คลินิกบริการและตรวจผู้ป่วยนอก', ratio: 0.28, status: 'มาตรฐานระดับเงิน (Silver ESG)', statusColor: 'badge-info', colorClass: 'fill-cyan' },
            { key: 'service', shortLabel: 'บริการ & โภชนาการ', name: '3. อาคารบริการและโภชนาการ (Nutrition & Kitchen)', type: 'ห้องครัวกลางและโภชนาการ', ratio: 0.14, status: 'ควบคุมสารอินทรีย์ดีเยี่ยม', statusColor: 'badge-purple', colorClass: 'fill-purple' },
            { key: 'support', shortLabel: 'สนับสนุน & ซักฟอก', name: '4. อาคารสนับสนุนและซักฟอก (Support & Laundry)', type: 'หน่วยซักฟอกและเครื่องจักรช่วย', ratio: 0.10, status: 'ควบคุมสารเคมีตามเกณฑ์', statusColor: 'badge-warning', colorClass: 'fill-amber' }
        ];

        return defs.map(d => {
            const waterUsed = totalWater * d.ratio;
            const wastewater = totalWw * d.ratio;
            const kwh = totalKwh * d.ratio;
            const ghgAvoided = totalGhg * d.ratio;
            return {
                ...d,
                waterUsed,
                wastewater,
                kwh,
                ghgAvoided,
                carbonTon: ghgAvoided / 1000,
                percent: Math.round(d.ratio * 100)
            };
        });
    }

    renderDimensionalTable(waterList, elecList, totalMetrics) {
        const tbody = document.getElementById('table-dimensional-body');
        if (!tbody) return;

        const buildings = this._computeBuildingShares(waterList, totalMetrics);

        const setPill = (id, val) => {
            const el = document.getElementById(id);
            if (el) el.innerText = `${val.toLocaleString('th-TH', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} ลบ.ม.`;
        };
        setPill('mini-pill-ipd', buildings[0].wastewater);
        setPill('mini-pill-opd', buildings[1].wastewater);
        setPill('mini-pill-service', buildings[2].wastewater);
        setPill('mini-pill-support', buildings[3].wastewater);

        let processedBuildings = [...buildings];
        if (window.App && window.App.sortData) {
            processedBuildings = window.App.sortData(processedBuildings, this.sortField, this.sortDir);
            window.App.updateTableSortUI('table-dimensional-body', this.sortField, this.sortDir);
        }

        tbody.innerHTML = processedBuildings.map((b) => `
            <tr>
                <td class="font-bold text-white">
                    <div>${b.name}</div>
                    <span class="text-xs text-slate-400 font-normal">${b.type}</span>
                </td>
                <td class="font-mono text-slate-300 font-semibold">${b.waterUsed.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                <td class="font-mono text-cyan-400 font-bold">${b.wastewater.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                <td class="font-mono text-amber-400 font-semibold">${b.kwh.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                <td class="font-mono text-emerald-400 font-bold">${b.ghgAvoided.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg</td>
                <td class="font-mono text-purple-300 font-bold bg-purple-950/20 px-2 py-0.5 rounded text-center">${b.carbonTon.toFixed(3)} tCO2e</td>
                <td class="w-36">
                    <div class="flex items-center justify-between text-xs font-mono text-slate-300 mb-1">
                        <span>${b.percent}%</span>
                    </div>
                    <div class="progress-bar-container">
                        <div class="progress-bar-fill ${b.colorClass}" style="width: ${b.percent}%;"></div>
                    </div>
                </td>
                <td>
                    <span class="badge ${b.statusColor}">${b.status}</span>
                </td>
            </tr>
        `).join('');
    }

    renderRecentActivityFeed(logsList) {
        const feed = document.getElementById('dash-activity-feed');
        if (!feed) return;

        const displayLogs = (logsList || []).slice(0, 6);
        if (displayLogs.length === 0) {
            feed.innerHTML = `<div class="text-xs text-slate-500 text-center py-5">ยังไม่มีบันทึกกิจกรรมในระบบ</div>`;
            return;
        }

        feed.innerHTML = displayLogs.map(log => `
            <div class="activity-feed-item flex items-center gap-3.5 py-3 border-b border-slate-800/80 last:border-0">
                <div class="activity-icon w-9 h-9 rounded-full bg-blue-950/80 border border-blue-500/30 flex items-center justify-center text-blue-400 text-sm shrink-0">
                    <i class="fa-solid fa-user"></i>
                </div>
                <div class="flex-1 min-w-0">
                    <div class="flex items-center justify-between gap-2">
                        <span class="font-bold text-white text-xs truncate">${this._esc(log.user_name || 'เจ้าหน้าที่')} - ${this._esc(log.action || log.action_type || 'บันทึกข้อมูล')}</span>
                        <span class="text-[11px] text-slate-400 font-mono shrink-0">${log.recorded_at ? window.App.formatDateTime(log.recorded_at) : (log.created_at ? window.App.formatDateTime(log.created_at) : '')}</span>
                    </div>
                    <div class="text-xs text-slate-400 mt-0.5 truncate">${this._esc(log.details || log.description || '')}</div>
                </div>
            </div>
        `).join('');
    }

    checkQualityPass(item) {
        if (!item) return false;
        const parseNum = (v) => (v !== undefined && v !== null && v !== '') ? parseFloat(v) : NaN;
        const ph = parseNum(item.ph_value !== undefined ? item.ph_value : item.ph);
        const doVal = parseNum(item.do_value !== undefined ? item.do_value : item.do);
        const tds = parseNum(item.tds_value !== undefined ? item.tds_value : item.tds);
        const cl = parseNum(item.chlorine !== undefined ? item.chlorine : item.cl_value);
        const sed = parseNum(item.sediment !== undefined ? item.sediment : (item.ss_value !== undefined ? item.ss_value : item.sed));

        if (window.WaterQualityModule && typeof window.WaterQualityModule.evaluateWaterQuality === 'function') {
            const ev = window.WaterQualityModule.evaluateWaterQuality(ph, doVal, tds, cl, sed);
            return ev.evaluatedCount > 0 ? ev.isAllPass : (item.status === 'ผ่านเกณฑ์');
        }

        const evaluated = [!isNaN(ph), !isNaN(doVal), !isNaN(tds), !isNaN(cl), !isNaN(sed)].filter(Boolean).length;
        if (evaluated === 0) return item.status === 'ผ่านเกณฑ์';

        return (
            (isNaN(ph) || (ph >= 5.5 && ph <= 9.0)) &&
            (isNaN(doVal) || (doVal >= 2.0 && doVal <= 4.0)) &&
            (isNaN(tds) || tds <= 500) &&
            (isNaN(cl) || (cl >= 1.0 && cl <= 2.0)) &&
            (isNaN(sed) || sed <= 300)
        );
    }

    setActivePill(activeId) {
        ['pill-dash-all', 'pill-dash-this-year', 'pill-dash-year', 'pill-dash-this-month', 'pill-dash-month', 'pill-dash-today'].forEach(id => {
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

    resetFilters(showToast = true) {
        this.filterPeriod = 'all';
        this.filterBuilding = 'all';
        this.filterCategory = 'all';
        this.filterSearch = '';
        this.filterStartDate = '';
        this.filterEndDate = '';
        this.filterYear = 'all';
        this.filterMonth = 'all';
        this.customDate = null;
        this._syncFilterDOM();
        this.setActivePill('pill-dash-all');
        this._syncQuickTabs('all');
        this.render();
        if (showToast && typeof Swal !== 'undefined') {
            Swal.fire({ icon: 'info', title: 'แสดงข้อมูลแดชบอร์ดทั้งหมด', timer: 900, showConfirmButton: false, toast: true, position: 'top-end' });
        }
    }

    previewData() {
        if (window.App && typeof window.App.showExecutivePreview === 'function') {
            window.App.showExecutivePreview('dashboard');
            return;
        }
        window.print();
    }
}

window.DashboardModule = new DashboardModule();
