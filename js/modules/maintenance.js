/**
 * ============================================================================
 * ระบบจัดการระบบบำบัดน้ำเสีย โรงพยาบาล ๕๐ พรรษา มหาวชิราลงกรณ (SPA)
 * MAINTENANCE.JS - บันทึกและประวัติการซ่อมบำรุงรักษาเครื่องจักร (PM & Corrective)
 * ค้นหา & ปฏิบัติการข้อมูล, เพิ่ม, ลบ, แก้ไข, นำเข้า Excel/CSV, ดาวน์โหลดแม่แบบ
 * ============================================================================
 */

class MaintenanceModule {
    constructor() {
        this.items = [];
        this.filteredItems = [];
        this.editingId = null;
        this.eventsBound = false;
        this.isSaving = false;
        this._detailAttachments = [];
        this.sortField = 'recorded_at';
        this.sortDir = 'desc';
        this.currentPage = 1;
        this.pageSize = 10;
        this.sortOrder = 'date_desc';
        this.uploadedImages = [];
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

    async init() {
        this.bindEvents();
        const yEl = document.getElementById('filter-maint-year');
        if (yEl && yEl.value !== this.filters.year) yEl.value = this.filters.year;
        const sizeEl = document.getElementById('filter-maint-page-size');
        if (sizeEl) this.pageSize = sizeEl.value === 'all' ? 'all' : (parseInt(sizeEl.value, 10) || 10);
        await this.loadData();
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

    normalizeEquipmentList(item) {
        if (!item) return [];
        const eq = item.equipment_list;
        if (Array.isArray(eq) && eq.length > 0) return eq.filter(Boolean);
        if (typeof eq === 'string' && eq.trim()) {
            const s = eq.trim();
            if (s.startsWith('[') && s.endsWith(']')) {
                try { const p = JSON.parse(s); if (Array.isArray(p)) return p.filter(Boolean); } catch (e) {}
            }
            if (s.startsWith('{') && s.endsWith('}')) {
                return s.slice(1, -1).split(',').map(v => v.replace(/^"|"$/g, '').trim()).filter(Boolean);
            }
            return s.split(',').map(v => v.trim()).filter(Boolean);
        }
        if (item.equipment_name) return [item.equipment_name];
        return [];
    }

    bindEvents() {
        if (this.eventsBound) return;
        this.eventsBound = true;

        if (window.App && window.App.bindTableSorting) {
            window.App.bindTableSorting('table-maintenance-body', this, 'recorded_at', 'desc');
        }

        const sortOrderEl = document.getElementById('filter-maint-sort-order');
        if (sortOrderEl) {
            sortOrderEl.addEventListener('change', (e) => {
                this.sortOrder = e.target.value;
                if (this.sortOrder === 'date_desc') {
                    this.sortField = 'recorded_at'; this.sortDir = 'desc';
                } else if (this.sortOrder === 'date_asc') {
                    this.sortField = 'recorded_at'; this.sortDir = 'asc';
                } else if (this.sortOrder === 'id_asc') {
                    this.sortField = 'id'; this.sortDir = 'asc';
                } else if (this.sortOrder === 'id_desc') {
                    this.sortField = 'id'; this.sortDir = 'desc';
                }
                this.currentPage = 1;
                this.applyFilters();
            });
        }

        const pageSizeEl = document.getElementById('filter-maint-page-size');
        if (pageSizeEl) {
            pageSizeEl.addEventListener('change', (e) => {
                this.pageSize = e.target.value === 'all' ? 'all' : parseInt(e.target.value, 10);
                this.currentPage = 1;
                this.applyFilters();
            });
        }

        const btnAdd = document.getElementById('btn-add-maintenance');
        if (btnAdd) btnAdd.addEventListener('click', () => this.openAddModal());

        const btnAddSample = document.getElementById('btn-add-maintenance-sample');
        if (btnAddSample) btnAddSample.addEventListener('click', () => this.quickAddPMRecord());

        // Legacy toolbar buttons
        const btnRefresh = document.getElementById('btn-maint-refresh');
        if (btnRefresh) btnRefresh.addEventListener('click', async () => {
            await this.loadData();
            Swal.fire({ icon: 'success', title: 'รีเฟรชข้อมูลสำเร็จ', timer: 1000, showConfirmButton: false, toast: true, position: 'top-end' });
        });

        const btnPreview = document.getElementById('btn-maint-preview');
        if (btnPreview) btnPreview.addEventListener('click', () => this.previewData());

        const btnExcel = document.getElementById('btn-maint-excel');
        if (btnExcel) btnExcel.addEventListener('click', () => this.exportExcel());

        const btnPdf = document.getElementById('btn-maint-pdf');
        if (btnPdf) btnPdf.addEventListener('click', () => this.exportPDF());

        const btnCsv = document.getElementById('btn-maint-csv');
        if (btnCsv) btnCsv.addEventListener('click', () => this.exportCSV());

        const btnTemplate = document.getElementById('btn-maint-template');
        if (btnTemplate) btnTemplate.addEventListener('click', () => window.ExportImportModule.downloadModuleTemplate('maintenance'));

        const btnImportTrigger = document.getElementById('btn-maint-import-trigger');
        const fileImportInput = document.getElementById('file-maint-import');
        if (btnImportTrigger && fileImportInput) {
            btnImportTrigger.addEventListener('click', () => fileImportInput.click());
            fileImportInput.addEventListener('change', (e) => {
                const file = e.target.files[0];
                if (file) {
                    window.ExportImportModule.importModuleExcelOrCSV(file, 'maintenance', () => this.loadData());
                    e.target.value = '';
                }
            });
        }

        const btnClear = document.getElementById('btn-maint-clear-all');
        if (btnClear) btnClear.addEventListener('click', () => {
            window.ExportImportModule.clearModuleData('maintenance', 'maintenance_records', async () => {
                await this.loadData();
                if (window.DashboardModule && window.DashboardModule.render) window.DashboardModule.render();
            });
        });

        const btnResetFilter = document.getElementById('btn-maint-reset-filter');
        if (btnResetFilter) btnResetFilter.addEventListener('click', () => this.resetFilters());

        // Status Header Pills (support both current and legacy IDs)
        const pillAll = document.getElementById('pill-maint-all');
        if (pillAll) pillAll.addEventListener('click', () => this.resetFilters());

        const pillYear = document.getElementById('pill-maint-this-year') || document.getElementById('pill-maint-year');
        if (pillYear) pillYear.addEventListener('click', () => this.filterByCurrentYear());

        const pillMonth = document.getElementById('pill-maint-this-month') || document.getElementById('pill-maint-month');
        if (pillMonth) pillMonth.addEventListener('click', () => this.filterByCurrentMonth());

        const pillToday = document.getElementById('pill-maint-today');
        if (pillToday) pillToday.addEventListener('click', () => this.filterByToday());

        const btnAddYear = document.getElementById('btn-add-year-maint');
        if (btnAddYear) btnAddYear.addEventListener('click', () => this.promptAddYear());

        // ตัวกรอง 7 ช่อง
        const inputSearch = document.getElementById('filter-maint-search');
        if (inputSearch) inputSearch.addEventListener('input', (e) => { this.filters.search = e.target.value; this.currentPage = 1; this.applyFilters(); });

        const selectCategory = document.getElementById('filter-maint-category');
        if (selectCategory) selectCategory.addEventListener('change', (e) => { this.filters.category = e.target.value; this.currentPage = 1; this.applyFilters(); });

        const selectBuilding = document.getElementById('filter-maint-building');
        if (selectBuilding) selectBuilding.addEventListener('change', (e) => { this.filters.building = e.target.value; this.currentPage = 1; this.applyFilters(); });

        const inputStartDate = document.getElementById('filter-maint-start-date');
        if (inputStartDate) inputStartDate.addEventListener('change', (e) => { this.filters.startDate = e.target.value; this.currentPage = 1; this.applyFilters(); });

        const inputEndDate = document.getElementById('filter-maint-end-date');
        if (inputEndDate) inputEndDate.addEventListener('change', (e) => { this.filters.endDate = e.target.value; this.currentPage = 1; this.applyFilters(); });

        const selectYear = document.getElementById('filter-maint-year');
        if (selectYear) selectYear.addEventListener('change', (e) => { this.filters.year = e.target.value; this.currentPage = 1; this.applyFilters(); });

        const selectMonth = document.getElementById('filter-maint-month');
        if (selectMonth) selectMonth.addEventListener('change', (e) => { this.filters.month = e.target.value; this.currentPage = 1; this.applyFilters(); });

        // ปุ่มเพิ่มอุปกรณ์ใหม่ด่วน
        const btnQuickAddEq = document.getElementById('btn-quick-add-eq-maint');
        if (btnQuickAddEq) {
            btnQuickAddEq.addEventListener('click', () => this.quickAddNewEquipment());
        }

        // เมื่อเลือกอุปกรณ์ ให้ดึงสถานที่ตั้งจาก data-location มาใส่ให้อัตโนมัติ
        const selMaintEq = document.getElementById('maint-form-equipment');
        if (selMaintEq) {
            selMaintEq.addEventListener('change', (e) => {
                const opt = e.target.selectedOptions?.[0];
                if (opt && opt.dataset && opt.dataset.location) {
                    const locInput = document.getElementById('maint-form-location');
                    if (locInput) locInput.value = opt.dataset.location;
                }
            });
        }

        // ผูก Universal Dropzone สำหรับงานซ่อมบำรุง ('maint')
        if (window.AttachmentManager && typeof window.AttachmentManager.bindUniversalDropzone === 'function') {
            window.AttachmentManager.bindUniversalDropzone('maint');
        }

        // ฟอร์มบันทึก
        const form = document.getElementById('form-maintenance');
        if (form) {
            form.addEventListener('submit', (e) => {
                e.preventDefault();
                this.saveData();
            });
        }
    }

    async quickAddNewEquipment() {
        const { value: formValues } = await Swal.fire({
            title: '<i class="fa-solid fa-plus-circle text-amber-400"></i> เพิ่มอุปกรณ์/เครื่องจักรใหม่',
            html: `
                <div class="space-y-3 text-left">
                    <div>
                        <label class="text-xs text-slate-300 block mb-1">ชื่ออุปกรณ์ / หมายเลขจุดตรวจ *</label>
                        <input id="swal-maint-input-eq-name" class="swal2-input !mt-0 !w-full text-xs" placeholder="เช่น เครื่องสูบน้ำ SP 4, มอเตอร์กวน 1">
                    </div>
                    <div>
                        <label class="text-xs text-slate-300 block mb-1">หมวดหมู่อุปกรณ์ *</label>
                        <select id="swal-maint-input-eq-cat" class="swal2-select !mt-0 !w-full text-xs">
                            <option value="เครื่องจักรบำบัดน้ำเสีย">เครื่องจักรบำบัดน้ำเสีย (WWTP)</option>
                            <option value="ระบบสูบน้ำ">ระบบสูบน้ำ (Pumps)</option>
                            <option value="ระบบเติมอากาศ">ระบบเติมอากาศ (Blowers)</option>
                            <option value="เครื่องจ่ายสารเคมี">เครื่องจ่ายสารเคมี (Dosing Pumps)</option>
                            <option value="ระบบตรวจวัด">เครื่องมือวัดและเซนเซอร์ (Instruments)</option>
                            <option value="ท่อส่งน้ำและเมนต์โฮลด์">ท่อส่งน้ำและเมนต์โฮลด์ (Manhole)</option>
                            <option value="บ่อบำบัดเฉพาะที่ (On-site)">บ่อบำบัดเฉพาะที่ (On-site)</option>
                            <option value="ระบบควบคุมไฟฟ้า">ระบบไฟฟ้าและควบคุม</option>
                            <option value="อื่นๆ">อื่นๆ</option>
                        </select>
                    </div>
                    <div>
                        <label class="text-xs text-slate-300 block mb-1">สถานที่ติดตั้ง / อาคาร</label>
                        <input id="swal-maint-input-eq-loc" class="swal2-input !mt-0 !w-full text-xs" placeholder="เช่น อาคารระบบบำบัดน้ำเสีย, บ่อพักน้ำเสียรวม">
                    </div>
                </div>
            `,
            focusConfirm: false,
            showCancelButton: true,
            confirmButtonText: '<i class="fa-solid fa-floppy-disk"></i> บันทึกอุปกรณ์',
            cancelButtonText: 'ยกเลิก',
            confirmButtonColor: '#f59e0b',
            cancelButtonColor: '#334155',
            preConfirm: () => {
                const name = document.getElementById('swal-maint-input-eq-name')?.value.trim();
                const cat = document.getElementById('swal-maint-input-eq-cat')?.value;
                const loc = document.getElementById('swal-maint-input-eq-loc')?.value.trim() || 'อาคารระบบบำบัดน้ำเสีย';
                if (!name) {
                    Swal.showValidationMessage('กรุณาระบุชื่ออุปกรณ์');
                    return false;
                }
                return { equipment_name: name, category: cat, location: loc };
            }
        });

        if (formValues) {
            try {
                const newRecord = {
                    id: window.DataStore.generateUUID(),
                    asset_number: 'EQ-' + String(Date.now()).slice(-4),
                    equipment_name: formValues.equipment_name,
                    category: formValues.category,
                    installation_location: formValues.location,
                    status: 'พร้อมใช้งาน'
                };
                await window.DataStore.insert('equipment_ref', newRecord);
                await this.populateEquipmentSelect(formValues.equipment_name);
                const sel = document.getElementById('maint-form-equipment');
                if (sel) sel.value = formValues.equipment_name;
                const locInput = document.getElementById('maint-form-location');
                if (locInput && formValues.location) locInput.value = formValues.location;

                Swal.fire({
                    icon: 'success',
                    title: 'เพิ่มอุปกรณ์ใหม่เรียบร้อย',
                    text: `เพิ่ม "${formValues.equipment_name}" เข้าสู่ฐานข้อมูล Equipment Reference แล้ว`,
                    timer: 1500,
                    showConfirmButton: false
                });
            } catch (err) {
                Swal.fire({ icon: 'error', title: 'เพิ่มอุปกรณ์ไม่สำเร็จ', text: err.message });
            }
        }
    }

    setActivePill(activeId) {
        ['pill-maint-all', 'pill-maint-this-year', 'pill-maint-year', 'pill-maint-this-month', 'pill-maint-month', 'pill-maint-today'].forEach(id => {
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

    async promptAddYear() {
        const { value: newYear } = await Swal.fire({
            title: 'เพิ่มปี พ.ศ. สำหรับตัวกรองงานซ่อมบำรุง',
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
            const select = document.getElementById('filter-maint-year');
            if (select) {
                if (!Array.from(select.options).some(o => o.value === newYear)) {
                    const opt = document.createElement('option');
                    opt.value = newYear;
                    opt.textContent = newYear;
                    select.appendChild(opt);
                }
                select.value = newYear;
                this.filters.year = newYear;
                this.currentPage = 1;
                this.applyFilters();
                Swal.fire({ icon: 'success', title: `เพิ่มปี พ.ศ. ${newYear} เรียบร้อย`, timer: 1200, showConfirmButton: false });
            }
        }
    }

    filterByCurrentYear() {
        const now = new Date();
        const currentYearBE = String(now.getFullYear() + 543);
        this.filters.year = currentYearBE;
        this.filters.month = 'all';
        this.filters.startDate = '';
        this.filters.endDate = '';

        const select = document.getElementById('filter-maint-year');
        if (select) {
            if (!Array.from(select.options).some(o => o.value === currentYearBE)) {
                const opt = document.createElement('option');
                opt.value = currentYearBE;
                opt.textContent = currentYearBE;
                select.appendChild(opt);
            }
            select.value = currentYearBE;
        }
        const mEl = document.getElementById('filter-maint-month'); if (mEl) mEl.value = 'all';
        const sEl = document.getElementById('filter-maint-start-date'); if (sEl) sEl.value = '';
        const eEl = document.getElementById('filter-maint-end-date'); if (eEl) eEl.value = '';

        this.currentPage = 1;
        this.setActivePill('pill-maint-this-year');
        this.applyFilters();
        Swal.fire({
            icon: 'success',
            title: `กรองข้อมูลซ่อมบำรุงปี พ.ศ. ${currentYearBE}`,
            timer: 900,
            showConfirmButton: false,
            toast: true,
            position: 'top-end'
        });
    }

    filterByCurrentMonth() {
        const now = new Date();
        const currentYearBE = String(now.getFullYear() + 543);
        const currentMonth = String(now.getMonth() + 1);
        this.filters.year = currentYearBE;
        this.filters.month = currentMonth;
        this.filters.startDate = '';
        this.filters.endDate = '';

        const yEl = document.getElementById('filter-maint-year');
        if (yEl) {
            if (!Array.from(yEl.options).some(o => o.value === currentYearBE)) {
                const opt = document.createElement('option');
                opt.value = currentYearBE;
                opt.textContent = currentYearBE;
                yEl.appendChild(opt);
            }
            yEl.value = currentYearBE;
        }
        const select = document.getElementById('filter-maint-month');
        if (select) select.value = currentMonth;
        const sEl = document.getElementById('filter-maint-start-date'); if (sEl) sEl.value = '';
        const eEl = document.getElementById('filter-maint-end-date'); if (eEl) eEl.value = '';

        this.currentPage = 1;
        this.setActivePill('pill-maint-this-month');
        this.applyFilters();
    }

    filterByToday() {
        const todayStr = (window.App && window.App.getLocalDateISO)
            ? window.App.getLocalDateISO()
            : new Date().toISOString().split('T')[0];

        this.filters.startDate = todayStr;
        this.filters.endDate = todayStr;
        this.filters.year = 'all';
        this.filters.month = 'all';

        const sEl = document.getElementById('filter-maint-start-date'); if (sEl) sEl.value = todayStr;
        const eEl = document.getElementById('filter-maint-end-date'); if (eEl) eEl.value = todayStr;
        const yEl = document.getElementById('filter-maint-year'); if (yEl) yEl.value = 'all';
        const mEl = document.getElementById('filter-maint-month'); if (mEl) mEl.value = 'all';

        this.currentPage = 1;
        this.setActivePill('pill-maint-today');
        this.applyFilters();
    }

    async loadData() {
        this.items = (await window.DataStore.getAll('maintenance_records', { orderBy: 'recorded_at', ascending: false })) || [];
        this.applyFilters();
    }

    applyFilters() {
        this.filteredItems = this.items.filter(item => {
            if (this.filters.search) {
                const q = this.filters.search.toLowerCase();
                const matchProb = (item.problem || '').toLowerCase().includes(q);
                const matchLoc = (item.location || '').toLowerCase().includes(q);
                const matchOp = (item.operator || '').toLowerCase().includes(q);
                const matchType = (item.job_type || '').toLowerCase().includes(q);
                const matchEq = this.normalizeEquipmentList(item).join(' ').toLowerCase().includes(q);
                if (!matchProb && !matchLoc && !matchOp && !matchEq && !matchType) return false;
            }

            if (this.filters.category !== 'all') {
                if (this.filters.category !== item.job_type) return false;
            }

            if (this.filters.building && this.filters.building !== 'all') {
                if (window.App && window.App.matchBuildingFilter) {
                    if (!window.App.matchBuildingFilter(item.location, this.filters.building)) return false;
                }
            }

            if (window.App && window.App.matchDateFilter) {
                if (!window.App.matchDateFilter(item.recorded_at, this.filters)) return false;
            } else if (item.recorded_at) {
                const itemDateStr = (item.recorded_at || '').split('T')[0].split(' ')[0];
                if (this.filters.startDate && itemDateStr < this.filters.startDate) return false;
                if (this.filters.endDate && itemDateStr > this.filters.endDate) return false;
            }

            return true;
        });

        if (window.App && window.App.sortData) {
            this.filteredItems = window.App.sortData(this.filteredItems, this.sortField, this.sortDir);
            window.App.updateTableSortUI('table-maintenance-body', this.sortField, this.sortDir);
        }

        this.renderTable(this.filteredItems);
    }

    resetFilters() {
        this.filters = { search: '', category: 'all', building: 'all', startDate: '', endDate: '', year: 'all', month: 'all' };
        const ids = ['filter-maint-search', 'filter-maint-category', 'filter-maint-building', 'filter-maint-start-date', 'filter-maint-end-date', 'filter-maint-year', 'filter-maint-month'];
        ids.forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = el.tagName === 'SELECT' ? 'all' : '';
        });
        this.currentPage = 1;
        this.setActivePill('pill-maint-all');
        this.applyFilters();
        Swal.fire({
            icon: 'info',
            title: 'แสดงข้อมูลซ่อมบำรุงทั้งหมด',
            text: 'ล้างตัวกรองเรียบร้อยแล้ว',
            timer: 900,
            showConfirmButton: false,
            toast: true,
            position: 'top-end'
        });
    }

    renderTable(list) {
        const tbody = document.getElementById('table-maintenance-body');
        if (!tbody) return;

        // อัปเดต Badge จำนวนรายการทั้งหมด
        const badgeEl = document.getElementById('maint-total-count-badge');
        if (badgeEl) badgeEl.textContent = (this.items || []).length.toLocaleString('th-TH');

        const totalItems = list ? list.length : 0;

        // คำนวณผลรวมแยกประเภทงานอย่างชัดเจน (PM, ตรวจสอบ, แก้ไข/ซ่อมบำรุง)
        const totalCost = (list || []).reduce((sum, item) => sum + (parseFloat(item.cost) || 0), 0);
        const pmCount = (list || []).filter(item => item.job_type === 'ป้องกัน' || (item.job_type || '').includes('PM')).length;
        const inspCount = (list || []).filter(item => item.job_type === 'ตรวจสอบ').length;
        const correctiveCount = Math.max(0, totalItems - pmCount - inspCount);
        const completedCount = (list || []).filter(item => !item.status || item.status === 'เสร็จสิ้น' || item.status === 'done' || item.status === 'completed').length;
        const avgCost = totalItems > 0 ? totalCost / totalItems : 0;

        if (!list || list.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="8" class="text-center py-8 text-slate-500">
                        <i class="fa-solid fa-screwdriver-wrench text-3xl mb-2"></i>
                        <div>ไม่พบรายการบันทึกงานซ่อมบำรุง</div>
                    </td>
                </tr>
            `;
            const tfoot = document.getElementById('table-maintenance-foot');
            if (tfoot) tfoot.innerHTML = '';

            if (window.App && window.App.renderPagination) {
                window.App.renderPagination({
                    containerId: 'pagination-maintenance',
                    totalItems: 0,
                    currentPage: this.currentPage,
                    pageSize: this.pageSize,
                    summaryCards: [
                        { title: 'รายการงานซ่อมบำรุงทั้งหมด', value: '0 รายการ', subText: 'ตามตัวกรองที่เลือก', icon: 'fa-solid fa-screwdriver-wrench', color: 'cyan' },
                        { title: 'งาน PM / ตรวจสอบ / แก้ไข', value: 'PM: 0 / CM: 0', subText: 'ไม่มีรายการในช่วงนี้', icon: 'fa-solid fa-right-left', color: 'blue' },
                        { title: 'งานที่ดำเนินการแล้วเสร็จ', value: '0 / 0 รายการ', subText: '0.0% สมบูรณ์', icon: 'fa-solid fa-circle-check', color: 'emerald' },
                        { title: 'มูลค่าค่าซ่อมบำรุงรวม', value: '฿0.00 บาท', subText: 'เฉลี่ย ฿0.00 บาท/รายการ', icon: 'fa-solid fa-money-bill-wave', color: 'amber' }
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
        const pageItems = isAll ? list : list.slice(startIndex, startIndex + actualPageSize);

        tbody.innerHTML = pageItems.map((item, idx) => {
            const globalIdx = startIndex + idx + 1;
            const eqList = this.normalizeEquipmentList(item);
            const isPM = item.job_type === 'ป้องกัน' || (item.job_type || '').includes('PM');
            const isInsp = item.job_type === 'ตรวจสอบ';
            const jobBadgeCls = isPM ? 'badge-success' : (isInsp ? 'badge-info' : 'badge-warning');

            const atts = window.AttachmentManager ? window.AttachmentManager.normalizeAttachments(item.image_url) : [];
            const imgCount = atts.length;
            const safeId = this._esc(item.id);

            return `
                <tr>
                    <td class="text-slate-400 font-mono text-center">${globalIdx}</td>
                    <td class="font-mono text-xs text-slate-300">${window.App.formatDateTime(item.recorded_at)}</td>
                    <td>
                        <span class="badge ${jobBadgeCls}">
                            ${this._esc(item.job_type || 'ทั่วไป')}
                        </span>
                        ${imgCount > 0 ? `<div class="mt-1"><span class="badge bg-amber-950/70 text-amber-300 border border-amber-700/60 text-[10px]"><i class="fa-solid fa-paperclip mr-1 text-amber-400"></i>${imgCount} ไฟล์</span></div>` : ''}
                    </td>
                    <td class="font-semibold text-white">
                        <div class="text-xs text-slate-300">${this._esc(item.location || 'อาคารระบบบำบัดน้ำเสีย')}</div>
                        <div class="flex flex-wrap gap-1 mt-1">
                            ${eqList.length > 0 ? eqList.map(e => `<span class="badge bg-slate-900 text-yellow-300 border border-amber-500/40 text-[10px]">${this._esc(e)}</span>`).join('') : '<span class="text-xs text-slate-500">-</span>'}
                        </div>
                    </td>
                    <td class="text-xs text-slate-200">
                        <strong>${this._esc(item.problem || '-')}</strong>
                        <div class="text-[11px] text-slate-400 mt-0.5">${this._esc(item.fix_method || '')}</div>
                    </td>
                    <td class="font-mono text-right text-emerald-400 font-bold bg-emerald-950/20 px-2 py-1 rounded">
                        ฿${parseFloat(item.cost || 0).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td class="text-xs text-slate-200 font-medium">
                        <span class="inline-flex items-center gap-1 text-slate-200">
                            <i class="fa-solid fa-user-check text-cyan-400 text-xs"></i> ${this._esc(item.operator || '-')}
                        </span>
                    </td>
                    <td class="text-center">
                        <div class="flex items-center justify-center gap-1.5">
                            <button class="btn btn-outline btn-icon btn-sm text-blue-400 hover:text-white" onclick="window.MaintenanceModule.viewDetails('${safeId}')" title="ดูรายละเอียด">
                                <i class="fa-solid fa-eye"></i>
                            </button>
                            <button class="btn btn-outline btn-icon btn-sm text-amber-400 hover:text-white" onclick="window.MaintenanceModule.openEditModal('${safeId}')" title="แก้ไข">
                                <i class="fa-solid fa-pen-to-square"></i>
                            </button>
                            <button class="btn btn-outline btn-icon btn-sm text-rose-400 hover:text-white" onclick="window.MaintenanceModule.deleteRecord('${safeId}')" title="ลบ">
                                <i class="fa-solid fa-trash-can"></i>
                            </button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

        // Render Table Footer Summary Row (8 columns matching <thead>!)
        const tfoot = document.getElementById('table-maintenance-foot');
        if (tfoot) {
            tfoot.innerHTML = `
                <tr class="table-summary-row border-t-2 border-emerald-500/60 bg-emerald-950/20">
                    <td class="text-center font-bold text-emerald-400 py-3.5"><i class="fa-solid fa-calculator"></i> รวม</td>
                    <td colspan="4" class="font-bold text-emerald-300 py-3.5">
                        <span class="inline-flex items-center gap-1.5">
                            <span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                            รวมงานซ่อมบำรุง (${totalItems.toLocaleString('th-TH')} รายการ — PM: ${pmCount} | ตรวจสอบ: ${inspCount} | แก้ไข/ซ่อม: ${correctiveCount}):
                        </span>
                    </td>
                    <td class="font-mono text-right text-emerald-400 font-bold py-3.5 text-sm bg-emerald-950/40 px-2 rounded">฿${totalCost.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    <td class="font-bold text-emerald-400 py-3.5 text-xs">
                        <span class="badge badge-success text-[11px] py-1 px-2.5"><i class="fa-solid fa-circle-check mr-1"></i>เสร็จสิ้น ${completedCount}/${totalItems}</span>
                    </td>
                    <td class="text-center text-xs text-slate-300 py-3.5">เฉลี่ย ฿${avgCost.toLocaleString('th-TH', { maximumFractionDigits: 0 })}</td>
                </tr>
            `;
        }

        const summaryCards = [
            {
                title: 'รายการงานซ่อมบำรุงทั้งหมด',
                value: `${totalItems.toLocaleString('th-TH')} รายการ`,
                subText: 'ตามตัวกรองที่เลือก',
                icon: 'fa-solid fa-screwdriver-wrench',
                color: 'cyan'
            },
            {
                title: 'PM / ตรวจสอบ / แก้ไข (CM)',
                value: `PM: ${pmCount} | ตรวจ: ${inspCount} | CM: ${correctiveCount}`,
                subText: `สัดส่วนป้องกัน PM ${(totalItems > 0 ? ((pmCount / totalItems) * 100) : 0).toFixed(1)}%`,
                icon: 'fa-solid fa-right-left',
                color: 'blue'
            },
            {
                title: 'งานที่ดำเนินการแล้วเสร็จ (DONE)',
                value: `${completedCount} / ${totalItems} รายการ`,
                subText: `อัตรางานเสร็จ ${(totalItems > 0 ? ((completedCount / totalItems) * 100) : 0).toFixed(1)}% สมบูรณ์`,
                icon: 'fa-solid fa-circle-check',
                color: 'emerald'
            },
            {
                title: 'มูลค่าค่าซ่อมบำรุงรวม (TOTAL COST)',
                value: `฿${totalCost.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} บาท`,
                subText: `เฉลี่ย ฿${avgCost.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} บาท/รายการ`,
                icon: 'fa-solid fa-money-bill-wave',
                color: 'amber'
            }
        ];

        if (window.App && window.App.renderPagination) {
            window.App.renderPagination({
                containerId: 'pagination-maintenance',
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
                    const sizeEl = document.getElementById('filter-maint-page-size');
                    if (sizeEl) sizeEl.value = String(s);
                    this.renderTable(this.filteredItems);
                }
            });
        }
    }

    async openAddModal() {
        this.editingId = null;
        const modal = document.getElementById('modal-maintenance');
        const title = document.getElementById('modal-maintenance-title');
        const form = document.getElementById('form-maintenance');
        if (!modal || !form) return;

        form.reset();
        if (title) title.innerHTML = '<i class="fa-solid fa-screwdriver-wrench text-amber-400"></i> บันทึกงานซ่อมบำรุงเครื่องจักร';

        const now = new Date();
        const localIso = new Date(now.getTime() - (now.getTimezoneOffset() * 60000)).toISOString().slice(0, 16);
        const dtEl = document.getElementById('maint-form-datetime');
        if (dtEl) dtEl.value = localIso;

        const currentUser = (window.AuthService && typeof window.AuthService.getCurrentUser === 'function')
            ? window.AuthService.getCurrentUser()
            : null;
        const currentName = currentUser ? (currentUser.full_name || currentUser.username) : "";
        const elOp = document.getElementById('maint-form-operator');
        if (elOp) elOp.value = currentName;

        this.uploadedImages = [];
        if (window.AttachmentManager && typeof window.AttachmentManager.resetDropzone === 'function') {
            window.AttachmentManager.resetDropzone('maint', true, false);
        }

        const selEq = document.getElementById('maint-form-equipment');
        if (selEq) selEq.value = '';

        window.App.openModal('modal-maintenance');
        await this.populateEquipmentSelect();
    }

    async quickAddPMRecord() {
        if (this.isSaving) return;
        const pmTemplates = [
            {
                equipment: 'เครื่องเติมอากาศ B1',
                problem: 'ถึงรอบบำรุงรักษาเชิงป้องกัน (PM) ประจำเดือน',
                cause: 'การทำงานต่อเนื่อง 24 ชั่วโมงตามรอบเดินระบบ',
                method: 'เปลี่ยนถ่ายน้ำมันหล่อลื่นเกียร์และแบริ่ง, ตรวจสอบความตึงสายพาน V-Belt, ทำความสะอาดไส้กรองอากาศทางดูด',
                result: 'เครื่องเดินเงียบ อุณหภูมิผิวเครื่องปกติ 42°C แรงดันลม 0.45 bar อัตราการไหลปกติ',
                cost: 1500,
                location: 'อาคารระบบบำบัดน้ำเสีย - ห้องเครื่องเป่าลม'
            },
            {
                equipment: 'เครื่องสูบน้ำ SP 1',
                problem: 'ถึงรอบตรวจสอบบำรุงรักษาเชิงป้องกัน (PM) ประจำไตรมาส',
                cause: 'การสะสมของคราบไขมันและตะกอนในตัวเรือนปั๊ม',
                method: 'ยกปั๊มตรวจเช็ค Mechanical Seal, ล้างทำความสะอาดใบพัดและห้องสูบ, วัดค่าความต้านทานฉนวนมอเตอร์ (>50 MΩ)',
                result: 'กระแสไฟฟ้าทำงาน 4.8A ปกติ ไม่มีการรั่วซึมของน้ำมันซีล พร้อมใช้งาน',
                cost: 2200,
                location: 'บ่อสูบน้ำเสียรวม (Equalization Basin)'
            },
            {
                equipment: 'ปั๊มจ่ายสารคลอรีน Dosing Pump #1',
                problem: 'ถึงรอบตรวจเช็คระบบท่อส่งและหัวฉีดสารเคมี',
                cause: 'การตกตะกอนของผลึกคลอรีนบริเวณ Diaphragm Valve',
                method: 'ล้างทำความสะอาด Check Valve, เปลี่ยนแผ่นไดอะแฟรมสำรอง, สอบเทียบอัตราการจ่ายสารคลอรีน 15 มล./นาที',
                result: 'ปั๊มจ่ายสารเคมีแม่นยำ ไม่พบรอยรั่วซึมที่ข้อต่อ',
                cost: 850,
                location: 'ห้องเตรียมและจ่ายสารเคมี'
            },
            {
                equipment: 'หัววัดค่าออนไลน์ Online pH / DO Sensor',
                problem: 'ถึงรอบสอบเทียบและทำความสะอาดหัวเซนเซอร์ประจำสัปดาห์',
                cause: 'คราบฟิล์มจุลินทรีย์ (Biofilm) เกาะติดบริเวณกระจกอิเล็กโทรด',
                method: 'ทำความสะอาดหัวโพรบด้วยสารละลายกรดอ่อน, Calibrate ด้วยสารละลายบัฟเฟอร์มาตรฐาน pH 4.01, 7.00 และ 10.01',
                result: 'ค่าอ่านกลับมาตรงตามค่ามาตรฐาน ค่า Slope 98.5% ผ่านเกณฑ์รับรอง',
                cost: 500,
                location: 'ถังตกตะกอน / สระน้ำทิ้ง'
            },
            {
                equipment: 'เครื่องวัดอัตราการไหล Flow Meter',
                problem: 'ถึงรอบตรวจเช็คสภาพสายสัญญาณและ Zero Calibration',
                cause: 'การสะสมของความชื้นและฝุ่นละอองรอบตัวตู้แปลงสัญญาณ Transmitter',
                method: 'เป่าทำความสะอาดตู้คอนโทรล ตรวจสอบขั้วต่อสาย 4-20mA และทำการ Zero Point Calibration',
                result: 'สัญญาณเชื่อมโยงกับระบบบันทึกแม่นยำ ค่าแสดงผลตรงกับอัตราสูบจริง',
                cost: 650,
                location: 'จุดระบายน้ำทิ้งส่วนกลาง'
            }
        ];

        const tpl = pmTemplates[Math.floor(Math.random() * pmTemplates.length)];
        const currentUser = (window.AuthService && typeof window.AuthService.getCurrentUser === 'function')
            ? window.AuthService.getCurrentUser()
            : null;
        const operatorName = currentUser ? (currentUser.full_name || currentUser.username) : "แสงตะวัน ชาวเขา";
        const isoStr = new Date().toISOString();

        const newRecord = {
            id: window.DataStore.generateUUID(),
            recorded_at: isoStr,
            location: tpl.location,
            job_type: 'ป้องกัน',
            equipment_list: [tpl.equipment],
            problem: tpl.problem,
            cause: tpl.cause,
            fix_method: tpl.method,
            fix_result: tpl.result,
            cost: tpl.cost,
            operator: operatorName,
            status: 'เสร็จสิ้น',
            remarks: 'บันทึกผ่านระบบสุ่มตัวอย่างงานบำรุงรักษาเชิงป้องกัน (PM) อัตโนมัติ'
        };

        this.isSaving = true;
        try {
            const res = await window.DataStore.insert('maintenance_records', newRecord);
            if (res && res.success === false && !res.savedLocal) {
                throw new Error(res.error || 'ไม่สามารถบันทึกงาน PM ได้');
            }
            await this.loadData();
            if (window.DashboardModule && window.DashboardModule.render) window.DashboardModule.render();

            if (window.Swal) {
                Swal.fire({
                    icon: 'success',
                    title: 'บันทึกงานซ่อม PM เรียบร้อย!',
                    html: `
                        <div class="text-left text-xs space-y-1.5 p-2 font-sans">
                            <div><strong class="text-amber-400">อุปกรณ์:</strong> ${this._esc(tpl.equipment)}</div>
                            <div><strong class="text-amber-400">รายการ:</strong> ${this._esc(tpl.problem)}</div>
                            <div><strong class="text-emerald-400">ผลการดำเนินการ:</strong> ${this._esc(tpl.result)}</div>
                            <div><strong class="text-cyan-400">ค่าใช้จ่าย:</strong> ฿${tpl.cost.toLocaleString('th-TH', { minimumFractionDigits: 2 })}</div>
                            <div><strong class="text-slate-300">ผู้บันทึก:</strong> ${this._esc(operatorName)}</div>
                        </div>
                    `,
                    timer: 2500,
                    showConfirmButton: false,
                    background: '#0c1322',
                    color: '#f8fafc'
                });
            }
        } catch (err) {
            console.error('Failed to quick add PM record:', err);
            if (window.Swal) {
                Swal.fire({ icon: 'error', title: 'บันทึกไม่สำเร็จ', text: err.message });
            }
        } finally {
            this.isSaving = false;
        }
    }

    async openEditModal(id) {
        const item = this.items.find(x => String(x.id) === String(id));
        if (!item) return;

        this.editingId = item.id;
        const title = document.getElementById('modal-maintenance-title');
        if (title) title.innerHTML = '<i class="fa-solid fa-pen-to-square text-amber-400"></i> แก้ไขบันทึกงานซ่อมบำรุง';

        const d = new Date(item.recorded_at);
        const localIso = !isNaN(d.getTime()) ? new Date(d.getTime() - (d.getTimezoneOffset() * 60000)).toISOString().slice(0, 16) : "";

        const setVal = (elId, val) => { const el = document.getElementById(elId); if (el) el.value = val; };
        setVal('maint-form-datetime', localIso);
        setVal('maint-form-location', item.location || "");
        setVal('maint-form-jobtype', item.job_type || "ป้องกัน");
        setVal('maint-form-problem', item.problem || "");
        setVal('maint-form-cause', item.cause || "");
        setVal('maint-form-method', item.fix_method || "");
        setVal('maint-form-result', item.fix_result || "");
        setVal('maint-form-cost', item.cost !== null && item.cost !== undefined ? item.cost : 0);
        setVal('maint-form-operator', item.operator || "");
        setVal('maint-form-remarks', item.remarks || "");

        // ซิงค์ไฟล์แนบเดิมเข้า Universal Dropzone 'maint'
        if (window.AttachmentManager && typeof window.AttachmentManager.setDropzoneValue === 'function') {
            window.AttachmentManager.setDropzoneValue('maint', item.image_url || '', null, false);
        } else {
            setVal('maint-form-image', item.image_url || '');
        }

        window.App.openModal('modal-maintenance');
        const eqArr = this.normalizeEquipmentList(item);
        const existingEq = eqArr[0] || '';
        await this.populateEquipmentSelect(existingEq);
        const selEq = document.getElementById('maint-form-equipment');
        if (selEq && existingEq) selEq.value = existingEq;
    }

    async populateEquipmentSelect(selectedVal = null) {
        const sel = document.getElementById('maint-form-equipment');
        if (!sel) return;

        let refList = [];
        try {
            refList = (await window.DataStore.getAll('equipment_ref', { orderBy: 'category', ascending: true })) || [];
        } catch (e) {
            console.warn('Failed to load equipment_ref for maintenance modal:', e);
        }

        if ((!refList || refList.length === 0) && typeof SAMPLE_DATABASE !== 'undefined' && Array.isArray(SAMPLE_DATABASE.equipment_ref)) {
            refList = SAMPLE_DATABASE.equipment_ref;
        }

        const grouped = {};
        (refList || []).forEach(eq => {
            const cat = eq.category || 'เครื่องจักรและอุปกรณ์ทั่วไป';
            if (!grouped[cat]) grouped[cat] = [];
            grouped[cat].push(eq);
        });

        let html = '<option value="">-- กรุณาเลือกอุปกรณ์ / เครื่องจักรจากฐานข้อมูลอ้างอิง --</option>';
        const sortedCats = Object.keys(grouped).sort((a, b) => a.localeCompare(b, 'th'));

        sortedCats.forEach(cat => {
            html += `<optgroup label="📂 หมวด: ${this._esc(cat)}">`;
            grouped[cat].sort((a, b) => (a.equipment_name || '').localeCompare(b.equipment_name || '', 'th'));
            grouped[cat].forEach(eq => {
                const code = eq.asset_number || eq.equipment_code || '';
                const loc = eq.installation_location || eq.location || '';
                const codePrefix = code ? `[${code}] ` : '';
                const locSuffix = loc ? ` - ${loc}` : '';
                const val = eq.equipment_name || '';
                const isSel = selectedVal && (selectedVal === val || selectedVal === eq.id || selectedVal === code) ? 'selected' : '';
                html += `<option value="${this._esc(val)}" data-location="${this._esc(loc)}" data-code="${this._esc(code)}" data-cat="${this._esc(eq.category || '')}" ${isSel}>${this._esc(codePrefix + val + locSuffix)}</option>`;
            });
            html += `</optgroup>`;
        });

        if (selectedVal && !refList.some(e => e.equipment_name === selectedVal || e.asset_number === selectedVal || e.equipment_code === selectedVal)) {
            html += `<optgroup label="📌 อุปกรณ์ที่ระบุไว้เดิม">`;
            html += `<option value="${this._esc(selectedVal)}" selected>${this._esc(selectedVal)}</option>`;
            html += `</optgroup>`;
        }

        sel.innerHTML = html;
        if (selectedVal) sel.value = selectedVal;
    }

    openDetailAttachment(idx) {
        const att = this._detailAttachments && this._detailAttachments[idx];
        if (!att) return;
        if (window.AttachmentManager && typeof window.AttachmentManager.openMediaViewer === 'function') {
            window.AttachmentManager.openMediaViewer(att);
        }
    }

    viewDetails(id) {
        const item = this.items.find(x => String(x.id) === String(id));
        if (!item) return;

        const eqList = this.normalizeEquipmentList(item);
        const images = window.AttachmentManager
            ? window.AttachmentManager.normalizeAttachments(item.image_url)
            : [];
        this._detailAttachments = images;

        const imagesHtml = images.length > 0 ? `
            <div class="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-2">
                <div class="text-xs font-bold text-amber-300 flex items-center justify-between">
                    <span class="flex items-center gap-1.5"><i class="fa-solid fa-paperclip text-amber-400"></i> รูปภาพและเอกสารแนบการซ่อมบำรุง</span>
                    <span class="badge bg-amber-950/70 text-amber-300 border border-amber-700/60 text-[10px]">${images.length} รายการ</span>
                </div>
                <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 pt-1">
                    ${images.map((att, i) => {
                        const safeName = this._esc(att.name || `เอกสารแนบ ${i + 1}`);
                        if (att.type === 'pdf') {
                            return `
                                <div class="p-2.5 rounded-lg bg-slate-950 border border-red-800/60 flex flex-col justify-between cursor-pointer hover:border-red-500 transition-all" onclick="window.MaintenanceModule.openDetailAttachment(${i})">
                                    <div class="flex items-center gap-2">
                                        <i class="fa-solid fa-file-pdf text-2xl text-red-400"></i>
                                        <span class="text-[11px] font-bold text-white truncate">${safeName}</span>
                                    </div>
                                    <span class="text-[10px] text-red-400 mt-2 block font-mono">เปิดเอกสาร PDF</span>
                                </div>
                            `;
                        }
                        if (att.type === 'word' || att.type === 'excel' || att.type === 'doc') {
                            const iconCls = att.type === 'excel' ? 'fa-file-excel text-emerald-400' : 'fa-file-word text-blue-400';
                            return `
                                <div class="p-2.5 rounded-lg bg-slate-950 border border-slate-700 flex flex-col justify-between cursor-pointer hover:border-cyan-500 transition-all" onclick="window.MaintenanceModule.openDetailAttachment(${i})">
                                    <div class="flex items-center gap-2">
                                        <i class="fa-solid ${iconCls} text-2xl"></i>
                                        <span class="text-[11px] font-bold text-white truncate">${safeName}</span>
                                    </div>
                                    <span class="text-[10px] text-cyan-400 mt-2 block font-mono">เปิด/ดาวน์โหลดไฟล์</span>
                                </div>
                            `;
                        }
                        return `
                            <div class="relative group rounded-lg overflow-hidden border border-slate-700/70 bg-slate-900 hover:border-amber-500/80 transition-all cursor-pointer" onclick="window.MaintenanceModule.openDetailAttachment(${i})">
                                <span class="absolute top-1 left-1 bg-slate-950/80 text-amber-300 font-mono text-[9px] px-1.5 py-0.5 rounded border border-amber-500/30 z-10">#${i + 1}</span>
                                <img src="${this._esc(att.data)}" alt="${safeName}" class="w-full h-24 object-cover group-hover:scale-105 transition-transform duration-300" />
                                <div class="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity text-white text-xs">
                                    <i class="fa-solid fa-magnifying-glass-plus text-base"></i>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            </div>
        ` : '';

        Swal.fire({
            title: `<div class="text-base font-bold text-white flex items-center gap-2"><i class="fa-solid fa-screwdriver-wrench text-amber-400"></i> รายละเอียดงานซ่อมบำรุงรักษา</div>`,
            html: `
                <div class="text-left text-xs space-y-3.5 p-2">
                    <div class="flex flex-wrap items-center justify-between gap-2 p-3 bg-slate-900/90 border border-slate-800 rounded-xl">
                        <div>
                            <span class="text-[11px] text-slate-400 block"><i class="fa-regular fa-clock text-cyan-400"></i> วัน-เวลาที่ดำเนินการ:</span>
                            <span class="text-sm font-bold text-white font-mono">${window.App.formatDateTime(item.recorded_at)}</span>
                        </div>
                        <div class="flex items-center gap-2">
                            <span class="badge ${item.job_type === 'ป้องกัน' ? 'badge-success' : 'badge-warning'} text-xs py-1 px-2.5">
                                <i class="fa-solid fa-wrench mr-1"></i> ประเภท: ${this._esc(item.job_type || 'ทั่วไป')}
                            </span>
                            <span class="badge bg-emerald-950/70 text-emerald-300 border border-emerald-700/60 font-mono font-bold text-xs py-1 px-2.5">
                                ฿${parseFloat(item.cost || 0).toLocaleString('th-TH', { minimumFractionDigits: 2 })}
                            </span>
                        </div>
                    </div>

                    <div class="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-2">
                        <div class="text-xs font-bold text-blue-300 flex items-center gap-1.5">
                            <i class="fa-solid fa-location-dot text-blue-400"></i> สถานที่ & อุปกรณ์ที่เกี่ยวข้อง
                        </div>
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                            <div class="p-2 bg-slate-900 rounded border border-slate-800">
                                <span class="text-slate-400 block text-[10px]">สถานที่ตั้ง:</span>
                                <span class="text-slate-200 font-medium">${this._esc(item.location || 'อาคารระบบบำบัดน้ำเสีย')}</span>
                            </div>
                            <div class="p-2 bg-slate-900 rounded border border-slate-800">
                                <span class="text-slate-400 block text-[10px]">อุปกรณ์:</span>
                                <span class="text-yellow-300 font-medium">${this._esc(eqList.join(', ') || '-')}</span>
                            </div>
                        </div>
                    </div>

                    <div class="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-2.5">
                        <div class="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                            <i class="fa-solid fa-clipboard-list text-amber-400"></i> บันทึกปัญหา & วิธีการแก้ไข
                        </div>
                        <div class="space-y-2 text-xs">
                            <div class="p-2.5 bg-rose-950/20 border border-rose-800/40 rounded-lg">
                                <span class="text-rose-300 font-bold block mb-0.5"><i class="fa-solid fa-triangle-exclamation mr-1"></i> ปัญหาที่พบ:</span>
                                <span class="text-slate-200">${this._esc(item.problem || '-')}</span>
                            </div>
                            ${item.cause ? `
                                <div class="p-2 bg-slate-900 border border-slate-800 rounded-lg">
                                    <span class="text-slate-400 block text-[10px]">สาเหตุ:</span>
                                    <span class="text-slate-300">${this._esc(item.cause)}</span>
                                </div>
                            ` : ''}
                            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <div class="p-2.5 bg-slate-900 border border-slate-800 rounded-lg">
                                    <span class="text-cyan-300 font-bold block mb-0.5"><i class="fa-solid fa-toolbox mr-1"></i> วิธีการแก้ไข:</span>
                                    <span class="text-slate-200">${this._esc(item.fix_method || '-')}</span>
                                </div>
                                <div class="p-2.5 bg-emerald-950/20 border border-emerald-800/40 rounded-lg">
                                    <span class="text-emerald-300 font-bold block mb-0.5"><i class="fa-solid fa-circle-check mr-1"></i> ผลการแก้ไข:</span>
                                    <span class="text-emerald-200 font-medium">${this._esc(item.fix_result || '-')}</span>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div class="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-2">
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                            <div class="p-2 bg-slate-900 rounded border border-slate-800">
                                <span class="text-slate-400 block text-[10px]"><i class="fa-solid fa-user-check text-cyan-400"></i> ผู้ดำเนินการ:</span>
                                <span class="text-slate-200 font-bold">${this._esc(item.operator || '-')}</span>
                            </div>
                            <div class="p-2 bg-slate-900 rounded border border-slate-800">
                                <span class="text-slate-400 block text-[10px]"><i class="fa-solid fa-comment-dots text-slate-400"></i> หมายเหตุ:</span>
                                <span class="text-slate-300">${this._esc(item.remarks || '-')}</span>
                            </div>
                        </div>
                    </div>

                    ${imagesHtml}
                </div>
            `,
            customClass: { popup: 'swal-machinery-wide-modal' },
            confirmButtonText: 'ปิดหน้าต่าง',
            confirmButtonColor: '#3b82f6'
        });
    }

    async deleteRecord(id) {
        const result = await Swal.fire({
            title: 'ยืนยันการลบรายการนี้?',
            text: 'ข้อมูลที่ถูกลบจะไม่สามารถกู้คืนได้',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#ef4444',
            cancelButtonColor: '#334155',
            confirmButtonText: 'ใช่, ลบรายการ',
            cancelButtonText: 'ยกเลิก'
        });

        if (result.isConfirmed) {
            await window.DataStore.delete('maintenance_records', id);
            Swal.fire({ icon: 'success', title: 'ลบข้อมูลสำเร็จ', timer: 1200, showConfirmButton: false });
            await this.loadData();
            if (window.DashboardModule && window.DashboardModule.render) window.DashboardModule.render();
        }
    }

    async saveData() {
        if (this.isSaving) return;
        const form = document.getElementById('form-maintenance');
        if (form && !form.checkValidity()) {
            form.reportValidity();
            return;
        }

        const selEqEl = document.getElementById('maint-form-equipment');
        const selectedEquipment = selEqEl ? selEqEl.value.trim() : '';
        if (!selectedEquipment) {
            Swal.fire({
                icon: 'warning',
                title: 'กรุณาเลือกอุปกรณ์ที่เกี่ยวข้อง',
                text: 'โปรดเลือกอุปกรณ์หรือเครื่องจักรจากฐานข้อมูลอ้างอิง หรือกด "+ เพิ่มอุปกรณ์ใหม่"',
                confirmButtonColor: '#f59e0b'
            });
            if (selEqEl) selEqEl.focus();
            return;
        }

        const problem = (document.getElementById('maint-form-problem')?.value || '').trim();
        const fixMethod = (document.getElementById('maint-form-method')?.value || '').trim();
        const fixResult = (document.getElementById('maint-form-result')?.value || '').trim();
        if (!problem || !fixMethod || !fixResult) {
            Swal.fire({ icon: 'warning', title: 'กรุณากรอกปัญหา วิธีการแก้ไข และผลการแก้ไขให้ครบถ้วน', confirmButtonColor: '#f59e0b' });
            return;
        }

        const costVal = parseFloat(document.getElementById('maint-form-cost')?.value);
        if (!isNaN(costVal) && costVal < 0) {
            Swal.fire({ icon: 'warning', title: 'ค่าใช้จ่ายต้องไม่ติดลบ', confirmButtonColor: '#f59e0b' });
            return;
        }

        // อ่านค่าไฟล์แนบจาก Universal Dropzone 'maint' (รองรับเพิ่ม เปลี่ยน และลบไฟล์)
        const finalImageUrl = (window.AttachmentManager && typeof window.AttachmentManager.getDropzoneValue === 'function')
            ? window.AttachmentManager.getDropzoneValue('maint')
            : ((document.getElementById('maint-form-image')?.value || '').trim() || null);

        const currentUser = (window.AuthService && typeof window.AuthService.getCurrentUser === 'function')
            ? window.AuthService.getCurrentUser()
            : null;
        const currentName = currentUser ? (currentUser.full_name || currentUser.username) : 'เจ้าหน้าที่';
        const elOp = document.getElementById('maint-form-operator');
        const operatorName = (elOp && elOp.value && elOp.value.trim()) ? elOp.value.trim() : currentName;
        const dtVal = document.getElementById('maint-form-datetime')?.value;

        const payload = {
            recorded_at: dtVal && !isNaN(new Date(dtVal).getTime()) ? new Date(dtVal).toISOString() : new Date().toISOString(),
            location: (document.getElementById('maint-form-location')?.value || '').trim() || 'อาคารระบบบำบัดน้ำเสีย',
            equipment_list: [selectedEquipment],
            job_type: document.getElementById('maint-form-jobtype')?.value || 'ป้องกัน',
            problem: problem,
            cause: (document.getElementById('maint-form-cause')?.value || '').trim() || null,
            fix_method: fixMethod,
            fix_result: fixResult,
            cost: !isNaN(costVal) ? Math.max(0, costVal) : 0,
            operator: operatorName,
            status: 'เสร็จสิ้น',
            image_url: finalImageUrl,
            remarks: (document.getElementById('maint-form-remarks')?.value || '').trim()
        };

        this.isSaving = true;
        Swal.fire({ title: 'กำลังบันทึกข้อมูล...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

        try {
            let res;
            if (this.editingId) {
                res = await window.DataStore.update('maintenance_records', this.editingId, payload);
            } else {
                res = await window.DataStore.insert('maintenance_records', payload);
            }

            if (res && res.success === false && !res.savedLocal) {
                throw new Error(res.error || 'ไม่สามารถบันทึกงานซ่อมบำรุงได้');
            }

            window.App.closeModal('modal-maintenance');
            await this.loadData();
            if (window.DashboardModule && window.DashboardModule.render) window.DashboardModule.render();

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
            this.isSaving = false;
        }
    }

    exportExcel() {
        const data = this.filteredItems.map(item => ({
            'วัน-เวลา': window.App.formatDateTime(item.recorded_at),
            'สถานที่': item.location,
            'ประเภทงาน': item.job_type,
            'อุปกรณ์': this.normalizeEquipmentList(item).join(', '),
            'ปัญหาที่พบ': item.problem,
            'วิธีการแก้ไข': item.fix_method || '',
            'ผลการซ่อม': item.fix_result || '',
            'ค่าใช้จ่าย (บาท)': item.cost || 0,
            'ผู้ดำเนินการ': item.operator,
            'หมายเหตุ': item.remarks || ''
        }));
        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.json_to_sheet(data);
        XLSX.utils.book_append_sheet(wb, ws, "บันทึกการซ่อมบำรุง");
        const dateStamp = (window.App && window.App.getLocalDateISO) ? window.App.getLocalDateISO() : new Date().toISOString().split('T')[0];
        XLSX.writeFile(wb, `รายงานซ่อมบำรุง_รพ.๕๐พรรษา_${dateStamp}.xlsx`);
        Swal.fire({ icon: 'success', title: 'ส่งออก Excel เรียบร้อย', timer: 1200, showConfirmButton: false });
    }

    exportCSV() {
        const data = this.filteredItems.map(item => ({
            'วัน-เวลา': window.App.formatDateTime(item.recorded_at),
            'สถานที่': item.location,
            'ประเภทงาน': item.job_type,
            'อุปกรณ์': this.normalizeEquipmentList(item).join(', '),
            'ปัญหาที่พบ': item.problem,
            'ค่าใช้จ่าย': item.cost || 0,
            'ผู้ดำเนินการ': item.operator
        }));
        window.ExportImportModule.exportModuleCSV('รายงานซ่อมบำรุง_รพ.๕๐พรรษา', data);
    }

    exportPDF() {
        window.print();
    }

    previewData() {
        const modal = document.getElementById('modal-document-preview');
        const sheet = document.getElementById('document-preview-printable-sheet');
        if (!modal || !sheet) {
            this.exportPDF();
            return;
        }

        const now = new Date();
        const thaiMonths = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
        const thaiDateFormatted = `${now.getDate()} ${thaiMonths[now.getMonth()]} ${now.getFullYear() + 543} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')} น.`;

        const currentUser = (window.AuthService && typeof window.AuthService.getCurrentUser === 'function')
            ? window.AuthService.getCurrentUser()
            : null;
        const reporterName = currentUser
            ? `${currentUser.full_name || currentUser.username} (${currentUser.role === 'admin' ? 'Super Admin' : 'เจ้าหน้าที่'})`
            : 'นายแสงตะวัน ชาวเขา (Super Admin)';

        const docCode = `REP-MAINT-${Math.floor(200000 + Math.random() * 800000)}`;

        const totalItems = this.filteredItems.length;
        const totalCost = this.filteredItems.reduce((acc, x) => acc + (parseFloat(x.cost) || 0), 0);
        const preventiveCount = this.filteredItems.filter(x => (x.job_type || '').includes('ป้องกัน') || (x.job_type || '').includes('PM')).length;
        const correctiveCount = this.filteredItems.filter(x => x.job_type === 'แก้ไข' || x.job_type === 'ซ่อมบำรุง').length;

        const eqMaintMap = {};
        this.filteredItems.forEach(item => {
            const eqArr = this.normalizeEquipmentList(item);
            const eqName = eqArr.length > 0 ? eqArr[0] : (item.location || 'อุปกรณ์ทั่วไป');
            const cost = parseFloat(item.cost) || 0;
            if (!eqMaintMap[eqName]) eqMaintMap[eqName] = { count: 0, cost: 0 };
            eqMaintMap[eqName].count++;
            eqMaintMap[eqName].cost += cost;
        });

        const topMaint = Object.entries(eqMaintMap).sort((a, b) => b[1].count - a[1].count).slice(0, 10);
        const top10RowsHtml = topMaint.map(([name, data], index) => {
            const percent = totalCost > 0 ? ((data.cost / totalCost) * 100).toFixed(1) : '0.0';
            return `
                <tr style="border-bottom: 1px solid #f1f5f9;">
                    <td style="text-align: center; color: #64748b; font-family: monospace; padding: 7px 12px;">${index + 1}</td>
                    <td style="font-weight: 600; color: #1e293b; padding: 7px 12px;">${this._esc(name)}</td>
                    <td style="text-align: right; font-family: monospace; color: #334155; padding: 7px 12px;">${data.count.toLocaleString('th-TH')}</td>
                    <td style="text-align: right; font-family: monospace; font-weight: 700; color: #059669; padding: 7px 12px;">฿${data.cost.toLocaleString('th-TH', { minimumFractionDigits: 2 })}</td>
                    <td style="text-align: right; font-family: monospace; color: #475569; padding: 7px 12px;">${percent}%</td>
                </tr>
            `;
        }).join('');

        const recentSlice = this.filteredItems.slice(0, 20);
        const recentRowsHtml = recentSlice.map((item, index) => {
            const dateFormatted = window.App.formatDateTime(item.recorded_at);
            return `
                <tr style="border-bottom: 1px solid #f1f5f9; font-size: 11px;">
                    <td style="text-align: center; color: #64748b; font-family: monospace; padding: 6px 10px;">${index + 1}</td>
                    <td style="font-family: monospace; color: #475569; padding: 6px 10px;">${dateFormatted}</td>
                    <td style="color: #1e293b; font-weight: 600; padding: 6px 10px;">${this._esc(this.normalizeEquipmentList(item).join(', ') || item.location || '-')}</td>
                    <td style="color: #475569; padding: 6px 10px;">${this._esc(item.job_type || '-')}</td>
                    <td style="font-family: monospace; text-align: right; font-weight: 700; color: #059669; padding: 6px 10px;">฿${parseFloat(item.cost || 0).toLocaleString('th-TH', { minimumFractionDigits: 2 })}</td>
                    <td style="color: #475569; padding: 6px 10px;">${this._esc(item.operator || '-')}</td>
                </tr>
            `;
        }).join('');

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
                            งานบริหารสิ่งแวดล้อมและสุขาภิบาลเพื่อการจัดการน้ำเสีย และมาตรฐาน GREEN &amp; CLEAN Hospital (WWTP Maintenance &amp; PM)
                        </p>
                    </div>
                </div>
                <div class="text-right shrink-0 text-[11px] text-slate-600 leading-snug">
                    <div>วันที่ออกเอกสาร: <strong class="text-slate-800 font-bold">${thaiDateFormatted}</strong></div>
                    <div class="mt-0.5">ผู้ออกรายงาน: <strong class="text-slate-800 font-bold">${this._esc(reporterName)}</strong></div>
                    <div class="mt-0.5">รหัสเอกสาร: <strong class="font-mono text-emerald-700 font-bold">${docCode}</strong></div>
                </div>
            </div>

            <div class="bg-slate-50 border-y border-emerald-600/30 px-3.5 py-1.5 rounded flex items-center justify-between mt-3.5 mb-4">
                <div class="font-bold text-slate-800 text-xs sm:text-sm flex items-center gap-2">
                    <i class="fa-regular fa-file-lines text-emerald-600"></i>
                    <span>รายงานสรุปประวัติงานซ่อมบำรุงและบำรุงรักษาเชิงป้องกันระบบบำบัดน้ำเสีย</span>
                </div>
                <div class="text-[11px] font-bold text-emerald-700 hidden sm:block">
                    ระบบบำบัดน้ำเสีย โรงพยาบาล ๕๐ พรรษา มหาวชิราลงกรณ
                </div>
            </div>

            <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
                <div class="doc-kpi-card doc-kpi-green">
                    <div class="text-[11px] font-bold text-emerald-800">งานซ่อมบำรุงทั้งหมด (รายการ)</div>
                    <div class="text-xl font-black text-emerald-900 font-mono mt-1">${totalItems.toLocaleString('th-TH')} <span class="text-xs font-normal">รายการ</span></div>
                    <div class="text-[10px] text-emerald-700 mt-0.5">ตามเงื่อนไขที่เลือก</div>
                </div>
                <div class="doc-kpi-card doc-kpi-blue">
                    <div class="text-[11px] font-bold text-blue-800">งานบำรุงรักษาเชิงป้องกัน (PM)</div>
                    <div class="text-xl font-black text-blue-900 font-mono mt-1">${preventiveCount.toLocaleString('th-TH')} <span class="text-xs font-normal">รายการ</span></div>
                    <div class="text-[10px] text-blue-700 mt-0.5">ตามรอบแผนงานประจำปี</div>
                </div>
                <div class="doc-kpi-card doc-kpi-purple">
                    <div class="text-[11px] font-bold text-purple-800">งานแก้ไข/ซ่อมบำรุง (CM)</div>
                    <div class="text-xl font-black text-purple-900 font-mono mt-1">${correctiveCount.toLocaleString('th-TH')} <span class="text-xs font-normal">รายการ</span></div>
                    <div class="text-[10px] text-purple-700 mt-0.5">ดำเนินการโดยทีมช่าง</div>
                </div>
                <div class="doc-kpi-card doc-kpi-amber">
                    <div class="text-[11px] font-bold text-amber-800">งบประมาณค่าใช้จ่ายรวม</div>
                    <div class="text-xl font-black text-amber-900 font-mono mt-1">฿${totalCost.toLocaleString('th-TH', { minimumFractionDigits: 2 })}</div>
                    <div class="text-[10px] text-amber-700 mt-0.5">เฉลี่ย ฿${(totalItems > 0 ? totalCost / totalItems : 0).toLocaleString('th-TH', { maximumFractionDigits: 0 })}/รายการ</div>
                </div>
            </div>

            <div class="mb-5">
                <div class="text-xs font-bold text-slate-800 mb-2 flex items-center gap-1.5">
                    <i class="fa-solid fa-chart-simple text-emerald-600"></i>
                    <span>10 อันดับอุปกรณ์ / พื้นที่ที่มีประวัติงานซ่อมบำรุงสูงสุด</span>
                </div>
                <div class="overflow-x-auto border border-slate-200 rounded-lg">
                    <table class="doc-table-clean">
                        <thead>
                            <tr>
                                <th style="width: 50px; text-align: center;">ลำดับ</th>
                                <th>อุปกรณ์ / พื้นที่ที่ดำเนินการ</th>
                                <th style="text-align: right;">จำนวนครั้ง (ครั้ง)</th>
                                <th style="text-align: right;">ค่าใช้จ่ายรวม (บาท)</th>
                                <th style="text-align: right;">สัดส่วนงบ (%)</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${top10RowsHtml || '<tr><td colspan="5" class="text-center py-4 text-slate-400">ไม่พบข้อมูลสรุป</td></tr>'}
                        </tbody>
                    </table>
                </div>
            </div>

            <div>
                <div class="text-xs font-bold text-slate-800 mb-2 flex items-center gap-1.5">
                    <i class="fa-solid fa-clock-rotate-left text-blue-600"></i>
                    <span>รายการบันทึกงานซ่อมบำรุงล่าสุด (${recentSlice.length} รายการ)</span>
                </div>
                <div class="overflow-x-auto border border-slate-200 rounded-lg">
                    <table class="doc-table-clean">
                        <thead>
                            <tr>
                                <th style="width: 40px; text-align: center;">ลำดับ</th>
                                <th>วัน-เวลา</th>
                                <th>อุปกรณ์ / สถานที่</th>
                                <th>ประเภทงาน</th>
                                <th style="text-align: right;">ค่าใช้จ่าย</th>
                                <th>ผู้ดำเนินงาน</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${recentRowsHtml || '<tr><td colspan="6" class="text-center py-4 text-slate-400">ไม่พบข้อมูลบันทึก</td></tr>'}
                        </tbody>
                    </table>
                </div>
            </div>
        `;

        const btnPrint = document.getElementById('btn-doc-preview-print');
        if (btnPrint) btnPrint.onclick = () => window.print();
        const btnPdf = document.getElementById('btn-doc-preview-pdf');
        if (btnPdf) btnPdf.onclick = () => window.print();
        const btnExcel = document.getElementById('btn-doc-preview-excel');
        if (btnExcel) btnExcel.onclick = () => this.exportExcel();

        window.App.openModal('modal-document-preview');
    }
}

window.MaintenanceModule = new MaintenanceModule();
