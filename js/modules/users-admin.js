/**
 * ============================================================================
 * ระบบจัดการระบบบำบัดน้ำเสีย โรงพยาบาล ๕๐ พรรษา มหาวชิราลงกรณ (SPA)
 * USERS-ADMIN.JS - จัดการบัญชีผู้ใช้งานและสิทธิ์เข้าถึง (User & Role Management - Admin Only)
 * ============================================================================
 */

class UsersAdminModule {
    constructor() {
        this.items = [];
        this.filteredItems = [];
        this.editingId = null;
        this.sortField = 'username';
        this.sortDir = 'asc';
        this.currentPage = 1;
        this.pageSize = 10;
        this.searchKeyword = '';
        this.eventsBound = false;
        this.isSaving = false;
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

    _isSuperAdminUser(user) {
        if (!user || !user.username) return false;
        const primary = (window.APP_CONFIG && window.APP_CONFIG.superAdmin && window.APP_CONFIG.superAdmin.username) || 'Sangtawan';
        return String(user.username).trim().toLowerCase() === String(primary).trim().toLowerCase();
    }

    _roleMeta(role) {
        const r = String(role || 'user').toLowerCase();
        if (r === 'admin') {
            return {
                label: 'Admin (ผู้ดูแลระบบ)',
                icon: 'fa-solid fa-shield-halved text-amber-400',
                badgeClass: 'bg-amber-950/80 text-amber-300 border border-amber-600/60'
            };
        }
        if (r === 'technician') {
            return {
                label: 'Technician (ช่างเทคนิค)',
                icon: 'fa-solid fa-screwdriver-wrench text-emerald-400',
                badgeClass: 'bg-emerald-950/80 text-emerald-300 border border-emerald-600/60'
            };
        }
        if (r === 'inspector') {
            return {
                label: 'Inspector (ผู้ตรวจสอบ)',
                icon: 'fa-solid fa-clipboard-check text-purple-400',
                badgeClass: 'bg-purple-950/80 text-purple-300 border border-purple-600/60'
            };
        }
        return {
            label: 'User (ผู้ใช้งานทั่วไป)',
            icon: 'fa-solid fa-user text-cyan-400',
            badgeClass: 'bg-blue-950/80 text-cyan-300 border border-cyan-700/60'
        };
    }

    _todayISO() {
        return (window.App && typeof window.App.getLocalDateISO === 'function')
            ? window.App.getLocalDateISO()
            : new Date().toISOString().split('T')[0];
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

    async init() {
        this.bindEvents();
        await this.loadData();
    }

    bindEvents() {
        if (this.eventsBound) return;
        this.eventsBound = true;

        if (window.App && window.App.bindTableSorting) {
            window.App.bindTableSorting('table-users-body', this, 'username', 'asc');
        }

        const btnAdd = document.getElementById('btn-add-user');
        if (btnAdd) btnAdd.addEventListener('click', () => this.openAddModal());

        const btnAutoGen = document.getElementById('btn-users-auto-gen');
        if (btnAutoGen) btnAutoGen.addEventListener('click', () => this.openAddModal());

        const searchInput = document.getElementById('search-users');
        if (searchInput) {
            searchInput.addEventListener('input', (e) => this.filterList(e.target.value));
        }

        const pageSizeEl = document.getElementById('filter-users-page-size');
        if (pageSizeEl) {
            this.pageSize = pageSizeEl.value === 'all' ? 'all' : (parseInt(pageSizeEl.value, 10) || 10);
        }

        const form = document.getElementById('form-user-admin');
        if (form) {
            form.addEventListener('submit', (e) => {
                e.preventDefault();
                this.saveData();
            });
        }

        const filterIds = [
            'filter-users-search', 'filter-users-category', 'filter-users-building',
            'filter-users-start-date', 'filter-users-end-date', 'filter-users-year',
            'filter-users-month', 'filter-users-sort-order', 'filter-users-page-size'
        ];
        filterIds.forEach(id => {
            const el = document.getElementById(id);
            if (!el) return;
            el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => {
                if (id === 'filter-users-page-size') {
                    this.pageSize = el.value === 'all' ? 'all' : (parseInt(el.value, 10) || 10);
                }
                if (id === 'filter-users-search') {
                    this.searchKeyword = el.value;
                }
                this.currentPage = 1;
                this.applyFilters();
            });
        });

        const pillAll = document.getElementById('pill-users-all');
        if (pillAll) pillAll.addEventListener('click', () => this.resetFilters());

        const pillYear = document.getElementById('pill-users-this-year');
        if (pillYear) pillYear.addEventListener('click', () => {
            const currentYearBE = String(new Date().getFullYear() + 543);
            const sDate = document.getElementById('filter-users-start-date'); if (sDate) sDate.value = '';
            const eDate = document.getElementById('filter-users-end-date'); if (eDate) eDate.value = '';
            const fm = document.getElementById('filter-users-month'); if (fm) fm.value = 'all';
            this._setSelectValueSafe('filter-users-year', currentYearBE, 'all');
            this.setActivePill('pill-users-this-year');
            this.currentPage = 1;
            this.applyFilters();
        });

        const pillMonth = document.getElementById('pill-users-this-month');
        if (pillMonth) pillMonth.addEventListener('click', () => {
            const now = new Date();
            const sDate = document.getElementById('filter-users-start-date'); if (sDate) sDate.value = '';
            const eDate = document.getElementById('filter-users-end-date'); if (eDate) eDate.value = '';
            this._setSelectValueSafe('filter-users-year', String(now.getFullYear() + 543), 'all');
            const fm = document.getElementById('filter-users-month'); if (fm) fm.value = String(now.getMonth() + 1);
            this.setActivePill('pill-users-this-month');
            this.currentPage = 1;
            this.applyFilters();
        });

        const pillToday = document.getElementById('pill-users-today');
        if (pillToday) pillToday.addEventListener('click', () => {
            const todayIso = this._todayISO();
            const sDate = document.getElementById('filter-users-start-date'); if (sDate) sDate.value = todayIso;
            const eDate = document.getElementById('filter-users-end-date'); if (eDate) eDate.value = todayIso;
            const fy = document.getElementById('filter-users-year'); if (fy) fy.value = 'all';
            const fm = document.getElementById('filter-users-month'); if (fm) fm.value = 'all';
            this.setActivePill('pill-users-today');
            this.currentPage = 1;
            this.applyFilters();
        });

        // Universal Dropzone สำหรับรูปโปรไฟล์ / เอกสารผู้ใช้งาน
        if (window.AttachmentManager && typeof window.AttachmentManager.bindUniversalDropzone === 'function') {
            window.AttachmentManager.bindUniversalDropzone('user');
        }
    }

    setActivePill(activeId) {
        ['pill-users-all', 'pill-users-this-year', 'pill-users-this-month', 'pill-users-today'].forEach(id => {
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
        const s = document.getElementById('filter-users-search'); if (s) s.value = '';
        const su = document.getElementById('search-users'); if (su) su.value = '';
        const c = document.getElementById('filter-users-category'); if (c) c.value = 'all';
        const b = document.getElementById('filter-users-building'); if (b) b.value = 'all';
        const sd = document.getElementById('filter-users-start-date'); if (sd) sd.value = '';
        const ed = document.getElementById('filter-users-end-date'); if (ed) ed.value = '';
        const fy = document.getElementById('filter-users-year'); if (fy) fy.value = 'all';
        const fm = document.getElementById('filter-users-month'); if (fm) fm.value = 'all';
        this.searchKeyword = '';
        this.currentPage = 1;
        this.setActivePill('pill-users-all');
        this.applyFilters();
    }

    async loadData() {
        let dbUsers = await window.DataStore.getAll('users');
        if (!Array.isArray(dbUsers)) dbUsers = [];

        const primaryAdminUsername = (window.APP_CONFIG && window.APP_CONFIG.superAdmin && window.APP_CONFIG.superAdmin.username) || 'Sangtawan';
        const hasPrimary = dbUsers.some(u => (u.username || '').toLowerCase() === primaryAdminUsername.toLowerCase());

        if (!hasPrimary) {
            const defaultPrimary = {
                id: 'u-001',
                username: primaryAdminUsername,
                password_hash: window.APP_CONFIG?.superAdmin?.defaultPassword || 'admin1234',
                full_name: window.APP_CONFIG?.superAdmin?.fullName || 'แสงตะวัน ชาวเขา',
                role: 'admin',
                department: 'หัวหน้ากลุ่มงานบริหารสิ่งแวดล้อม',
                status: 'active',
                created_at: new Date().toISOString()
            };
            this.items = [defaultPrimary, ...dbUsers];
        } else {
            this.items = dbUsers;
        }

        // เติมหน่วยงานที่พบลง dropdown ตัวกรอง
        const deptSelect = document.getElementById('filter-users-building');
        if (deptSelect) {
            const existing = new Set(Array.from(deptSelect.options).map(o => o.value));
            this.items.forEach(u => {
                const d = (u.department || '').trim();
                if (d && !existing.has(d)) {
                    const opt = document.createElement('option');
                    opt.value = d;
                    opt.textContent = d;
                    deptSelect.appendChild(opt);
                    existing.add(d);
                }
            });
        }

        this.applyFilters();
    }

    applyFilters() {
        let list = [...this.items];
        const searchInputVal = document.getElementById('filter-users-search')?.value || document.getElementById('search-users')?.value || '';
        const searchVal = (this.searchKeyword || searchInputVal).trim().toLowerCase();
        const roleVal = document.getElementById('filter-users-category')?.value || 'all';
        const deptVal = document.getElementById('filter-users-building')?.value || 'all';
        const startDate = document.getElementById('filter-users-start-date')?.value || '';
        const endDate = document.getElementById('filter-users-end-date')?.value || '';
        const yearVal = document.getElementById('filter-users-year')?.value || 'all';
        const monthVal = document.getElementById('filter-users-month')?.value || 'all';
        const sortOrder = document.getElementById('filter-users-sort-order')?.value || '';

        if (searchVal) {
            list = list.filter(item =>
                (item.username && String(item.username).toLowerCase().includes(searchVal)) ||
                (item.full_name && String(item.full_name).toLowerCase().includes(searchVal)) ||
                (item.department && String(item.department).toLowerCase().includes(searchVal)) ||
                (item.role && String(item.role).toLowerCase().includes(searchVal))
            );
        }

        if (roleVal && roleVal !== 'all') {
            list = list.filter(item => String(item.role || 'user').toLowerCase() === roleVal.toLowerCase());
        }

        if (deptVal && deptVal !== 'all') {
            const target = deptVal.trim().toLowerCase();
            list = list.filter(item => String(item.department || '').trim().toLowerCase().includes(target));
        }

        const hasDateFilter = Boolean(startDate || endDate || (yearVal && yearVal !== 'all') || (monthVal && monthVal !== 'all'));
        if (hasDateFilter && window.App && window.App.matchDateFilter) {
            const df = { startDate, endDate, year: yearVal, month: monthVal };
            list = list.filter(item => window.App.matchDateFilter(item.created_at, df));
        }

        if (sortOrder === 'name_asc') {
            this.sortField = 'username';
            this.sortDir = 'asc';
        } else if (sortOrder === 'name_desc') {
            this.sortField = 'username';
            this.sortDir = 'desc';
        } else if (sortOrder === 'date_desc') {
            this.sortField = 'created_at';
            this.sortDir = 'desc';
        } else if (sortOrder === 'date_asc') {
            this.sortField = 'created_at';
            this.sortDir = 'asc';
        }

        if (window.App && window.App.sortData) {
            list = window.App.sortData(list, this.sortField, this.sortDir);
            window.App.updateTableSortUI('table-users-body', this.sortField, this.sortDir);
        }

        const badge = document.getElementById('users-total-count-badge');
        if (badge) badge.textContent = list.length.toLocaleString('th-TH');

        this.filteredItems = list;
        this.renderTable(this.filteredItems);
    }

    openAddModal() {
        this.editingId = null;
        const form = document.getElementById('form-user-admin');
        const title = document.getElementById('modal-user-title');
        if (!form) return;

        form.reset();
        if (title) title.innerHTML = '<i class="fa-solid fa-user-plus text-emerald-400"></i> เพิ่มผู้ใช้งานระบบใหม่';

        const usernameInput = document.getElementById('uadm-form-username');
        if (usernameInput) usernameInput.disabled = false;

        const passInput = document.getElementById('uadm-form-password');
        if (passInput) {
            passInput.value = '';
            passInput.placeholder = 'กำหนดรหัสผ่านสำหรับเข้าสู่ระบบ';
        }
        const passStar = document.getElementById('uadm-password-req-star');
        if (passStar) passStar.style.display = 'inline';

        const roleSelect = document.getElementById('uadm-form-role');
        if (roleSelect) roleSelect.value = 'user';

        const statusSelect = document.getElementById('uadm-form-status');
        if (statusSelect) statusSelect.value = 'active';

        const deptInput = document.getElementById('uadm-form-department');
        if (deptInput) deptInput.value = 'หน่วยบำบัดน้ำเสีย';

        if (window.AttachmentManager && typeof window.AttachmentManager.resetDropzone === 'function') {
            window.AttachmentManager.resetDropzone('user', true, false);
        }

        window.App.openModal('modal-user-admin');
    }

    openEditModal(id) {
        const item = this.items.find(x => String(x.id) === String(id));
        if (!item) return;

        this.editingId = item.id;
        const title = document.getElementById('modal-user-title');
        if (title) title.innerHTML = '<i class="fa-solid fa-user-pen text-purple-400"></i> แก้ไขข้อมูลผู้ใช้งาน';

        const usernameInput = document.getElementById('uadm-form-username');
        if (usernameInput) {
            usernameInput.value = item.username || '';
            usernameInput.disabled = this._isSuperAdminUser(item);
        }

        const passInput = document.getElementById('uadm-form-password');
        if (passInput) {
            passInput.value = '';
            passInput.placeholder = 'เว้นว่างไว้หากไม่ต้องการเปลี่ยนรหัสผ่าน';
        }
        const passStar = document.getElementById('uadm-password-req-star');
        if (passStar) passStar.style.display = 'none';

        const fullnameInput = document.getElementById('uadm-form-fullname');
        if (fullnameInput) fullnameInput.value = item.full_name || '';

        this._setSelectValueSafe('uadm-form-role', item.role, 'user');
        const deptInput = document.getElementById('uadm-form-department');
        if (deptInput) deptInput.value = item.department || 'หน่วยบำบัดน้ำเสีย';
        this._setSelectValueSafe('uadm-form-status', item.status, 'active');

        const rawImage = item.image_url || '';
        if (window.AttachmentManager && typeof window.AttachmentManager.setDropzoneValue === 'function') {
            if (rawImage) {
                window.AttachmentManager.setDropzoneValue('user', rawImage, item.username || 'โปรไฟล์ผู้ใช้', false);
            } else {
                window.AttachmentManager.resetDropzone('user', true, false);
            }
        } else {
            const imgInput = document.getElementById('uadm-form-image');
            if (imgInput) imgInput.value = rawImage;
        }

        window.App.openModal('modal-user-admin');
    }

    async saveUser() {
        return this.saveData();
    }

    async saveData() {
        if (this.isSaving) return;
        const form = document.getElementById('form-user-admin');
        if (!form || !form.checkValidity()) {
            if (form) form.reportValidity();
            return;
        }

        const usernameVal = (document.getElementById('uadm-form-username')?.value || '').trim();
        const passwordVal = (document.getElementById('uadm-form-password')?.value || '').trim();
        const fullnameVal = (document.getElementById('uadm-form-fullname')?.value || '').trim();
        const roleVal = document.getElementById('uadm-form-role')?.value || 'user';
        const deptVal = (document.getElementById('uadm-form-department')?.value || '').trim() || 'หน่วยบำบัดน้ำเสีย';
        const statusVal = document.getElementById('uadm-form-status')?.value || 'active';

        if (!usernameVal || !fullnameVal) {
            Swal.fire({ icon: 'warning', title: 'กรุณากรอกข้อมูลให้ครบถ้วน', text: 'ต้องระบุชื่อผู้ใช้งานและชื่อ-นามสกุล' });
            return;
        }

        // บังคับรหัสผ่านเมื่อสร้างผู้ใช้ใหม่
        if (!this.editingId && !passwordVal) {
            Swal.fire({ icon: 'warning', title: 'กรุณากำหนดรหัสผ่าน', text: 'สำหรับการสร้างบัญชีผู้ใช้ใหม่ กรุณากรอกรหัสผ่านอย่างน้อย 4 ตัวอักษร' });
            return;
        }

        // ตรวจสอบ username ซ้ำ (ทั้งเพิ่มใหม่และแก้ไข โดยยกเว้นตัวเอง)
        const duplicate = this.items.some(u =>
            String(u.username || '').trim().toLowerCase() === usernameVal.toLowerCase() &&
            (!this.editingId || String(u.id) !== String(this.editingId))
        );
        if (duplicate) {
            Swal.fire({ icon: 'warning', title: 'ชื่อผู้ใช้นี้มีในระบบแล้ว', text: 'กรุณาตั้งชื่อผู้ใช้ใหม่ที่ไม่ซ้ำกัน' });
            return;
        }

        this.isSaving = true;
        try {
            const imageVal = (window.AttachmentManager && typeof window.AttachmentManager.getDropzoneValue === 'function')
                ? (window.AttachmentManager.getDropzoneValue('user') || null)
                : (document.getElementById('uadm-form-image')?.value?.trim() || null);

            const payload = {
                username: usernameVal,
                full_name: fullnameVal,
                role: roleVal,
                department: deptVal,
                status: statusVal,
                image_url: imageVal
            };

            if (passwordVal) {
                payload.password_hash = passwordVal;
            }

            Swal.fire({ title: 'กำลังบันทึกข้อมูลผู้ใช้...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

            let res;
            if (this.editingId) {
                // ป้องกันการลดสิทธิ์หรือปิดบัญชี Super Admin หลัก
                const editingItem = this.items.find(x => String(x.id) === String(this.editingId));
                if (editingItem && this._isSuperAdminUser(editingItem)) {
                    payload.role = 'admin';
                    payload.status = 'active';
                }
                res = await window.DataStore.update('users', this.editingId, payload);
            } else {
                payload.created_at = new Date().toISOString();
                res = await window.DataStore.insert('users', payload);
            }

            // อัปเดตเซสชันหากเป็นผู้ใช้ปัจจุบัน
            if (window.AuthService && window.AuthService.getCurrentUser()) {
                const cur = window.AuthService.getCurrentUser();
                if (
                    String(cur.username || '').toLowerCase() === usernameVal.toLowerCase() ||
                    (this.editingId && String(cur.id) === String(this.editingId))
                ) {
                    cur.full_name = fullnameVal;
                    cur.role = payload.role;
                    cur.department = deptVal;
                    if (imageVal) cur.image_url = imageVal;
                    window.AuthService.saveSession();
                    if (window.App && window.App.updateUserUI) {
                        window.App.updateUserUI();
                    }
                }
            }

            this.editingId = null;
            window.App.closeModal('modal-user-admin');
            await this.loadData();

            if (res && res.savedSupabase) {
                Swal.fire({
                    icon: 'success',
                    title: 'บันทึกสำเร็จ!',
                    html: '<span class="text-xs text-emerald-400 font-bold"><i class="fa-solid fa-cloud-arrow-up"></i> บันทึกลง Supabase Cloud เรียบร้อย</span>',
                    timer: 1500,
                    showConfirmButton: false
                });
            } else if (res && res.savedLocal && res.error) {
                Swal.fire({
                    icon: 'warning',
                    title: 'บันทึกข้อมูลผู้ใช้ในเครื่องแล้ว',
                    text: `ไม่สามารถซิงค์ขึ้น Cloud ได้: ${res.error}`,
                    confirmButtonColor: '#3b82f6'
                });
            } else {
                Swal.fire({ icon: 'success', title: 'บันทึกสำเร็จ!', timer: 1500, showConfirmButton: false });
            }
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'เกิดข้อผิดพลาด', text: err.message });
        } finally {
            this.isSaving = false;
        }
    }

    async changeRole(userId, newRole) {
        const item = this.items.find(x => String(x.id) === String(userId));
        if (!item) return;

        if (this._isSuperAdminUser(item)) {
            Swal.fire({ icon: 'warning', title: 'ไม่สามารถเปลี่ยนสิทธิ์ผู้ดูแลระบบหลักได้', text: 'บัญชี Sangtawan เป็น Primary Admin ของระบบ' });
            this.renderTable(this.filteredItems);
            return;
        }

        const roleInfo = this._roleMeta(newRole);
        const confirmRes = await Swal.fire({
            title: `เปลี่ยนสิทธิ์ผู้ใช้ "${item.username}"?`,
            html: `ต้องการเปลี่ยนสิทธิ์ของ <strong>${this._esc(item.full_name || item.username)}</strong> เป็น <strong>${this._esc(roleInfo.label)}</strong> หรือไม่?`,
            icon: 'question',
            showCancelButton: true,
            confirmButtonText: 'ยืนยันเปลี่ยนสิทธิ์',
            cancelButtonText: 'ยกเลิก',
            confirmButtonColor: newRole === 'admin' ? '#f59e0b' : '#3b82f6',
            cancelButtonColor: '#334155'
        });

        if (!confirmRes.isConfirmed) {
            this.renderTable(this.filteredItems);
            return;
        }

        Swal.fire({ title: 'กำลังปรับปรุงสิทธิ์...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

        try {
            await window.DataStore.update('users', item.id, { role: newRole });
            item.role = newRole;

            const cur = window.AuthService?.getCurrentUser();
            if (cur && (String(cur.id) === String(item.id) || String(cur.username || '').toLowerCase() === String(item.username || '').toLowerCase())) {
                cur.role = newRole;
                window.AuthService.saveSession();
                if (window.App && window.App.updateUserUI) {
                    window.App.updateUserUI();
                }
            }

            Swal.fire({
                icon: 'success',
                title: 'ปรับเปลี่ยนสิทธิ์สำเร็จ!',
                text: `ผู้ใช้ ${item.username} ได้รับสิทธิ์ ${roleInfo.label} เรียบร้อยแล้ว`,
                timer: 1800,
                showConfirmButton: false
            });

            await this.loadData();
        } catch (err) {
            Swal.fire({ icon: 'error', title: 'เกิดข้อผิดพลาด', text: err.message });
            this.renderTable(this.filteredItems);
        }
    }

    async deleteItem(id) {
        const item = this.items.find(x => String(x.id) === String(id));
        if (!item) return;

        if (this._isSuperAdminUser(item)) {
            Swal.fire({ icon: 'error', title: 'ไม่อนุญาตให้ลบบัญชี Super Admin หลัก' });
            return;
        }

        const result = await Swal.fire({
            title: 'ยืนยันการลบบัญชีผู้ใช้?',
            text: `ต้องการลบบัญชีผู้ใช้ "${item.username}" (${item.full_name || '-'}) ออกจากระบบหรือไม่?`,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#ef4444',
            cancelButtonColor: '#334155',
            confirmButtonText: 'ลบบัญชี',
            cancelButtonText: 'ยกเลิก'
        });

        if (result.isConfirmed) {
            await window.DataStore.delete('users', item.id);
            Swal.fire({ icon: 'success', title: 'ลบบัญชีเรียบร้อย', timer: 1500, showConfirmButton: false });
            await this.loadData();
        }
    }

    viewUserAttachment(id) {
        const item = this.items.find(x => String(x.id) === String(id));
        if (!item || !item.image_url) return;
        const resolved = (window.AttachmentManager && window.AttachmentManager.normalizeAttachments)
            ? window.AttachmentManager.normalizeAttachments(item.image_url)[0]
            : { data: item.image_url, type: 'image', name: item.username };
        if (resolved && window.AttachmentManager && window.AttachmentManager.openMediaViewer) {
            window.AttachmentManager.openMediaViewer(resolved);
        }
    }

    filterList(keyword) {
        this.searchKeyword = keyword || '';
        this.currentPage = 1;
        this.applyFilters();
    }

    renderTable(list) {
        const tbody = document.getElementById('table-users-body');
        if (!tbody) return;

        const safeList = Array.isArray(list) ? list : [];
        const totalItems = safeList.length;
        const activeCount = safeList.filter(item => String(item.status || 'active').toLowerCase() === 'active').length;
        const adminCount = safeList.filter(item => String(item.role || '').toLowerCase() === 'admin').length;
        const userCount = totalItems - adminCount;

        if (totalItems === 0) {
            tbody.innerHTML = `<tr><td colspan="7" class="text-center py-8 text-slate-500">ไม่พบรายชื่อผู้ใช้งาน</td></tr>`;
            const tfoot = document.getElementById('table-users-foot');
            if (tfoot) tfoot.innerHTML = '';

            if (window.App && window.App.renderPagination) {
                window.App.renderPagination({
                    containerId: 'pagination-users',
                    totalItems: 0,
                    currentPage: 1,
                    pageSize: this.pageSize,
                    summaryCards: [
                        { title: 'ผู้ใช้งานในระบบทั้งหมด', value: '0 บัญชี', subText: 'ตามตัวกรองที่เลือก', icon: 'fa-solid fa-users', color: 'cyan' },
                        { title: 'ผู้ดูแลระบบ (Admin) VS อื่นๆ', value: 'Admin: 0 / อื่นๆ: 0', subText: 'สัดส่วนสิทธิ์การเข้าถึง', icon: 'fa-solid fa-right-left', color: 'blue' },
                        { title: 'บัญชีพร้อมใช้งาน (ACTIVE)', value: '0 / 0 บัญชี', subText: 'อัตราใช้งานได้ 0.0%', icon: 'fa-solid fa-circle-check', color: 'emerald' },
                        { title: 'ผู้ใช้งานล่าสุด', value: '-', subText: 'ไม่พบบัญชีตามตัวกรอง', icon: 'fa-solid fa-user-shield', color: 'amber' }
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
        const hasNonPrimaryUsers = safeList.some(u => !this._isSuperAdminUser(u));

        // 7 columns matching <thead>:
        // 1.# | 2.ชื่อผู้ใช้งาน (Username) | 3.ชื่อ-นามสกุล | 4.บทบาท (Role) | 5.หน่วยงาน/กลุ่มงาน | 6.สถานะ | 7.จัดการ
        let rowsHtml = pageItems.map((item, idx) => {
            const globalIdx = startIndex + idx + 1;
            const isSuper = this._isSuperAdminUser(item);
            const roleVal = String(item.role || 'user').toLowerCase();
            const roleInfo = this._roleMeta(roleVal);
            const isActive = String(item.status || 'active').toLowerCase() === 'active';
            const safeId = this._esc(item.id);
            const hasImage = Boolean(item.image_url && String(item.image_url).trim());

            const roleColumnHtml = isSuper ? `
                <div class="flex flex-col gap-1">
                    <span class="badge ${roleInfo.badgeClass} py-1 px-2.5 text-xs font-semibold rounded-full inline-flex items-center gap-1.5 w-fit">
                        <i class="${roleInfo.icon}"></i> ${this._esc(roleInfo.label)}
                    </span>
                    <span class="text-[10px] text-emerald-400">ผู้ดูแลระบบหลัก (เต็มสิทธิ์ทุกเมนู)</span>
                </div>
            ` : `
                <div class="flex items-center gap-2 flex-wrap">
                    <select class="bg-slate-950 border border-slate-700 hover:border-slate-500 text-xs text-slate-200 rounded-lg px-2 py-1 focus:border-amber-400 focus:outline-none cursor-pointer transition shadow-sm font-medium" onchange="window.UsersAdminModule.changeRole('${safeId}', this.value)">
                        <option value="admin" ${roleVal === 'admin' ? 'selected' : ''}>🛡️ Admin (ผู้ดูแลระบบ)</option>
                        <option value="technician" ${roleVal === 'technician' ? 'selected' : ''}>🔧 Technician (ช่างเทคนิค)</option>
                        <option value="inspector" ${roleVal === 'inspector' ? 'selected' : ''}>📋 Inspector (ผู้ตรวจสอบ)</option>
                        <option value="user" ${roleVal === 'user' ? 'selected' : ''}>👤 User (ผู้ใช้งานทั่วไป)</option>
                    </select>
                </div>
            `;

            const statusBadge = isActive
                ? `<span class="badge badge-success text-xs"><i class="fa-solid fa-circle-check mr-1"></i>ใช้งานอยู่</span>`
                : `<span class="badge badge-danger text-xs"><i class="fa-solid fa-ban mr-1"></i>ปิดใช้งาน</span>`;

            const actionsControl = `
                <div class="flex items-center justify-center gap-1.5">
                    ${hasImage ? `
                        <button type="button" class="btn btn-outline btn-icon btn-sm text-cyan-400 hover:text-white" onclick="window.UsersAdminModule.viewUserAttachment('${safeId}')" title="ดูรูปโปรไฟล์/เอกสารแนบ">
                            <i class="fa-solid fa-paperclip"></i>
                        </button>
                    ` : ''}
                    <button type="button" class="btn btn-secondary btn-icon btn-sm text-purple-400 hover:text-purple-300 hover:bg-purple-950/40" onclick="window.UsersAdminModule.openEditModal('${safeId}')" title="แก้ไขข้อมูลผู้ใช้">
                        <i class="fa-solid fa-pen"></i>
                    </button>
                    ${!isSuper ? `
                        <button type="button" class="btn btn-danger btn-icon btn-sm text-rose-400 hover:text-rose-300 hover:bg-rose-950/40" onclick="window.UsersAdminModule.deleteItem('${safeId}')" title="ลบบัญชีผู้ใช้">
                            <i class="fa-solid fa-trash"></i>
                        </button>
                    ` : ''}
                </div>
            `;

            return `
                <tr class="hover:bg-slate-800/40 transition-colors">
                    <td class="text-slate-400 font-mono text-xs text-center font-bold">${globalIdx}</td>
                    <td class="font-bold text-white">
                        <div class="flex items-center gap-2 flex-wrap">
                            ${isSuper ? `
                                <span class="text-amber-400 text-sm">👑</span>
                                <span class="text-emerald-400 font-bold">${this._esc(item.username)}</span>
                                <span class="badge bg-emerald-950/80 text-emerald-300 border border-emerald-500/40 text-[10px] py-0.5 px-2 font-bold rounded-md">Primary Admin</span>
                            ` : `
                                <span class="text-white">${this._esc(item.username)}</span>
                            `}
                        </div>
                    </td>
                    <td class="text-slate-200 font-medium text-xs">${this._esc(item.full_name || '-')}</td>
                    <td>${roleColumnHtml}</td>
                    <td class="text-xs text-slate-300">${this._esc(item.department || '-')}</td>
                    <td class="text-center">${statusBadge}</td>
                    <td class="text-center">${actionsControl}</td>
                </tr>
            `;
        }).join('');

        if (!hasNonPrimaryUsers) {
            rowsHtml += `
                <tr>
                    <td colspan="7" class="text-center py-5 text-slate-400 text-xs italic bg-slate-900/30 border-t border-slate-800/60">
                        <i class="fa-solid fa-circle-info mr-1.5 text-cyan-400"></i> ยังไม่มีสมาชิกลงทะเบียนเพิ่มเติมในระบบ (มีเฉพาะ Admin หลัก Sangtawan)
                    </td>
                </tr>
            `;
        }

        tbody.innerHTML = rowsHtml;

        const tfoot = document.getElementById('table-users-foot');
        if (tfoot) {
            tfoot.innerHTML = `
                <tr class="table-summary-row border-t-2 border-emerald-500/50 bg-slate-950/40">
                    <td class="text-center font-bold text-emerald-400 py-3.5"><i class="fa-solid fa-calculator"></i> รวม</td>
                    <td colspan="2" class="font-bold text-emerald-300 py-3.5">
                        <span class="inline-flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span> ทั้งหมด (${totalItems.toLocaleString()} บัญชี)</span>
                    </td>
                    <td colspan="2" class="font-bold text-slate-300 py-3.5 text-xs">
                        <span class="badge bg-amber-950/70 text-amber-300 border border-amber-500/30 text-xs py-1 px-2.5 mr-1">Admin: ${adminCount}</span>
                        <span class="badge bg-blue-950/70 text-cyan-300 border border-cyan-500/30 text-xs py-1 px-2.5">ผู้ใช้/เจ้าหน้าที่: ${userCount}</span>
                    </td>
                    <td colspan="2" class="text-right py-3.5 pr-4">
                        <span class="badge badge-success text-xs py-1 px-2.5">พร้อมใช้งาน ${activeCount}/${totalItems}</span>
                    </td>
                </tr>
            `;
        }

        // คำนวณผู้ใช้งานล่าสุดจากข้อมูลจริง
        const latestUser = [...safeList].sort((a, b) => {
            const da = new Date(a.created_at || 0).getTime() || 0;
            const db = new Date(b.created_at || 0).getTime() || 0;
            return db - da;
        })[0];
        const latestName = latestUser ? (latestUser.full_name || latestUser.username) : '-';
        const latestSub = latestUser ? `@${latestUser.username} (${latestUser.role || 'user'})` : '-';

        const summaryCards = [
            {
                title: 'ผู้ใช้งานในระบบทั้งหมด',
                value: `${totalItems.toLocaleString()} บัญชี`,
                subText: 'ฐานข้อมูลผู้ใช้ระบบ รพ.',
                icon: 'fa-solid fa-users',
                color: 'cyan'
            },
            {
                title: 'ผู้ดูแลระบบ (Admin) VS เจ้าหน้าที่',
                value: `Admin: ${adminCount} / อื่นๆ: ${userCount}`,
                subText: 'สัดส่วนสิทธิ์การเข้าถึงข้อมูล',
                icon: 'fa-solid fa-right-left',
                color: 'blue'
            },
            {
                title: 'สถานะบัญชีพร้อมใช้งาน (ACTIVE)',
                value: `${activeCount} / ${totalItems} บัญชี`,
                subText: `อัตราใช้งานได้ ${((activeCount / totalItems) * 100).toFixed(1)}%`,
                icon: 'fa-solid fa-circle-check',
                color: 'emerald'
            },
            {
                title: 'ผู้ใช้งานล่าสุดในระบบ',
                value: latestName,
                subText: latestSub,
                icon: 'fa-solid fa-user-shield',
                color: 'amber'
            }
        ];

        if (window.App && window.App.renderPagination) {
            window.App.renderPagination({
                containerId: 'pagination-users',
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
                    const sizeEl = document.getElementById('filter-users-page-size');
                    if (sizeEl) sizeEl.value = String(s);
                    this.renderTable(this.filteredItems);
                }
            });
        }
    }

    _buildExportRows() {
        return this.filteredItems.map((u, idx) => ({
            'ลำดับ': idx + 1,
            'ชื่อผู้ใช้งาน (Username)': u.username || '-',
            'ชื่อ-นามสกุล': u.full_name || '-',
            'บทบาท (Role)': u.role || 'user',
            'หน่วยงาน/กลุ่มงาน': u.department || '-',
            'สถานะ': u.status || 'active',
            'วันที่สร้าง': (u.created_at || '').split('T')[0] || '-'
        }));
    }

    exportExcel() {
        const rows = this._buildExportRows();
        if (!rows.length) {
            Swal.fire({ icon: 'info', title: 'ไม่มีข้อมูลสำหรับส่งออก' });
            return;
        }
        const wb = XLSX.utils.book_new();
        const ws = XLSX.utils.json_to_sheet(rows);
        XLSX.utils.book_append_sheet(wb, ws, 'รายชื่อผู้ใช้งาน');
        XLSX.writeFile(wb, `รายชื่อผู้ใช้งานระบบ_รพ.๕๐พรรษา_${this._todayISO()}.xlsx`);
        Swal.fire({ icon: 'success', title: 'ส่งออก Excel สำเร็จ!', timer: 1200, showConfirmButton: false });
    }

    exportCSV() {
        const rows = this._buildExportRows();
        if (!rows.length) {
            Swal.fire({ icon: 'info', title: 'ไม่มีข้อมูลสำหรับส่งออก' });
            return;
        }
        window.ExportImportModule.exportModuleCSV('รายชื่อผู้ใช้งานระบบ_รพ.๕๐พรรษา', rows);
    }

    exportPDF() {
        window.print();
    }

    previewData() {
        const rowsHtml = this.filteredItems.slice(0, 15).map((u, i) => `
            <tr class="text-[11px] border-b border-slate-800">
                <td class="p-1.5 text-center text-slate-400 font-mono">${i + 1}</td>
                <td class="p-1.5 text-white font-bold">${this._esc(u.username)}</td>
                <td class="p-1.5 text-slate-200">${this._esc(u.full_name || '-')}</td>
                <td class="p-1.5 text-amber-300">${this._esc(u.role || 'user')}</td>
                <td class="p-1.5 text-slate-300">${this._esc(u.department || '-')}</td>
                <td class="p-1.5 text-center">${u.status === 'active' ? '<span class="badge badge-success text-[10px]">Active</span>' : '<span class="badge badge-danger text-[10px]">Inactive</span>'}</td>
            </tr>
        `).join('');

        Swal.fire({
            title: `<div class="text-base font-bold text-white"><i class="fa-solid fa-eye text-purple-400"></i> พรีวิวรายชื่อผู้ใช้งาน (${this.filteredItems.length} บัญชี)</div>`,
            html: `
                <div class="text-left max-h-64 overflow-y-auto border border-slate-800 rounded bg-slate-950/60">
                    <table class="w-full text-left">
                        <thead class="text-[10px] text-slate-400 bg-slate-900/80 border-b border-slate-800 sticky top-0">
                            <tr><th class="p-1.5 text-center">#</th><th class="p-1.5">Username</th><th class="p-1.5">ชื่อ-นามสกุล</th><th class="p-1.5">บทบาท</th><th class="p-1.5">หน่วยงาน</th><th class="p-1.5 text-center">สถานะ</th></tr>
                        </thead>
                        <tbody>${rowsHtml || '<tr><td colspan="6" class="text-center py-4 text-slate-500">ไม่พบข้อมูล</td></tr>'}</tbody>
                    </table>
                </div>
            `,
            width: '700px',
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

window.UsersAdminModule = new UsersAdminModule();
