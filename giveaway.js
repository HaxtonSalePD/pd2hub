// --- GIVEAWAY PAGE: THE VAULT ---
// Uses getSavedUser and loadGiveawayInfo from main.js, which fills in the texts and tells
// this file what it found through the 'giveawayinfo' and 'giveawayentered' events.
//   Round running   the door swings open and shows the prizes, with a live countdown
//   No round        the door is shut; turning the wheel says so
//   Signed out      a sign-in button takes the place of the entry form

const STEAM_IMAGE = 'https://community.cloudflare.steamstatic.com/economy/image/';
let vaultRunning = false;  // is there a round to enter right now?
let vaultSeen = false;     // the door opens by itself only once per visit
let clockTimer = null;

function setVaultOpen(open) {
    const door = document.getElementById('vaultDoor');
    door.classList.toggle('open', open);
    door.setAttribute('aria-label', open ? 'Close the vault' : vaultRunning ? 'Open the vault' : 'Turn the vault wheel');
}

// Up to three prizes on show behind the door
function fillVault(data) {
    const prizes = Array.isArray(data.prizes) ? data.prizes : [{ image: data.prizeImage, color: data.prizeColor }];
    const pictures = prizes.filter(p => typeof p.image === 'string' && p.image.startsWith(STEAM_IMAGE)).slice(0, 3);
    const inside = document.getElementById('vaultInside');
    inside.dataset.count = pictures.length;
    inside.replaceChildren(...pictures.map(p => {
        const img = document.createElement('img');
        img.src = p.image;
        img.alt = '';
        return img;
    }));
    if (pictures.length === 0) inside.textContent = '?'; // a prize without a picture
}

function startClock(endsAt) {
    const clock = document.getElementById('clock');
    const end = endsAt ? new Date(endsAt).getTime() : 0;
    clearInterval(clockTimer);
    const draw = () => {
        const left = Math.floor((end - Date.now()) / 1000);
        if (left < 0) return false;
        const parts = { clockDays: Math.floor(left / 86400), clockHours: Math.floor(left / 3600) % 24, clockMinutes: Math.floor(left / 60) % 60, clockSeconds: left % 60 };
        for (const [id, value] of Object.entries(parts)) document.getElementById(id).textContent = String(value).padStart(2, '0');
        return true;
    };
    const ticking = draw();
    clock.hidden = !ticking;
    // The line of text stays for screen readers, which should not hear every second
    document.getElementById('giveawayEnds').classList.toggle('sr-only', ticking);
    if (!ticking) return;
    clockTimer = setInterval(() => {
        if (draw()) return;
        clearInterval(clockTimer);
        loadGiveawayInfo(); // the round just ended: show that
    }, 1000);
}

function showEntryArea(data) {
    const user = getSavedUser();
    const ended = !!data?.endsAt && new Date(data.endsAt) <= new Date();
    const login = document.getElementById('giveawayLogin');
    const text = document.getElementById('giveawayLoginText');
    login.hidden = !!user || ended;
    text.textContent = data && !vaultRunning
        ? 'Sign in now, and you’re ready the moment the next round starts.'
        : 'Sign in with Steam and you can enter right away. It’s free.';
    document.getElementById('giveawayReady').hidden = !(user && data && !vaultRunning && !ended);
    const form = document.getElementById('giveawayForm');
    if (form.dataset.closed !== '1') form.hidden = !user || ended;
}

function stampEntered() {
    document.getElementById('vaultStamp').hidden = false;
}

document.addEventListener('giveawayinfo', e => {
    const data = e.detail; // null when the server could not be reached
    vaultRunning = !!data && data.active !== false && !(data.endsAt && new Date(data.endsAt) <= new Date());
    if (vaultRunning) fillVault(data);
    startClock(vaultRunning ? data.endsAt : null);
    document.getElementById('loot').hidden = !(data?.active !== false && data?.prizes?.length > 1);
    showEntryArea(data);
    if (!vaultRunning) setVaultOpen(false);
    else if (!vaultSeen) {
        vaultSeen = true;
        setTimeout(() => { if (vaultRunning) setVaultOpen(true); }, 500);
    }
    setVaultOpen(document.getElementById('vaultDoor').classList.contains('open')); // refresh the label
});
document.addEventListener('giveawayentered', stampEntered);

document.addEventListener('DOMContentLoaded', () => {
    const door = document.getElementById('vaultDoor');
    const says = document.getElementById('vaultSays');
    showEntryArea(null);
    door.addEventListener('click', () => {
        if (vaultRunning) {
            setVaultOpen(!door.classList.contains('open'));
            return;
        }
        // Restart the wheel even if it is still turning
        door.classList.remove('locked');
        void door.offsetWidth;
        door.classList.add('locked');
        says.textContent = 'Locked tight. The next round opens it.';
    });
});
