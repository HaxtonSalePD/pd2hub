// --- THE SIGNED-IN PLAYER'S SKINS WITH THEIR STEAM PRICES ---
// Shared by worth.html and offer.html. Steam only answers a few price questions a minute, so the server
// asks slowly, and this asks the server again until every skin has its answer.
// Uses apiRequest, keepTrying, failText, SERVER_WAKING, SERVER_SLOW_MS and SERVER_AWAY from main.js.

const INVENTORY_POLL_MS = 6000;
const INVENTORY_PAUSE_MS = 60 * 1000; // after an answer that didn't come, once there is something on the page
const INVENTORY_PAUSES = 15;

// onSkins({ items, pending, truncated, steamPaused, waiting, stopped }) runs with every answer, and again
// when one didn't come (`waiting`: it tries again in a minute; `stopped`: it has given up); onStatus(text) says what is
// going on until the first one; onProblem(text) when there won't be one, such as for a private inventory
async function watchInventory({ onSkins, onStatus, onProblem }) {
    let first = true;
    let last = null;
    let pauses = 0;
    onStatus('Loading your Steam inventory…');
    const slow = setTimeout(() => { if (first) onStatus(SERVER_WAKING); }, SERVER_SLOW_MS);
    const load = () => apiRequest('/api/inventory/worth').finally(() => clearTimeout(slow)).catch(err => {
        // The server did answer, and says what is wrong with the inventory: asking again won't help
        if (err.status >= 500 && err.message !== SERVER_AWAY && !/^Server error/.test(err.message)) err.status = 400;
        throw err;
    });
    for (;;) {
        const data = await keepTrying(load, (err, again) => {
            if (!first) return; // what is on the page is still right, only not complete
            if (again) onStatus(failText(err, again));
            else onProblem(err.message);
        });
        if (!data) {
            if (first) return;
            const stopped = ++pauses > INVENTORY_PAUSES;
            onSkins({ ...last, waiting: !stopped, stopped });
            if (stopped) return;
            await new Promise(resolve => setTimeout(resolve, INVENTORY_PAUSE_MS));
            continue;
        }
        first = false;
        const pending = data.items.filter(skin => skin.pending).length;
        last = { ...data, pending };
        onSkins(last);
        if (pending === 0) return;
        do await new Promise(resolve => setTimeout(resolve, INVENTORY_POLL_MS)); while (document.hidden);
    }
}

// "KSP | Machine Goat" -> what tells it apart, and the weapon; some items have no weapon
function nameParts(name) {
    const at = name.indexOf(' | ');
    return at < 0 ? { title: name, weapon: '' } : { title: name.slice(at + 3), weapon: name.slice(0, at) };
}

function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

// The picture, the name and the lines below it, in the skin's own colour
function skinTile(skin, lines) {
    const tile = make('div', 'skin-tile');
    if (/^#[0-9a-f]{6}$/i.test(skin.color || '')) tile.style.setProperty('--rarity-color', skin.color);
    const picture = skinImage(skin.image, skin.imageLarge, '256x128');
    if (picture) tile.append(picture);
    const { title, weapon } = nameParts(skin.name);
    tile.append(make('strong', null, title), ...[[weapon, skin.condition, skin.statBoost ? 'Stat Boost' : null].filter(Boolean).join(', '), ...lines]
        .filter(Boolean).map(line => make('span', null, line)));
    return tile;
}

// How far the price check is, or null once every skin has its answer
function checkText({ items, pending, steamPaused, waiting, stopped }) {
    if (pending === 0) return null;
    const left = `${pending.toLocaleString('en-US')} of ${items.length.toLocaleString('en-US')} skins left`;
    return stopped ? `Some Steam prices could not be looked up (${left}). Reload the page later to go on.`
        : waiting || steamPaused ? `Steam is refusing questions for the moment. The site keeps trying; ${left}.`
        : `Checking Steam prices, about one every 3 seconds; ${left}.`;
}

// A private or unreadable inventory: the reason, and where to change it
function showInventoryProblem(box, text) {
    box.replaceChildren(text, ' ');
    if (!/set to public/.test(text)) return;
    const settings = make('a', null, 'Open your Steam privacy settings');
    settings.href = 'https://steamcommunity.com/my/edit/settings';
    settings.target = '_blank';
    settings.rel = 'noopener noreferrer';
    box.append(settings);
}
