/**
 * ============================================================================
 * ระบบจัดการระบบบำบัดน้ำเสีย โรงพยาบาล ๕๐ พรรษา มหาวชิราลงกรณ (SPA)
 * ATTACHMENT-MANAGER.JS - Universal Media & Attachment Controller
 * รองรับ: อัปโหลดรูปภาพ (JPG, PNG, WEBP), ไฟล์เอกสาร PDF, ถ่ายรูปสดจากกล้อง, ลิงก์ URL
 * ============================================================================
 */

class AttachmentManager {
    constructor() {
        this.activeCameraStream = null;
        this.cameraTargetCallback = null;
    }

    _esc(str) {
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    /**
     * บีบอัดรูปภาพและแปลงไฟล์เป็น Base64 Data URL (Images, PDF, Office Docs)
     */
    async processFile(file, maxDimension = 1400, quality = 0.82) {
        if (!file) return null;

        // ป้องกันไฟล์ขนาดใหญ่เกินไป (> 10 MB) ที่อาจทำให้ LocalStorage/Supabase ปฏิเสธ
        const MAX_BYTES = 10 * 1024 * 1024;
        if (file.size > MAX_BYTES) {
            throw new Error(`ไฟล์ "${file.name}" มีขนาดใหญ่เกิน 10 MB (${this.formatFileSize(file.size)}) กรุณาย่อขนาดไฟล์ก่อนอัปโหลด`);
        }

        const meta = this.detectFileTypeMeta(file.name, file.type);
        const isPdf = meta.type === 'pdf';
        const isImage = meta.type === 'image';

        if (isPdf) {
            return new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = () => {
                    resolve({
                        type: 'pdf',
                        name: file.name,
                        size: this.formatFileSize(file.size),
                        data: reader.result,
                        uploadedAt: new Date().toISOString()
                    });
                };
                reader.onerror = (err) => reject(err);
                reader.readAsDataURL(file);
            });
        }

        if (isImage) {
            return new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onload = (e) => {
                    const img = new Image();
                    img.onload = () => {
                        let width = img.width;
                        let height = img.height;

                        if (width > maxDimension || height > maxDimension) {
                            if (width > height) {
                                height = Math.round((height * maxDimension) / width);
                                width = maxDimension;
                            } else {
                                width = Math.round((width * maxDimension) / height);
                                height = maxDimension;
                            }
                        }

                        const canvas = document.createElement('canvas');
                        canvas.width = width;
                        canvas.height = height;
                        const ctx = canvas.getContext('2d');
                        // เติมพื้นหลังสีขาวก่อนแปลงเป็น JPEG เพื่อไม่ให้ภาพ PNG โปร่งใสกลายเป็นพื้นหลังดำ
                        ctx.fillStyle = '#ffffff';
                        ctx.fillRect(0, 0, width, height);
                        ctx.drawImage(img, 0, 0, width, height);

                        const compressedDataUrl = canvas.toDataURL('image/jpeg', quality);
                        resolve({
                            type: 'image',
                            name: file.name,
                            size: this.formatFileSize(Math.round((compressedDataUrl.length * 3) / 4)),
                            data: compressedDataUrl,
                            uploadedAt: new Date().toISOString()
                        });
                    };
                    img.onerror = () => {
                        resolve({
                            type: 'image',
                            name: file.name,
                            size: this.formatFileSize(file.size),
                            data: e.target.result,
                            uploadedAt: new Date().toISOString()
                        });
                    };
                    img.src = e.target.result;
                };
                reader.onerror = (err) => reject(err);
                reader.readAsDataURL(file);
            });
        }

        // Office & Generic Document (Word, Excel, CSV, etc.)
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
                resolve({
                    type: meta.type || 'doc',
                    name: file.name,
                    size: this.formatFileSize(file.size),
                    data: reader.result,
                    uploadedAt: new Date().toISOString()
                });
            };
            reader.onerror = (err) => reject(err);
            reader.readAsDataURL(file);
        });
    }

    /**
     * แปลง URL เป็น Object Attachment
     */
    processUrl(urlStr) {
        if (!urlStr || typeof urlStr !== 'string') return null;
        const cleanUrl = urlStr.trim();
        if (!cleanUrl) return null;

        const meta = this.detectFileTypeMeta(cleanUrl);
        let fileName = cleanUrl.split('/').pop().split('?')[0] || (meta.type === 'pdf' ? 'เอกสาร_PDF.pdf' : 'รูปภาพแนบ.jpg');
        try { fileName = decodeURIComponent(fileName); } catch (e) {}
        if (fileName.length > 35) fileName = fileName.substring(0, 32) + '...';

        return {
            type: meta.type === 'doc' && !cleanUrl.startsWith('data:') ? 'image' : meta.type,
            name: fileName,
            size: 'ลิงก์ภายนอก',
            data: cleanUrl,
            uploadedAt: new Date().toISOString()
        };
    }

    /**
     * แปลง Raw Data หรือ Array เป็น Normalized Attachment Objects
     */
    normalizeAttachments(raw) {
        if (!raw) return [];
        let list = [];

        if (Array.isArray(raw)) {
            list = raw;
        } else if (typeof raw === 'object' && raw.data) {
            list = [raw];
        } else if (typeof raw === 'string') {
            const trimmed = raw.trim();
            if ((trimmed.startsWith('[') && trimmed.endsWith(']')) || (trimmed.startsWith('{') && trimmed.endsWith('}'))) {
                try {
                    const parsed = JSON.parse(trimmed);
                    if (Array.isArray(parsed)) list = parsed;
                    else if (parsed && typeof parsed === 'object') list = [parsed];
                } catch (e) {
                    let inner = trimmed.substring(1, trimmed.length - 1).trim();
                    if (inner.startsWith('"') && inner.endsWith('"')) {
                        inner = inner.substring(1, inner.length - 1);
                    }
                    if (inner) list = [inner];
                }
            } else if (trimmed) {
                list = [trimmed];
            }
        }

        return list.map(item => {
            if (!item) return null;
            if (typeof item === 'object' && item.data) {
                const detected = this.detectFileTypeMeta(item.name || '', item.data || '');
                return {
                    ...item,
                    type: item.type || detected.type || 'image',
                    name: item.name || detected.label || 'ไฟล์แนบ'
                };
            }
            if (typeof item === 'string') {
                let str = item.trim();
                if (str.startsWith('["') && str.endsWith('"]')) {
                    str = str.substring(2, str.length - 2);
                } else if (str.startsWith('[') && str.endsWith(']')) {
                    str = str.substring(1, str.length - 1);
                }
                if (str.startsWith('"') && str.endsWith('"')) {
                    str = str.substring(1, str.length - 1);
                }
                str = str.trim();
                if (!str) return null;

                const meta = this.detectFileTypeMeta('', str);
                const resolvedType = (meta.type === 'doc' && !str.startsWith('data:')) ? 'image' : meta.type;
                const defaultName = resolvedType === 'pdf' ? 'เอกสาร PDF' : resolvedType === 'excel' ? 'เอกสาร Excel' : resolvedType === 'word' ? 'เอกสาร Word' : resolvedType === 'doc' ? 'เอกสารแนบ' : 'รูปภาพ';
                return {
                    type: resolvedType,
                    name: defaultName,
                    size: str.startsWith('data:') ? this.formatFileSize(Math.round((str.length * 3) / 4)) : 'ลิงก์ภายนอก',
                    data: str,
                    uploadedAt: new Date().toISOString()
                };
            }
            return null;
        }).filter(Boolean);
    }

    /**
     * แปลง Attachment Objects กลับเป็น Format ที่พร้อมบันทึกลง Database
     */
    serializeAttachments(attachmentList, singleMode = false) {
        if (!attachmentList || attachmentList.length === 0) return '';
        if (singleMode) {
            const first = attachmentList[0];
            return typeof first === 'object' ? first.data : first;
        }
        return JSON.stringify(attachmentList);
    }

    /**
     * Render Attachment Widget ในฟอร์ม
     */
    renderWidget({
        containerId,
        items = [],
        badgeId = null,
        singleMode = false,
        themeColor = 'purple'
    }) {
        const container = document.getElementById(containerId);
        if (!container) return;

        if (badgeId) {
            const badge = document.getElementById(badgeId);
            if (badge) {
                badge.textContent = `${items.length} รายการ`;
            }
        }

        if (items.length === 0) {
            container.innerHTML = `
                <div class="image-fallback-box col-span-full py-5 text-center text-slate-500 text-xs border border-dashed border-slate-800 rounded-xl bg-slate-950/40">
                    <i class="fa-solid fa-cloud-arrow-up text-3xl mb-2 block text-slate-600"></i>
                    <span class="text-slate-400 font-medium">ยังไม่มีไฟล์แนบ</span>
                    <p class="text-[11px] text-slate-500 mt-0.5">คลิก "เลือกไฟล์", "ถ่ายรูป" หรือ "วางลิงก์ URL" เพื่อแนบรูปภาพหรือเอกสาร PDF</p>
                </div>
            `;
            return;
        }

        const cardsHtml = items.map((item, idx) => {
            const isPdf = item.type === 'pdf' || (typeof item.data === 'string' && (item.data.startsWith('data:application/pdf') || item.data.toLowerCase().includes('.pdf')));
            const isDoc = item.type === 'doc';

            if (isPdf) {
                return `
                    <div class="attachment-card pdf-card group relative p-2.5 rounded-xl bg-slate-900 border border-slate-700/80 hover:border-red-500/70 transition-all shadow-md flex flex-col justify-between">
                        <div class="flex items-start gap-2.5">
                            <div class="w-10 h-10 rounded-lg bg-red-950/80 border border-red-800/80 flex items-center justify-center text-red-400 shrink-0 text-lg">
                                <i class="fa-solid fa-file-pdf"></i>
                            </div>
                            <div class="min-w-0 flex-1">
                                <div class="text-xs font-bold text-white truncate" title="${item.name || 'เอกสาร PDF'}">${item.name || 'เอกสาร PDF'}</div>
                                <div class="text-[10px] text-slate-400 font-mono mt-0.5">${item.size || 'PDF'}</div>
                            </div>
                        </div>
                        <div class="mt-2.5 pt-2 border-t border-slate-800 flex items-center justify-between gap-1">
                            <button type="button" class="btn btn-outline btn-sm text-[11px] py-0.5 px-2 text-red-400 border-red-500/40 hover:bg-red-500/20" onclick="window.AttachmentManager.viewItem(${idx}, '${containerId}')">
                                <i class="fa-solid fa-eye"></i> เปิดดู PDF
                            </button>
                            <button type="button" class="btn btn-outline btn-icon btn-sm text-rose-400 hover:text-white" onclick="window.AttachmentManager.triggerRemove('${containerId}', ${idx})" title="ลบเอกสารนี้">
                                <i class="fa-solid fa-trash-can text-xs"></i>
                            </button>
                        </div>
                    </div>
                `;
            }

            if (isDoc) {
                return `
                    <div class="attachment-card doc-card group relative p-2.5 rounded-xl bg-slate-900 border border-slate-700/80 hover:border-blue-500/70 transition-all shadow-md flex flex-col justify-between">
                        <div class="flex items-start gap-2.5">
                            <div class="w-10 h-10 rounded-lg bg-blue-950/80 border border-blue-800/80 flex items-center justify-center text-blue-400 shrink-0 text-lg">
                                <i class="fa-solid fa-file-lines"></i>
                            </div>
                            <div class="min-w-0 flex-1">
                                <div class="text-xs font-bold text-white truncate" title="${item.name || 'ไฟล์เอกสาร'}">${item.name || 'ไฟล์เอกสาร'}</div>
                                <div class="text-[10px] text-slate-400 font-mono mt-0.5">${item.size || 'Document'}</div>
                            </div>
                        </div>
                        <div class="mt-2.5 pt-2 border-t border-slate-800 flex items-center justify-between gap-1">
                            <button type="button" class="btn btn-outline btn-sm text-[11px] py-0.5 px-2 text-blue-400 border-blue-500/40 hover:bg-blue-500/20" onclick="window.AttachmentManager.viewItem(${idx}, '${containerId}')">
                                <i class="fa-solid fa-eye"></i> เปิดดู
                            </button>
                            <button type="button" class="btn btn-outline btn-icon btn-sm text-rose-400 hover:text-white" onclick="window.AttachmentManager.triggerRemove('${containerId}', ${idx})" title="ลบไฟล์นี้">
                                <i class="fa-solid fa-trash-can text-xs"></i>
                            </button>
                        </div>
                    </div>
                `;
            }

            // Image Card
            const imgSrc = item.data || item;
            return `
                <div class="attachment-card image-card group relative rounded-xl overflow-hidden bg-slate-900 border border-slate-700/80 hover:border-${themeColor}-500/70 transition-all shadow-md">
                    <span class="attachment-badge">#${idx + 1}</span>
                    <button type="button" class="attachment-delete-btn" onclick="window.AttachmentManager.triggerRemove('${containerId}', ${idx})" title="ลบรูปภาพนี้">
                        <i class="fa-solid fa-xmark"></i>
                    </button>
                    <div class="image-thumb-box cursor-pointer" onclick="window.AttachmentManager.viewItem(${idx}, '${containerId}')">
                        <img src="${imgSrc}" class="w-full h-28 object-cover group-hover:scale-105 transition-transform duration-200" alt="รูปแนบ" />
                    </div>
                    <div class="p-1.5 bg-slate-950/90 border-t border-slate-800 flex items-center justify-between text-[10px] text-slate-400 font-mono">
                        <span class="truncate max-w-[90px]">${item.name || 'รูปภาพ'}</span>
                        <span>${item.size || ''}</span>
                    </div>
                </div>
            `;
        }).join('');

        container.innerHTML = cardsHtml;
    }

    /**
     * ผูก Attachments Helper สำหรับ Modal ใดๆ ในแอป
     */
    bindFormAttachments({
        moduleInstance,
        itemsProperty = 'uploadedImages',
        containerId,
        fileInputId,
        browseBtnId,
        cameraInputId,
        cameraBtnId,
        urlInputId,
        addUrlBtnId,
        clearBtnId = null,
        badgeId = null,
        themeColor = 'cyan',
        singleMode = false
    }) {
        // 1. Browse Files (Images + PDF)
        const btnBrowse = document.getElementById(browseBtnId);
        const inputFiles = document.getElementById(fileInputId);
        if (btnBrowse && inputFiles) {
            btnBrowse.addEventListener('click', () => inputFiles.click());
            inputFiles.addEventListener('change', async (e) => {
                const files = Array.from(e.target.files || []);
                if (files.length === 0) return;

                Swal.fire({
                    title: 'กำลังประมวลผลไฟล์...',
                    allowOutsideClick: false,
                    didOpen: () => Swal.showLoading()
                });

                for (const file of files) {
                    try {
                        const processed = await this.processFile(file);
                        if (processed) {
                            if (singleMode) {
                                moduleInstance[itemsProperty] = [processed];
                            } else {
                                if (!Array.isArray(moduleInstance[itemsProperty])) moduleInstance[itemsProperty] = [];
                                moduleInstance[itemsProperty].push(processed);
                            }
                        }
                    } catch (err) {
                        console.error("File read error:", err);
                    }
                }

                inputFiles.value = '';
                Swal.close();
                this.updateContainerDisplay(moduleInstance, itemsProperty, containerId, badgeId, themeColor, singleMode);
            });
        }

        // 2. Camera Trigger (Native Phone Camera or Web Live Capture)
        const btnCamera = document.getElementById(cameraBtnId);
        const inputCamera = document.getElementById(cameraInputId);
        if (btnCamera && inputCamera) {
            btnCamera.addEventListener('click', () => {
                // If mobile/tablet touch device, click the native camera file input
                if (window.innerWidth < 1024 || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
                    inputCamera.click();
                } else {
                    // On desktop, open Live Camera Snapshot Modal
                    this.openLiveCameraModal((capturedDataUrl) => {
                        const photoObj = {
                            type: 'image',
                            name: `ภาพถ่าย_${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.jpg`,
                            size: this.formatFileSize(Math.round((capturedDataUrl.length * 3) / 4)),
                            data: capturedDataUrl,
                            uploadedAt: new Date().toISOString()
                        };
                        if (singleMode) {
                            moduleInstance[itemsProperty] = [photoObj];
                        } else {
                            if (!Array.isArray(moduleInstance[itemsProperty])) moduleInstance[itemsProperty] = [];
                            moduleInstance[itemsProperty].push(photoObj);
                        }
                        this.updateContainerDisplay(moduleInstance, itemsProperty, containerId, badgeId, themeColor, singleMode);
                    });
                }
            });

            inputCamera.addEventListener('change', async (e) => {
                const files = Array.from(e.target.files || []);
                if (files.length === 0) return;

                Swal.fire({ title: 'กำลังประมวลผลรูปถ่าย...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
                for (const file of files) {
                    try {
                        const processed = await this.processFile(file);
                        if (processed) {
                            if (singleMode) {
                                moduleInstance[itemsProperty] = [processed];
                            } else {
                                if (!Array.isArray(moduleInstance[itemsProperty])) moduleInstance[itemsProperty] = [];
                                moduleInstance[itemsProperty].push(processed);
                            }
                        }
                    } catch (err) {
                        console.error("Camera process error:", err);
                    }
                }
                inputCamera.value = '';
                Swal.close();
                this.updateContainerDisplay(moduleInstance, itemsProperty, containerId, badgeId, themeColor, singleMode);
            });
        }

        // 3. Add URL Input
        const btnAddUrl = document.getElementById(addUrlBtnId);
        const inputUrl = document.getElementById(urlInputId);
        if (btnAddUrl && inputUrl) {
            const handleAddUrl = () => {
                const urlVal = inputUrl.value.trim();
                if (!urlVal) return;

                const processed = this.processUrl(urlVal);
                if (processed) {
                    if (singleMode) {
                        moduleInstance[itemsProperty] = [processed];
                    } else {
                        if (!Array.isArray(moduleInstance[itemsProperty])) moduleInstance[itemsProperty] = [];
                        moduleInstance[itemsProperty].push(processed);
                    }
                    inputUrl.value = '';
                    this.updateContainerDisplay(moduleInstance, itemsProperty, containerId, badgeId, themeColor, singleMode);
                }
            };

            btnAddUrl.addEventListener('click', handleAddUrl);
            inputUrl.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddUrl();
                }
            });
        }

        // 4. Clear All Button
        if (clearBtnId) {
            const btnClear = document.getElementById(clearBtnId);
            if (btnClear) {
                btnClear.addEventListener('click', () => {
                    moduleInstance[itemsProperty] = [];
                    this.updateContainerDisplay(moduleInstance, itemsProperty, containerId, badgeId, themeColor, singleMode);
                });
            }
        }

        // Registry for triggerRemove & viewItem
        window._activeAttachmentWidgets = window._activeAttachmentWidgets || {};
        window._activeAttachmentWidgets[containerId] = {
            moduleInstance,
            itemsProperty,
            containerId,
            clearBtnId,
            badgeId,
            themeColor,
            singleMode
        };
    }

    updateContainerDisplay(moduleInstance, itemsProperty, containerId, badgeId, themeColor, singleMode) {
        const items = moduleInstance[itemsProperty] || [];
        this.renderWidget({
            containerId,
            items,
            badgeId,
            singleMode,
            themeColor
        });

        // Toggle clear button visibility if present
        const widgetConfig = window._activeAttachmentWidgets && window._activeAttachmentWidgets[containerId];
        if (widgetConfig && widgetConfig.clearBtnId) {
            const btnClear = document.getElementById(widgetConfig.clearBtnId);
            if (btnClear) btnClear.style.display = items.length > 0 ? 'inline-block' : 'none';
        }
    }

    triggerRemove(containerId, index) {
        const config = window._activeAttachmentWidgets && window._activeAttachmentWidgets[containerId];
        if (!config) return;

        const { moduleInstance, itemsProperty, badgeId, themeColor, singleMode } = config;
        if (Array.isArray(moduleInstance[itemsProperty])) {
            moduleInstance[itemsProperty].splice(index, 1);
            this.updateContainerDisplay(moduleInstance, itemsProperty, containerId, badgeId, themeColor, singleMode);
        }
    }

    viewItem(index, containerId) {
        const config = window._activeAttachmentWidgets && window._activeAttachmentWidgets[containerId];
        if (!config) return;

        const items = config.moduleInstance[config.itemsProperty] || [];
        const item = items[index];
        if (!item) return;

        this.openMediaViewer(item);
    }

    openDataUrlInNewTab(dataUrl) {
        if (!dataUrl || typeof dataUrl !== 'string') return;
        if (!dataUrl.startsWith('data:')) {
            window.open(dataUrl, '_blank', 'noopener,noreferrer');
            return;
        }
        try {
            const parts = dataUrl.split(',');
            const mimeMatch = parts[0].match(/:(.*?);/);
            const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
            const bstr = atob(parts[1]);
            const u8arr = new Uint8Array(bstr.length);
            for (let i = 0; i < bstr.length; i++) u8arr[i] = bstr.charCodeAt(i);
            const blob = new Blob([u8arr], { type: mime });
            const blobUrl = URL.createObjectURL(blob);
            window.open(blobUrl, '_blank');
            setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
        } catch (e) {
            window.open(dataUrl, '_blank');
        }
    }

    /**
     * Modal แสดงผลภาพขยาย / ดูไฟล์ PDF เต็มหน้าจอ
     */
    openMediaViewer(item) {
        const data = typeof item === 'object' ? item.data : item;
        const name = (typeof item === 'object' && item.name) ? item.name : 'เอกสาร/รูปภาพ';
        const safeNameHtml = this._esc(name);
        const meta = this.detectFileTypeMeta(name, typeof data === 'string' ? data : '');
        const itemType = (typeof item === 'object' && item.type) ? item.type : meta.type;
        const isPdf = itemType === 'pdf' || meta.type === 'pdf';

        if (isPdf) {
            Swal.fire({
                title: `<div class="text-base font-bold text-white flex items-center justify-center gap-2"><i class="fa-solid fa-file-pdf text-red-400"></i> ${safeNameHtml}</div>`,
                html: `
                    <div class="w-full h-[70vh] bg-slate-950 rounded-xl overflow-hidden border border-slate-800">
                        <iframe src="${data}" class="w-full h-full border-0 rounded-xl"></iframe>
                    </div>
                `,
                width: '90vw',
                showCancelButton: true,
                cancelButtonText: 'ปิด',
                confirmButtonText: '<i class="fa-solid fa-arrow-up-right-from-square mr-1"></i> เปิดในแท็บใหม่',
                confirmButtonColor: '#ef4444',
                preConfirm: () => {
                    this.openDataUrlInNewTab(data);
                }
            });
            return;
        }

        const isWord = itemType === 'word' || meta.type === 'word';
        const isExcel = itemType === 'excel' || meta.type === 'excel';
        const isGenericDoc = itemType === 'doc' && !(typeof data === 'string' && data.startsWith('data:image/'));

        if (isWord || isExcel || isGenericDoc) {
            const isXls = isExcel;
            const iconClass = isXls ? 'fa-solid fa-file-excel text-emerald-400' : isWord ? 'fa-solid fa-file-word text-blue-400' : 'fa-solid fa-file-lines text-cyan-400';
            const typeLabel = isXls ? 'เอกสาร Microsoft Excel' : isWord ? 'เอกสาร Microsoft Word' : 'ไฟล์เอกสารแนบ';
            const btnColor = isXls ? '#10b981' : isWord ? '#3b82f6' : '#06b6d4';
            const ext = isXls ? '.xlsx' : isWord ? '.docx' : '';

            Swal.fire({
                title: `<div class="text-base font-bold text-white flex items-center justify-center gap-2"><i class="${iconClass}"></i> ${safeNameHtml}</div>`,
                html: `
                    <div class="p-6 text-center bg-slate-900 rounded-xl border border-slate-700 my-2">
                        <div class="mb-3"><i class="${iconClass} text-5xl"></i></div>
                        <p class="text-sm text-slate-200 font-bold mb-1">${typeLabel}</p>
                        <p class="text-xs text-slate-400">กรุณากดปุ่มด้านล่างเพื่อดาวน์โหลดและเปิดดูเอกสารด้วยโปรแกรมบนอุปกรณ์ของคุณ</p>
                    </div>
                `,
                showCancelButton: true,
                cancelButtonText: 'ปิด',
                confirmButtonText: '<i class="fa-solid fa-download mr-1"></i> ดาวน์โหลดไฟล์',
                confirmButtonColor: btnColor,
                preConfirm: () => {
                    try {
                        const link = document.createElement('a');
                        link.href = data;
                        const safeName = name ? (name.includes('.') || !ext ? name : name + ext) : ('เอกสาร' + ext);
                        link.download = safeName;
                        document.body.appendChild(link);
                        link.click();
                        document.body.removeChild(link);
                    } catch (e) {
                        this.openDataUrlInNewTab(data);
                    }
                }
            });
            return;
        }

        // Image Viewer
        Swal.fire({
            title: `<div class="text-sm font-bold text-white flex items-center justify-center gap-2"><i class="fa-solid fa-image text-cyan-400"></i> ${safeNameHtml}</div>`,
            imageUrl: data,
            imageAlt: name,
            imageWidth: 'auto',
            imageHeight: 'auto',
            customClass: {
                image: 'max-h-[75vh] object-contain rounded-xl border border-slate-700 shadow-2xl'
            },
            showCloseButton: true,
            showConfirmButton: true,
            confirmButtonText: 'ปิดภาพขยาย',
            confirmButtonColor: '#3b82f6'
        });
    }

    /**
     * Live Web Camera Modal for Instant Snapshot
     */
    openLiveCameraModal(onCaptureCallback) {
        this.cameraTargetCallback = onCaptureCallback;

        Swal.fire({
            title: '<div class="text-base font-bold text-white flex items-center justify-center gap-2"><i class="fa-solid fa-camera text-amber-400"></i> ถ่ายรูปภาพสดจากกล้อง (Live Camera)</div>',
            html: `
                <div class="space-y-3 p-1">
                    <div class="relative w-full max-w-[500px] h-[340px] bg-slate-950 rounded-xl overflow-hidden border border-slate-700 mx-auto flex items-center justify-center">
                        <video id="live-camera-video" autoplay playsinline class="w-full h-full object-cover"></video>
                        <canvas id="live-camera-canvas" style="display: none;"></canvas>
                        <div id="camera-loading-spinner" class="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/80 text-cyan-400 text-xs">
                            <i class="fa-solid fa-circle-notch fa-spin text-2xl mb-2"></i>
                            <span>กำลังเปิดกล้อง...</span>
                        </div>
                    </div>
                    <div class="flex items-center justify-center gap-2 pt-1">
                        <button type="button" id="btn-camera-capture-shutter" class="btn btn-primary px-5 py-2 text-sm font-bold bg-amber-500 hover:bg-amber-600 border-amber-600 text-slate-950 shadow-lg flex items-center gap-2">
                            <i class="fa-solid fa-camera text-base"></i> ถ่ายภาพนี้ (Capture)
                        </button>
                    </div>
                </div>
            `,
            width: '560px',
            showCancelButton: true,
            cancelButtonText: 'ยกเลิก',
            showConfirmButton: false,
            didOpen: async () => {
                const video = document.getElementById('live-camera-video');
                const spinner = document.getElementById('camera-loading-spinner');
                const btnShutter = document.getElementById('btn-camera-capture-shutter');
                if (btnShutter) btnShutter.disabled = true;

                try {
                    const stream = await navigator.mediaDevices.getUserMedia({
                        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }
                    });
                    this.activeCameraStream = stream;
                    if (video) {
                        video.srcObject = stream;
                        video.onloadedmetadata = () => {
                            if (spinner) spinner.style.display = 'none';
                            if (btnShutter) btnShutter.disabled = false;
                        };
                    }
                } catch (err) {
                    console.warn("Camera access failed:", err);
                    if (btnShutter) btnShutter.disabled = true;
                    if (spinner) {
                        spinner.innerHTML = `
                            <i class="fa-solid fa-triangle-exclamation text-2xl text-rose-400 mb-2"></i>
                            <span class="text-rose-300">ไม่สามารถเข้าถึงกล้องได้ (${this._esc(err.message)})</span>
                            <span class="text-[11px] text-slate-400 mt-1">กรุณาอนุญาตสิทธิ์กล้อง หรือใช้ปุ่มเลือกไฟล์จากเครื่องแทน</span>
                        `;
                    }
                }

                if (btnShutter) {
                    btnShutter.addEventListener('click', () => {
                        const canvas = document.getElementById('live-camera-canvas');
                        if (!video || !canvas || !this.activeCameraStream || video.readyState < 2) return;
                        canvas.width = video.videoWidth || 640;
                        canvas.height = video.videoHeight || 480;
                        const ctx = canvas.getContext('2d');
                        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);

                        this.stopCameraStream();
                        Swal.close();

                        if (this.cameraTargetCallback) {
                            this.cameraTargetCallback(dataUrl);
                            Swal.fire({
                                icon: 'success',
                                title: 'บันทึกรูปถ่ายสำเร็จ!',
                                timer: 1000,
                                showConfirmButton: false,
                                toast: true,
                                position: 'top-end'
                            });
                        }
                    });
                }
            },
            willClose: () => {
                this.stopCameraStream();
            }
        });
    }

    stopCameraStream() {
        if (this.activeCameraStream) {
            this.activeCameraStream.getTracks().forEach(t => t.stop());
            this.activeCameraStream = null;
        }
    }

    formatFileSize(bytes) {
        if (typeof bytes === 'string') return bytes;
        if (!bytes || isNaN(bytes) || bytes <= 0) return '0 B';
        if (bytes < 1) return '1 B';
        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB'];
        const i = Math.min(sizes.length - 1, Math.max(0, Math.floor(Math.log(bytes) / Math.log(k))));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
    }

    /**
     * =========================================================================
     * UNIVERSAL DROPZONE BINDER (รองรับ PDF, รูปภาพ, Word, Excel, URL, Base64)
     * =========================================================================
     */
    detectFileTypeMeta(fileNameOrUrl, mimeTypeOrDataUrl = '') {
        const str = String(fileNameOrUrl || '').toLowerCase();
        const extra = String(mimeTypeOrDataUrl || '').toLowerCase();
        const combined = `${str} ${extra}`;
        const urlNoQuery = (s) => s.split('?')[0].split('#')[0];
        const cleanStr = urlNoQuery(str);
        const cleanExtra = urlNoQuery(extra);

        if (cleanStr.endsWith('.pdf') || cleanExtra.endsWith('.pdf') || combined.includes('application/pdf') || combined.includes('data:application/pdf')) {
            return {
                type: 'pdf',
                label: 'PDF',
                icon: 'fa-solid fa-file-pdf',
                colorClass: 'text-rose-400',
                bgClass: 'bg-rose-500/20',
                borderClass: 'border-rose-500/40'
            };
        }
        // ตรวจสอบ Excel ก่อน Word เสมอ เพราะทั้งคู่มี 'application/vnd'
        if (cleanStr.endsWith('.xlsx') || cleanStr.endsWith('.xls') || cleanStr.endsWith('.csv') || cleanExtra.endsWith('.xlsx') || cleanExtra.endsWith('.xls') || combined.includes('spreadsheet') || combined.includes('ms-excel') || combined.includes('excel')) {
            return {
                type: 'excel',
                label: 'Excel',
                icon: 'fa-solid fa-file-excel',
                colorClass: 'text-emerald-400',
                bgClass: 'bg-emerald-500/20',
                borderClass: 'border-emerald-500/40'
            };
        }
        if (cleanStr.endsWith('.docx') || cleanStr.endsWith('.doc') || cleanExtra.endsWith('.docx') || cleanExtra.endsWith('.doc') || combined.includes('wordprocessingml') || combined.includes('msword') || combined.includes('word')) {
            return {
                type: 'word',
                label: 'Word',
                icon: 'fa-solid fa-file-word',
                colorClass: 'text-blue-400',
                bgClass: 'bg-blue-500/20',
                borderClass: 'border-blue-500/40'
            };
        }
        if (cleanStr.match(/\.(jpg|jpeg|png|webp|gif|bmp|svg)$/) || cleanExtra.match(/\.(jpg|jpeg|png|webp|gif|bmp|svg)$/) || extra.startsWith('image/') || combined.includes('data:image/')) {
            return {
                type: 'image',
                label: 'รูปภาพ',
                icon: 'fa-solid fa-file-image',
                colorClass: 'text-amber-400',
                bgClass: 'bg-amber-500/20',
                borderClass: 'border-amber-500/40'
            };
        }
        return {
            type: 'doc',
            label: 'เอกสาร',
            icon: 'fa-solid fa-file-lines',
            colorClass: 'text-cyan-400',
            bgClass: 'bg-cyan-500/20',
            borderClass: 'border-cyan-500/40'
        };
    }

    bindUniversalDropzone(prefix, options = {}) {
        window._universalDropzones = window._universalDropzones || {};

        const dropzone = document.getElementById(`${prefix}-dropzone`);
        const fileInput = document.getElementById(`${prefix}-file-upload-input`);
        const promptEl = document.getElementById(`${prefix}-dropzone-prompt`);
        const infoEl = document.getElementById(`${prefix}-dropzone-fileinfo`);
        const nameEl = document.getElementById(`${prefix}-dropzone-filename`) || document.getElementById(`${prefix}-file-name`);
        const sizeEl = document.getElementById(`${prefix}-dropzone-filesize`) || document.getElementById(`${prefix}-file-meta`);
        const iconEl = document.getElementById(`${prefix}-file-type-icon`) || document.getElementById(`${prefix}-file-icon`);
        const removeBtn = document.getElementById(`${prefix}-btn-remove-file`) || document.getElementById(`${prefix}-btn-clear-file`);
        const urlInput = document.getElementById(`${prefix}-form-url`) || 
                         document.getElementById(`${prefix}-form-image`) || 
                         document.getElementById(`${prefix}-form-file`) ||
                         (prefix === 'user' ? document.getElementById('uadm-form-image') : null);

        if (!dropzone || !fileInput) return;

        // Idempotency guard: ป้องกันการผูก Event ซ้ำเมื่อโมดูลเรียก bindUniversalDropzone หลัง initAllDropzones()
        if (dropzone.dataset.universalDropzoneBound === '1' && window._universalDropzones[prefix]) {
            if (typeof options.onFileChange === 'function') {
                window._universalDropzones[prefix].onFileChange = options.onFileChange;
            }
            return;
        }
        dropzone.dataset.universalDropzoneBound = '1';

        const config = {
            prefix,
            dropzone,
            fileInput,
            promptEl,
            infoEl,
            nameEl,
            sizeEl,
            iconEl,
            removeBtn,
            urlInput,
            currentFile: null,
            onFileChange: options.onFileChange || null
        };
        window._universalDropzones[prefix] = config;

        // Click to browse
        dropzone.addEventListener('click', (e) => {
            if (e.target.closest(`#${prefix}-btn-remove-file`) || e.target.closest(`#${prefix}-btn-clear-file`) || e.target.closest('button')) return;
            if (e.target.closest(`#${prefix}-dropzone-fileinfo`) && config.currentFile) {
                this.viewCurrentDropzoneFile(prefix);
                return;
            }
            if (e.target === fileInput) return;
            fileInput.click();
        });

        fileInput.addEventListener('click', (e) => {
            e.stopPropagation();
        });

        // Drag & Drop
        ['dragenter', 'dragover'].forEach(evt => {
            dropzone.addEventListener(evt, (e) => {
                e.preventDefault();
                e.stopPropagation();
                dropzone.classList.add('border-emerald-400', 'bg-slate-900/95');
            });
        });

        ['dragleave', 'drop'].forEach(evt => {
            dropzone.addEventListener(evt, (e) => {
                e.preventDefault();
                e.stopPropagation();
                dropzone.classList.remove('border-emerald-400', 'bg-slate-900/95');
            });
        });

        dropzone.addEventListener('drop', async (e) => {
            const files = e.dataTransfer && e.dataTransfer.files;
            if (files && files.length > 0) {
                await this.handleDropzoneFileInput(prefix, files[0]);
            }
        });

        fileInput.addEventListener('change', async (e) => {
            const files = e.target.files;
            if (files && files.length > 0) {
                await this.handleDropzoneFileInput(prefix, files[0]);
            }
        });

        // Remove / Change button
        if (removeBtn) {
            removeBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.resetDropzone(prefix);
            });
        }

        // Sync from URL input
        if (urlInput) {
            urlInput.addEventListener('change', () => {
                const val = (urlInput.value || '').trim();
                if (val) {
                    this.setDropzoneValue(prefix, val, null, true);
                } else {
                    this.resetDropzone(prefix, false);
                }
            });
        }
    }

    getDropzoneValue(prefix) {
        const config = window._universalDropzones && window._universalDropzones[prefix];
        if (!config) return '';
        const urlVal = config.urlInput ? (config.urlInput.value || '').trim() : '';
        if (urlVal) return urlVal;
        if (config.currentFile && config.currentFile.data) return config.currentFile.data;
        return '';
    }

    async handleDropzoneFileInput(prefix, file) {
        const config = window._universalDropzones && window._universalDropzones[prefix];
        if (!config || !file) return;

        Swal.fire({
            title: 'กำลังประมวลผลไฟล์...',
            allowOutsideClick: false,
            didOpen: () => Swal.showLoading()
        });

        try {
            const processed = await this.processFile(file);
            Swal.close();
            if (processed) {
                config.currentFile = processed;
                this.updateDropzoneUI(prefix, processed.name, processed.size, processed.data);
                if (config.urlInput) {
                    config.urlInput.value = processed.data;
                }
                if (typeof config.onFileChange === 'function') {
                    config.onFileChange(processed);
                }
            }
        } catch (err) {
            Swal.close();
            console.error('Dropzone file error:', err);
            Swal.fire({ icon: 'error', title: 'อัปโหลดไม่สำเร็จ', text: err.message });
        } finally {
            // รีเซ็ตค่า input เสมอเพื่อให้เลือกไฟล์เดิมซ้ำได้
            if (config.fileInput) config.fileInput.value = '';
        }
    }

    updateDropzoneUI(prefix, fileName, fileSizeStr, dataUrl) {
        const config = window._universalDropzones && window._universalDropzones[prefix];
        if (!config) return;

        const meta = this.detectFileTypeMeta(fileName, dataUrl);
        const safeName = this._esc(fileName || 'ไฟล์แนบ');

        if (config.promptEl) {
            config.promptEl.style.display = '';
            config.promptEl.classList.add('hidden');
        }
        if (config.infoEl) {
            config.infoEl.style.display = '';
            config.infoEl.classList.remove('hidden');
            config.infoEl.classList.add('flex');
        }
        if (config.nameEl) {
            config.nameEl.textContent = fileName || 'ไฟล์แนบ';
            config.nameEl.title = fileName || 'ไฟล์แนบ';
        }
        if (config.sizeEl) {
            config.sizeEl.textContent = `${meta.label} • ${fileSizeStr || 'พร้อมใช้งาน'}`;
        }
        if (config.iconEl) {
            if (meta.type === 'image' && dataUrl) {
                config.iconEl.className = 'w-12 h-12 rounded-lg overflow-hidden border border-amber-500/50 shrink-0 bg-slate-950 flex items-center justify-center cursor-pointer shadow-md hover:scale-105 transition-transform';
                config.iconEl.innerHTML = `<img src="${dataUrl}" class="w-full h-full object-cover" alt="รูปตัวอย่าง" title="คลิกดูภาพขยาย" />`;
            } else {
                config.iconEl.className = `w-10 h-10 rounded-lg ${meta.bgClass} border ${meta.borderClass} flex items-center justify-center text-lg ${meta.colorClass} shrink-0`;
                config.iconEl.innerHTML = `<i class="${meta.icon}"></i>`;
            }
        }

        const previewEl = document.getElementById(`${prefix}-image-preview`);
        if (previewEl && dataUrl) {
            previewEl.innerHTML = `
                <div class="mt-2 p-2.5 bg-slate-900/90 rounded-xl border border-slate-700 flex items-center justify-between gap-3 shadow-md">
                    <div class="flex items-center gap-3 overflow-hidden cursor-pointer" onclick="window.AttachmentManager && window.AttachmentManager.viewCurrentDropzoneFile('${prefix}')" title="คลิกดูไฟล์เต็ม">
                        ${meta.type === 'image' ? `
                            <img src="${dataUrl}" class="w-12 h-12 object-cover rounded-lg border border-amber-500/50 shrink-0 hover:opacity-90" />
                        ` : `
                            <div class="w-10 h-10 rounded-lg ${meta.bgClass} border ${meta.borderClass} flex items-center justify-center text-lg ${meta.colorClass} shrink-0">
                                <i class="${meta.icon}"></i>
                            </div>
                        `}
                        <div class="truncate text-left">
                            <div class="text-xs font-bold text-white truncate hover:underline">${safeName}</div>
                            <div class="text-[11px] text-slate-400 font-mono mt-0.5">${meta.label} • ${this._esc(fileSizeStr || 'พร้อมใช้งาน')}</div>
                            <div class="text-[10px] text-emerald-400 mt-0.5 flex items-center gap-1">
                                <i class="fa-solid fa-circle-check text-[9px]"></i> พร้อมบันทึกลงฐานข้อมูล (คลิกดูขยาย)
                            </div>
                        </div>
                    </div>
                    <div class="flex items-center gap-1.5 shrink-0">
                        <button type="button" class="btn btn-sm btn-outline text-blue-400 hover:text-white px-2 py-1 text-xs" onclick="window.AttachmentManager && window.AttachmentManager.viewCurrentDropzoneFile('${prefix}')" title="ดูไฟล์เต็ม">
                            <i class="fa-solid fa-eye"></i>
                        </button>
                        <button type="button" class="btn btn-sm btn-outline text-rose-400 hover:text-white px-2 py-1 text-xs" onclick="window.AttachmentManager && window.AttachmentManager.resetDropzone('${prefix}')" title="ลบไฟล์นี้">
                            <i class="fa-solid fa-trash-can"></i>
                        </button>
                    </div>
                </div>
            `;
        }
    }

    setDropzoneValue(prefix, val, nameHint = null, triggerCallback = false) {
        const config = window._universalDropzones && window._universalDropzones[prefix];
        if (!val || (typeof val === 'string' && val.trim() === '')) {
            this.resetDropzone(prefix, true, triggerCallback);
            return;
        }

        let cleanVal = (typeof val === 'string') ? val.trim() : '';
        let extractedName = nameHint;
        let isMultiAttachment = false;
        let rawPreservedVal = (typeof val === 'string') ? val.trim() : '';

        if (cleanVal.startsWith('[') && cleanVal.endsWith(']')) {
            try {
                const parsed = JSON.parse(cleanVal);
                if (Array.isArray(parsed) && parsed.length > 0) {
                    if (parsed.length > 1) isMultiAttachment = true;
                    const first = parsed[0];
                    if (typeof first === 'object' && first) {
                        cleanVal = first.data || '';
                        if (!extractedName && first.name) extractedName = first.name;
                    } else {
                        cleanVal = String(first);
                    }
                }
            } catch (e) {
                const match = cleanVal.match(/(data:[^"\']+|https?:\/\/[^"\']+)/);
                if (match) cleanVal = match[1];
            }
        } else if (Array.isArray(val) && val.length > 0) {
            if (val.length > 1) isMultiAttachment = true;
            const first = val[0];
            if (typeof first === 'object' && first) {
                cleanVal = first.data || '';
                if (!extractedName && first.name) extractedName = first.name;
            } else {
                cleanVal = String(first);
            }
            rawPreservedVal = JSON.stringify(val);
        }

        if (!cleanVal) {
            this.resetDropzone(prefix, true, triggerCallback);
            return;
        }

        let fileName = extractedName;
        if (!fileName) {
            const lowerVal = cleanVal.toLowerCase();
            if (cleanVal.startsWith('http')) {
                fileName = cleanVal.split('/').pop().split('?')[0] || 'ไฟล์แนบภายนอก';
                try { fileName = decodeURIComponent(fileName); } catch (e) {}
            } else if (lowerVal.startsWith('data:image')) {
                fileName = 'ภาพถ่ายที่แนบ.jpg';
            } else if (lowerVal.startsWith('data:application/pdf')) {
                fileName = 'เอกสารแนบ.pdf';
            } else if (lowerVal.includes('spreadsheet') || lowerVal.includes('ms-excel')) {
                fileName = 'เอกสารแนบ.xlsx';
            } else if (lowerVal.includes('wordprocessingml') || lowerVal.includes('msword')) {
                fileName = 'เอกสารแนบ.docx';
            } else {
                fileName = 'ไฟล์แนบ';
            }
        }

        const meta = this.detectFileTypeMeta(fileName, cleanVal);
        const approxSize = cleanVal.startsWith('data:') ? this.formatFileSize(Math.round((cleanVal.length * 3) / 4)) : 'ลิงก์ภายนอก';

        if (config) {
            config.currentFile = {
                type: meta.type,
                name: fileName,
                size: approxSize,
                data: cleanVal
            };
            this.updateDropzoneUI(prefix, fileName, approxSize, cleanVal);
            if (config.urlInput) {
                const targetVal = isMultiAttachment ? rawPreservedVal : cleanVal;
                if (config.urlInput.value !== targetVal) {
                    config.urlInput.value = targetVal;
                }
            }
            if (triggerCallback && typeof config.onFileChange === 'function') {
                config.onFileChange(config.currentFile);
            }
        }
    }

    resetDropzone(prefix, clearUrlInput = true, triggerCallback = true) {
        const config = window._universalDropzones && window._universalDropzones[prefix];
        if (config) {
            config.currentFile = null;
            if (config.fileInput) config.fileInput.value = '';
            if (config.promptEl) {
                config.promptEl.style.display = '';
                config.promptEl.classList.remove('hidden');
            }
            if (config.infoEl) {
                config.infoEl.style.display = '';
                config.infoEl.classList.add('hidden');
                config.infoEl.classList.remove('flex');
            }
            if (clearUrlInput && config.urlInput) {
                config.urlInput.value = '';
            }
            const previewEl = document.getElementById(`${prefix}-image-preview`);
            if (previewEl) previewEl.innerHTML = '';
            if (triggerCallback && typeof config.onFileChange === 'function') {
                config.onFileChange(null);
            }
        }
    }

    viewCurrentDropzoneFile(prefix) {
        const config = window._universalDropzones && window._universalDropzones[prefix];
        if (!config || !config.currentFile) {
            // Check urlInput value as fallback
            const url = config && config.urlInput && config.urlInput.value;
            if (url) {
                this.openMediaViewer({ data: url, name: 'ไฟล์แนบ' });
            }
            return;
        }
        this.openMediaViewer(config.currentFile);
    }
    initAllDropzones() {
        const prefixes = ['inf', 'elec', 'pwq', 'qwq', 'mach', 'maint', 'risk', 'inc', 'eq', 'drep', 'man', 'user'];
        prefixes.forEach(p => {
            try {
                this.bindUniversalDropzone(p);
            } catch (err) {
                console.warn(`Error initializing dropzone ${p}:`, err);
            }
        });
    }
}

window.AttachmentManager = new AttachmentManager();

// Automatically initialize all dropzones when DOM is ready
if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            if (window.AttachmentManager && typeof window.AttachmentManager.initAllDropzones === 'function') {
                window.AttachmentManager.initAllDropzones();
            }
        });
    } else {
        window.AttachmentManager.initAllDropzones();
    }
}
