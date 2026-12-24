const API_URL = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ? 'http://localhost:5000/api'
  : 'https://soneat-backend-production.up.railway.app/api';

let DB = { categories: [] };
let currentUser = null;
let token = localStorage.getItem('soneat_token') || null;
let currentRole = 'client';
let selectedCategory = null;
let cachedServices = [];
let bookingState = { service: null, date: null, dateISO: null, time: null, preferredEmployee: null };

function saveSession(user) {
    currentUser = user;
    token = user.token;
    localStorage.setItem('soneat_token', token);
    localStorage.setItem('soneat_user', JSON.stringify({ _id: user._id, name: user.name, email: user.email, phone: user.phone, role: user.role }));
}
function clearSession() {
    currentUser = null; token = null;
    localStorage.removeItem('soneat_token');
    localStorage.removeItem('soneat_user');
}

async function applySiteSettings() {
    try {
        const s = await api('/settings');
        if (s.headerBgUrl) {
            document.documentElement.style.setProperty(
                '--header-bg',
                `linear-gradient(rgba(0,0,0,${s.headerOverlayOpacity || 0.55}), rgba(0,0,0,${s.headerOverlayOpacity || 0.55})), url('${s.headerBgUrl}') center/cover no-repeat`
            );
        }
        if (s.pageBgUrl) {
            document.body.style.background = `url('${s.pageBgUrl}') center/cover no-repeat fixed`;
        } else if (s.pageBgColor) {
            document.body.style.background = s.pageBgColor;
        }
    } catch (e) { console.error('Failed to load site settings', e); }
}


function loadSession() {
    const saved = localStorage.getItem('soneat_user');
    if (saved && token) { try { currentUser = JSON.parse(saved); } catch(e) {} }
}

async function api(path, options = {}) {
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    if (token) headers['Authorization'] = 'Bearer ' + token;
    const res = await fetch(API_URL + path, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        const err = new Error(data.message || 'Request failed');
        err.status = res.status;
        err.data = data;
        throw err;
    }
    return data;
}

async function loadServices() {
    try {
        const grouped = await api('/services/grouped');
        let covers = [];
        try { covers = await api('/uploads/category-covers'); } catch (e) {}
        const coverMap = {};
        covers.forEach(c => { coverMap[c.categoryId] = c.coverImg; });

        const defaultCovers = {
            facial: 'https://images.unsplash.com/photo-1570172619644-dfd03ed5d881?q=80&w=800&auto=format&fit=crop',
            nails: 'https://images.unsplash.com/photo-1604654894610-df63bc536371?q=80&w=800&auto=format&fit=crop',
            waxing: 'https://images.unsplash.com/photo-1616394584738-fc6e612e71b9?q=80&w=800&auto=format&fit=crop',
            hair: 'https://images.unsplash.com/photo-1562322140-8baeececf3df?q=80&w=800&auto=format&fit=crop'
        };

        DB.categories = grouped.map(c => ({
            ...c,
            coverImg: coverMap[c.id] || defaultCovers[c.id] || 'https://images.unsplash.com/photo-1560066984-138dadb4c035?q=80&w=800&auto=format&fit=crop'
        }));
    } catch (e) { console.error('Failed to load services', e); }
}

function whatsappLink(phone, clientName, service, date, time) {
    if (!phone) return null;
    let p = phone.replace(/\D/g, '');
    if (p.startsWith('0')) p = '254' + p.substring(1);
    else if (!p.startsWith('254')) p = '254' + p;
    const msg = encodeURIComponent(`Hello ${clientName || 'there'}, this is SO-NEAT Beauty Spar regarding your booking: ${service} on ${date} at ${time}.`);
    return `https://wa.me/${p}?text=${msg}`;
}

function containerModal(html) {
    closeModal();
    const div = document.createElement('div');
    div.id = 'customModal';
    div.style = "position:absolute; inset:0; background:rgba(0,0,0,0.5); display:flex; align-items:center; justify-content:center; z-index:100; padding:20px;";
    div.innerHTML = `<div style="background:white; border-radius:24px; padding:24px; width:100%; max-width:400px; max-height:85vh; overflow-y:auto;">${html}</div>`;
    document.getElementById('appContainer').appendChild(div);
}
function closeModal() { const div = document.getElementById('customModal'); if (div) div.remove(); }

function togglePassInput(inputId, btn) {
    const input = document.getElementById(inputId);
    if (!input) return;
    if (input.type === 'password') {
        input.type = 'text';
        btn.textContent = '🙈';
    } else {
        input.type = 'password';
        btn.textContent = '👁️';
    }
}

function passFieldHTML(id, placeholder, oninputAttr = '') {
    return `
        <div style="position:relative;">
            <input type="password" id="${id}" placeholder="${placeholder}" ${oninputAttr} style="width:100%; padding-right:44px; box-sizing:border-box;">
            <button type="button" onclick="togglePassInput('${id}', this)"
                style="position:absolute; right:10px; top:50%; transform:translateY(-50%); background:none; border:none; cursor:pointer; font-size:16px; padding:4px; line-height:1;"
                aria-label="Show/hide password">👁️</button>
        </div>`;
}

function imageUploadFieldHTML(inputId, previewId, currentUrl = '') {
    return `
        <div style="border:2px dashed #eee; border-radius:12px; padding:12px; text-align:center; background:#fafafa;">
            <div id="${previewId}" style="margin-bottom:8px;">
                ${currentUrl ? `<img src="${currentUrl}" style="max-height:140px; border-radius:10px; max-width:100%;" />` : `<div style="color:#888; font-size:12px; padding:20px 0;">No image yet</div>`}
            </div>
            <input type="file" accept="image/*" onchange="uploadImageToCloudinary(this, '${inputId}', '${previewId}')" style="display:none;" id="${inputId}_file">
            <button type="button" onclick="document.getElementById('${inputId}_file').click()" style="background:var(--primary); color:white; border:none; padding:8px 16px; border-radius:8px; font-size:13px; font-weight:700; cursor:pointer;">📷 Choose Image</button>
            <input type="hidden" id="${inputId}" value="${currentUrl || ''}">
            <div style="font-size:11px; color:#888; margin-top:6px;">JPG/PNG, up to 8MB. Uploads automatically.</div>
        </div>`;
}

async function uploadImageToCloudinary(fileInput, hiddenUrlId, previewId) {
    const file = fileInput.files[0];
    if (!file) return;

    const formData = new FormData();
    formData.append('image', file);

    const preview = document.getElementById(previewId);
    if (preview) preview.innerHTML = `<div style="color:#888; font-size:12px; padding:20px 0;">Uploading...</div>`;

    try {
        const res = await fetch(API_URL + '/uploads/image', {
            method: 'POST',
            headers: { 'Authorization': 'Bearer ' + token },
            body: formData
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || 'Upload failed');

        document.getElementById(hiddenUrlId).value = data.url;
        if (preview) preview.innerHTML = `<img src="${data.url}" style="max-height:140px; border-radius:10px; max-width:100%;" />`;
    } catch (err) {
        alert('Upload failed: ' + err.message);
        if (preview) preview.innerHTML = `<div style="color:#ff6b6b; font-size:12px; padding:20px 0;">Upload failed</div>`;
    }
}

function googleLogin() {
    const base = (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
        ? 'http://localhost:5000'
        : 'https://soneat-backend-production.up.railway.app';
    window.location.href = base + '/api/auth/google';
}

function attemptAdminLogin() {
    if (currentUser && currentUser.role !== 'client') { switchRole('admin'); return; }
    containerModal(`
        <div style="text-align:center;padding:10px 0;">
            <div style="font-size:40px;margin-bottom:10px;">🔒</div>
            <h2 style="font-size:18px;font-weight:800;margin-bottom:16px;">Admin Login</h2>
            <div class="input-group"><label>Email</label><input type="email" id="loginEmail" placeholder="user@gmail.com"></div>
            <div class="input-group"><label>Password</label>${passFieldHTML('loginPass', '••••••••')}</div>
            <div style="display:flex; gap:10px; margin-top:20px;">
                <button class="btn" style="background:#f5f5f5; color:var(--text);" onclick="closeModal()">Cancel</button>
                <button class="btn" onclick="verifyAdminLogin()">Login</button>
            </div>
            <div style="margin-top:14px; font-size:12px; color:var(--text-light);">or</div>
            <button class="btn" style="margin-top:10px;background:#fff;color:#333;border:2px solid #eee;box-shadow:none;" onclick="googleLogin()">🔵 Continue with Google</button>
        </div>
    `);
}
async function verifyAdminLogin() {
    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPass').value;
    try {
        const data = await api('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
        if (data.role === 'client') { alert('Not an admin account'); return; }
        saveSession(data); closeModal(); switchRole('admin');
    } catch (err) { alert(err.message); }
}

function promptClientLogin() {
    containerModal(`
        <div style="text-align:center;padding:10px 0;">
            <div style="font-size:40px;margin-bottom:10px;">👤</div>
            <h2 style="font-size:18px;font-weight:800;margin-bottom:16px;">Client Login</h2>
            <div class="input-group"><label>Email</label><input type="email" id="clientEmail" placeholder="you@example.com"></div>
            <div class="input-group"><label>Password</label>${passFieldHTML('clientPass', '••••••••')}</div>
            <div style="display:flex; gap:10px; margin-top:20px;">
                <button class="btn" style="background:#f5f5f5; color:var(--text);" onclick="closeModal()">Cancel</button>
                <button class="btn" onclick="verifyClientLogin()">Login</button>
            </div>
            <div style="margin-top:14px; font-size:12px; color:var(--text-light);">or</div>
            <button class="btn" style="margin-top:10px;background:#fff;color:#333;border:2px solid #eee;box-shadow:none;" onclick="googleLogin()">🔵 Continue with Google</button>
            <p style="font-size:12px;margin-top:15px;color:var(--text-light);">No account? <a href="#" onclick="promptClientRegister()" style="color:var(--primary);font-weight:700;">Register</a></p>
        </div>
    `);
}
async function verifyClientLogin() {
    const email = document.getElementById('clientEmail').value.trim();
    const password = document.getElementById('clientPass').value;
    try {
        const data = await api('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
        saveSession(data); closeModal(); submitBooking();
    } catch (err) { alert(err.message); }
}

function promptClientRegister() {
    containerModal(`
        <div style="text-align:center;padding:10px 0;">
            <div style="font-size:40px;margin-bottom:10px;">✨</div>
            <h2 style="font-size:18px;font-weight:800;margin-bottom:16px;">Create Account</h2>
            <div class="input-group"><label>Name</label><input type="text" id="regName" placeholder="Your name" oninput="validateRegisterForm()"></div>
            <div class="input-group"><label>Email</label><input type="email" id="regEmail" placeholder="you@example.com" oninput="validateRegisterForm()"></div>
            <div class="input-group"><label>Phone (10 digits)</label><input type="tel" id="regPhone" placeholder="0700000000" maxlength="10" oninput="validateRegisterForm()"></div>
            <div class="input-group"><label>Password (min 8 chars, letters + symbols/numbers)</label>${passFieldHTML('regPass', 'e.g. Pass@1234', 'oninput="validateRegisterForm()"')}</div>
            <div style="display:flex; gap:10px; margin-top:20px;">
                <button class="btn" style="background:#f5f5f5; color:var(--text);" onclick="closeModal()">Cancel</button>
                <button class="btn" id="registerBtn" disabled onclick="verifyClientRegister()">Register</button>
            </div>
            <div style="margin-top:14px; font-size:12px; color:var(--text-light);">or</div>
            <button class="btn" style="margin-top:10px;background:#fff;color:#333;border:2px solid #eee;box-shadow:none;" onclick="googleLogin()">🔵 Continue with Google</button>
        </div>
    `);
    validateRegisterForm();
}
function validateRegisterForm() {
    const nameEl = document.getElementById('regName'); const emailEl = document.getElementById('regEmail');
    const phoneEl = document.getElementById('regPhone'); const passEl = document.getElementById('regPass');
    const btn = document.getElementById('registerBtn');
    if (!btn || !nameEl) return;
    const name = nameEl.value.trim(); const email = emailEl.value.trim();
    const phone = phoneEl.value.trim(); const password = passEl.value;
    const nameOk = name.length > 0;
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    const phoneOk = /^\d{10}$/.test(phone);
    const passLenOk = password.length >= 8;
    const passMixOk = /[A-Za-z]/.test(password) && /[^A-Za-z]/.test(password);
    btn.disabled = !(nameOk && emailOk && phoneOk && passLenOk && passMixOk);
}
async function verifyClientRegister() {
    const name = document.getElementById('regName').value.trim();
    const email = document.getElementById('regEmail').value.trim();
    const phone = document.getElementById('regPhone').value.trim();
    const password = document.getElementById('regPass').value;
    if (!name) { alert('Please enter your name.'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { alert('Please enter a valid email address.'); return; }
    if (!/^\d{10}$/.test(phone)) { alert('Phone number must be exactly 10 digits.'); return; }
    if (password.length < 8) { alert('Password must be at least 8 characters long.'); return; }
    if (!/[A-Za-z]/.test(password) || !/[^A-Za-z]/.test(password)) { alert('Password must contain both letters and numbers/symbols.'); return; }
    try {
        const data = await api('/auth/register', { method: 'POST', body: JSON.stringify({ name, email, password, role: 'client', phone }) });
        saveSession(data); closeModal(); submitBooking();
    } catch (err) { alert(err.message); }
}

function switchRole(role) {
    currentRole = role;
    document.getElementById('btnClient').classList.toggle('active', role === 'client');
    document.getElementById('btnAdmin').classList.toggle('active', role === 'admin');
    document.getElementById('nav-admin').classList.toggle('hidden', role === 'client');
    if (role === 'admin') document.body.classList.add('admin-mode');
    else document.body.classList.remove('admin-mode');
    navigate('home');
}



async function openSiteAppearance() {
    let s = {};
    try { s = await api('/settings'); } catch(e) {}
    containerModal(`
        <div style="text-align:center;padding:10px 0;">
            <div style="font-size:40px;margin-bottom:10px;">🎨</div>
            <h2 style="font-size:18px;font-weight:800;margin-bottom:12px;">Site Appearance</h2>

            <div style="text-align:left; margin-bottom:14px;">
                <div style="font-weight:700;font-size:13px;margin-bottom:6px;">Sidebar / Header Background</div>
                <div id="headerBgPreview" style="margin-bottom:8px;">
                    ${s.headerBgUrl ? `<img src="${s.headerBgUrl}" style="width:100%; max-height:140px; object-fit:cover; border-radius:10px;" />` : `<div style="color:#888;font-size:12px;padding:20px;background:#f5f5f5;border-radius:10px;text-align:center;">No image — using default rose gradient</div>`}
                </div>
                <input type="file" accept="image/*" id="headerBgFile" style="display:none;" onchange="uploadHeaderBg(this)">
                <button type="button" onclick="document.getElementById('headerBgFile').click()" style="background:var(--primary);color:white;border:none;padding:10px 16px;border-radius:8px;font-size:13px;font-weight:700;cursor:pointer;">📷 Upload Sidebar Background</button>
            </div>

            <div style="text-align:left; margin-bottom:14px;">
                <div style="font-weight:700;font-size:13px;margin-bottom:6px;">Main Page Background</div>
                <div id="pageBgPreview" style="margin-bottom:8px;">
                    ${s.pageBgUrl ? `<img src="${s.pageBgUrl}" style="width:100%; max-height:140px; object-fit:cover; border-radius:10px;" />` : `<div style="color:#888;font-size:12px;padding:20px;background:#f5f5f5;border-radius:10px;text-align:center;">No image — using soft pink</div>`}
                </div>
                <input type="file" accept="image/*" id="pageBgFile" style="display:none;" onchange="uploadPageBg(this)">
                <button type="button" onclick="document.getElementById('pageBgFile').click()" style="background:var(--primary);color:white;border:none;padding:10px 16px;border-radius:8px;font-size:13px;font-weight:700;cursor:pointer;">📷 Upload Page Background</button>
            </div>

            <div style="text-align:left; margin-bottom:14px;">
                <label style="font-weight:700;font-size:13px;display:block;margin-bottom:6px;">Sidebar Dark Overlay Opacity (0–0.9)</label>
                <input type="range" min="0" max="0.9" step="0.05" value="${s.headerOverlayOpacity ?? 0.55}" id="overlaySlider" oninput="document.getElementById('overlayVal').textContent=this.value" style="width:100%;">
                <div style="font-size:12px;color:#666;text-align:right;">Opacity: <span id="overlayVal">${s.headerOverlayOpacity ?? 0.55}</span></div>
                <button type="button" onclick="saveOverlayOpacity()" style="margin-top:6px;background:#eee;border:none;padding:8px 14px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;">Apply Opacity</button>
            </div>

            <div style="display:flex; gap:10px; margin-top:16px;">
                <button class="btn" style="background:#f5f5f5; color:var(--text);" onclick="closeModal()">Close</button>
            </div>
        </div>`);
}

async function uploadHeaderBg(fileInput) {
    const file = fileInput.files[0];
    if (!file) return;
    const preview = document.getElementById('headerBgPreview');
    preview.innerHTML = `<div style="color:#888;font-size:12px;padding:20px;text-align:center;">Uploading...</div>`;
    const formData = new FormData();
    formData.append('image', file);
    try {
        const res = await fetch(API_URL + '/settings/header-bg', {
            method: 'POST',
            headers: { 'Authorization': 'Bearer ' + token },
            body: formData
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || 'Upload failed');
        preview.innerHTML = `<img src="${data.headerBgUrl}" style="width:100%; max-height:140px; object-fit:cover; border-radius:10px;" />`;
        await applySiteSettings();
    } catch (err) { alert('Upload failed: ' + err.message); }
}

async function uploadPageBg(fileInput) {
    const file = fileInput.files[0];
    if (!file) return;
    const preview = document.getElementById('pageBgPreview');
    preview.innerHTML = `<div style="color:#888;font-size:12px;padding:20px;text-align:center;">Uploading...</div>`;
    const formData = new FormData();
    formData.append('image', file);
    try {
        const res = await fetch(API_URL + '/settings/page-bg', {
            method: 'POST',
            headers: { 'Authorization': 'Bearer ' + token },
            body: formData
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || 'Upload failed');
        preview.innerHTML = `<img src="${data.pageBgUrl}" style="width:100%; max-height:140px; object-fit:cover; border-radius:10px;" />`;
        await applySiteSettings();
    } catch (err) { alert('Upload failed: ' + err.message); }
}

async function saveOverlayOpacity() {
    const val = Number(document.getElementById('overlaySlider').value);
    try {
        await api('/settings', { method: 'PUT', body: JSON.stringify({ headerOverlayOpacity: val }) });
        await applySiteSettings();
        alert('Overlay updated');
    } catch (err) { alert(err.message); }
}



function navigate(view) {
    if (currentRole === 'admin' && view === 'book') view = 'home';
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    const btn = document.getElementById('nav-' + view);
    if (btn) btn.classList.add('active');
    const content = document.getElementById('appContent');
    content.style.animation = 'none';
    content.offsetHeight;
    content.style.animation = 'fadeIn 0.4s ease';
    content.scrollTop = 0;
    document.getElementById('mainHeader').classList.remove('compact');
    if (view === 'home') { selectedCategory = null; renderHome(content); }
    if (view === 'book' && currentRole === 'client') renderBook(content);
    if (view === 'bookings') renderBookings(content);
    if (view === 'admin' && currentRole === 'admin') renderAdmin(content);
    if (view === 'profile') renderProfile(content);
}

document.getElementById('appContent').addEventListener('scroll', function() {
    const header = document.getElementById('mainHeader');
    if (window.innerWidth < 1024) header.classList.toggle('compact', this.scrollTop > 50);
});

function openCategory(id) {
    selectedCategory = DB.categories.find(c => c.id === id);
    const content = document.getElementById('appContent');
    content.style.animation = 'none';
    content.offsetHeight;
    content.style.animation = 'fadeIn 0.4s ease';
    content.scrollTop = 0;
    document.getElementById('mainHeader').classList.remove('compact');
    renderCategoryPage(content);
}

function renderHome(container) {
    if (currentRole === 'admin') {
        container.innerHTML = `
            <div style="padding: 20px;">
                <div class="card" style="background:var(--primary-gradient);color:white;padding:30px 20px;text-align:center;border-radius:24px;">
                    <h2 style="font-size:22px;font-weight:800;margin-bottom:6px;">Admin Portal</h2>
                    <p style="font-size:13px;opacity:0.9;">Manage your salon, check earnings, and view schedules.</p>
                    <button class="btn" style="background:white;color:var(--primary);margin-top:20px;box-shadow:none;max-width:200px;margin-left:auto;margin-right:auto;" onclick="navigate('admin')">View Dashboard</button>
                </div>
            </div>`;
        return;
    }
    container.innerHTML = `
        <div class="category-hub">
            <div style="text-align:center; margin-bottom: 10px; grid-column: 1 / -1;">
                <h2 style="font-size:24px; font-weight:800; color:var(--text);">What are you looking for?</h2>
                <p style="font-size:14px; color:var(--text-light); margin-top:4px;">Select a category to view our services</p>
            </div>
            ${DB.categories.map(cat => `
                <div class="category-banner" onclick="openCategory('${cat.id}')">
                    <img src="${cat.coverImg}" alt="${cat.title}" onerror="this.src='https://images.unsplash.com/photo-1522337660859-02fbefca4702?q=80&w=600&auto=format&fit=crop'">
                    <div class="category-banner-overlay">
                        <div class="category-banner-title">${cat.title}</div>
                    </div>
                </div>
            `).join('')}
        </div>`;
}

function renderCategoryPage(container) {
    if (!selectedCategory) return;
    const sectionsHTML = selectedCategory.sections.map(sec => `
        <div class="section-header" style="grid-column: 1 / -1;">${sec.sectionTitle}</div>
        <div class="gallery-grid" style="grid-column: 1 / -1;">
            ${sec.items.map(item => `
                <div class="gallery-card" onclick="selectServiceForBooking('${item.name}', ${item.price}, ${item.duration})">
                    <div class="price-tag">KSh ${item.price}</div>
                    <img src="${item.img || 'https://images.unsplash.com/photo-1512496015851-a90fb38ba796?q=80&w=600&auto=format&fit=crop'}" alt="${item.name}" onerror="this.src='https://images.unsplash.com/photo-1512496015851-a90fb38ba796?q=80&w=600&auto=format&fit=crop'">
                    <div class="gallery-overlay"><div class="gallery-title">${item.name}</div></div>
                </div>
            `).join('')}
        </div>
    `).join('');
    container.innerHTML = `
        <div style="padding: 20px; display: grid; grid-template-columns: 1fr; gap: 10px; position: relative;">
            <div>
                <h2 style="font-size:28px; font-weight:800; color:var(--text); margin-bottom: 5px;">${selectedCategory.title}</h2>
                <p style="font-size:14px; color:var(--text-light); margin-bottom: 10px;">Tap any design to book it instantly.</p>
            </div>
            ${sectionsHTML}
            <div style="height: 40px;"></div>
        </div>
        <button class="back-btn" onclick="navigate('home')">← Back to Categories</button>`;
}

function selectServiceForBooking(name, price, duration) {
    bookingState.service = { name, price, duration };
    bookingState.time = null;
    bookingState.preferredEmployee = null;
    navigate('book');
}

async function renderBook(container) {
    let serviceCardsHTML = '';
    if (bookingState.service) {
        serviceCardsHTML = `
            <div class="service-card selected" style="grid-column: 1 / -1;">
                <div class="service-icon">✨</div>
                <div class="service-name">Selected: ${bookingState.service.name}</div>
                <div class="service-price">KSh ${bookingState.service.price}</div>
                <div class="service-duration">${bookingState.service.duration} mins</div>
            </div>`;
    } else {
        serviceCardsHTML = `<div style="grid-column: 1 / -1; text-align:center; padding: 20px; color: var(--text-light); font-size:14px;">Please select a service from the Home tab first.</div>`;
    }
    const today = new Date();
    const dates = [];
    const days = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
    const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    for (let i = 0; i < 14; i++) {
        const d = new Date(today); d.setDate(today.getDate() + i);
        dates.push({ label: i === 0 ? 'TODAY' : days[d.getDay()], num: d.getDate(), full: `${months[d.getMonth()]} ${d.getDate()}`, iso: d.toISOString().split('T')[0] });
    }
    if (!bookingState.date) { bookingState.date = dates[0].full; bookingState.dateISO = dates[0].iso; }
    let bookedTimes = [];
    try { bookedTimes = await api('/bookings/taken/' + encodeURIComponent(bookingState.date)); } catch (e) {}
    let providers = [];
    try { const svc = bookingState.service ? encodeURIComponent(bookingState.service.name) : ''; providers = await api('/bookings/providers?service=' + svc); } catch (e) {}
    const timeSlots = ['9:00 AM','10:00 AM','11:00 AM','12:00 PM','1:00 PM','2:00 PM','3:00 PM','4:00 PM','5:00 PM'];
    const isToday = bookingState.date === dates[0].full;
    const slotsHTML = timeSlots.map(time => {
        const isBooked = bookedTimes.includes(time);
        let isElapsed = false;
        if (isToday) {
            const now = new Date();
            const [hourStr, minStr] = time.split(':');
            const isPM = time.includes('PM');
            let h = parseInt(hourStr);
            if (isPM && h !== 12) h += 12;
            if (!isPM && h === 12) h = 0;
            const slotDate = new Date(); slotDate.setHours(h, parseInt(minStr), 0, 0);
            isElapsed = slotDate < now;
        }
        const isSelected = bookingState.time === time;
        let cls = 'slot'; let label = time;
        if (isBooked) { cls += ' booked'; label = time + ' • Fully Booked'; }
        else if (isElapsed) { cls += ' booked'; label = time + ' • Passed'; }
        else if (isSelected) cls += ' selected';
        else cls += ' available';
        return `<div class="${cls}" ${(isBooked || isElapsed) ? '' : `onclick="selectTime('${time}')"`}>${label}</div>`;
    }).join('');
    const dateBoxesHTML = dates.map(d => `
        <div class="date-box ${bookingState.date === d.full ? 'active' : ''}" onclick="selectDate('${d.full}','${d.iso}')">
            <div class="day">${d.label}</div><div class="num">${d.num}</div>
        </div>`).join('');
    const providersHTML = `
        <div style="display:flex; flex-direction:column; gap:8px;">
            <div onclick="selectProvider(null)" style="padding:12px 14px; border-radius:12px; border:2px solid ${bookingState.preferredEmployee === null ? 'var(--primary)' : '#f0e6ea'}; background:${bookingState.preferredEmployee === null ? '#fff0f6' : 'var(--white)'}; cursor:pointer; font-weight:700; font-size:13px;">
                ✨ No preference (Auto-assign best match)
            </div>
            ${providers.map(p => {
                const isAvail = p.available;
                const selected = bookingState.preferredEmployee === p._id;
                return `
                <div onclick="${isAvail ? `selectProvider('${p._id}')` : ''}" style="padding:12px 14px; border-radius:12px; border:2px solid ${selected ? 'var(--primary)' : '#f0e6ea'}; background:${selected ? '#fff0f6' : (isAvail ? 'var(--white)' : '#f5f5f5')}; cursor:${isAvail ? 'pointer' : 'not-allowed'}; opacity:${isAvail ? 1 : 0.6}; font-weight:700; font-size:13px; display:flex; justify-content:space-between; align-items:center;">
                    <span>💁 ${p.name}${p.bestSuitable ? ' (best suitable)' : ''}</span>
                    <span style="font-size:11px; color:${isAvail ? 'var(--success)' : 'var(--danger)'};">${isAvail ? 'Available' : p.status}</span>
                </div>`;
            }).join('')}
            ${providers.length === 0 ? '<p style="font-size:12px;color:var(--text-light);">No providers checked in right now. Auto-assign will be used.</p>' : ''}
        </div>
    `;
    container.innerHTML = `
        <div style="padding: 20px;">
            <div class="booking-layout">
                <div class="card"><div class="card-title">1. Your Selected Service</div><div class="service-grid">${serviceCardsHTML}</div></div>
                <div class="card">
                    <div class="card-title">2. Pick a Date</div>
                    <div style="display:grid; grid-template-columns:repeat(7, 1fr); gap:8px;">${dateBoxesHTML}</div>
                    <div class="card-title" style="margin-top:20px;">3. Select Time</div>
                    <div class="slots">${slotsHTML}</div>
                    <div class="card-title" style="margin-top:20px;">4. Choose Service Provider</div>
                    ${providersHTML}
                </div>
                <button class="btn" id="confirmBtn" onclick="handleBookingSubmit()" ${!bookingState.service || !bookingState.time ? 'disabled' : ''}>
                    💳 Continue to Payment (KSh ${bookingState.service ? bookingState.service.price : '0'})
                </button>
            </div>
        </div>`;
}

function selectProvider(id) { bookingState.preferredEmployee = id; renderBook(document.getElementById('appContent')); }
function selectDate(full, iso) { bookingState.date = full; bookingState.dateISO = iso; bookingState.time = null; renderBook(document.getElementById('appContent')); }
function selectTime(time) { bookingState.time = time; renderBook(document.getElementById('appContent')); }

function handleBookingSubmit() {
    if (!currentUser || !token || currentUser.role !== 'client') {
        containerModal(`
            <div style="text-align:center;padding:10px 0;">
                <div style="font-size:48px;margin-bottom:12px;">🔐</div>
                <h2 style="font-size:18px;font-weight:800;margin-bottom:8px;">Client Login Required</h2>
                <p style="font-size:14px;color:var(--text-light);margin-bottom:20px;">Please log in as a client to complete your booking.</p>
                <button class="btn" style="margin-bottom:10px;" onclick="promptClientLogin()">Login</button>
                <button class="btn" style="background:#f5f5f5; color:var(--text);" onclick="promptClientRegister()">Register</button>
            </div>`);
        return;
    }
    submitBooking();
}

function submitBooking() {
    if (!bookingState.service || !bookingState.time) return;
    containerModal(`
        <div style="text-align:center;padding:10px 0;">
            <div style="font-size:48px;margin-bottom:12px;">💳</div>
            <h2 style="font-size:18px;font-weight:800;margin-bottom:8px;">Confirm Booking</h2>
            <p style="font-size:14px;color:var(--text-light);margin-bottom:20px;">
                Book <strong>${bookingState.service.name}</strong> (KSh ${bookingState.service.price})<br>
                on ${bookingState.date} at ${bookingState.time}.
            </p>
            <button class="btn" style="margin-bottom:10px;" onclick="processBooking()">Confirm & Choose Payment</button>
            <button class="btn" style="background:#f5f5f5; color:var(--text);" onclick="closeModal()">Cancel</button>
        </div>`);
}

async function processBooking() {
    try {
        const apt = await api('/bookings', {
            method: 'POST',
            body: JSON.stringify({
                service: bookingState.service.name, price: bookingState.service.price, duration: bookingState.service.duration,
                date: bookingState.date, dateISO: bookingState.dateISO + 'T' + convertTimeTo24(bookingState.time) + ':00Z',
                time: bookingState.time, preferredEmployee: bookingState.preferredEmployee
            })
        });
        closeModal();
        bookingState = { service: null, date: null, dateISO: null, time: null, preferredEmployee: null };
        containerModal(`
            <div style="text-align:center;padding:10px 0;">
                <div style="font-size:48px;margin-bottom:12px;">💰</div>
                <h2 style="font-size:18px;font-weight:800;margin-bottom:8px;">Choose Payment Method</h2>
                <p style="font-size:14px;color:var(--text-light);margin-bottom:20px;">Booking created. Pay <strong>KSh ${apt.price}</strong> for ${apt.service}.</p>
                <button class="btn" style="margin-bottom:10px;" onclick="openMpesaPayment('${apt._id}', ${apt.price})">📱 Pay via M-Pesa (STK Push)</button>
                <button class="btn" style="background:#f5f5f5; color:var(--text); margin-bottom:10px;" onclick="payCash('${apt._id}', ${apt.price})">💵 Pay in Cash at Salon</button>
                <button class="btn" style="background:transparent; color:var(--text-light); box-shadow:none;" onclick="closeModal();navigate('bookings')">Pay Later (My Bookings)</button>
            </div>`);
    } catch (err) { alert(err.message); }
}

function openMpesaPayment(aptId, price) {
    containerModal(`
        <div style="text-align:center;padding:10px 0;">
            <div style="font-size:48px;margin-bottom:12px;">📱</div>
            <h2 style="font-size:18px;font-weight:800;margin-bottom:8px;">M-Pesa Payment</h2>
            <p style="font-size:13px;color:var(--text-light);margin-bottom:16px;">Enter your M-Pesa phone number (10 digits). You will receive an STK Push prompt.</p>
            <div class="input-group"><label>Phone Number</label><input type="tel" id="mpesaPhone" placeholder="0700000000" maxlength="10"></div>
            <p style="font-size:12px;color:var(--text-light);margin-bottom:12px;">Amount: <strong>KSh ${price}</strong></p>
            <div style="display:flex; gap:10px;">
                <button class="btn" style="background:#f5f5f5; color:var(--text);" onclick="closeModal()">Cancel</button>
                <button class="btn" onclick="sendStkPush('${aptId}')">Send STK Push</button>
            </div>
        </div>`);
}
async function sendStkPush(aptId) {
    const phone = document.getElementById('mpesaPhone').value.trim();
    if (!/^\d{10}$/.test(phone)) { alert('Please enter a valid 10-digit phone number.'); return; }
    try {
        await api('/payments/mpesa/stkpush', { method: 'POST', body: JSON.stringify({ appointmentId: aptId, phone }) });
        closeModal();
        containerModal(`
            <div style="text-align:center;padding:20px 0;">
                <div style="font-size:48px;margin-bottom:12px;">📲</div>
                <h2 style="font-size:18px;font-weight:800;margin-bottom:8px;">STK Push Sent</h2>
                <p style="font-size:14px;color:var(--text-light);margin-bottom:20px;">Check your phone and enter your M-Pesa PIN to complete the payment.</p>
                <button class="btn" onclick="closeModal();navigate('bookings')">Go to My Bookings</button>
            </div>`);
    } catch (err) { alert(err.message); }
}
async function payCash(aptId, price) {
    try {
        await api('/payments/cash', { method: 'POST', body: JSON.stringify({ appointmentId: aptId }) });
        closeModal();
        containerModal(`
            <div style="text-align:center;padding:20px 0;">
                <div style="font-size:48px;margin-bottom:12px;">💵</div>
                <h2 style="font-size:18px;font-weight:800;margin-bottom:8px;">Cash Payment Selected</h2>
                <p style="font-size:14px;color:var(--text-light);margin-bottom:20px;">Please pay <strong>KSh ${price}</strong> in cash at the salon.</p>
                <button class="btn" onclick="closeModal();navigate('bookings')">Go to My Bookings</button>
            </div>`);
    } catch (err) { alert(err.message); }
}

function convertTimeTo24(t) {
    const [time, modifier] = t.split(' ');
    let [hours, minutes] = time.split(':');
    hours = parseInt(hours);
    if (modifier === 'PM' && hours !== 12) hours += 12;
    if (modifier === 'AM' && hours === 12) hours = 0;
    return String(hours).padStart(2,'0') + ':' + minutes;
}

async function renderBookings(container) {
    if (!currentUser || !token) {
        container.innerHTML = `<div style="padding:20px;"><div class="card" style="text-align:center;padding:40px;color:var(--text-light);">Please log in to view your bookings.<br><br><button class="btn" onclick="promptClientLogin()">Login</button></div></div>`;
        return;
    }
    try {
        const apts = await api('/bookings/mybookings');
        if (apts.length === 0) {
            container.innerHTML = `<div style="padding:20px;"><div class="card" style="text-align:center;padding:40px;color:var(--text-light);">No appointments yet.</div></div>`;
            return;
        }
        container.innerHTML = `
            <div style="padding: 20px;">
                <div class="card-title" style="margin-left:8px; font-size:20px;">Your Bookings</div>
                ${apts.map(a => `
                    <div class="apt-card ${a.status === 'Cancelled' ? 'cancelled' : ''}">
                        <div class="apt-info">
                            <h4 style="${a.status === 'Cancelled' ? 'text-decoration: line-through; color: #888;' : ''}">${a.service}</h4>
                            <p>📅 ${a.date} at ${a.time}</p>
                            <p style="font-size:11px;color:var(--text-light);">Status: ${a.status}${a.employee ? ' • Provider: ' + a.employee.name : ''}</p>
                            <p style="font-size:11px;color:${a.paymentStatus === 'paid' ? 'var(--success)' : 'var(--danger)'};font-weight:700;">Payment: ${a.paymentStatus}${a.paymentMethod ? ' (' + a.paymentMethod + ')' : ''}${a.mpesaReceipt ? ' • Receipt ' + a.mpesaReceipt : ''}</p>
                            ${a.fine > 0 && !a.fineWaived ? `<p style="font-size:11px;color:var(--danger);font-weight:700;">Fine: KSh ${a.fine}</p>` : ''}
                            ${a.status === 'AwaitingClientCheck' ? `<p style="font-size:11px;color:var(--primary);font-weight:700;">Service marked complete by provider — please submit your review.</p>` : ''}
                            ${a.clientReview && a.clientReview.rating === 'well_done' ? `<p style="font-size:11px;color:var(--success);font-weight:700;">Review submitted: Well done ✓</p>` : ''}
                            ${a.clientReview && a.clientReview.rating === 'poor_service' ? `<p style="font-size:11px;color:var(--danger);font-weight:700;">Review submitted: Poor service — "${a.clientReview.comment}"</p>` : ''}
                        </div>
                        <div style="display:flex; flex-direction:column; align-items:flex-end; gap:6px;">
                            <div class="apt-status ${a.status === 'Cancelled' ? 'cancelled' : ''}">${a.status}</div>
                            ${a.paymentStatus === 'unpaid' && a.status !== 'Cancelled' ? `
                                <button onclick="openMpesaPayment('${a._id}', ${a.price})" style="background:var(--success-bg);color:#1a7a4a;border:none;padding:6px 10px;border-radius:8px;font-size:11px;font-weight:700;cursor:pointer;">📱 Pay M-Pesa</button>
                                <button onclick="payCash('${a._id}', ${a.price})" style="background:#fff3cd;color:#856404;border:none;padding:6px 10px;border-radius:8px;font-size:11px;font-weight:700;cursor:pointer;">💵 Pay Cash</button>
                            ` : ''}
                            ${a.status === 'AwaitingClientCheck' ? `<button onclick="openServiceCheck('${a._id}')" style="background:var(--primary);color:white;border:none;padding:6px 10px;border-radius:8px;font-size:11px;font-weight:700;cursor:pointer;">✓ Service Completed?</button>` : ''}
                            ${a.status === 'Confirmed' ? `
                                <button onclick="openReschedule('${a._id}','${a.date}','${a.time}')" style="background:#f0e6ff;color:#5a2ca0;border:none;padding:6px 10px;border-radius:8px;font-size:11px;font-weight:700;cursor:pointer;">↻ Reschedule</button>
                                <button onclick="cancelBooking('${a._id}')" style="background:none; border:none; color:var(--danger); font-size:12px; font-weight:700; cursor:pointer; text-decoration:underline;">Cancel</button>
                            ` : ''}
                        </div>
                    </div>
                `).join('')}
            </div>`;
    } catch (err) {
        container.innerHTML = `<div style="padding:20px;"><div class="card" style="text-align:center;padding:40px;color:var(--danger);">${err.message}</div></div>`;
    }
}

function openServiceCheck(id) {
    containerModal(`
        <div style="text-align:center;padding:10px 0;">
            <div style="font-size:40px;margin-bottom:10px;">✅</div>
            <h2 style="font-size:18px;font-weight:800;margin-bottom:12px;">Mark Service Completed</h2>
            <div style="text-align:left; margin-bottom:14px;">
                <label style="font-size:13px;font-weight:700;display:block;margin-bottom:6px;">Was the service completed properly?</label>
                <label style="display:flex;align-items:center;gap:8px;margin-bottom:8px;font-size:14px;cursor:pointer;">
                    <input type="radio" name="svcRating" value="well_done" id="rWell" onchange="toggleReviewBox()" checked> 👍 Well done
                </label>
                <label style="display:flex;align-items:center;gap:8px;font-size:14px;cursor:pointer;">
                    <input type="radio" name="svcRating" value="poor_service" id="rPoor" onchange="toggleReviewBox()"> 👎 Poor service
                </label>
            </div>
            <div id="reviewBox" class="input-group" style="display:none;">
                <label>Why was the service poor? (max 500 chars)</label>
                <textarea id="reviewComment" maxlength="500" rows="3" placeholder="Describe the issue..."></textarea>
            </div>
            <div style="display:flex; gap:10px; margin-top:16px;">
                <button class="btn" style="background:#f5f5f5; color:var(--text);" onclick="closeModal()">Cancel</button>
                <button class="btn" onclick="submitServiceCheck('${id}')">Submit</button>
            </div>
        </div>`);
}
function toggleReviewBox() {
    const poor = document.getElementById('rPoor').checked;
    document.getElementById('reviewBox').style.display = poor ? 'block' : 'none';
}
async function submitServiceCheck(id) {
    const rating = document.getElementById('rWell').checked ? 'well_done' : 'poor_service';
    const comment = document.getElementById('reviewComment') ? document.getElementById('reviewComment').value.trim() : '';
    if (rating === 'poor_service' && !comment) { alert('Please describe why the service was poor.'); return; }
    if (comment.length > 500) { alert('Review must be 500 characters or less.'); return; }
    try {
        await api('/bookings/' + id + '/client-complete', { method: 'PUT', body: JSON.stringify({ rating, comment }) });
        closeModal(); alert('Review submitted'); navigate('bookings');
    } catch (err) { alert(err.message); }
}

function openReschedule(id, currentDate, currentTime) {
    containerModal(`
        <div style="text-align:center;padding:10px 0;">
            <div style="font-size:40px;margin-bottom:10px;">↻</div>
            <h2 style="font-size:18px;font-weight:800;margin-bottom:8px;">Request Reschedule</h2>
            <p style="font-size:13px;color:var(--text-light);margin-bottom:16px;">Current: ${currentDate} at ${currentTime}</p>
            <div class="input-group"><label>New Date (e.g. Dec 20)</label><input type="text" id="reqDate" placeholder="Dec 20"></div>
            <div class="input-group"><label>New Time</label>
                <select id="reqTime" style="width:100%;padding:12px;border:2px solid #eee;border-radius:10px;font-size:14px;">
                    <option>9:00 AM</option><option>10:00 AM</option><option>11:00 AM</option>
                    <option>12:00 PM</option><option>1:00 PM</option><option>2:00 PM</option>
                    <option>3:00 PM</option><option>4:00 PM</option><option>5:00 PM</option>
                </select>
            </div>
            <p style="font-size:12px;color:var(--text-light);margin-top:8px;">A KSh 300 assurance fee is required to reschedule.</p>
            <div style="display:flex; gap:10px; margin-top:16px;">
                <button class="btn" style="background:#f5f5f5; color:var(--text);" onclick="closeModal()">Cancel</button>
                <button class="btn" onclick="sendReschedule('${id}')">Send Request</button>
            </div>
        </div>`);
}
async function sendReschedule(id) {
    const requestedDate = document.getElementById('reqDate').value.trim();
    const requestedTime = document.getElementById('reqTime').value;
    if (!requestedDate) { alert('Enter a date'); return; }
    try {
        await api('/bookings/' + id + '/reschedule-request', {
            method: 'PUT',
            body: JSON.stringify({ requestedDate, requestedTime })
        });
        closeModal(); alert('Reschedule request sent to your service provider.'); navigate('bookings');
    } catch (err) {
        if (err.status === 402 || (err.data && err.data.feeRequired)) {
            closeModal();
            promptRescheduleFeePayment(id, requestedDate, requestedTime);
            return;
        }
        alert(err.message);
    }
}
function promptRescheduleFeePayment(appointmentId, requestedDate, requestedTime) {
    containerModal(`
        <div style="text-align:center;padding:10px 0;">
            <div style="font-size:48px;margin-bottom:12px;">📱</div>
            <h2 style="font-size:18px;font-weight:800;margin-bottom:8px;">KSh 300 Assurance Fee</h2>
            <p style="font-size:13px;color:var(--text-light);margin-bottom:16px;">Pay <strong>KSh 300</strong> via M-Pesa to secure your reschedule request.</p>
            <div class="input-group"><label>M-Pesa Phone (10 digits)</label><input type="tel" id="reschFeePhone" placeholder="0700000000" maxlength="10"></div>
            <div style="display:flex; gap:10px; margin-top:16px;">
                <button class="btn" style="background:#f5f5f5; color:var(--text);" onclick="closeModal()">Cancel</button>
                <button class="btn" onclick="sendRescheduleFeeStk('${appointmentId}','${requestedDate}','${requestedTime}')">Send STK Push</button>
            </div>
        </div>`);
}
async function sendRescheduleFeeStk(appointmentId, requestedDate, requestedTime) {
    const phone = document.getElementById('reschFeePhone').value.trim();
    if (!/^\d{10}$/.test(phone)) { alert('Enter a valid 10-digit phone number.'); return; }
    try {
        await api('/payments/reschedule-fee', { method: 'POST', body: JSON.stringify({ appointmentId, phone }) });
        closeModal();
        containerModal(`
            <div style="text-align:center;padding:20px 0;">
                <div style="font-size:48px;margin-bottom:12px;">📲</div>
                <h2 style="font-size:18px;font-weight:800;margin-bottom:8px;">STK Push Sent</h2>
                <p style="font-size:14px;color:var(--text-light);margin-bottom:20px;">Enter your M-Pesa PIN to pay KSh 300. Once done, tap below to send your request.</p>
                <button class="btn" onclick="finishRescheduleAfterPayment('${appointmentId}','${requestedDate}','${requestedTime}')">I've Paid — Send Request</button>
                <button class="btn" style="background:#f5f5f5;color:var(--text);margin-top:10px;" onclick="closeModal()">Later</button>
            </div>`);
    } catch (err) { alert(err.message); }
}
async function finishRescheduleAfterPayment(appointmentId, requestedDate, requestedTime) {
    try {
        await api('/bookings/' + appointmentId + '/reschedule-request', {
            method: 'PUT',
            body: JSON.stringify({ requestedDate, requestedTime })
        });
        closeModal(); alert('Reschedule request sent to your service provider.'); navigate('bookings');
    } catch (err) { alert(err.message); }
}

async function approveReschedule(id, approve) {
    try { await api('/bookings/' + id + '/reschedule-approve', { method: 'PUT', body: JSON.stringify({ approve }) }); renderAdmin(document.getElementById('appContent')); }
    catch (err) { alert(err.message); }
}

function cancelBooking(id) {
    const isClient = currentRole === 'client' || (currentUser && currentUser.role === 'client');
    if (isClient) {
        containerModal(`
            <div style="text-align:center;padding:10px 0;">
                <div style="font-size:48px;margin-bottom:12px;">⚠️</div>
                <h2 style="font-size:18px;font-weight:800;margin-bottom:8px;">Cancel Appointment?</h2>
                <p style="font-size:13px;color:var(--text-light);margin-bottom:20px;">Are you sure? <br><br><strong style="color:var(--danger);">Note:</strong> Cancellations within 3 hours of the appointment incur a KSh 100 fee.</p>
                <div style="display:flex; gap:10px;">
                    <button class="btn" style="background:#f5f5f5; color:var(--text);" onclick="closeModal()">Keep It</button>
                    <button class="btn" style="background:var(--danger);" onclick="confirmCancel('${id}')">Yes, Cancel</button>
                </div>
            </div>`);
    } else {
        containerModal(`
            <div style="text-align:center;padding:10px 0;">
                <div style="font-size:48px;margin-bottom:12px;">⚠️</div>
                <h2 style="font-size:18px;font-weight:800;margin-bottom:8px;">Admin Cancel</h2>
                <p style="font-size:13px;color:var(--text-light);margin-bottom:20px;">Choose action for this booking:</p>
                <div style="display:flex; flex-direction:column; gap:10px;">
                    <button class="btn" style="background:#f5f5f5; color:var(--text);" onclick="closeModal()">Keep It</button>
                    <button class="btn" style="background:var(--danger);" onclick="confirmCancel('${id}')">Cancel Only (No Fine)</button>
                    <button class="btn" style="background:#f39c12;" onclick="confirmEmployeeCancel('${id}')">Employee Cancel & Reallocate</button>
                </div>
            </div>`);
    }
}
async function confirmCancel(id) {
    try {
        const res = await api('/bookings/' + id + '/cancel', { method: 'PUT' });
        if (res.feeRequired) {
            closeModal();
            promptCancelFeePayment(id, res.feeAmount || 100);
            return;
        }
        closeModal();
        if (currentRole === 'client') navigate('bookings'); else navigate('admin');
    } catch (err) { alert(err.message); }
}
function promptCancelFeePayment(appointmentId, feeAmount) {
    containerModal(`
        <div style="text-align:center;padding:10px 0;">
            <div style="font-size:48px;margin-bottom:12px;">📱</div>
            <h2 style="font-size:18px;font-weight:800;margin-bottom:8px;">Cancellation Fee</h2>
            <p style="font-size:13px;color:var(--text-light);margin-bottom:16px;">Your appointment is within 3 hours. Pay <strong>KSh ${feeAmount}</strong> via M-Pesa to cancel.</p>
            <div class="input-group"><label>M-Pesa Phone (10 digits)</label><input type="tel" id="cancelFeePhone" placeholder="0700000000" maxlength="10"></div>
            <div style="display:flex; gap:10px; margin-top:16px;">
                <button class="btn" style="background:#f5f5f5; color:var(--text);" onclick="closeModal()">Cancel</button>
                <button class="btn" onclick="sendCancelFeeStk('${appointmentId}')">Send STK Push</button>
            </div>
        </div>`);
}
async function sendCancelFeeStk(appointmentId) {
    const phone = document.getElementById('cancelFeePhone').value.trim();
    if (!/^\d{10}$/.test(phone)) { alert('Enter a valid 10-digit phone number.'); return; }
    try {
        await api('/payments/cancel-fee', { method: 'POST', body: JSON.stringify({ appointmentId, phone }) });
        closeModal();
        containerModal(`
            <div style="text-align:center;padding:20px 0;">
                <div style="font-size:48px;margin-bottom:12px;">📲</div>
                <h2 style="font-size:18px;font-weight:800;margin-bottom:8px;">STK Push Sent</h2>
                <p style="font-size:14px;color:var(--text-light);margin-bottom:20px;">Enter your M-Pesa PIN to pay KSh 100. Once paid, your appointment will cancel automatically.</p>
                <button class="btn" onclick="closeModal();navigate('bookings')">OK</button>
            </div>`);
    } catch (err) { alert(err.message); }
}
async function confirmEmployeeCancel(id) {
    try { const res = await api('/bookings/' + id + '/employee-cancel', { method: 'PUT' }); closeModal(); alert(res.message || 'Cancelled and reallocated'); navigate('admin'); }
    catch (err) { alert(err.message); }
}
async function markEmployeeComplete(id) {
    try { await api('/bookings/' + id + '/employee-complete', { method: 'PUT' }); renderAdmin(document.getElementById('appContent')); }
    catch (err) { alert(err.message); }
}
async function primaryComplete(id) {
    try { await api('/bookings/' + id + '/primary-complete', { method: 'PUT' }); renderAdmin(document.getElementById('appContent')); }
    catch (err) { alert(err.message); }
}
async function confirmCashReceived(id) {
    try { await api('/payments/cash/' + id + '/confirm-received', { method: 'PUT' }); alert('Cash confirmed received'); renderAdmin(document.getElementById('appContent')); }
    catch (err) { alert(err.message); }
}

function openLeaveRequest() {
    containerModal(`
        <div style="text-align:center;padding:10px 0;">
            <div style="font-size:40px;margin-bottom:10px;">🏖️</div>
            <h2 style="font-size:18px;font-weight:800;margin-bottom:16px;">Request Leave</h2>
            <div class="input-group"><label>Start Date</label><input type="date" id="leaveStart"></div>
            <div class="input-group"><label>End Date</label><input type="date" id="leaveEnd"></div>
            <div class="input-group"><label>Reason</label><input type="text" id="leaveReason" placeholder="Optional"></div>
            <div style="display:flex; gap:10px; margin-top:16px;">
                <button class="btn" style="background:#f5f5f5; color:var(--text);" onclick="closeModal()">Cancel</button>
                <button class="btn" onclick="sendLeaveRequest()">Submit</button>
            </div>
        </div>`);
}
async function sendLeaveRequest() {
    const startDate = document.getElementById('leaveStart').value;
    const endDate = document.getElementById('leaveEnd').value;
    const reason = document.getElementById('leaveReason').value;
    if (!startDate || !endDate) { alert('Select start and end dates'); return; }
    try {
        await api('/leave/request', { method: 'POST', body: JSON.stringify({ startDate, endDate, reason }) });
        closeModal(); alert('Leave request sent.'); navigate('admin');
    } catch (err) { alert(err.message); }
}
async function decideLeave(id, approve) {
    try { await api('/leave/' + id + '/decide', { method: 'PUT', body: JSON.stringify({ approve }) }); renderAdmin(document.getElementById('appContent')); }
    catch (err) { alert(err.message); }
}
async function fireEmployee(id, name) {
    if (!confirm(`Fire ${name} PERMANENTLY? They will lose all access forever. Their email can only be used to register as a client.`)) return;
    alert(`${name} has been permanently removed.`);
    try { await api('/admin/employees/' + id + '/fire', { method: 'PUT' }); alert(`${name} has been removed permanently.`); renderAdmin(document.getElementById('appContent')); }
    catch (err) { alert(err.message); }
}

function openAddEmployeeModal() {
    containerModal(`
        <div style="text-align:center;padding:10px 0;">
            <div style="font-size:40px;margin-bottom:10px;">👩‍💼</div>
            <h2 style="font-size:18px;font-weight:800;margin-bottom:16px;">Add New Admin (Employee)</h2>
            <div class="input-group"><label>Full Name</label><input type="text" id="empName" placeholder="Employee Name"></div>
            <div class="input-group"><label>Email</label><input type="email" id="empEmail" placeholder="user@gmail.com"></div>
            <div class="input-group"><label>Phone (10 digits)</label><input type="tel" id="empPhone" placeholder="0700000000" maxlength="10"></div>
            <div class="input-group"><label>Password (min 8 chars, letters + symbols/numbers)</label>${passFieldHTML('empPass', 'e.g. Pass@1234')}</div>
            <div class="input-group"><label>Specialties (comma separated)</label><input type="text" id="empSpec" placeholder="Eyebrow Wax, Gel Manicure"></div>
            <div style="display:flex; gap:10px; margin-top:20px;">
                <button class="btn" style="background:#f5f5f5; color:var(--text);" onclick="closeModal()">Cancel</button>
                <button class="btn" onclick="createEmployee()">Create Admin</button>
            </div>
        </div>`);
}
async function createEmployee() {
    const name = document.getElementById('empName').value.trim();
    const email = document.getElementById('empEmail').value.trim();
    const phone = document.getElementById('empPhone').value.trim();
    const password = document.getElementById('empPass').value;
    const specRaw = document.getElementById('empSpec').value.trim();
    const specialties = specRaw ? specRaw.split(',').map(s => s.trim()).filter(Boolean) : [];
    if (!name || !email || !phone || !password) { alert('Please fill all fields.'); return; }
    if (!/^\d{10}$/.test(phone)) { alert('Phone must be exactly 10 digits.'); return; }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[^A-Za-z]/.test(password)) { alert('Password must be 8+ characters with letters and numbers/symbols.'); return; }
    try { await api('/admin/employees', { method: 'POST', body: JSON.stringify({ name, email, phone, password, specialties }) }); closeModal(); alert(`Employee ${name} created!`); renderAdmin(document.getElementById('appContent')); }
    catch (err) { alert(err.message); }
}

function openAddPrimaryAdminModal() {
    containerModal(`
        <div style="text-align:center;padding:10px 0;">
            <div style="font-size:40px;margin-bottom:10px;">👑</div>
            <h2 style="font-size:18px;font-weight:800;margin-bottom:16px;">Add Another Primary Admin</h2>
            <div class="input-group"><label>Full Name</label><input type="text" id="paName" placeholder="Boss Name"></div>
            <div class="input-group"><label>Email</label><input type="email" id="paEmail" placeholder="user@gmail.com"></div>
            <div class="input-group"><label>Phone (10 digits)</label><input type="tel" id="paPhone" placeholder="0700000000" maxlength="10"></div>
            <div class="input-group"><label>Password (min 8 chars, letters + symbols/numbers)</label>${passFieldHTML('paPass', 'e.g. Pass@1234')}</div>
            <div style="display:flex; gap:10px; margin-top:20px;">
                <button class="btn" style="background:#f5f5f5; color:var(--text);" onclick="closeModal()">Cancel</button>
                <button class="btn" onclick="createPrimaryAdmin()">Create Primary Admin</button>
            </div>
        </div>`);
}
async function createPrimaryAdmin() {
    const name = document.getElementById('paName').value.trim();
    const email = document.getElementById('paEmail').value.trim();
    const phone = document.getElementById('paPhone').value.trim();
    const password = document.getElementById('paPass').value;
    if (!name || !email || !password) { alert('Please fill all required fields.'); return; }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[^A-Za-z]/.test(password)) { alert('Password must be 8+ characters with letters and numbers/symbols.'); return; }
    try { await api('/admin/primary-admins', { method: 'POST', body: JSON.stringify({ name, email, phone, password }) }); closeModal(); alert(`Primary admin ${name} created!`); renderAdmin(document.getElementById('appContent')); }
    catch (err) { alert(err.message); }
}

function openAddServiceModal() {
    containerModal(`
        <div style="text-align:center;padding:10px 0;">
            <div style="font-size:40px;margin-bottom:10px;">➕</div>
            <h2 style="font-size:18px;font-weight:800;margin-bottom:16px;">Add New Service</h2>
            <div class="input-group"><label>Category ID (e.g. facial, nails, waxing, hair)</label><input type="text" id="svcCatId" placeholder="waxing"></div>
            <div class="input-group"><label>Category Title (e.g. WAXING)</label><input type="text" id="svcCatTitle" placeholder="WAXING"></div>
            <div class="input-group"><label>Section (e.g. Face Waxing)</label><input type="text" id="svcSection" placeholder="Face Waxing"></div>
            <div class="input-group"><label>Service Name</label><input type="text" id="svcName" placeholder="Eyebrow Wax"></div>
            <div class="input-group"><label>Price (KSh)</label><input type="number" id="svcPrice" placeholder="500"></div>
            <div class="input-group"><label>Duration (minutes)</label><input type="number" id="svcDuration" placeholder="15"></div>
            <div class="input-group"><label>Service Image</label>${imageUploadFieldHTML('svcImg', 'svcImgPreview')}</div>
            <div class="input-group"><label>Description (optional)</label><textarea id="svcDescription" rows="3" placeholder="Brief description of the service..."></textarea></div>
            <div style="display:flex; gap:10px; margin-top:20px;">
                <button class="btn" style="background:#f5f5f5; color:var(--text);" onclick="closeModal()">Cancel</button>
                <button class="btn" onclick="createService()">Create Service</button>
            </div>
        </div>`);
}
async function createService() {
    const categoryId = document.getElementById('svcCatId').value.trim().toLowerCase();
    const categoryTitle = document.getElementById('svcCatTitle').value.trim();
    const sectionTitle = document.getElementById('svcSection').value.trim();
    const name = document.getElementById('svcName').value.trim();
    const price = document.getElementById('svcPrice').value;
    const duration = document.getElementById('svcDuration').value;
    const img = document.getElementById('svcImg').value.trim();
    const description = document.getElementById('svcDescription').value.trim();
    if (!categoryId || !categoryTitle || !sectionTitle || !name || !price || !duration) { alert('Please fill all required fields'); return; }
    try { await api('/services', { method: 'POST', body: JSON.stringify({ categoryId, categoryTitle, sectionTitle, name, price, duration, img, description }) }); closeModal(); alert('Service added'); await loadServices(); navigate('admin'); }
    catch (err) { alert(err.message); }
}
async function openAlterServiceModal() {
    const all = await api('/services');
    cachedServices = all;
    if (all.length === 0) { alert('No services yet'); return; }
    const listHTML = all.map(s => `
        <div onclick="openEditServiceById('${s._id}')"
             style="padding:10px 12px; border:2px solid #f0e6ea; border-radius:10px; margin-bottom:8px; cursor:pointer; display:flex; justify-content:space-between; align-items:center;">
            <div style="text-align:left;">
                <div style="font-weight:700;font-size:13px;">${s.name}</div>
                <div style="font-size:11px;color:var(--text-light);">${s.categoryTitle} › ${s.sectionTitle}</div>
            </div>
            <div style="font-weight:800; color:var(--primary); font-size:13px;">KSh ${s.price}</div>
        </div>
    `).join('');
    containerModal(`
        <div style="text-align:center;padding:10px 0;">
            <div style="font-size:40px;margin-bottom:10px;">✏️</div>
            <h2 style="font-size:18px;font-weight:800;margin-bottom:12px;">Alter a Service</h2>
            <div style="max-height:60vh; overflow-y:auto; text-align:left;">${listHTML}</div>
            <div style="display:flex; gap:10px; margin-top:16px;">
                <button class="btn" style="background:#f5f5f5; color:var(--text);" onclick="closeModal()">Close</button>
            </div>
        </div>`);
}
function openEditServiceById(id) {
    const s = cachedServices.find(x => x._id === id);
    if (!s) { alert('Service not found'); return; }
    openEditService(id, s.name, s.price, s.duration, s.sectionTitle, s.img || '', s.description || '');
}
function openEditService(id, name, price, duration, sectionTitle, img, description) {
    containerModal(`
        <div style="text-align:center;padding:10px 0;">
            <div style="font-size:40px;margin-bottom:10px;">✏️</div>
            <h2 style="font-size:18px;font-weight:800;margin-bottom:16px;">Edit Service</h2>
            <div class="input-group"><label>Service Name</label><input type="text" id="edName" value="${name}"></div>
            <div class="input-group"><label>Price (KSh)</label><input type="number" id="edPrice" value="${price}"></div>
            <div class="input-group"><label>Duration (minutes)</label><input type="number" id="edDuration" value="${duration}"></div>
            <div class="input-group"><label>Section</label><input type="text" id="edSection" value="${sectionTitle}"></div>
            <div class="input-group"><label>Service Image</label>${imageUploadFieldHTML('edImg', 'edImgPreview', img || '')}</div>
            <div class="input-group"><label>Description</label><textarea id="edDescription" rows="3" placeholder="Service description...">${description || ''}</textarea></div>
            <div style="display:flex; gap:10px; margin-top:20px; flex-wrap:wrap;">
                <button class="btn" style="background:#f5f5f5; color:var(--text);" onclick="closeModal()">Cancel</button>
                <button class="btn" onclick="saveServiceEdit('${id}')">Save Changes</button>
                <button class="btn" style="background:var(--danger);" onclick="deleteService('${id}')">Delete</button>
            </div>
        </div>`);
}
async function saveServiceEdit(id) {
    const name = document.getElementById('edName').value.trim();
    const price = Number(document.getElementById('edPrice').value);
    const duration = Number(document.getElementById('edDuration').value);
    const sectionTitle = document.getElementById('edSection').value.trim();
    const img = document.getElementById('edImg').value.trim();
    const description = document.getElementById('edDescription').value.trim();
    try { await api('/services/' + id, { method: 'PUT', body: JSON.stringify({ name, price, duration, sectionTitle, img, description }) }); closeModal(); alert('Service updated'); await loadServices(); navigate('admin'); }
    catch (err) { alert(err.message); }
}
async function deleteService(id) {
    if (!confirm('Delete this service? It will disappear for clients.')) return;
    try { await api('/services/' + id, { method: 'DELETE' }); closeModal(); alert('Service deleted'); await loadServices(); navigate('admin'); }
    catch (err) { alert(err.message); }
}

async function openManageCategoryCovers() {
    let covers = [];
    try { covers = await api('/uploads/category-covers'); } catch(e) {}
    const coverMap = {};
    covers.forEach(c => { coverMap[c.categoryId] = c.coverImg; });

    const listHTML = DB.categories.map(cat => `
        <div style="padding:12px; border:2px solid #f0e6ea; border-radius:12px; margin-bottom:10px;">
            <div style="font-weight:800; font-size:14px; margin-bottom:8px;">${cat.title} <span style="color:#888;font-weight:500;font-size:11px;">(${cat.id})</span></div>
            <div id="catCoverPreview_${cat.id}" style="margin-bottom:8px;">
                ${coverMap[cat.id] || cat.coverImg ? `<img src="${coverMap[cat.id] || cat.coverImg}" style="width:100%; max-height:120px; object-fit:cover; border-radius:10px;" />` : ''}
            </div>
            <input type="file" accept="image/*" id="catCoverFile_${cat.id}" style="display:none;" onchange="uploadCategoryCover('${cat.id}', '${cat.title.replace(/'/g, "\\'")}', this)">
            <button type="button" onclick="document.getElementById('catCoverFile_${cat.id}').click()" style="background:var(--primary); color:white; border:none; padding:8px 14px; border-radius:8px; font-size:12px; font-weight:700; cursor:pointer;">📷 Change Cover Image</button>
        </div>
    `).join('');

    containerModal(`
        <div style="text-align:center;padding:10px 0;">
            <div style="font-size:40px;margin-bottom:10px;">🖼️</div>
            <h2 style="font-size:18px;font-weight:800;margin-bottom:12px;">Category Cover Images</h2>
            <div style="max-height:60vh; overflow-y:auto; text-align:left;">${listHTML}</div>
            <div style="display:flex; gap:10px; margin-top:16px;">
                <button class="btn" style="background:#f5f5f5; color:var(--text);" onclick="closeModal()">Close</button>
            </div>
        </div>`);
}
async function uploadCategoryCover(categoryId, title, fileInput) {
    const file = fileInput.files[0];
    if (!file) return;

    const preview = document.getElementById('catCoverPreview_' + categoryId);
    if (preview) preview.innerHTML = `<div style="color:#888; font-size:12px; padding:20px 0; text-align:center;">Uploading...</div>`;

    const formData = new FormData();
    formData.append('image', file);
    formData.append('categoryId', categoryId);
    formData.append('title', title);

    try {
        const res = await fetch(API_URL + '/uploads/category-cover', {
            method: 'POST',
            headers: { 'Authorization': 'Bearer ' + token },
            body: formData
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || 'Upload failed');

        if (preview) preview.innerHTML = `<img src="${data.coverImg}" style="width:100%; max-height:120px; object-fit:cover; border-radius:10px;" />`;
        await loadServices();
    } catch (err) {
        alert('Upload failed: ' + err.message);
    }
}

async function renderProfile(container) {
    if (!currentUser || !token) { container.innerHTML = `<div style="padding:20px;"><div class="card" style="text-align:center;padding:40px;color:var(--text-light);">Please log in to view your profile.</div></div>`; return; }
    container.innerHTML = `
        <div style="padding:20px;">
            <div class="card">
                <div class="card-title">👤 My Profile</div>
                <p style="font-size:13px;color:var(--text-light);margin-bottom:4px;"><strong>Name:</strong> ${currentUser.name}</p>
                <p style="font-size:13px;color:var(--text-light);margin-bottom:4px;"><strong>Email:</strong> ${currentUser.email}</p>
                <p style="font-size:13px;color:var(--text-light);margin-bottom:4px;"><strong>Phone:</strong> ${currentUser.phone || '—'}</p>
                <p style="font-size:13px;color:var(--text-light);margin-bottom:14px;"><strong>Role:</strong> ${currentUser.role}</p>
                <button class="btn" style="margin-bottom:10px;padding:12px;font-size:14px;" onclick="openEditProfile()">Edit Name / Email / Phone</button>
                <button class="btn" style="background:#f5f5f5;color:var(--text);box-shadow:none;margin-bottom:10px;padding:12px;font-size:14px;" onclick="openChangePassword()">Change Password</button>
                <button class="btn" style="background:var(--danger);padding:12px;font-size:14px;" onclick="logout()">Logout</button>
            </div>
        </div>`;
}
function openEditProfile() {
    containerModal(`
        <div style="text-align:center;padding:10px 0;">
            <div style="font-size:40px;margin-bottom:10px;">✏️</div>
            <h2 style="font-size:18px;font-weight:800;margin-bottom:16px;">Edit Profile</h2>
            <div class="input-group"><label>Name</label><input type="text" id="editName" value="${currentUser.name}"></div>
            <div class="input-group"><label>Email</label><input type="email" id="editEmail" value="${currentUser.email}"></div>
            <div class="input-group"><label>Phone (10 digits)</label><input type="tel" id="editPhone" value="${currentUser.phone || ''}" maxlength="10"></div>
            <div style="display:flex; gap:10px; margin-top:20px;">
                <button class="btn" style="background:#f5f5f5; color:var(--text);" onclick="closeModal()">Cancel</button>
                <button class="btn" onclick="saveProfile()">Save</button>
            </div>
        </div>`);
}
async function saveProfile() {
    const name = document.getElementById('editName').value.trim();
    const email = document.getElementById('editEmail').value.trim();
    const phone = document.getElementById('editPhone').value.trim();
    try {
        const res = await api('/auth/profile', { method: 'PUT', body: JSON.stringify({ name, email, phone }) });
        currentUser = { ...currentUser, ...res.user };
        localStorage.setItem('soneat_user', JSON.stringify(currentUser));
        closeModal(); alert('Profile updated'); navigate('profile');
    } catch (err) { alert(err.message); }
}
function openChangePassword() {
    containerModal(`
        <div style="text-align:center;padding:10px 0;">
            <div style="font-size:40px;margin-bottom:10px;">🔑</div>
            <h2 style="font-size:18px;font-weight:800;margin-bottom:16px;">Change Password</h2>
            <div class="input-group"><label>Current Password</label>${passFieldHTML('curPass', '')}</div>
            <div class="input-group"><label>New Password (min 8 chars, letters + symbols/numbers)</label>${passFieldHTML('newPass', '')}</div>
            <div style="display:flex; gap:10px; margin-top:20px;">
                <button class="btn" style="background:#f5f5f5; color:var(--text);" onclick="closeModal()">Cancel</button>
                <button class="btn" onclick="savePassword()">Change</button>
            </div>
        </div>`);
}
async function savePassword() {
    const currentPassword = document.getElementById('curPass').value;
    const newPassword = document.getElementById('newPass').value;
    if (!currentPassword || !newPassword) { alert('Fill both fields'); return; }
    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/[^A-Za-z]/.test(newPassword)) { alert('New password must be 8+ chars with letters and numbers/symbols.'); return; }
    try { await api('/auth/password', { method: 'PUT', body: JSON.stringify({ currentPassword, newPassword }) }); closeModal(); alert('Password changed successfully'); }
    catch (err) { alert(err.message); }
}
function logout() {
    clearSession(); currentRole = 'client'; document.body.classList.remove('admin-mode');
    document.getElementById('btnClient').classList.add('active');
    document.getElementById('btnAdmin').classList.remove('active');
    document.getElementById('nav-admin').classList.add('hidden');
    alert('You have been logged out.'); navigate('home');
}

async function renderAdmin(container) {
    if (!currentUser || currentUser.role === 'client') {
        container.innerHTML = `<div style="padding:20px;"><div class="card" style="text-align:center;padding:40px;color:var(--text-light);">Admin access required.</div></div>`;
        return;
    }
    const isPrimary = currentUser.role === 'primary_admin';
    container.innerHTML = `<div style="padding:20px;"><div class="card">Loading dashboard...</div></div>`;
    try {
        if (isPrimary) {
            const data = await api('/admin/dashboard');
            const allApts = await api('/bookings/all');
            let allLeaves = []; try { allLeaves = await api('/leave/'); } catch(e) {}
            let complaints = []; try { complaints = await api('/bookings/complaints'); } catch(e) {}
            container.innerHTML = `
                <div style="padding: 20px;">
                    <div class="stat-grid" style="grid-template-columns: 1fr 1fr 1fr; gap:12px;">
                        <div class="stat-box"><div class="stat-num">KSh ${data.totalRevenue}</div><div class="stat-label">Total Revenue</div></div>
                        <div class="stat-box"><div class="stat-num">KSh ${data.finesCollected}</div><div class="stat-label">Fines Collected</div></div>
                        <div class="stat-box"><div class="stat-num">${data.complaintsCount || 0}</div><div class="stat-label">Open Complaints</div></div>
                    </div>

                    <div class="card">
                        <div class="card-title">🛠️ Manage Services</div>
                        <div style="display:flex; gap:10px; flex-wrap:wrap;">
                            <button onclick="openAddServiceModal()" style="background:var(--primary);color:white;border:none;padding:10px 16px;border-radius:10px;font-size:13px;font-weight:700;cursor:pointer;">➕ Add Service</button>
                            <button onclick="openAlterServiceModal()" style="background:#f39c12;color:white;border:none;padding:10px 16px;border-radius:10px;font-size:13px;font-weight:700;cursor:pointer;">✏️ Alter Service</button>
                            <button onclick="openManageCategoryCovers()" style="background:#8e44ad;color:white;border:none;padding:10px 16px;border-radius:10px;font-size:13px;font-weight:700;cursor:pointer;">🖼️ Category Covers</button>
                        </div>
                    </div>

                    <div class="card">
                        <div class="card-title">👥 All Staff
                            <div style="margin-left:auto;display:flex;gap:8px;">
                                <button onclick="openAddEmployeeModal()" style="background:var(--primary);color:white;border:none;padding:6px 12px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;">+ Add Admin</button>
                                <button onclick="openAddPrimaryAdminModal()" style="background:#8e44ad;color:white;border:none;padding:6px 12px;border-radius:8px;font-size:12px;font-weight:700;cursor:pointer;">👑 + Primary Admin</button>
                            </div>
                        </div>
                        ${data.employees.map(e => `
                            <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 0;border-bottom:1px solid #eee;">
                                <div><div style="font-weight:700;font-size:14px;">${e.name} ${e.role === 'primary_admin' ? '👑' : ''}</div><div style="font-size:12px;color:var(--text-light);">${e.email}</div></div>
                                <div style="display:flex;align-items:center;gap:8px;">
                                    <div style="font-size:11px;font-weight:700;color:${e.fired ? 'var(--danger)' : (e.available ? 'var(--success)' : 'var(--text-light)')};">${e.fired ? 'FIRED' : (e.available ? 'Available' : 'On Leave')}</div>
                                    ${e.role !== 'primary_admin' && !e.fired ? `<button onclick="fireEmployee('${e._id}','${e.name}')" style="background:#ffeaea;color:var(--danger);border:none;padding:5px 8px;border-radius:6px;font-size:11px;font-weight:700;cursor:pointer;">Fire</button>` : ''}
                                </div>
                            </div>
                        `).join('')}
                    </div>

                    <div class="card">
                        <div class="card-title">🚨 Complaints (Bad Reviews)</div>
                        ${complaints.length === 0 ? '<p style="font-size:13px;color:var(--text-light);">No complaints.</p>' : complaints.map(c => `
                            <div style="padding:10px 0;border-bottom:1px solid #eee;">
                                <div style="font-weight:700;font-size:13px;">${c.client?.name || 'Client'} → ${c.employee?.name || 'Employee'} — ${c.service}</div>
                                <div style="font-size:11px;color:var(--danger);margin:4px 0;">"${c.clientReview?.comment || ''}"</div>
                                <div style="font-size:11px;color:var(--text-light);">${c.date} at ${c.time} • ${c.complaintResolved ? 'Resolved' : 'Open'}</div>
                                ${!c.complaintResolved ? `<button onclick="resolveComplaint('${c._id}')" style="background:#e8f8f0;color:#1a7a4a;border:none;padding:5px 8px;border-radius:6px;font-size:11px;cursor:pointer;margin-top:6px;">Mark Resolved</button>` : ''}
                            </div>
                        `).join('')}
                    </div>

                    <div class="card">
                        <div class="card-title">🏖️ Leave Requests</div>
                        ${allLeaves.length === 0 ? '<p style="font-size:13px;color:var(--text-light);">No leave requests.</p>' : allLeaves.map(l => `
                            <div style="padding:10px 0;border-bottom:1px solid #eee;display:flex;justify-content:space-between;align-items:center;">
                                <div><div style="font-weight:700;font-size:13px;">${l.employee?.name || 'Employee'}</div><div style="font-size:11px;color:var(--text-light);">${new Date(l.startDate).toLocaleDateString()} → ${new Date(l.endDate).toLocaleDateString()} • ${l.status}</div></div>
                                ${l.status === 'Pending' ? `<div style="display:flex;gap:5px;"><button onclick="decideLeave('${l._id}', true)" style="background:#e8f8f0;color:#1a7a4a;border:none;padding:5px 8px;border-radius:6px;font-size:11px;cursor:pointer;">Approve</button><button onclick="decideLeave('${l._id}', false)" style="background:#ffeaea;color:var(--danger);border:none;padding:5px 8px;border-radius:6px;font-size:11px;cursor:pointer;">Reject</button></div>` : ''}
                            </div>
                        `).join('')}
                    </div>

                    <div class="card">
                        <div class="card-title">📋 All Bookings (Company)</div>
                        ${allApts.length === 0 ? '<p style="font-size:13px;color:var(--text-light);">No bookings yet.</p>' : allApts.map(a => {
                            const wa = whatsappLink(a.client?.phone, a.client?.name, a.service, a.date, a.time);
                            return `
                            <div style="padding:12px;border-bottom:1px solid #eee;">
                                <div style="display:flex;justify-content:space-between;align-items:flex-start;">
                                    <div style="flex:1;">
                                        <div style="font-weight:700;font-size:14px;${a.status === 'Cancelled' ? 'text-decoration:line-through;color:#888;' : ''}">${a.client?.name || 'Client'} — ${a.service}</div>
                                        <div style="font-size:12px;color:var(--text-light);">${a.date} • ${a.time} • Provider: ${a.employee?.name || 'Unassigned'} • ${a.status}</div>
                                        <div style="font-size:11px;color:var(--text-light);">Payment: ${a.paymentStatus}${a.paymentMethod ? ' (' + a.paymentMethod + ')' : ''} | Client✓: ${a.clientCompleted} | Emp✓: ${a.employeeCompleted}${a.fine ? ' | Fine: KSh ' + a.fine : ''}${a.fineWaived ? ' (Waived)' : ''}</div>
                                        ${a.client?.phone ? `<div style="font-size:11px;color:var(--text-light);">📞 ${a.client.phone}</div>` : ''}
                                    </div>
                                    <div style="display:flex;flex-direction:column;gap:5px;min-width:110px;">
                                        ${wa ? `<a href="${wa}" target="_blank" rel="noopener" style="background:#25D366;color:white;text-decoration:none;border:none;padding:6px 10px;border-radius:8px;font-size:11px;font-weight:700;text-align:center;">💬 WhatsApp</a>` : ''}
                                        ${a.status === 'RescheduleRequested' ? `<button onclick="approveReschedule('${a._id}', true)" style="background:#e8f8f0;color:#1a7a4a;border:none;padding:5px 8px;border-radius:6px;font-size:11px;font-weight:700;cursor:pointer;">✓ Approve</button><button onclick="approveReschedule('${a._id}', false)" style="background:#ffeaea;color:var(--danger);border:none;padding:5px 8px;border-radius:6px;font-size:11px;font-weight:700;cursor:pointer;">✕ Reject</button>` : ''}
                                        ${a.status === 'Confirmed' && a.paymentMethod === 'cash' && a.paymentStatus === 'unpaid' ? `<button onclick="confirmCashReceived('${a._id}')" style="background:#fff3cd;color:#856404;border:none;padding:5px 8px;border-radius:6px;font-size:11px;cursor:pointer;">Confirm Cash Received</button>` : ''}
                                        ${a.status === 'Confirmed' ? `<button onclick="cancelBooking('${a._id}')" style="background:#ffeaea; color:var(--danger); border:none; padding:5px 8px; border-radius:6px; cursor:pointer; font-weight:700; font-size:11px;">✕ Cancel</button>` : ''}
                                    </div>
                                </div>
                            </div>`;
                        }).join('')}
                    </div>
                </div>`;
        } else {
            const empData = await api('/admin/employee-dashboard');
            container.innerHTML = `
                <div style="padding: 20px;">
                    <div class="stat-grid" style="grid-template-columns: 1fr 1fr; gap:12px;">
                        <div class="stat-box"><div class="stat-num">${empData.myPending}</div><div class="stat-label">My Pending</div></div>
                        <div class="stat-box"><div class="stat-num">${empData.myCompleted}</div><div class="stat-label">My Completed</div></div>
                    </div>
                    <div class="card">
                        <div class="card-title">🕒 My Shift</div>
                        <div style="display:flex; gap:10px; margin-bottom:10px;">
                            <button class="btn" style="padding:10px;font-size:13px;" onclick="doCheckIn()">✅ Check In</button>
                            <button class="btn" style="background:#f5f5f5;color:var(--text);box-shadow:none;padding:10px;font-size:13px;" onclick="doCheckOut()">Check Out</button>
                        </div>
                        <button class="btn" style="background:#eef;color:#333;box-shadow:none;padding:10px;font-size:13px;" onclick="openLeaveRequest()">🏖️ Request Leave</button>
                    </div>
                    <div class="card">
                        <div class="card-title">📋 My Assigned Bookings</div>
                        ${empData.myAppointments.length === 0 ? '<p style="font-size:13px;color:var(--text-light);">No bookings assigned to you yet.</p>' : empData.myAppointments.map(a => {
                            const wa = whatsappLink(a.client?.phone, a.client?.name, a.service, a.date, a.time);
                            return `
                            <div style="padding:12px;border-bottom:1px solid #eee;">
                                <div style="display:flex;justify-content:space-between;align-items:flex-start;">
                                    <div style="flex:1;">
                                        <div style="font-weight:700;font-size:14px;${a.status === 'Cancelled' ? 'text-decoration:line-through;color:#888;' : ''}">${a.client?.name || 'Client'} — ${a.service}</div>
                                        <div style="font-size:12px;color:var(--text-light);">${a.date} • ${a.time} • ${a.status}</div>
                                        <div style="font-size:11px;color:var(--text-light);">Payment: ${a.paymentStatus}${a.paymentMethod ? ' (' + a.paymentMethod + ')' : ''} | Client✓: ${a.clientCompleted} | Emp✓: ${a.employeeCompleted}</div>
                                        ${a.client?.phone ? `<div style="font-size:11px;color:var(--text-light);">📞 ${a.client.phone}</div>` : ''}
                                    </div>
                                    <div style="display:flex;flex-direction:column;gap:5px;min-width:110px;">
                                        ${wa ? `<a href="${wa}" target="_blank" rel="noopener" style="background:#25D366;color:white;text-decoration:none;border:none;padding:6px 10px;border-radius:8px;font-size:11px;font-weight:700;text-align:center;">💬 WhatsApp</a>` : ''}
                                        ${a.paymentMethod === 'cash' && a.paymentStatus === 'unpaid' ? `<button onclick="confirmCashReceived('${a._id}')" style="background:#fff3cd;color:#856404;border:none;padding:5px 8px;border-radius:6px;font-size:11px;cursor:pointer;">Confirm Cash</button>` : ''}
                                        ${a.status === 'Confirmed' && !a.employeeCompleted ? `<button onclick="markEmployeeComplete('${a._id}')" style="background:#e8f8f0;color:#1a7a4a;border:none;padding:5px 8px;border-radius:6px;font-size:11px;font-weight:700;cursor:pointer;">✓ Emp Complete</button>` : ''}
                                        ${a.status === 'Confirmed' ? `<button onclick="cancelBooking('${a._id}')" style="background:#ffeaea; color:var(--danger); border:none; padding:5px 8px; border-radius:6px; cursor:pointer; font-weight:700; font-size:11px;">✕ Cancel</button>` : ''}
                                    </div>
                                </div>
                            </div>`;
                        }).join('')}
                    </div>
                </div>`;
        }
    } catch (err) {
        container.innerHTML = `<div style="padding:20px;"><div class="card" style="color:var(--danger);">${err.message}</div></div>`;
    }
}

async function resolveComplaint(id) {
    try { await api('/bookings/' + id + '/complaint-resolve', { method: 'PUT' }); renderAdmin(document.getElementById('appContent')); }
    catch (err) { alert(err.message); }
}
async function doCheckIn() {
    try { await api('/attendance/checkin', { method: 'POST' }); alert('Checked in for today!'); }
    catch (err) { alert(err.message); }
}
async function doCheckOut() {
    try { await api('/attendance/checkout', { method: 'POST' }); alert('Checked out!'); }
    catch (err) { alert(err.message); }
}
async function waiveFine(id) {
    try { await api('/bookings/' + id + '/waive-fine', { method: 'PUT' }); renderAdmin(document.getElementById('appContent')); }
    catch (err) { alert(err.message); }
}

(function handleOAuthRedirect() {
    const url = new URL(window.location.href);
    const oauth = url.searchParams.get('oauth');
    const err = url.searchParams.get('oauth_error');
    if (oauth) {
        try {
            const user = JSON.parse(decodeURIComponent(oauth));
            saveSession(user);
            window.history.replaceState({}, document.title, '/');
            if (user.role === 'client') switchRole('client');
            else switchRole('admin');
            return;
        } catch (e) {}
    }
    if (err) { alert('Google login failed: ' + err); window.history.replaceState({}, document.title, '/'); }
})();

loadSession();
(async function init() {
    await applySiteSettings();
    await loadServices();
    navigate('home');
})();