const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const isCalm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const ease = t => t < .5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function fit(canvas) {
    const scale = Math.min(devicePixelRatio || 1, 2), {clientWidth: width, clientHeight: height} = canvas;
    if (canvas.width !== Math.round(width * scale) || canvas.height !== Math.round(height * scale)) {
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
    }
    const context = canvas.getContext('2d');
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.clearRect(0, 0, width, height);
    context.lineCap = context.lineJoin = 'round';
    return [context, width, height];
}

/* The thread that runs through the page and is lit as far as you have read */
const thread = {
    canvas: $('#thread'), points: [], lit: 0,

    measure() {
        const box = element => element.getBoundingClientRect();
        const knots = $$('[data-knot]').map(knot => [box(knot).left, box(knot).top + scrollY]);
        this.sections = $$('section, footer').map(s => ({end: box(s).bottom + scrollY, isLight: s.classList.contains('light')}));
        this.points = [];
        for (let i = 0; i < knots.length - 1; i++) {
            const [[x1, y1], [x2, y2]] = [knots[i], knots[i + 1]], steps = Math.max(2, Math.round((Math.abs(x2 - x1) + y2 - y1) / 12));
            for (let k = 0; k < steps; k++) {
                const t = k / steps, s = t * t * (3 - 2 * t);
                this.points.push([x1 + (x2 - x1) * s, y1 + (y2 - y1) * t]);
            }
        }
        this.points.push(knots.at(-1));
        // The strands turn around the middle: remember the direction across it and the way so far
        let way = 0;
        this.points = this.points.map(([x, y], i, all) => {
            const [fromX, fromY] = all[Math.max(0, i - 1)], [toX, toY] = all[Math.min(all.length - 1, i + 1)];
            const length = Math.hypot(toX - fromX, toY - fromY) || 1;
            way += Math.hypot(x - fromX, y - fromY);
            return [x, y, (toY - fromY) / length, (fromX - toX) / length, way];
        });
    },

    draw(time) {
        const [context, , height] = fit(this.canvas), top = scrollY;
        const target = top + height * .62;
        this.lit = isCalm ? target : this.lit + (target - this.lit) * .12;
        const inView = this.points.filter(([, y]) => y > top - 60 && y < top + height + 60);
        if (inView.length < 2) return;
        const colorAt = y => this.sections.find(s => y < s.end)?.isLight;
        for (let strand = 0; strand < 3; strand++) {
            const place = ([x, y, acrossX, acrossY, way]) => {
                const swing = Math.sin(way / 46 + strand * 2.094 + time / 2600) * 7;
                return [x + acrossX * swing, y + acrossY * swing - top];
            };
            for (let i = 1; i < inView.length; i++) {
                const y = inView[i][1], isLit = y < this.lit, isLight = colorAt(y);
                const fresh = clamp(1 - (this.lit - y) / 420);
                context.strokeStyle = !isLit ? (isLight ? 'rgba(81, 92, 124, .2)' : 'rgba(147, 160, 198, .2)')
                    : isLight ? `rgba(210, ${58 + fresh * 70}, 23, .85)` : `rgba(255, ${122 + fresh * 72}, ${88 - fresh * 37}, .9)`;
                context.lineWidth = isLit ? 2.2 : 1.4;
                context.beginPath();
                context.moveTo(...place(inView[i - 1]));
                context.lineTo(...place(inView[i]));
                context.stroke();
            }
        }
        const tip = inView.findLast(([, y]) => y <= this.lit);
        if (!tip || tip === inView.at(-1) && this.lit > tip[1] + 60) return;
        const [x, y] = [tip[0], tip[1] - top], light = context.createRadialGradient(x, y, 0, x, y, 46);
        light.addColorStop(0, 'rgba(255, 194, 51, .85)');
        light.addColorStop(.2, 'rgba(255, 122, 88, .4)');
        light.addColorStop(1, 'rgba(255, 122, 88, 0)');
        context.fillStyle = light;
        context.fillRect(x - 46, y - 46, 92, 92);
    }
};

/* First screen: a photo flies to the PC, a document flies back */
const flight = {
    stage: $('.stage'), canvas: $('.stream'), parcel: $('.parcel'), percent: $('.percent'), trace: $('.trace'), round: 9000,

    ends() {
        const base = this.stage.getBoundingClientRect(), card = $('.card', this.stage).getBoundingClientRect(), tab = $('.edge-tab').getBoundingClientRect();
        const screen = $('.screen', this.stage).getBoundingClientRect();
        return [[card.right - base.left - 8, card.top - base.top + card.height / 2], [tab.left - base.left - screen.width * .2, screen.top - base.top + screen.height * .36]];
    },

    at(t) {
        const [[ax, ay], [bx, by]] = this.line, lift = Math.abs(bx - ax) * .42, u = 1 - t;
        return [u ** 3 * ax + 3 * u * u * t * (ax + lift * .7) + 3 * u * t * t * (bx - lift) + t ** 3 * bx, u ** 3 * ay + 3 * u * u * t * (ay - lift * .75) + 3 * u * t * t * (by - lift * .3) + t ** 3 * by];
    },

    draw(time) {
        if (this.stage.getBoundingClientRect().bottom < 0) return;
        const turn = Math.floor(time / this.round), now = isCalm ? 5200 : time % this.round, isBack = turn % 2 === 1;
        const progress = ease(clamp((now - 700) / 2700)), isFlying = now > 700 && now < 3500, isThere = now >= 3400 && now < 8200;
        this.line = this.ends();
        $('.popup').classList.toggle('on', isThere && !isBack);
        $('.push').classList.toggle('on', isThere && isBack);
        this.trace.classList.toggle('on', isFlying || now >= 3400 && now < 4600);
        this.trace.firstElementChild.style.strokeDashoffset = 1 - progress;
        this.percent.textContent = isFlying ? `${Math.round(progress * 100)}%` : '';

        const [context] = fit(this.canvas), shine = clamp((now - 300) / 500) * clamp((4300 - now) / 800);
        if (shine > 0) {
            for (let strand = 0; strand < 5; strand++) {
                context.strokeStyle = `rgba(255, ${120 + strand * 18}, ${88 - strand * 10}, ${shine * .8})`;
                context.lineWidth = strand % 2 ? 1.6 : 2.8;
                context.beginPath();
                for (let i = 0; i <= 60; i++) {
                    const t = i / 60, [x, y] = this.at(t), swing = Math.sin(t * 15 + strand * 1.257 - (isBack ? -1 : 1) * time / 170) * 13 * Math.sin(Math.PI * t);
                    context[i ? 'lineTo' : 'moveTo'](x + swing * .5, y + swing);
                }
                context.stroke();
            }
        }
        const [x, y] = this.at(isBack ? 1 - progress : progress), grown = clamp((now - 450) / 300) * clamp((3750 - now) / 300);
        this.parcel.classList.toggle('document', isBack);
        this.parcel.style.opacity = grown;
        this.parcel.style.transform = `translate(${x}px, ${y}px) scale(${.5 + grown * .5}) rotate(${Math.sin(time / 260) * 5}deg)`;
    }
};

/* The touchpad to try. It plays by itself until somebody uses it */
const demo = {
    screen: $('.cinema'), pointer: $('.pointer'), pad: $('.pad'), app: $('.pad-app'), query: $('.query'), typed: $('.pad-typing .line'),
    x: .3, y: .74, trail: [], finger: null, films: ['mountains at night', 'mountains at noon'], film: 0, cover: $('.cover'),

    start() {
        this.canvas = $('canvas', this.pad);
        $('.pad-typing .keys').innerHTML = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', ' '].map(row =>
            `<div>${[...row].map(key => key === ' ' ? '<i class="space" data-key=" "></i>' : `<i data-key="${key}">${key}</i>`).join('')}</div>`).join('');
        let last = null, way = 0, began = 0;
        this.pad.addEventListener('pointerdown', e => {
            this.takeOver();
            if (e.pointerType !== 'mouse') this.pad.setPointerCapture(e.pointerId);
            [last, way, began] = [[e.clientX, e.clientY], 0, Date.now()];
        });
        this.pad.addEventListener('pointermove', e => {
            if (e.pointerType !== 'mouse' && !last) return;
            this.takeOver();
            const from = last || [e.clientX, e.clientY], [dx, dy] = [e.clientX - from[0], e.clientY - from[1]];
            last = [e.clientX, e.clientY];
            way += Math.hypot(dx, dy);
            const {width, height} = this.screen.getBoundingClientRect(), speed = 2.2 * (width / 620);
            this.move(this.x + dx * speed / width, this.y + dy * speed / height);
            const box = this.pad.getBoundingClientRect();
            this.touch(e.clientX - box.left, e.clientY - box.top);
        });
        this.pad.addEventListener('pointerup', e => {
            if (way < 9 && Date.now() - began < 400) this.click();
            if (e.pointerType !== 'mouse') last = this.finger = null;
            way = 0;
        });
        for (const type of ['pointerleave', 'pointercancel']) this.pad.addEventListener(type, _ => last = this.finger = null);
        this.pad.addEventListener('keydown', e => {
            const step = {ArrowLeft: [-.04, 0], ArrowRight: [.04, 0], ArrowUp: [0, -.06], ArrowDown: [0, .06]}[e.key];
            if (!step && e.key !== 'Enter') return;
            e.preventDefault();
            this.takeOver();
            if (step) this.move(this.x + step[0], this.y + step[1]);
            else this.click();
        });
        const picture = $('.scene', this.screen).cloneNode(true);
        $('defs', picture).remove(); // the colors of the first one are used
        this.cover.append(picture);
        for (const button of $$('[data-mode], [data-do]', this.app)) button.addEventListener('click', _ => {
            this.takeOver();
            if (button.dataset.mode) this.setMode(button.dataset.mode);
            else this.press(button);
        });
        this.move(this.x, this.y);
        if (!isCalm) this.play();
    },

    takeOver() {
        this.used = Date.now();
        this.pad.classList.add('used');
    },

    move(x, y) {
        [this.x, this.y] = [clamp(x, 0, .985), clamp(y, 0, .97)];
        this.pointer.style.transform = `translate(${this.x * this.screen.clientWidth}px, ${this.y * this.screen.clientHeight}px)`;
    },

    // Mouse or media, like in the app
    setMode(mode) {
        this.stopTyping();
        this.app.classList.toggle('is-media', mode === 'media');
        for (const button of $$('[data-mode]', this.app)) button.setAttribute('aria-pressed', button.dataset.mode === mode);
    },

    press(button) {
        button.classList.add('pressed');
        setTimeout(() => button.classList.remove('pressed'), 180);
        if (button.dataset.do === 'toggle') this.togglePlay();
        else this.showFilm();
    },

    togglePlay() {
        for (const element of [this.screen, this.app]) element.classList.toggle('playing');
    },

    // There are two of them
    showFilm() {
        for (const element of [this.screen, this.cover]) element.classList.toggle('night', this.film === 0);
        $('.film-title').textContent = this.films[this.film].replace('m', 'M');
        this.film = 1 - this.film;
    },

    touch(x, y) {
        this.finger = [x, y];
        this.trail.push([x, y, performance.now()]);
    },

    isOver(element) {
        const screen = this.screen.getBoundingClientRect(), box = element.getBoundingClientRect();
        const border = this.screen.clientLeft, [x, y] = [screen.left + border + this.x * this.screen.clientWidth, screen.top + border + this.y * this.screen.clientHeight];
        return x > box.left - 6 && x < box.right + 6 && y > box.top - 6 && y < box.bottom + 6;
    },

    async click() {
        if (this.finger) this.trail.push([...this.finger, performance.now(), true]);
        const [play, search, left] = [$('.play', this.screen), $('.search', this.screen), $('.pad-keys i')];
        left.classList.add('pressed');
        setTimeout(() => left.classList.remove('pressed'), 180);
        if (this.isOver(search)) return this.type();
        this.stopTyping();
        if (!this.isOver(play)) return;
        play.classList.add('pressed');
        setTimeout(() => play.classList.remove('pressed'), 180);
        this.togglePlay();
    },

    async type() {
        if (this.isTyping) return;
        const token = this.isTyping = {}, text = this.films[this.film];
        $('.search').classList.add('on');
        this.app.classList.add('typing');
        this.query.textContent = this.typed.textContent = '';
        await sleep(500);
        for (const letter of text) {
            if (this.isTyping !== token) return;
            const key = $(`.keys [data-key="${letter}"]`);
            key.classList.add('hit');
            this.query.textContent += letter;
            this.typed.textContent += letter;
            await sleep(85);
            key.classList.remove('hit');
        }
        await sleep(500);
        if (this.isTyping !== token) return;
        this.showFilm();
        this.stopTyping();
    },

    stopTyping() {
        this.isTyping = null;
        $('.search').classList.remove('on');
        this.app.classList.remove('typing');
        $$('.keys .hit').forEach(key => key.classList.remove('hit'));
    },

    async glide(x, y, ms) {
        const [fromX, fromY] = [this.x, this.y], box = this.pad.getBoundingClientRect(), begin = performance.now();
        const [startX, startY] = [box.width * (.5 - (x - fromX) * .3), box.height * (.5 - (y - fromY) * .3)];
        for (let t = 0; t < 1;) {
            await new Promise(requestAnimationFrame);
            if (this.isBusy()) return;
            t = clamp((performance.now() - begin) / ms);
            this.move(fromX + (x - fromX) * ease(t), fromY + (y - fromY) * ease(t) - Math.sin(Math.PI * t) * .05);
            this.touch(startX + (x - fromX) * ease(t) * box.width * .6, startY + (y - fromY) * ease(t) * box.height * .6);
        }
        await sleep(160);
        if (this.isBusy()) return;
        await this.click();
        this.finger = null;
    },

    isBusy() {
        const {top, bottom} = this.screen.getBoundingClientRect();
        return Date.now() - (this.used || 0) < 9000 || bottom < 0 || top > innerHeight;
    },

    async play() {
        const ways = [[.49, .55, 1300], [.36, .16, 1200], [.7, .8, 1100], [.5, .56, 1200]];
        for (let i = 0; ; i = (i + 1) % ways.length) {
            await sleep(1100);
            if (this.isBusy()) this.finger = Date.now() - (this.used || 0) < 9000 ? this.finger : null;
            else {
                if (this.app.classList.contains('is-media')) this.setMode('mouse');
                await this.glide(...ways[i]);
            }
            if (i === ways.length - 1) await this.playMedia();
        }
    },

    async playMedia() {
        const [toggle, next] = [$('[data-do=toggle]', this.app), $$('[data-do=skip]', this.app)[1]];
        for (const [wait, act] of [[1200, () => this.setMode('media')], [1500, () => this.press(toggle)], [1700, () => this.press(next)], [1900, () => this.press(toggle)], [1200, () => {}]]) {
            await sleep(wait);
            if (this.isBusy()) return;
            act();
        }
    },

    draw() {
        const now = performance.now(), life = 420;
        this.trail = this.trail.filter(([, , time]) => now - time < life);
        if (!this.trail.length && !this.finger && this.isClean) return;
        const [context] = fit(this.canvas);
        this.isClean = !this.trail.length && !this.finger;
        let before = null;
        for (const [x, y, time, isTap] of this.trail) {
            const rest = 1 - (now - time) / life;
            context.strokeStyle = `rgba(255, 122, 88, ${rest * .8})`;
            context.lineWidth = isTap ? 3 * rest : 9 * rest;
            context.beginPath();
            if (isTap) context.arc(x, y, 12 + 34 * (1 - rest * rest), 0, 7);
            else if (before) {
                context.moveTo(...before);
                context.lineTo(x, y);
            }
            context.stroke();
            if (!isTap) before = [x, y];
        }
        if (!this.finger) return;
        const [x, y] = this.finger, light = context.createRadialGradient(x, y, 0, x, y, 40);
        light.addColorStop(0, 'rgba(255, 170, 130, .85)');
        light.addColorStop(.35, 'rgba(255, 107, 69, .3)');
        light.addColorStop(1, 'rgba(255, 107, 69, 0)');
        context.fillStyle = light;
        context.fillRect(x - 40, y - 40, 80, 80);
    }
};

/* Codes of a device lead here: hand them over to the app */
function openLink() {
    const params = new URLSearchParams(location.search), key = params.get('pair_key'), room = params.get('room_id');
    const isKey = /^\d{6}$/.test(key), isRoom = /^[a-z]{5}$/i.test(room);
    if (!isKey && !isRoom) return;
    const dialog = $('#link'), query = isKey ? `pair_key=${key}` : `room_id=${room.toLowerCase()}`;
    $('h2', dialog).textContent = isKey ? 'Pair this device' : 'Join the room';
    $('.link-code', dialog).textContent = isKey ? `${key.slice(0, 3)} ${key.slice(3)}` : room.toUpperCase();
    const isAndroid = /Android/.test(navigator.userAgent);
    $('.link-text', dialog).textContent = isAndroid ? 'Open Warp and confirm it there.'
        : `Open Warp, choose “${isKey ? 'Pair a device' : 'Room'}” in the settings and enter this code.`;
    if (isAndroid) {
        const button = $('.link-open', dialog), back = encodeURIComponent(`${location.origin}${location.pathname}#download`);
        button.hidden = false;
        button.href = `intent://open?${query}#Intent;scheme=warp;package=app.networking.warp;S.browser_fallback_url=${back};end`;
    }
    dialog.addEventListener('close', _ => {
        history.replaceState(null, '', location.pathname);
        $('#download').scrollIntoView();
    });
    dialog.showModal();
}

// What fits this device comes first
if (/Android/.test(navigator.userAgent)) {
    for (const button of $$('[data-for=windows]')) (button.closest('article') || button).style.order = 1;
    $('.hero [data-for=windows]').classList.add('quiet');
    $('.hero [data-for=android]').classList.remove('quiet');
}

openLink();
demo.start();
thread.measure();
addEventListener('resize', _ => thread.measure());
addEventListener('load', _ => thread.measure());
document.fonts?.ready.then(_ => thread.measure());
new ResizeObserver(_ => thread.measure()).observe(document.body);

function frame(time) {
    thread.draw(time);
    flight.draw(time);
    demo.draw();
    if (!isCalm) requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
if (isCalm) for (const type of ['scroll', 'resize', 'load']) addEventListener(type, _ => requestAnimationFrame(frame));
