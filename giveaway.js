// --- GIVEAWAY PAGE: THE VAULT ---
// Uses getSavedUser, fillVault and loadGiveawayInfo from main.js, which fills in the texts and tells
// this file what it found through the 'giveawayinfo' and 'giveawayentered' events.
//   Round running   the door swings open and shows the prizes, with a live countdown
//   No round        the door is shut; turning the wheel says so
//   Signed out      a sign-in button takes the place of the entry form

let vaultRunning = false;  // is there a round to enter right now?
let vaultKnown = false;    // did the server say so yet?
let vaultSeen = false;     // the door opens by itself only once per visit
let clockTimer = null;
const LAST_HOUR = 3600;    // seconds
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

function setVaultOpen(open) {
    const door = document.getElementById('vaultDoor');
    door.classList.toggle('open', open);
    door.setAttribute('aria-label', open ? 'Close the vault' : vaultRunning ? 'Open the vault' : 'Turn the vault wheel');
}

// --- THE COUNTDOWN ---
// Every digit is a small split board: the upper half with the old number falls down, and the lower
// half with the new one lands on it.
function newDigit() {
    const digit = document.createElement('span');
    digit.className = 'flip';
    for (const part of ['flip-top', 'flip-bottom', 'flip-top flip-falling', 'flip-bottom flip-landing']) {
        const half = document.createElement('span');
        half.className = part;
        half.append(document.createElement('span'));
        digit.append(half);
    }
    return digit;
}

function setDigit(digit, value) {
    const old = digit.dataset.value;
    if (old === value) return;
    digit.dataset.value = value;
    const [top, bottom, falling, landing] = [...digit.children].map(half => half.firstElementChild);
    const settle = () => { for (const half of [top, bottom, falling, landing]) half.textContent = digit.dataset.value; };
    if (old === undefined || document.hidden || reducedMotion.matches) {
        settle();
        return;
    }
    top.textContent = landing.textContent = value;
    bottom.textContent = falling.textContent = old;
    falling.parentElement.animate([{ transform: 'rotateX(0deg)' }, { transform: 'rotateX(-90deg)' }], { duration: 170, easing: 'ease-in', fill: 'both' });
    landing.parentElement.animate([{ transform: 'rotateX(90deg)' }, { transform: 'rotateX(0deg)' }], { duration: 230, delay: 170, easing: 'cubic-bezier(0.3, 1.4, 0.6, 1)', fill: 'both' })
        .finished.then(settle, () => {});
}

function setNumber(id, number) {
    const box = document.getElementById(id);
    const text = String(number).padStart(2, '0');
    while (box.children.length < text.length) box.prepend(newDigit());
    while (box.children.length > text.length) box.firstElementChild.remove();
    [...text].forEach((value, i) => setDigit(box.children[i], value));
}

// In the last hour, the room turns red and only the minutes and seconds are left
function showLastHour(on) {
    document.getElementById('giveawayArea').classList.toggle('last-hour-on', on);
    document.getElementById('lastHour').hidden = !on;
}

function startClock(endsAt) {
    const clock = document.getElementById('clock');
    const end = endsAt ? new Date(endsAt).getTime() : 0;
    clearInterval(clockTimer);
    const draw = () => {
        const left = Math.floor((end - Date.now()) / 1000);
        if (left < 0) return false;
        const parts = { clockDays: Math.floor(left / 86400), clockHours: Math.floor(left / 3600) % 24, clockMinutes: Math.floor(left / 60) % 60, clockSeconds: left % 60 };
        for (const [id, value] of Object.entries(parts)) setNumber(id, value);
        showLastHour(left < LAST_HOUR);
        return true;
    };
    const ticking = draw();
    clock.hidden = !ticking;
    // The line of text stays for screen readers, which should not hear every second
    document.getElementById('giveawayEnds').classList.toggle('sr-only', ticking);
    if (!ticking) {
        showLastHour(false);
        return;
    }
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
        : data ? 'Sign in with Steam and you can enter right away. It’s free.'
        : 'Sign in with Steam to enter giveaways. It’s free.';
    document.getElementById('giveawayReady').hidden = !(user && data && !vaultRunning && !ended);
    document.getElementById('giveawayMeanwhile').hidden = !data || vaultRunning;
    const form = document.getElementById('giveawayForm');
    if (form.dataset.closed !== '1') form.hidden = !user || !data || ended;
}

function stampEntered() {
    document.getElementById('vaultStamp').hidden = false;
}

document.addEventListener('giveawayinfo', e => {
    const data = e.detail; // null when the server could not be reached
    vaultKnown = !!data;
    document.getElementById('vaultSays').textContent = '';
    vaultRunning = !!data && data.active !== false && !(data.endsAt && new Date(data.endsAt) <= new Date());
    if (vaultRunning) fillVault(document.getElementById('vaultInside'), data);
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

// The red light stops pulsing while nobody looks at the page
document.addEventListener('visibilitychange', () => document.documentElement.classList.toggle('page-hidden', document.hidden));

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
        says.textContent = vaultKnown ? 'Locked tight. The next round opens it.' : 'Still checking the vault…';
    });
});
