/**
 * ============================================================================
 * ระบบจัดการระบบบำบัดน้ำเสีย โรงพยาบาล ๕๐ พรรษา มหาวชิราลงกรณ (SPA)
 * AUTH.JS - Authentication, Gatekeeper & Role-Based Access Control (RBAC)
 * ============================================================================
 */

class AuthService {
    constructor() {
        this.currentUser = null;
        this.init();
    }

    init() {
        // ตรวจสอบเซสชันเฉพาะใน sessionStorage (หมดอายุเมื่อปิดเบราว์เซอร์ เพื่อความปลอดภัย)
        let saved = sessionStorage.getItem(APP_CONFIG.storageKeys.currentUser);
        
        // ล้างเซสชันถาวรใน localStorage ออกเสมอ เพื่อบังคับให้ต้องกรอกรหัสผ่านใหม่ทุกครั้งที่เปิดเข้าสู่ระบบ
        try {
            localStorage.removeItem(APP_CONFIG.storageKeys.currentUser);
            localStorage.removeItem("spa_50th_remember_login");
        } catch (e) {}

        if (saved) {
            try {
                this.currentUser = JSON.parse(saved);
                if (this.currentUser && this.currentUser.full_name) {
                    this.currentUser.full_name = this.currentUser.full_name.replace(/\s*\(Super Admin\)/gi, '').trim();
                    if (this.currentUser.full_name === 'แสงตะวัน ส่องแสงงาม' || (this.currentUser.username || '').toLowerCase() === 'sangtawan') {
                        this.currentUser.full_name = 'แสงตะวัน ชาวเขา';
                        this.currentUser.department = 'งานสิ่งแวดล้อมและความปลอดภัย';
                    }
                }
            } catch (e) {
                this.currentUser = null;
            }
        } else {
            this.currentUser = null;
        }
    }

    // ดึงและอัปเดตข้อมูลผู้ใช้ล่าสุดจากฐานข้อมูล Supabase Cloud โดยตรง
    async refreshCurrentUserFromDB() {
        if (!this.currentUser || !this.currentUser.username) return;
        try {
            if (window.DataStore && window.DataStore.getAll) {
                const users = await window.DataStore.getAll('users');
                if (Array.isArray(users) && users.length > 0) {
                    const found = users.find(u => (u.username || '').toLowerCase() === this.currentUser.username.toLowerCase());
                    if (found) {
                        if (found.status === 'inactive') {
                            this.logout();
                            if (window.App && window.App.showAuthPortal) window.App.showAuthPortal();
                            return;
                        }
                        if (found.full_name) {
                            let cleanName = found.full_name.replace(/\s*\(Super Admin\)/gi, '').trim();
                            if (cleanName === 'แสงตะวัน ส่องแสงงาม' || (found.username || '').toLowerCase() === 'sangtawan') {
                                cleanName = 'แสงตะวัน ชาวเขา';
                            }
                            this.currentUser.full_name = cleanName;
                        }
                        if (found.department) this.currentUser.department = found.department;
                        if (found.role) this.currentUser.role = found.role;
                        if (found.id) this.currentUser.id = found.id;
                        this.saveSession(null);
                        if (window.App && window.App.updateUserUI) {
                            window.App.updateUserUI();
                        }
                    }
                }
            }
        } catch (e) {
            console.warn("Could not refresh current user from DB:", e);
        }
    }

    saveSession(remember = true) {
        if (this.currentUser) {
            const dataStr = JSON.stringify(this.currentUser);
            // บันทึกเฉพาะใน sessionStorage สำหรับการใช้งานในแท็บปัจจุบัน (ปิดเบราว์เซอร์แล้วหมดอายุ)
            sessionStorage.setItem(APP_CONFIG.storageKeys.currentUser, dataStr);

            // ล้างเซสชันถาวรใน localStorage ออกเสมอ เพื่อให้ต้องกรอกรหัสผ่านใหม่ทุกครั้ง
            localStorage.removeItem(APP_CONFIG.storageKeys.currentUser);
            localStorage.removeItem("spa_50th_remember_login");

            // บันทึกเฉพาะ "ชื่อผู้ใช้งาน" (Username) ในเครื่องเท่านั้น (ไม่ลบเมื่อ remember === null)
            if (remember === true && this.currentUser.username) {
                localStorage.setItem("spa_50th_remembered_username", this.currentUser.username);
            } else if (remember === false) {
                localStorage.removeItem("spa_50th_remembered_username");
            }
        } else {
            localStorage.removeItem(APP_CONFIG.storageKeys.currentUser);
            localStorage.removeItem("spa_50th_remember_login");
            sessionStorage.removeItem(APP_CONFIG.storageKeys.currentUser);
        }
    }

    getRememberedUsername() {
        return localStorage.getItem("spa_50th_remembered_username") || "";
    }

    isAuthenticated() {
        return !!this.currentUser;
    }

    getCurrentUser() {
        return this.currentUser;
    }

    isAdmin() {
        if (!this.currentUser) return false;
        const role = (this.currentUser.role || '').toLowerCase();
        const username = (this.currentUser.username || '').toLowerCase();
        return role === 'admin' || role === 'superadmin' || username === 'sangtawan';
    }

    async login(username, password, remember = true) {
        const uTrim = (username || '').trim();
        const pTrim = (password || '').trim();

        if (!uTrim || !pTrim) {
            return { success: false, message: "กรุณากรอกชื่อผู้ใช้งานและรหัสผ่านให้ครบถ้วน" };
        }

        // 1. ดึงและตรวจสอบข้อมูลโดยตรงจากฐานข้อมูล Users ใน DataStore / Supabase Cloud เสมอ
        let users = [];
        try {
            if (window.DataStore && window.DataStore.getAll) {
                users = await window.DataStore.getAll('users');
            }
        } catch (e) {
            console.warn("DataStore.getAll('users') error during login:", e);
        }

        const found = users.find(u => (u.username || '').toLowerCase() === uTrim.toLowerCase());

        if (found) {
            // ตรวจสอบรหัสผ่าน (ตรงกับ hash ในตาราง หรือ Super Admin default password)
            const isMatch = (found.password_hash === pTrim) || 
                            (uTrim.toLowerCase() === APP_CONFIG.superAdmin.username.toLowerCase() && pTrim === APP_CONFIG.superAdmin.defaultPassword);
            
            if (!isMatch) {
                return { success: false, message: "รหัสผ่านไม่ถูกต้อง กรุณาตรวจสอบรหัสผ่านอีกครั้ง" };
            }

            if (found.status === 'inactive') {
                return { success: false, message: "บัญชีผู้ใช้นี้ถูกระงับการใช้งานชั่วคราว กรุณาติดต่อผู้ดูแลระบบ" };
            }

            // นำข้อมูลชื่อและตำแหน่งมาจากฐานข้อมูลโดยตรง!
            this.currentUser = {
                id: found.id,
                username: found.username,
                full_name: (found.full_name || found.username).replace(/\s*\(Super Admin\)/gi, '').trim(),
                role: found.role || (found.username.toLowerCase() === APP_CONFIG.superAdmin.username.toLowerCase() ? 'admin' : 'user'),
                status: found.status || 'active',
                department: found.department || (found.username.toLowerCase() === APP_CONFIG.superAdmin.username.toLowerCase() ? 'งานสิ่งแวดล้อมและความปลอดภัย' : 'หน่วยบำบัดน้ำเสีย')
            };

            this.saveSession(remember);
            if (window.App && window.App.updateUserUI) {
                window.App.updateUserUI();
            }
            if (window.DataStore && window.DataStore.logAction) {
                window.DataStore.logAction("เข้าสู่ระบบ", `ผู้ใช้ ${this.currentUser.full_name} (${this.currentUser.username}) เข้าสู่ระบบสำเร็จ`);
            }
            return { success: true, user: this.currentUser };
        }

        // 2. Fallback กรณีพิเศษหากยังเชื่อมต่อ DB ไม่ได้ (เช่น โหมดออฟไลน์)
        if (uTrim.toLowerCase() === APP_CONFIG.superAdmin.username.toLowerCase() && pTrim === APP_CONFIG.superAdmin.defaultPassword) {
            this.currentUser = {
                id: "e4b6e792-fa82-478e-817c-bb3d29a4bd0d",
                username: APP_CONFIG.superAdmin.username,
                full_name: APP_CONFIG.superAdmin.fullName || "แสงตะวัน ชาวเขา",
                role: "admin",
                status: "active",
                department: "งานสิ่งแวดล้อมและความปลอดภัย"
            };
            this.saveSession(remember);
            if (window.App && window.App.updateUserUI) {
                window.App.updateUserUI();
            }
            if (window.DataStore && window.DataStore.logAction) {
                window.DataStore.logAction("เข้าสู่ระบบ", `Super Admin ${this.currentUser.username} เข้าสู่ระบบ`);
            }
            return { success: true, user: this.currentUser };
        }

        return { success: false, message: "ไม่พบชื่อผู้ใช้งานนี้ในระบบ กรุณาตรวจสอบหรือสมัครสมาชิกใหม่" };
    }

    async register(formData) {
        const uTrim = (formData.username || '').trim();
        const pTrim = (formData.password || '').trim();
        const fnTrim = (formData.full_name || '').trim();

        if (!uTrim || !pTrim || !fnTrim) {
            return { success: false, message: "กรุณากรอกข้อมูลที่จำเป็นให้ครบถ้วน" };
        }

        if (uTrim.toLowerCase() === APP_CONFIG.superAdmin.username.toLowerCase()) {
            return { success: false, message: "ชื่อผู้ใช้นี้ถูกสงวนไว้สำหรับผู้ดูแลระบบหลัก" };
        }

        const users = await window.DataStore.getAll('users');
        const exists = users.some(u => (u.username || '').toLowerCase() === uTrim.toLowerCase());

        if (exists) {
            return { success: false, message: "ชื่อผู้ใช้นี้มีอยู่ในระบบแล้ว กรุณาใช้ชื่ออื่น" };
        }

        const newUser = {
            id: (window.DataStore && window.DataStore.generateUUID) ? window.DataStore.generateUUID() : ('u-' + Date.now()),
            username: uTrim,
            password_hash: pTrim,
            full_name: fnTrim,
            role: 'user', // สมาชิกใหม่ได้รับสิทธิ์ User เสมอ
            status: 'active',
            department: formData.department ? formData.department.trim() : 'หน่วยบำบัดน้ำเสีย',
            created_at: new Date().toISOString()
        };

        const insRes = await window.DataStore.insert('users', newUser);
        if (insRes && insRes.success === false && !insRes.savedLocal) {
            return { success: false, message: insRes.error || "ไม่สามารถบันทึกข้อมูลผู้ใช้ได้ กรุณาลองใหม่อีกครั้ง" };
        }
        if (window.DataStore && window.DataStore.logAction) {
            window.DataStore.logAction("สมัครสมาชิก", `สร้างบัญชีผู้ใช้ใหม่: ${newUser.username} (${newUser.full_name})`);
        }
        return { success: true, user: (insRes && insRes.record) || newUser };
    }

    logout() {
        if (this.currentUser && window.DataStore && window.DataStore.logAction) {
            try {
                window.DataStore.logAction("ออกจากระบบ", `ผู้ใช้ ${this.currentUser.username} ออกจากระบบ`);
            } catch (e) {}
        }
        this.currentUser = null;
        try {
            localStorage.removeItem(APP_CONFIG.storageKeys.currentUser);
            localStorage.removeItem("spa_50th_remember_login");
            sessionStorage.removeItem(APP_CONFIG.storageKeys.currentUser);
        } catch (e) {}
    }
}

window.AuthService = new AuthService();

