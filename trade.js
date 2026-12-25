// --- "WOULD YOU ACCEPT THIS OFFER?" (trading page) ---
// Five made-up trade offers. Everything the answers say is advice from this site: the notes on this
// page, the guide to 3-cent skins and the giveaway rules. Nothing is saved or sent anywhere.
// Uses skinImage from main.js, and the metal pictures of the calculator on this page.

const STEAM_PICTURES = 'https://community.cloudflare.steamstatic.com/economy/image/';
const OFFER_SKINS = {
    car: { name: 'CAR-4 RIFLE | Safe Crasher', color: '#ff0000',
        small: 'Zdz9M__DRyWWgV4v0jFnggjSkxovIQ9CTRks-oaa8c6n-7f-xFJOFPXgbqfQS-JxYiMCUgkpXIloKkXHC8BiZXVl49Dt5aDxMlGMTMFuVLOaYBREqyzMOwPo-g',
        large: 'Zdz9M__DRyWWgV4v0jFnggjSkxovIQ9CTRks-oaa8c6n-7f-xFJOFPXgbqfQS-JxZisCTgpodJ9iM0TaC91se0R7iOH484b4Z3fSXdZtvT5bZZQ' },
    deagle: { name: 'DEAGLE PISTOL | Agent Z', color: '#9900ff',
        small: 'Zdz9M__DRyWWgV4v0jFnggjSkxovIQ9CTRks-oaa8c6n-7f-xFJOFPXgbqfQS-JxYiMCUgkpXIloKkXHC8BiZXVl49rt85jwY1GfTMxVRuS1fV3aNNEXag',
        large: 'Zdz9M__DRyWWgV4v0jFnggjSkxovIQ9CTRks-oaa8c6n-7f-xFJOFPXgbqfQS-JxZisCTgpodJ9iM0TaC9dsbXx62eHr84uydmCbTrU8L5Q' },
    crosskill: { name: 'CROSSKILL PISTOL | The King', color: '#ff00ff',
        small: 'Zdz9M__DRyWWgV4v0jFnggjSkxovIQ9CTRks-oaa8c6n-7f-xFJOFPXgbqfQS-JxYiMCUgkpXIloKkXHC8BiZXVl493n_ovDNzfNHOduRrmaYBREqyxhQgClGw',
        large: 'Zdz9M__DRyWWgV4v0jFnggjSkxovIQ9CTRks-oaa8c6n-7f-xFJOFPXgbqfQS-JxZisCTgpodJ9iM0TaC9BmYG9JjYe5o6D4dX3SXdZtfmn28ow' },
    ak: { name: 'AK RIFLE | Gold Vein', color: '#ff00ff',
        small: 'Zdz9M__DRyWWgV4v0jFnggjSkxovIQ9CTRks-oaa8c6n-7f-xFJOFPXgbqfQS-JxYiMCUgkpXIloKkXHC8BiZXVl49_jpcvDYWGQSdxjUq2gYWVH6zum2fxXqF0B',
        large: 'Zdz9M__DRyWWgV4v0jFnggjSkxovIQ9CTRks-oaa8c6n-7f-xFJOFPXgbqfQS-JxZisCTgpodJ9iM0TaC9JiOy9J29Hk9pv1YWmZX5Z6W60uGkr5gw' },
    specops: { name: 'SPECOPS SUBMACHINE GUN | Overload', color: '#ff00ff',
        small: 'Zdz9M__DRyWWgV4v0jFnggjSkxovIQ9CTRks-oaa8c6n-7f-xFJOFPXgbqfQS-JxYiMCUgkpXIloKkXHC8BiZXVl49P4paDvbWijXpZ6W61-QamCMg',
        large: 'Zdz9M__DRyWWgV4v0jFnggjSkxovIQ9CTRks-oaa8c6n-7f-xFJOFPXgbqfQS-JxZisCTgpodJ9iM0TaC955O0Rl19im4pH7p2xaT5I' },
    stampede: { name: 'CROSSKILL PISTOL | Stampede', color: '#ff00ff',
        small: 'Zdz9M__DRyWWgV4v0jFnggjSkxovIQ9CTRks-oaa8c6n-7f-xFJOFPXgbqfQS-JxYiMCUgkpXIloKkXHC8BiZXVl48bXo8atN1GeTNlrXZW2PUpaomrr5hc1',
        large: 'Zdz9M__DRyWWgV4v0jFnggjSkxovIQ9CTRks-oaa8c6n-7f-xFJOFPXgbqfQS-JxZisCTgpodJ9iM0TaC8tWPSInjeHq8579biCMQ9-I9M1MyA' }
};
const skin = (key, condition = 'Mint-Condition') => ({ ...OFFER_SKINS[key], condition });

const OFFERS = [
    {
        title: 'Metal for your skin',
        story: 'You listed this skin for 1 refined metal. A buyer sends you this offer.',
        give: [skin('ak')],
        get: [{ metal: 'reclaimed', name: '3 reclaimed metal', copies: 3 }],
        safe: true,
        why: '3 reclaimed make 1 refined, so this is exactly what you asked for. Both sides show what you agreed on.'
    },
    {
        title: 'Two skins for a better one',
        story: 'A player promised you a Mint-Condition CAR-4 for two of your skins. This is the offer that arrives.',
        give: [skin('specops'), skin('deagle')],
        get: [skin('car', 'Battle-Worn')],
        safe: false,
        why: 'The CAR-4 in the offer is Battle-Worn, not Mint-Condition. One skin comes in several versions that can differ in value, so read the full name to the end, on both sides.'
    },
    {
        title: 'The gift card',
        story: '“Accept this, and I’ll send you a gift card code right after.”',
        give: [skin('crosskill')],
        get: [],
        safe: false,
        why: 'Their side of the offer is empty. Anyone who offers cash, gift cards or codes, or asks you to send your skins first, is most likely a scammer.'
    },
    {
        title: 'Your prize',
        story: 'You won a PD2Hub giveaway, and this offer arrives.',
        give: [],
        get: [skin('stampede')],
        safe: true,
        why: 'Prizes arrive as a normal Steam trade offer, and this one asks for nothing from your side. That is how it should look.'
    },
    {
        title: 'Your prize, with a catch',
        story: 'You won a giveaway. The offer has your prize in it, but it also takes one of your skins, “to verify your account”.',
        give: [skin('deagle')],
        get: [skin('stampede')],
        safe: false,
        why: 'PD2Hub never asks a winner to send items, money or codes. An offer with a prize asks for nothing from your side, and anyone who wants something first is a scammer.'
    }
];

const offer = id => document.getElementById(id);
let offerAt = 0;       // which offer is on the table
let offerResults = []; // true for every right answer so far

function offerItem(item, i) {
    const node = document.createElement('div');
    node.className = 'offer-item';
    node.style.animationDelay = `${i * 90}ms`;
    let picture;
    if (item.metal) {
        picture = document.createElement('div');
        picture.className = 'offer-metal';
        const piece = document.querySelector(`.calc-tile .metal-${item.metal}`);
        picture.append(...Array.from({ length: item.copies }, () => piece.cloneNode(true)));
    } else {
        node.style.setProperty('--rarity-color', item.color);
        picture = skinImage(STEAM_PICTURES + item.small, STEAM_PICTURES + item.large);
    }
    const name = document.createElement('p');
    name.textContent = item.condition ? `${item.name}, ${item.condition}` : item.name;
    node.append(picture, name);
    return node;
}

function layOutSide(id, items) {
    const nothing = document.createElement('p');
    nothing.className = 'offer-nothing';
    nothing.textContent = 'Nothing';
    offer(id).replaceChildren(...(items.length > 0 ? items.map(offerItem) : [nothing]));
}

function showSteps() {
    offer('offerSteps').replaceChildren(...OFFERS.map((_, i) => {
        const step = document.createElement('li');
        const result = offerResults[i];
        step.className = result === undefined ? (i === offerAt ? 'now' : '') : result ? 'right' : 'wrong';
        return step;
    }));
}

function showOffer() {
    const { title, story, give, get } = OFFERS[offerAt];
    offer('offers').classList.remove('over');
    offer('offerCount').textContent = `Offer ${offerAt + 1} of ${OFFERS.length}`;
    offer('offerTitle').textContent = title;
    offer('offerStory').textContent = story;
    layOutSide('offerGive', give);
    layOutSide('offerGet', get);
    offer('offerStamp').hidden = true;
    offer('offerAnswer').hidden = true;
    offer('offerNext').hidden = true;
    offer('offerButtons').hidden = false;
    showSteps();
}

function answerOffer(accepted) {
    const { safe, why } = OFFERS[offerAt];
    const right = accepted === safe;
    offerResults[offerAt] = right;
    const stamp = offer('offerStamp');
    stamp.textContent = safe ? 'Safe' : 'Scam';
    stamp.classList.toggle('bad', !safe);
    stamp.hidden = false;
    const verdict = offer('offerVerdict');
    verdict.textContent = right ? (safe ? 'Right, this one is safe.' : 'Right, this is a scam.')
        : safe ? 'This one was safe.' : 'That was a scam.';
    verdict.classList.toggle('good', right);
    verdict.classList.toggle('bad', !right);
    offer('offerWhy').textContent = why;
    offer('offerAnswer').hidden = false;
    offer('offerButtons').hidden = true;
    const next = offer('offerNext');
    next.textContent = offerAt + 1 < OFFERS.length ? 'Next offer' : 'See your result';
    next.hidden = false;
    next.focus({ preventScroll: true });
    showSteps();
}

function showResult() {
    const right = offerResults.filter(Boolean).length;
    offer('offers').classList.add('over');
    offer('offerCount').textContent = 'Done';
    offer('offerTitle').textContent = `${right} of ${OFFERS.length} right`;
    offer('offerStory').textContent = right === OFFERS.length
        ? 'You looked at both sides every time. Do the same in the Steam trade window.'
        : 'Read every item in an offer, on both sides, before you accept it. The notes below say what to look for.';
    offer('offerAnswer').hidden = true;
    offer('offerNext').textContent = 'Play again';
}

document.addEventListener('DOMContentLoaded', () => {
    offer('offers').hidden = false;
    offer('offerAccept').addEventListener('click', () => answerOffer(true));
    offer('offerDecline').addEventListener('click', () => answerOffer(false));
    offer('offerNext').addEventListener('click', () => {
        offerAt++;
        if (offerAt === OFFERS.length) {
            showResult();
        } else {
            if (offerAt > OFFERS.length) {
                offerAt = 0;
                offerResults = [];
            }
            showOffer();
        }
        offer('offerTitle').focus({ preventScroll: true }); // the button that was pressed is gone or has a new meaning
        // On a phone the table is above the button, so bring the next offer into view
        offer('offerTable').scrollIntoView({ block: 'nearest' });
    });
    showOffer();
});
