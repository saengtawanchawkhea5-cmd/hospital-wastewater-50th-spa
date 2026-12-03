/**
 * ============================================================================
 * ระบบจัดการระบบบำบัดน้ำเสีย โรงพยาบาล ๕๐ พรรษา มหาวชิราลงกรณ (SPA)
 * EQUIPMENT-REF.JS - จัดการฐานข้อมูลรายชื่ออุปกรณ์อ้างอิงและเครื่องจักรของระบบ
 * ค้นหา & ปฏิบัติการข้อมูล, เพิ่ม, ลบ, แก้ไข, ดูสเปก, นำเข้า Excel/CSV, ดาวน์โหลดแม่แบบ
 * ============================================================================
 */

class EquipmentRefModule {
    constructor() {
        this.items = [];
        this.filteredItems = [];
        this.editingId = null;
        this.viewingId = null;
        this._detailAttachments = [];
        this.sortField = 'equipment_name';
        this.sortDir = 'asc';
        this.currentPage = 1;
        this.pageSize = 10;
        this.sortOrder = 'name_asc';
        this.eventsBound = false;
        this.isSaving = false;
        this.filters = {
            search: '',
            building: 'all',
            category: 'all',
            status: 'all',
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

    _isReadyStatus(status) {
        const s = String(status || '').trim().toLowerCase();
        return s === 'พร้อมใช้งาน' || s === 'กำลังใช้งาน' || s === 'ปกติ' || s === 'active' || s === 'ready';
    }

    _isMaintStatus(status) {
        const s = String(status || '').trim().toLowerCase();
        return s.includes('ซ่อม') || s.includes('บำรุง') || s === 'maintenance';
    }

    _refreshDependentModules() {
        if (window.MachineryModule && typeof window.MachineryModule.loadData === 'function') {
            window.MachineryModule.loadData();
        }
        if (window.MaintenanceModule && typeof window.MaintenanceModule.loadData === 'function') {
            window.MaintenanceModule.loadData();
        }
        if (window.DashboardModule && typeof window.DashboardModule.render === 'function') {
            window.DashboardModule.render();
        }
    }

    async init() {
        this.bindEvents();
        await this.loadData();
    }

    bindEvents() {
        if (this.eventsBound) return;
        this.eventsBound = true;

        const btnAdd = document.getElementById('btn-add-equipment-ref');
        if (btnAdd) btnAdd.addEventListener('click', () => this.openAddModal());

        const btnAutoGen = document.getElementById('btn-eq-auto-gen');
        if (btnAutoGen) btnAutoGen.addEventListener('click', () => this.seedDefaultEquipment());

        if (window.App && window.App.bindTableSorting) {
            window.App.bindTableSorting('table-equipment-body', this, 'equipment_name', 'asc');
        }

        const sortOrderEl = document.getElementById('filter-eq-sort-order');
        if (sortOrderEl) {
            sortOrderEl.addEventListener('change', (e) => {
                this.sortOrder = e.target.value;
                if (this.sortOrder === 'name_asc') {
                    this.sortField = 'equipment_name';
                    this.sortDir = 'asc';
                } else if (this.sortOrder === 'name_desc') {
                    this.sortField = 'equipment_name';
                    this.sortDir = 'desc';
                } else if (this.sortOrder === 'date_desc') {
                    this.sortField = 'created_at';
                    this.sortDir = 'desc';
                } else if (this.sortOrder === 'date_asc') {
                    this.sortField = 'created_at';
                    this.sortDir = 'asc';
                } else if (this.sortOrder === 'id_asc') {
                    this.sortField = 'id';
                    this.sortDir = 'asc';
                } else if (this.sortOrder === 'id_desc') {
                    this.sortField = 'id';
                    this.sortDir = 'desc';
                }
                this.currentPage = 1;
                this.applyFilters();
            });
        }

        const pageSizeEl = document.getElementById('filter-eq-page-size');
        if (pageSizeEl) {
            this.pageSize = pageSizeEl.value === 'all' ? 'all' : (parseInt(pageSizeEl.value, 10) || 10);
            pageSizeEl.addEventListener('change', (e) => {
                this.pageSize = e.target.value === 'all' ? 'all' : (parseInt(e.target.value, 10) || 10);
                this.currentPage = 1;
                this.applyFilters();
            });
        }

        const btnSqlSchema = document.getElementById('btn-eq-sql-schema');
        if (btnSqlSchema) btnSqlSchema.addEventListener('click', () => this.showSqlSchemaModal());

        const btnSyncCloud = document.getElementById('btn-eq-sync-cloud');
        if (btnSyncCloud) btnSyncCloud.addEventListener('click', () => this.syncSpecsToCloud());

        const btnPrintCard = document.getElementById('btn-print-equipment-card');
        if (btnPrintCard) btnPrintCard.addEventListener('click', () => this.printEquipmentCard());

        const btnResetFilter = document.getElementById('btn-eq-reset-filter');
        if (btnResetFilter) btnResetFilter.addEventListener('click', () => this.resetFilters());

        // Quick Pills
        const pillAll = document.getElementById('pill-eq-all');
        if (pillAll) pillAll.addEventListener('click', () => this.resetFilters());

        const pillYear = document.getElementById('pill-eq-this-year');
        if (pillYear) pillYear.addEventListener('click', () => this.filterByCurrentYear());

        const pillMonth = document.getElementById('pill-eq-this-month');
        if (pillMonth) pillMonth.addEventListener('click', () => this.filterByCurrentMonth());

        const pillToday = document.getElementById('pill-eq-today');
        if (pillToday) pillToday.addEventListener('click', () => this.filterByToday());

        const pillPump = document.getElementById('pill-eq-pump');
        if (pillPump) pillPump.addEventListener('click', () => this.filterByCategory('ระบบสูบน้ำ', 'pill-eq-pump'));

        const pillAerator = document.getElementById('pill-eq-aerator');
        if (pillAerator) pillAerator.addEventListener('click', () => this.filterByCategory('ระบบเติมอากาศ', 'pill-eq-aerator'));

        // ตัวกรองทั้งหมด
        const inputSearch = document.getElementById('filter-eq-search') || document.getElementById('search-equipment-ref');
        if (inputSearch) inputSearch.addEventListener('input', (e) => {
            this.filters.search = e.target.value;
            this.currentPage = 1;
            this.applyFilters();
        });

        const selectBuilding = document.getElementById('filter-eq-building');
        if (selectBuilding) selectBuilding.addEventListener('change', (e) => {
            this.filters.building = e.target.value;
            this.currentPage = 1;
            this.applyFilters();
        });

        const selectCategory = document.getElementById('filter-eq-category');
        if (selectCategory) selectCategory.addEventListener('change', (e) => {
            this.filters.category = e.target.value;
            this.currentPage = 1;
            this.applyFilters();
        });

        const selectStatus = document.getElementById('filter-eq-status');
        if (selectStatus) selectStatus.addEventListener('change', (e) => {
            this.filters.status = e.target.value;
            this.currentPage = 1;
            this.applyFilters();
        });

        const inputStartDate = document.getElementById('filter-eq-start-date');
        if (inputStartDate) inputStartDate.addEventListener('change', (e) => {
            this.filters.startDate = e.target.value;
            this.currentPage = 1;
            this.applyFilters();
        });

        const inputEndDate = document.getElementById('filter-eq-end-date');
        if (inputEndDate) inputEndDate.addEventListener('change', (e) => {
            this.filters.endDate = e.target.value;
            this.currentPage = 1;
            this.applyFilters();
        });

        const selectYear = document.getElementById('filter-eq-year');
        if (selectYear) {
            this.filters.year = selectYear.value || 'all';
            selectYear.addEventListener('change', (e) => {
                this.filters.year = e.target.value;
                this.currentPage = 1;
                this.applyFilters();
            });
        }

        const selectMonth = document.getElementById('filter-eq-month');
        if (selectMonth) {
            this.filters.month = selectMonth.value || 'all';
            selectMonth.addEventListener('change', (e) => {
                this.filters.month = e.target.value;
                this.currentPage = 1;
                this.applyFilters();
            });
        }

        // Universal Dropzone สำหรับรูปภาพเนมเพลท / คู่มือ PDF
        if (window.AttachmentManager && typeof window.AttachmentManager.bindUniversalDropzone === 'function') {
            window.AttachmentManager.bindUniversalDropzone('eq', { inputId: 'eq-form-image', label: 'รูปภาพ/เอกสารอุปกรณ์' });
        }

        // ฟอร์มบันทึก
        const form = document.getElementById('form-equipment-ref');
        if (form) {
            form.addEventListener('submit', (e) => {
                e.preventDefault();
                this.saveData();
            });
        }
    }

    setActivePill(activeId) {
        const pillIds = ['pill-eq-all', 'pill-eq-this-year', 'pill-eq-this-month', 'pill-eq-today', 'pill-eq-pump', 'pill-eq-aerator'];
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

    filterByCategory(categoryName, pillId) {
        this._setSelectValueSafe('filter-eq-category', categoryName, 'all');
        this.filters.category = categoryName;
        this.currentPage = 1;
        this.setActivePill(pillId);
        this.applyFilters();
    }

    filterByCurrentYear() {
        const currentYearBE = String(new Date().getFullYear() + 543);
        this.filters.startDate = '';
        this.filters.endDate = '';
        this.filters.month = 'all';
        this.filters.year = currentYearBE;
        const startEl = document.getElementById('filter-eq-start-date');
        const endEl = document.getElementById('filter-eq-end-date');
        const monthEl = document.getElementById('filter-eq-month');
        if (startEl) startEl.value = '';
        if (endEl) endEl.value = '';
        if (monthEl) monthEl.value = 'all';
        this._setSelectValueSafe('filter-eq-year', currentYearBE, 'all');
        this.currentPage = 1;
        this.setActivePill('pill-eq-this-year');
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
        const startEl = document.getElementById('filter-eq-start-date');
        const endEl = document.getElementById('filter-eq-end-date');
        const monthEl = document.getElementById('filter-eq-month');
        if (startEl) startEl.value = '';
        if (endEl) endEl.value = '';
        this._setSelectValueSafe('filter-eq-year', currentYearBE, 'all');
        if (monthEl) monthEl.value = currentMonth;
        this.currentPage = 1;
        this.setActivePill('pill-eq-this-month');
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
        const startEl = document.getElementById('filter-eq-start-date');
        const endEl = document.getElementById('filter-eq-end-date');
        const yearEl = document.getElementById('filter-eq-year');
        const monthEl = document.getElementById('filter-eq-month');
        if (startEl) startEl.value = todayIso;
        if (endEl) endEl.value = todayIso;
        if (yearEl) yearEl.value = 'all';
        if (monthEl) monthEl.value = 'all';
        this.currentPage = 1;
        this.setActivePill('pill-eq-today');
        this.applyFilters();
    }

    async loadData() {
        // Cache-first render เพื่อแสดงผลทันที 0ms ระหว่างรอข้อมูลสดจาก Supabase
        if ((!this.items || this.items.length === 0) && window.DataStore && typeof window.DataStore.getLocalDatabase === 'function') {
            const cached = window.DataStore.getLocalDatabase()?.equipment_ref || [];
            if (cached.length > 0) {
                this.items = cached;
                this.applyFilters();
            }
        }

        let list = await window.DataStore.getAll('equipment_ref', { orderBy: 'equipment_name', ascending: true });
        list = Array.isArray(list) ? list : [];

        // Auto-enrich empty or null specs from reference dictionary if available
        if (typeof SAMPLE_DATABASE !== 'undefined' && Array.isArray(SAMPLE_DATABASE.equipment_ref)) {
            const refMap = new Map();
            SAMPLE_DATABASE.equipment_ref.forEach(ref => {
                if (ref && ref.equipment_name) {
                    refMap.set(ref.equipment_name.trim(), ref);
                }
            });

            list = list.map(item => {
                if (!item || !item.equipment_name) return item;
                const ref = refMap.get(item.equipment_name.trim());
                return {
                    ...item,
                    brand: item.brand || (ref && ref.brand) || null,
                    model: item.model || (ref && ref.model) || null,
                    asset_number: item.asset_number || item.equipment_code || (ref && ref.asset_number) || null,
                    equipment_type: item.equipment_type || (ref && ref.equipment_type) || null,
                    category: item.category || (ref && ref.category) || 'อุปกรณ์หลัก',
                    capacity: item.capacity || item.specs || (ref && ref.capacity) || null,
                    lifespan: item.lifespan || (ref && ref.lifespan) || null,
                    installation_location: item.installation_location || item.location || (ref && ref.installation_location) || null,
                    usage_instructions: item.usage_instructions || (ref && ref.usage_instructions) || null,
                    maintenance_history: item.maintenance_history || (ref && ref.maintenance_history) || null,
                    status: item.status || (ref && ref.status) || 'พร้อมใช้งาน'
                };
            });
        } else {
            list = list.map(item => ({
                ...item,
                asset_number: item.asset_number || item.equipment_code || null,
                capacity: item.capacity || item.specs || null,
                installation_location: item.installation_location || item.location || null,
                category: item.category || 'อุปกรณ์หลัก',
                status: item.status || 'พร้อมใช้งาน'
            }));
        }

        // เติมหมวดหมู่ที่พบในฐานข้อมูลลง dropdown กรองหากยังไม่มี
        const catSelect = document.getElementById('filter-eq-category');
        if (catSelect) {
            const existingVals = new Set(Array.from(catSelect.options).map(o => o.value));
            list.forEach(item => {
                const c = (item.category || '').trim();
                if (c && !existingVals.has(c)) {
                    const opt = document.createElement('option');
                    opt.value = c;
                    opt.textContent = c;
                    catSelect.appendChild(opt);
                    existingVals.add(c);
                }
            });
        }

        this.items = list;
        this.applyFilters();
    }

    applyFilters() {
        const hasDateFilter = Boolean(
            this.filters.startDate ||
            this.filters.endDate ||
            (this.filters.year && this.filters.year !== 'all') ||
            (this.filters.month && this.filters.month !== 'all')
        );

        this.filteredItems = this.items.filter(item => {
            if (this.filters.search) {
                const q = this.filters.search.toLowerCase();
                const hay = [
                    item.equipment_name, item.brand, item.model, item.asset_number,
                    item.equipment_code, item.equipment_type, item.category,
                    item.installation_location, item.location, item.capacity, item.specs, item.status
                ].map(v => String(v || '').toLowerCase()).join(' ');
                if (!hay.includes(q)) return false;
            }

            if (this.filters.building && this.filters.building !== 'all') {
                const b = this.filters.building.toLowerCase();
                const loc = [item.installation_location, item.location, item.category, item.equipment_name]
                    .map(v => String(v || '').toLowerCase()).join(' ');
                if (!loc.includes(b)) return false;
            }

            if (this.filters.category && this.filters.category !== 'all') {
                const c = String(item.category || '').trim().toLowerCase();
                const target = this.filters.category.trim().toLowerCase();
                if (c !== target && !c.includes(target)) return false;
            }

            if (this.filters.status && this.filters.status !== 'all') {
                if (String(item.status || '').trim() !== this.filters.status) return false;
            }

            if (hasDateFilter) {
                const dateVal = item.created_at || item.updated_at || item.recorded_at;
                if (!dateVal) return false;
                if (window.App && window.App.matchDateFilter) {
                    if (!window.App.matchDateFilter(dateVal, this.filters)) return false;
                }
            }

            return true;
        });

        if (window.App && window.App.sortData) {
            this.filteredItems = window.App.sortData(this.filteredItems, this.sortField, this.sortDir);
            window.App.updateTableSortUI('table-equipment-body', this.sortField, this.sortDir);
        }

        const totalBadge = document.getElementById('eq-total-count-badge');
        if (totalBadge) totalBadge.textContent = this.filteredItems.length;

        this.renderTable(this.filteredItems);
    }

    resetFilters() {
        this.filters = {
            search: '',
            building: 'all',
            category: 'all',
            status: 'all',
            startDate: '',
            endDate: '',
            year: 'all',
            month: 'all'
        };
        const ids = [
            'filter-eq-search', 'search-equipment-ref', 'filter-eq-building',
            'filter-eq-category', 'filter-eq-status', 'filter-eq-start-date',
            'filter-eq-end-date', 'filter-eq-year', 'filter-eq-month'
        ];
        ids.forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = el.tagName === 'SELECT' ? 'all' : '';
        });
        this.currentPage = 1;
        this.setActivePill('pill-eq-all');
        this.applyFilters();
    }

    openAddModal() {
        this.editingId = null;
        const form = document.getElementById('form-equipment-ref');
        const title = document.getElementById('modal-equipment-title');
        if (!form) return;

        form.reset();
        if (title) title.innerHTML = '<i class="fa-solid fa-plus-circle text-amber-400"></i> เพิ่มอุปกรณ์อ้างอิงและเครื่องจักรใหม่';

        this._setSelectValueSafe('eq-form-category', 'ระบบสูบน้ำ', 'ระบบสูบน้ำ');
        this._setSelectValueSafe('eq-form-status', 'พร้อมใช้งาน', 'พร้อมใช้งาน');

        if (window.AttachmentManager && typeof window.AttachmentManager.resetDropzone === 'function') {
            window.AttachmentManager.resetDropzone('eq', true, false);
        }

        window.App.openModal('modal-equipment-ref');
    }

    openEditModal(id) {
        const item = this.items.find(x => String(x.id) === String(id));
        if (!item) return;

        this.editingId = item.id;
        const title = document.getElementById('modal-equipment-title');
        if (title) title.innerHTML = `<i class="fa-solid fa-pen-to-square text-amber-400"></i> แก้ไขข้อมูลอุปกรณ์: <span class="text-white">${this._esc(item.equipment_name)}</span>`;

        const setVal = (elemId, val) => {
            const el = document.getElementById(elemId);
            if (el) el.value = val !== undefined && val !== null ? val : '';
        };

        setVal('eq-form-name', item.equipment_name || '');
        setVal('eq-form-brand', item.brand || '');
        setVal('eq-form-model', item.model || '');
        setVal('eq-form-asset-no', item.asset_number || item.equipment_code || '');
        setVal('eq-form-type', item.equipment_type || '');
        setVal('eq-form-capacity', item.capacity || item.specs || '');
        setVal('eq-form-lifespan', item.lifespan || '');
        setVal('eq-form-location', item.installation_location || item.location || '');
        setVal('eq-form-instructions', item.usage_instructions || '');
        setVal('eq-form-maintenance', item.maintenance_history || '');

        this._setSelectValueSafe('eq-form-category', item.category, 'ระบบสูบน้ำ');
        this._setSelectValueSafe('eq-form-status', item.status, 'พร้อมใช้งาน');

        const rawFile = item.image_url || item.manual_url || item.file_url || '';
        if (window.AttachmentManager && typeof window.AttachmentManager.setDropzoneValue === 'function') {
            if (rawFile) {
                window.AttachmentManager.setDropzoneValue('eq', rawFile, item.equipment_name || 'ไฟล์อุปกรณ์', false);
            } else {
                window.AttachmentManager.resetDropzone('eq', true, false);
            }
        } else {
            setVal('eq-form-image', rawFile);
        }

        window.App.openModal('modal-equipment-ref');
    }

    openDetailAttachment(idx) {
        const att = this._detailAttachments && this._detailAttachments[idx];
        if (!att) return;
        if (window.AttachmentManager && typeof window.AttachmentManager.openMediaViewer === 'function') {
            window.AttachmentManager.openMediaViewer(att);
        } else if (att.data) {
            window.open(att.data, '_blank');
        }
    }

    viewDetails(id) {
        const item = this.items.find(x => String(x.id) === String(id));
        if (!item) return;

        this.viewingId = item.id;
        const attachments = window.AttachmentManager
            ? window.AttachmentManager.normalizeAttachments(item.image_url || item.manual_url || item.file_url)
            : [];
        this._detailAttachments = attachments;

        const isReady = this._isReadyStatus(item.status);
        const isMaint = this._isMaintStatus(item.status);
        const badgeClass = isReady ? 'badge-success' : isMaint ? 'badge-warning' : 'badge-danger';

        const htmlContent = `
            <div class="text-left space-y-3 text-xs text-slate-200 max-h-[68vh] overflow-y-auto pr-1">
                <div class="p-3.5 bg-slate-950/80 rounded-xl border border-slate-800 flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <div class="text-base font-bold text-white flex items-center gap-2">
                            <i class="fa-solid fa-cube text-cyan-400"></i>
                            ${this._esc(item.equipment_name || '-')}
                        </div>
                        <div class="text-slate-400 text-xs mt-0.5 flex flex-wrap items-center gap-2">
                            <span>หมวดหมู่: <strong class="text-cyan-300">${this._esc(item.category || '-')}</strong></span>
                            <span>•</span>
                            <span>เลขครุภัณฑ์: <strong class="text-amber-300 font-mono">${this._esc(item.asset_number || item.equipment_code || '-')}</strong></span>
                        </div>
                    </div>
                    <div>
                        <span class="badge ${badgeClass} text-xs py-1.5 px-3">
                            <i class="fa-solid ${isReady ? 'fa-circle-check' : 'fa-triangle-exclamation'} mr-1"></i>
                            ${this._esc(item.status || 'พร้อมใช้งาน')}
                        </span>
                    </div>
                </div>

                <div class="grid grid-cols-2 md:grid-cols-4 gap-2">
                    <div class="p-2.5 bg-slate-900/90 rounded-lg border border-slate-800">
                        <span class="text-[11px] text-slate-400 block mb-0.5"><i class="fa-solid fa-tag text-purple-400 mr-1"></i> ยี่ห้อ:</span>
                        <span class="font-bold text-white text-xs">${this._esc(item.brand || '-')}</span>
                    </div>
                    <div class="p-2.5 bg-slate-900/90 rounded-lg border border-slate-800">
                        <span class="text-[11px] text-slate-400 block mb-0.5"><i class="fa-solid fa-barcode text-blue-400 mr-1"></i> รุ่น:</span>
                        <span class="font-bold text-white text-xs font-mono">${this._esc(item.model || '-')}</span>
                    </div>
                    <div class="p-2.5 bg-slate-900/90 rounded-lg border border-slate-800">
                        <span class="text-[11px] text-slate-400 block mb-0.5"><i class="fa-solid fa-shapes text-emerald-400 mr-1"></i> ชนิดอุปกรณ์:</span>
                        <span class="font-medium text-slate-200 text-xs">${this._esc(item.equipment_type || '-')}</span>
                    </div>
                    <div class="p-2.5 bg-slate-900/90 rounded-lg border border-slate-800">
                        <span class="text-[11px] text-slate-400 block mb-0.5"><i class="fa-solid fa-hourglass-half text-amber-400 mr-1"></i> อายุการใช้งาน:</span>
                        <span class="font-bold text-amber-300 text-xs">${this._esc(item.lifespan || '-')}</span>
                    </div>
                </div>

                <div class="p-3 bg-slate-900/90 rounded-xl border border-cyan-900/50">
                    <strong class="text-cyan-400 flex items-center gap-1.5 font-bold mb-1">
                        <i class="fa-solid fa-microchip text-cyan-400"></i> ขนาด / พิกัดสเปกทางวิศวกรรม:
                    </strong>
                    <div class="text-slate-300 whitespace-pre-line leading-relaxed pl-1">${this._esc(item.capacity || item.specs || 'ไม่ได้ระบุสเปก')}</div>
                </div>

                <div class="p-3 bg-slate-900/90 rounded-xl border border-slate-800">
                    <strong class="text-purple-400 flex items-center gap-1.5 font-bold mb-1">
                        <i class="fa-solid fa-location-dot text-purple-400"></i> สถานที่ / จุดติดตั้งอุปกรณ์:
                    </strong>
                    <div class="text-slate-300 whitespace-pre-line leading-relaxed pl-1">${this._esc(item.installation_location || item.location || 'ไม่ได้ระบุสถานที่')}</div>
                </div>

                <div class="p-3 bg-slate-900/90 rounded-xl border border-amber-900/50">
                    <strong class="text-amber-400 flex items-center gap-1.5 font-bold mb-1">
                        <i class="fa-solid fa-book-open text-amber-400"></i> วิธีการใช้งาน &amp; ข้อควรระวัง:
                    </strong>
                    <div class="text-slate-300 whitespace-pre-line leading-relaxed pl-1">${this._esc(item.usage_instructions || 'ไม่ได้ระบุคำแนะนำ')}</div>
                </div>

                <div class="p-3 bg-slate-900/90 rounded-xl border border-emerald-900/50">
                    <strong class="text-emerald-400 flex items-center gap-1.5 font-bold mb-1">
                        <i class="fa-solid fa-screwdriver-wrench text-emerald-400"></i> ประวัติการซ่อมบำรุง / รอบ PM:
                    </strong>
                    <div class="text-slate-300 whitespace-pre-line leading-relaxed pl-1">${this._esc(item.maintenance_history || 'ไม่มีประวัติการซ่อมบำรุง')}</div>
                </div>

                ${attachments.length > 0 ? `
                    <div class="p-3 bg-slate-900/90 rounded-xl border border-purple-900/50 space-y-2">
                        <div class="flex items-center justify-between">
                            <strong class="text-purple-400 flex items-center gap-1.5 font-bold">
                                <i class="fa-solid fa-paperclip text-purple-400"></i> รูปถ่าย / เอกสารคู่มือแนบ (${attachments.length} รายการ):
                            </strong>
                            <span class="text-[11px] text-slate-400">คลิกเพื่อเปิดดู</span>
                        </div>
                        <div class="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
                            ${attachments.map((att, idx) => {
                                const isImg = att.type === 'image';
                                if (isImg) {
                                    return `
                                        <div class="rounded-xl overflow-hidden border border-slate-700 bg-slate-950 cursor-pointer hover:border-purple-500 transition-all shadow-md group" onclick="window.EquipmentRefModule.openDetailAttachment(${idx})">
                                            <img src="${this._esc(att.data)}" alt="${this._esc(att.name || 'รูปอุปกรณ์')}" class="w-full h-24 object-cover group-hover:scale-105 transition-transform" />
                                        </div>
                                    `;
                                }
                                return `
                                    <div class="p-2.5 rounded-xl bg-slate-950 border border-slate-700 flex flex-col justify-between cursor-pointer hover:border-purple-400 transition-all" onclick="window.EquipmentRefModule.openDetailAttachment(${idx})">
                                        <div class="flex items-center gap-2">
                                            <i class="fa-solid ${att.type === 'pdf' ? 'fa-file-pdf text-rose-400' : 'fa-file-lines text-cyan-400'} text-xl"></i>
                                            <span class="text-[11px] font-bold text-white truncate">${this._esc(att.name || 'เอกสารแนบ')}</span>
                                        </div>
                                        <span class="text-[10px] text-purple-300 mt-2 block font-mono font-bold">เปิดดู / ดาวน์โหลด</span>
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    </div>
                ` : ''}
            </div>
        `;

        Swal.fire({
            title: `<div class="text-base font-bold text-white"><i class="fa-solid fa-gears text-purple-400"></i> บัตรข้อมูลอุปกรณ์ &amp; เครื่องจักร</div>`,
            html: htmlContent,
            width: '780px',
            showCancelButton: true,
            confirmButtonText: '<i class="fa-solid fa-print"></i> พิมพ์บัตรอุปกรณ์',
            cancelButtonText: 'ปิดหน้าต่าง',
            confirmButtonColor: '#3b82f6',
            cancelButtonColor: '#334155'
        }).then(result => {
            if (result.isConfirmed) {
                this.printEquipmentCard();
            }
        });
    }

    printEquipmentCard() {
        if (!this.viewingId) return;
        const item = this.items.find(x => String(x.id) === String(this.viewingId));
        if (!item) return;

        const printWindow = window.open('', '_blank');
        if (!printWindow) {
            Swal.fire({ icon: 'warning', title: 'เบราว์เซอร์บล็อกหน้าต่างพิมพ์', text: 'กรุณาอนุญาต Pop-up เพื่อพิมพ์บัตรอุปกรณ์' });
            return;
        }
        const safeText = (v) => this._esc(v || '-').replace(/\n/g, '<br/>');
        printWindow.document.write(`
            <html>
                <head>
                    <title>บัตรประวัติอุปกรณ์ - ${this._esc(item.equipment_name)}</title>
                    <style>
                        body { font-family: 'Sarabun', Tahoma, sans-serif; padding: 24px; color: #1e293b; line-height: 1.6; }
                        h2 { color: #0f172a; margin-bottom: 4px; border-bottom: 2px solid #0284c7; padding-bottom: 8px; }
                        .subtitle { color: #64748b; font-size: 14px; margin-bottom: 20px; }
                        .info-table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
                        .info-table th, .info-table td { border: 1px solid #cbd5e1; padding: 8px 12px; font-size: 13px; text-align: left; vertical-align: top; }
                        .info-table th { background: #f1f5f9; width: 25%; font-weight: bold; color: #334155; }
                        .footer-sign { margin-top: 40px; display: flex; justify-content: space-between; }
                    </style>
                <\u002fhead>
                <body>
                    <h2>บัตรประวัติและรายละเอียดเครื่องจักร / อุปกรณ์ (Equipment Card)</h2>
                    <div class="subtitle">ระบบบำบัดน้ำเสีย โรงพยาบาล ๕๐ พรรษา มหาวชิราลงกรณ (GREEN Hospital)</div>
                    <table class="info-table">
                        <tr>
                            <th>ชื่ออุปกรณ์ / เครื่องจักร</th>
                            <td><strong>${this._esc(item.equipment_name)}</strong></td>
                            <th>สถานะการทำงาน</th>
                            <td><strong>${this._esc(item.status || '-')}</strong></td>
                        </tr>
                        <tr>
                            <th>หมวดหมู่ระบบ</th>
                            <td>${this._esc(item.category || '-')}</td>
                            <th>ชนิดอุปกรณ์</th>
                            <td>${this._esc(item.equipment_type || '-')}</td>
                        </tr>
                        <tr>
                            <th>ยี่ห้อ (Brand)</th>
                            <td>${this._esc(item.brand || '-')}</td>
                            <th>รุ่น (Model)</th>
                            <td>${this._esc(item.model || '-')}</td>
                        </tr>
                        <tr>
                            <th>เลขครุภัณฑ์</th>
                            <td>${this._esc(item.asset_number || item.equipment_code || '-')}</td>
                            <th>อายุการใช้งาน</th>
                            <td>${this._esc(item.lifespan || '-')}</td>
                        </tr>
                        <tr>
                            <th>ขนาด / พิกัดสเปก</th>
                            <td colspan="3">${safeText(item.capacity || item.specs)}</td>
                        </tr>
                        <tr>
                            <th>สถานที่ / จุดติดตั้ง</th>
                            <td colspan="3">${safeText(item.installation_location || item.location)}</td>
                        </tr>
                        <tr>
                            <th>วิธีการใช้งาน / คำแนะนำ</th>
                            <td colspan="3">${safeText(item.usage_instructions)}</td>
                        </tr>
                        <tr>
                            <th>ประวัติการซ่อมบำรุง</th>
                            <td colspan="3">${safeText(item.maintenance_history)}</td>
                        </tr>
                    </table>
                    <div class="footer-sign">
                        <div>ผู้จัดทำ / เจ้าหน้าที่: ....................................................</div>
                        <div>ผู้ตรวจสอบ / หัวหน้างาน: ....................................................</div>
                    </div>
                <\u002fbody>
            <\u002fhtml>
        `);
        printWindow.document.close();
        printWindow.focus();
        setTimeout(() => { printWindow.print(); }, 400);
    }

    showSqlSchemaModal() {
        const sqlScript = `-- สคริปต์ SQL สำหรับอัปเกรดตาราง equipment_ref ใน Supabase Cloud
ALTER TABLE IF EXISTS equipment_ref
  ADD COLUMN IF NOT EXISTS brand VARCHAR(255) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS model VARCHAR(255) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS asset_number VARCHAR(255) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS equipment_type VARCHAR(255) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS capacity TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS lifespan VARCHAR(100) DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS usage_instructions TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS installation_location TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS maintenance_history TEXT DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS image_url TEXT DEFAULT NULL;`;

        Swal.fire({
            title: '<div class="text-base font-bold text-white flex items-center justify-center gap-2"><i class="fa-solid fa-database text-purple-400"></i> สคริปต์ SQL Supabase Migration</div>',
            html: `
                <div class="text-left space-y-2.5 p-2 bg-slate-900 rounded-xl border border-slate-800 text-xs">
                    <p class="text-slate-300">คัดลอกคำสั่ง SQL นี้ไปวางใน <strong>Supabase &rarr; SQL Editor</strong> เพื่อเพิ่มคอลัมน์ได้ทันที:</p>
                    <textarea id="swal-sql-content" class="w-full font-mono text-[11px] p-2.5 bg-slate-950 text-emerald-400 border border-slate-800 rounded-lg" rows="10" readonly>${sqlScript}</textarea>
                </div>
            `,
            width: '680px',
            showCancelButton: true,
            confirmButtonText: '<i class="fa-solid fa-copy"></i> คัดลอกคำสั่ง SQL',
            cancelButtonText: 'ปิดหน้าต่าง',
            confirmButtonColor: '#3b82f6',
            preConfirm: () => {
                const copyText = document.getElementById('swal-sql-content');
                if (copyText && navigator.clipboard) {
                    navigator.clipboard.writeText(copyText.value);
                    Swal.fire({ icon: 'success', title: 'คัดลอกคำสั่ง SQL เรียบร้อยแล้ว!', timer: 1200, showConfirmButton: false });
                }
            }
        });
    }

    async seedDefaultEquipment() {
        return this.syncSpecsToCloud();
    }

    async syncSpecsToCloud() {
        const result = await Swal.fire({
            title: 'ซิงค์ครุภัณฑ์เริ่มต้น & สเปกมาตรฐาน?',
            html: '<p class="text-xs text-slate-300">ระบบจะเพิ่ม/อัปเดตข้อมูลสเปกมาตรฐาน (ยี่ห้อ, รุ่น, เลขครุภัณฑ์, พิกัด, สถานที่ติดตั้ง, วิธีใช้งาน) เข้าสู่ฐานข้อมูล Supabase Cloud และ LocalStore โดยอัตโนมัติ</p>',
            icon: 'question',
            showCancelButton: true,
            confirmButtonColor: '#059669',
            cancelButtonColor: '#334155',
            confirmButtonText: '<i class="fa-solid fa-cloud-arrow-up"></i> ยืนยันซิงค์ข้อมูลสเปก',
            cancelButtonText: 'ยกเลิก'
        });

        if (!result.isConfirmed) return;

        Swal.fire({
            title: 'กำลังซิงค์ข้อมูลสเปกเข้าสู่ฐานข้อมูล...',
            allowOutsideClick: false,
            didOpen: () => Swal.showLoading()
        });

        try {
            if (typeof SAMPLE_DATABASE === 'undefined' || !Array.isArray(SAMPLE_DATABASE.equipment_ref)) {
                throw new Error('ไม่พบฐานข้อมูลแม่แบบสเปกอุปกรณ์');
            }

            const currentDbItems = await window.DataStore.getAll('equipment_ref');
            const nameToItemMap = new Map();
            (currentDbItems || []).forEach(item => {
                if (item && item.equipment_name) {
                    nameToItemMap.set(item.equipment_name.trim().toLowerCase(), item);
                }
            });

            let updatedCount = 0;
            let insertedCount = 0;

            for (const ref of SAMPLE_DATABASE.equipment_ref) {
                if (!ref || !ref.equipment_name) continue;
                const cleanName = ref.equipment_name.trim().toLowerCase();
                const existing = nameToItemMap.get(cleanName);

                const payload = {
                    equipment_name: ref.equipment_name.trim(),
                    category: ref.category || 'อุปกรณ์หลัก',
                    brand: ref.brand || null,
                    model: ref.model || null,
                    asset_number: ref.asset_number || null,
                    equipment_type: ref.equipment_type || null,
                    capacity: ref.capacity || null,
                    lifespan: ref.lifespan || null,
                    installation_location: ref.installation_location || null,
                    usage_instructions: ref.usage_instructions || null,
                    maintenance_history: ref.maintenance_history || null,
                    status: ref.status || 'พร้อมใช้งาน'
                };

                if (existing && existing.id) {
                    await window.DataStore.update('equipment_ref', existing.id, payload);
                    updatedCount++;
                } else {
                    await window.DataStore.insert('equipment_ref', payload);
                    insertedCount++;
                }
            }

            await this.loadData();
            this._refreshDependentModules();

            Swal.fire({
                icon: 'success',
                title: 'ซิงค์ข้อมูลสเปกสำเร็จ!',
                html: `
                    <div class="text-xs text-slate-300 space-y-1">
                        <p class="text-emerald-400 font-bold"><i class="fa-solid fa-circle-check"></i> บันทึกข้อมูลสเปกเรียบร้อยแล้ว</p>
                        <p>อัปเดตสเปกเดิม: <strong>${updatedCount}</strong> รายการ</p>
                        <p>เพิ่มอุปกรณ์ใหม่: <strong>${insertedCount}</strong> รายการ</p>
                    </div>
                `,
                timer: 2500,
                showConfirmButton: true,
                confirmButtonColor: '#3b82f6'
            });
        } catch (err) {
            Swal.fire({
                icon: 'error',
                title: 'เกิดข้อผิดพลาดในการซิงค์ข้อมูล',
                text: err.message
            });
        }
    }

    async saveData() {
        if (this.isSaving) return;
        const form = document.getElementById('form-equipment-ref');
        if (!form || !form.checkValidity()) {
            if (form) form.reportValidity();
            return;
        }

        this.isSaving = true;
        try {
            const getVal = (id) => {
                const el = document.getElementById(id);
                return el ? el.value.trim() : '';
            };

            const eqAttachVal = (window.AttachmentManager && typeof window.AttachmentManager.getDropzoneValue === 'function')
                ? (window.AttachmentManager.getDropzoneValue('eq') || null)
                : (getVal('eq-form-image') || null);

            const payload = {
                equipment_name: getVal('eq-form-name'),
                category: getVal('eq-form-category') || 'อุปกรณ์หลัก',
                brand: getVal('eq-form-brand') || null,
                model: getVal('eq-form-model') || null,
                asset_number: getVal('eq-form-asset-no') || null,
                equipment_type: getVal('eq-form-type') || null,
                capacity: getVal('eq-form-capacity') || null,
                lifespan: getVal('eq-form-lifespan') || null,
                installation_location: getVal('eq-form-location') || null,
                usage_instructions: getVal('eq-form-instructions') || null,
                maintenance_history: getVal('eq-form-maintenance') || null,
                status: getVal('eq-form-status') || 'พร้อมใช้งาน',
                image_url: eqAttachVal
            };

            Swal.fire({ title: 'กำลังบันทึกข้อมูล...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

            let res;
            if (this.editingId) {
                res = await window.DataStore.update('equipment_ref', this.editingId, payload);
                this.editingId = null;
            } else {
                res = await window.DataStore.insert('equipment_ref', payload);
            }

            window.App.closeModal('modal-equipment-ref');
            await this.loadData();
            this._refreshDependentModules();

            if (res && res.savedSupabase) {
                Swal.fire({
                    icon: 'success',
                    title: 'บันทึกสำเร็จ!',
                    html: '<span class="text-xs text-emerald-400 font-bold"><i class="fa-solid fa-cloud-arrow-up"></i> บันทึกลงฐานข้อมูล Supabase Cloud เรียบร้อย</span>',
                    timer: 1500,
                    showConfirmButton: false
                });
            } else if (res && res.savedLocal && res.error) {
                Swal.fire({
                    icon: 'warning',
                    title: 'บันทึกข้อมูลในเครื่องแล้ว',
                    text: `ไม่สามารถซิงค์ขึ้น Cloud ได้: ${res.error}`,
                    confirmButtonColor: '#3b82f6'
                });
            } else {
                Swal.fire({ icon: 'success', title: 'บันทึกข้อมูลสำเร็จ!', timer: 1500, showConfirmButton: false });
            }
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'เกิดข้อผิดพลาด', text: err.message });
        } finally {
            this.isSaving = false;
        }
    }

    async deleteItem(id) {
        const item = this.items.find(x => String(x.id) === String(id));
        const name = item ? item.equipment_name : 'อุปกรณ์นี้';

        const result = await Swal.fire({
            title: `ยืนยันการลบ ${name}?`,
            text: 'ต้องการลบอุปกรณ์นี้ออกจากฐานข้อมูลอ้างอิงหรือไม่?',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#ef4444',
            cancelButtonColor: '#334155',
            confirmButtonText: 'ลบรายการ',
            cancelButtonText: 'ยกเลิก'
        });

        if (result.isConfirmed) {
            await window.DataStore.delete('equipment_ref', id);
            Swal.fire({ icon: 'success', title: 'ลบสำเร็จ', timer: 1200, showConfirmButton: false });
            await this.loadData();
            this._refreshDependentModules();
        }
    }

    previewData() {
        if (!this.filteredItems || this.filteredItems.length === 0) {
            Swal.fire({ icon: 'info', title: 'ไม่มีข้อมูลสำหรับแสดงตัวอย่าง' });
            return;
        }

        const total = this.filteredItems.length;
        const sample = this.filteredItems.slice(0, 20);
        const previewHtml = `
            <div class="text-left max-h-[60vh] overflow-y-auto space-y-2 p-1 text-xs">
                <table class="w-full text-left text-slate-300 border-collapse">
                    <thead>
                        <tr class="border-b border-slate-700 text-slate-400 font-bold">
                            <th class="py-1.5 px-2">#</th>
                            <th class="py-1.5 px-2">ชื่ออุปกรณ์ / เครื่องจักร</th>
                            <th class="py-1.5 px-2">เลขครุภัณฑ์</th>
                            <th class="py-1.5 px-2">หมวดหมู่ระบบ</th>
                            <th class="py-1.5 px-2">ยี่ห้อ / รุ่น</th>
                            <th class="py-1.5 px-2">อายุใช้งาน</th>
                            <th class="py-1.5 px-2">สถานะ</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${sample.map((r, i) => `
                            <tr class="border-b border-slate-800 hover:bg-slate-800/50">
                                <td class="py-1.5 px-2 font-mono text-slate-400">${i + 1}</td>
                                <td class="py-1.5 px-2 font-bold text-white">${this._esc(r.equipment_name)}</td>
                                <td class="py-1.5 px-2 font-mono text-amber-300">${this._esc(r.asset_number || r.equipment_code || '-')}</td>
                                <td class="py-1.5 px-2 text-cyan-400 font-semibold">${this._esc(r.category || 'อุปกรณ์หลัก')}</td>
                                <td class="py-1.5 px-2 text-slate-300">${this._esc(r.brand || '-')} ${r.model ? `(${this._esc(r.model)})` : ''}</td>
                                <td class="py-1.5 px-2 text-slate-300">${this._esc(r.lifespan || '-')}</td>
                                <td class="py-1.5 px-2">${this._esc(r.status || '-')}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
                ${total > 20 ? `<div class="text-[11px] text-center text-slate-500 pt-1">แสดงตัวอย่าง 20 จากทั้งหมด ${total} รายการ</div>` : ''}
            </div>
        `;

        Swal.fire({
            title: `<div class="text-base font-bold text-white"><i class="fa-solid fa-eye text-purple-400"></i> ดูตัวอย่างข้อมูลอุปกรณ์ (${total} รายการ)</div>`,
            html: previewHtml,
            width: '900px',
            confirmButtonText: 'ปิดหน้าต่าง',
            confirmButtonColor: '#3b82f6'
        });
    }

    exportExcel() {
        if (!this.filteredItems || this.filteredItems.length === 0) {
            Swal.fire({ icon: 'info', title: 'ไม่มีข้อมูลสำหรับส่งออก Excel' });
            return;
        }

        const wsData = this.filteredItems.map((item, idx) => ({
            'ลำดับ': idx + 1,
            'ชื่ออุปกรณ์ / เครื่องจักร': item.equipment_name || '',
            'ยี่ห้อ': item.brand || '',
            'รุ่น': item.model || '',
            'เลขครุภัณฑ์': item.asset_number || item.equipment_code || '',
            'หมวดหมู่ระบบ': item.category || 'อุปกรณ์หลัก',
            'ชนิดอุปกรณ์': item.equipment_type || '',
            'ขนาด / พิกัดสเปก': item.capacity || item.specs || '',
            'อายุการใช้งาน': item.lifespan || '',
            'สถานที่ / จุดติดตั้งอุปกรณ์': item.installation_location || item.location || '',
            'วิธีการใช้งาน': item.usage_instructions || '',
            'ประวัติการซ่อมบำรุง': item.maintenance_history || '',
            'สถานะ': item.status || 'พร้อมใช้งาน'
        }));

        const today = (window.App && window.App.getLocalDateISO) ? window.App.getLocalDateISO() : new Date().toISOString().split('T')[0];
        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.json_to_sheet(wsData);
        XLSX.utils.book_append_sheet(wb, ws, 'ฐานข้อมูลอุปกรณ์');
        XLSX.writeFile(wb, `รายงานฐานข้อมูลอุปกรณ์_รพ.๕๐พรรษา_${today}.xlsx`);
        Swal.fire({ icon: 'success', title: 'ส่งออก Excel สำเร็จ!', timer: 1500, showConfirmButton: false });
    }

    exportCSV() {
        if (!this.filteredItems || this.filteredItems.length === 0) {
            Swal.fire({ icon: 'info', title: 'ไม่มีข้อมูลสำหรับส่งออก CSV' });
            return;
        }

        const dataRows = this.filteredItems.map((item, idx) => ({
            'ลำดับ': idx + 1,
            'ชื่ออุปกรณ์': item.equipment_name || '',
            'ยี่ห้อ': item.brand || '',
            'รุ่น': item.model || '',
            'เลขครุภัณฑ์': item.asset_number || item.equipment_code || '',
            'หมวดหมู่ระบบ': item.category || 'อุปกรณ์หลัก',
            'ชนิดอุปกรณ์': item.equipment_type || '',
            'ขนาด': item.capacity || item.specs || '',
            'อายุการใช้งาน': item.lifespan || '',
            'สถานที่ติดตั้ง': item.installation_location || item.location || '',
            'วิธีการใช้งาน': item.usage_instructions || '',
            'ประวัติการซ่อมบำรุง': item.maintenance_history || '',
            'สถานะ': item.status || 'พร้อมใช้งาน'
        }));

        window.ExportImportModule.exportModuleCSV('Equipment_Reference', dataRows);
    }

    exportPDF() {
        window.print();
    }

    renderTable(list) {
        const tbody = document.getElementById('table-equipment-body');
        if (!tbody) return;

        const safeList = Array.isArray(list) ? list : [];
        const totalItems = safeList.length;
        const readyCount = safeList.filter(item => this._isReadyStatus(item.status)).length;
        const maintCount = safeList.filter(item => this._isMaintStatus(item.status)).length;
        const brokenCount = Math.max(0, totalItems - readyCount - maintCount);
        const readyPercent = totalItems > 0 ? ((readyCount / totalItems) * 100).toFixed(1) : '0.0';

        if (totalItems === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="10" class="text-center py-8 text-slate-500">
                        <i class="fa-solid fa-list-check text-3xl mb-2"></i>
                        <div>ไม่พบรายชื่ออุปกรณ์อ้างอิงตามเงื่อนไขที่ค้นหา</div>
                    </td>
                </tr>
            `;
            const tfoot = document.getElementById('table-equipment-foot');
            if (tfoot) tfoot.innerHTML = '';

            if (window.App && window.App.renderPagination) {
                window.App.renderPagination({
                    containerId: 'pagination-equipment',
                    totalItems: 0,
                    currentPage: 1,
                    pageSize: this.pageSize,
                    summaryCards: [
                        { title: 'จำนวนอุปกรณ์ทั้งหมด', value: '0 รายการ', subText: 'ตามเงื่อนไขที่กรอง', icon: 'fa-solid fa-list-check', color: 'cyan' },
                        { title: 'ความพร้อมใช้งาน (READY)', value: '0.0%', subText: 'พร้อมใช้งาน 0 รายการ', icon: 'fa-solid fa-circle-check', color: 'emerald' },
                        { title: 'อยู่ระหว่างซ่อมบำรุง', value: '0 รายการ', subText: 'กำลังตรวจซ่อมตามรอบ', icon: 'fa-solid fa-screwdriver-wrench', color: 'amber' },
                        { title: 'ชำรุด / ปลดระวาง', value: '0 รายการ', subText: 'ไม่มีอุปกรณ์ชำรุด', icon: 'fa-solid fa-triangle-exclamation', color: 'rose' }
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
        const isAdmin = window.AuthService ? window.AuthService.isAdmin() : true;

        // 10 columns matching <thead>:
        // 1.# | 2.ชื่ออุปกรณ์ | 3.รหัสครุภัณฑ์ | 4.หมวดหมู่ | 5.ยี่ห้อ/รุ่น | 6.พิกัด/สมรรถนะ | 7.ตำแหน่งติดตั้ง | 8.อายุใช้งาน | 9.สถานะ | 10.จัดการ
        tbody.innerHTML = pageItems.map((item, idx) => {
            const globalIdx = startIndex + idx + 1;
            const isReady = this._isReadyStatus(item.status);
            const isMaintenance = this._isMaintStatus(item.status);
            const badgeClass = isReady ? 'badge-success' : isMaintenance ? 'badge-warning' : 'badge-danger';

            const safeId = this._esc(item.id);
            const eqName = this._esc(item.equipment_name || '-');
            const eqTypeSub = item.equipment_type
                ? `<div class="text-[11px] text-slate-400 font-normal mt-0.5">${this._esc(item.equipment_type)}</div>`
                : '';
            const assetRaw = item.asset_number || item.equipment_code || '';
            const assetNo = assetRaw
                ? `<span class="font-mono text-amber-300 font-semibold">${this._esc(assetRaw)}</span>`
                : '<span class="text-slate-600">-</span>';
            const categoryBadge = `<span class="badge badge-info text-[11px] py-0.5 px-2.5 whitespace-nowrap">${this._esc(item.category || 'อุปกรณ์หลัก')}</span>`;
            const brandModelText = [item.brand, item.model ? `(${item.model})` : ''].filter(Boolean).join(' ').trim();
            const brandModel = brandModelText ? `<span class="text-slate-200">${this._esc(brandModelText)}</span>` : '<span class="text-slate-600">-</span>';

            const capRaw = item.capacity || item.specs || '';
            const capacityPreview = capRaw
                ? `<div class="max-w-[170px] truncate text-[11px] text-slate-300" title="${this._esc(capRaw)}">${this._esc(String(capRaw).split('\n')[0])}</div>`
                : '<span class="text-slate-600">-</span>';
            const locRaw = item.installation_location || item.location || '';
            const locationPreview = locRaw
                ? `<div class="max-w-[160px] truncate text-[11px] text-slate-300" title="${this._esc(locRaw)}">${this._esc(String(locRaw).split('\n')[0])}</div>`
                : '<span class="text-slate-600">-</span>';
            const lifespanText = item.lifespan ? `<span class="font-medium text-slate-200 text-xs">${this._esc(item.lifespan)}</span>` : '<span class="text-slate-600">-</span>';
            const hasFile = Boolean(item.image_url || item.manual_url || item.file_url);

            return `
                <tr class="hover:bg-slate-800/40 transition-colors">
                    <td class="text-slate-400 font-mono text-xs text-center">${globalIdx}</td>
                    <td>
                        <div class="font-bold text-white flex items-center gap-1.5 cursor-pointer hover:text-cyan-300 transition-colors" onclick="window.EquipmentRefModule.viewDetails('${safeId}')">
                            <i class="fa-solid fa-cube text-cyan-400 text-xs"></i>
                            <span>${eqName}</span>
                            ${hasFile ? '<i class="fa-solid fa-paperclip text-[10px] text-purple-400" title="มีไฟล์/รูปแนบ"></i>' : ''}
                        </div>
                        ${eqTypeSub}
                    </td>
                    <td class="text-xs text-center">${assetNo}</td>
                    <td class="text-xs">${categoryBadge}</td>
                    <td class="text-xs">${brandModel}</td>
                    <td class="text-xs">${capacityPreview}</td>
                    <td class="text-xs">${locationPreview}</td>
                    <td class="text-xs text-center">${lifespanText}</td>
                    <td class="text-center">
                        <span class="badge ${badgeClass} text-[11px] whitespace-nowrap">
                            <i class="fa-solid ${isReady ? 'fa-circle-check' : 'fa-triangle-exclamation'}"></i>
                            ${this._esc(item.status || 'พร้อมใช้งาน')}
                        </span>
                    </td>
                    <td class="text-center">
                        <div class="flex items-center justify-center gap-1">
                            <button type="button" class="btn btn-outline btn-icon btn-sm text-cyan-400 hover:text-white" onclick="window.EquipmentRefModule.viewDetails('${safeId}')" title="ดูรายละเอียดสเปก">
                                <i class="fa-solid fa-eye"></i>
                            </button>
                            <button type="button" class="btn btn-outline btn-icon btn-sm text-amber-400 hover:text-white" onclick="window.EquipmentRefModule.openEditModal('${safeId}')" title="แก้ไข">
                                <i class="fa-solid fa-pen-to-square"></i>
                            </button>
                            ${isAdmin ? `
                            <button type="button" class="btn btn-outline btn-icon btn-sm text-rose-400 hover:text-white" onclick="window.EquipmentRefModule.deleteItem('${safeId}')" title="ลบ">
                                <i class="fa-solid fa-trash-can"></i>
                            </button>
                            ` : ''}
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

        // 10-column Table Footer Summary Row
        const tfoot = document.getElementById('table-equipment-foot');
        if (tfoot) {
            tfoot.innerHTML = `
                <tr class="table-summary-row border-t-2 border-emerald-500/60 bg-emerald-950/20">
                    <td class="text-center font-bold text-emerald-400 py-3.5"><i class="fa-solid fa-calculator"></i> รวม</td>
                    <td colspan="4" class="font-bold text-emerald-300 py-3.5">
                        <span class="inline-flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span> อุปกรณ์และเครื่องจักรอ้างอิงทั้งหมด (${totalItems.toLocaleString()} รายการ)</span>
                    </td>
                    <td colspan="3" class="text-xs text-slate-300 py-3.5">
                        พร้อมใช้งาน <strong class="text-emerald-400">${readyCount}</strong> • ซ่อมบำรุง <strong class="text-amber-400">${maintCount}</strong> • ชำรุด/ปลดระวาง <strong class="text-rose-400">${brokenCount}</strong>
                    </td>
                    <td class="font-bold text-emerald-400 py-3.5 text-xs text-center">
                        <span class="badge ${parseFloat(readyPercent) >= 85 ? 'badge-success' : 'badge-warning'} text-[11px] py-1 px-2.5">พร้อม ${readyPercent}%</span>
                    </td>
                    <td class="text-center text-xs text-slate-400 py-3.5">รพ.๕๐ พรรษาฯ</td>
                </tr>
            `;
        }

        const summaryCards = [
            {
                title: 'จำนวนอุปกรณ์ทั้งหมด',
                value: `${totalItems.toLocaleString()} รายการ`,
                subText: 'ฐานข้อมูลเครื่องจักรตามตัวกรอง',
                icon: 'fa-solid fa-gears',
                color: 'cyan'
            },
            {
                title: 'พร้อมใช้งาน / กำลังใช้งาน',
                value: `${readyCount.toLocaleString()} รายการ (${readyPercent}%)`,
                subText: 'อัตราความพร้อมใช้งานเครื่องจักร',
                icon: 'fa-solid fa-circle-check',
                color: 'emerald'
            },
            {
                title: 'อยู่ระหว่างซ่อมบำรุง',
                value: `${maintCount.toLocaleString()} รายการ`,
                subText: maintCount > 0 ? 'กำลังตรวจเช็ค/ซ่อมบำรุง' : 'ไม่มีเครื่องจักรระหว่างซ่อม',
                icon: 'fa-solid fa-screwdriver-wrench',
                color: maintCount > 0 ? 'amber' : 'blue'
            },
            {
                title: 'ชำรุด / ปลดระวาง',
                value: `${brokenCount.toLocaleString()} รายการ`,
                subText: brokenCount > 0 ? 'ต้องพิจารณาซ่อมแซมหรือทดแทน' : 'ไม่มีอุปกรณ์ชำรุด/ปลดระวาง',
                icon: 'fa-solid fa-triangle-exclamation',
                color: brokenCount > 0 ? 'rose' : 'purple'
            }
        ];

        if (window.App && window.App.renderPagination) {
            window.App.renderPagination({
                containerId: 'pagination-equipment',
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
                    const sizeEl = document.getElementById('filter-eq-page-size');
                    if (sizeEl) sizeEl.value = String(newSize);
                    this.renderTable(this.filteredItems);
                }
            });
        }
    }
}

window.EquipmentRefModule = new EquipmentRefModule();
