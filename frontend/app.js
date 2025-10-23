// Global API base URL
const API_URL = 'http://localhost:3000/api';

// --- Initial Page Load ---
document.addEventListener('DOMContentLoaded', () => {
    const user = getLoggedInUser();
    const currentPath = window.location.pathname;
    const isLoginPage = currentPath.includes('login.html') || currentPath === '/' || currentPath.endsWith('/');

    if (user) {
        // User is logged in
        if (isLoginPage) {
            window.location.href = 'directory.html';
        } else {
            renderHeader(user);
            dispatchPageLoad();
        }
    } else {
        // User is NOT logged in
        if (!isLoginPage) {
            window.location.href = 'login.html';
        } else {
            const loginForm = document.getElementById('login-form');
            if (loginForm) {
                loginForm.addEventListener('submit', handleLogin);
            }
        }
    }
});

// --- Page Router ---
function dispatchPageLoad() {
    const path = window.location.pathname;
    
    if (path.includes('directory.html')) {
        loadDirectoryPage();
    } else if (path.includes('profile.html')) {
        loadProfilePage();
    }
}

// --- Render Navigation Header ---
function renderHeader(user) {
    const header = document.getElementById('main-header');
    if (header) {
        header.innerHTML = `
            <div class="nav-container">
                <a href="directory.html" class="nav-logo">🎓 CU-Connect</a>
                <div class="nav-links">
                    <a href="directory.html">Directory</a>
                    <a href="profile.html?id=${user.ALUMNI_ID}">My Profile</a>
                    <a href="#" id="logout-btn">Logout</a>
                </div>
            </div>
        `;
        document.getElementById('logout-btn').addEventListener('click', handleLogout);
    }
}

// --- Authentication ---
async function handleLogin(e) {
    e.preventDefault();
    const email = document.getElementById('email').value;
    const password = document.getElementById('password').value;
    const errorMsg = document.getElementById('error-message');
    
    try {
        const response = await fetch(`${API_URL}/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });
        
        const data = await response.json();
        
        if (response.ok && data.success) {
            localStorage.setItem('cu_alumni_user', JSON.stringify(data.user));
            window.location.href = 'directory.html';
        } else {
            errorMsg.textContent = data.message || 'Invalid credentials';
            errorMsg.classList.add('show');
        }
    } catch (err) {
        errorMsg.textContent = 'Cannot connect to server. Is Node.js running on port 3000?';
        errorMsg.classList.add('show');
    }
}

function handleLogout() {
    localStorage.removeItem('cu_alumni_user');
    window.location.href = 'login.html';
}

function getLoggedInUser() {
    const user = localStorage.getItem('cu_alumni_user');
    return user ? JSON.parse(user) : null;
}

// --- Directory Page ---
function loadDirectoryPage() {
    const user = getLoggedInUser();
    const grid = document.getElementById('directory-grid');
    const searchBtn = document.getElementById('search-btn');
    const searchInput = document.getElementById('search-input');

    const fetchAndRenderAlumni = async (searchTerm = '') => {
        try {
            const response = await fetch(
                `${API_URL}/directory?currentUserId=${user.ALUMNI_ID}&search=${encodeURIComponent(searchTerm)}`
            );
            const alumniList = await response.json();
            
            grid.innerHTML = '';
            
            if (alumniList.length === 0) {
                grid.innerHTML = '<p style="grid-column: 1/-1;">No alumni found. Try a different search.</p>';
                return;
            }

            alumniList.forEach(alumni => {
                const initials = (alumni.FIRST_NAME[0] + alumni.LAST_NAME[0]).toUpperCase();
                const card = document.createElement('div');
                card.className = 'card alumni-card';
                card.style.cursor = 'pointer';
                card.onclick = () => {
                    window.location.href = `profile.html?id=${alumni.ALUMNI_ID}`;
                };
                
                card.innerHTML = `
                    <div class="avatar">${initials}</div>
                    <div class="info">
                        <h3><a href="profile.html?id=${alumni.ALUMNI_ID}" style="color: var(--text-color);">${alumni.FIRST_NAME} ${alumni.LAST_NAME}</a></h3>
                        <p>${alumni.HEADLINE || 'CU Alumni'}</p>
                    </div>
                `;
                grid.appendChild(card);
            });
        } catch (err) {
            console.error('Error loading alumni:', err);
            grid.innerHTML = '<p style="grid-column: 1/-1; color: red;">Error loading alumni.</p>';
        }
    };
    
    // Event listeners
    searchBtn.addEventListener('click', () => {
        fetchAndRenderAlumni(searchInput.value);
    });
    
    searchInput.addEventListener('keyup', (e) => {
        if (e.key === 'Enter') {
            fetchAndRenderAlumni(searchInput.value);
        }
    });

    // Initial load - show all alumni
    fetchAndRenderAlumni();
}

// Global function for inline search
window.handleSearch = function(event) {
    if (event.key === 'Enter') {
        const searchInput = document.getElementById('search-input');
        document.getElementById('search-btn').click();
    }
};

// --- Profile Page ---
async function loadProfilePage() {
    const user = getLoggedInUser();
    const params = new URLSearchParams(window.location.search);
    const profileId = params.get('id');

    if (!profileId) {
        window.location.href = 'directory.html';
        return;
    }

    try {
        // Fetch profile data
        const response = await fetch(
            `${API_URL}/profile/${profileId}?currentUserId=${user.ALUMNI_ID}`
        );
        
        if (!response.ok) {
            document.querySelector('.container').innerHTML = '<h2>Profile not found</h2>';
            return;
        }
        
        const data = await response.json();

        // Fetch mutual connections
        const mutualResponse = await fetch(
            `${API_URL}/mutual?user1=${user.ALUMNI_ID}&user2=${profileId}`
        );
        const mutualData = await mutualResponse.json();
        
        // Render everything
        renderProfileHeader(data.profile, data.connectionStatus, user.ALUMNI_ID);
        renderExperience(data.experience);
        renderMutuals(mutualData);

    } catch (err) {
        console.error('Error loading profile:', err);
        document.querySelector('.container').innerHTML = '<h2>Error loading profile</h2>';
    }
}

function renderProfileHeader(profile, status, currentUserId) {
    const initials = (profile.FIRST_NAME[0] + profile.LAST_NAME[0]).toUpperCase();
    
    document.getElementById('profile-avatar').textContent = initials;
    document.getElementById('profile-name').textContent = `${profile.FIRST_NAME} ${profile.LAST_NAME}`;
    document.getElementById('profile-headline').textContent = profile.HEADLINE || 'CU Alumni';
    document.getElementById('profile-location').textContent = `📍 ${profile.LOCATION || 'India'}`;
    
    const actionsContainer = document.getElementById('profile-actions-container');
    let buttonHtml = '';
    
    switch (status) {
        case 'accepted':
            buttonHtml = '<button class="btn btn-secondary">💬 Message</button>';
            break;
        case 'pending_you_sent':
            buttonHtml = '<button class="btn btn-disabled" disabled>⏳ Request Pending</button>';
            break;
        case 'pending_they_sent':
            buttonHtml = `<button class="btn btn-primary" id="accept-btn" data-requester-id="${profile.ALUMNI_ID}">✓ Accept Request</button>`;
            break;
        case 'none':
            buttonHtml = `<button class="btn btn-primary" id="connect-btn" data-receiver-id="${profile.ALUMNI_ID}">+ Connect</button>`;
            break;
    }
    
    actionsContainer.innerHTML = buttonHtml;
    
    const connectBtn = document.getElementById('connect-btn');
    if (connectBtn) {
        connectBtn.addEventListener('click', () => handleConnect(currentUserId, profile.ALUMNI_ID));
    }
    
    const acceptBtn = document.getElementById('accept-btn');
    if (acceptBtn) {
        acceptBtn.addEventListener('click', () => handleAccept(profile.ALUMNI_ID, currentUserId));
    }
}

function renderExperience(experience) {
    const list = document.getElementById('experience-list');
    list.innerHTML = '';
    
    if (!experience || experience.length === 0) {
        list.innerHTML = '<p>No work experience listed.</p>';
        return;
    }
    
    experience.forEach(exp => {
        list.innerHTML += `
            <div class="experience-item">
                <h3>${exp.JOB_TITLE}</h3>
                <p><strong>${exp.COMPANY_NAME}</strong></p>
                <p style="font-size: 0.9rem; color: var(--text-secondary);">
                    📅 ${exp.START_DATE_FORMATTED} - ${exp.END_DATE_FORMATTED}
                </p>
            </div>
        `;
    });
}

function renderMutuals(mutuals) {
    const countEl = document.getElementById('mutual-count');
    if (!mutuals || mutuals.length === 0) {
        countEl.textContent = 'No mutual connections';
    } else {
        countEl.innerHTML = `
            <strong>${mutuals.length}</strong> mutual connection${mutuals.length > 1 ? 's' : ''}
        `;
    }
}

// --- Connection Actions ---
async function handleConnect(requesterId, receiverId) {
    try {
        const res = await fetch(`${API_URL}/connect`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ requesterId, receiverId })
        });
        const data = await res.json();
        if (data.success) {
            document.getElementById('profile-actions-container').innerHTML = 
                '<button class="btn btn-disabled" disabled>⏳ Request Pending</button>';
        }
    } catch (err) {
        console.error('Error:', err);
        alert('Failed to send connection request');
    }
}

async function handleAccept(requesterId, receiverId) {
    try {
        const res = await fetch(`${API_URL}/accept`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ requesterId, receiverId })
        });
        const data = await res.json();
        if (data.success) {
            document.getElementById('profile-actions-container').innerHTML = 
                '<button class="btn btn-secondary">💬 Message</button>';
        }
    } catch (err) {
        console.error('Error:', err);
        alert('Failed to accept request');
    }
}
