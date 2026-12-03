/**
 * ============================================================================
 * ระบบจัดการระบบบำบัดน้ำเสีย โรงพยาบาล ๕๐ พรรษา มหาวชิราลงกรณ (SPA)
 * DOCUMENTS.JS - ระบบคลังจัดเก็บรายงาน & คู่มือระบบบำบัดน้ำเสีย (SOP)
 * ============================================================================
 */

class DocumentsModule {
    constructor() {
        this.reportDocs = [];
        this.filteredReports = [];
        this.manualDocs = [];
        this.filteredManuals = [];
        this.editingDocId = null;
        this.editingManualId = null;
        this.activeTab = 'reports'; // 'reports' or 'manuals'
        this.selectedCategory = 'all';
        this.sortField = 'report_date';
        this.sortDir = 'desc';
        this.reportCurrentPage = 1;
        this.manualCurrentPage = 1;
        this.pageSize = 10;
        this.eventsBound = false;
        this.isSavingReport = false;
        this.isSavingManual = false;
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

    _todayISO() {
        return (window.App && typeof window.App.getLocalDateISO === 'function')
            ? window.App.getLocalDateISO()
            : new Date().toISOString().split('T')[0];
    }

    async init() {
        this.bindEvents();
        this.switchTab();
        await this.loadData();
    }

    bindEvents() {
        if (this.eventsBound) return;
        this.eventsBound = true;

        if (window.App && window.App.bindTableSorting) {
            window.App.bindTableSorting('table-doc-reports-body', this, 'report_date', 'desc');
            window.App.bindTableSorting('table-doc-manuals-body', this, 'title', 'asc');
        }

        const tabRep = document.getElementById('tab-btn-docs-report');
        const tabMan = document.getElementById('tab-btn-docs-manual');
        if (tabRep) tabRep.addEventListener('click', () => this.switchTabTo('reports'));
        if (tabMan) tabMan.addEventListener('click', () => this.switchTabTo('manuals'));

        const btnAddRep = document.getElementById('btn-add-doc-report');
        if (btnAddRep) btnAddRep.addEventListener('click', () => this.openAddReportModal());

        const btnAddMan = document.getElementById('btn-add-doc-manual');
        if (btnAddMan) btnAddMan.addEventListener('click', () => this.openAddManualModal());

        const btnAutoGen = document.getElementById('btn-docs-auto-gen');
        if (btnAutoGen) {
            btnAutoGen.addEventListener('click', () => {
                if (this.activeTab === 'manuals') {
                    this.openAddManualModal();
                } else {
                    this.openAddReportModal();
                }
            });
        }

        const formRep = document.getElementById('form-doc-report');
        if (formRep) {
            formRep.addEventListener('submit', (e) => {
                e.preventDefault();
                this.saveReportDoc();
            });
        }

        const formMan = document.getElementById('form-doc-manual');
        if (formMan) {
            formMan.addEventListener('submit', (e) => {
                e.preventDefault();
                this.saveManualDoc();
            });
        }

        const filterCat = document.getElementById('drep-filter-category');
        if (filterCat) {
            filterCat.addEventListener('change', (e) => {
                this.selectedCategory = e.target.value;
                this.reportCurrentPage = 1;
                this.manualCurrentPage = 1;
                this.applyFilters();
            });
        }

        const pageSizeEl = document.getElementById('filter-docs-page-size');
        if (pageSizeEl) {
            this.pageSize = pageSizeEl.value === 'all' ? 'all' : (parseInt(pageSizeEl.value, 10) || 10);
        }

        ['filter-docs-search', 'filter-docs-start-date', 'filter-docs-end-date', 'filter-docs-year', 'filter-docs-month', 'filter-docs-category', 'filter-docs-building', 'filter-docs-sort-order', 'filter-docs-page-size'].forEach(id => {
            const el = document.getElementById(id);
            if (!el) return;
            el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => {
                if (id === 'filter-docs-page-size') {
                    this.pageSize = el.value === 'all' ? 'all' : (parseInt(el.value, 10) || 10);
                }
                this.reportCurrentPage = 1;
                this.manualCurrentPage = 1;
                this.applyFilters();
            });
        });

        const pillAll = document.getElementById('pill-docs-all');
        if (pillAll) pillAll.addEventListener('click', () => this.resetFilters());

        const pillYear = document.getElementById('pill-docs-this-year');
        if (pillYear) pillYear.addEventListener('click', () => {
            const currentYearBE = String(new Date().getFullYear() + 543);
            const sDate = document.getElementById('filter-docs-start-date'); if (sDate) sDate.value = '';
            const eDate = document.getElementById('filter-docs-end-date'); if (eDate) eDate.value = '';
            const fm = document.getElementById('filter-docs-month'); if (fm) fm.value = 'all';
            this._setSelectValueSafe('filter-docs-year', currentYearBE, 'all');
            this.setActivePill('pill-docs-this-year');
            this.reportCurrentPage = 1;
            this.manualCurrentPage = 1;
            this.applyFilters();
        });

        const pillMonth = document.getElementById('pill-docs-this-month');
        if (pillMonth) pillMonth.addEventListener('click', () => {
            const now = new Date();
            const sDate = document.getElementById('filter-docs-start-date'); if (sDate) sDate.value = '';
            const eDate = document.getElementById('filter-docs-end-date'); if (eDate) eDate.value = '';
            this._setSelectValueSafe('filter-docs-year', String(now.getFullYear() + 543), 'all');
            const fm = document.getElementById('filter-docs-month'); if (fm) fm.value = String(now.getMonth() + 1);
            this.setActivePill('pill-docs-this-month');
            this.reportCurrentPage = 1;
            this.manualCurrentPage = 1;
            this.applyFilters();
        });

        const pillToday = document.getElementById('pill-docs-today');
        if (pillToday) pillToday.addEventListener('click', () => {
            const todayIso = this._todayISO();
            const sDate = document.getElementById('filter-docs-start-date'); if (sDate) sDate.value = todayIso;
            const eDate = document.getElementById('filter-docs-end-date'); if (eDate) eDate.value = todayIso;
            const fy = document.getElementById('filter-docs-year'); if (fy) fy.value = 'all';
            const fm = document.getElementById('filter-docs-month'); if (fm) fm.value = 'all';
            this.setActivePill('pill-docs-today');
            this.reportCurrentPage = 1;
            this.manualCurrentPage = 1;
            this.applyFilters();
        });

        // Universal Dropzones (รายงาน & คู่มือ SOP) พร้อม Auto-fill ชื่อเรื่องและขนาดไฟล์
        if (window.AttachmentManager && typeof window.AttachmentManager.bindUniversalDropzone === 'function') {
            window.AttachmentManager.bindUniversalDropzone('drep', {
                onFileChange: (processed) => {
                    if (!processed) return;
                    const sizeInput = document.getElementById('drep-form-size');
                    if (sizeInput && processed.size) sizeInput.value = processed.size;
                    const titleInput = document.getElementById('drep-form-title');
                    if (titleInput && (!titleInput.value || titleInput.value.trim() === '') && processed.name) {
                        titleInput.value = processed.name.replace(/\.[^/.]+$/, '');
                    }
                }
            });
            window.AttachmentManager.bindUniversalDropzone('man', {
                onFileChange: (processed) => {
                    if (!processed) return;
                    const sizeInput = document.getElementById('man-form-size');
                    if (sizeInput && processed.size) sizeInput.value = processed.size;
                    const titleInput = document.getElementById('man-form-title');
                    if (titleInput && (!titleInput.value || titleInput.value.trim() === '') && processed.name) {
                        titleInput.value = processed.name.replace(/\.[^/.]+$/, '');
                    }
                }
            });
        }
    }

    setActivePill(activeId) {
        ['pill-docs-all', 'pill-docs-this-year', 'pill-docs-this-month', 'pill-docs-today'].forEach(id => {
            const el = document.getElementById(id);
            if (!el) return;
            if (id === activeId) {
                el.classList.add('active', 'border-emerald-500/40', 'text-emerald-400', 'bg-emerald-950/40');
                el.classList.remove('border-slate-700', 'text-slate-300', 'bg-slate-900/60');
            } else {
                el.classList.remove('active', 'border-emerald-500/40', 'text-emerald-400', 'bg-emerald-950/40');
                el.classList.add('border-slate-700', 'text-slate-300', 'bg-slate-900/60');
            }
        });
    }

    resetFilters() {
        const s = document.getElementById('filter-docs-search'); if (s) s.value = '';
        const sDate = document.getElementById('filter-docs-start-date'); if (sDate) sDate.value = '';
        const eDate = document.getElementById('filter-docs-end-date'); if (eDate) eDate.value = '';
        const y = document.getElementById('filter-docs-year'); if (y) y.value = 'all';
        const m = document.getElementById('filter-docs-month'); if (m) m.value = 'all';
        const c = document.getElementById('filter-docs-category'); if (c) c.value = 'all';
        const b = document.getElementById('filter-docs-building'); if (b) b.value = 'all';
        const dc = document.getElementById('drep-filter-category'); if (dc) dc.value = 'all';
        this.selectedCategory = 'all';
        this.reportCurrentPage = 1;
        this.manualCurrentPage = 1;
        this.setActivePill('pill-docs-all');
        this.applyFilters();
    }

    switchTabTo(tab) {
        this.activeTab = tab === 'manuals' ? 'manuals' : 'reports';
        const b = document.getElementById('filter-docs-building');
        if (b && b.value !== 'all') {
            b.value = this.activeTab;
        }
        this.switchTab();
    }

    switchTab() {
        const secRep = document.getElementById('section-docs-report');
        const secMan = document.getElementById('section-docs-manual');
        const tabRep = document.getElementById('tab-btn-docs-report');
        const tabMan = document.getElementById('tab-btn-docs-manual');
        const btnAutoGen = document.getElementById('btn-docs-auto-gen');

        if (this.activeTab === 'reports') {
            if (secRep) { secRep.style.display = 'block'; secRep.classList.remove('hidden'); }
            if (secMan) { secMan.style.display = 'none'; secMan.classList.add('hidden'); }
            if (tabRep) tabRep.classList.add('active');
            if (tabMan) tabMan.classList.remove('active');
            if (btnAutoGen) btnAutoGen.innerHTML = '<i class="fa-solid fa-bolt text-slate-950"></i> อัปโหลด / บันทึกรายงานใหม่';
        } else {
            if (secRep) { secRep.style.display = 'none'; secRep.classList.add('hidden'); }
            if (secMan) { secMan.style.display = 'block'; secMan.classList.remove('hidden'); }
            if (tabRep) tabRep.classList.remove('active');
            if (tabMan) tabMan.classList.add('active');
            if (btnAutoGen) btnAutoGen.innerHTML = '<i class="fa-solid fa-bolt text-slate-950"></i> อัปโหลด / เพิ่มคู่มือ SOP ใหม่';
        }
    }

    async loadData() {
        try {
            const [reports, manuals] = await Promise.all([
                window.DataStore.getAll('report_storage', { orderBy: 'report_date', ascending: false }),
                window.DataStore.getAll('treatment_manuals', { orderBy: 'created_at', ascending: false })
            ]);
            this.reportDocs = Array.isArray(reports) ? reports : [];
            this.manualDocs = Array.isArray(manuals) ? manuals : [];
            this.applyFilters();
        } catch (err) {
            console.error('Error loading documents data:', err);
        }
    }

    applyFilters() {
        let reports = [...this.reportDocs];
        let manuals = [...this.manualDocs];

        const searchVal = (document.getElementById('filter-docs-search')?.value || '').trim().toLowerCase();
        const yearVal = document.getElementById('filter-docs-year')?.value || 'all';
        const monthVal = document.getElementById('filter-docs-month')?.value || 'all';
        const startDate = document.getElementById('filter-docs-start-date')?.value || '';
        const endDate = document.getElementById('filter-docs-end-date')?.value || '';
        const drepCat = document.getElementById('drep-filter-category')?.value || 'all';
        const uniCat = document.getElementById('filter-docs-category')?.value || 'all';
        const catVal = drepCat !== 'all' ? drepCat : (uniCat !== 'all' ? uniCat : (this.selectedCategory !== 'all' ? this.selectedCategory : 'all'));
        const buildingVal = document.getElementById('filter-docs-building')?.value || 'all';
        const sortOrder = document.getElementById('filter-docs-sort-order')?.value || '';

        if (buildingVal === 'reports' && this.activeTab !== 'reports') {
            this.activeTab = 'reports';
            this.switchTab();
        } else if (buildingVal === 'manuals' && this.activeTab !== 'manuals') {
            this.activeTab = 'manuals';
            this.switchTab();
        }

        if (searchVal) {
            const matches = (item) => {
                const hay = [
                    item.title, item.doc_title, item.file_name,
                    item.doc_code, item.manual_code, item.category, item.doc_type,
                    item.author, item.uploader, item.uploaded_by, item.description, item.scope
                ].map(v => String(v || '').toLowerCase()).join(' ');
                return hay.includes(searchVal);
            };
            reports = reports.filter(matches);
            manuals = manuals.filter(matches);
        }

        const hasDateFilter = Boolean(
            startDate || endDate || (yearVal && yearVal !== 'all') || (monthVal && monthVal !== 'all')
        );
        if (hasDateFilter) {
            const dateFilters = { startDate, endDate, year: yearVal, month: monthVal };
            if (window.App && window.App.matchDateFilter) {
                reports = reports.filter(r => window.App.matchDateFilter(r.report_date || r.created_at, dateFilters));
                manuals = manuals.filter(m => window.App.matchDateFilter(m.updated_at || m.created_at, dateFilters));
            }
        }

        if (catVal && catVal !== 'all') {
            const normFilter = catVal.trim().toLowerCase();
            reports = reports.filter(r => {
                const c = (r.category || r.doc_type || '').trim().toLowerCase();
                if (!c) return false;
                return c.includes(normFilter) || normFilter.includes(c);
            });
            manuals = manuals.filter(m => {
                const c = (m.category || '').trim().toLowerCase();
                if (!c) return false;
                return c.includes(normFilter) || normFilter.includes(c);
            });
        }

        if (sortOrder === 'date_asc') {
            this.sortField = 'report_date';
            this.sortDir = 'asc';
        } else if (sortOrder === 'date_desc') {
            this.sortField = 'report_date';
            this.sortDir = 'desc';
        }

        if (window.App && window.App.sortData) {
            reports = window.App.sortData(reports, this.sortField, this.sortDir);
            window.App.updateTableSortUI('table-doc-reports-body', this.sortField, this.sortDir);

            const manualSortField = this.sortField === 'report_date' ? 'created_at' : this.sortField;
            manuals = window.App.sortData(manuals, manualSortField, this.sortDir);
            window.App.updateTableSortUI('table-doc-manuals-body', manualSortField, this.sortDir);
        }

        this.filteredReports = reports;
        this.filteredManuals = manuals;

        const badge = document.getElementById('docs-total-count-badge');
        if (badge) badge.textContent = (reports.length + manuals.length).toLocaleString('th-TH');

        this.renderReportsTable(this.filteredReports);
        this.renderManualsTable(this.filteredManuals);
    }

    renderTable() {
        this.renderReportsTable(this.filteredReports);
        this.renderManualsTable(this.filteredManuals);
    }

    getFileTypeInfo(fileUrl = '', title = '') {
        if (window.AttachmentManager && typeof window.AttachmentManager.detectFileTypeMeta === 'function') {
            const m = window.AttachmentManager.detectFileTypeMeta(title || '', fileUrl || '');
            if (m) {
                return {
                    type: m.type,
                    icon: `${m.icon} ${m.colorClass}`,
                    badgeClass: `${m.bgClass} ${m.colorClass} border ${m.borderClass}`,
                    badgeText: m.type === 'excel' ? 'Excel' : m.type === 'word' ? 'Word' : m.type === 'image' ? 'รูปภาพ' : m.type === 'pdf' ? 'PDF' : 'ไฟล์',
                    label: m.label,
                    isDocument: m.type !== 'image'
                };
            }
        }
        return {
            type: 'pdf',
            icon: 'fa-solid fa-file-pdf text-rose-400',
            badgeClass: 'badge-danger bg-rose-500/20 text-rose-300 border border-rose-500/40',
            badgeText: 'PDF',
            label: 'เอกสาร PDF',
            isDocument: true
        };
    }

    getCategoryBadge(cat = '') {
        const c = (cat || '').trim();
        if (c === 'รายงานระบบบำบัดน้ำเสีย(ทส.2)ส่งกระทรวงทรัพยากรธรรมชาติและสิ่งแวดล้อม') {
            return `<span class="badge bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-xs py-1 px-2.5 whitespace-nowrap"><i class="fa-solid fa-tree mr-1"></i>ทส.2 ส่ง ก.ทรัพยากรฯ</span>`;
        }
        if (c === 'รายงานระบบบำบัดน้ำเสีย(ทส.2)ส่งสำนักงานสาธารณสุขจังหวัดอุบลราชธานี') {
            return `<span class="badge bg-teal-500/20 text-teal-300 border border-teal-500/40 text-xs py-1 px-2.5 whitespace-nowrap"><i class="fa-solid fa-hospital mr-1"></i>ทส.2 ส่ง สสจ.อุบลฯ</span>`;
        }
        if (c === 'รายงานระบบบำบัดน้ำเสีย(ทส.2)ส่งองค์การบริหารส่วนตำบลไร่น้อย') {
            return `<span class="badge bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 text-xs py-1 px-2.5 whitespace-nowrap"><i class="fa-solid fa-landmark mr-1"></i>ทส.2 ส่ง อบต.ไร่น้อย</span>`;
        }
        if (c === 'รายงานวิเคราะห์คุณภาพน้ำ') {
            return `<span class="badge bg-sky-500/20 text-sky-300 border border-sky-500/30 text-xs py-1 px-2.5 whitespace-nowrap"><i class="fa-solid fa-flask mr-1"></i>วิเคราะห์คุณภาพน้ำ</span>`;
        }
        if (c === 'รายงานสิ่งแวดล้อม') {
            return `<span class="badge bg-purple-500/20 text-purple-300 border border-purple-500/30 text-xs py-1 px-2.5 whitespace-nowrap"><i class="fa-solid fa-leaf mr-1"></i>สิ่งแวดล้อม</span>`;
        }
        if (c === 'รายงานสรุปการเดินระบบ') {
            return `<span class="badge bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs py-1 px-2.5 whitespace-nowrap"><i class="fa-solid fa-chart-line mr-1"></i>สรุปการเดินระบบ</span>`;
        }
        if (c === 'รายงานส่งหน่วยงานภายนอก') {
            return `<span class="badge bg-rose-500/20 text-rose-300 border border-rose-500/30 text-xs py-1 px-2.5 whitespace-nowrap"><i class="fa-solid fa-paper-plane mr-1"></i>ส่งหน่วยงานภายนอก</span>`;
        }
        return `<span class="badge badge-info text-xs py-1 px-2.5 whitespace-nowrap">${this._esc(c || 'รายงานทั่วไป')}</span>`;
    }

    openOrDownloadFile(fileUrl, fileName, fileType) {
        if (!fileUrl || fileUrl === '#' || String(fileUrl).trim() === '') {
            Swal.fire({
                icon: 'info',
                title: 'ไม่มีไฟล์เอกสารแนบ',
                text: 'รายการนี้ยังไม่ได้อัปโหลดไฟล์เอกสาร',
                confirmButtonText: 'รับทราบ',
                confirmButtonColor: '#0ea5e9'
            });
            return;
        }

        const resolvedUrl = (window.AttachmentManager && typeof window.AttachmentManager.normalizeAttachments === 'function')
            ? ((window.AttachmentManager.normalizeAttachments(fileUrl)[0] || {}).data || fileUrl)
            : fileUrl;

        const info = this.getFileTypeInfo(resolvedUrl, fileName);
        const resolvedType = fileType || info.type;

        if (window.AttachmentManager && typeof window.AttachmentManager.openMediaViewer === 'function') {
            window.AttachmentManager.openMediaViewer({
                data: resolvedUrl,
                type: resolvedType,
                name: fileName || 'เอกสารแนบ'
            });
            return;
        }
        window.open(resolvedUrl, '_blank');
    }

    openReportFileById(id) {
        const item = (this.reportDocs || []).find(x => String(x.id) === String(id));
        if (!item) return;
        const fileInfo = this.getFileTypeInfo(item.file_url, item.title || item.doc_title);
        this.openOrDownloadFile(item.file_url, item.title || item.doc_title || 'เอกสารรายงาน', fileInfo.type);
    }

    openManualFileById(id) {
        const item = (this.manualDocs || []).find(x => String(x.id) === String(id));
        if (!item) return;
        const fileInfo = this.getFileTypeInfo(item.file_url, item.title || item.file_name);
        this.openOrDownloadFile(item.file_url, item.title || item.file_name || 'คู่มือ SOP', fileInfo.type);
    }

    // ==========================================
    // 1. Report Storage
    // ==========================================
    openAddReportModal() {
        this.editingDocId = null;
        const form = document.getElementById('form-doc-report');
        const title = document.getElementById('modal-doc-report-title');
        if (!form) return;

        form.reset();
        if (title) title.innerHTML = '<i class="fa-solid fa-cloud-arrow-up text-cyan-400"></i> อัปโหลด / บันทึกรายงาน';

        const dateInput = document.getElementById('drep-form-date');
        if (dateInput) dateInput.value = this._todayISO();

        const currentUser = window.AuthService ? window.AuthService.getCurrentUser() : null;
        const uploaderInput = document.getElementById('drep-form-uploader');
        if (uploaderInput) uploaderInput.value = currentUser ? (currentUser.full_name || currentUser.username) : 'แสงตะวัน ชาวเขา';

        const sizeInput = document.getElementById('drep-form-size');
        if (sizeInput) sizeInput.value = '';

        const urlWrapper = document.getElementById('drep-form-url-wrapper');
        if (urlWrapper) urlWrapper.classList.add('hidden');

        if (window.AttachmentManager && typeof window.AttachmentManager.resetDropzone === 'function') {
            window.AttachmentManager.resetDropzone('drep', true, false);
        }

        window.App.openModal('modal-doc-report');
    }

    openEditReportModal(id) {
        const item = this.reportDocs.find(x => String(x.id) === String(id));
        if (!item) return;

        this.editingDocId = item.id;
        const title = document.getElementById('modal-doc-report-title');
        if (title) title.innerHTML = '<i class="fa-solid fa-pen text-rose-400"></i> แก้ไขข้อมูลไฟล์รายงาน';

        const dateInput = document.getElementById('drep-form-date');
        if (dateInput) dateInput.value = item.report_date ? String(item.report_date).split('T')[0] : this._todayISO();

        const titleInput = document.getElementById('drep-form-title');
        if (titleInput) titleInput.value = item.title || item.doc_title || '';

        this._setSelectValueSafe(
            'drep-form-category',
            item.category || item.doc_type,
            'รายงานระบบบำบัดน้ำเสีย(ทส.2)ส่งกระทรวงทรัพยากรธรรมชาติและสิ่งแวดล้อม'
        );

        const sizeInput = document.getElementById('drep-form-size');
        if (sizeInput) sizeInput.value = item.file_size || '';

        const uploaderInput = document.getElementById('drep-form-uploader');
        if (uploaderInput) uploaderInput.value = item.uploaded_by || item.uploader || 'แสงตะวัน ชาวเขา';

        const rawUrl = (item.file_url && item.file_url !== '#') ? item.file_url : '';
        if (window.AttachmentManager && typeof window.AttachmentManager.setDropzoneValue === 'function') {
            if (rawUrl) {
                window.AttachmentManager.setDropzoneValue('drep', rawUrl, item.title || item.doc_title || 'ไฟล์รายงาน', false);
            } else {
                window.AttachmentManager.resetDropzone('drep', true, false);
            }
        } else {
            const urlInput = document.getElementById('drep-form-url');
            if (urlInput) urlInput.value = rawUrl;
        }

        window.App.openModal('modal-doc-report');
    }

    async saveReportDoc() {
        if (this.isSavingReport) return;
        const form = document.getElementById('form-doc-report');
        if (!form || !form.checkValidity()) {
            if (form) form.reportValidity();
            return;
        }

        const docTitle = document.getElementById('drep-form-title')?.value?.trim() || '';
        if (!docTitle) {
            Swal.fire({ icon: 'warning', title: 'กรุณากรอกชื่อเรื่องรายงาน' });
            return;
        }

        const fileUrl = (window.AttachmentManager && typeof window.AttachmentManager.getDropzoneValue === 'function')
            ? (window.AttachmentManager.getDropzoneValue('drep') || '')
            : (document.getElementById('drep-form-url')?.value?.trim() || '');

        if (!fileUrl) {
            Swal.fire({
                icon: 'warning',
                title: 'กรุณาแนบไฟล์หรือระบุลิงก์เอกสาร',
                text: 'กรุณาคลิกเลือกไฟล์ PDF/รูปภาพ/Word/Excel หรือกด "แสดง/ซ่อนช่องพิมพ์ URL" เพื่อระบุลิงก์ไฟล์'
            });
            return;
        }

        this.isSavingReport = true;
        try {
            const payload = {
                report_date: document.getElementById('drep-form-date')?.value || this._todayISO(),
                title: docTitle,
                category: document.getElementById('drep-form-category')?.value || 'รายงานวิเคราะห์คุณภาพน้ำ',
                file_url: fileUrl,
                file_size: document.getElementById('drep-form-size')?.value?.trim() || '-',
                uploaded_by: document.getElementById('drep-form-uploader')?.value?.trim() || (window.AuthService?.getCurrentUser()?.full_name) || 'แสงตะวัน ชาวเขา'
            };

            Swal.fire({ title: 'กำลังบันทึกเอกสาร...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

            let res;
            if (this.editingDocId) {
                res = await window.DataStore.update('report_storage', this.editingDocId, payload);
                this.editingDocId = null;
            } else {
                res = await window.DataStore.insert('report_storage', payload);
            }

            window.App.closeModal('modal-doc-report');
            await this.loadData();

            if (res && res.savedSupabase) {
                Swal.fire({
                    icon: 'success',
                    title: 'บันทึกรายงานสำเร็จ!',
                    html: '<span class="text-xs text-emerald-400 font-bold"><i class="fa-solid fa-cloud-arrow-up"></i> บันทึกลง Supabase Cloud เรียบร้อย</span>',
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
                            <div class="text-slate-400 text-[11px] pt-1 border-t border-slate-800">ระบบได้บันทึกเอกสารไว้ในเครื่องให้อัตโนมัติ และแสดงผลในตารางเรียบร้อย</div>
                        </div>
                    `,
                    confirmButtonText: 'รับทราบ',
                    confirmButtonColor: '#3b82f6'
                });
            } else {
                Swal.fire({ icon: 'success', title: 'บันทึกสำเร็จ!', timer: 1500, showConfirmButton: false });
            }
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'เกิดข้อผิดพลาด', text: err.message });
        } finally {
            this.isSavingReport = false;
        }
    }

    async deleteReportDoc(id) {
        const result = await Swal.fire({
            title: 'ยืนยันการลบไฟล์รายงาน?',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#ef4444',
            cancelButtonColor: '#334155',
            confirmButtonText: 'ลบไฟล์',
            cancelButtonText: 'ยกเลิก'
        });

        if (result.isConfirmed) {
            await window.DataStore.delete('report_storage', id);
            Swal.fire({ icon: 'success', title: 'ลบสำเร็จ', timer: 1200, showConfirmButton: false });
            await this.loadData();
        }
    }

    renderReportsTable(list) {
        const tbody = document.getElementById('table-doc-reports-body');
        if (!tbody) return;

        const safeList = Array.isArray(list) ? list : [];
        const totalItems = safeList.length;

        if (totalItems === 0) {
            tbody.innerHTML = `<tr><td colspan="7" class="text-center py-8 text-slate-500">ไม่พบเอกสารรายงานในระบบตามตัวกรองที่เลือก</td></tr>`;
            const tfoot = document.getElementById('table-doc-reports-foot');
            if (tfoot) tfoot.innerHTML = '';

            if (window.App && window.App.renderPagination) {
                window.App.renderPagination({
                    containerId: 'pagination-doc-reports',
                    totalItems: 0,
                    currentPage: 1,
                    pageSize: this.pageSize,
                    summaryCards: [
                        { title: 'เอกสารรายงานทั้งหมด', value: '0 ฉบับ', subText: 'ตามตัวกรองที่เลือก', icon: 'fa-solid fa-file-lines', color: 'cyan' },
                        { title: 'รายงาน ทส.2 / คุณภาพน้ำ', value: '0 / 0 ฉบับ', subText: 'จำแนกตามหมวดหมู่', icon: 'fa-solid fa-layer-group', color: 'blue' },
                        { title: 'มีไฟล์เอกสารพร้อมเปิดดู', value: '0%', subText: '0 จาก 0 ฉบับ', icon: 'fa-solid fa-cloud-arrow-up', color: 'emerald' },
                        { title: 'วันที่รายงานล่าสุด', value: '-', subText: 'ยังไม่มีรายการ', icon: 'fa-solid fa-calendar-check', color: 'amber' }
                    ]
                });
            }
            return;
        }

        const isAll = this.pageSize === 'all' || parseInt(this.pageSize, 10) >= 99999;
        const actualPageSize = isAll ? totalItems : (parseInt(this.pageSize, 10) || 10);
        const totalPages = isAll ? 1 : Math.max(1, Math.ceil(totalItems / actualPageSize));
        if (this.reportCurrentPage > totalPages) this.reportCurrentPage = totalPages;
        if (this.reportCurrentPage < 1) this.reportCurrentPage = 1;

        const startIndex = (this.reportCurrentPage - 1) * actualPageSize;
        const pageItems = isAll ? safeList : safeList.slice(startIndex, startIndex + actualPageSize);
        const isAdmin = window.AuthService ? window.AuthService.isAdmin() : true;

        tbody.innerHTML = pageItems.map((item, idx) => {
            const globalIdx = startIndex + idx + 1;
            const fileInfo = this.getFileTypeInfo(item.file_url, item.title || item.doc_title);
            const categoryBadge = this.getCategoryBadge(item.category || item.doc_type);
            const safeDisplayTitle = this._esc(item.title || item.doc_title || '-');
            const displayDate = item.report_date ? String(item.report_date).split('T')[0] : '-';
            const displaySize = this._esc(item.file_size || '-');
            const displayUploader = this._esc(item.uploaded_by || item.uploader || '-');
            const isDocDownload = fileInfo.type === 'word' || fileInfo.type === 'excel';
            const safeId = this._esc(item.id);

            return `
                <tr>
                    <td class="text-slate-400 font-mono text-xs text-center">${globalIdx}</td>
                    <td class="font-medium text-white whitespace-nowrap font-mono text-xs">${this._esc(displayDate)}</td>
                    <td class="font-semibold text-white">
                        <div class="flex items-center gap-2">
                            <i class="${fileInfo.icon} text-base shrink-0"></i>
                            <span class="truncate max-w-[320px] md:max-w-[450px]" title="${safeDisplayTitle}">${safeDisplayTitle}</span>
                            <span class="text-[10px] px-1.5 py-0.5 rounded font-mono font-bold uppercase ${fileInfo.badgeClass} shrink-0">${this._esc(fileInfo.badgeText)}</span>
                        </div>
                    </td>
                    <td>${categoryBadge}</td>
                    <td class="font-mono text-xs text-slate-300 whitespace-nowrap">${displaySize}</td>
                    <td class="text-xs text-slate-300 whitespace-nowrap">${displayUploader}</td>
                    <td>
                        <div class="flex items-center gap-1.5 whitespace-nowrap">
                            <button type="button" onclick="window.DocumentsModule.openReportFileById('${safeId}')" class="btn btn-secondary btn-icon btn-sm" title="${isDocDownload ? 'ดาวน์โหลดเอกสาร' : 'เปิดดูไฟล์'}">
                                <i class="${isDocDownload ? 'fa-solid fa-download text-emerald-400' : 'fa-solid fa-arrow-up-right-from-square text-cyan-400'}"></i>
                            </button>
                            <button type="button" class="btn btn-secondary btn-icon btn-sm" onclick="window.DocumentsModule.openEditReportModal('${safeId}')" title="แก้ไข">
                                <i class="fa-solid fa-pen text-rose-400"></i>
                            </button>
                            ${isAdmin ? `
                            <button type="button" class="btn btn-danger btn-icon btn-sm" onclick="window.DocumentsModule.deleteReportDoc('${safeId}')" title="ลบ">
                                <i class="fa-solid fa-trash"></i>
                            </button>
                            ` : ''}
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

        const ts2Count = safeList.filter(r => String(r.category || r.doc_type || '').includes('ทส.2')).length;
        const otherCount = totalItems - ts2Count;
        const withFileCount = safeList.filter(r => r.file_url && String(r.file_url).trim() !== '' && r.file_url !== '#').length;
        const withFilePct = Math.round((withFileCount / totalItems) * 100);
        const latestDateRaw = safeList.map(r => r.report_date || r.created_at || '').filter(Boolean).sort().pop() || '-';
        const latestDateFmt = (window.App && latestDateRaw !== '-') ? window.App.formatDate(latestDateRaw) : latestDateRaw;

        const tfoot = document.getElementById('table-doc-reports-foot');
        if (tfoot) {
            tfoot.innerHTML = `
                <tr class="table-summary-row border-t-2 border-emerald-500/50">
                    <td class="text-center font-bold text-emerald-400 py-3.5"><i class="fa-solid fa-calculator"></i> รวม</td>
                    <td colspan="2" class="font-bold text-emerald-300 py-3.5">
                        <span class="inline-flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span> ผลรวมทั้งสิ้น (${totalItems.toLocaleString()} ฉบับ):</span>
                    </td>
                    <td colspan="3" class="text-xs text-slate-300 py-3.5">ทส.2: <strong class="text-emerald-400">${ts2Count}</strong> ฉบับ • อื่นๆ: <strong class="text-cyan-400">${otherCount}</strong> ฉบับ • แนบไฟล์แล้ว ${withFilePct}%</td>
                    <td></td>
                </tr>
            `;
        }

        const summaryCards = [
            {
                title: 'เอกสารรายงานทั้งหมด',
                value: `${totalItems.toLocaleString()} ฉบับ`,
                subText: 'คลังเอกสารทางการ รพ.',
                icon: 'fa-solid fa-file-pdf',
                color: 'cyan'
            },
            {
                title: 'รายงาน ทส.2 VS รายงานอื่นๆ',
                value: `ทส.2: ${ts2Count} / อื่นๆ: ${otherCount}`,
                subText: 'จำแนกตามหมวดหมู่เอกสาร',
                icon: 'fa-solid fa-layer-group',
                color: 'blue'
            },
            {
                title: 'เอกสารที่มีไฟล์พร้อมเปิดดู',
                value: `${withFilePct}% (${withFileCount}/${totalItems})`,
                subText: 'พร้อมเปิดอ่าน/ดาวน์โหลด',
                icon: 'fa-solid fa-cloud-arrow-up',
                color: 'emerald'
            },
            {
                title: 'วันที่เอกสารล่าสุด',
                value: latestDateFmt,
                subText: 'อัปเดตล่าสุดในคลังรายงาน',
                icon: 'fa-solid fa-calendar-check',
                color: 'amber'
            }
        ];

        if (window.App && window.App.renderPagination) {
            window.App.renderPagination({
                containerId: 'pagination-doc-reports',
                totalItems: totalItems,
                currentPage: this.reportCurrentPage,
                pageSize: this.pageSize,
                summaryCards: summaryCards,
                onPageChange: (p) => {
                    this.reportCurrentPage = p;
                    this.renderReportsTable(this.filteredReports);
                },
                onPageSizeChange: (s) => {
                    this.pageSize = s;
                    this.reportCurrentPage = 1;
                    this.manualCurrentPage = 1;
                    const sizeEl = document.getElementById('filter-docs-page-size');
                    if (sizeEl) sizeEl.value = String(s);
                    this.renderReportsTable(this.filteredReports);
                    this.renderManualsTable(this.filteredManuals);
                }
            });
        }
    }

    // ==========================================
    // 2. Treatment Manuals (SOP)
    // ==========================================
    openAddManualModal() {
        this.editingManualId = null;
        const form = document.getElementById('form-doc-manual');
        const title = document.getElementById('modal-doc-manual-title');
        if (!form) return;

        form.reset();
        if (title) title.innerHTML = '<i class="fa-solid fa-book-bookmark text-emerald-400"></i> เพิ่มคู่มือระบบบำบัดน้ำเสีย (SOP)';

        const dateInput = document.getElementById('man-form-date');
        if (dateInput) dateInput.value = this._todayISO();

        const currentUser = window.AuthService ? window.AuthService.getCurrentUser() : null;
        const uploaderInput = document.getElementById('man-form-uploader');
        if (uploaderInput) uploaderInput.value = currentUser ? (currentUser.full_name || currentUser.username) : 'แสงตะวัน ชาวเขา';

        const sizeInput = document.getElementById('man-form-size');
        if (sizeInput) sizeInput.value = '';

        const urlWrapper = document.getElementById('man-url-wrapper');
        if (urlWrapper) urlWrapper.classList.add('hidden');

        if (window.AttachmentManager && typeof window.AttachmentManager.resetDropzone === 'function') {
            window.AttachmentManager.resetDropzone('man', true, false);
        }

        window.App.openModal('modal-doc-manual');
    }

    openEditManualModal(id) {
        const item = this.manualDocs.find(x => String(x.id) === String(id));
        if (!item) return;

        this.editingManualId = item.id;
        const title = document.getElementById('modal-doc-manual-title');
        if (title) title.innerHTML = '<i class="fa-solid fa-pen text-emerald-400"></i> แก้ไขคู่มือระบบบำบัด (SOP)';

        const dateInput = document.getElementById('man-form-date');
        if (dateInput) dateInput.value = (item.updated_at || item.created_at) ? String(item.updated_at || item.created_at).split('T')[0] : this._todayISO();

        const titleInput = document.getElementById('man-form-title');
        if (titleInput) titleInput.value = item.title || item.file_name || '';

        this._setSelectValueSafe('man-form-category', item.category, 'คู่มือการปฏิบัติงาน (SOP)');

        const sizeInput = document.getElementById('man-form-size');
        if (sizeInput) sizeInput.value = item.file_size || '';

        const uploaderInput = document.getElementById('man-form-uploader');
        if (uploaderInput) uploaderInput.value = item.uploaded_by || item.author || '';

        const rawUrl = (item.file_url && item.file_url !== '#') ? item.file_url : '';
        if (window.AttachmentManager && typeof window.AttachmentManager.setDropzoneValue === 'function') {
            if (rawUrl) {
                window.AttachmentManager.setDropzoneValue('man', rawUrl, item.title || item.file_name || 'ไฟล์คู่มือ SOP', false);
            } else {
                window.AttachmentManager.resetDropzone('man', true, false);
            }
        } else {
            const urlInput = document.getElementById('man-form-url');
            if (urlInput) urlInput.value = rawUrl;
        }

        window.App.openModal('modal-doc-manual');
    }

    async saveManualDoc() {
        if (this.isSavingManual) return;
        const form = document.getElementById('form-doc-manual');
        if (!form || !form.checkValidity()) {
            if (form) form.reportValidity();
            return;
        }

        const manTitle = document.getElementById('man-form-title')?.value?.trim() || '';
        if (!manTitle) {
            Swal.fire({ icon: 'warning', title: 'กรุณากรอกชื่อเอกสารคู่มือ' });
            return;
        }

        const fileUrl = (window.AttachmentManager && typeof window.AttachmentManager.getDropzoneValue === 'function')
            ? (window.AttachmentManager.getDropzoneValue('man') || '')
            : (document.getElementById('man-form-url')?.value?.trim() || '');

        if (!fileUrl) {
            Swal.fire({
                icon: 'warning',
                title: 'กรุณาแนบไฟล์หรือระบุลิงก์คู่มือ',
                text: 'กรุณาคลิกเลือกไฟล์ PDF/รูปภาพ/Word/Excel หรือกด "ลิงก์ URL หรือ Base64 Data แนบไฟล์"'
            });
            return;
        }

        this.isSavingManual = true;
        try {
            const uploaderName = document.getElementById('man-form-uploader')?.value?.trim() || (window.AuthService?.getCurrentUser()?.full_name) || 'แสงตะวัน ชาวเขา';
            const dateVal = document.getElementById('man-form-date')?.value || this._todayISO();
            const payload = {
                title: manTitle,
                category: document.getElementById('man-form-category')?.value || 'คู่มือการปฏิบัติงาน (SOP)',
                file_url: fileUrl,
                file_size: document.getElementById('man-form-size')?.value?.trim() || '-',
                uploaded_by: uploaderName,
                created_at: dateVal.includes('T') ? dateVal : `${dateVal}T00:00:00.000Z`
            };

            Swal.fire({ title: 'กำลังบันทึกคู่มือ...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

            let res;
            if (this.editingManualId) {
                res = await window.DataStore.update('treatment_manuals', this.editingManualId, payload);
                this.editingManualId = null;
            } else {
                res = await window.DataStore.insert('treatment_manuals', payload);
            }

            window.App.closeModal('modal-doc-manual');
            await this.loadData();

            if (res && res.savedSupabase) {
                Swal.fire({
                    icon: 'success',
                    title: 'บันทึกคู่มือสำเร็จ!',
                    html: '<span class="text-xs text-emerald-400 font-bold"><i class="fa-solid fa-cloud-arrow-up"></i> บันทึกลง Supabase Cloud เรียบร้อย</span>',
                    timer: 1800,
                    showConfirmButton: false
                });
            } else if (res && res.savedLocal && res.error) {
                Swal.fire({
                    icon: 'warning',
                    title: 'บันทึกคู่มือในเครื่อง (LocalStore) แล้ว',
                    html: `
                        <div class="text-left text-xs space-y-1.5 p-3 bg-slate-900 rounded border border-slate-800 text-slate-300">
                            <div class="text-amber-400 font-bold"><i class="fa-solid fa-triangle-exclamation"></i> ไม่สามารถบันทึกขึ้น Supabase Cloud ได้</div>
                            <div class="text-rose-400 font-mono text-[11px]"><strong>สาเหตุ:</strong> ${this._esc(res.error)}</div>
                            <div class="text-slate-400 text-[11px] pt-1 border-t border-slate-800">ระบบได้บันทึกคู่มือไว้ในเครื่องให้อัตโนมัติ และแสดงผลในตารางเรียบร้อย</div>
                        </div>
                    `,
                    confirmButtonText: 'รับทราบ',
                    confirmButtonColor: '#10b981'
                });
            } else {
                Swal.fire({ icon: 'success', title: 'บันทึกสำเร็จ!', timer: 1500, showConfirmButton: false });
            }
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'เกิดข้อผิดพลาด', text: err.message });
        } finally {
            this.isSavingManual = false;
        }
    }

    async deleteManualDoc(id) {
        const result = await Swal.fire({
            title: 'ยืนยันการลบคู่มือระบบบำบัด?',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#ef4444',
            cancelButtonColor: '#334155',
            confirmButtonText: 'ลบคู่มือ',
            cancelButtonText: 'ยกเลิก'
        });

        if (result.isConfirmed) {
            await window.DataStore.delete('treatment_manuals', id);
            Swal.fire({ icon: 'success', title: 'ลบสำเร็จ', timer: 1200, showConfirmButton: false });
            await this.loadData();
        }
    }

    renderManualsTable(list) {
        const tbody = document.getElementById('table-doc-manuals-body');
        if (!tbody) return;

        const safeList = Array.isArray(list) ? list : [];
        const totalItems = safeList.length;

        if (totalItems === 0) {
            tbody.innerHTML = `<tr><td colspan="6" class="text-center py-8 text-slate-500">ไม่พบคู่มือระบบบำบัดในระบบ</td></tr>`;
            const tfoot = document.getElementById('table-doc-manuals-foot');
            if (tfoot) tfoot.innerHTML = '';

            if (window.App && window.App.renderPagination) {
                window.App.renderPagination({
                    containerId: 'pagination-doc-manuals',
                    totalItems: 0,
                    currentPage: 1,
                    pageSize: this.pageSize,
                    summaryCards: [
                        { title: 'คู่มือระบบบำบัดทั้งหมด', value: '0 เล่ม', subText: 'คู่มือมาตรฐาน SOP', icon: 'fa-solid fa-book', color: 'cyan' },
                        { title: 'คู่มือปฏิบัติงาน / คุณภาพน้ำ', value: '0 เล่ม', subText: 'SOP & Lab Manual', icon: 'fa-solid fa-book-bookmark', color: 'blue' },
                        { title: 'ซ่อมบำรุง / แผนฉุกเฉิน', value: '0 เล่ม', subText: 'PM & Emergency Plan', icon: 'fa-solid fa-shield-halved', color: 'amber' },
                        { title: 'มีไฟล์พร้อมเปิดอ่าน', value: '0%', subText: '0 จาก 0 เล่ม', icon: 'fa-solid fa-book-open-reader', color: 'emerald' }
                    ]
                });
            }
            return;
        }

        const isAll = this.pageSize === 'all' || parseInt(this.pageSize, 10) >= 99999;
        const actualPageSize = isAll ? totalItems : (parseInt(this.pageSize, 10) || 10);
        const totalPages = isAll ? 1 : Math.max(1, Math.ceil(totalItems / actualPageSize));
        if (this.manualCurrentPage > totalPages) this.manualCurrentPage = totalPages;
        if (this.manualCurrentPage < 1) this.manualCurrentPage = 1;

        const startIndex = (this.manualCurrentPage - 1) * actualPageSize;
        const pageItems = isAll ? safeList : safeList.slice(startIndex, startIndex + actualPageSize);
        const isAdmin = window.AuthService ? window.AuthService.isAdmin() : true;

        tbody.innerHTML = pageItems.map((item, idx) => {
            const globalIdx = startIndex + idx + 1;
            const fileInfo = this.getFileTypeInfo(item.file_url, item.title || item.file_name);
            const isDocDownload = fileInfo.type === 'word' || fileInfo.type === 'excel';
            const safeDisplayTitle = this._esc(item.title || item.file_name || '-');
            const displaySize = this._esc(item.file_size || '-');
            const displayUploader = this._esc(item.uploaded_by || item.author || '-');
            const safeId = this._esc(item.id);

            return `
                <tr>
                    <td class="text-slate-400 font-mono text-xs text-center">${globalIdx}</td>
                    <td class="font-semibold text-white">
                        <div class="flex items-center gap-2">
                            <i class="${fileInfo.icon} text-base shrink-0"></i>
                            <span class="truncate max-w-[320px] md:max-w-[450px]" title="${safeDisplayTitle}">${safeDisplayTitle}</span>
                            <span class="text-[10px] px-1.5 py-0.5 rounded font-mono font-bold uppercase ${fileInfo.badgeClass} shrink-0">${this._esc(fileInfo.badgeText)}</span>
                        </div>
                    </td>
                    <td><span class="badge badge-purple">${this._esc(item.category || 'คู่มือการปฏิบัติงาน (SOP)')}</span></td>
                    <td class="font-mono text-xs text-slate-300 whitespace-nowrap">${displaySize}</td>
                    <td class="text-xs text-slate-300 whitespace-nowrap">${displayUploader}</td>
                    <td>
                        <div class="flex items-center gap-1.5 whitespace-nowrap">
                            <button type="button" onclick="window.DocumentsModule.openManualFileById('${safeId}')" class="btn btn-secondary btn-icon btn-sm" title="${isDocDownload ? 'ดาวน์โหลดคู่มือ' : 'เปิดอ่านคู่มือ'}">
                                <i class="${isDocDownload ? 'fa-solid fa-download text-emerald-400' : 'fa-solid fa-book-open text-emerald-400'}"></i>
                            </button>
                            <button type="button" class="btn btn-secondary btn-icon btn-sm" onclick="window.DocumentsModule.openEditManualModal('${safeId}')" title="แก้ไข">
                                <i class="fa-solid fa-pen text-emerald-400"></i>
                            </button>
                            ${isAdmin ? `
                            <button type="button" class="btn btn-danger btn-icon btn-sm" onclick="window.DocumentsModule.deleteManualDoc('${safeId}')" title="ลบ">
                                <i class="fa-solid fa-trash"></i>
                            </button>
                            ` : ''}
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

        const sopCount = safeList.filter(m => {
            const c = String(m.category || '').toLowerCase();
            return c.includes('sop') || c.includes('ปฏิบัติงาน') || c.includes('คุณภาพ');
        }).length;
        const maintEmergCount = totalItems - sopCount;
        const withFileCount = safeList.filter(m => m.file_url && String(m.file_url).trim() !== '' && m.file_url !== '#').length;
        const withFilePct = Math.round((withFileCount / totalItems) * 100);

        const tfoot = document.getElementById('table-doc-manuals-foot');
        if (tfoot) {
            tfoot.innerHTML = `
                <tr class="table-summary-row border-t-2 border-emerald-500/50">
                    <td class="text-center font-bold text-emerald-400 py-3.5"><i class="fa-solid fa-calculator"></i> รวม</td>
                    <td colspan="2" class="font-bold text-emerald-300 py-3.5">
                        <span class="inline-flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span> ผลรวมทั้งสิ้น (${totalItems.toLocaleString()} เล่ม):</span>
                    </td>
                    <td colspan="3" class="text-xs text-slate-300 py-3.5">SOP/คุณภาพน้ำ: <strong class="text-cyan-400">${sopCount}</strong> • ซ่อมบำรุง/แผนฉุกเฉิน: <strong class="text-amber-400">${maintEmergCount}</strong> • แนบไฟล์แล้ว ${withFilePct}%</td>
                </tr>
            `;
        }

        const summaryCards = [
            {
                title: 'คู่มือระบบบำบัด (SOP) ทั้งหมด',
                value: `${totalItems.toLocaleString()} เล่ม`,
                subText: 'คลังคู่มือมาตรฐาน รพ.',
                icon: 'fa-solid fa-book',
                color: 'cyan'
            },
            {
                title: 'คู่มือปฏิบัติงาน / คุณภาพน้ำ',
                value: `${sopCount.toLocaleString()} เล่ม`,
                subText: 'มาตรฐานการเดินระบบ & ตรวจวัด',
                icon: 'fa-solid fa-book-bookmark',
                color: 'blue'
            },
            {
                title: 'คู่มือซ่อมบำรุง / แผนฉุกเฉิน',
                value: `${maintEmergCount.toLocaleString()} เล่ม`,
                subText: 'การดูแลเครื่องจักรและแผนตอบโต้',
                icon: 'fa-solid fa-shield-halved',
                color: 'amber'
            },
            {
                title: 'เอกสารที่มีไฟล์พร้อมเปิดอ่าน',
                value: `${withFilePct}% (${withFileCount}/${totalItems})`,
                subText: 'จัดเก็บบนฐานข้อมูลระบบ',
                icon: 'fa-solid fa-book-open-reader',
                color: 'emerald'
            }
        ];

        if (window.App && window.App.renderPagination) {
            window.App.renderPagination({
                containerId: 'pagination-doc-manuals',
                totalItems: totalItems,
                currentPage: this.manualCurrentPage,
                pageSize: this.pageSize,
                summaryCards: summaryCards,
                onPageChange: (p) => {
                    this.manualCurrentPage = p;
                    this.renderManualsTable(this.filteredManuals);
                },
                onPageSizeChange: (s) => {
                    this.pageSize = s;
                    this.reportCurrentPage = 1;
                    this.manualCurrentPage = 1;
                    const sizeEl = document.getElementById('filter-docs-page-size');
                    if (sizeEl) sizeEl.value = String(s);
                    this.renderReportsTable(this.filteredReports);
                    this.renderManualsTable(this.filteredManuals);
                }
            });
        }
    }

    // ==========================================
    // 3. Preview & Export
    // ==========================================
    _buildExportRows() {
        if (this.activeTab === 'manuals') {
            return {
                sheetName: 'คู่มือระบบบำบัด',
                filePrefix: 'คู่มือระบบบำบัด_รพ.๕๐พรรษา',
                rows: this.filteredManuals.map((m, idx) => ({
                    'ลำดับ': idx + 1,
                    'ชื่อคู่มือเอกสาร': m.title || m.file_name || '-',
                    'หมวดหมู่คู่มือ': m.category || '-',
                    'ขนาดไฟล์': m.file_size || '-',
                    'ผู้อัปโหลด': m.uploaded_by || m.author || '-',
                    'วันที่สร้าง': (m.created_at || '').split('T')[0] || '-'
                }))
            };
        }
        return {
            sheetName: 'คลังรายงาน',
            filePrefix: 'คลังรายงานระบบบำบัด_รพ.๕๐พรรษา',
            rows: this.filteredReports.map((r, idx) => ({
                'ลำดับ': idx + 1,
                'วันที่เอกสาร': (r.report_date || '').split('T')[0] || '-',
                'ชื่อเรื่องรายงาน': r.title || r.doc_title || '-',
                'หมวดหมู่': r.category || r.doc_type || '-',
                'ขนาดไฟล์': r.file_size || '-',
                'ผู้อัปโหลด': r.uploaded_by || r.uploader || '-'
            }))
        };
    }

    exportExcel() {
        const { sheetName, filePrefix, rows } = this._buildExportRows();
        if (!rows.length) {
            Swal.fire({ icon: 'info', title: 'ไม่มีข้อมูลสำหรับส่งออก' });
            return;
        }
        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.json_to_sheet(rows);
        XLSX.utils.book_append_sheet(wb, ws, sheetName);
        XLSX.writeFile(wb, `${filePrefix}_${this._todayISO()}.xlsx`);
        Swal.fire({ icon: 'success', title: 'ส่งออก Excel สำเร็จ!', timer: 1200, showConfirmButton: false });
    }

    exportCSV() {
        const { filePrefix, rows } = this._buildExportRows();
        if (!rows.length) {
            Swal.fire({ icon: 'info', title: 'ไม่มีข้อมูลสำหรับส่งออก' });
            return;
        }
        window.ExportImportModule.exportModuleCSV(filePrefix, rows);
    }

    exportPDF() {
        window.print();
    }

    previewData() {
        const isManual = this.activeTab === 'manuals';
        const list = isManual ? this.filteredManuals : this.filteredReports;
        const rowsHtml = list.slice(0, 10).map((item, i) => `
            <tr class="text-[11px] border-b border-slate-800">
                <td class="p-1.5 text-center text-slate-400 font-mono">${i + 1}</td>
                <td class="p-1.5 text-white font-medium">${this._esc(item.title || item.doc_title || item.file_name || '-')}</td>
                <td class="p-1.5 text-cyan-300">${this._esc(item.category || item.doc_type || '-')}</td>
                <td class="p-1.5 text-slate-300 font-mono">${this._esc(item.file_size || '-')}</td>
                <td class="p-1.5 text-slate-300">${this._esc(item.uploaded_by || item.author || item.uploader || '-')}</td>
            </tr>
        `).join('');

        Swal.fire({
            title: `<div class="text-base font-bold text-white"><i class="fa-solid fa-eye text-cyan-400"></i> พรีวิว${isManual ? 'คู่มือระบบบำบัด (SOP)' : 'คลังจัดเก็บรายงาน'} (${list.length} รายการ)</div>`,
            html: `
                <div class="text-left max-h-64 overflow-y-auto border border-slate-800 rounded bg-slate-950/60">
                    <table class="w-full text-left">
                        <thead class="text-[10px] text-slate-400 bg-slate-900/80 border-b border-slate-800 sticky top-0">
                            <tr><th class="p-1.5 text-center">#</th><th class="p-1.5">ชื่อเอกสาร</th><th class="p-1.5">หมวดหมู่</th><th class="p-1.5">ขนาด</th><th class="p-1.5">ผู้อัปโหลด</th></tr>
                        </thead>
                        <tbody>${rowsHtml || '<tr><td colspan="5" class="text-center py-4 text-slate-500">ไม่พบข้อมูลตามตัวกรอง</td></tr>'}</tbody>
                    </table>
                </div>
            `,
            width: '720px',
            showCancelButton: true,
            confirmButtonText: '<i class="fa-solid fa-file-excel"></i> ส่งออก Excel',
            cancelButtonText: 'ปิด',
            confirmButtonColor: '#10b981',
            cancelButtonColor: '#334155'
        }).then(res => {
            if (res.isConfirmed) this.exportExcel();
        });
    }
}

window.DocumentsModule = new DocumentsModule();
