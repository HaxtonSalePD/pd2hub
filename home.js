// --- HOME PAGE: LIVE ROOMS ---
// The giveaway and market rooms on the floor plan show what is happening right now.
// Uses apiRequest from main.js.

const ROOM_WAIT_MS = 3500;

// Shows a "waking up" line if the free server has not answered yet
async function fillRoom(id, request, render) {
    const line = document.getElementById(id);
    const slow = setTimeout(() => {
        line.textContent = 'Waking the server. This can take up to a minute.';
    }, ROOM_WAIT_MS);
    try {
        const data = await request;
        clearTimeout(slow);
        render(line, data);
    } catch {
        clearTimeout(slow);
        line.textContent = 'Could not reach the server. Try again in a minute.';
    }
}

function renderGiveawayRoom(line, data) {
    if (data.active === false) {
        line.textContent = 'No round running right now. The next one will show up here.';
        return;
    }
    const parts = [data.prizeName];
    if (data.totalEntries > 0) parts.push(`${data.totalEntries} entered`);
    const left = data.endsAt ? new Date(data.endsAt).getTime() - Date.now() : null;
    if (left !== null) {
        const days = Math.floor(left / 86400000);
        const hours = Math.floor(left / 3600000);
        parts.push(left <= 0 ? 'round ended'
            : days > 0 ? `${days} day${days === 1 ? '' : 's'} left`
            : hours > 0 ? `${hours} hour${hours === 1 ? '' : 's'} left`
            : 'ends within the hour');
    }
    line.textContent = parts.join(', ');
    line.classList.add('live');
}

function renderMarketRoom(line, listings) {
    if (listings.length === 0) {
        line.textContent = 'Nothing listed right now. Put the first skin on the table.';
        return;
    }
    line.textContent = listings.length >= 100
        ? '100+ skins up for trade'
        : `${listings.length} skin${listings.length === 1 ? '' : 's'} up for trade`;
    line.classList.add('live');

    const pictures = listings
        .map(l => l.imageUrl)
        .filter(url => typeof url === 'string' && url.startsWith('https://community.cloudflare.steamstatic.com/economy/image/'))
        .slice(0, 6);
    if (pictures.length === 0) return;
    const thumbs = document.getElementById('roomThumbs');
    thumbs.replaceChildren(...pictures.map(url => {
        const img = document.createElement('img');
        img.src = url;
        img.alt = '';
        return img;
    }));
    thumbs.hidden = false;
    thumbs.parentElement.querySelector('.drawing').setAttribute('hidden', '');
}

document.addEventListener('DOMContentLoaded', () => {
    fillRoom('roomGiveaway', apiRequest('/api/giveaway'), renderGiveawayRoom);
    fillRoom('roomMarket', apiRequest('/api/listings?sort=newest'), renderMarketRoom);
});
