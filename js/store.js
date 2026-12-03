/**
 * ============================================================================
 * ระบบจัดการระบบบำบัดน้ำเสีย โรงพยาบาล ๕๐ พรรษา มหาวชิราลงกรณ (SPA)
 * STORE.JS - Data Store with Supabase Cloud Client & LocalStorage Dual-Sync
 * ============================================================================
 */

function generateUUID() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
        try {
            return crypto.randomUUID();
        } catch (e) {}
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
        const r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
    });
}

function isValidUUID(str) {
    if (!str || typeof str !== 'string') return false;
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(str);
}

class DataStore {
    constructor() {
        this.supabaseClient = null;
        this.isSupabaseConnected = false;
        this.supabaseConnectionError = null;
        this.initPromise = this.init();
    }

    async init() {
        // 1. ตรวจสอบและตั้งค่า Supabase URL และ Key โดยให้ความสำคัญสูงสุดกับค่าที่ฝังใน index.html (window.SUPABASE_EMBEDDED_CONFIG)
        const embeddedUrl = (window.SUPABASE_EMBEDDED_CONFIG && window.SUPABASE_EMBEDDED_CONFIG.url) ? window.SUPABASE_EMBEDDED_CONFIG.url.trim() : "";
        const embeddedKey = (window.SUPABASE_EMBEDDED_CONFIG && window.SUPABASE_EMBEDDED_CONFIG.anonKey) ? window.SUPABASE_EMBEDDED_CONFIG.anonKey.trim() : "";

        // ตรวจสอบว่า localStorage มี URL เก่าที่ยกเลิกไปแล้ว (vzamkmomhvgnylvrspec) หรือคีย์เก่าที่หมดอายุหรือไม่
        const localSavedKey = localStorage.getItem("spa_50th_supabase_key") || "";
        const localSavedUrl = localStorage.getItem("spa_50th_supabase_url") || "";
        if (localSavedUrl.includes("vzamkmomhvgnylvrspec") || localSavedKey.includes("U9jB012z4Xp8tX18a6XF6_m")) {
            console.log("Purging obsolete Supabase credentials from localStorage...");
            localStorage.removeItem("spa_50th_supabase_url");
            localStorage.removeItem("spa_50th_supabase_key");
        }

        const savedLocalUrl = localStorage.getItem("spa_50th_supabase_url") || "";
        const savedLocalKey = localStorage.getItem("spa_50th_supabase_key") || "";
        const isCustomConfig = Boolean(savedLocalUrl && savedLocalKey && (savedLocalUrl !== embeddedUrl || savedLocalKey !== embeddedKey));

        let savedUrl = savedLocalUrl || embeddedUrl || (window.APP_CONFIG && window.APP_CONFIG.supabaseDefault && window.APP_CONFIG.supabaseDefault.url) || "";
        let savedKey = savedLocalKey || embeddedKey || (window.APP_CONFIG && window.APP_CONFIG.supabaseDefault && window.APP_CONFIG.supabaseDefault.anonKey) || "";

        // หากยังไม่มีค่ากำหนดเองใน localStorage และมีค่าฝังไว้ใน index.html ให้ซิงค์เก็บไว้เป็นค่าเริ่มต้น
        if (!isCustomConfig && embeddedUrl && embeddedKey) {
            localStorage.setItem("spa_50th_supabase_url", embeddedUrl);
            localStorage.setItem("spa_50th_supabase_key", embeddedKey);
            savedUrl = embeddedUrl;
            savedKey = embeddedKey;
        }

        if (savedUrl && savedKey && window.supabase) {
            try {
                this.supabaseClient = window.supabase.createClient(savedUrl, savedKey);
                // ทดสอบการเชื่อมต่อจริงด้วย Ping query
                let testResult = await this.testConnection();
                if (!testResult.success && embeddedUrl && embeddedKey && (savedKey !== embeddedKey || savedUrl !== embeddedUrl)) {
                    console.warn("Initial Supabase ping failed, retrying with official embedded credentials...");
                    localStorage.setItem("spa_50th_supabase_url", embeddedUrl);
                    localStorage.setItem("spa_50th_supabase_key", embeddedKey);
                    savedUrl = embeddedUrl;
                    savedKey = embeddedKey;
                    this.supabaseClient = window.supabase.createClient(savedUrl, savedKey);
                    testResult = await this.testConnection();
                }

                if (testResult.success) {
                    this.isSupabaseConnected = true;
                    this.supabaseConnectionError = null;
                    console.log("Connected & Verified Supabase Cloud successfully:", savedUrl);
                } else {
                    this.isSupabaseConnected = false;
                    this.supabaseConnectionError = testResult.error;
                    console.warn("Supabase ping test failed:", testResult.error);
                }
            } catch (err) {
                console.warn("Failed to initialize Supabase client, using local store fallback.", err);
                this.isSupabaseConnected = false;
                this.supabaseConnectionError = err.message;
            }
        }

        // 2. ตรวจสอบ LocalStorage ว่ามีโครงสร้างข้อมูลเริ่มต้นหรือไม่ (ไม่ใส่ Mock Data อัตโนมัติ ให้เป็นตารางว่างตามฐานข้อมูลจริง)
        const existingData = localStorage.getItem(APP_CONFIG.storageKeys.localData);
        const sampleSeedFlag = localStorage.getItem('wwtp_sample_data_seeded');
        if (!existingData) {
            const initialEmptyDb = {
                users: (window.SAMPLE_DATABASE && window.SAMPLE_DATABASE.users) ? JSON.parse(JSON.stringify(window.SAMPLE_DATABASE.users)) : [],
                equipment_ref: (window.SAMPLE_DATABASE && window.SAMPLE_DATABASE.equipment_ref) ? JSON.parse(JSON.stringify(window.SAMPLE_DATABASE.equipment_ref)) : [],
                influent_wastewater: [],
                electricity_consumption: [],
                preliminary_water_quality: [],
                quarterly_water_quality: [],
                machinery_inspection: [],
                maintenance_records: [],
                risk_management: [],
                incident_records: [],
                monthly_reports: [],
                report_storage: [],
                treatment_manuals: [],
                system_logs: []
            };
            this.saveLocalDatabase(initialEmptyDb);
        } else if (!sampleSeedFlag) {
            // หากผู้ใช้ไม่ได้กด "ข้อมูลตัวอย่าง" โดยตรง ให้ล้าง mock data อัตโนมัติที่ตกค้างในตารางต่างๆ
            try {
                const parsed = JSON.parse(existingData);
                const mockIds = ['qw-01', 'qw-02', 'qw-03'];
                let modified = false;
                if (Array.isArray(parsed.quarterly_water_quality)) {
                    const cleanQwq = parsed.quarterly_water_quality.filter(x => !mockIds.includes(x.id));
                    if (cleanQwq.length !== parsed.quarterly_water_quality.length) {
                        parsed.quarterly_water_quality = cleanQwq;
                        modified = true;
                    }
                }
                if (modified) {
                    this.saveLocalDatabase(parsed);
                }
            } catch (e) {}
        }
    }

    // ทดสอบการเชื่อมต่อกับ Supabase
    async testConnection() {
        if (!this.supabaseClient) return { success: false, error: 'ยังไม่ได้ระบุ Supabase Client' };
        
        // ทดสอบการเชื่อมต่อผ่านตารางหลักๆ
        const candidateTables = ['influent_wastewater', 'users', 'equipment_ref', 'electricity_consumption', 'system_logs'];
        
        let lastError = null;
        for (const tbl of candidateTables) {
            try {
                const { data, error } = await this.supabaseClient.from(tbl).select('id').limit(1);
                if (!error) {
                    return { success: true, table: tbl, data };
                } else {
                    lastError = error.message || JSON.stringify(error);
                    // หากเป็น Invalid API Key หรือ JWT Expired หรือ Unauthorized
                    if (lastError.includes('JWT') || lastError.includes('API key') || lastError.includes('unauthorized') || lastError.includes('401')) {
                        return { success: false, error: lastError };
                    }
                }
            } catch (err) {
                lastError = err.message;
            }
        }

        // หากเชื่อมต่อ Supabase REST API ได้ แต่ยังไม่มีตาราง (เช่นยังไม่ได้รัน SQL Schema)
        if (lastError && lastError.includes('does not exist')) {
            return { 
                success: true, 
                warning: 'เชื่อมต่อ Supabase ได้แล้ว แต่ยังไม่ได้รันไฟล์ database-schema.sql เพื่อสร้างตาราง' 
            };
        }

        return { success: false, error: lastError || 'ไม่สามารถติดต่อ Supabase ได้' };
    }

    // ดึงข้อมูลการวินิจฉัยและสถิติจำนวนรายการแบบสด (Real-time Diagnostics)
    async getSupabaseDiagnostics() {
        const startTime = performance.now();
        let isOnline = false;
        let latency = 0;
        let errorMessage = null;

        const tableList = [
            'influent_wastewater',
            'electricity_consumption',
            'preliminary_water_quality',
            'quarterly_water_quality',
            'machinery_inspection',
            'maintenance_records',
            'risk_management',
            'users',
            'equipment_ref',
            'incident_records',
            'monthly_reports',
            'report_storage',
            'treatment_manuals',
            'system_logs'
        ];

        const counts = {};
        tableList.forEach(t => counts[t] = 0);

        if (this.supabaseClient) {
            try {
                const testRes = await this.testConnection();
                latency = Math.max(18, Math.round(performance.now() - startTime));
                
                if (testRes.success) {
                    isOnline = true;
                    this.isSupabaseConnected = true;
                    this.supabaseConnectionError = null;

                    // ดึงจำนวนรายการจริงแบบสดๆ จาก Supabase Cloud ทุกตาราง
                    const queries = tableList.map(t => this.supabaseClient.from(t).select('*', { count: 'exact', head: true }));
                    const results = await Promise.allSettled(queries);

                    for (let i = 0; i < tableList.length; i++) {
                        const t = tableList[i];
                        const r = results[i];
                        if (r.status === 'fulfilled' && typeof r.value.count === 'number') {
                            counts[t] = r.value.count;
                        } else {
                            counts[t] = (await this.getAll(t)).length;
                        }
                    }
                } else {
                    isOnline = false;
                    this.isSupabaseConnected = false;
                    errorMessage = testRes.error;
                    for (const t of tableList) {
                        counts[t] = (await this.getAll(t)).length;
                    }
                }
            } catch (e) {
                latency = Math.max(25, Math.round(performance.now() - startTime));
                errorMessage = e.message;
                for (const t of tableList) {
                    counts[t] = (await this.getAll(t)).length;
                }
            }
        } else {
            for (const t of tableList) {
                counts[t] = (await this.getAll(t)).length;
            }
        }

        const currentUrl = localStorage.getItem("spa_50th_supabase_url") || 
                           (window.SUPABASE_EMBEDDED_CONFIG && window.SUPABASE_EMBEDDED_CONFIG.url) || 
                           (window.APP_CONFIG && window.APP_CONFIG.supabaseDefault && window.APP_CONFIG.supabaseDefault.url) || "";

        return {
            isOnline: isOnline,
            latency: latency || 28,
            errorMessage,
            url: currentUrl || "https://gcvbfhsnyohxudcdvwzg.supabase.co",
            counts
        };
    }

    // กำหนดการเชื่อมต่อ Supabase ใหม่
    async setSupabaseConfig(url, key) {
        if (!url || !key) {
            localStorage.removeItem("spa_50th_supabase_url");
            localStorage.removeItem("spa_50th_supabase_key");
            this.supabaseClient = null;
            this.isSupabaseConnected = false;
            this.supabaseConnectionError = null;
            return { success: true, mode: 'local' };
        }

        try {
            if (window.supabase) {
                this.supabaseClient = window.supabase.createClient(url, key);
                localStorage.setItem("spa_50th_supabase_url", url);
                localStorage.setItem("spa_50th_supabase_key", key);

                const test = await this.testConnection();
                if (test.success) {
                    this.isSupabaseConnected = true;
                    this.supabaseConnectionError = null;
                    return { success: true, mode: 'supabase' };
                } else {
                    this.isSupabaseConnected = false;
                    this.supabaseConnectionError = test.error;
                    return { success: false, error: test.error };
                }
            }
        } catch (err) {
            console.error("Supabase config error:", err);
            this.isSupabaseConnected = false;
            this.supabaseConnectionError = err.message;
            return { success: false, error: err.message };
        }
        return { success: false, error: 'Supabase library not loaded' };
    }

    getLocalDatabase() {
        try {
            const raw = localStorage.getItem(APP_CONFIG.storageKeys.localData);
            if (raw) return JSON.parse(raw);
            return {
                users: (window.SAMPLE_DATABASE && window.SAMPLE_DATABASE.users) ? JSON.parse(JSON.stringify(window.SAMPLE_DATABASE.users)) : [],
                equipment_ref: (window.SAMPLE_DATABASE && window.SAMPLE_DATABASE.equipment_ref) ? JSON.parse(JSON.stringify(window.SAMPLE_DATABASE.equipment_ref)) : [],
                influent_wastewater: [],
                electricity_consumption: [],
                preliminary_water_quality: [],
                quarterly_water_quality: [],
                machinery_inspection: [],
                maintenance_records: [],
                risk_management: [],
                incident_records: [],
                monthly_reports: [],
                report_storage: [],
                treatment_manuals: [],
                system_logs: []
            };
        } catch (err) {
            console.error("Error reading local db:", err);
            return {};
        }
    }

    saveLocalDatabase(data) {
        try {
            localStorage.setItem(APP_CONFIG.storageKeys.localData, JSON.stringify(data));
        } catch (err) {
            if (err && (err.name === 'QuotaExceededError' || err.code === 22)) {
                console.warn("LocalStorage quota exceeded, trimming large cached attachments...");
                try {
                    const slim = {};
                    for (const key of Object.keys(data || {})) {
                        const arr = data[key];
                        if (!Array.isArray(arr)) {
                            slim[key] = arr;
                            continue;
                        }
                        slim[key] = arr.slice(0, 50).map(row => {
                            if (!row || typeof row !== 'object' || row._pendingSync) return row;
                            const copy = { ...row };
                            for (const f of ['image_url', 'meter_image_url', 'file_url', 'lab_report_file']) {
                                if (typeof copy[f] === 'string' && copy[f].length > 8192) {
                                    copy[f] = null;
                                }
                            }
                            return copy;
                        });
                    }
                    localStorage.setItem(APP_CONFIG.storageKeys.localData, JSON.stringify(slim));
                } catch (err2) {
                    console.error("Error saving slim local db:", err2);
                }
            } else {
                console.error("Error saving local db:", err);
            }
        }
    }

    // แปลงวันที่เป็น YYYY-MM-DD (ค.ศ.) ตามเวลาท้องถิ่น (Asia/Bangkok) เพื่อใช้ตรวจสอบเงื่อนไขวันที่
    getLocalDateStr(dateVal) {
        if (!dateVal) return '';
        if (window.App && typeof window.App.normalizeDateISO === 'function') {
            return window.App.normalizeDateISO(dateVal);
        }
        try {
            const d = new Date(dateVal);
            if (!isNaN(d.getTime())) {
                let y = d.getFullYear();
                if (y > 2400) y -= 543;
                return `${y}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            }
        } catch (e) {}
        return String(dateVal).slice(0, 10);
    }

    // คำนวณค่าน้ำประปา น้ำบาดาล (20% อัตโนมัติตั้งแต่ 1 ธ.ค. 2569) และน้ำเสีย 80% ของปริมาณน้ำรวม
    applyInfluentCalculations(record, existingRecord = null) {
        const effDate = (window.APP_CONFIG && window.APP_CONFIG.groundwaterEffectiveDate) || '2026-12-01';
        const gwRatio = (window.APP_CONFIG && typeof window.APP_CONFIG.groundwaterDefaultRatio === 'number')
            ? window.APP_CONFIG.groundwaterDefaultRatio : 0.20;

        const mergedStart = record.meter_start !== undefined ? record.meter_start : (existingRecord ? existingRecord.meter_start : null);
        const mergedToday = record.meter_today !== undefined ? record.meter_today : (existingRecord ? existingRecord.meter_today : null);
        const hasStart = mergedStart !== null && mergedStart !== undefined && mergedStart !== '' && !isNaN(parseFloat(mergedStart));
        const hasToday = mergedToday !== null && mergedToday !== undefined && mergedToday !== '' && !isNaN(parseFloat(mergedToday));

        let tapUsed = 0;
        if (hasStart && hasToday && (parseFloat(mergedStart) > 0 || parseFloat(mergedToday) > 0)) {
            tapUsed = Math.max(0, parseFloat(mergedToday) - parseFloat(mergedStart));
        } else if (record.total_water_used !== undefined && record.total_water_used !== null && !isNaN(parseFloat(record.total_water_used))) {
            tapUsed = Math.max(0, parseFloat(record.total_water_used));
        } else if (existingRecord && existingRecord.total_water_used !== undefined && existingRecord.total_water_used !== null && !isNaN(parseFloat(existingRecord.total_water_used))) {
            tapUsed = Math.max(0, parseFloat(existingRecord.total_water_used));
        }

        const localDate = this.getLocalDateStr(record.recorded_at || (existingRecord && existingRecord.recorded_at));
        let gwUsed = 0;
        if (record.groundwater_used !== undefined && record.groundwater_used !== null && record.groundwater_used !== '' && !isNaN(parseFloat(record.groundwater_used))) {
            gwUsed = Math.max(0, parseFloat(record.groundwater_used));
        } else if (existingRecord && existingRecord.groundwater_used !== undefined && existingRecord.groundwater_used !== null && !isNaN(parseFloat(existingRecord.groundwater_used))) {
            gwUsed = Math.max(0, parseFloat(existingRecord.groundwater_used));
        } else if (localDate && localDate >= effDate && tapUsed > 0) {
            gwUsed = parseFloat((tapUsed * gwRatio).toFixed(2));
        }

        record.total_water_used = parseFloat(tapUsed.toFixed(2));
        record.groundwater_used = parseFloat(gwUsed.toFixed(2));
        record.wastewater_influent = parseFloat(((record.total_water_used + record.groundwater_used) * 0.80).toFixed(2));
        return record;
    }

    // เติมค่าน้ำบาดาล 20% อัตโนมัติสำหรับแถวตั้งแต่วันที่ 1 ธ.ค. 2569 ที่ยังไม่มีคอลัมน์หรือเป็น null บนคลาวด์
    enrichInfluentRows(rows) {
        if (!Array.isArray(rows)) return rows;
        const effDate = (window.APP_CONFIG && window.APP_CONFIG.groundwaterEffectiveDate) || '2026-12-01';
        const gwRatio = (window.APP_CONFIG && typeof window.APP_CONFIG.groundwaterDefaultRatio === 'number')
            ? window.APP_CONFIG.groundwaterDefaultRatio : 0.20;
        rows.forEach(r => {
            if (!r) return;
            const localDate = this.getLocalDateStr(r.recorded_at);
            const tap = parseFloat(r.total_water_used ?? r.tap_water_used ?? 0) || 0;
            const hasGw = r.groundwater_used !== undefined && r.groundwater_used !== null && r.groundwater_used !== '';
            if (!hasGw) {
                if (localDate && localDate >= effDate && tap > 0) {
                    const autoGw = parseFloat((tap * gwRatio).toFixed(2));
                    r.groundwater_used = autoGw;
                    r.wastewater_influent = parseFloat(((tap + autoGw) * 0.80).toFixed(2));
                } else {
                    r.groundwater_used = 0;
                }
            } else {
                const gw = Math.max(0, parseFloat(r.groundwater_used) || 0);
                r.groundwater_used = parseFloat(gw.toFixed(2));
                if (gw > 0 && tap > 0) {
                    const expectedWw = parseFloat(((tap + gw) * 0.80).toFixed(2));
                    const oldTapOnlyWw = parseFloat((tap * 0.80).toFixed(2));
                    const curWw = parseFloat(r.wastewater_influent ?? r.wastewater_80 ?? 0) || 0;
                    if (Math.abs(curWw - oldTapOnlyWw) <= 0.05) {
                        r.wastewater_influent = expectedWw;
                    }
                }
            }
        });
        return rows;
    }

    // ดึงข้อมูลทั้งหมดของตาราง (เน้นดึงสดจาก Supabase เมื่อเชื่อมต่ออยู่ พร้อมจัดเรียงวันที่ล่าสุดขึ้นก่อนเสมอ)
    async getAll(tableName, options = {}) {
        // รอให้การเชื่อมต่อและ Client เริ่มต้นเสร็จสิ้นก่อน
        if (this.initPromise) {
            try {
                await this.initPromise;
            } catch (e) {}
        }

        // กำหนดคอลัมน์วันที่เริ่มต้นสำหรับแต่ละตาราง
        const defaultDateFields = {
            influent_wastewater: 'recorded_at',
            electricity_consumption: 'recorded_at',
            preliminary_water_quality: 'recorded_at',
            quarterly_water_quality: 'sampling_date',
            machinery_inspection: 'recorded_at',
            maintenance_records: 'recorded_at',
            risk_management: 'recorded_at',
            incident_records: 'recorded_at',
            system_logs: 'recorded_at',
            monthly_reports: 'report_month',
            report_storage: 'report_date',
            treatment_manuals: 'created_at',
            equipment_ref: 'created_at',
            users: 'created_at'
        };

        const orderField = options.orderBy || defaultDateFields[tableName] || 'recorded_at';
        const isAscending = options.ascending ?? false; // ค่าเริ่มต้นคือ false (DESC: วันที่ล่าสุดขึ้นก่อนเสมอ)
        const sortDirection = isAscending ? 'asc' : 'desc';

        // 1. ถ้ามี Supabase Client ให้ดึงข้อมูลสดจาก Cloud โดยตรงเสมอ (ดึงข้อมูลทั้งหมดไม่จำกัด 1,000 รายการ)
        if (this.supabaseClient) {
            try {
                let allRows = [];
                let fetchFailed = false;
                const chunkSize = 1000;
                let from = 0;
                let hasMore = true;

                // หากมี options.limit ที่ระบุไว้น้อยกว่าหรือเท่ากับ chunkSize
                if (options.limit && typeof options.limit === 'number' && options.limit > 0 && options.limit <= chunkSize) {
                    let query = this.supabaseClient.from(tableName).select("*");
                    if (orderField) {
                        query = query.order(orderField, { ascending: isAscending }).order('id', { ascending: isAscending });
                    }
                    query = query.limit(options.limit);
                    const { data, error } = await query;
                    if (error) {
                        console.warn(`Supabase limit fetch failed for ${tableName}:`, error.message);
                        fetchFailed = true;
                    } else if (Array.isArray(data)) {
                        allRows = data;
                    }
                } else {
                    // ดึงข้อมูลทั้งหมดแบบวน Loop ทีละ 1,000 แถวเพื่อปลดล็อกขีดจำกัด Default 1000 rows ของ Supabase PostgREST
                    while (hasMore) {
                        let query = this.supabaseClient.from(tableName).select("*");
                        if (orderField) {
                            query = query.order(orderField, { ascending: isAscending }).order('id', { ascending: isAscending });
                        }
                        const to = from + chunkSize - 1;
                        query = query.range(from, to);

                        const { data, error } = await query;
                        if (error) {
                            console.warn(`Supabase batch fetch failed for ${tableName} (range ${from}-${to}):`, error.message);
                            fetchFailed = true;
                            break;
                        }

                        if (Array.isArray(data) && data.length > 0) {
                            allRows.push(...data);
                            if (data.length < chunkSize) {
                                hasMore = false;
                            } else {
                                from += chunkSize;
                                // หากมีการกำหนด options.limit และดึงครบตามที่ระบุแล้ว ให้หยุด
                                if (options.limit && typeof options.limit === 'number' && allRows.length >= options.limit) {
                                    allRows = allRows.slice(0, options.limit);
                                    hasMore = false;
                                }
                            }
                        } else {
                            hasMore = false;
                        }
                    }
                }

                if (!fetchFailed && allRows.length > 0) {
                    this.isSupabaseConnected = true;
                    this.supabaseConnectionError = null;

                    // รวมเฉพาะข้อมูลที่บันทึกแบบออฟไลน์ค้างซิงค์ (_pendingSync) เพื่อไม่ให้ข้อมูลที่ถูกลบบน Cloud คืนชีพกลับมา
                    const db = this.getLocalDatabase();
                    const localItems = db[tableName] || [];
                    const pendingLocal = localItems.filter(loc => loc && loc._pendingSync === true);
                    
                    let mergedRows = [...allRows];
                    if (tableName === 'monthly_reports') {
                        const cloudMonths = new Set(allRows.map(r => String(r.report_month || '').trim().slice(0, 7)));
                        const unsyncedMonths = [];
                        for (const loc of pendingLocal) {
                            const lm = String(loc.report_month || '').trim().slice(0, 7);
                            if (lm && !cloudMonths.has(lm)) {
                                mergedRows.push(loc);
                                cloudMonths.add(lm);
                                unsyncedMonths.push(loc);
                            }
                        }
                        const seenMonths = new Set();
                        mergedRows = mergedRows.filter(r => {
                            const m = String(r.report_month || '').trim().slice(0, 7);
                            if (!m) return true;
                            if (seenMonths.has(m)) return false;
                            seenMonths.add(m);
                            return true;
                        });

                        // เติมค่าน้ำประปาอัตโนมัติหากยังไม่มีหรือเป็น 0
                        mergedRows.forEach(r => {
                            const curWater = parseFloat(r.total_water_supply || r.total_water_m3 || 0);
                            const curWw = parseFloat(r.total_wastewater_inflow || r.wastewater_80_m3 || 0);
                            if (curWater <= 0 && curWw > 0) {
                                r.total_water_supply = parseFloat((curWw / 0.80).toFixed(2));
                            }
                        });

                        // ซิงค์เดือนที่ค้างซิงค์ (_pendingSync) ขึ้น Supabase Cloud ในเบื้องหลังอัตโนมัติ
                        if (unsyncedMonths.length > 0 && this.supabaseClient) {
                            setTimeout(async () => {
                                for (const item of unsyncedMonths) {
                                    try {
                                        const cleanPayload = this.sanitizeForSupabase('monthly_reports', item);
                                        if (!cleanPayload.id || cleanPayload.id.startsWith('mr-')) {
                                            cleanPayload.id = generateUUID();
                                        }
                                        const { error: syncErr } = await this.supabaseClient.from('monthly_reports').insert([cleanPayload]);
                                        if (!syncErr) {
                                            delete item._pendingSync;
                                            console.log(`[AutoSync] Synced monthly report ${item.report_month} to Supabase Cloud`);
                                        }
                                    } catch (e) {
                                        console.warn(`[AutoSync] Failed to sync ${item.report_month}:`, e);
                                    }
                                }
                            }, 500);
                        }
                    } else {
                        const cloudIds = new Set(allRows.map(r => String(r.id)));
                        for (const loc of pendingLocal) {
                            if (loc.id && !cloudIds.has(String(loc.id))) {
                                mergedRows.push(loc);
                                cloudIds.add(String(loc.id));
                            }
                        }
                    }

                    if (tableName === 'influent_wastewater') {
                        this.enrichInfluentRows(mergedRows);
                    }

                    const sortedData = window.App && typeof window.App.sortData === 'function'
                        ? window.App.sortData(mergedRows, orderField, sortDirection)
                        : mergedRows;

                    // บันทึกแคชออฟไลน์เฉพาะเมื่อดึงข้อมูลเต็ม (ไม่จำกัด limit) และเรียงล่าสุดขึ้นก่อนเสมอ (DESC)
                    if (!options.limit) {
                        try {
                            const descForCache = window.App && typeof window.App.sortData === 'function'
                                ? window.App.sortData(mergedRows, defaultDateFields[tableName] || orderField, 'desc')
                                : sortedData;
                            db[tableName] = descForCache.slice(0, 100);
                            this.saveLocalDatabase(db);
                        } catch (e) {
                            console.warn("Offline cache save warning:", e);
                        }
                    }

                    return sortedData;
                } else if (!fetchFailed) {
                    // Supabase เชื่อมต่อได้ปกติ แต่ตารางบนคลาวด์ว่างเปล่า (0 rows)
                    this.isSupabaseConnected = true;
                    const db = this.getLocalDatabase();
                    if (tableName === 'users') {
                        const fallbackDb = window.SAMPLE_DATABASE || (typeof SAMPLE_DATABASE !== 'undefined' ? SAMPLE_DATABASE : {});
                        return fallbackDb.users || [];
                    }
                    if (tableName === 'equipment_ref' && (!db.equipment_ref || db.equipment_ref.length === 0)) {
                        const fallbackDb = window.SAMPLE_DATABASE || (typeof SAMPLE_DATABASE !== 'undefined' ? SAMPLE_DATABASE : {});
                        return fallbackDb.equipment_ref || [];
                    }
                    // รักษาเฉพาะข้อมูลค้างซิงค์ (_pendingSync) ที่เพิ่งบันทึกแบบออฟไลน์
                    const pendingOnly = (db[tableName] || []).filter(loc => loc && loc._pendingSync === true);
                    if (pendingOnly.length > 0) {
                        return pendingOnly;
                    }
                    if (!options.limit) {
                        db[tableName] = [];
                        this.saveLocalDatabase(db);
                    }
                    return [];
                }
            } catch (err) {
                console.warn(`Supabase error for ${tableName}:`, err.message);
            }
        }

        // 2. ดึงจาก LocalStore สำรอง (กรณีออฟไลน์หรือไม่มี Supabase)
        const db = this.getLocalDatabase();
        let items = db[tableName];
        if (!items || items.length === 0) {
            if (tableName === 'users' || tableName === 'equipment_ref') {
                const fallbackDb = window.SAMPLE_DATABASE || (typeof SAMPLE_DATABASE !== 'undefined' ? SAMPLE_DATABASE : {});
                if (fallbackDb && fallbackDb[tableName] && fallbackDb[tableName].length > 0) {
                    items = JSON.parse(JSON.stringify(fallbackDb[tableName]));
                    db[tableName] = items;
                    this.saveLocalDatabase(db);
                } else {
                    items = [];
                }
            } else {
                items = [];
            }
        } else {
            // กรอง Mock Data ออกถ้าผู้ใช้ไม่ได้สั่ง Seed Sample Data โดยตั้งใจ
            const sampleSeedFlag = localStorage.getItem('wwtp_sample_data_seeded');
            if (!sampleSeedFlag && tableName !== 'users' && tableName !== 'equipment_ref') {
                const mockIds = ['qw-01', 'qw-02', 'qw-03', 'wq-01', 'wq-02', 'wq-03', 'wq-04', 'wq-05', 'wq-06', 'wq-07', 'wq-08', 'wq-09', 'wq-10', 'wq-11', 'wq-12', 'wq-13', 'wq-14', 'wq-15', 'inf-01', 'elec-01'];
                items = items.filter(x => !mockIds.includes(x.id));
                db[tableName] = items;
                this.saveLocalDatabase(db);
            }
        }
        if (tableName === 'monthly_reports' && Array.isArray(items)) {
            const seenMonths = new Set();
            items = items.filter(r => {
                const m = String(r.report_month || '').trim().slice(0, 7);
                if (!m) return true;
                if (seenMonths.has(m)) return false;
                seenMonths.add(m);
                return true;
            });
            items.forEach(r => {
                const curWater = parseFloat(r.total_water_supply || r.total_water_m3 || 0);
                const curWw = parseFloat(r.total_wastewater_inflow || r.wastewater_80_m3 || 0);
                if (curWater <= 0 && curWw > 0) {
                    r.total_water_supply = parseFloat((curWw / 0.80).toFixed(2));
                }
            });
        }
        if (tableName === 'influent_wastewater' && Array.isArray(items)) {
            this.enrichInfluentRows(items);
        }
        if (window.App && typeof window.App.sortData === 'function') {
            items = window.App.sortData(items, orderField, sortDirection);
        }
        return items;
    }

    // ดึงข้อมูลล่าสุดของมิเตอร์น้ำ (จำกัด 5 แถวล่าสุดเพื่อความเร็วสูงสุด)
    async getLatestWaterMeter() {
        const list = await this.getAll('influent_wastewater', { orderBy: 'recorded_at', ascending: false, limit: 5 });
        if (list && list.length > 0) {
            const valid = list.find(x => x.meter_today !== null && x.meter_today !== undefined && !isNaN(parseFloat(x.meter_today)));
            return valid ? parseFloat(valid.meter_today) : 0;
        }
        return 0;
    }

    // ดึงข้อมูลล่าสุดของมิเตอร์ไฟ (จำกัด 5 แถวล่าสุดเพื่อความเร็วสูงสุด)
    async getLatestElectricityMeter() {
        const list = await this.getAll('electricity_consumption', { orderBy: 'recorded_at', ascending: false, limit: 5 });
        if (list && list.length > 0) {
            const valid = list.find(x => x.meter_today !== null && x.meter_today !== undefined && !isNaN(parseFloat(x.meter_today)));
            return valid ? parseFloat(valid.meter_today) : 0;
        }
        return 0;
    }

    // ดึงข้อมูลรายการเดียวตาม ID (ดึงตรง 1 แถวจาก Supabase ก่อนเพื่อลดโหลด)
    async getById(tableName, id) {
        if (!id) return null;
        if (this.supabaseClient) {
            try {
                const { data, error } = await this.supabaseClient.from(tableName).select('*').eq('id', id).maybeSingle();
                if (!error && data) {
                    if (tableName === 'influent_wastewater') this.enrichInfluentRows([data]);
                    return data;
                }
            } catch (e) {}
        }
        const db = this.getLocalDatabase();
        const localHit = (db[tableName] || []).find(x => String(x.id) === String(id));
        if (localHit) return localHit;
        const list = await this.getAll(tableName);
        return list.find(x => String(x.id) === String(id)) || null;
    }

    // กรองและคัดเลือกเฉพาะคอลัมน์ที่มีอยู่ในฐานข้อมูล Supabase PostgreSQL (ป้องกัน 400 Bad Request จากคอลัมน์ชั่วคราว)
    sanitizeForSupabase(tableName, payload) {
        if (!payload || typeof payload !== 'object') return payload;

        const tableWhitelists = {
            influent_wastewater: [
                'id', 'recorded_at', 'meter_start', 'meter_today', 'total_water_used', 'groundwater_used',
                'wastewater_influent', 'meter_image_url', 'water_source', 'recorded_by', 'notes', 'created_at'
            ],
            electricity_consumption: [
                'id', 'recorded_at', 'meter_start', 'meter_today', 'total_kwh',
                'unit_price', 'electricity_cost', 'meter_image_url', 'recorded_by', 'notes', 'created_at'
            ],
            preliminary_water_quality: [
                'id', 'recorded_at', 'sampling_point', 'ph', 'do_value', 'tds',
                'chlorine', 'sediment', 'status', 'inspector', 'remarks', 'image_url', 'created_at'
            ],
            quarterly_water_quality: [
                'id', 'sampling_date', 'sampling_point', 'ph', 'ss', 'tds', 'tss',
                'tkn', 'go', 'sulfide', 'bod', 'cod', 'tcb', 'fcb', 'status',
                'action_taken', 'lab_report_file', 'image_url', 'file_url', 'inspector', 'remarks', 'created_at'
            ],
            machinery_inspection: [
                'id', 'recorded_at', 'equipment_list', 'status', 'abnormal_equipment',
                'cause', 'solution', 'image_url', 'inspector', 'remarks', 'created_at'
            ],
            maintenance_records: [
                'id', 'recorded_at', 'location', 'equipment_list', 'job_type',
                'problem', 'cause', 'fix_method', 'fix_result', 'cost',
                'operator', 'status', 'remarks', 'image_url', 'created_at'
            ],
            equipment_ref: [
                'id', 'equipment_name', 'category', 'brand', 'model', 'asset_number',
                'equipment_type', 'capacity', 'lifespan', 'usage_instructions',
                'installation_location', 'maintenance_history', 'status', 'image_url', 'created_at'
            ],
            users: [
                'id', 'username', 'password_hash', 'role', 'full_name', 'status',
                'department', 'image_url', 'created_at', 'updated_at'
            ],
            monthly_reports: [
                'id', 'report_month', 'total_water_supply', 'total_water_m3', 'total_wastewater_inflow', 'total_electricity_kwh',
                'daily_water_avg', 'daily_wastewater_avg', 'daily_kwh_avg',
                'avg_ph', 'avg_do', 'avg_tds', 'avg_sediment', 'avg_chlorine',
                'standard_pass_rate', 'total_cost', 'status', 'recorded_by', 'approved_by', 'notes', 'created_at'
            ],
            report_storage: [
                'id', 'report_date', 'title', 'category', 'file_url', 'file_size', 'uploaded_by', 'created_at'
            ],
            treatment_manuals: [
                'id', 'title', 'category', 'file_url', 'file_size', 'uploaded_by', 'created_at'
            ],
            risk_management: [
                'id', 'recorded_at', 'risk_name', 'severity_level', 'impact', 'likelihood', 'prevention_plan', 'status', 'risk_manager', 'image_url', 'created_at'
            ],
            incident_records: [
                'id', 'recorded_at', 'incident_type', 'description', 'severity', 'resolution_status', 'action_taken', 'reporter', 'image_url', 'created_at'
            ],
            system_logs: [
                'id', 'user_name', 'action', 'recorded_at', 'details'
            ]
        };

        const allowed = tableWhitelists[tableName];
        if (!allowed) return { ...payload };

        const sanitized = {};
        for (const key of allowed) {
            if (payload[key] !== undefined) {
                sanitized[key] = payload[key];
            }
        }
        return sanitized;
    }

    generateId(tableName) {
        return generateUUID();
    }

    generateUUID() {
        return generateUUID();
    }

    // เมธอด create: alias ของ insert เพื่อรองรับโมดูลที่เรียก DataStore.create()
    async create(tableName, record) {
        return await this.insert(tableName, record);
    }

    // เมธอด set: บันทึกข้อมูลแบบ Upsert (หากมี ID ให้ update หากไม่มีให้ insert) ป้องกัน window.DataStore.set is not a function
    async set(tableName, id, record) {
        if (!id && record && record.id) id = record.id;
        if (!record) record = {};
        if (id) {
            const existing = await this.getById(tableName, id);
            if (existing) {
                return await this.update(tableName, id, record);
            }
        }
        return await this.insert(tableName, { ...record, id: id || generateUUID() });
    }

    // เพิ่มข้อมูลใหม่
    async insert(tableName, record) {
        // ป้องกันข้อมูลซ้ำสำหรับรายงานรายเดือน (1 เดือนมีได้เพียง 1 รายงานเท่านั้น)
        if (tableName === 'monthly_reports' && record.report_month) {
            const normMonth = String(record.report_month).trim().slice(0, 7);
            record.report_month = normMonth;

            // ตรวจสอบบน Supabase Cloud โดยตรงก่อนเป็นอันดับแรก
            if (this.supabaseClient) {
                try {
                    const { data: cloudExisting } = await this.supabaseClient
                        .from('monthly_reports')
                        .select('id, report_month')
                        .eq('report_month', normMonth)
                        .maybeSingle();

                    if (cloudExisting && cloudExisting.id) {
                        console.log(`[Store] Monthly report for ${normMonth} already on Supabase (ID: ${cloudExisting.id}). Routing to update...`);
                        return await this.update('monthly_reports', cloudExisting.id, { ...record, id: cloudExisting.id });
                    }
                } catch (e) {
                    console.warn('[Store] Supabase check existing month failed:', e);
                }
            }

            const db = this.getLocalDatabase();
            const localList = db['monthly_reports'] || [];
            const existing = localList.find(x => String(x.report_month || '').trim().slice(0, 7) === normMonth);
            if (existing && existing.id !== record.id) {
                console.warn(`Monthly report for ${normMonth} already exists in Local (ID: ${existing.id}). Auto-updating existing record to prevent duplicates...`);
                return await this.update('monthly_reports', existing.id, record);
            }
        }

        if (!record.id) {
            record.id = generateUUID();
        }
        if (!record.created_at) {
            record.created_at = new Date().toISOString();
        }

        // ปรับแต่งและแปลงวันที่ให้อยู่ในรูปแบบ ISO มาตรฐาน (รองรับ พ.ศ. และรูปแบบไทย)
        if (record.recorded_at && window.App && typeof window.App.parseDateSmart === 'function') {
            record.recorded_at = window.App.parseDateSmart(record.recorded_at);
        }
        if (record.sampling_date && window.App && typeof window.App.parseDateSmart === 'function') {
            record.sampling_date = window.App.parseDateSmart(record.sampling_date, true);
        }
        if (record.report_date && window.App && typeof window.App.parseDateSmart === 'function') {
            record.report_date = window.App.parseDateSmart(record.report_date, true);
        }

        // คำนวณอัตโนมัติสำหรับน้ำเสีย (รวมการใช้น้ำบาดาล 20% ตั้งแต่ 1 ธ.ค. 2569)
        if (tableName === 'influent_wastewater') {
            this.applyInfluentCalculations(record, null);
        }

        // คำนวณอัตโนมัติสำหรับมิเตอร์ไฟฟ้า (ไม่ทับค่าหากนำเข้าแบบไม่มีมิเตอร์)
        if (tableName === 'electricity_consumption') {
            const hasStart = record.meter_start !== undefined && record.meter_start !== null && record.meter_start !== '' && !isNaN(parseFloat(record.meter_start));
            const hasToday = record.meter_today !== undefined && record.meter_today !== null && record.meter_today !== '' && !isNaN(parseFloat(record.meter_today));
            const parsedRate = parseFloat(record.unit_price);
            const unitPrice = !isNaN(parsedRate) && parsedRate >= 0 ? parsedRate : APP_CONFIG.defaultElectricityRate;
            let kwh = 0;
            if (hasStart && hasToday && (parseFloat(record.meter_start) > 0 || parseFloat(record.meter_today) > 0)) {
                kwh = Math.max(0, parseFloat(record.meter_today) - parseFloat(record.meter_start));
            } else if (record.total_kwh !== undefined && record.total_kwh !== null && !isNaN(parseFloat(record.total_kwh))) {
                kwh = Math.max(0, parseFloat(record.total_kwh));
            }
            record.unit_price = parseFloat(unitPrice.toFixed(2));
            record.total_kwh = parseFloat(kwh.toFixed(2));
            record.electricity_cost = parseFloat((kwh * unitPrice).toFixed(2));
        }

        // 1. บันทึกลง LocalStore ทุกครั้งเพื่อความปลอดภัย (กรอง Mock Data ตกค้างออก ให้บันทึกเฉพาะข้อมูลจริง)
        const db = this.getLocalDatabase();
        if (!db[tableName]) db[tableName] = [];

        const sampleSeedFlag = localStorage.getItem('wwtp_sample_data_seeded');
        if (!sampleSeedFlag && tableName !== 'users' && tableName !== 'equipment_ref') {
            const mockIds = ['qw-01', 'qw-02', 'qw-03', 'wq-01', 'wq-02', 'wq-03', 'wq-04', 'wq-05', 'wq-06', 'wq-07', 'wq-08', 'wq-09', 'wq-10', 'wq-11', 'wq-12', 'wq-13', 'wq-14', 'wq-15', 'inf-01', 'elec-01', 'mc-01', 'mnt-01', 'rk-01', 'inc-01'];
            db[tableName] = db[tableName].filter(x => !mockIds.includes(x.id));
        }

        const localEntry = { ...record, _pendingSync: !!this.supabaseClient };
        const existingIdx = db[tableName].findIndex(x => String(x.id) === String(record.id));
        if (existingIdx >= 0) {
            db[tableName][existingIdx] = localEntry;
        } else {
            db[tableName].unshift(localEntry);
        }
        this.saveLocalDatabase(db);

        // 2. ถ้าเชื่อมต่อ Supabase ส่งข้อมูลขึ้น Cloud
        if (this.supabaseClient) {
            try {
                let cloudPayload = this.sanitizeForSupabase(tableName, record);
                if (tableName === 'monthly_reports' && (!cloudPayload.id || cloudPayload.id.startsWith('mr-'))) {
                    cloudPayload.id = generateUUID();
                }
                let { data, error } = await this.supabaseClient.from(tableName).insert([cloudPayload]).select();

                // Self-healing schema retry: If Supabase reports a column does not exist in schema cache
                let retryCount = 0;
                while (error && error.message && retryCount < 15) {
                    const colMatch = error.message.match(/Could not find the '([^']+)' column/i)
                                  || error.message.match(/column "([^"]+)" of relation "[^"]+" does not exist/i);
                    if (colMatch && colMatch[1] && cloudPayload[colMatch[1]] !== undefined) {
                        const missingCol = colMatch[1];
                        console.warn(`Supabase schema mismatch on insert [${tableName}]: column '${missingCol}' does not exist on Supabase Cloud. Retrying without it (attempt ${retryCount + 1})...`);
                        delete cloudPayload[missingCol];
                        retryCount++;
                        const retryRes = await this.supabaseClient.from(tableName).insert([cloudPayload]).select();
                        data = retryRes.data;
                        error = retryRes.error;
                    } else {
                        break;
                    }
                }

                if (error) {
                    console.error(`Supabase insert failed on ${tableName}:`, error);
                    return {
                        success: false,
                        savedLocal: true,
                        error: error.message || JSON.stringify(error),
                        record: record,
                        data: record
                    };
                }
                if (data && data.length > 0) {
                    this.isSupabaseConnected = true;
                    const savedRow = { ...data[0] };
                    if (tableName === 'influent_wastewater' && savedRow.groundwater_used === undefined && record.groundwater_used !== undefined) {
                        savedRow.groundwater_used = record.groundwater_used;
                    }
                    // อัปเดตข้อมูลที่เซิร์ฟเวอร์ตอบกลับลง LocalStore (ลบ _pendingSync)
                    const freshDb = this.getLocalDatabase();
                    if (!freshDb[tableName]) freshDb[tableName] = [];
                    const fIdx = freshDb[tableName].findIndex(x => String(x.id) === String(record.id));
                    if (fIdx >= 0) freshDb[tableName][fIdx] = savedRow;
                    else freshDb[tableName].unshift(savedRow);
                    this.saveLocalDatabase(freshDb);

                    this.logAction("เพิ่มข้อมูล", `เพิ่มข้อมูลลงในตาราง ${tableName} (Supabase Cloud)`);
                    return {
                        success: true,
                        savedSupabase: true,
                        record: savedRow,
                        data: savedRow
                    };
                }
            } catch (err) {
                console.error(`Supabase insert exception on ${tableName}:`, err);
                return {
                    success: false,
                    savedLocal: true,
                    error: err.message,
                    record: record,
                    data: record
                };
            }
        }

        // โหมด Local-Only: ล้าง flag _pendingSync
        delete localEntry._pendingSync;
        this.saveLocalDatabase(db);
        this.logAction("เพิ่มข้อมูล", `บันทึกข้อมูลตาราง ${tableName} ลง Local Storage สำเร็จ`);
        return {
            success: true,
            savedLocal: true,
            record: record,
            data: record
        };
    }

    // แก้ไขข้อมูล
    async update(tableName, id, updates) {
        // ปรับแต่งและแปลงวันที่ให้อยู่ในรูปแบบ ISO มาตรฐานเหมือนใน insert()
        if (updates.recorded_at && window.App && typeof window.App.parseDateSmart === 'function') {
            updates.recorded_at = window.App.parseDateSmart(updates.recorded_at);
        }
        if (updates.sampling_date && window.App && typeof window.App.parseDateSmart === 'function') {
            updates.sampling_date = window.App.parseDateSmart(updates.sampling_date, true);
        }
        if (updates.report_date && window.App && typeof window.App.parseDateSmart === 'function') {
            updates.report_date = window.App.parseDateSmart(updates.report_date, true);
        }

        // ดึงรายการเดิมใน LocalStorage เพื่อใช้คำนวณกรณีแก้ไขบางฟิลด์ (Partial update)
        const db = this.getLocalDatabase();
        const existingLocal = (db[tableName] || []).find(item => String(item.id) === String(id)) || null;

        if (tableName === 'influent_wastewater' && (updates.meter_start !== undefined || updates.meter_today !== undefined || updates.groundwater_used !== undefined || updates.total_water_used !== undefined)) {
            this.applyInfluentCalculations(updates, existingLocal);
        }

        if (tableName === 'electricity_consumption' && (updates.meter_start !== undefined || updates.meter_today !== undefined || updates.unit_price !== undefined || updates.total_kwh !== undefined)) {
            const mergedStart = updates.meter_start !== undefined ? updates.meter_start : (existingLocal ? existingLocal.meter_start : null);
            const mergedToday = updates.meter_today !== undefined ? updates.meter_today : (existingLocal ? existingLocal.meter_today : null);
            const mergedRateRaw = updates.unit_price !== undefined ? updates.unit_price : (existingLocal ? existingLocal.unit_price : APP_CONFIG.defaultElectricityRate);
            const parsedRate = parseFloat(mergedRateRaw);
            const unitPrice = !isNaN(parsedRate) && parsedRate >= 0 ? parsedRate : APP_CONFIG.defaultElectricityRate;
            const hasStart = mergedStart !== null && mergedStart !== undefined && mergedStart !== '' && !isNaN(parseFloat(mergedStart));
            const hasToday = mergedToday !== null && mergedToday !== undefined && mergedToday !== '' && !isNaN(parseFloat(mergedToday));
            let kwh = 0;
            if (hasStart && hasToday && (parseFloat(mergedStart) > 0 || parseFloat(mergedToday) > 0)) {
                kwh = Math.max(0, parseFloat(mergedToday) - parseFloat(mergedStart));
            } else if (updates.total_kwh !== undefined && updates.total_kwh !== null && !isNaN(parseFloat(updates.total_kwh))) {
                kwh = Math.max(0, parseFloat(updates.total_kwh));
            } else if (existingLocal && existingLocal.total_kwh !== undefined && !isNaN(parseFloat(existingLocal.total_kwh))) {
                kwh = Math.max(0, parseFloat(existingLocal.total_kwh));
            }
            updates.unit_price = parseFloat(unitPrice.toFixed(2));
            updates.total_kwh = parseFloat(kwh.toFixed(2));
            updates.electricity_cost = parseFloat((kwh * unitPrice).toFixed(2));
        }

        // 1. อัปเดตใน LocalStorage เสมอ
        let updatedLocalItem = null;
        if (db[tableName]) {
            const idx = db[tableName].findIndex(item => String(item.id) === String(id) || (tableName === 'monthly_reports' && updates.report_month && String(item.report_month || '').trim().slice(0,7) === String(updates.report_month).trim().slice(0,7)));
            if (idx !== -1) {
                db[tableName][idx] = { ...db[tableName][idx], ...updates };
                this.saveLocalDatabase(db);
                updatedLocalItem = db[tableName][idx];
            }
        }

        // กรณีพิเศษสำหรับ monthly_reports: ซิงค์ตาม report_month บน Supabase Cloud โดยตรง 100%
        if (tableName === 'monthly_reports' && this.supabaseClient) {
            try {
                const targetMonth = updates.report_month || (updatedLocalItem && updatedLocalItem.report_month);
                const normMonth = targetMonth ? String(targetMonth).trim().slice(0, 7) : null;
                if (normMonth) updates.report_month = normMonth;

                let cloudTargetId = id;
                if (normMonth) {
                    const { data: cloudRow } = await this.supabaseClient
                        .from('monthly_reports')
                        .select('id')
                        .eq('report_month', normMonth)
                        .maybeSingle();
                    if (cloudRow && cloudRow.id) {
                        cloudTargetId = cloudRow.id;
                    }
                }

                let cloudPayload = this.sanitizeForSupabase('monthly_reports', updates);
                delete cloudPayload.id;

                let updRes = null;
                if (cloudTargetId) {
                    updRes = await this.supabaseClient.from('monthly_reports').update(cloudPayload).eq('id', cloudTargetId).select();
                    let retryCount = 0;
                    while (updRes && updRes.error && updRes.error.message && retryCount < 15) {
                        const colMatch = updRes.error.message.match(/Could not find the '([^']+)' column/i)
                                      || updRes.error.message.match(/column "([^"]+)" of relation "[^"]+" does not exist/i);
                        if (colMatch && colMatch[1] && cloudPayload[colMatch[1]] !== undefined) {
                            const missingCol = colMatch[1];
                            console.warn(`Supabase schema mismatch on update [monthly_reports]: column '${missingCol}' does not exist on Supabase Cloud. Retrying without it (attempt ${retryCount + 1})...`);
                            delete cloudPayload[missingCol];
                            retryCount++;
                            updRes = await this.supabaseClient.from('monthly_reports').update(cloudPayload).eq('id', cloudTargetId).select();
                        } else {
                            break;
                        }
                    }
                }

                if (updRes && updRes.data && updRes.data.length > 0) {
                    const savedRow = updRes.data[0];
                    this.isSupabaseConnected = true;
                    const freshDb = this.getLocalDatabase();
                    const fIdx = (freshDb['monthly_reports'] || []).findIndex(x => 
                        x.id === id || x.id === cloudTargetId || (normMonth && String(x.report_month).trim().slice(0,7) === normMonth)
                    );
                    if (fIdx >= 0) freshDb['monthly_reports'][fIdx] = savedRow;
                    else {
                        if (!freshDb['monthly_reports']) freshDb['monthly_reports'] = [];
                        freshDb['monthly_reports'].unshift(savedRow);
                    }
                    this.saveLocalDatabase(freshDb);
                    this.logAction("แก้ไขข้อมูล", `อัปเดตรายงานประจำเดือน ${normMonth || id} บน Supabase Cloud สำเร็จ`);
                    return {
                        success: true,
                        savedSupabase: true,
                        record: savedRow,
                        data: savedRow
                    };
                } else {
                    // หากยังไม่มีบน Supabase ให้เพิ่มเป็นแถวใหม่ (Insert as new month)
                    console.log(`[Store] Monthly report ${normMonth || id} not on Supabase, inserting...`);
                    const fullRecord = updatedLocalItem || { ...updates };
                    let insPayload = this.sanitizeForSupabase('monthly_reports', fullRecord);
                    if (!insPayload.id || insPayload.id.startsWith('mr-')) {
                        insPayload.id = generateUUID();
                    }
                    if (normMonth) insPayload.report_month = normMonth;
                    let insRes = await this.supabaseClient.from('monthly_reports').insert([insPayload]).select();
                    let retryCount = 0;
                    while (insRes && insRes.error && insRes.error.message && retryCount < 15) {
                        const colMatch = insRes.error.message.match(/Could not find the '([^']+)' column/i)
                                      || insRes.error.message.match(/column "([^"]+)" of relation "[^"]+" does not exist/i);
                        if (colMatch && colMatch[1] && insPayload[colMatch[1]] !== undefined) {
                            const missingCol = colMatch[1];
                            console.warn(`Supabase schema mismatch on insert [monthly_reports]: column '${missingCol}' does not exist on Supabase Cloud. Retrying without it (attempt ${retryCount + 1})...`);
                            delete insPayload[missingCol];
                            retryCount++;
                            insRes = await this.supabaseClient.from('monthly_reports').insert([insPayload]).select();
                        } else {
                            break;
                        }
                    }
                    if (insRes.data && insRes.data.length > 0) {
                        const savedRow = insRes.data[0];
                        this.isSupabaseConnected = true;
                        const freshDb = this.getLocalDatabase();
                        const fIdx = (freshDb['monthly_reports'] || []).findIndex(x => 
                            x.id === id || (normMonth && String(x.report_month).trim().slice(0,7) === normMonth)
                        );
                        if (fIdx >= 0) freshDb['monthly_reports'][fIdx] = savedRow;
                        else {
                            if (!freshDb['monthly_reports']) freshDb['monthly_reports'] = [];
                            freshDb['monthly_reports'].unshift(savedRow);
                        }
                        this.saveLocalDatabase(freshDb);
                        this.logAction("เพิ่มข้อมูล", `บันทึกรายงานประจำเดือน ${normMonth} ขึ้น Supabase Cloud สำเร็จ`);
                        return {
                            success: true,
                            savedSupabase: true,
                            record: savedRow,
                            data: savedRow
                        };
                    } else if (insRes.error) {
                        console.error('[Store] Supabase monthly_reports insert error:', insRes.error);
                        return {
                            success: false,
                            savedLocal: true,
                            error: insRes.error.message,
                            record: updatedLocalItem
                        };
                    }
                }
            } catch (err) {
                console.error('[Store] Supabase monthly_reports exception:', err);
                return {
                    success: false,
                    savedLocal: true,
                    error: err.message,
                    record: updatedLocalItem
                };
            }
        }

        // 2. อัปเดตใน Supabase สำหรับตารางทั่วไป
        if (this.supabaseClient && tableName !== 'monthly_reports') {
            try {
                let cloudPayload = this.sanitizeForSupabase(tableName, updates);
                delete cloudPayload.id;
                let { data, error } = await this.supabaseClient.from(tableName).update(cloudPayload).eq('id', id).select();

                // Self-healing schema retry: If Supabase reports a column does not exist in schema cache
                let retryCount = 0;
                while (error && error.message && retryCount < 15) {
                    const colMatch = error.message.match(/Could not find the '([^']+)' column/i)
                                  || error.message.match(/column "([^"]+)" of relation "[^"]+" does not exist/i);
                    if (colMatch && colMatch[1] && cloudPayload[colMatch[1]] !== undefined) {
                        const missingCol = colMatch[1];
                        console.warn(`Supabase schema mismatch on update [${tableName}]: column '${missingCol}' does not exist on Supabase Cloud. Retrying without it (attempt ${retryCount + 1})...`);
                        delete cloudPayload[missingCol];
                        retryCount++;
                        const retryRes = await this.supabaseClient.from(tableName).update(cloudPayload).eq('id', id).select();
                        data = retryRes.data;
                        error = retryRes.error;
                    } else {
                        break;
                    }
                }

                // Fallback: If record does not exist on Supabase Cloud (e.g. from local sample data)
                // perform an upsert with full payload
                if (!error && (!data || data.length === 0)) {
                    console.log(`Record ${id} not found on Supabase ${tableName}, performing upsert...`);
                    const fullRecord = updatedLocalItem || { id, ...updates };
                    let fullPayload = this.sanitizeForSupabase(tableName, fullRecord);
                    if (!fullPayload.id) fullPayload.id = id;
                    let upsertRes = await this.supabaseClient.from(tableName).upsert([fullPayload]).select();
                    let upError = upsertRes.error;
                    let upRetry = 0;
                    while (upError && upError.message && upRetry < 15) {
                        const colMatch = upError.message.match(/Could not find the '([^']+)' column/i)
                                      || upError.message.match(/column "([^"]+)" of relation "[^"]+" does not exist/i);
                        if (colMatch && colMatch[1] && fullPayload[colMatch[1]] !== undefined) {
                            delete fullPayload[colMatch[1]];
                            upRetry++;
                            upsertRes = await this.supabaseClient.from(tableName).upsert([fullPayload]).select();
                            upError = upsertRes.error;
                        } else {
                            break;
                        }
                    }
                    if (upsertRes.data && upsertRes.data.length > 0) {
                        this.isSupabaseConnected = true;
                        this.logAction("แก้ไขข้อมูล", `บันทึกซิงค์ข้อมูล ${tableName} ID: ${id} ขึ้น Supabase Cloud สำเร็จ`);
                        return {
                            success: true,
                            savedSupabase: true,
                            record: upsertRes.data[0]
                        };
                    }
                }

                if (error) {
                    console.error(`Supabase update error:`, error);
                    return {
                        success: false,
                        savedLocal: true,
                        error: error.message,
                        record: updatedLocalItem
                    };
                }
                if (data && data.length > 0) {
                    this.isSupabaseConnected = true;
                    const savedRow = { ...data[0] };
                    if (tableName === 'influent_wastewater' && savedRow.groundwater_used === undefined && updates.groundwater_used !== undefined) {
                        savedRow.groundwater_used = updates.groundwater_used;
                    }
                    const freshDb = this.getLocalDatabase();
                    if (!freshDb[tableName]) freshDb[tableName] = [];
                    const fIdx = freshDb[tableName].findIndex(x => String(x.id) === String(id));
                    if (fIdx >= 0) freshDb[tableName][fIdx] = savedRow;
                    this.saveLocalDatabase(freshDb);

                    this.logAction("แก้ไขข้อมูล", `แก้ไขข้อมูลในตาราง ${tableName} ID: ${id} (Supabase Cloud)`);
                    return {
                        success: true,
                        savedSupabase: true,
                        record: savedRow,
                        data: savedRow
                    };
                }
            } catch (err) {
                console.error(`Supabase update exception:`, err);
                return {
                    success: false,
                    savedLocal: true,
                    error: err.message,
                    record: updatedLocalItem
                };
            }
        }

        this.logAction("แก้ไขข้อมูล", `แก้ไขข้อมูล ${tableName} สำเร็จ`);
        return {
            success: true,
            savedLocal: true,
            record: updatedLocalItem
        };
    }

    // ลบข้อมูล
    async delete(tableName, id) {
        let cloudDeleted = false;
        let cloudError = null;
        if (this.supabaseClient) {
            try {
                const { error } = await this.supabaseClient.from(tableName).delete().eq('id', id);
                if (error) {
                    console.warn(`Supabase delete error:`, error);
                    cloudError = error.message;
                } else {
                    this.isSupabaseConnected = true;
                    cloudDeleted = true;
                }
            } catch (err) {
                console.warn(`Supabase delete exception:`, err);
                cloudError = err.message;
            }
        }

        const db = this.getLocalDatabase();
        if (db[tableName]) {
            const beforeLen = db[tableName].length;
            db[tableName] = db[tableName].filter(item => String(item.id) !== String(id));
            this.saveLocalDatabase(db);
            this.logAction("ลบข้อมูล", `ลบข้อมูลจากตาราง ${tableName} ID: ${id}`);
            return cloudDeleted || db[tableName].length < beforeLen || !cloudError;
        }
        return cloudDeleted;
    }

    // ล้างข้อมูลเฉพาะตาราง (ทั้ง Supabase และ Local Storage)
    async clearTable(tableName) {
        // 1. ลบใน Supabase ถ้าเชื่อมต่ออยู่
        if (this.supabaseClient) {
            try {
                const { error } = await this.supabaseClient
                    .from(tableName)
                    .delete()
                    .neq('id', '00000000-0000-0000-0000-000000000000');
                if (error) {
                    console.warn(`Supabase clearTable error on ${tableName}:`, error);
                } else {
                    this.isSupabaseConnected = true;
                    console.log(`Supabase cleared table ${tableName} successfully`);
                }
            } catch (err) {
                console.warn(`Supabase clearTable exception on ${tableName}:`, err);
            }
        }

        // 2. ลบใน LocalStorage
        const db = this.getLocalDatabase();
        db[tableName] = [];
        this.saveLocalDatabase(db);
        this.logAction("ล้างข้อมูลตาราง", `ลบข้อมูลทั้งหมดในตาราง ${tableName} สำเร็จ`);
        return true;
    }

    // ล้างข้อมูลทั้งหมดในระบบ
    async clearAllData() {
        const tables = [
            'influent_wastewater',
            'electricity_consumption',
            'preliminary_water_quality',
            'quarterly_water_quality',
            'machinery_inspection',
            'maintenance_records',
            'risk_management',
            'incident_records',
            'system_logs',
            'monthly_reports',
            'report_storage',
            'treatment_manuals'
        ];

        if (this.supabaseClient) {
            for (const t of tables) {
                try {
                    await this.supabaseClient.from(t).delete().neq('id', '00000000-0000-0000-0000-000000000000');
                } catch (e) {
                    console.warn(`Error clearing ${t} in Supabase`, e);
                }
            }
        }

        const fallbackSample = window.SAMPLE_DATABASE || (typeof SAMPLE_DATABASE !== 'undefined' ? SAMPLE_DATABASE : {});
        const emptyDb = {
            users: fallbackSample.users ? JSON.parse(JSON.stringify(fallbackSample.users)) : [],
            equipment_ref: fallbackSample.equipment_ref ? JSON.parse(JSON.stringify(fallbackSample.equipment_ref)) : [],
            influent_wastewater: [],
            electricity_consumption: [],
            preliminary_water_quality: [],
            quarterly_water_quality: [],
            machinery_inspection: [],
            maintenance_records: [],
            risk_management: [],
            incident_records: [],
            system_logs: [],
            monthly_reports: [],
            report_storage: [],
            treatment_manuals: []
        };
        this.saveLocalDatabase(emptyDb);
        this.logAction("ล้างข้อมูลระบบ", "ผู้ดูแลระบบได้ทำการล้างข้อมูลทั้งหมดในระบบ");
        return true;
    }

    // คืนค่าข้อมูลตัวอย่าง (Seed Sample Data)
    async resetToDefault() {
        const fallbackSample = window.SAMPLE_DATABASE || (typeof SAMPLE_DATABASE !== 'undefined' ? SAMPLE_DATABASE : {});
        localStorage.setItem('wwtp_sample_data_seeded', 'true');
        this.saveLocalDatabase(JSON.parse(JSON.stringify(fallbackSample)));
        this.logAction("คืนค่าข้อมูลตัวอย่าง", "คืนค่าข้อมูลตัวอย่างเริ่มต้น 14 ตารางสำเร็จ");
        return true;
    }

    // นำเข้าข้อมูล
    async importData(importedData) {
        try {
            const currentDb = this.getLocalDatabase();
            const merged = { ...currentDb, ...importedData };
            this.saveLocalDatabase(merged);
            this.logAction("นำเข้าข้อมูล", "นำเข้าไฟล์ข้อมูลสำเร็จ");
            return true;
        } catch (err) {
            console.error("Import error", err);
            return false;
        }
    }

    // ส่งออกข้อมูลทั้งหมดเป็น JSON
    async exportAll() {
        return this.getLocalDatabase();
    }

    // บันทึก Log การใช้งานระบบ (ตาราง system_logs)
    async logAction(action, details) {
        try {
            const currentUser = window.AuthService ? window.AuthService.getCurrentUser() : null;
            const userName = currentUser ? currentUser.full_name || currentUser.username : "ผู้ใช้งานทั่วไป";
            
            const logEntry = {
                id: generateUUID(),
                user_name: userName,
                action: action,
                recorded_at: new Date().toISOString(),
                details: details
            };

            const db = this.getLocalDatabase();
            if (!db.system_logs) db.system_logs = [];
            db.system_logs.unshift(logEntry);
            if (db.system_logs.length > 500) db.system_logs.pop();
            this.saveLocalDatabase(db);

            if (this.supabaseClient) {
                this.supabaseClient.from('system_logs').insert([logEntry]).then(() => {});
            }
        } catch (err) {
            console.warn("Log action error:", err);
        }
    }
}

// สร้าง Instance และผูกเข้ากับ window
window.DataStore = new DataStore();
