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

/* The light under the finger */
const fingerLight = {
    touch(x, y) {
        this.finger = [x, y];
        this.trail.push([x, y, performance.now()]);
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

/* What the pointer of the PC shows while a phone is the mouse: two threads behind it, sparks for a click, dots for typing */
const glow = {
    canvas: $('.effects'), path: [], clicks: [],

    move(x, y) {
        this.path.push([x, y, performance.now()]);
        this.wake();
    },

    click(x, y) {
        this.clicks.push([x, y, performance.now()]);
        this.wake();
    },

    wake() {
        if (!isCalm) this.frame ||= requestAnimationFrame(now => this.draw(now));
    },

    draw(now) {
        const [context, width] = fit(this.canvas), unit = width / 100, [x, y] = [demo.x * width, demo.y * this.canvas.clientHeight];
        this.path = this.path.filter(([, , time]) => now - time < 260);
        this.clicks = this.clicks.filter(([, , time]) => now - time < 480);
        this.drawTrail(context, unit, now);
        for (const [left, top, time] of this.clicks) this.drawClick(context, unit, left, top, clamp((now - time) / 480));
        if (demo.isTyping) this.drawTyping(context, unit, x + 5 * unit, y + 4.6 * unit, now);
        this.frame = null;
        if (this.path.length || this.clicks.length || demo.isTyping) this.wake();
    },

    drawTrail(context, unit, now) {
        const points = this.path.slice().reverse(), longest = 26 * unit;
        for (const [color, turn] of [['255, 194, 51', Math.PI], ['255, 122, 88', 0]]) {
            const lines = [];
            let way = 0, last = null;
            for (let i = 1; i < points.length && way < longest; i++) {
                const [[fromX, fromY], [toX, toY, time]] = [points[i - 1], points[i]], distance = Math.hypot(toX - fromX, toY - fromY);
                const count = Math.max(1, Math.round(distance / unit));
                for (let step = 1; step <= count && distance; step++) {
                    const at = way + distance * step / count, rest = clamp((1 - at / longest) * (1 - (now - time) / 260));
                    const swing = unit * Math.min(1, at / unit / 4) * rest * Math.sin(at / unit / 1.9 - now / 77 + turn);
                    const next = [1.6 * unit + fromX + (toX - fromX) * step / count - (toY - fromY) / distance * swing, 2.6 * unit + fromY + (toY - fromY) * step / count + (toX - fromX) / distance * swing];
                    if (last) {
                        const line = new Path2D();
                        line.moveTo(...last);
                        line.lineTo(...next);
                        lines.push([line, rest]);
                    }
                    last = next;
                }
                way += distance;
            }
            context.lineCap = 'butt'; // so that the parts of the dark edge do not lie on top of each other
            for (const [line, rest] of lines) this.stroke(context, line, `rgba(17, 23, 41, ${.35 * rest})`, unit * (.3 + 1.1 * rest));
            context.lineCap = 'round';
            for (const [line, rest] of lines) this.stroke(context, line, `rgba(${color}, ${.3 + .7 * rest})`, unit * (.16 + .6 * rest));
        }
    },

    drawClick(context, unit, x, y, part) {
        const grown = 1 - (1 - part) ** 3, radius = unit * (1 + 4.6 * grown), ring = new Path2D(), sparks = new Path2D();
        ring.arc(x, y, radius, 0, 7);
        for (let i = 0; i < 7; i++) {
            const angle = 2 * Math.PI * i / 7 + .35, from = radius + unit * (.8 + grown), to = from + unit * (.2 + 1.1 * (1 - grown));
            sparks.moveTo(x + from * Math.cos(angle), y + from * Math.sin(angle));
            sparks.lineTo(x + to * Math.cos(angle), y + to * Math.sin(angle));
        }
        for (const [path, color, thick] of [[ring, '255, 122, 88', .25 + .75 * (1 - grown)], [sparks, '255, 194, 51', .5]]) {
            this.stroke(context, path, `rgba(17, 23, 41, ${.4 * (1 - part)})`, unit * (thick + .5));
            this.stroke(context, path, `rgba(${color}, ${1 - part})`, unit * thick);
        }
    },

    stroke(context, path, color, thick) {
        [context.strokeStyle, context.lineWidth] = [color, thick];
        context.stroke(path);
    },

    drawTyping(context, unit, x, y, now) {
        context.fillStyle = 'rgba(17, 23, 41, .88)';
        context.beginPath();
        context.roundRect(x, y, 8 * unit, 4 * unit, 2 * unit);
        context.fill();
        for (const [i, color] of ['#ff7a58', '#ff9e46', '#ffc233'].entries()) {
            context.fillStyle = color;
            context.beginPath();
            context.arc(x + (2.2 + 1.8 * i) * unit, y + unit * (2.2 - .7 * Math.max(0, Math.sin(now / 91 - i * .9))), .55 * unit, 0, 7);
            context.fill();
        }
    }
};

/* The touchpad to try. It plays by itself until somebody uses it */
const demo = {
    ...fingerLight,
    screen: $('.cinema'), pointer: $('.pointer'), pad: $('.pad'), app: $('.pad-app'), query: $('.query'), typed: $('.pad-typing .line'),
    x: .3, y: .74, trail: [], finger: null, films: ['mountains at night', 'mountains at noon'], film: 0, cover: $('.cover'), card: $('.now-card'),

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
        $('.now-cover', this.card).append(picture.cloneNode(true));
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
        const at = [this.x * this.screen.clientWidth, this.y * this.screen.clientHeight];
        this.pointer.style.transform = `translate(${at[0]}px, ${at[1]}px)`;
        glow.move(...at);
    },

    // Mouse or media, like in the app
    setMode(mode) {
        this.stopTyping();
        this.app.classList.toggle('is-media', mode === 'media');
        if (mode === 'media') this.showCard();
        else this.card.classList.remove('shown');
        for (const button of $$('[data-mode]', this.app)) button.setAttribute('aria-pressed', button.dataset.mode === mode);
    },

    press(button) {
        button.classList.add('pressed');
        setTimeout(() => button.classList.remove('pressed'), 180);
        if (button.dataset.do === 'toggle') this.togglePlay();
        else this.showFilm();
        this.showCard(button.dataset.do === 'skip' ? 'skip' : undefined);
    },

    // The card at the top of the PC. It leaves by itself
    showCard(kind = this.screen.classList.contains('playing') ? 'play' : 'pause') {
        this.card.dataset.kind = kind;
        this.card.classList.add('shown');
        clearTimeout(this.leaving);
        this.leaving = setTimeout(_ => this.card.classList.remove('shown'), 2800);
        if (!isCalm) $('.now-badge', this.card).animate([{transform: 'scale(.7)'}, {transform: 'scale(1.150)', offset: .5}, {transform: 'none'}], 380);
    },

    togglePlay() {
        for (const element of [this.screen, this.app]) element.classList.toggle('playing');
    },

    // There are two of them
    showFilm() {
        for (const element of [this.screen, this.cover]) element.classList.toggle('night', this.film === 0);
        for (const title of [$('.film-title'), $('b', this.card)]) title.textContent = this.films[this.film].replace('m', 'M');
        this.film = 1 - this.film;
    },

    isOver(element) {
        const screen = this.screen.getBoundingClientRect(), box = element.getBoundingClientRect();
        const border = this.screen.clientLeft, [x, y] = [screen.left + border + this.x * this.screen.clientWidth, screen.top + border + this.y * this.screen.clientHeight];
        return x > box.left - 6 && x < box.right + 6 && y > box.top - 6 && y < box.bottom + 6;
    },

    async click() {
        if (this.finger) this.trail.push([...this.finger, performance.now(), true]);
        glow.click(this.x * this.screen.clientWidth, this.y * this.screen.clientHeight);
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
        glow.wake();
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
    }
};

/* The TV to try: swipes move from film to film */
const sofa = {
    ...fingerLight, isBusy: demo.isBusy,
    screen: $('.tv-home'), app: $('.sofa .pad-app'), pad: $('.sofa .pad'), film: $('.tv-film'), find: $('.tv-find'), speech: $('.speak-now'),
    trail: [], finger: null, at: 0,

    lands: {
        hills: ['M0 58q30-18 62-4t60-6 38 2v40H0z', 'M0 74q38-16 80-4t80-6v26H0z'],
        mountains: ['m0 62 24-20 18 13 24-27 26 26 19-14 24 19 25-15v46H0z', 'm0 76 30-17 26 14 32-20 34 21 38-13v29H0z'],
        sea: ['M0 56h160v34H0z', 'M0 70q20-6 40 0t40 0 40 0 40 0v20H0z'],
        city: ['M0 60h12V44h14v10h10V36h16v20h10V42h12v16h12V32h14v24h10V46h14v12h12V40h12v18h12v32H0z', 'M0 74h18V62h16v10h20V58h14v16h24V64h18v8h16V60h18v14h16v16H0z']
    },

    // Name, land, sky from top to bottom, sun with its place and size, far and near land
    films: [
        ['Mountains at noon', 'mountains', '#ff9f6e', '#ffe2a8', '#fff6d8', 112, 26, 11, '#5e8f4e', '#2b5a36'],
        ['Night in the city', 'city', '#1a1f55', '#7a4fa0', '#ffe9b8', 40, 22, 8, '#3a2f74', '#17133d'],
        ['Quiet harbour', 'sea', '#7fd0d8', '#fff0c8', '#fffbe8', 80, 44, 13, '#2c8c9c', '#175c74'],
        ['The long way home', 'hills', '#e8615a', '#ffc36b', '#ffeebc', 60, 46, 14, '#a23c50', '#54203f'],
        ['Desert wind', 'hills', '#58a8d8', '#ffe0b0', '#fff7da', 126, 22, 9, '#e6a05a', '#b8632f'],
        ['First snow', 'mountains', '#8fa9dc', '#f2f5ff', '#ffffff', 34, 24, 9, '#b9c8ec', '#5c74ad'],
        ['Stars over the sea', 'sea', '#0b1238', '#3d5aa8', '#e8efff', 118, 24, 9, '#1d3573', '#0d1c48'],
        ['Rush hour', 'city', '#ffb457', '#ffe9c4', '#ff7a58', 84, 34, 14, '#c2553f', '#5c2433']
    ],

    start() {
        this.canvas = $('canvas', this.pad);
        $('.tiles', this.screen).innerHTML = this.films.map(([, land, top, bottom, sun, x, y, size, far, near], i) =>
            `<svg viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="sky${i}" x2="0" y2="1"><stop stop-color="${top}"/><stop offset=".8" stop-color="${bottom}"/></linearGradient></defs>`
            + `<path fill="url(#sky${i})" d="M0 0h160v90H0z"/><circle cx="${x}" cy="${y}" r="${size}" fill="${sun}"/><path fill="${far}" d="${this.lands[land][0]}"/><path fill="${near}" d="${this.lands[land][1]}"/></svg>`).join('');
        this.tiles = $$('.tiles svg', this.screen);
        this.select(0);
        let last = null, rest = [0, 0], way = 0, began = 0, hasMoved = false;
        this.pad.addEventListener('pointerdown', e => {
            this.takeOver();
            this.pad.setPointerCapture(e.pointerId);
            [last, rest, way, began, hasMoved] = [[e.clientX, e.clientY], [0, 0], 0, Date.now(), false];
        });
        this.pad.addEventListener('pointermove', e => {
            if (!last) return;
            this.takeOver();
            const [dx, dy] = [e.clientX - last[0], e.clientY - last[1]], box = this.pad.getBoundingClientRect(), step = hasMoved ? 44 : 22;
            last = [e.clientX, e.clientY];
            way += Math.hypot(dx, dy);
            rest = [rest[0] + dx, rest[1] + dy];
            this.touch(e.clientX - box.left, e.clientY - box.top);
            const isAcross = Math.abs(rest[0]) > Math.abs(rest[1]), length = isAcross ? rest[0] : rest[1];
            if (Math.abs(length) < step) return;
            this.go(isAcross ? Math.sign(length) : 0, isAcross ? 0 : Math.sign(length));
            [rest, hasMoved] = [[0, 0], true];
        });
        this.pad.addEventListener('pointerup', _ => {
            if (last && way < 9 && Date.now() - began < 500) this.open();
            last = this.finger = null;
        });
        this.pad.addEventListener('pointercancel', _ => last = this.finger = null);
        this.pad.addEventListener('keydown', e => {
            const way = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[e.key], act = {Enter: 'open', Backspace: 'close'}[e.key];
            if (!way && !act) return;
            e.preventDefault();
            this.takeOver();
            if (way) this.go(...way);
            else this[act]();
        });
        for (const button of $$('[data-tv]', this.app)) button.addEventListener('click', _ => {
            this.takeOver();
            this.press(button.dataset.tv);
        });
        if (!isCalm) this.play();
    },

    takeOver() {
        this.used = Date.now();
        this.pad.classList.add('used');
        this.hush();
    },

    select(at) {
        this.at = at;
        this.tiles.forEach((tile, i) => tile.classList.toggle('on', i === at));
        $('.tv-name', this.screen).textContent = this.films[at][0];
    },

    go(x, y) {
        if (this.film.classList.contains('on')) return;
        const column = clamp(this.at % 4 + x, 0, 3), row = clamp((this.at >> 2) + y, 0, 1);
        this.select(row * 4 + column);
    },

    // The film grows out of its tile
    open() {
        if (this.finger) this.trail.push([...this.finger, performance.now(), true]);
        if (this.film.classList.contains('on')) return;
        const tile = this.tiles[this.at];
        tile.classList.add('pressed');
        setTimeout(() => tile.classList.remove('pressed'), 180);
        this.film.style.transformOrigin = `${6 + this.at % 4 * 29}% ${this.at < 4 ? 40 : 92}%`;
        $('.tv-picture', this.film).replaceChildren(tile.cloneNode(true));
        $('b', this.film).textContent = this.films[this.at][0];
        this.film.classList.add('on');
    },

    close() {
        this.film.classList.remove('on');
    },

    press(key) {
        const button = $(`[data-tv=${key}]`, this.app);
        button.classList.add('pressed');
        setTimeout(() => button.classList.remove('pressed'), 180);
        if (key === 'speak') return this.speak();
        this.close();
        if (key === 'home') this.select(0);
    },

    // Another film than the one that is selected
    async speak() {
        const token = this.isListening = {}, next = (this.at + 3) % this.films.length, heard = $('span', this.speech), found = $('span', this.find);
        heard.textContent = found.textContent = '';
        this.close();
        this.speech.classList.add('on');
        this.find.classList.add('on');
        await sleep(900);
        for (const word of this.films[next][0].split(' ')) {
            if (this.isListening !== token) return;
            heard.textContent = found.textContent = `${found.textContent} ${word}`.trim();
            await sleep(330);
        }
        await sleep(600);
        if (this.isListening !== token) return;
        this.hush();
        this.select(next);
        this.open();
    },

    hush() {
        this.isListening = null;
        this.speech.classList.remove('on');
        this.find.classList.remove('on');
        $('span', this.find).textContent = '';
    },

    async swipe(x, y) {
        const {width, height} = this.pad.getBoundingClientRect(), begin = performance.now();
        for (let t = 0, hasMoved = false; t < 1;) {
            await new Promise(requestAnimationFrame);
            if (this.isBusy()) return;
            t = clamp((performance.now() - begin) / 420);
            this.touch(width * (.5 + x * .32 * (ease(t) * 2 - 1)), height * (.45 + y * .22 * (ease(t) * 2 - 1)));
            if (t < .45 || hasMoved) continue;
            this.go(x, y);
            hasMoved = true;
        }
        this.finger = null;
    },

    async play() {
        const tap = () => { this.trail.push([this.pad.clientWidth / 2, this.pad.clientHeight * .45, performance.now(), true]); this.open(); };
        const steps = [[900, () => this.swipe(1, 0)], [450, () => this.swipe(1, 0)], [450, () => this.swipe(0, 1)], [700, tap], [2300, () => this.press('back')], [1100, () => this.press('speak')], [5600, () => this.press('home')]];
        for (let i = 0; ; i = (i + 1) % steps.length) {
            await sleep(steps[i][0]);
            while (this.isBusy()) {
                if (Date.now() - (this.used || 0) >= 9000) this.finger = null;
                await sleep(500);
                i = 0;
            }
            if (i === 0) {
                this.close();
                if (this.at) this.select(0);
            }
            await steps[i][1]();
        }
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

// A profile picture to try
for (const button of $$('[data-face]')) button.addEventListener('click', _ => {
    for (const other of $$('[data-face]')) other.setAttribute('aria-pressed', other === button);
    for (const image of $$('.face-page img')) {
        image.src = `images/faces/${button.dataset.face}.svg`;
        if (!isCalm && !image.matches('.face-glow')) image.animate([{opacity: 0, transform: 'scale(.6) rotate(-8deg)'}, {opacity: 1, transform: 'scale(1.070) rotate(1deg)', offset: .6}, {transform: 'none'}], {duration: 420, easing: 'cubic-bezier(.2, .8, .3, 1)'});
    }
});

openLink();
demo.start();
sofa.start();
thread.measure();
addEventListener('resize', _ => thread.measure());
addEventListener('load', _ => thread.measure());
document.fonts?.ready.then(_ => thread.measure());
new ResizeObserver(_ => thread.measure()).observe(document.body);

function frame(time) {
    thread.draw(time);
    flight.draw(time);
    demo.draw();
    sofa.draw();
    if (!isCalm) requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
if (isCalm) for (const type of ['scroll', 'resize', 'load']) addEventListener(type, _ => requestAnimationFrame(frame));
