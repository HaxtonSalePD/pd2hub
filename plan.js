// --- HOME PAGE: THE FLOOR PLAN AT NIGHT ---
// Decoration only: the rooms work the same without this file.
//   The light    follows the mouse (or the scroll position on touch screens) and
//                shows the crew's notes hidden on the plan.
//   The guards   walk through the doors, and look at the light when it crosses their view.

const GUARD_SPEED = 42;       // pixels per second
const GUARD_PAUSE = 1.1;      // seconds of looking around at each stop
const GUARD_VIEW = 120;       // how far a guard sees, in pixels
const GUARD_VIEW_ANGLE = 38;  // degrees to each side
const GUARD_NOTICE = 0.9;     // seconds in view before the alarm

document.addEventListener('DOMContentLoaded', () => {
    const plan = document.querySelector('.plan');
    const wide = window.matchMedia('(min-width: 961px)');   // narrower layouts have no doors to walk through
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    const mouse = window.matchMedia('(hover: hover) and (pointer: fine)');

    // --- The light ---
    const beams = [...plan.querySelectorAll('.beam')];
    let light = null; // position in the window, or null when there is none
    let lightQueued = false;

    function drawLight() {
        lightQueued = false;
        for (const beam of beams) {
            if (light) {
                const box = beam.getBoundingClientRect();
                beam.style.setProperty('--mx', `${Math.round(light.x - box.left)}px`);
                beam.style.setProperty('--my', `${Math.round(light.y - box.top)}px`);
            }
            beam.classList.toggle('lit', !!light);
        }
    }
    function moveLight(position) {
        light = position;
        if (lightQueued) return;
        lightQueued = true;
        requestAnimationFrame(drawLight);
    }
    plan.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') moveLight({ x: e.clientX, y: e.clientY }); });
    plan.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') moveLight(null); });
    // No mouse: the light stays in the middle of the screen, so scrolling carries it down the building
    const scrollLight = () => { if (!mouse.matches) moveLight({ x: window.innerWidth / 2, y: window.innerHeight * 0.45 }); };
    window.addEventListener('scroll', scrollLight, { passive: true });
    window.addEventListener('resize', scrollLight);
    scrollLight();

    // --- The guards ---
    const pauseBtn = document.getElementById('guardsBtn');
    let paused = false;
    try { paused = localStorage.getItem('pd2_guards') === 'off'; } catch {}
    let onScreen = true;
    let frame = 0;
    let last = 0;
    const guards = [makeGuard(vaultRound), makeGuard(backRound)];

    // Rounds are read from the real room positions, so they fit every window size
    function room(name) {
        const box = plan.querySelector(name).getBoundingClientRect();
        const origin = plan.getBoundingClientRect();
        // Absolute positions inside the plan start inside its border
        const left = box.left - origin.left - plan.clientLeft;
        const top = box.top - origin.top - plan.clientTop;
        return { left, top, right: left + box.width, bottom: top + box.height, width: box.width, height: box.height };
    }
    function doorHeight(name) {
        const door = plan.querySelector(`${name} .door-right`).getBoundingClientRect();
        return door.top + door.height / 2 - plan.getBoundingClientRect().top - plan.clientTop;
    }
    function vaultRound() {
        const hall = room('.room-hall'), vault = room('.room-vault'), y = doorHeight('.room-hall');
        const x = vault.left + 42;
        return [[hall.left + hall.width * 0.72, y - 24], [hall.right - 40, y], [x, y], [x, vault.top + vault.height * 0.55], [x, y], [hall.right - 40, y]];
    }
    // Along the top wall, clear of the furniture
    function backRound() {
        const trade = room('.room-trade'), crew = room('.room-crew'), y = doorHeight('.room-trade');
        const wall = trade.top + 15, side = crew.right - 26;
        return [[trade.left + 22, wall], [trade.right - 24, wall], [trade.right - 10, y], [crew.left + 14, y], [crew.left + 18, wall],
            [side, wall], [side, crew.top + crew.height * 0.5], [side, wall], [crew.left + 18, wall], [crew.left + 14, y], [trade.right - 10, y], [trade.right - 24, wall]];
    }

    function makeGuard(round) {
        const node = document.createElement('div');
        node.className = 'guard';
        node.setAttribute('aria-hidden', 'true');
        node.hidden = true;
        const body = document.createElement('span');
        body.className = 'guard-body';
        const mark = document.createElement('span');
        mark.className = 'guard-mark';
        node.append(body, mark);
        plan.append(node);
        return { node, body, mark, round, stops: [], next: 1, x: 0, y: 0, angle: 0, wait: 0, alarm: 0 };
    }

    function resetGuards() {
        for (const g of guards) {
            g.stops = g.round();
            g.next = 1;
            [g.x, g.y] = g.stops[0];
            g.wait = 0;
            g.alarm = 0;
            drawGuard(g);
        }
    }

    const turn = (from, to) => ((to - from + 540) % 360) - 180; // shortest way round, in degrees
    const bearing = (g, x, y) => Math.atan2(y - g.y, x - g.x) * 180 / Math.PI;

    function moveGuard(g, seconds) {
        // Does the light cross the guard's view?
        let seen = false;
        if (light && mouse.matches) {
            const origin = plan.getBoundingClientRect();
            const x = light.x - origin.left - plan.clientLeft, y = light.y - origin.top - plan.clientTop;
            const near = Math.hypot(x - g.x, y - g.y) < GUARD_VIEW;
            seen = near && Math.abs(turn(g.angle, bearing(g, x, y))) < GUARD_VIEW_ANGLE;
            if (seen) g.angle += turn(g.angle, bearing(g, x, y)) * Math.min(1, seconds * 5);
        }
        g.alarm = Math.max(0, Math.min(1, g.alarm + (seen ? seconds / GUARD_NOTICE : -seconds / 1.6)));
        if (g.alarm > 0) return; // stands still until it has calmed down

        const [x, y] = g.stops[g.next];
        g.angle += turn(g.angle, bearing(g, x, y)) * Math.min(1, seconds * 6);
        if (g.wait > 0) {
            g.wait -= seconds;
            return;
        }
        const left = Math.hypot(x - g.x, y - g.y), step = GUARD_SPEED * seconds;
        if (left > step) {
            g.x += (x - g.x) / left * step;
            g.y += (y - g.y) / left * step;
            return;
        }
        [g.x, g.y] = [x, y];
        const before = g.stops[(g.next + g.stops.length - 1) % g.stops.length];
        g.next = (g.next + 1) % g.stops.length;
        const after = g.stops[g.next];
        // Looks around only where the round turns back
        if (Math.hypot(after[0] - before[0], after[1] - before[1]) < 2) g.wait = GUARD_PAUSE;
    }

    function drawGuard(g) {
        g.node.style.transform = `translate(${g.x.toFixed(1)}px, ${g.y.toFixed(1)}px)`;
        g.body.style.transform = `rotate(${g.angle.toFixed(1)}deg)`;
        const mark = g.alarm >= 1 ? '!' : g.alarm > 0.15 ? '?' : '';
        if (g.mark.textContent !== mark) g.mark.textContent = mark;
        g.node.classList.toggle('alarmed', g.alarm >= 1);
    }

    function tick(now) {
        const seconds = Math.min((now - last) / 1000, 0.1); // a sleeping tab must not cause a jump
        last = now;
        for (const g of guards) {
            moveGuard(g, seconds);
            drawGuard(g);
        }
        frame = requestAnimationFrame(tick);
    }

    // Runs only when it can be seen, is wanted, and fits
    function updateGuards() {
        const possible = wide.matches && !calm.matches;
        for (const g of guards) g.node.hidden = !possible;
        pauseBtn.hidden = !possible;
        pauseBtn.textContent = paused ? 'Send the guards back in' : 'Pause the guards';
        cancelAnimationFrame(frame);
        if (possible && guards[0].stops.length === 0) resetGuards();
        if (possible && !paused && onScreen) {
            last = performance.now();
            frame = requestAnimationFrame(tick);
        }
    }

    pauseBtn.addEventListener('click', () => {
        paused = !paused;
        try { localStorage.setItem('pd2_guards', paused ? 'off' : 'on'); } catch {}
        updateGuards();
    });
    wide.addEventListener('change', updateGuards);
    calm.addEventListener('change', updateGuards);
    new IntersectionObserver(entries => { onScreen = entries.at(-1).isIntersecting; updateGuards(); }).observe(plan);
    new ResizeObserver(() => { if (wide.matches) resetGuards(); }).observe(plan);
    updateGuards();
});
