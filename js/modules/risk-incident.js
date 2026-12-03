/**
 * ============================================================================
 * ระบบจัดการระบบบำบัดน้ำเสีย โรงพยาบาล ๕๐ พรรษา มหาวชิราลงกรณ (SPA)
 * RISK-INCIDENT.JS - บริหารความเสี่ยง & รายงานเหตุการณ์ผิดปกติ
 * ค้นหา & ปฏิบัติการข้อมูล, เพิ่ม, ลบ, แก้ไข, นำเข้า Excel/CSV, ดาวน์โหลดแม่แบบ
 * ============================================================================
 */

class RiskIncidentModule {
    constructor() {
        this.risks = [];
        this.filteredRisks = [];
        this.incidents = [];
        this.filteredIncidents = [];
        this.editingRiskId = null;
        this.editingIncidentId = null;
        this.sortField = 'recorded_at';
        this.sortDir = 'desc';
        this.currentPage = 1;
        this.incidentCurrentPage = 1;
        this.pageSize = 10;
        this.sortOrder = 'date_desc';
        this.activeTab = 'risk'; // 'risk' or 'incident'
        this.eventsBound = false;
        this.isSavingRisk = false;
        this.isSavingIncident = false;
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

    _toLocalDatetimeInput(rawDate) {
        const d = rawDate ? new Date(rawDate) : new Date();
        const safe = isNaN(d.getTime()) ? new Date() : d;
        return new Date(safe.getTime() - (safe.getTimezoneOffset() * 60000)).toISOString().slice(0, 16);
    }

    _setSelectValueSafe(selectId, value, fallback = '') {
        const el = document.getElementById(selectId);
        if (!el) return;
        const val = (value !== undefined && value !== null && String(value).trim() !== '') ? String(value).trim() : fallback;
        if (el.tagName === 'SELECT' && val) {
            const exists = Array.from(el.options).some(opt => opt.value === val);
            if (!exists) {
                const opt = document.createElement('option');
                opt.value = val;
                opt.textContent = val;
                el.appendChild(opt);
            }
        }
        el.value = val;
    }

    _isRiskControlled(status) {
        const s = String(status || '').trim().toLowerCase();
        return s.includes('ควบคุมได้') || s.includes('ยุติ') || s.includes('เสร็จ') || s === 'controlled' || s === 'closed';
    }

    _isIncidentResolved(status) {
        const s = String(status || '').trim().toLowerCase();
        return s.includes('แก้ไขแล้ว') || s.includes('เสร็จ') || s === 'resolved' || s === 'closed';
    }

    _matchSeverityFilter(rawSeverity, filterCategory) {
        if (!filterCategory || filterCategory === 'all') return true;
        const s = String(rawSeverity || '').trim().toLowerCase();
        if (filterCategory === 'ต่ำ') {
            return s === 'ต่ำ' || s === 'ต่ำมาก' || s === 'เล็กน้อย' || s === 'low';
        }
        if (filterCategory === 'ปานกลาง') {
            return s === 'ปานกลาง' || s === 'กลาง' || s === 'medium';
        }
        if (filterCategory === 'สูง') {
            return s === 'สูง' || s === 'รุนแรง' || s === 'high';
        }
        if (filterCategory === 'วิกฤต') {
            return s === 'วิกฤต' || s === 'สูงมาก' || s === 'critical';
        }
        return s === filterCategory.toLowerCase();
    }

    _refreshDashboard() {
        if (window.DashboardModule && typeof window.DashboardModule.render === 'function') {
            window.DashboardModule.render();
        }
    }

    async init() {
        this.bindEvents();
        this.switchTab(this.activeTab || 'risk');
        await this.loadData();
    }

    bindEvents() {
        if (this.eventsBound) return;
        this.eventsBound = true;

        // ผูกปุ่มสลับแท็บความเสี่ยง & เหตุการณ์ผิดปกติ
        const tabRisk = document.getElementById('tab-btn-risk');
        const tabIncident = document.getElementById('tab-btn-incident');
        if (tabRisk) tabRisk.addEventListener('click', () => this.switchTab('risk'));
        if (tabIncident) tabIncident.addEventListener('click', () => this.switchTab('incident'));

        // ผูกปุ่มบันทึกตัวอย่าง (ขึ้นกับแท็บที่เปิดอยู่)
        const btnAutoGen = document.getElementById('btn-risk-auto-gen');
        if (btnAutoGen) {
            btnAutoGen.addEventListener('click', () => {
                if (this.activeTab === 'incident') {
                    this.generateSampleIncident();
                } else {
                    this.generateSampleRisk();
                }
            });
        }

        // ผูกการคลิกจัดเรียงหัวตารางอัตโนมัติ
        if (window.App && window.App.bindTableSorting) {
            window.App.bindTableSorting('table-risk-body', this, 'recorded_at', 'desc');
            window.App.bindTableSorting('table-incident-body', this, 'recorded_at', 'desc');
        }

        // ตัวเลือกจัดเรียงลำดับ (Sort Order)
        const sortOrderEl = document.getElementById('filter-risk-sort-order');
        if (sortOrderEl) {
            sortOrderEl.addEventListener('change', (e) => {
                this.sortOrder = e.target.value;
                if (this.sortOrder === 'date_desc') {
                    this.sortField = 'recorded_at';
                    this.sortDir = 'desc';
                } else if (this.sortOrder === 'date_asc') {
                    this.sortField = 'recorded_at';
                    this.sortDir = 'asc';
                } else if (this.sortOrder === 'id_asc') {
                    this.sortField = 'id';
                    this.sortDir = 'asc';
                } else if (this.sortOrder === 'id_desc') {
                    this.sortField = 'id';
                    this.sortDir = 'desc';
                }
                this.currentPage = 1;
                this.incidentCurrentPage = 1;
                this.applyFilters();
            });
        }

        // ตัวเลือกจำนวนรายการต่อหน้า (Page Size)
        const pageSizeEl = document.getElementById('filter-risk-page-size');
        if (pageSizeEl) {
            this.pageSize = pageSizeEl.value === 'all' ? 'all' : (parseInt(pageSizeEl.value, 10) || 10);
            pageSizeEl.addEventListener('change', (e) => {
                this.pageSize = e.target.value === 'all' ? 'all' : (parseInt(e.target.value, 10) || 10);
                this.currentPage = 1;
                this.incidentCurrentPage = 1;
                this.applyFilters();
            });
        }

        // ปุ่มเปิด Modal บันทึกความเสี่ยง / เหตุการณ์ผิดปกติ
        const btnAddRisk = document.getElementById('btn-add-risk');
        if (btnAddRisk) btnAddRisk.addEventListener('click', () => this.openAddRiskModal());

        const btnAddRiskAuto = document.getElementById('btn-add-risk-auto');
        if (btnAddRiskAuto) btnAddRiskAuto.addEventListener('click', () => this.openAddRiskModal());

        const btnAddIncident = document.getElementById('btn-add-incident');
        if (btnAddIncident) btnAddIncident.addEventListener('click', () => this.openAddIncidentModal());

        const btnResetFilter = document.getElementById('btn-risk-reset-filter');
        if (btnResetFilter) btnResetFilter.addEventListener('click', () => this.resetFilters());

        // Status Header Quick Pills (รองรับทั้ง ID ใหม่และ ID เก่า)
        const pillAll = document.getElementById('pill-risk-all');
        if (pillAll) pillAll.addEventListener('click', () => this.resetFilters());

        const pillYear = document.getElementById('pill-risk-this-year') || document.getElementById('pill-risk-year');
        if (pillYear) pillYear.addEventListener('click', () => this.filterByCurrentYear());

        const pillMonth = document.getElementById('pill-risk-this-month') || document.getElementById('pill-risk-month');
        if (pillMonth) pillMonth.addEventListener('click', () => this.filterByCurrentMonth());

        const pillToday = document.getElementById('pill-risk-today');
        if (pillToday) pillToday.addEventListener('click', () => this.filterByToday());

        const btnAddYear = document.getElementById('btn-add-year-risk');
        if (btnAddYear) btnAddYear.addEventListener('click', () => this.promptAddYear());

        // ตัวกรองทั้งหมด
        const inputSearch = document.getElementById('filter-risk-search');
        if (inputSearch) inputSearch.addEventListener('input', (e) => {
            this.filters.search = e.target.value;
            this.currentPage = 1;
            this.incidentCurrentPage = 1;
            this.applyFilters();
        });

        const selectCategory = document.getElementById('filter-risk-category');
        if (selectCategory) selectCategory.addEventListener('change', (e) => {
            this.filters.category = e.target.value;
            this.currentPage = 1;
            this.incidentCurrentPage = 1;
            this.applyFilters();
        });

        const selectBuilding = document.getElementById('filter-risk-building');
        if (selectBuilding) selectBuilding.addEventListener('change', (e) => {
            this.filters.building = e.target.value;
            this.currentPage = 1;
            this.incidentCurrentPage = 1;
            this.applyFilters();
        });

        const inputStartDate = document.getElementById('filter-risk-start-date');
        if (inputStartDate) inputStartDate.addEventListener('change', (e) => {
            this.filters.startDate = e.target.value;
            this.currentPage = 1;
            this.incidentCurrentPage = 1;
            this.applyFilters();
        });

        const inputEndDate = document.getElementById('filter-risk-end-date');
        if (inputEndDate) inputEndDate.addEventListener('change', (e) => {
            this.filters.endDate = e.target.value;
            this.currentPage = 1;
            this.incidentCurrentPage = 1;
            this.applyFilters();
        });

        const selectYear = document.getElementById('filter-risk-year');
        if (selectYear) {
            this.filters.year = selectYear.value || 'all';
            selectYear.addEventListener('change', (e) => {
                this.filters.year = e.target.value;
                this.currentPage = 1;
                this.incidentCurrentPage = 1;
                this.applyFilters();
            });
        }

        const selectMonth = document.getElementById('filter-risk-month');
        if (selectMonth) {
            this.filters.month = selectMonth.value || 'all';
            selectMonth.addEventListener('change', (e) => {
                this.filters.month = e.target.value;
                this.currentPage = 1;
                this.incidentCurrentPage = 1;
                this.applyFilters();
            });
        }

        // ใช้ Universal Dropzone จาก AttachmentManager อย่างเดียว ไม่ผูก listener ซ้ำซ้อน
        if (window.AttachmentManager && typeof window.AttachmentManager.bindUniversalDropzone === 'function') {
            window.AttachmentManager.bindUniversalDropzone('risk', { inputId: 'risk-form-image', label: 'เอกสารประเมินความเสี่ยง' });
            window.AttachmentManager.bindUniversalDropzone('inc', { inputId: 'inc-form-image', label: 'ภาพ/เอกสารเหตุการณ์ผิดปกติ' });
        }

        // ฟอร์มบันทึกความเสี่ยง
        const formRisk = document.getElementById('form-risk');
        if (formRisk) {
            formRisk.addEventListener('submit', (e) => {
                e.preventDefault();
                this.saveRiskData();
            });
        }

        // ฟอร์มบันทึกเหตุการณ์ผิดปกติ
        const formIncident = document.getElementById('form-incident');
        if (formIncident) {
            formIncident.addEventListener('submit', (e) => {
                e.preventDefault();
                this.saveIncidentData();
            });
        }
    }

    switchTab(tab = 'risk') {
        this.activeTab = tab === 'incident' ? 'incident' : 'risk';
        const secRisk = document.getElementById('section-risk-view');
        const secIncident = document.getElementById('section-incident-view');
        const tabRisk = document.getElementById('tab-btn-risk');
        const tabIncident = document.getElementById('tab-btn-incident');
        const btnAutoGen = document.getElementById('btn-risk-auto-gen');

        if (this.activeTab === 'risk') {
            if (secRisk) { secRisk.style.display = 'block'; secRisk.classList.remove('hidden'); }
            if (secIncident) { secIncident.style.display = 'none'; secIncident.classList.add('hidden'); }
            if (tabRisk) tabRisk.classList.add('active');
            if (tabIncident) tabIncident.classList.remove('active');
            if (btnAutoGen) {
                btnAutoGen.innerHTML = `<i class="fa-solid fa-bolt text-slate-950"></i> บันทึกความเสี่ยงตัวอย่าง`;
            }
        } else {
            if (secRisk) { secRisk.style.display = 'none'; secRisk.classList.add('hidden'); }
            if (secIncident) { secIncident.style.display = 'block'; secIncident.classList.remove('hidden'); }
            if (tabRisk) tabRisk.classList.remove('active');
            if (tabIncident) tabIncident.classList.add('active');
            if (btnAutoGen) {
                btnAutoGen.innerHTML = `<i class="fa-solid fa-bolt text-slate-950"></i> บันทึกเหตุการณ์ตัวอย่าง`;
            }
        }
        this.updateTotalBadge();
    }

    updateTotalBadge() {
        const badge = document.getElementById('risk-total-count-badge');
        if (badge) {
            const count = this.activeTab === 'incident'
                ? (this.filteredIncidents ? this.filteredIncidents.length : 0)
                : (this.filteredRisks ? this.filteredRisks.length : 0);
            badge.textContent = count;
        }
    }

    async generateSampleRisk() {
        const currentName = (window.AuthService && window.AuthService.getCurrentUser()?.full_name) || 'แสงตะวัน ชาวเขา';
        const sample = {
            recorded_at: new Date().toISOString(),
            risk_name: 'ความดันในท่อส่งน้ำเสียสูงผิดปกติจากเศษขยะอุดตัน',
            severity_level: 'ปานกลาง',
            likelihood: 'ปานกลาง',
            impact: 'อาจทำให้ท่อแตกหรือปั๊มสูบน้ำเสียทำงานหนักเกินพิกัด',
            prevention_plan: 'ติดตั้งเกจวัดแรงดันพร้อมระบบแจ้งเตือน และกำหนดรอบตรวจล้างตะแกรงดักขยะทุกวัน',
            status: 'ควบคุมได้',
            risk_manager: currentName
        };
        try {
            const res = await window.DataStore.insert('risk_management', sample);
            await this.loadData();
            this._refreshDashboard();
            Swal.fire({
                icon: res && res.error ? 'warning' : 'success',
                title: res && res.error ? 'บันทึกความเสี่ยงตัวอย่างในเครื่องแล้ว' : 'บันทึกความเสี่ยงตัวอย่างสำเร็จ',
                text: res && res.error ? `ซิงค์ Cloud ไม่สำเร็จ: ${res.error}` : sample.risk_name,
                timer: 1800,
                showConfirmButton: false
            });
        } catch (err) {
            console.error('Error generating sample risk:', err);
            Swal.fire({ icon: 'error', title: 'บันทึกไม่สำเร็จ', text: err.message });
        }
    }

    async generateSampleIncident() {
        const nowIso = new Date().toISOString();
        const currentName = (window.AuthService && window.AuthService.getCurrentUser()?.full_name) || 'แสงตะวัน ชาวเขา';
        const sample = {
            recorded_at: nowIso,
            incident_date: nowIso,
            incident_type: 'ระดับน้ำในบ่อพักสูงเกินเกณฑ์ปกติ (High Level Alert)',
            severity: 'ปานกลาง',
            description: 'ลูกลอยตัดต่อวงจรปั๊ม SP-1 ขัดข้องชั่วคราวจากคราบไขมันเกาะ',
            action_taken: 'ช่างเวรเข้าทำความสะอาดลูกลอยและทดสอบเดินปั๊ม SP-2 สำรองทันที',
            resolution_status: 'แก้ไขแล้วเสร็จ',
            reporter: currentName
        };
        try {
            const res = await window.DataStore.insert('incident_records', sample);
            await this.loadData();
            this._refreshDashboard();
            Swal.fire({
                icon: res && res.error ? 'warning' : 'success',
                title: res && res.error ? 'บันทึกเหตุการณ์ตัวอย่างในเครื่องแล้ว' : 'บันทึกเหตุการณ์ตัวอย่างสำเร็จ',
                text: res && res.error ? `ซิงค์ Cloud ไม่สำเร็จ: ${res.error}` : sample.incident_type,
                timer: 1800,
                showConfirmButton: false
            });
        } catch (err) {
            console.error('Error generating sample incident:', err);
            Swal.fire({ icon: 'error', title: 'บันทึกไม่สำเร็จ', text: err.message });
        }
    }

    setActivePill(activeId) {
        const pillIds = ['pill-risk-all', 'pill-risk-this-year', 'pill-risk-this-month', 'pill-risk-today', 'pill-risk-year', 'pill-risk-month'];
        pillIds.forEach(id => {
            const el = document.getElementById(id);
            if (!el) return;
            if (id === activeId) {
                el.classList.add('active', 'border-emerald-500/40', 'text-emerald-400', 'bg-emerald-950/40');
                el.classList.remove('border-slate-700', 'text-slate-300', 'bg-slate-900/60');
            } else {
                el.classList.remove('active', 'border-emerald-500/40', 'text-emerald-400', 'bg-emerald-950/40', 'tag-emerald-glow');
                el.classList.add('border-slate-700', 'text-slate-300', 'bg-slate-900/60');
            }
        });
    }

    async promptAddYear() {
        const { value: newYear } = await Swal.fire({
            title: 'เพิ่มปี พ.ศ. สำหรับตัวกรองความเสี่ยง',
            input: 'text',
            inputLabel: 'ระบุปี พ.ศ. (เช่น 2570, 2566)',
            inputPlaceholder: '2570',
            showCancelButton: true,
            confirmButtonText: 'เพิ่มปี',
            cancelButtonText: 'ยกเลิก',
            inputValidator: (value) => {
                if (!value || isNaN(value) || value.length !== 4) {
                    return 'กรุณาระบุปี พ.ศ. 4 หลักให้ถูกต้อง เช่น 2570';
                }
            }
        });

        if (newYear) {
            const select = document.getElementById('filter-risk-year');
            if (select) {
                this._setSelectValueSafe('filter-risk-year', newYear, 'all');
                this.filters.year = newYear;
                this.currentPage = 1;
                this.incidentCurrentPage = 1;
                this.applyFilters();
                Swal.fire({ icon: 'success', title: `เพิ่มปี พ.ศ. ${newYear} เรียบร้อย`, timer: 1200, showConfirmButton: false });
            }
        }
    }

    filterByCurrentYear() {
        const currentYearBE = String(new Date().getFullYear() + 543);
        this.filters.startDate = '';
        this.filters.endDate = '';
        this.filters.month = 'all';
        this.filters.year = currentYearBE;
        const startEl = document.getElementById('filter-risk-start-date');
        const endEl = document.getElementById('filter-risk-end-date');
        const monthEl = document.getElementById('filter-risk-month');
        if (startEl) startEl.value = '';
        if (endEl) endEl.value = '';
        if (monthEl) monthEl.value = 'all';
        this._setSelectValueSafe('filter-risk-year', currentYearBE, 'all');
        this.setActivePill('pill-risk-this-year');
        this.currentPage = 1;
        this.incidentCurrentPage = 1;
        this.applyFilters();
    }

    filterByCurrentMonth() {
        const now = new Date();
        const currentYearBE = String(now.getFullYear() + 543);
        const currentMonth = String(now.getMonth() + 1);
        this.filters.startDate = '';
        this.filters.endDate = '';
        this.filters.year = currentYearBE;
        this.filters.month = currentMonth;
        const startEl = document.getElementById('filter-risk-start-date');
        const endEl = document.getElementById('filter-risk-end-date');
        const monthEl = document.getElementById('filter-risk-month');
        if (startEl) startEl.value = '';
        if (endEl) endEl.value = '';
        this._setSelectValueSafe('filter-risk-year', currentYearBE, 'all');
        if (monthEl) monthEl.value = currentMonth;
        this.setActivePill('pill-risk-this-month');
        this.currentPage = 1;
        this.incidentCurrentPage = 1;
        this.applyFilters();
    }

    filterByToday() {
        const todayIso = (window.App && typeof window.App.getLocalDateISO === 'function')
            ? window.App.getLocalDateISO()
            : new Date().toISOString().split('T')[0];
        this.filters.year = 'all';
        this.filters.month = 'all';
        this.filters.startDate = todayIso;
        this.filters.endDate = todayIso;
        const startEl = document.getElementById('filter-risk-start-date');
        const endEl = document.getElementById('filter-risk-end-date');
        const yearEl = document.getElementById('filter-risk-year');
        const monthEl = document.getElementById('filter-risk-month');
        if (startEl) startEl.value = todayIso;
        if (endEl) endEl.value = todayIso;
        if (yearEl) yearEl.value = 'all';
        if (monthEl) monthEl.value = 'all';
        this.setActivePill('pill-risk-today');
        this.currentPage = 1;
        this.incidentCurrentPage = 1;
        this.applyFilters();
    }

    async loadData() {
        const localDb = (window.DataStore && typeof window.DataStore.getLocalDatabase === 'function')
            ? window.DataStore.getLocalDatabase()
            : {};
        const cachedRisks = localDb['risk_management'] || [];
        const cachedIncidents = localDb['incident_records'] || [];
        if ((cachedRisks.length > 0 || cachedIncidents.length > 0) && (!this.risks || this.risks.length === 0)) {
            this.risks = cachedRisks;
            this.incidents = cachedIncidents;
            this.applyFilters();
        }

        const [freshRisks, freshIncidents] = await Promise.all([
            window.DataStore.getAll('risk_management', { orderBy: 'recorded_at', ascending: false }),
            window.DataStore.getAll('incident_records', { orderBy: 'recorded_at', ascending: false })
        ]);

        this.risks = freshRisks || [];
        this.incidents = freshIncidents || [];
        this.applyFilters();
    }

    applyFilters() {
        this.filteredRisks = this.risks.filter(item => {
            if (this.filters.search) {
                const q = this.filters.search.toLowerCase();
                const hay = [
                    item.risk_name, item.risk_title, item.impact,
                    item.prevention_plan, item.mitigation_measure,
                    item.risk_manager, item.responsible_person, item.status
                ].map(v => String(v || '').toLowerCase()).join(' ');
                if (!hay.includes(q)) return false;
            }

            if (this.filters.building && this.filters.building !== 'all') {
                const b = this.filters.building.toLowerCase();
                const hay = [
                    item.location, item.building, item.risk_name, item.impact, item.prevention_plan
                ].map(v => String(v || '').toLowerCase()).join(' ');
                if (!hay.includes(b) && b !== 'ระบบบำบัดน้ำเสีย') return false;
            }

            if (this.filters.category !== 'all') {
                if (!this._matchSeverityFilter(item.severity_level || item.severity, this.filters.category)) return false;
            }

            const dateVal = item.recorded_at || item.created_at;
            if (window.App && window.App.matchDateFilter) {
                if (!window.App.matchDateFilter(dateVal, this.filters)) return false;
            } else if (dateVal) {
                const itemDateStr = String(dateVal).split('T')[0].split(' ')[0];
                if (this.filters.startDate && itemDateStr < this.filters.startDate) return false;
                if (this.filters.endDate && itemDateStr > this.filters.endDate) return false;
            }

            return true;
        });

        this.filteredIncidents = this.incidents.filter(item => {
            if (this.filters.search) {
                const q = this.filters.search.toLowerCase();
                const hay = [
                    item.incident_type, item.incident_title, item.description,
                    item.root_cause, item.action_taken, item.corrective_action,
                    item.reporter, item.reported_by, item.resolution_status
                ].map(v => String(v || '').toLowerCase()).join(' ');
                if (!hay.includes(q)) return false;
            }

            if (this.filters.building && this.filters.building !== 'all') {
                const b = this.filters.building.toLowerCase();
                const hay = [
                    item.location, item.building, item.incident_type, item.description, item.action_taken
                ].map(v => String(v || '').toLowerCase()).join(' ');
                if (!hay.includes(b) && b !== 'ระบบบำบัดน้ำเสีย') return false;
            }

            if (this.filters.category !== 'all') {
                if (!this._matchSeverityFilter(item.severity || item.severity_level, this.filters.category)) return false;
            }

            const incDate = item.recorded_at || item.incident_date || item.created_at;
            if (window.App && window.App.matchDateFilter) {
                if (!window.App.matchDateFilter(incDate, this.filters)) return false;
            } else if (incDate) {
                const itemDateStr = String(incDate).split('T')[0].split(' ')[0];
                if (this.filters.startDate && itemDateStr < this.filters.startDate) return false;
                if (this.filters.endDate && itemDateStr > this.filters.endDate) return false;
            }

            return true;
        });

        if (window.App && window.App.sortData) {
            this.filteredRisks = window.App.sortData(this.filteredRisks, this.sortField, this.sortDir);
            window.App.updateTableSortUI('table-risk-body', this.sortField, this.sortDir);

            this.filteredIncidents = window.App.sortData(this.filteredIncidents, this.sortField, this.sortDir);
            window.App.updateTableSortUI('table-incident-body', this.sortField, this.sortDir);
        }

        this.renderRiskTable(this.filteredRisks);
        this.renderIncidentTable(this.filteredIncidents);
        this.updateTotalBadge();
    }

    renderTable() {
        this.renderRiskTable(this.filteredRisks);
        this.renderIncidentTable(this.filteredIncidents);
    }

    resetFilters() {
        this.filters = { search: '', category: 'all', building: 'all', startDate: '', endDate: '', year: 'all', month: 'all' };
        const ids = [
            'filter-risk-search', 'filter-risk-building', 'filter-risk-category',
            'filter-risk-start-date', 'filter-risk-end-date', 'filter-risk-year', 'filter-risk-month'
        ];
        ids.forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = el.tagName === 'SELECT' ? 'all' : '';
        });
        this.currentPage = 1;
        this.incidentCurrentPage = 1;
        this.setActivePill('pill-risk-all');
        this.applyFilters();
    }

    renderRiskTable(list) {
        const tbody = document.getElementById('table-risk-body');
        if (!tbody) return;

        const safeList = Array.isArray(list) ? list : [];
        const totalItems = safeList.length;
        const highRiskCount = safeList.filter(item => {
            const s = String(item.severity_level || item.severity || '').toLowerCase();
            return s.includes('สูง') || s.includes('วิกฤต') || s === 'high' || s === 'critical';
        }).length;
        const controlledCount = safeList.filter(item => this._isRiskControlled(item.status)).length;
        const inProgressCount = totalItems - controlledCount;
        const controlledPct = totalItems > 0 ? Math.round((controlledCount / totalItems) * 100) : 0;

        if (totalItems === 0) {
            tbody.innerHTML = `<tr><td colspan="9" class="text-center py-6 text-slate-500">ไม่พบรายการความเสี่ยง</td></tr>`;
            const tfoot = document.getElementById('table-risk-foot');
            if (tfoot) tfoot.innerHTML = '';

            if (window.App && window.App.renderPagination) {
                window.App.renderPagination({
                    containerId: 'pagination-risk',
                    totalItems: 0,
                    currentPage: 1,
                    pageSize: this.pageSize,
                    summaryCards: [
                        { title: 'ความเสี่ยงทั้งหมด', value: '0 รายการ', subText: 'ตามเงื่อนไขที่กรอง', icon: 'fa-solid fa-triangle-exclamation', color: 'cyan' },
                        { title: 'ความเสี่ยงระดับสูง/วิกฤต', value: '0 รายการ', subText: 'ต้องเฝ้าระวังใกล้ชิด', icon: 'fa-solid fa-fire', color: 'emerald' },
                        { title: 'สถานะมาตรการป้องกัน', value: '0%', subText: 'ยังไม่มีข้อมูลตามตัวกรอง', icon: 'fa-solid fa-shield-halved', color: 'blue' },
                        { title: 'กำลังดำเนินการแก้ไข', value: '0 รายการ', subText: 'ไม่มีรายการค้างดำเนินการ', icon: 'fa-solid fa-clock-rotate-left', color: 'purple' }
                    ]
                });
            }
            return;
        }

        const isAll = this.pageSize === 'all' || parseInt(this.pageSize, 10) >= 99999;
        const actualPageSize = isAll ? totalItems : (parseInt(this.pageSize, 10) || 10);
        const totalPages = isAll ? 1 : Math.max(1, Math.ceil(totalItems / actualPageSize));
        if (this.currentPage > totalPages) this.currentPage = totalPages;
        if (this.currentPage < 1) this.currentPage = 1;

        const startIndex = (this.currentPage - 1) * actualPageSize;
        const pageItems = isAll ? safeList : safeList.slice(startIndex, startIndex + actualPageSize);

        tbody.innerHTML = pageItems.map((item, idx) => {
            const globalIdx = startIndex + idx + 1;
            const rkDate = item.recorded_at || item.created_at || '-';
            const formattedDate = (window.App && rkDate !== '-') ? window.App.formatDateTime(rkDate) : rkDate;
            const rkName = this._esc(item.risk_name || item.risk_title || '-');
            const rkSevRaw = item.severity_level || item.severity || 'ปานกลาง';
            const rkSev = this._esc(rkSevRaw);
            const isHigh = String(rkSevRaw).includes('สูง') || String(rkSevRaw).includes('วิกฤต') || String(rkSevRaw).toLowerCase() === 'high';
            const isLow = String(rkSevRaw).includes('ต่ำ') || String(rkSevRaw).toLowerCase() === 'low';
            const sevBadge = isHigh ? 'badge-danger' : (isLow ? 'badge-info' : 'badge-warning');
            const rkImpact = this._esc(item.impact || '-');
            const rkPlan = this._esc(item.prevention_plan || item.mitigation_measure || '-');
            const rkStatusRaw = item.status || 'กำลังดำเนินการ';
            const rkStatus = this._esc(rkStatusRaw);
            const statusBadge = this._isRiskControlled(rkStatusRaw) ? 'badge-success' : 'badge-warning';
            const rkMgr = this._esc(item.risk_manager || item.responsible_person || '-');
            const hasFile = Boolean(item.image_url || item.file_url);
            const safeId = this._esc(item.id);

            return `
                <tr>
                    <td class="text-slate-400 font-mono text-center">${globalIdx}</td>
                    <td class="font-mono text-xs text-slate-300 whitespace-nowrap">${this._esc(formattedDate)}</td>
                    <td class="font-semibold text-white">${rkName}</td>
                    <td><span class="badge ${sevBadge}">${rkSev}</span></td>
                    <td class="text-xs text-slate-300">${rkImpact}</td>
                    <td class="text-xs text-emerald-400 font-medium">${rkPlan}</td>
                    <td><span class="badge ${statusBadge}">${rkStatus}</span></td>
                    <td class="text-xs text-slate-300">${rkMgr}</td>
                    <td class="text-center">
                        <div class="flex items-center justify-center gap-1.5">
                            ${hasFile ? `
                                <button type="button" class="btn btn-outline btn-icon btn-sm text-emerald-400 hover:text-white" onclick="window.RiskIncidentModule.openRiskFile('${safeId}')" title="เปิดดู/ดาวน์โหลดเอกสารหรือรูปภาพแนบ">
                                    <i class="fa-solid fa-paperclip"></i>
                                </button>
                            ` : ''}
                            <button type="button" class="btn btn-outline btn-icon btn-sm text-blue-400 hover:text-white" onclick="window.RiskIncidentModule.viewRiskDetails('${safeId}')" title="ดูรายละเอียด">
                                <i class="fa-solid fa-eye"></i>
                            </button>
                            <button type="button" class="btn btn-outline btn-icon btn-sm text-amber-400 hover:text-white" onclick="window.RiskIncidentModule.openEditRiskModal('${safeId}')" title="แก้ไข">
                                <i class="fa-solid fa-pen-to-square"></i>
                            </button>
                            <button type="button" class="btn btn-outline btn-icon btn-sm text-rose-400 hover:text-white" onclick="window.RiskIncidentModule.deleteRiskRecord('${safeId}')" title="ลบ">
                                <i class="fa-solid fa-trash-can"></i>
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

        const tfoot = document.getElementById('table-risk-foot');
        if (tfoot) {
            tfoot.innerHTML = `
                <tr class="table-summary-row border-t-2 border-emerald-500/50">
                    <td class="text-center font-bold text-emerald-400 py-3.5"><i class="fa-solid fa-calculator"></i> รวม</td>
                    <td colspan="2" class="font-bold text-emerald-300 py-3.5">
                        <span class="inline-flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span> ผลรวมทั้งสิ้น (${totalItems.toLocaleString()} รายการ):</span>
                    </td>
                    <td class="font-bold py-3.5 text-xs">
                        ${highRiskCount > 0 ? `<span class="badge badge-danger text-xs py-1 px-2">ความเสี่ยงสูง/วิกฤต ${highRiskCount} รายการ</span>` : '<span class="badge badge-success text-xs py-1 px-2">ไม่มีความเสี่ยงสูง/วิกฤต</span>'}
                    </td>
                    <td colspan="3" class="text-xs text-emerald-300 py-3.5">ควบคุมได้แล้ว ${controlledCount}/${totalItems} รายการ (${controlledPct}%)</td>
                    <td colspan="2" class="text-xs text-slate-400 text-center py-3.5">${inProgressCount > 0 ? `กำลังดำเนินการ ${inProgressCount} รายการ` : 'ควบคุมครบทุกรายการ'}</td>
                </tr>
            `;
        }

        const summaryCards = [
            {
                title: 'บันทึกประเมินความเสี่ยง',
                value: `${totalItems.toLocaleString()} รายการ`,
                subText: 'ตามตัวกรองที่เลือก',
                icon: 'fa-solid fa-shield-halved',
                color: 'cyan'
            },
            {
                title: 'ความเสี่ยงระดับสูง/วิกฤต',
                value: `${highRiskCount} รายการ`,
                subText: highRiskCount > 0 ? 'ต้องเฝ้าระวังและติดตามใกล้ชิด' : 'ไม่มีความเสี่ยงระดับสูง',
                icon: 'fa-solid fa-triangle-exclamation',
                color: highRiskCount > 0 ? 'rose' : 'emerald'
            },
            {
                title: 'ควบคุมความเสี่ยงได้แล้ว',
                value: `${controlledPct}% (${controlledCount}/${totalItems})`,
                subText: 'สัดส่วนรายการที่ควบคุมได้/ยุติแล้ว',
                icon: 'fa-solid fa-circle-check',
                color: controlledPct >= 80 ? 'emerald' : 'amber'
            },
            {
                title: 'อยู่ระหว่างดำเนินการควบคุม',
                value: `${inProgressCount} รายการ`,
                subText: inProgressCount > 0 ? 'กำลังดำเนินการตามแผนป้องกัน' : 'ควบคุมได้ครบทุกรายการ',
                icon: 'fa-solid fa-clock-rotate-left',
                color: inProgressCount > 0 ? 'amber' : 'purple'
            }
        ];

        if (window.App && window.App.renderPagination) {
            window.App.renderPagination({
                containerId: 'pagination-risk',
                totalItems: totalItems,
                currentPage: this.currentPage,
                pageSize: this.pageSize,
                summaryCards: summaryCards,
                onPageChange: (p) => {
                    this.currentPage = p;
                    this.renderRiskTable(this.filteredRisks);
                },
                onPageSizeChange: (s) => {
                    this.pageSize = s;
                    this.currentPage = 1;
                    this.incidentCurrentPage = 1;
                    const sizeEl = document.getElementById('filter-risk-page-size');
                    if (sizeEl) sizeEl.value = String(s);
                    this.renderRiskTable(this.filteredRisks);
                    this.renderIncidentTable(this.filteredIncidents);
                }
            });
        }
    }

    renderIncidentTable(list) {
        const tbody = document.getElementById('table-incident-body');
        if (!tbody) return;

        const safeList = Array.isArray(list) ? list : [];
        const totalItems = safeList.length;
        const resolvedCount = safeList.filter(item => this._isIncidentResolved(item.resolution_status || item.status)).length;
        const pendingCount = totalItems - resolvedCount;
        const criticalPendingCount = safeList.filter(item => {
            const isPending = !this._isIncidentResolved(item.resolution_status || item.status);
            const sev = String(item.severity || item.severity_level || '').toLowerCase();
            return isPending && (sev.includes('วิกฤต') || sev.includes('รุนแรง') || sev === 'critical' || sev === 'high');
        }).length;

        if (totalItems === 0) {
            tbody.innerHTML = `<tr><td colspan="7" class="text-center py-6 text-slate-500">ไม่มีประวัติเหตุการณ์ผิดปกติ</td></tr>`;
            const tfoot = document.getElementById('table-incident-foot');
            if (tfoot) tfoot.innerHTML = '';

            if (window.App && window.App.renderPagination) {
                window.App.renderPagination({
                    containerId: 'pagination-incident',
                    totalItems: 0,
                    currentPage: 1,
                    pageSize: this.pageSize,
                    summaryCards: [
                        { title: 'เหตุการณ์ผิดปกติทั้งหมด', value: '0 เหตุการณ์', subText: 'ประวัติอุบัติการณ์ตามตัวกรอง', icon: 'fa-solid fa-bell', color: 'cyan' },
                        { title: 'สถานะแก้ไขแล้วเสร็จ', value: '0 รายการ', subText: 'ไม่มีเหตุการณ์ค้างดำเนินการ', icon: 'fa-solid fa-circle-check', color: 'emerald' },
                        { title: 'เหตุการณ์รอแก้ไข/ติดตาม', value: '0 รายการ', subText: 'ไม่มีเหตุการณ์ตกค้าง', icon: 'fa-solid fa-clock-rotate-left', color: 'emerald' },
                        { title: 'สถานะการเฝ้าระวังระบบ', value: 'ปกติ', subText: 'ไม่มีรายงานฉุกเฉินวิกฤต', icon: 'fa-solid fa-shield-halved', color: 'purple' }
                    ]
                });
            }
            return;
        }

        const isAll = this.pageSize === 'all' || parseInt(this.pageSize, 10) >= 99999;
        const actualPageSize = isAll ? totalItems : (parseInt(this.pageSize, 10) || 10);
        const totalPages = isAll ? 1 : Math.max(1, Math.ceil(totalItems / actualPageSize));
        if (this.incidentCurrentPage > totalPages) this.incidentCurrentPage = totalPages;
        if (this.incidentCurrentPage < 1) this.incidentCurrentPage = 1;

        const startIndex = (this.incidentCurrentPage - 1) * actualPageSize;
        const pageItems = isAll ? safeList : safeList.slice(startIndex, startIndex + actualPageSize);

        tbody.innerHTML = pageItems.map((item, idx) => {
            const globalIdx = startIndex + idx + 1;
            const incDate = item.recorded_at || item.incident_date || item.created_at || '-';
            const formattedDate = (window.App && incDate !== '-') ? window.App.formatDateTime(incDate) : incDate;
            const incType = this._esc(item.incident_type || item.incident_title || 'เหตุการณ์ขัดข้องทั่วไป');
            const incDesc = this._esc(item.description || item.root_cause || item.location || '-');
            const incAction = this._esc(item.action_taken || item.corrective_action || '-');
            const incStatusRaw = item.resolution_status || item.status || 'รอดำเนินการ';
            const incStatus = this._esc(incStatusRaw);
            const statusClass = this._isIncidentResolved(incStatusRaw) ? 'badge-success' : 'badge-warning';
            const hasFile = Boolean(item.image_url || item.file_url);
            const safeId = this._esc(item.id);

            return `
            <tr>
                <td class="text-slate-400 font-mono text-center">${globalIdx}</td>
                <td class="font-mono text-xs text-slate-300 whitespace-nowrap">${this._esc(formattedDate)}</td>
                <td class="font-semibold text-white">${incType}</td>
                <td class="text-xs text-slate-300">${incDesc}</td>
                <td class="text-xs text-cyan-400">${incAction}</td>
                <td><span class="badge ${statusClass}">${incStatus}</span></td>
                <td class="text-center">
                    <div class="flex items-center justify-center gap-1.5">
                        ${hasFile ? `
                            <button type="button" class="btn btn-outline btn-icon btn-sm text-emerald-400 hover:text-white" onclick="window.RiskIncidentModule.openIncidentFile('${safeId}')" title="เปิดดู/ดาวน์โหลดภาพหรือเอกสารแนบ">
                                <i class="fa-solid fa-paperclip"></i>
                            </button>
                        ` : ''}
                        <button type="button" class="btn btn-outline btn-icon btn-sm text-blue-400 hover:text-white" onclick="window.RiskIncidentModule.viewIncidentDetails('${safeId}')" title="ดูรายละเอียด">
                            <i class="fa-solid fa-eye"></i>
                        </button>
                        <button type="button" class="btn btn-outline btn-icon btn-sm text-amber-400 hover:text-white" onclick="window.RiskIncidentModule.openEditIncidentModal('${safeId}')" title="แก้ไข">
                            <i class="fa-solid fa-pen-to-square"></i>
                        </button>
                        <button type="button" class="btn btn-outline btn-icon btn-sm text-rose-400 hover:text-white" onclick="window.RiskIncidentModule.deleteIncidentRecord('${safeId}')" title="ลบ">
                            <i class="fa-solid fa-trash-can"></i>
                        </button>
                    </div>
                </td>
            </tr>
            `;
        }).join('');

        const resolvedPct = totalItems > 0 ? Math.round((resolvedCount / totalItems) * 100) : 0;
        const tfoot = document.getElementById('table-incident-foot');
        if (tfoot) {
            tfoot.innerHTML = `
                <tr class="table-summary-row border-t-2 border-emerald-500/50">
                    <td class="text-center font-bold text-emerald-400 py-3.5"><i class="fa-solid fa-calculator"></i> รวม</td>
                    <td colspan="2" class="font-bold text-emerald-300 py-3.5">
                        <span class="inline-flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span> รวมเหตุการณ์ทั้งหมด (${totalItems.toLocaleString()} รายการ):</span>
                    </td>
                    <td colspan="2" class="text-xs text-slate-300 py-3.5">แก้ไขแล้วเสร็จ ${resolvedCount}/${totalItems} รายการ (${((resolvedCount / totalItems) * 100).toFixed(1)}%)</td>
                    <td class="font-bold text-emerald-400 py-3.5 text-xs">
                        ${pendingCount > 0 ? `<span class="badge badge-warning text-xs py-1 px-2">รอติดตาม ${pendingCount}</span>` : '<span class="badge badge-success text-xs py-1 px-2">แก้ไขครบ 100%</span>'}
                    </td>
                    <td></td>
                </tr>
            `;
        }

        const summaryCards = [
            {
                title: 'เหตุการณ์ผิดปกติทั้งหมด',
                value: `${totalItems.toLocaleString()} เหตุการณ์`,
                subText: 'ประวัติอุบัติการณ์ตามตัวกรอง',
                icon: 'fa-solid fa-bell',
                color: 'cyan'
            },
            {
                title: 'สถานะแก้ไขแล้วเสร็จ',
                value: `${resolvedPct}% (${resolvedCount} เรื่อง)`,
                subText: 'แก้ไขและควบคุมเรียบร้อย',
                icon: 'fa-solid fa-circle-check',
                color: resolvedPct >= 80 ? 'emerald' : 'amber'
            },
            {
                title: 'เหตุการณ์รอแก้ไข/ติดตาม',
                value: `${pendingCount} เรื่อง`,
                subText: pendingCount > 0 ? 'ต้องติดตามเร่งด่วน' : 'ไม่มีเหตุการณ์ตกค้าง',
                icon: 'fa-solid fa-clock-rotate-left',
                color: pendingCount > 0 ? 'amber' : 'emerald'
            },
            {
                title: 'สถานะเฝ้าระวังเหตุฉุกเฉิน',
                value: criticalPendingCount > 0 ? `วิกฤตค้าง ${criticalPendingCount} เรื่อง` : (pendingCount > 0 ? `ติดตาม ${pendingCount} เรื่อง` : 'ปกติ 100%'),
                subText: criticalPendingCount > 0 ? 'มีเหตุรุนแรง/วิกฤตรอแก้ไข' : (pendingCount > 0 ? 'กำลังดำเนินการแก้ไขเหตุทั่วไป' : 'ไม่มีเหตุการณ์ค้างดำเนินการ'),
                icon: 'fa-solid fa-shield-halved',
                color: criticalPendingCount > 0 ? 'rose' : (pendingCount > 0 ? 'amber' : 'purple')
            }
        ];

        if (window.App && window.App.renderPagination) {
            window.App.renderPagination({
                containerId: 'pagination-incident',
                totalItems: totalItems,
                currentPage: this.incidentCurrentPage,
                pageSize: this.pageSize,
                summaryCards: summaryCards,
                onPageChange: (p) => {
                    this.incidentCurrentPage = p;
                    this.renderIncidentTable(this.filteredIncidents);
                },
                onPageSizeChange: (s) => {
                    this.pageSize = s;
                    this.currentPage = 1;
                    this.incidentCurrentPage = 1;
                    const sizeEl = document.getElementById('filter-risk-page-size');
                    if (sizeEl) sizeEl.value = String(s);
                    this.renderRiskTable(this.filteredRisks);
                    this.renderIncidentTable(this.filteredIncidents);
                }
            });
        }
    }

    _resolvePrimaryAttachment(rawVal, fallbackName = 'เอกสารแนบ') {
        if (!rawVal) return null;
        if (window.AttachmentManager && typeof window.AttachmentManager.normalizeAttachments === 'function') {
            const arr = window.AttachmentManager.normalizeAttachments(rawVal);
            if (arr && arr.length > 0) {
                const first = arr[0];
                const url = first.data || first.url || '';
                const name = first.name || fallbackName;
                const meta = window.AttachmentManager.detectFileTypeMeta
                    ? window.AttachmentManager.detectFileTypeMeta(url, name)
                    : { type: first.type || 'image', label: 'ไฟล์แนบ', badgeText: 'FILE', icon: 'fa-solid fa-paperclip text-emerald-400' };
                return { url, name, type: meta.type, meta, all: arr };
            }
        }
        const str = String(rawVal).trim();
        if (!str) return null;
        const meta = (window.AttachmentManager && window.AttachmentManager.detectFileTypeMeta)
            ? window.AttachmentManager.detectFileTypeMeta(str, fallbackName)
            : { type: 'image', label: 'ไฟล์แนบ', badgeText: 'FILE', icon: 'fa-solid fa-paperclip text-emerald-400' };
        return { url: str, name: fallbackName, type: meta.type, meta, all: [{ data: str, name: fallbackName, type: meta.type }] };
    }

    openOrDownloadFile(rawVal, fileName) {
        const resolved = this._resolvePrimaryAttachment(rawVal, fileName || 'เอกสารแนบ');
        if (!resolved || !resolved.url || resolved.url === '#') {
            Swal.fire({
                icon: 'info',
                title: 'ไม่มีไฟล์แนบ',
                text: 'รายการนี้ยังไม่ได้อัปโหลดไฟล์หรือรูปภาพแนบ',
                confirmButtonText: 'รับทราบ',
                confirmButtonColor: '#3b82f6'
            });
            return;
        }

        if (window.AttachmentManager && typeof window.AttachmentManager.openMediaViewer === 'function') {
            window.AttachmentManager.openMediaViewer({
                data: resolved.url,
                type: resolved.type,
                name: resolved.name || fileName || 'เอกสารแนบ'
            });
            return;
        }
        window.open(resolved.url, '_blank');
    }

    openRiskFile(id) {
        const item = this.risks.find(x => String(x.id) === String(id));
        const rawFile = item ? (item.image_url || item.file_url) : '';
        if (rawFile) {
            this.openOrDownloadFile(rawFile, `เอกสารประเมินความเสี่ยง_${item.risk_name || id}`);
        } else {
            Swal.fire({
                icon: 'info',
                title: 'ไม่มีไฟล์แนบ',
                text: 'รายการนี้ยังไม่ได้อัปโหลดเอกสารหรือรูปภาพแนบ',
                confirmButtonText: 'ตกลง',
                confirmButtonColor: '#10b981'
            });
        }
    }

    openIncidentFile(id) {
        const item = this.incidents.find(x => String(x.id) === String(id));
        const rawFile = item ? (item.image_url || item.file_url) : '';
        if (rawFile) {
            this.openOrDownloadFile(rawFile, `ภาพเหตุการณ์_${item.incident_type || id}`);
        } else {
            Swal.fire({
                icon: 'info',
                title: 'ไม่มีไฟล์แนบ',
                text: 'รายการนี้ยังไม่ได้อัปโหลดภาพถ่ายหรือเอกสารแนบ',
                confirmButtonText: 'ตกลง',
                confirmButtonColor: '#f43f5e'
            });
        }
    }

    openAddRiskModal() {
        this.editingRiskId = null;
        const modal = document.getElementById('modal-risk');
        const title = document.getElementById('modal-risk-title');
        const form = document.getElementById('form-risk');
        if (!modal || !form) return;

        form.reset();
        if (title) title.innerHTML = '<i class="fa-solid fa-triangle-exclamation text-amber-400"></i> บันทึกความเสี่ยงระบบบำบัดน้ำเสีย';

        const dtEl = document.getElementById('risk-form-datetime');
        if (dtEl) dtEl.value = this._toLocalDatetimeInput();

        const currentUser = (window.AuthService && typeof window.AuthService.getCurrentUser === 'function')
            ? window.AuthService.getCurrentUser()
            : null;
        const mgrInput = document.getElementById('risk-form-manager');
        if (mgrInput) mgrInput.value = currentUser ? (currentUser.full_name || currentUser.username) : '';

        if (window.AttachmentManager && typeof window.AttachmentManager.resetDropzone === 'function') {
            window.AttachmentManager.resetDropzone('risk', true, false);
        }

        window.App.openModal('modal-risk');
    }

    openEditRiskModal(id) {
        const item = this.risks.find(x => String(x.id) === String(id));
        if (!item) return;

        this.editingRiskId = item.id;
        const title = document.getElementById('modal-risk-title');
        if (title) title.innerHTML = '<i class="fa-solid fa-pen-to-square text-amber-400"></i> แก้ไขบันทึกความเสี่ยง';

        const setVal = (fieldId, val) => {
            const el = document.getElementById(fieldId);
            if (el) el.value = val !== undefined && val !== null ? val : '';
        };

        setVal('risk-form-datetime', this._toLocalDatetimeInput(item.recorded_at || item.created_at));
        setVal('risk-form-name', item.risk_name || item.risk_title || '');
        this._setSelectValueSafe('risk-form-severity', item.severity_level || item.severity, 'ปานกลาง');
        setVal('risk-form-impact', item.impact || '');
        this._setSelectValueSafe('risk-form-likelihood', item.likelihood, 'ปานกลาง');
        setVal('risk-form-plan', item.prevention_plan || item.mitigation_measure || '');
        this._setSelectValueSafe('risk-form-status', item.status, 'ควบคุมได้');
        setVal('risk-form-manager', item.risk_manager || item.responsible_person || '');

        const fileUrl = item.image_url || item.file_url || '';
        if (window.AttachmentManager && typeof window.AttachmentManager.setDropzoneValue === 'function') {
            if (fileUrl) {
                window.AttachmentManager.setDropzoneValue('risk', fileUrl, item.risk_name || 'เอกสารแนบความเสี่ยง', false);
            } else {
                window.AttachmentManager.resetDropzone('risk', true, false);
            }
        } else {
            setVal('risk-form-image', fileUrl);
        }

        window.App.openModal('modal-risk');
    }

    viewRiskDetails(id) {
        const item = this.risks.find(x => String(x.id) === String(id));
        if (!item) return;

        const resolvedFile = this._resolvePrimaryAttachment(item.image_url || item.file_url, item.risk_name || 'เอกสารความเสี่ยง');
        const rkDate = item.recorded_at || item.created_at || '-';
        const formattedDate = (window.App && rkDate !== '-') ? window.App.formatDateTime(rkDate) : rkDate;
        const sev = item.severity_level || item.severity || '-';
        const isHigh = String(sev).includes('สูง') || String(sev).includes('วิกฤต');
        const statusRaw = item.status || '-';
        const statusBadge = this._isRiskControlled(statusRaw) ? 'badge-success' : 'badge-warning';
        const safeId = this._esc(item.id);

        Swal.fire({
            title: `<div class="text-base font-bold text-white"><i class="fa-solid fa-shield-halved text-rose-400"></i> รายละเอียดความเสี่ยง</div>`,
            width: '680px',
            html: `
                <div class="text-left text-xs space-y-2.5 p-3 bg-slate-900 rounded-xl border border-slate-800 text-slate-200">
                    <div class="grid grid-cols-2 gap-2 p-2 bg-slate-950/70 rounded-lg border border-slate-800">
                        <div><strong>วัน/เวลาที่บันทึก:</strong> <span class="font-mono text-cyan-300 font-semibold">${this._esc(formattedDate)}</span></div>
                        <div><strong>ระดับความรุนแรง:</strong> <span class="badge ${isHigh ? 'badge-danger' : 'badge-warning'}">${this._esc(sev)}</span></div>
                    </div>
                    <div><strong>ชื่อความเสี่ยง:</strong> <span class="text-white font-bold">${this._esc(item.risk_name || item.risk_title || '-')}</span></div>
                    <div><strong>ผลกระทบ:</strong> ${this._esc(item.impact || '-')}</div>
                    <div><strong>โอกาสเกิด:</strong> ${this._esc(item.likelihood || '-')}</div>
                    <div class="p-2.5 bg-emerald-950/30 border border-emerald-800/50 rounded-lg">
                        <strong class="text-emerald-400 block mb-1">แผนป้องกันและแก้ไข:</strong>
                        <span class="text-slate-200 leading-relaxed">${this._esc(item.prevention_plan || item.mitigation_measure || '-')}</span>
                    </div>
                    <div class="flex items-center justify-between text-slate-300">
                        <div><strong>สถานะ:</strong> <span class="badge ${statusBadge}">${this._esc(statusRaw)}</span></div>
                        <div><strong>ผู้รับผิดชอบ:</strong> <span class="text-emerald-400 font-medium">${this._esc(item.risk_manager || item.responsible_person || '-')}</span></div>
                    </div>

                    ${resolvedFile ? `
                        <div class="pt-2 border-t border-slate-800">
                            <strong class="text-amber-400 block mb-2"><i class="fa-solid fa-paperclip"></i> ไฟล์และเอกสารแนบ:</strong>
                            <div class="flex items-center justify-between p-2.5 bg-slate-950 rounded-lg border border-slate-800">
                                <div class="flex items-center gap-2.5">
                                    <i class="${resolvedFile.meta.icon} text-xl"></i>
                                    <div>
                                        <div class="font-semibold text-white">${this._esc(resolvedFile.name || resolvedFile.meta.label)}</div>
                                        <div class="text-[11px] text-slate-400 font-mono">${this._esc(resolvedFile.meta.badgeText)}</div>
                                    </div>
                                </div>
                                <button type="button" class="btn btn-sm btn-primary" onclick="window.RiskIncidentModule.openRiskFile('${safeId}')">
                                    <i class="fa-solid fa-arrow-up-right-from-square mr-1"></i> เปิดดู / ดาวน์โหลด
                                </button>
                            </div>
                        </div>
                    ` : ''}
                </div>
            `,
            confirmButtonText: 'ปิดหน้าต่าง',
            confirmButtonColor: '#3b82f6'
        });
    }

    async deleteRiskRecord(id) {
        const result = await Swal.fire({
            title: 'ยืนยันการลบรายการความเสี่ยงนี้?',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#ef4444',
            cancelButtonColor: '#334155',
            confirmButtonText: 'ใช่, ลบรายการ',
            cancelButtonText: 'ยกเลิก'
        });

        if (result.isConfirmed) {
            await window.DataStore.delete('risk_management', id);
            Swal.fire({ icon: 'success', title: 'ลบข้อมูลสำเร็จ', timer: 1200, showConfirmButton: false });
            await this.loadData();
            this._refreshDashboard();
        }
    }

    async deleteIncidentRecord(id) {
        const result = await Swal.fire({
            title: 'ยืนยันการลบเหตุการณ์นี้?',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#ef4444',
            cancelButtonColor: '#334155',
            confirmButtonText: 'ใช่, ลบรายการ',
            cancelButtonText: 'ยกเลิก'
        });

        if (result.isConfirmed) {
            await window.DataStore.delete('incident_records', id);
            Swal.fire({ icon: 'success', title: 'ลบข้อมูลสำเร็จ', timer: 1200, showConfirmButton: false });
            await this.loadData();
            this._refreshDashboard();
        }
    }

    async saveRiskData() {
        if (this.isSavingRisk) return;
        const form = document.getElementById('form-risk');
        if (!form || !form.checkValidity()) {
            if (form) form.reportValidity();
            return;
        }

        this.isSavingRisk = true;
        try {
            const currentUser = (window.AuthService && typeof window.AuthService.getCurrentUser === 'function')
                ? window.AuthService.getCurrentUser()
                : null;
            const currentName = currentUser ? (currentUser.full_name || currentUser.username) : 'ผู้ดูแลระบบ';
            const mgrInput = document.getElementById('risk-form-manager');
            const managerName = (mgrInput && mgrInput.value && mgrInput.value.trim()) ? mgrInput.value.trim() : currentName;

            const riskFileVal = (window.AttachmentManager && typeof window.AttachmentManager.getDropzoneValue === 'function')
                ? (window.AttachmentManager.getDropzoneValue('risk') || null)
                : (document.getElementById('risk-form-image')?.value?.trim() || null);

            const dtEl = document.getElementById('risk-form-datetime');
            let recordedAtVal = new Date().toISOString();
            if (dtEl && dtEl.value) {
                const parsed = new Date(dtEl.value);
                recordedAtVal = isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
            }

            const payload = {
                recorded_at: recordedAtVal,
                risk_name: document.getElementById('risk-form-name').value.trim(),
                severity_level: document.getElementById('risk-form-severity').value,
                impact: document.getElementById('risk-form-impact').value.trim(),
                likelihood: document.getElementById('risk-form-likelihood').value,
                prevention_plan: document.getElementById('risk-form-plan').value.trim(),
                status: document.getElementById('risk-form-status').value,
                risk_manager: managerName,
                image_url: riskFileVal
            };

            Swal.fire({ title: 'กำลังบันทึกข้อมูล...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

            let res;
            if (this.editingRiskId) {
                res = await window.DataStore.update('risk_management', this.editingRiskId, payload);
                this.editingRiskId = null;
            } else {
                res = await window.DataStore.insert('risk_management', payload);
            }

            window.App.closeModal('modal-risk');
            await this.loadData();
            this._refreshDashboard();

            if (res && res.savedSupabase) {
                Swal.fire({
                    icon: 'success',
                    title: 'บันทึกสำเร็จ!',
                    html: '<span class="text-xs text-emerald-400 font-bold"><i class="fa-solid fa-cloud-arrow-up"></i> บันทึกลงฐานข้อมูล Supabase Cloud เรียบร้อย</span>',
                    timer: 1800,
                    showConfirmButton: false
                });
            } else if (res && res.savedLocal && res.error) {
                Swal.fire({
                    icon: 'warning',
                    title: 'บันทึกข้อมูลในเครื่อง (LocalStore) แล้ว',
                    html: `
                        <div class="text-left text-xs space-y-1.5 p-3 bg-slate-900 rounded border border-slate-800 text-slate-300">
                            <div class="text-amber-400 font-bold"><i class="fa-solid fa-triangle-exclamation"></i> ไม่สามารถบันทึกขึ้น Supabase Cloud ได้</div>
                            <div class="text-rose-400 font-mono text-[11px]"><strong>สาเหตุ:</strong> ${this._esc(res.error)}</div>
                            <div class="text-slate-400 text-[11px] pt-1 border-t border-slate-800">ระบบได้บันทึกข้อมูลไว้ในเครื่องชั่วคราวให้แล้ว และแสดงผลในตารางเรียบร้อย</div>
                        </div>
                    `,
                    confirmButtonText: 'รับทราบ',
                    confirmButtonColor: '#3b82f6'
                });
            } else {
                Swal.fire({ icon: 'success', title: 'บันทึกสำเร็จ!', timer: 1200, showConfirmButton: false });
            }
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'บันทึกไม่สำเร็จ', text: err.message });
        } finally {
            this.isSavingRisk = false;
        }
    }

    openAddIncidentModal() {
        this.editingIncidentId = null;
        const form = document.getElementById('form-incident');
        if (form) form.reset();
        const title = document.getElementById('modal-incident-title');
        if (title) title.innerHTML = '<i class="fa-solid fa-bell text-rose-400"></i> บันทึกเหตุการณ์ผิดปกติ';

        const dtEl = document.getElementById('inc-form-datetime');
        if (dtEl) dtEl.value = this._toLocalDatetimeInput();

        const reporterEl = document.getElementById('inc-form-reporter');
        const currentUser = window.AuthService?.getCurrentUser();
        if (reporterEl) reporterEl.value = currentUser?.full_name || currentUser?.username || 'เจ้าหน้าที่ประจำเวร';

        if (window.AttachmentManager && typeof window.AttachmentManager.resetDropzone === 'function') {
            window.AttachmentManager.resetDropzone('inc', true, false);
        }

        window.App.openModal('modal-incident');
    }

    openEditIncidentModal(id) {
        const item = this.incidents.find(x => String(x.id) === String(id));
        if (!item) return;

        this.editingIncidentId = item.id;
        const title = document.getElementById('modal-incident-title');
        if (title) title.innerHTML = '<i class="fa-solid fa-pen-to-square text-amber-400"></i> แก้ไขบันทึกเหตุการณ์ผิดปกติ';

        const setVal = (fieldId, val) => {
            const el = document.getElementById(fieldId);
            if (el) el.value = val !== undefined && val !== null ? val : '';
        };

        setVal('inc-form-datetime', this._toLocalDatetimeInput(item.recorded_at || item.incident_date || item.created_at));
        setVal('inc-form-type', item.incident_type || item.incident_title || '');
        this._setSelectValueSafe('inc-form-severity', item.severity || item.severity_level, 'เล็กน้อย');
        this._setSelectValueSafe('inc-form-status', item.resolution_status || item.status, 'รอดำเนินการ');
        setVal('inc-form-desc', item.description || item.root_cause || '');
        setVal('inc-form-action', item.action_taken || item.corrective_action || '');
        setVal('inc-form-reporter', item.reporter || item.reported_by || '');

        const fileUrl = item.image_url || item.file_url || '';
        if (window.AttachmentManager && typeof window.AttachmentManager.setDropzoneValue === 'function') {
            if (fileUrl) {
                window.AttachmentManager.setDropzoneValue('inc', fileUrl, item.incident_type || 'ไฟล์แนบเหตุการณ์', false);
            } else {
                window.AttachmentManager.resetDropzone('inc', true, false);
            }
        } else {
            setVal('inc-form-image', fileUrl);
        }

        window.App.openModal('modal-incident');
    }

    viewIncidentDetails(id) {
        const item = this.incidents.find(x => String(x.id) === String(id));
        if (!item) return;

        const resolvedFile = this._resolvePrimaryAttachment(item.image_url || item.file_url, item.incident_type || 'ภาพเหตุการณ์');
        const incDate = item.recorded_at || item.incident_date || item.created_at || '-';
        const formattedDate = (window.App && incDate !== '-') ? window.App.formatDateTime(incDate) : incDate;
        const sev = item.severity || item.severity_level || '-';
        const isHigh = String(sev).includes('วิกฤต') || String(sev).includes('รุนแรง') || String(sev).includes('สูง');
        const statusRaw = item.resolution_status || item.status || '-';
        const statusBadge = this._isIncidentResolved(statusRaw) ? 'badge-success' : 'badge-warning';
        const safeId = this._esc(item.id);

        Swal.fire({
            title: `<div class="text-base font-bold text-white"><i class="fa-solid fa-bell text-rose-400"></i> รายละเอียดเหตุการณ์ผิดปกติ</div>`,
            width: '680px',
            html: `
                <div class="text-left text-xs space-y-2.5 p-3 bg-slate-900 rounded-xl border border-slate-800 text-slate-200">
                    <div class="grid grid-cols-2 gap-2 p-2 bg-slate-950/70 rounded-lg border border-slate-800">
                        <div><strong>ประเภทเหตุการณ์:</strong> <span class="text-white font-bold">${this._esc(item.incident_type || item.incident_title || '-')}</span></div>
                        <div><strong>ความรุนแรง:</strong> <span class="badge ${isHigh ? 'badge-danger' : 'badge-warning'}">${this._esc(sev)}</span></div>
                        <div><strong>วัน/เวลาที่เกิดเหตุ:</strong> <span class="font-mono text-cyan-400">${this._esc(formattedDate)}</span></div>
                        <div><strong>สถานะการแก้ไข:</strong> <span class="badge ${statusBadge}">${this._esc(statusRaw)}</span></div>
                    </div>
                    <div><strong>รายละเอียดเหตุการณ์:</strong> <span class="text-slate-300">${this._esc(item.description || item.root_cause || '-')}</span></div>
                    <div class="p-2.5 bg-emerald-950/30 border border-emerald-800/50 rounded-lg">
                        <strong class="text-emerald-400 block mb-1">การดำเนินการแก้ไข:</strong>
                        <span class="text-slate-200 leading-relaxed">${this._esc(item.action_taken || item.corrective_action || '-')}</span>
                    </div>
                    <div class="flex items-center justify-between text-slate-300">
                        <div><strong>ผู้รายงาน / เจ้าหน้าที่เวร:</strong> <span class="text-emerald-400 font-medium">${this._esc(item.reporter || item.reported_by || '-')}</span></div>
                    </div>

                    ${resolvedFile ? `
                        <div class="pt-2 border-t border-slate-800">
                            <strong class="text-amber-400 block mb-2"><i class="fa-solid fa-paperclip"></i> ไฟล์และรูปภาพแนบ:</strong>
                            <div class="flex items-center justify-between p-2.5 bg-slate-950 rounded-lg border border-slate-800">
                                <div class="flex items-center gap-2.5">
                                    <i class="${resolvedFile.meta.icon} text-xl"></i>
                                    <div>
                                        <div class="font-semibold text-white">${this._esc(resolvedFile.name || resolvedFile.meta.label)}</div>
                                        <div class="text-[11px] text-slate-400 font-mono">${this._esc(resolvedFile.meta.badgeText)}</div>
                                    </div>
                                </div>
                                <button type="button" class="btn btn-sm btn-primary" onclick="window.RiskIncidentModule.openIncidentFile('${safeId}')">
                                    <i class="fa-solid fa-arrow-up-right-from-square mr-1"></i> เปิดดู / ดาวน์โหลด
                                </button>
                            </div>
                        </div>
                    ` : ''}
                </div>
            `,
            confirmButtonText: 'ปิดหน้าต่าง',
            confirmButtonColor: '#3b82f6'
        });
    }

    async saveIncidentData() {
        if (this.isSavingIncident) return;
        const form = document.getElementById('form-incident');
        if (!form || !form.checkValidity()) {
            if (form) form.reportValidity();
            return;
        }

        this.isSavingIncident = true;
        try {
            const incFileVal = (window.AttachmentManager && typeof window.AttachmentManager.getDropzoneValue === 'function')
                ? (window.AttachmentManager.getDropzoneValue('inc') || null)
                : (document.getElementById('inc-form-image')?.value?.trim() || null);

            const dtRaw = document.getElementById('inc-form-datetime')?.value;
            const parsedDate = dtRaw ? new Date(dtRaw) : new Date();
            const incDate = isNaN(parsedDate.getTime()) ? new Date().toISOString() : parsedDate.toISOString();

            const payload = {
                recorded_at: incDate,
                incident_date: incDate,
                incident_type: document.getElementById('inc-form-type').value.trim(),
                severity: document.getElementById('inc-form-severity').value,
                description: document.getElementById('inc-form-desc').value.trim(),
                action_taken: document.getElementById('inc-form-action').value.trim(),
                resolution_status: document.getElementById('inc-form-status').value,
                reporter: document.getElementById('inc-form-reporter')?.value?.trim() || window.AuthService?.getCurrentUser()?.full_name || 'เจ้าหน้าที่',
                image_url: incFileVal
            };

            Swal.fire({ title: 'กำลังบันทึกข้อมูล...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

            let res;
            if (this.editingIncidentId) {
                res = await window.DataStore.update('incident_records', this.editingIncidentId, payload);
                this.editingIncidentId = null;
            } else {
                res = await window.DataStore.insert('incident_records', payload);
            }

            window.App.closeModal('modal-incident');
            await this.loadData();
            this._refreshDashboard();

            if (res && res.savedSupabase) {
                Swal.fire({
                    icon: 'success',
                    title: 'บันทึกเหตุการณ์สำเร็จ!',
                    html: '<span class="text-xs text-emerald-400 font-bold"><i class="fa-solid fa-cloud-arrow-up"></i> ซิงค์ลง Supabase สำเร็จ</span>',
                    timer: 1500,
                    showConfirmButton: false
                });
            } else if (res && res.savedLocal && res.error) {
                Swal.fire({
                    icon: 'warning',
                    title: 'บันทึกข้อมูลในเครื่อง (LocalStore) แล้ว',
                    html: `
                        <div class="text-left text-xs space-y-1.5 p-3 bg-slate-900 rounded border border-slate-800 text-slate-300">
                            <div class="text-amber-400 font-bold"><i class="fa-solid fa-triangle-exclamation"></i> ไม่สามารถบันทึกขึ้น Supabase Cloud ได้</div>
                            <div class="text-rose-400 font-mono text-[11px]"><strong>สาเหตุ:</strong> ${this._esc(res.error)}</div>
                            <div class="text-slate-400 text-[11px] pt-1 border-t border-slate-800">ระบบได้บันทึกข้อมูลไว้ในเครื่องชั่วคราวให้แล้ว และแสดงผลในตารางเรียบร้อย</div>
                        </div>
                    `,
                    confirmButtonText: 'รับทราบ',
                    confirmButtonColor: '#3b82f6'
                });
            } else {
                Swal.fire({ icon: 'success', title: 'บันทึกเหตุการณ์สำเร็จ', timer: 1200, showConfirmButton: false });
            }
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'บันทึกไม่สำเร็จ', text: err.message });
        } finally {
            this.isSavingIncident = false;
        }
    }

    _buildExportRows() {
        if (this.activeTab === 'incident') {
            return {
                sheetName: 'เหตุการณ์ผิดปกติ',
                filePrefix: 'รายงานเหตุการณ์ผิดปกติ_รพ.๕๐พรรษา',
                rows: this.filteredIncidents.map(item => ({
                    'วัน-เวลาที่เกิดเหตุ': window.App ? window.App.formatDateTime(item.recorded_at || item.incident_date) : (item.recorded_at || item.incident_date || '-'),
                    'ประเภทเหตุการณ์': item.incident_type || item.incident_title || '-',
                    'ระดับความรุนแรง': item.severity || item.severity_level || '-',
                    'รายละเอียดเหตุการณ์': item.description || item.root_cause || '-',
                    'การดำเนินการแก้ไข': item.action_taken || item.corrective_action || '-',
                    'สถานะการแก้ไข': item.resolution_status || item.status || '-',
                    'ผู้รายงาน': item.reporter || item.reported_by || '-'
                }))
            };
        }

        return {
            sheetName: 'บริหารความเสี่ยง',
            filePrefix: 'รายงานความเสี่ยง_รพ.๕๐พรรษา',
            rows: this.filteredRisks.map(item => ({
                'วัน-เวลาที่บันทึก': window.App ? window.App.formatDateTime(item.recorded_at || item.created_at) : (item.recorded_at || item.created_at || '-'),
                'ชื่อความเสี่ยง': item.risk_name || item.risk_title || '-',
                'ระดับความรุนแรง': item.severity_level || item.severity || '-',
                'ผลกระทบ': item.impact || '-',
                'โอกาสเกิด': item.likelihood || '-',
                'แผนป้องกันและแก้ไข': item.prevention_plan || item.mitigation_measure || '-',
                'สถานะ': item.status || '-',
                'ผู้รับผิดชอบ': item.risk_manager || item.responsible_person || '-'
            }))
        };
    }

    exportExcel() {
        const { sheetName, filePrefix, rows } = this._buildExportRows();
        if (!rows || rows.length === 0) {
            Swal.fire({ icon: 'info', title: 'ไม่มีข้อมูลสำหรับส่งออก', text: 'กรุณาตรวจสอบตัวกรองข้อมูล' });
            return;
        }
        const today = (window.App && window.App.getLocalDateISO) ? window.App.getLocalDateISO() : new Date().toISOString().split('T')[0];
        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.json_to_sheet(rows);
        XLSX.utils.book_append_sheet(wb, ws, sheetName);
        XLSX.writeFile(wb, `${filePrefix}_${today}.xlsx`);
        Swal.fire({ icon: 'success', title: 'ส่งออก Excel เรียบร้อย', timer: 1200, showConfirmButton: false });
    }

    exportCSV() {
        const { filePrefix, rows } = this._buildExportRows();
        if (!rows || rows.length === 0) {
            Swal.fire({ icon: 'info', title: 'ไม่มีข้อมูลสำหรับส่งออก', text: 'กรุณาตรวจสอบตัวกรองข้อมูล' });
            return;
        }
        window.ExportImportModule.exportModuleCSV(filePrefix, rows);
    }

    exportPDF() {
        window.print();
    }

    previewData() {
        if (this.activeTab === 'incident') {
            const list = this.filteredIncidents || [];
            const totalItems = list.length;
            const resolvedCount = list.filter(x => this._isIncidentResolved(x.resolution_status || x.status)).length;
            const pendingCount = totalItems - resolvedCount;

            const rowsHtml = list.slice(0, 10).map((item, i) => {
                const statusRaw = item.resolution_status || item.status || '-';
                const resolved = this._isIncidentResolved(statusRaw);
                return `
                    <tr class="text-[11px] border-b border-slate-800">
                        <td class="p-1.5 text-slate-400 font-mono text-center">${i + 1}</td>
                        <td class="p-1.5 text-slate-300 font-mono">${this._esc(window.App.formatDateTime(item.recorded_at || item.incident_date))}</td>
                        <td class="p-1.5 text-white font-medium">${this._esc(item.incident_type || '-')}</td>
                        <td class="p-1.5 text-center"><span class="badge ${resolved ? 'badge-success' : 'badge-warning'} text-[10px]">${this._esc(statusRaw)}</span></td>
                        <td class="p-1.5 text-slate-300 text-xs">${this._esc(item.reporter || item.reported_by || '-')}</td>
                    </tr>
                `;
            }).join('');

            Swal.fire({
                title: `<div class="text-base font-bold text-white"><i class="fa-solid fa-eye text-amber-400"></i> พรีวิวข้อมูลเหตุการณ์ผิดปกติ (Incident Records)</div>`,
                html: `
                    <div class="text-left space-y-3">
                        <div class="grid grid-cols-3 gap-2 text-center text-xs">
                            <div class="p-2 bg-slate-900 rounded border border-slate-800">
                                <span class="text-slate-400 block text-[10px]">เหตุการณ์ทั้งหมด</span>
                                <strong class="text-white font-mono text-sm">${totalItems} รายการ</strong>
                            </div>
                            <div class="p-2 bg-slate-900 rounded border border-slate-800">
                                <span class="text-slate-400 block text-[10px]">แก้ไขแล้วเสร็จ</span>
                                <strong class="text-emerald-400 font-mono text-sm">${resolvedCount} รายการ</strong>
                            </div>
                            <div class="p-2 bg-slate-900 rounded border border-slate-800">
                                <span class="text-slate-400 block text-[10px]">รอแก้ไข/ติดตาม</span>
                                <strong class="${pendingCount > 0 ? 'text-amber-400' : 'text-emerald-400'} font-mono text-sm">${pendingCount} รายการ</strong>
                            </div>
                        </div>
                        <div class="max-h-56 overflow-y-auto border border-slate-800 rounded bg-slate-950/60">
                            <table class="w-full text-left">
                                <thead class="text-[10px] text-slate-400 bg-slate-900/80 border-b border-slate-800 sticky top-0">
                                    <tr><th class="p-1.5 text-center">#</th><th class="p-1.5">วัน-เวลา</th><th class="p-1.5">ประเภทเหตุการณ์</th><th class="p-1.5 text-center">สถานะ</th><th class="p-1.5">ผู้รายงาน</th></tr>
                                </thead>
                                <tbody>${rowsHtml || '<tr><td colspan="5" class="text-center py-4 text-slate-500">ไม่พบข้อมูลตามตัวกรอง</td></tr>'}</tbody>
                            </table>
                        </div>
                        ${totalItems > 10 ? `<div class="text-[11px] text-center text-slate-500">...แสดงตัวอย่าง 10 จากทั้งหมด ${totalItems} รายการ...</div>` : ''}
                    </div>
                `,
                width: '680px',
                showCancelButton: true,
                confirmButtonText: '<i class="fa-solid fa-file-excel"></i> ส่งออก Excel',
                cancelButtonText: 'ปิด',
                confirmButtonColor: '#10b981',
                cancelButtonColor: '#334155'
            }).then((result) => {
                if (result.isConfirmed) this.exportExcel();
            });
            return;
        }

        const list = this.filteredRisks || [];
        const totalItems = list.length;
        const highCount = list.filter(x => {
            const s = String(x.severity_level || x.severity || '').toLowerCase();
            return s.includes('สูง') || s.includes('วิกฤต') || s === 'high' || s === 'critical';
        }).length;
        const controlledCount = list.filter(x => this._isRiskControlled(x.status)).length;

        const rowsHtml = list.slice(0, 10).map((item, i) => {
            const sev = item.severity_level || item.severity || '-';
            const isHigh = String(sev).includes('สูง') || String(sev).includes('วิกฤต');
            const statusRaw = item.status || '-';
            return `
                <tr class="text-[11px] border-b border-slate-800">
                    <td class="p-1.5 text-slate-400 font-mono text-center">${i + 1}</td>
                    <td class="p-1.5 text-slate-300 font-mono">${this._esc(window.App.formatDateTime(item.recorded_at || item.created_at))}</td>
                    <td class="p-1.5 text-white font-medium">${this._esc(item.risk_name || '-')}</td>
                    <td class="p-1.5 text-center">
                        <span class="badge ${isHigh ? 'badge-danger' : 'badge-warning'} text-[10px]">${this._esc(sev)}</span>
                    </td>
                    <td class="p-1.5 text-center">
                        <span class="badge ${this._isRiskControlled(statusRaw) ? 'badge-success' : 'badge-warning'} text-[10px]">${this._esc(statusRaw)}</span>
                    </td>
                    <td class="p-1.5 text-slate-300 text-xs">${this._esc(item.risk_manager || '-')}</td>
                </tr>
            `;
        }).join('');

        Swal.fire({
            title: `<div class="text-base font-bold text-white"><i class="fa-solid fa-eye text-purple-400"></i> พรีวิวข้อมูลการบริหารความเสี่ยง (Risk Management)</div>`,
            html: `
                <div class="text-left space-y-3">
                    <div class="grid grid-cols-3 gap-2 text-center text-xs">
                        <div class="p-2 bg-slate-900 rounded border border-slate-800">
                            <span class="text-slate-400 block text-[10px]">จำนวนความเสี่ยง</span>
                            <strong class="text-white font-mono text-sm">${totalItems} รายการ</strong>
                        </div>
                        <div class="p-2 bg-slate-900 rounded border border-slate-800">
                            <span class="text-slate-400 block text-[10px]">ความเสี่ยงสูง/วิกฤต</span>
                            <strong class="${highCount > 0 ? 'text-rose-400' : 'text-emerald-400'} font-mono text-sm">${highCount} รายการ</strong>
                        </div>
                        <div class="p-2 bg-slate-900 rounded border border-slate-800">
                            <span class="text-slate-400 block text-[10px]">สถานะควบคุมได้</span>
                            <strong class="text-emerald-400 font-mono text-sm">${controlledCount} รายการ</strong>
                        </div>
                    </div>
                    <div class="max-h-56 overflow-y-auto border border-slate-800 rounded bg-slate-950/60">
                        <table class="w-full text-left">
                            <thead class="text-[10px] text-slate-400 bg-slate-900/80 border-b border-slate-800 sticky top-0">
                                <tr><th class="p-1.5 text-center">#</th><th class="p-1.5">วัน-เวลา</th><th class="p-1.5">ประเด็นความเสี่ยง</th><th class="p-1.5 text-center">ระดับ</th><th class="p-1.5 text-center">สถานะ</th><th class="p-1.5">ผู้รับผิดชอบ</th></tr>
                            </thead>
                            <tbody>${rowsHtml || '<tr><td colspan="6" class="text-center py-4 text-slate-500">ไม่พบข้อมูลตามตัวกรอง</td></tr>'}</tbody>
                        </table>
                    </div>
                    ${totalItems > 10 ? `<div class="text-[11px] text-center text-slate-500">...แสดงตัวอย่าง 10 จากทั้งหมด ${totalItems} รายการ...</div>` : ''}
                </div>
            `,
            width: '680px',
            showCancelButton: true,
            confirmButtonText: '<i class="fa-solid fa-file-excel"></i> ส่งออก Excel',
            cancelButtonText: 'ปิด',
            confirmButtonColor: '#10b981',
            cancelButtonColor: '#334155'
        }).then((result) => {
            if (result.isConfirmed) {
                this.exportExcel();
            }
        });
    }
}

window.RiskIncidentModule = new RiskIncidentModule();
