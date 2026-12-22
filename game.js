(() => {
  'use strict';

  // ============================================================
  //  КОНСТАНТЫ
  // ============================================================
  const CONFIG = {
    duration: 180,
    startBudget: 100,
    slivCost: 10,
    leadHeal: 4,
    offerDuration: 8,
    offerMax: 10,
    comboStep: 4,
    maxMult: 5,
    clickBase: 10,
    leadBase: 100,
    offerBase: 20,
    keySpeed: 660,
  };

  const PHASES = [
    {
      at: 0, end: 60, name: 'Разогрев',
      sub: 'Клики и первые заявки. Привыкайте к темпу.',
      spawn: [0.72, 0.90], speed: [155, 205],
      weights: { click: 70, lead: 10, offer: 5, sliv: 15 },
    },
    {
      at: 60, end: 120, name: 'Аукцион',
      sub: 'Скорость выше, бонусов больше. Держите серию.',
      spawn: [0.46, 0.60], speed: [235, 295],
      weights: { click: 60, lead: 13, offer: 6, sliv: 21 },
    },
    {
      at: 120, end: 180, name: 'Ночь распродаж',
      sub: 'Максимальный темп. Ловите заявки и офферы!',
      spawn: [0.30, 0.42], speed: [320, 405],
      weights: { click: 57, lead: 14, offer: 7, sliv: 22 },
    },
  ];

  // На 2-й и 3-й минуте сверху падает «бонусный дождь» — только хорошие токены.
  const BONUS_WAVES = {
    1: ['offer', 'lead', 'click', 'lead', 'click'],
    2: ['offer', 'lead', 'offer', 'lead', 'click', 'lead', 'click'],
  };

  const RANKS = [
    { min: 0, title: 'Юнга аукциона', phrase: 'Первая смена — для разгона. Клики уже в руках, заявки догонят.' },
    { min: 5000, title: 'Таргетолог со стажем', phrase: 'Серия держится, бюджет в плюсе. Уже похоже на хороший отчёт.' },
    { min: 15000, title: 'Ведьма трафика', phrase: 'Директ слушается, заявки идут рекой. Красивая смена.' },
    { min: 28000, title: 'Легенда ночной распродажи', phrase: 'Такой смене позавидует сам аукцион. Магия в чистом виде.' },
  ];

  const TOKEN_DEFS = {
    click: { r: 23 },
    lead: { r: 29 },
    offer: { r: 26 },
    sliv: { r: 27 },
  };

  const TOKEN_COLORS = {
    click: ['#FF3D6E', '#FF8FAE', '#FFD0DC'],
    lead: ['#FFD166', '#FFE7A3', '#FF9F43'],
    offer: ['#C7A5EA', '#EADBFF', '#FF8FAE'],
    sliv: ['#FF7A59', '#5A1424', '#FFB09C'],
  };

  const COLORS = {
    orange: '#FF7A59',
    lilac: '#C7A5EA',
    gold: '#FFD166',
    pink: '#FF3D6E',
    rose: '#FF8FAE',
  };

  const STORE_BEST = 'vedma-trafika-best-v1';
  const STORE_SOUND = 'vedma-trafika-sound-v1';
  const STORE_STATS = 'vedma-trafika-stats-v1';
  const TAU = Math.PI * 2;
  const DEBUG = new URLSearchParams(location.search).has('debug');

  // ============================================================
  //  УТИЛИТЫ
  // ============================================================
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];

  function fmt(n) {
    const v = Math.round(n);
    const sign = v < 0 ? '−' : '';
    return sign + String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  }

  function fmtClock(seconds) {
    const s = Math.max(0, Math.ceil(seconds - 1e-6));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
  }

  function readStore(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }

  function writeStore(key, value) {
    try { localStorage.setItem(key, value); } catch (e) { /* играем без сохранения */ }
  }

  function getRank(score) {
    let idx = 0;
    for (let i = 0; i < RANKS.length; i++) if (score >= RANKS[i].min) idx = i;
    return { level: idx, title: RANKS[idx].title, phrase: RANKS[idx].phrase };
  }

  // ============================================================
  //  DOM
  // ============================================================
  const $ = (id) => document.getElementById(id);
  const app = $('app');
  const arena = $('arena');
  const canvas = $('game');
  const ctx = canvas.getContext('2d');

  const el = {
    score: $('score'), leads: $('leads'), timer: $('timer'), timerBox: $('timerBox'),
    phaseName: $('phaseName'), budgetBox: $('budgetBox'), budgetBar: $('budgetBar'),
    budgetFill: $('budgetFill'), budgetNum: $('budgetNum'),
    comboChip: $('comboChip'), comboMult: $('comboMult'),
    comboChipPips: Array.from(document.querySelectorAll('#comboChip .combo__pips i')),
    phaseSegs: Array.from(document.querySelectorAll('#phaseBar .phasebar__seg')),
    phaseFills: Array.from(document.querySelectorAll('#phaseBar .phasebar__seg i')),
    banner: $('phaseBanner'), bannerStep: $('bannerStep'), bannerTitle: $('bannerTitle'), bannerSub: $('bannerSub'),
    offerChip: $('offerChip'), offerTime: $('offerTime'),
    trackChip: $('trackChip'), trackName: $('trackName'),
    controlHint: $('controlHint'), skipShowBtn: $('skipShowBtn'),
    menuScreen: $('menuScreen'), pauseScreen: $('pauseScreen'), resultScreen: $('resultScreen'),
    statsScreen: $('statsScreen'), statsOpenBtn: $('statsOpenBtn'), statsBadge: $('statsBadge'),
    statsCloseBtn: $('statsCloseBtn'), statsPlayBtn: $('statsPlayBtn'), statsBackBtn: $('statsBackBtn'),
    statsEmpty: $('statsEmpty'), statsData: $('statsData'),
    statsWins: $('statsWins'), statsWinsSub: $('statsWinsSub'), statsRateFill: $('statsRateFill'),
    statsStreak: $('statsStreak'), statsBestScore: $('statsBestScore'), statsBestRank: $('statsBestRank'),
    statsSessions: $('statsSessions'), statsLeads: $('statsLeads'), statsClicks: $('statsClicks'),
    statsOffers: $('statsOffers'), statsHistory: $('statsHistory'),
    menuBest: $('menuBest'),
    startBtn: $('startBtn'), pauseBtn: $('pauseBtn'), resumeBtn: $('resumeBtn'),
    restartBtn: $('restartBtn'), pauseMenuBtn: $('pauseMenuBtn'),
    againBtn: $('againBtn'), menuBtn: $('menuBtn'),
    resultKicker: $('resultKicker'), resultScore: $('resultScore'), resultRank: $('resultRank'),
    resultPhrase: $('resultPhrase'), newRecord: $('newRecord'), resultBest: $('resultBest'),
    statLeads: $('statLeads'), statClicks: $('statClicks'), statMult: $('statMult'),
    statSlivs: $('statSlivs'), statBudget: $('statBudget'),
    live: $('live'),
  };
  const soundButtons = Array.from(document.querySelectorAll('.js-sound'));

  // ============================================================
  //  СОСТОЯНИЕ
  // ============================================================
  const rmQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  let W = 0, H = 0, DPR = 1, SCALE = 1, TOKEN_SCALE = 1;
  let lastTs = 0;
  let bannerTimeout = 0;
  let scoreAnimId = 0;
  let nextTokenId = 1;
  let sprites = {};

  const state = {
    mode: 'menu', // menu | intermission | playing | paused | result
    roundId: 0,
    attractT: 0,
    intermission: null,
    statsOpen: false,

    duration: CONFIG.duration,
    timeLeft: CONFIG.duration,
    elapsed: 0,
    phaseIndex: 0,

    score: 0, leads: 0, clicks: 0, offers: 0, slivs: 0, missedLeads: 0, caught: 0,
    combo: 0, bestCombo: 0, maxMult: 1,
    budget: CONFIG.startBudget,
    offerTime: 0,

    tokens: [], particles: [], floaters: [], rings: [],
    spawnTimer: 1.0,
    forced: [],
    shake: 0, flash: 0,

    catcher: { x: 0, y: 0, w: 150, h: 75, targetX: 0, squash: 0, glow: 0, hurt: 0 },
    keys: { left: false, right: false },
    inputMode: 'pointer',
    pointerX: null,

    best: 0,
    soundOn: true,
    reducedMotion: !!(rmQuery && rmQuery.matches),
    hintHidden: true,
    lastTickSec: 0,
  };

  // ============================================================
  //  ЗВУК (WebAudio, без файлов)
  // ============================================================
  const Sound = (() => {
    let audio = null;
    let master = null;
    let limiter = null;
    const MASTER = 0.62;

    function ensure() {
      if (!state.soundOn) return null;
      try {
        if (!audio) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return null;
          audio = new AC();
          master = audio.createGain();
          master.gain.value = MASTER;
          limiter = audio.createDynamicsCompressor();
          limiter.threshold.value = -16;
          limiter.knee.value = 16;
          limiter.ratio.value = 3.2;
          limiter.attack.value = 0.004;
          limiter.release.value = 0.2;
          master.connect(limiter);
          limiter.connect(audio.destination);
        }
        if (audio.state === 'suspended') audio.resume();
        return audio;
      } catch (e) {
        return null;
      }
    }

    function setEnabled(on) {
      if (!audio) { if (on) ensure(); return; }
      try {
        const now = audio.currentTime;
        master.gain.cancelScheduledValues(now);
        master.gain.setTargetAtTime(on ? MASTER : 0.0001, now, 0.02);
        if (on && audio.state === 'suspended') audio.resume();
      } catch (e) { /* тишина */ }
    }

    function tone(freq, dur, type = 'sine', vol = 0.05, when = 0, slideTo = null) {
      const c = ensure();
      if (!c) return;
      try {
        const t0 = c.currentTime + Math.max(0, when);
        const o = c.createOscillator();
        const g = c.createGain();
        o.type = type;
        o.frequency.setValueAtTime(Math.max(20, freq), t0);
        if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        o.connect(g);
        g.connect(master);
        o.start(t0);
        o.stop(t0 + dur + 0.04);
      } catch (e) { /* тишина */ }
    }

    function noise(dur, vol = 0.1, when = 0, cutoff = 420) {
      const c = ensure();
      if (!c) return;
      try {
        const len = Math.max(1, Math.floor(c.sampleRate * dur));
        const buf = c.createBuffer(1, len, c.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        const src = c.createBufferSource();
        src.buffer = buf;
        const f = c.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.setValueAtTime(cutoff, c.currentTime);
        const g = c.createGain();
        const t0 = c.currentTime + when;
        g.gain.setValueAtTime(vol, t0);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        src.connect(f); f.connect(g); g.connect(master);
        src.start(t0);
        src.stop(t0 + dur + 0.02);
      } catch (e) { /* тишина */ }
    }

    return {
      ensure, setEnabled,
      getContext() { return audio; },
      getMaster() { return master; },
      ui() { tone(660, 0.05, 'triangle', 0.025); },
      start() {
        [392, 523.25, 659.25].forEach((f, i) => tone(f, 0.16, 'triangle', 0.04, i * 0.07));
      },
      click(combo) {
        const step = Math.min(combo, 12);
        tone(540 + step * 16, 0.055, 'triangle', 0.032);
        tone(1080 + step * 26, 0.035, 'sine', 0.012, 0.012);
      },
      lead() {
        [659.25, 880, 1318.5].forEach((f, i) => tone(f, 0.15, 'triangle', 0.05, i * 0.065));
        tone(2637, 0.18, 'sine', 0.018, 0.16);
      },
      offer() {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, 0.11, 'sine', 0.05, i * 0.055));
        tone(1568, 0.22, 'sine', 0.02, 0.18);
      },
      combo(level) {
        tone(660 + level * 110, 0.12, 'sine', 0.03, 0.02);
        tone(990 + level * 110, 0.16, 'sine', 0.02, 0.07);
      },
      sliv() {
        tone(175, 0.3, 'sawtooth', 0.06, 0, 58);
        noise(0.24, 0.13, 0, 340);
        tone(70, 0.22, 'sine', 0.06, 0, 42);
      },
      missLead() {
        tone(330, 0.12, 'sine', 0.028);
        tone(247, 0.18, 'sine', 0.024, 0.09);
      },
      phase() {
        [392, 523.25, 659.25].forEach((f, i) => tone(f, 0.42, 'sine', 0.025, i * 0.06));
      },
      wave() {
        [783.99, 987.77, 1174.66, 1567.98].forEach((f, i) => tone(f, 0.14, 'sine', 0.028, i * 0.06));
      },
      tick() { tone(880, 0.045, 'sine', 0.026); },
      offerEnd() {
        tone(587.33, 0.1, 'sine', 0.025);
        tone(440, 0.16, 'sine', 0.022, 0.08);
      },
      finish(reason, record) {
        const happy = reason === 'time' || record;
        const notes = happy ? [523.25, 659.25, 783.99, 1046.5] : [440, 392, 329.63, 261.63];
        notes.forEach((f, i) => tone(f, 0.2, reason === 'budget' && !record ? 'sine' : 'triangle', 0.042, i * 0.12));
        if (happy) tone(1568, 0.45, 'sine', 0.024, 0.5);
      },
    };
  })();

  // ============================================================
  //  МУЗЫКА: три оригинальных бита (WebAudio, без файлов)
  //  «Первый чек» → «Ставки выше» → «Ночь распродаж»
  // ============================================================
  const TRACKS = [
    {
      name: 'Первый чек', bpm: 84, swing: 0.16, level: 1,
      chords: [[57, 60, 64, 67], [53, 57, 60, 64], [52, 55, 59, 60], [50, 55, 59, 62]],
      roots: [45, 41, 36, 43],
      kick: [[0, 7, 10], [0, 7, 10, 14], [0, 3, 7, 10], [0, 7, 10, 13]],
      snare: [[4, 12], [4, 12], [4, 12], [4, 12]],
      clap: [[], [], [], []],
      hat: [[0, 2, 4, 6, 8, 10, 12, 14], [0, 2, 4, 6, 8, 10, 12], [0, 2, 4, 6, 8, 10, 12, 14], [0, 2, 4, 6, 8, 10, 12]],
      ghostHat: [[3, 11], [3, 11, 15], [3, 7, 11], [3, 7, 11, 15]],
      openHat: [[], [14], [], [14]],
      bass: [
        [[0, 0, 5, 1], [7, 0, 2, 0.7], [10, 7, 3, 0.85], [14, 12, 2, 0.55]],
        [[0, 0, 5, 1], [7, 0, 2, 0.7], [10, 7, 3, 0.85], [14, 12, 2, 0.55]],
        [[0, 0, 5, 1], [7, 0, 2, 0.7], [10, 7, 3, 0.85], [14, 12, 2, 0.55]],
        [[0, 0, 4, 1], [6, 0, 2, 0.7], [10, 7, 3, 0.85], [14, 12, 2, 0.55]],
      ],
      keys: [
        [[0, 5, 1], [10, 3, 0.55]],
        [[0, 5, 1], [10, 3, 0.55]],
        [[0, 5, 1], [10, 3, 0.55]],
        [[0, 5, 1], [10, 3, 0.55]],
      ],
      lead: [
        [[6, 76, 2, 0.7], [14, 72, 2, 0.55]],
        [[6, 72, 2, 0.7], [14, 69, 2, 0.55]],
        [[6, 76, 2, 0.7], [14, 79, 2, 0.55]],
        [[6, 74, 2, 0.7], [10, 71, 2, 0.55]],
      ],
    },
    {
      name: 'Ставки выше', bpm: 90, swing: 0.12, level: 1,
      chords: [[53, 57, 60, 64], [58, 62, 65, 69], [55, 58, 62, 65], [57, 61, 64, 67]],
      roots: [38, 46, 43, 45],
      kick: [[0, 3, 7, 10], [0, 6, 10, 14], [0, 3, 7, 10, 13], [0, 7, 10, 12, 14]],
      snare: [[4, 12], [4, 12], [4, 12], [4, 12]],
      clap: [[12], [12], [12], [12]],
      hat: [[0, 2, 4, 6, 8, 10, 12, 14], [0, 2, 3, 4, 6, 8, 10, 12], [0, 2, 4, 6, 8, 10, 11, 12], [0, 2, 3, 4, 6, 8, 10, 12]],
      ghostHat: [[7, 15], [7, 15], [3, 7, 15], [3, 7, 15]],
      openHat: [[], [14], [14], [14]],
      bass: [
        [[0, 0, 3, 1], [3, 0, 3, 0.65], [7, 0, 2, 0.7], [10, 7, 3, 0.85], [13, 0, 2, 0.6]],
        [[0, 0, 3, 1], [3, 0, 3, 0.65], [7, 0, 2, 0.7], [10, 7, 3, 0.85], [13, 0, 2, 0.6]],
        [[0, 0, 3, 1], [3, 0, 3, 0.65], [7, 0, 2, 0.7], [10, 7, 3, 0.85], [13, 0, 2, 0.6]],
        [[0, 0, 3, 1], [3, 0, 3, 0.65], [7, 0, 2, 0.7], [10, 7, 3, 0.85], [13, 0, 2, 0.6]],
      ],
      keys: [
        [[0, 4, 1], [6, 2, 0.5], [10, 4, 0.8]],
        [[0, 4, 1], [6, 2, 0.5], [10, 4, 0.8]],
        [[0, 4, 1], [6, 2, 0.5], [10, 4, 0.8]],
        [[0, 4, 1], [6, 2, 0.5], [10, 4, 0.8]],
      ],
      lead: [
        [[6, 74, 2, 0.6], [10, 77, 1, 0.5], [14, 81, 2, 0.55]],
        [[6, 74, 2, 0.6], [10, 77, 2, 0.55], [14, 79, 2, 0.55]],
        [[6, 79, 2, 0.6], [10, 77, 1, 0.5], [14, 74, 2, 0.55]],
        [[6, 76, 2, 0.6], [10, 81, 1, 0.55], [14, 79, 2, 0.55]],
      ],
    },
    {
      name: 'Ночь распродаж', bpm: 98, swing: 0.07, level: 0.95,
      chords: [[52, 55, 59, 62], [48, 52, 55, 59], [50, 55, 59, 62], [50, 54, 57, 60]],
      roots: [40, 36, 43, 38],
      kick: [[0, 4, 7, 10, 12], [0, 4, 6, 8, 11, 14], [0, 4, 7, 10, 12], [0, 4, 6, 8, 10, 12, 15]],
      snare: [[4, 12], [4, 12], [4, 12], [4, 12]],
      clap: [[12], [4, 12], [12], [4, 12]],
      hat: [[0, 4, 8, 12], [0, 4, 8, 12], [0, 4, 8, 12], [0, 4, 8, 12]],
      ghostHat: [[1, 3, 5, 7, 9, 11, 13, 15], [1, 3, 5, 7, 9, 11, 13, 15], [1, 3, 5, 7, 9, 11, 13, 15], [1, 3, 5, 7, 9, 11, 13, 15]],
      openHat: [[2, 6, 10, 14], [2, 6, 10, 14], [2, 6, 10, 14], [2, 6, 10, 14]],
      bass: [
        [[0, 0, 2, 1], [2, 0, 2, 0.6], [4, 0, 2, 0.85], [6, 0, 2, 0.6], [8, 0, 2, 0.95], [10, 0, 2, 0.6], [12, 7, 2, 0.8], [14, 12, 2, 0.65]],
        [[0, 0, 2, 1], [2, 0, 2, 0.6], [4, 0, 2, 0.85], [6, 0, 2, 0.6], [8, 0, 2, 0.95], [10, 0, 2, 0.6], [12, 7, 2, 0.8], [14, 12, 2, 0.65]],
        [[0, 0, 2, 1], [2, 0, 2, 0.6], [4, 0, 2, 0.85], [6, 0, 2, 0.6], [8, 0, 2, 0.95], [10, 0, 2, 0.6], [12, 7, 2, 0.8], [14, 12, 2, 0.65]],
        [[0, 0, 2, 1], [2, 0, 2, 0.6], [4, 0, 2, 0.85], [6, 0, 2, 0.6], [8, 0, 2, 0.95], [10, 0, 2, 0.6], [12, 7, 2, 0.8], [14, 12, 2, 0.65]],
      ],
      keys: [
        [[0, 3, 1], [6, 2, 0.5], [10, 3, 0.75], [14, 2, 0.5]],
        [[0, 3, 1], [6, 2, 0.5], [10, 3, 0.75], [14, 2, 0.5]],
        [[0, 3, 1], [6, 2, 0.5], [10, 3, 0.75], [14, 2, 0.5]],
        [[0, 3, 1], [6, 2, 0.5], [10, 3, 0.75], [14, 2, 0.5]],
      ],
      lead: [
        [[0, 76, 2, 0.55], [4, 79, 1, 0.5], [6, 81, 2, 0.6], [12, 83, 2, 0.55], [14, 81, 1, 0.5]],
        [[2, 79, 2, 0.55], [6, 76, 2, 0.55], [10, 79, 1, 0.5], [12, 81, 2, 0.6], [14, 83, 1, 0.5]],
        [[0, 83, 2, 0.55], [4, 81, 1, 0.5], [6, 79, 2, 0.6], [10, 81, 1, 0.5], [12, 83, 2, 0.55], [14, 86, 2, 0.6]],
        [[0, 83, 2, 0.55], [4, 81, 1, 0.5], [6, 79, 2, 0.55], [10, 81, 1, 0.5], [12, 83, 2, 0.55], [14, 76, 2, 0.6]],
      ],
    },
  ];

  const Music = (() => {
    let ctx = null, bus = null, timer = 0, nextStepTime = 0, step = 0, activeIndex = -1, running = false;
    let noiseCache = null;

    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

    function getNoise(c) {
      if (noiseCache && noiseCache.ctx === c) return noiseCache.buf;
      const len = Math.floor(c.sampleRate * 1);
      const buf = c.createBuffer(1, len, c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      noiseCache = { ctx: c, buf };
      return buf;
    }

    function noiseHit(c, dest, t, dur, vol, type, freq, q = 0.8) {
      try {
        const src = c.createBufferSource();
        src.buffer = getNoise(c);
        src.playbackRate.value = rand(0.92, 1.08);
        const f = c.createBiquadFilter();
        f.type = type;
        f.frequency.setValueAtTime(freq, t);
        f.Q.value = q;
        const g = c.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        src.connect(f); f.connect(g); g.connect(dest);
        src.start(t, rand(0, 0.5));
        src.stop(t + dur + 0.02);
      } catch (e) { /* тишина */ }
    }

    function kick(c, dest, t, vol) {
      try {
        const o = c.createOscillator(), g = c.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(155, t);
        o.frequency.exponentialRampToValueAtTime(46, t + 0.11);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
        o.connect(g); g.connect(dest);
        o.start(t); o.stop(t + 0.28);
      } catch (e) { /* тишина */ }
      noiseHit(c, dest, t, 0.016, vol * 0.22, 'highpass', 1500, 0.7);
    }

    function snare(c, dest, t, vol) {
      noiseHit(c, dest, t, 0.15, vol, 'bandpass', 1900, 0.7);
      try {
        const o = c.createOscillator(), g = c.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(185, t);
        o.frequency.exponentialRampToValueAtTime(112, t + 0.07);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(vol * 0.55, t + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
        o.connect(g); g.connect(dest);
        o.start(t); o.stop(t + 0.12);
      } catch (e) { /* тишина */ }
    }

    function clap(c, dest, t, vol) {
      noiseHit(c, dest, t, 0.035, vol * 0.55, 'bandpass', 1350, 1.1);
      noiseHit(c, dest, t + 0.012, 0.035, vol * 0.6, 'bandpass', 1350, 1.1);
      noiseHit(c, dest, t + 0.025, 0.13, vol, 'bandpass', 1400, 1.0);
    }

    function hat(c, dest, t, vol, open) {
      noiseHit(c, dest, t, open ? 0.16 : 0.032, vol, 'highpass', open ? 6200 : 7400, 0.6);
    }

    function bassNote(c, dest, freq, t, dur, vol) {
      try {
        const o = c.createOscillator(), sub = c.createOscillator();
        const f = c.createBiquadFilter(), g = c.createGain(), sg = c.createGain();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(freq, t);
        sub.type = 'sine';
        sub.frequency.setValueAtTime(freq, t);
        sg.gain.value = 0.6;
        f.type = 'lowpass';
        f.frequency.setValueAtTime(620, t);
        f.frequency.exponentialRampToValueAtTime(210, t + dur);
        f.Q.value = 1.1;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(f); f.connect(g);
        sub.connect(sg); sg.connect(g);
        g.connect(dest);
        o.start(t); sub.start(t);
        o.stop(t + dur + 0.03); sub.stop(t + dur + 0.03);
      } catch (e) { /* тишина */ }
    }

    function keysNote(c, dest, freq, t, dur, vol) {
      try {
        const car = c.createOscillator(), mod = c.createOscillator();
        const mg = c.createGain(), g = c.createGain();
        car.type = 'sine';
        car.frequency.setValueAtTime(freq, t);
        mod.type = 'sine';
        mod.frequency.setValueAtTime(freq * 2, t);
        mg.gain.setValueAtTime(freq * 0.85, t);
        mg.gain.exponentialRampToValueAtTime(Math.max(1, freq * 0.12), t + 0.2);
        mod.connect(mg); mg.connect(car.frequency);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.012);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * 0.42), t + 0.15);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        car.connect(g); g.connect(dest);
        car.start(t); mod.start(t);
        car.stop(t + dur + 0.05); mod.stop(t + dur + 0.05);
      } catch (e) { /* тишина */ }
    }

    function leadNote(c, dest, freq, t, dur, vol) {
      try {
        const o = c.createOscillator(), o2 = c.createOscillator();
        const g = c.createGain(), g2 = c.createGain();
        o.type = 'triangle';
        o.frequency.setValueAtTime(freq, t);
        o2.type = 'sine';
        o2.frequency.setValueAtTime(freq * 2, t);
        g2.gain.value = 0.22;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.01);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol * 0.36), t + 0.12);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g); o2.connect(g2); g2.connect(g); g.connect(dest);
        o.start(t); o2.start(t);
        o.stop(t + dur + 0.04); o2.stop(t + dur + 0.04);
      } catch (e) { /* тишина */ }
    }

    function scheduleStep(c, dest, track, idx, t, stepDur) {
      const bar = Math.floor(idx / 16) % 4;
      const s = idx % 16;
      const at = t + ((s % 2 === 1) ? track.swing * stepDur : 0);
      const lvl = track.level || 1;

      if (track.kick[bar].includes(s)) kick(c, dest, at, 0.46 * lvl);
      if (track.snare[bar].includes(s)) snare(c, dest, at, 0.19 * lvl);
      if (track.clap[bar].includes(s)) clap(c, dest, at, 0.13 * lvl);
      if (track.openHat[bar].includes(s)) hat(c, dest, at, 0.074 * lvl, true);
      else if (track.hat[bar].includes(s)) hat(c, dest, at, 0.056 * lvl, false);
      if (track.ghostHat[bar].includes(s)) hat(c, dest, at, 0.025 * lvl, false);

      for (const ev of track.keys[bar]) {
        if (ev[0] !== s) continue;
        const dur = ev[1] * stepDur + 0.28;
        track.chords[bar].forEach((m, i) => keysNote(c, dest, mtof(m), at + i * 0.012, dur, 0.058 * ev[2] * lvl));
      }
      for (const ev of track.bass[bar]) {
        if (ev[0] !== s) continue;
        bassNote(c, dest, mtof(track.roots[bar] + ev[1]), at, Math.max(0.12, ev[2] * stepDur * 0.92), 0.17 * ev[3] * lvl);
      }
      for (const ev of track.lead[bar]) {
        if (ev[0] !== s) continue;
        leadNote(c, dest, mtof(ev[1]), at, Math.max(0.16, ev[2] * stepDur + 0.08), 0.047 * ev[3] * lvl);
      }
    }

    function scheduler() {
      if (!running || !ctx || !bus) return;
      const track = TRACKS[activeIndex];
      if (!track) return;
      const stepDur = 60 / track.bpm / 4;
      if (nextStepTime < ctx.currentTime - 0.08) nextStepTime = ctx.currentTime + 0.04;
      let guard = 0;
      while (nextStepTime < ctx.currentTime + 0.14 && guard < 12) {
        scheduleStep(ctx, bus, track, step, nextStepTime, stepDur);
        step++;
        nextStepTime += stepDur;
        guard++;
      }
    }

    function start(index) {
      const c = Sound.ensure();
      if (!c) return;
      ctx = c;
      if (!bus || bus.context !== c) {
        bus = c.createGain();
        bus.gain.value = 0.0001;
        bus.connect(Sound.getMaster());
      }
      activeIndex = clamp(Math.round(index) || 0, 0, TRACKS.length - 1);
      step = 0;
      const now = c.currentTime;
      nextStepTime = now + 0.07;
      try {
        bus.gain.cancelScheduledValues(now);
        bus.gain.setValueAtTime(0.0001, now);
        bus.gain.linearRampToValueAtTime(1.5, now + 0.3);
      } catch (e) { /* ок */ }
      if (!running) {
        running = true;
        timer = window.setInterval(scheduler, 25);
      }
      scheduler();
    }

    function setTrack(index) {
      if (!running || !ctx) return;
      const next = clamp(Math.round(index) || 0, 0, TRACKS.length - 1);
      if (next === activeIndex) return;
      activeIndex = next;
      step = 0;
      nextStepTime = ctx.currentTime + 0.06;
      scheduler();
    }

    function stop(fade = 0.18) {
      running = false;
      if (timer) { clearInterval(timer); timer = 0; }
      if (bus && ctx) {
        try {
          const now = ctx.currentTime;
          if (typeof bus.gain.cancelAndHoldAtTime === 'function') bus.gain.cancelAndHoldAtTime(now);
          else { bus.gain.cancelScheduledValues(now); bus.gain.setValueAtTime(1.5, now); }
          bus.gain.linearRampToValueAtTime(0.0001, now + Math.max(0.03, fade));
        } catch (e) { /* ок */ }
      }
    }

    async function renderOffline(trackIndex, seconds = 8) {
      const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (!OAC) return null;
      const c = new OAC(2, Math.ceil(44100 * seconds), 44100);
      const dest = c.createGain();
      dest.gain.value = 0.62;
      dest.connect(c.destination);
      const track = TRACKS[trackIndex];
      const stepDur = 60 / track.bpm / 4;
      let idx = 0;
      for (let t = 0.05; t < seconds - 0.2; t += stepDur, idx++) scheduleStep(c, dest, track, idx, t, stepDur);
      const buf = await c.startRendering();
      let peak = 0, sum = 0, n = 0;
      for (let ch = 0; ch < buf.numberOfChannels; ch++) {
        const d = buf.getChannelData(ch);
        for (let i = 0; i < d.length; i += 2) {
          const v = d[i];
          const a = Math.abs(v);
          if (a > peak) peak = a;
          sum += v * v;
          n++;
        }
      }
      return { peak: +peak.toFixed(3), rms: +Math.sqrt(sum / Math.max(1, n)).toFixed(3) };
    }

    return {
      start, setTrack, stop, renderOffline,
      get info() { return { running, activeIndex, step, track: TRACKS[activeIndex] ? TRACKS[activeIndex].name : null }; },
    };
  })();

  // ============================================================
  //  СПРАЙТЫ ТОКЕНОВ
  // ============================================================
  const SPR = 192;
  const SPR_R = 54;

  function hexToRgba(hex, a) {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }

  function starPath(c, cx, cy, outer, inner, points = 4) {
    const start = -Math.PI / 2;
    const step = Math.PI / points;
    c.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const a = start + i * step;
      const r = i % 2 === 0 ? outer : inner;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.closePath();
  }

  function starShape(c, cx, cy, outer, inner, fill, points = 4) {
    starPath(c, cx, cy, outer, inner, points);
    c.fillStyle = fill;
    c.fill();
  }

  function spriteHalo(c, rgb, alpha) {
    const g = c.createRadialGradient(96, 96, 26, 96, 96, 96);
    g.addColorStop(0, `rgba(${rgb},${alpha})`);
    g.addColorStop(0.5, `rgba(${rgb},${alpha * 0.38})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    c.fillStyle = g;
    c.fillRect(0, 0, SPR, SPR);
  }

  function makeSprite(type) {
    const cv = document.createElement('canvas');
    cv.width = SPR * 2;
    cv.height = SPR * 2;
    const c = cv.getContext('2d');
    c.scale(2, 2);
    const cx = 96, cy = 96;

    if (type === 'click') {
      spriteHalo(c, '255,61,110', 0.34);
      c.save();
      c.shadowColor = 'rgba(0,0,0,.42)';
      c.shadowBlur = 15;
      c.shadowOffsetY = 5;
      let g = c.createRadialGradient(cx - 18, cy - 22, 5, cx, cy, 62);
      g.addColorStop(0, '#FF93AD');
      g.addColorStop(0.52, '#FF3D6E');
      g.addColorStop(1, '#D61B51');
      c.fillStyle = g;
      c.beginPath(); c.arc(cx, cy, 54, 0, TAU); c.fill();
      c.restore();
      // блик
      c.save();
      c.globalAlpha = 0.2;
      c.fillStyle = '#FFFFFF';
      c.beginPath(); c.ellipse(cx - 12, cy - 26, 28, 11, -0.45, 0, TAU); c.fill();
      c.restore();
      c.strokeStyle = 'rgba(255,255,255,.48)';
      c.lineWidth = 2.4;
      c.beginPath(); c.arc(cx, cy, 52.8, 0, TAU); c.stroke();
      c.strokeStyle = 'rgba(50,6,22,.14)';
      c.lineWidth = 2;
      c.beginPath(); c.arc(cx, cy, 45, 0, TAU); c.stroke();
      c.fillStyle = '#260711';
      c.font = '800 31px "Inter Tight", "Inter", sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('клик', cx, cy + 2.5);
    }

    if (type === 'lead') {
      spriteHalo(c, '255,209,102', 0.36);
      c.save();
      c.shadowColor = 'rgba(0,0,0,.4)';
      c.shadowBlur = 15;
      c.shadowOffsetY = 5;
      let g = c.createRadialGradient(cx - 18, cy - 24, 4, cx, cy, 64);
      g.addColorStop(0, '#FFF8D6');
      g.addColorStop(0.5, '#FFD166');
      g.addColorStop(1, '#EFA11B');
      c.fillStyle = g;
      c.beginPath(); c.arc(cx, cy, 56, 0, TAU); c.fill();
      c.restore();
      c.save();
      c.globalAlpha = 0.26;
      c.fillStyle = '#FFFFFF';
      c.beginPath(); c.ellipse(cx - 13, cy - 28, 27, 10, -0.45, 0, TAU); c.fill();
      c.restore();
      c.strokeStyle = 'rgba(255,255,255,.62)';
      c.lineWidth = 2.4;
      c.beginPath(); c.arc(cx, cy, 54.8, 0, TAU); c.stroke();
      c.strokeStyle = 'rgba(110,62,0,.15)';
      c.lineWidth = 1.6;
      c.beginPath(); c.arc(cx, cy, 46.5, 0, TAU); c.stroke();
      starShape(c, cx, cy - 19, 11.5, 3.7, '#3B2200');
      c.fillStyle = '#3B2200';
      c.font = '800 25px "Inter Tight", "Inter", sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('заявка', cx, cy + 15.5);
    }

    if (type === 'offer') {
      spriteHalo(c, '199,165,234', 0.38);
      c.save();
      c.translate(cx, cy);
      c.rotate(Math.PI / 4);
      c.shadowColor = 'rgba(0,0,0,.42)';
      c.shadowBlur = 16;
      c.shadowOffsetY = 5;
      let g = c.createLinearGradient(-32, -36, 32, 38);
      g.addColorStop(0, '#F5E9FF');
      g.addColorStop(0.5, '#C7A5EA');
      g.addColorStop(1, '#9563D6');
      c.fillStyle = g;
      c.beginPath();
      if (c.roundRect) c.roundRect(-40, -40, 80, 80, 14); else c.rect(-40, -40, 80, 80);
      c.fill();
      c.restore();
      c.save();
      c.translate(cx, cy);
      c.rotate(Math.PI / 4);
      c.strokeStyle = 'rgba(255,255,255,.56)';
      c.lineWidth = 2.2;
      c.beginPath();
      if (c.roundRect) c.roundRect(-38.8, -38.8, 77.6, 77.6, 13); else c.rect(-38.8, -38.8, 77.6, 77.6);
      c.stroke();
      c.globalAlpha = 0.34;
      c.fillStyle = '#FFFFFF';
      c.beginPath();
      if (c.roundRect) c.roundRect(-27, -31, 22, 6, 3); else c.rect(-27, -31, 22, 6);
      c.fill();
      c.restore();
      c.fillStyle = '#26113D';
      c.font = '900 41px "Inter Tight", "Inter", sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('×2', cx, cy + 2.5);
    }

    if (type === 'sliv') {
      spriteHalo(c, '255,100,75', 0.26);
      c.save();
      c.shadowColor = 'rgba(0,0,0,.45)';
      c.shadowBlur = 14;
      c.shadowOffsetY = 5;
      // печать с зубцами
      c.beginPath();
      const spikes = 12;
      for (let i = 0; i < spikes * 2; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / spikes;
        const r = i % 2 === 0 ? 57 : 50.5;
        const x = cx + Math.cos(a) * r;
        const y = cy + Math.sin(a) * r;
        if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.closePath();
      const g = c.createLinearGradient(cx - 38, cy - 42, cx + 34, cy + 44);
      g.addColorStop(0, '#641B2D');
      g.addColorStop(0.55, '#3B0D1B');
      g.addColorStop(1, '#23060F');
      c.fillStyle = g;
      c.fill();
      c.restore();
      c.strokeStyle = '#FF7A59';
      c.lineWidth = 3.4;
      c.lineJoin = 'round';
      c.stroke();
      c.fillStyle = 'rgba(14,4,10,.5)';
      c.beginPath(); c.arc(cx, cy, 41, 0, TAU); c.fill();
      c.strokeStyle = 'rgba(255,122,89,.3)';
      c.lineWidth = 1.6;
      c.beginPath(); c.arc(cx, cy, 41, 0, TAU); c.stroke();
      c.fillStyle = '#FF9278';
      c.font = '900 40px "Inter Tight", "Inter", sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('−₽', cx, cy + 2.5);
    }

    return cv;
  }

  function buildSprites() {
    sprites = {};
    for (const type of Object.keys(TOKEN_DEFS)) sprites[type] = makeSprite(type);
  }

  // ============================================================
  //  РАЗМЕРЫ И КООРДИНАТЫ
  // ============================================================
  function resizeCanvas() {
    const newW = Math.max(280, Math.round(arena.clientWidth || arena.getBoundingClientRect().width || 800));
    const newH = Math.max(260, Math.round(arena.clientHeight || arena.getBoundingClientRect().height || 600));
    const oldW = W || newW;
    const c = state.catcher;
    const rel = W ? clamp(c.x / oldW, 0, 1) : 0.5;

    W = newW;
    H = newH;
    DPR = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

    SCALE = clamp(H / 660, 0.82, 1.25);
    TOKEN_SCALE = clamp(Math.min(W / 900, H / 660), 0.72, 1.08);

    c.w = Math.round(clamp(W * 0.19, 122, 176));
    c.h = Math.round(c.w * 0.5);
    c.y = Math.round(H - c.h - clamp(H * 0.035, 18, 34));
    const margin = c.w / 2 + 10;
    c.x = clamp(rel * W, margin, W - margin);
    c.targetX = clamp(rel * W, margin, W - margin);

    for (const t of state.tokens) {
      t.baseX = clamp(t.baseX, t.r + 10, W - t.r - 10);
      t.x = t.baseX;
    }
    for (const f of state.floaters) {
      f.x = clamp(f.x, 50, W - 50);
      f.y = clamp(f.y, 20, H - 8);
    }
  }

  // ============================================================
  //  ЧАСТИЦЫ, КОЛЬЦА, ВСПЛЫВАЮЩИЕ ЧИСЛА
  // ============================================================
  function burst(x, y, colors, count, speed = 200, ttl = 0.65) {
    if (state.reducedMotion) count = Math.max(3, Math.ceil(count * 0.4));
    if (state.particles.length > 340) state.particles.splice(0, state.particles.length - 300);
    for (let i = 0; i < count; i++) {
      const a = rand(0, TAU);
      const v = rand(speed * 0.25, speed);
      const life = rand(ttl * 0.55, ttl);
      state.particles.push({
        x, y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v - rand(20, 90),
        gravity: rand(320, 620),
        drag: 2.1,
        life, ttl: life,
        size: rand(2.2, 5.4),
        color: pick(colors),
        shape: Math.random() < 0.42 ? 'star' : (Math.random() < 0.5 ? 'rect' : 'circle'),
        rot: rand(0, TAU),
        vrot: rand(-9, 9),
      });
    }
  }

  function addRing(x, y, color, maxR, ttl = 0.36, startR = 16) {
    state.rings.push({ x, y, color, startR, maxR, life: ttl, ttl });
  }

  function addFloater(text, x, y, color, size = 20, ttl = 0.9) {
    state.floaters.push({
      text, x: clamp(x, 40, Math.max(40, W - 40)), y, color, size, ttl, life: ttl,
      vy: -58, drift: rand(-10, 10),
    });
  }

  function updateEffects(dt) {
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.life -= dt;
      if (p.life <= 0) { state.particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
      const drag = Math.exp(-p.drag * dt);
      p.vx *= drag;
      p.vy *= drag;
      p.rot += p.vrot * dt;
    }
    for (let i = state.floaters.length - 1; i >= 0; i--) {
      const f = state.floaters[i];
      f.life -= dt;
      if (f.life <= 0) { state.floaters.splice(i, 1); continue; }
      f.y += f.vy * dt;
      f.x += f.drift * dt;
      f.vy *= Math.exp(-1.5 * dt);
    }
    for (let i = state.rings.length - 1; i >= 0; i--) {
      const r = state.rings[i];
      r.life -= dt;
      if (r.life <= 0) { state.rings.splice(i, 1); continue; }
      const t = 1 - r.life / r.ttl;
      r.r = lerp(r.startR, r.maxR, 1 - Math.pow(1 - t, 2));
    }
    state.shake = Math.max(0, state.shake - dt * 34);
    state.flash = Math.max(0, state.flash - dt * 2.7);
  }

  // ============================================================
  //  ТОКЕНЫ
  // ============================================================
  function pickType(phase) {
    const w = phase.weights;
    const total = w.click + w.lead + w.offer + w.sliv;
    let roll = Math.random() * total;
    if ((roll -= w.click) < 0) return 'click';
    if ((roll -= w.lead) < 0) return 'lead';
    if ((roll -= w.offer) < 0) return 'offer';
    return 'sliv';
  }

  function spawnToken(type, opts = {}) {
    const def = TOKEN_DEFS[type];
    if (!def) return null;
    const r = def.r * TOKEN_SCALE;
    const margin = r + 14;
    const phase = PHASES[state.phaseIndex] || PHASES[0];

    let baseX;
    if (Number.isFinite(opts.x)) {
      baseX = clamp(opts.x, margin, Math.max(margin, W - margin));
    } else {
      baseX = rand(margin, Math.max(margin, W - margin));
      if (type === 'sliv') {
        // не ставим сливы стеной: ищем место подальше от других сливов в воздухе
        let bestX = baseX, bestScore = -1;
        for (let attempt = 0; attempt < 14; attempt++) {
          const cand = rand(margin, Math.max(margin + 1, W - margin));
          let minDist = Infinity;
          for (const t of state.tokens) {
            if (t.type !== 'sliv') continue;
            const d = Math.abs(t.baseX - cand);
            if (d < minDist) minDist = d;
          }
          const need = r * 4.7;
          if (minDist >= need) { bestX = cand; bestScore = minDist; break; }
          if (minDist > bestScore) { bestScore = minDist; bestX = cand; }
        }
        baseX = bestX;
      }
    }

    const vy = Number.isFinite(opts.vy) ? opts.vy : rand(phase.speed[0], phase.speed[1]) * SCALE;
    const good = type !== 'sliv';
    const swayAmp = opts.swayAmp != null
      ? opts.swayAmp
      : (good ? rand(type === 'click' ? 4 : 5, type === 'click' ? 16 : 12) * TOKEN_SCALE : 0);

    const token = {
      id: nextTokenId++,
      type, r, baseX, x: baseX,
      y: Number.isFinite(opts.y) ? opts.y : -r - 14,
      prevY: Number.isFinite(opts.y) ? opts.y : -r - 14,
      vy,
      age: 0,
      swayAmp,
      swayFreq: rand(1.1, 2.0),
      phase: rand(0, TAU),
      rot: 0,
    };
    state.tokens.push(token);
    return token;
  }

  function comboMult() {
    return 1 + Math.min(CONFIG.maxMult - 1, Math.floor(Math.max(0, state.combo) / CONFIG.comboStep));
  }

  function hideHint() {
    if (state.hintHidden) return;
    state.hintHidden = true;
    el.controlHint.classList.add('is-hidden');
  }

  function updateTokens(dt, attract = false) {
    const c = state.catcher;
    const catchY = c.y + 3;
    for (let i = state.tokens.length - 1; i >= 0; i--) {
      const t = state.tokens[i];
      t.age += dt;
      t.prevY = t.y;
      t.y += t.vy * dt;
      t.x = t.baseX + Math.sin(t.age * t.swayFreq + t.phase) * t.swayAmp;
      if (t.type === 'click') t.rot = Math.sin(t.age * 1.9 + t.phase) * 0.08;
      else if (t.type === 'lead') t.rot = Math.sin(t.age * 1.4 + t.phase) * 0.04;
      else if (t.type === 'offer') t.rot = Math.sin(t.age * 2.2 + t.phase) * 0.05;
      else t.rot = Math.sin(t.age * 1.6 + t.phase) * 0.03;

      const halfHit = c.w * 0.5 + t.r * 0.58;
      const overlapX = Math.abs(t.x - c.x) <= halfHit;
      const crossed = t.prevY + t.r <= catchY && t.y + t.r >= catchY;

      if (overlapX && crossed) {
        state.tokens.splice(i, 1);
        catchToken(t, attract);
        if (!attract && state.mode !== 'playing') return;
        continue;
      }
      if (t.y - t.r > H + 28) {
        state.tokens.splice(i, 1);
        missToken(t, attract);
      }
    }
  }

  function catchToken(t, attract) {
    const c = state.catcher;
    const catchY = c.y;

    if (attract) {
      c.squash = Math.max(c.squash, t.type === 'lead' ? 0.9 : 0.5);
      burst(t.x, catchY - 4, TOKEN_COLORS[t.type], t.type === 'lead' ? 14 : 7, 170, 0.7);
      addRing(t.x, catchY, TOKEN_COLORS[t.type][0], t.type === 'lead' ? 28 : 20, 0.36);
      return;
    }

    const wasMult = comboMult();
    const prevOffer = state.offerTime > 0 ? 2 : 1;

    // ---- СЛИВ БЮДЖЕТА ----
    if (t.type === 'sliv') {
      state.slivs++;
      state.combo = 0;
      state.budget = Math.max(0, state.budget - CONFIG.slivCost);
      state.shake = state.reducedMotion ? 0 : 12;
      state.flash = 1;
      c.hurt = 1;
      c.squash = 1;
      burst(t.x, catchY - 6, TOKEN_COLORS.sliv, 17, 250, 0.8);
      addRing(t.x, catchY, COLORS.orange, 34, 0.35);
      addFloater(`−${CONFIG.slivCost} бюджета`, t.x, catchY - 14, '#FF9A7E', 19, 1.0);
      Sound.sliv();
      if (wasMult !== 1) pop(el.comboChip, 0.88);
      pop(el.budgetBox, 1.07);
      if (state.budget <= 0) finishRound('budget');
      return;
    }

    // ---- ХОРОШИЕ ТОКЕНЫ ----
    let base = 0;
    let big = false;

    if (t.type === 'click') {
      base = CONFIG.clickBase;
      state.clicks++;
      state.combo += 1;
      state.caught++;
      Sound.click(state.combo);
    } else if (t.type === 'lead') {
      base = CONFIG.leadBase;
      state.leads++;
      state.combo += 2;
      state.caught++;
      state.budget = Math.min(CONFIG.startBudget, state.budget + CONFIG.leadHeal);
      big = true;
      Sound.lead();
      pop(el.leads, 1.32);
      addRing(t.x, catchY, COLORS.gold, 52, 0.58, 18);
    } else if (t.type === 'offer') {
      base = CONFIG.offerBase;
      state.offers++;
      state.combo += 1;
      state.caught++;
      state.offerTime = Math.min(CONFIG.offerMax, state.offerTime + CONFIG.offerDuration);
      big = true;
      Sound.offer();
      addRing(t.x, catchY, COLORS.lilac, 44, 0.52, 16);
      addFloater('Оффер ×2', t.x, catchY - 58, '#DCC4FF', 25, 1.2);
      pop(el.offerChip, 1.12);
    }

    const newMult = comboMult();
    const gained = base * newMult * prevOffer;
    state.score += gained;
    state.bestCombo = Math.max(state.bestCombo, state.combo);
    state.maxMult = Math.max(state.maxMult, newMult);

    c.squash = Math.max(c.squash, t.type === 'lead' ? 1 : (t.type === 'offer' ? 0.8 : 0.55));

    const colors = TOKEN_COLORS[t.type];
    burst(
      t.x, catchY - 6, colors,
      t.type === 'lead' ? 24 : (t.type === 'offer' ? 14 : 8),
      t.type === 'lead' ? 300 : 210,
      t.type === 'lead' ? 0.95 : 0.65
    );
    addRing(t.x, catchY, colors[0], t.type === 'lead' ? 32 : (t.type === 'offer' ? 28 : 18), t.type === 'lead' ? 0.42 : 0.3, 14);

    if (t.type === 'click') {
      addFloater(`+${fmt(gained)}`, t.x, catchY - 18, '#FFE5EA', 19, 0.75);
    } else if (t.type === 'lead') {
      addFloater(`+${fmt(gained)}`, t.x, catchY - 20, '#FFE08A', 31, 1.05);
    }
    pop(el.score, big ? 1.13 : 1.045);

    if (newMult > wasMult) {
      pop(el.comboChip, 1.3);
      Sound.combo(newMult);
    }
  }

  function missToken(t, attract) {
    if (attract || t.type !== 'lead') return;
    state.missedLeads++;
    if (state.combo > 0) {
      state.combo = 0;
      addFloater('Заявка ушла — серия сгорела', clamp(t.x, 110, Math.max(110, W - 110)), H - 16, '#FFB1C5', 17, 1.35);
      Sound.missLead();
      pop(el.comboChip, 0.86);
    }
  }

  // ============================================================
  //  ДВИЖЕНИЕ САЙТА-ЛОВУШКИ
  // ============================================================
  function updateCatcher(dt) {
    const c = state.catcher;
    const margin = c.w / 2 + 10;
    const maxTarget = Math.max(margin, W - margin);

    if (state.inputMode === 'keys') {
      const dir = (state.keys.right ? 1 : 0) - (state.keys.left ? 1 : 0);
      if (dir !== 0) c.targetX += dir * CONFIG.keySpeed * SCALE * dt;
    }
    c.targetX = clamp(c.targetX, margin, maxTarget);

    const k = state.reducedMotion ? 1 : 1 - Math.exp(-dt * 22);
    c.x += (c.targetX - c.x) * k;
    c.x = clamp(c.x, margin, maxTarget);

    c.squash = Math.max(0, c.squash - dt * 5.6);
    c.hurt = Math.max(0, c.hurt - dt * 2.8);
    c.glow = state.offerTime > 0 ? Math.min(1, c.glow + dt * 9) : Math.max(0, c.glow - dt * 6);
  }

  function updateAttract(dt) {
    state.attractT += dt;
    const c = state.catcher;

    if (!state.reducedMotion) {
      state.spawnTimer -= dt;
      if (state.spawnTimer <= 0) {
        const roll = Math.random();
        const type = roll < 0.68 ? 'click' : (roll < 0.86 ? 'lead' : 'offer');
        spawnToken(type, { vy: rand(105, 150) * SCALE });
        state.spawnTimer = rand(0.9, 1.4);
      }
    }

    const margin = c.w / 2 + 12;
    c.targetX = state.reducedMotion
      ? W / 2
      : clamp(W / 2 + Math.sin(state.attractT * 0.55) * W * 0.285, margin, Math.max(margin, W - margin));
    c.x += (c.targetX - c.x) * (1 - Math.exp(-dt * (state.reducedMotion ? 20 : 3.2)));
    c.squash = Math.max(0, c.squash - dt * 5.6);
    c.hurt = 0;
    c.glow = 0;

    updateTokens(dt, true);
    updateEffects(dt);
  }

  // ============================================================
  //  ФАЗЫ, ТАЙМЕР, СПАВН
  // ============================================================
  function getPhaseIndex(elapsed) {
    let idx = 0;
    for (let i = 0; i < PHASES.length; i++) {
      if (elapsed >= PHASES[i].at - 1e-6) idx = i;
    }
    return idx;
  }

  function showBanner(index, isStart) {
    const p = PHASES[index];
    el.bannerStep.textContent = `Минута ${index + 1} из ${PHASES.length}`;
    el.bannerTitle.textContent = p.name;
    el.bannerSub.textContent = p.sub;
    el.banner.classList.remove('is-visible');
    void el.banner.offsetWidth;
    el.banner.classList.add('is-visible');
    clearTimeout(bannerTimeout);
    bannerTimeout = window.setTimeout(() => {
      el.banner.classList.remove('is-visible');
    }, isStart ? 2300 : 1900);
  }

  function hideBanner() {
    clearTimeout(bannerTimeout);
    el.banner.classList.remove('is-visible');
  }

  function updatePhaseBarClasses(index) {
    el.phaseSegs.forEach((seg, i) => {
      seg.classList.toggle('is-active', state.mode !== 'menu' && i === index);
      seg.classList.toggle('is-done', state.mode !== 'menu' && i < index);
    });
  }

  // «Бонусный дождь» в начале новой минуты: только заявки, офферы и клики.
  function spawnBonusWave(index) {
    const pattern = BONUS_WAVES[index];
    if (!pattern || !pattern.length) return;
    const phase = PHASES[index];
    const vy = rand(phase.speed[0], phase.speed[1]) * SCALE;
    pattern.forEach((type, i) => {
      const x = W * (0.14 + 0.72 * ((i + 0.5) / pattern.length)) + rand(-18, 18);
      const token = spawnToken(type, { x, y: -44 - i * 64, vy });
      if (token) token.prevY = token.y;
    });
    state.spawnTimer = Math.max(state.spawnTimer, 0.45);
  }

  function enterPhase(index, isStart = false) {
    state.phaseIndex = index;
    app.dataset.phase = String(index);
    updatePhaseBarClasses(index);
    showBanner(index, isStart);
    if (!isStart) {
      Sound.phase();
      spawnBonusWave(index);
      Sound.wave();
    }
    announce(`${PHASES[index].name}. ${PHASES[index].sub}`);
  }

  // ---- Шоу между раундами: ведьмочка с карточкой ----
  const SHOW_NORMAL = { walkIn: 1.4, dance: 4.2, walkOut: 1.3 };
  const SHOW_REDUCED = { walkIn: 0.01, dance: 3.4, walkOut: 0.01 };

  function showDurations() {
    const b = state.reducedMotion ? SHOW_REDUCED : SHOW_NORMAL;
    return { walkIn: b.walkIn, dance: b.dance, walkOut: b.walkOut, total: b.walkIn + b.dance + b.walkOut };
  }

  function showGeometry() {
    const cs = clamp(Math.min(W / 760, H / 610), 0.72, 1.25);
    const groundY = H - clamp(H * 0.06, 24, 54);
    return { cs, groundY, center: W / 2, cardW: 220 * cs, cardH: 112 * cs };
  }

  function beginIntermission(nextPhase) {
    state.mode = 'intermission';
    state.phaseIndex = nextPhase;
    state.intermission = { nextPhase, t: 0, arrived: false, confettiTimer: 0 };
    app.dataset.mode = 'intermission';
    app.dataset.phase = String(nextPhase);
    state.tokens.length = 0;
    state.particles.length = 0;
    state.floaters.length = 0;
    state.rings.length = 0;
    state.offerTime = 0;
    state.shake = 0;
    state.flash = 0;
    state.keys.left = false;
    state.keys.right = false;
    const c = state.catcher;
    c.glow = 0; c.hurt = 0; c.squash = 0;
    state.spawnTimer = Math.max(state.spawnTimer, 0.75);
    el.offerChip.classList.remove('is-on');
    arena.classList.remove('is-offer');
    hideBanner();
    hideHint();
    Music.stop(0.2);
    updatePhaseBarClasses(nextPhase);
    syncHud(true);
    if (nextPhase === 0) Sound.start(); else Sound.phase();
    Sound.wave();
    announce(`Раунд ${nextPhase + 1}: ${PHASES[nextPhase].name}. ${nextPhase === 0 ? 'Приготовьтесь.' : 'Новая минута — больше бонусов.'}`);
    try { arena.focus({ preventScroll: true }); } catch (e) { /* ок */ }
  }

  function finishIntermission() {
    if (state.mode !== 'intermission' || !state.intermission) return;
    const next = state.intermission.nextPhase;
    const wasIntro = next === 0;
    state.intermission = null;
    state.particles.length = 0;
    state.floaters.length = 0;
    state.rings.length = 0;
    state.tokens.length = 0;
    state.shake = 0;
    state.flash = 0;
    state.phaseIndex = next;
    app.dataset.phase = String(next);
    state.mode = 'playing';
    app.dataset.mode = 'playing';
    state.keys.left = false;
    state.keys.right = false;
    state.inputMode = 'pointer';
    state.spawnTimer = Math.max(state.spawnTimer, wasIntro ? 0.95 : 0.55);
    const c = state.catcher;
    c.glow = 0; c.hurt = 0; c.squash = 0;
    hideHint();
    if (wasIntro) {
      state.hintHidden = false;
      el.controlHint.classList.remove('is-hidden');
    }
    syncHud(true);
    Music.start(next);
    if (next > 0) {
      spawnBonusWave(next);
      Sound.wave();
    }
    lastTs = performance.now();
    try { arena.focus({ preventScroll: true }); } catch (e) { /* ок */ }
    announce(`Раунд ${next + 1}. ${PHASES[next].name}. Поехали.`);
  }

  function skipIntermission() {
    if (state.mode !== 'intermission') return;
    Sound.ui();
    finishIntermission();
  }

  function spawnShowConfetti(count = 28) {
    const g = showGeometry();
    const cols = ['#FF3D6E', '#FFD166', '#C7A5EA', '#FF8FA3', '#FFF6F1', '#FF7A59'];
    for (let i = 0; i < count; i++) {
      const a = rand(-Math.PI * 0.92, -Math.PI * 0.08);
      const sp = rand(170, 430) * g.cs;
      const life = rand(0.9, 1.7);
      state.particles.push({
        x: g.center + rand(-g.cardW * 0.65, g.cardW * 0.65),
        y: g.groundY - g.cs * rand(330, 410),
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        gravity: 520,
        drag: 1.1,
        life, ttl: life,
        size: rand(3, 6.4) * g.cs,
        color: pick(cols),
        shape: Math.random() < 0.5 ? 'star' : 'rect',
        rot: rand(0, TAU),
        vrot: rand(-7, 7),
      });
    }
  }

  function updateIntermission(dt) {
    const im = state.intermission;
    if (!im) return;
    im.t += dt;
    const dur = showDurations();
    if (!im.arrived && im.t >= dur.walkIn) {
      im.arrived = true;
      if (!state.reducedMotion) spawnShowConfetti(30);
    }
    if (!state.reducedMotion && im.t > dur.walkIn && im.t < dur.walkIn + dur.dance) {
      im.confettiTimer -= dt;
      if (im.confettiTimer <= 0) {
        im.confettiTimer = 0.42;
        const g = showGeometry();
        burst(
          W / 2 + rand(-g.cardW * 0.85, g.cardW * 0.85),
          g.groundY - g.cs * rand(270, 405),
          ['#FF3D6E', '#FFD166', '#C7A5EA', '#FF8FA3', '#FFF6F1'],
          5, 160, 0.9
        );
      }
    }
    updateEffects(dt);
    if (im.t >= dur.total) finishIntermission();
  }

  function updateTimers(dt) {
    state.timeLeft = Math.max(0, state.timeLeft - dt);
    state.elapsed = state.duration - state.timeLeft;

    if (state.offerTime > 0) {
      state.offerTime = Math.max(0, state.offerTime - dt);
      if (state.offerTime === 0) {
        Sound.offerEnd();
        addFloater('Оффер закончился', state.catcher.x, state.catcher.y - 58, '#D9BEFF', 18, 0.9);
      }
    }

    // Конец смены
    if (state.timeLeft <= 1e-6) {
      state.timeLeft = 0;
      state.elapsed = state.duration;
      finishRound('time');
      return;
    }

    // Конец раунда — ведьмочка выходит с карточкой следующего
    const ph = PHASES[state.phaseIndex];
    if (ph && state.elapsed >= ph.end - 1e-6 && state.phaseIndex < PHASES.length - 1) {
      state.timeLeft = Math.max(0, state.duration - ph.end);
      state.elapsed = ph.end;
      beginIntermission(state.phaseIndex + 1);
      return;
    }

    const sec = Math.ceil(state.timeLeft - 1e-6);
    if (sec !== state.lastTickSec) {
      state.lastTickSec = sec;
      if (sec <= 5 && sec > 0 && state.timeLeft > 0) Sound.tick();
    }
  }

  function updateSpawning(dt) {
    state.spawnTimer -= dt;
    if (state.spawnTimer > 0) return;
    const phase = PHASES[state.phaseIndex];
    let type;
    if (state.forced.length) type = state.forced.shift();
    else type = pickType(phase);
    spawnToken(type);
    state.spawnTimer += rand(phase.spawn[0], phase.spawn[1]);
    if (state.spawnTimer < 0.08) state.spawnTimer = 0.08;
  }

  // ============================================================
  //  ОТРИСОВКА
  // ============================================================
  function rr(c, x, y, w, h, r) {
    const rad = Math.max(0, Math.min(r, w / 2, h / 2));
    c.beginPath();
    c.moveTo(x + rad, y);
    c.lineTo(x + w - rad, y);
    c.quadraticCurveTo(x + w, y, x + w, y + rad);
    c.lineTo(x + w, y + h - rad);
    c.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    c.lineTo(x + rad, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - rad);
    c.lineTo(x, y + rad);
    c.quadraticCurveTo(x, y, x + rad, y);
    c.closePath();
  }

  function fillRR(c, x, y, w, h, r, fill) {
    rr(c, x, y, w, h, r);
    c.fillStyle = fill;
    c.fill();
  }

  function drawToken(t) {
    const sp = sprites[t.type];
    if (!sp) return;
    const size = t.r * (SPR / SPR_R);
    let pulse = 1;
    if (t.type === 'offer') pulse = 1 + Math.sin(t.age * 7 + t.phase) * 0.035;
    else if (t.type === 'sliv') pulse = 1 + Math.sin(t.age * 6 + t.phase) * 0.03;
    ctx.save();
    ctx.translate(t.x, t.y);
    ctx.rotate(t.rot);
    ctx.scale(pulse, pulse);
    ctx.drawImage(sp, -size / 2, -size / 2, size, size);
    ctx.restore();
  }

  function drawCatcher() {
    const c = state.catcher;
    const w = c.w, h = c.h;
    const offerK = c.glow;
    const hurt = c.hurt;

    ctx.save();
    ctx.translate(c.x, c.y + h);

    // тень под карточкой
    ctx.fillStyle = 'rgba(0,0,0,.42)';
    ctx.beginPath();
    ctx.ellipse(0, 8, w * 0.43, Math.max(6, h * 0.075), 0, 0, TAU);
    ctx.fill();

    // свечение оффера
    if (offerK > 0.01) {
      const g = ctx.createRadialGradient(0, -h * 0.45, 8, 0, -h * 0.45, w * 1.3);
      g.addColorStop(0, `rgba(199,165,234,${0.36 * offerK})`);
      g.addColorStop(0.5, `rgba(199,165,234,${0.13 * offerK})`);
      g.addColorStop(1, 'rgba(199,165,234,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-w * 1.7, -h * 2.4, w * 3.4, h * 3);
    }

    // «пружинка» карточки
    ctx.scale(1 + c.squash * 0.055, 1 - c.squash * 0.105);

    const radius = Math.max(13, w * 0.095);
    const barH = Math.max(21, Math.round(h * 0.31));

    // корпус браузера-лендинга
    ctx.save();
    rr(ctx, -w / 2, -h, w, h, radius);
    ctx.shadowColor = 'rgba(0,0,0,.52)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
    const body = ctx.createLinearGradient(-w / 2, -h, w / 2, 0);
    body.addColorStop(0, '#2C173D');
    body.addColorStop(0.55, '#1F0F2E');
    body.addColorStop(1, '#160A22');
    ctx.fillStyle = body;
    ctx.fill();
    ctx.restore();

    // верхняя розовая панель (шапка сайта)
    ctx.save();
    rr(ctx, -w / 2, -h, w, h, radius);
    ctx.clip();

    const bar = ctx.createLinearGradient(-w / 2, -h, w / 2, -h + barH);
    if (hurt > 0.03) {
      bar.addColorStop(0, '#FF9676');
      bar.addColorStop(1, '#FF5A45');
    } else if (offerK > 0.45) {
      bar.addColorStop(0, '#EBDCFF');
      bar.addColorStop(1, '#B58DE6');
    } else {
      bar.addColorStop(0, '#FF5C85');
      bar.addColorStop(1, '#FF2D60');
    }
    ctx.fillStyle = bar;
    ctx.fillRect(-w / 2, -h, w, barH);
    ctx.fillStyle = 'rgba(16,5,22,.2)';
    ctx.fillRect(-w / 2, -h + barH - 1.5, w, 1.5);

    // «кнопки» браузера
    const dotY = -h + barH / 2;
    const dotR = Math.max(2.6, w * 0.019);
    for (let i = 0; i < 3; i++) {
      const dx = -w / 2 + Math.max(12, w * 0.075) + i * (dotR * 2 + 4.5);
      ctx.beginPath();
      ctx.arc(dx, dotY, dotR, 0, TAU);
      ctx.fillStyle = offerK > 0.45 && i === 0 ? '#3A1D57' : 'rgba(36,7,17,.72)';
      ctx.fill();
    }

    // звёздочка в шапке
    ctx.save();
    ctx.globalAlpha = 0.8;
    starShape(ctx, w / 2 - Math.max(13, w * 0.075), dotY, barH * 0.22, barH * 0.075, offerK > 0.45 ? '#31164D' : '#2A0712');
    ctx.restore();

    // лёгкий штрих снизу
    ctx.fillStyle = 'rgba(255,246,241,.05)';
    ctx.fillRect(-w / 2, 0 - 5, w, 5);

    ctx.restore();

    // содержимое страницы: заголовок, подзаголовок, кнопка «заявка»
    const yTop = -h + barH;
    const padX = Math.max(11, w * 0.08);
    const bodyH = h - barH;
    const lineX = -w / 2 + padX;
    fillRR(ctx, lineX, yTop + bodyH * 0.25, w * 0.25, 6, 3, 'rgba(255,246,241,.86)');
    fillRR(ctx, lineX, yTop + bodyH * 0.25 + 12, w * 0.19, 4, 2, 'rgba(255,246,241,.3)');
    fillRR(ctx, lineX, yTop + bodyH * 0.25 + 23, w * 0.29, 4, 2, 'rgba(255,246,241,.13)');

    const ctaW = Math.round(clamp(w * 0.345, 52, 64));
    const ctaH = Math.round(clamp(bodyH * 0.35, 19, 23));
    const ctaX = w / 2 - padX - ctaW;
    const ctaY = yTop + (bodyH - ctaH) / 2 + 1;
    ctx.save();
    ctx.shadowColor = offerK > 0.4 ? 'rgba(199,165,234,.7)' : (hurt > 0.03 ? 'rgba(255,122,89,.65)' : 'rgba(255,61,110,.55)');
    ctx.shadowBlur = 12;
    fillRR(ctx, ctaX, ctaY, ctaW, ctaH, ctaH / 2, hurt > 0.03 ? '#FFC3B5' : (offerK > 0.45 ? '#EADBFF' : '#FF3D6E'));
    ctx.restore();
    ctx.fillStyle = offerK > 0.45 ? '#26113D' : '#240711';
    ctx.font = `800 ${Math.max(9.5, Math.min(11, w * 0.063))}px "Inter Tight", "Inter", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('заявка', ctaX + ctaW / 2, ctaY + ctaH / 2 + 0.5);

    // обводка карточки
    ctx.save();
    rr(ctx, -w / 2, -h, w, h, radius);
    if (hurt > 0.03) {
      ctx.strokeStyle = `rgba(255,138,102,${0.45 + 0.5 * hurt})`;
      ctx.lineWidth = 2.5;
    } else if (offerK > 0.02) {
      ctx.strokeStyle = `rgba(214,188,248,${0.28 + 0.6 * offerK})`;
      ctx.lineWidth = 2 + offerK * 0.5;
    } else {
      ctx.strokeStyle = 'rgba(255,246,241,.28)';
      ctx.lineWidth = 2;
    }
    ctx.stroke();
    ctx.restore();

    // красная подсветка при сливе
    if (hurt > 0.03) {
      ctx.save();
      rr(ctx, -w / 2, -h, w, h, radius);
      ctx.clip();
      ctx.fillStyle = `rgba(255,80,60,${0.2 * hurt})`;
      ctx.fillRect(-w / 2, -h, w, h);
      ctx.restore();
    }

    // «приёмник» на верхней кромке
    ctx.save();
    const edgeGlow = ctx.createRadialGradient(0, -h, 2, 0, -h, w * 0.55);
    const glowCol = offerK > 0.45 ? '199,165,234' : (hurt > 0.03 ? '255,138,102' : '255,142,174');
    edgeGlow.addColorStop(0, `rgba(${glowCol},${0.32 + offerK * 0.16})`);
    edgeGlow.addColorStop(1, `rgba(${glowCol},0)`);
    ctx.fillStyle = edgeGlow;
    ctx.fillRect(-w * 0.5, -h - 14, w, 22);
    ctx.restore();

    ctx.restore();
  }

  function drawRings() {
    for (const r of state.rings) {
      const a = clamp(r.life / r.ttl, 0, 1);
      ctx.save();
      ctx.globalAlpha = a * 0.85;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 1.5 + 2.5 * a;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawParticles() {
    for (const p of state.particles) {
      const a = clamp(p.life / p.ttl, 0, 1);
      ctx.save();
      ctx.globalAlpha = Math.min(1, a * 1.3);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.shape === 'star') {
        starShape(ctx, 0, 0, p.size * 1.55, p.size * 0.5, p.color);
      } else if (p.shape === 'rect') {
        ctx.fillRect(-p.size, -p.size * 0.55, p.size * 2, p.size * 1.1);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function drawFloaters() {
    for (const f of state.floaters) {
      const a = clamp(f.life / (f.ttl * 0.4), 0, 1);
      const age = f.ttl - f.life;
      const scale = 1 + 0.22 * Math.exp(-age * 15);
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.scale(scale, scale);
      ctx.globalAlpha = a;
      ctx.font = `800 ${f.size}px "Inter Tight", "Inter", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(3.5, f.size * 0.2);
      ctx.strokeStyle = 'rgba(11,6,18,.72)';
      ctx.strokeText(f.text, 0, 0);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, 0, 0);
      ctx.restore();
    }
  }

  // ---- Мультяшная ведьмочка: рыжие волосы, чёрный плащ и шляпа, табличка над головой ----
  function getWitchPose(mode, walkPhase, danceT) {
    const p = {
      bob: 0, sway: 0, tilt: 0, cardTilt: 0, cardLift: 3, cardSway: 0,
      leftKick: 0, rightKick: 0, cape: 0, hair: 0, blink: false,
    };
    if (mode === 'walk') {
      const s = Math.sin(walkPhase * TAU);
      p.bob = Math.abs(s) * 5;
      p.tilt = s * 0.03;
      p.cardTilt = -s * 0.03;
      p.leftKick = Math.max(0, s);
      p.rightKick = Math.max(0, -s);
      p.cape = s * 0.8;
      p.hair = s * 0.5;
    } else if (mode === 'dance') {
      const beat = danceT * 2.0; // 2 удара в секунду
      const s = Math.sin(beat * TAU);
      const half = Math.sin(beat * TAU * 0.5);
      p.bob = Math.abs(s) * 9;
      p.sway = half * 10;
      p.tilt = half * 0.045;
      p.cardTilt = Math.sin(beat * TAU + 0.5) * 0.10;
      p.cardLift = 3 + (0.5 + 0.5 * Math.sin(beat * TAU * 0.5 + 0.8)) * 15;
      p.cardSway = half * 7;
      p.leftKick = Math.max(0, s);
      p.rightKick = Math.max(0, -s);
      p.cape = Math.sin(beat * TAU * 2) * 0.95 + half * 0.35;
      p.hair = half * 0.8 + s * 0.25;
      p.blink = (danceT % 2.3) > 2.16;
    } else {
      p.cape = 0.15;
      p.hair = 0.1;
    }
    return p;
  }

  function drawWitch(c, x, groundY, cs, pose, roundIndex) {
    c.save();
    c.translate(x + pose.sway * cs, groundY - pose.bob * cs);
    c.rotate(pose.tilt);
    c.scale(cs, cs);

    const flap = pose.cape;
    const hair = pose.hair;

    // 1. Чёрный плащ за спиной — широкая летящая накидка
    const cloakGrad = c.createLinearGradient(0, -140, 0, -4);
    cloakGrad.addColorStop(0, '#251333');
    cloakGrad.addColorStop(0.55, '#190C24');
    cloakGrad.addColorStop(1, '#100718');
    c.fillStyle = cloakGrad;
    c.beginPath();
    c.moveTo(-30, -130);
    c.bezierCurveTo(-58 - flap * 12, -112, -92 + flap * 8, -62, -78 + flap * 17, -12);
    c.quadraticCurveTo(-74 + flap * 17, 3, -58 + flap * 14, 0);
    c.quadraticCurveTo(-48 + flap * 10, -10, -38 + flap * 6, -20);
    c.quadraticCurveTo(-18, -8, 0, -22);
    c.quadraticCurveTo(18, -8, 38 + flap * 6, -20);
    c.quadraticCurveTo(48 + flap * 10, -10, 58 + flap * 14, 0);
    c.quadraticCurveTo(74 + flap * 17, 3, 78 + flap * 17, -12);
    c.bezierCurveTo(92 + flap * 8, -62, 58 - flap * 12, -112, 30, -130);
    c.closePath();
    c.fill();
    // сиреневая окантовка плаща
    c.strokeStyle = 'rgba(199,165,234,.6)';
    c.lineWidth = 2.6;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(-56 - flap * 8, -104);
    c.quadraticCurveTo(-86 + flap * 6, -60, -74 + flap * 16, -15);
    c.stroke();
    c.beginPath();
    c.moveTo(56 - flap * 8, -104);
    c.quadraticCurveTo(86 + flap * 6, -60, 74 + flap * 16, -15);
    c.stroke();
    // розовый кант по низу плаща
    c.strokeStyle = 'rgba(255,61,110,.55)';
    c.lineWidth = 2.2;
    c.beginPath();
    c.moveTo(-76 + flap * 16, -10);
    c.quadraticCurveTo(-67 + flap * 15, 2, -58 + flap * 14, 0);
    c.stroke();
    c.beginPath();
    c.moveTo(76 + flap * 16, -10);
    c.quadraticCurveTo(67 + flap * 15, 2, 58 + flap * 14, 0);
    c.stroke();

    // 2. Длинные рыжие волосы сзади
    const hairBack = c.createLinearGradient(-45, -185, 45, -80);
    hairBack.addColorStop(0, '#FF9AC6');
    hairBack.addColorStop(0.5, '#F25E9A');
    hairBack.addColorStop(1, '#D53A80');
    c.fillStyle = hairBack;
    c.beginPath();
    c.moveTo(-31, -182);
    c.bezierCurveTo(-52 + hair * 7, -160, -46 - hair * 5, -112, -40 + hair * 5, -78);
    c.quadraticCurveTo(-28, -72, -22, -96);
    c.lineTo(22, -96);
    c.quadraticCurveTo(28, -72, 40 + hair * 5, -78);
    c.bezierCurveTo(46 - hair * 5, -112, 52 + hair * 7, -160, 31, -182);
    c.closePath();
    c.fill();

    // 3. Ноги и сапожки
    const legs = [
      { hipX: -12, kick: pose.leftKick, dir: -1 },
      { hipX: 12, kick: pose.rightKick, dir: 1 },
    ];
    for (const leg of legs) {
      const k = leg.kick;
      const ankleX = leg.dir * (15 + k * 24);
      const ankleY = -11 - k * 19;
      c.strokeStyle = '#FFDAC9';
      c.lineWidth = 11.5;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(leg.hipX, -54);
      c.lineTo(ankleX, ankleY);
      c.stroke();
      c.save();
      c.translate(ankleX, ankleY);
      c.rotate(leg.dir * (0.1 + k * 0.62));
      c.fillStyle = '#1B0C26';
      c.beginPath();
      c.moveTo(-12, -9);
      c.quadraticCurveTo(-14, 7, 2, 8.5);
      c.quadraticCurveTo(16, 8.5, 18, 3);
      c.quadraticCurveTo(19, -3, 9, -9);
      c.closePath();
      c.fill();
      c.strokeStyle = '#FF3D6E';
      c.lineWidth = 3.2;
      c.lineCap = 'round';
      c.beginPath(); c.moveTo(-10, 8.5); c.lineTo(15, 8.5); c.stroke();
      c.strokeStyle = '#C7A5EA';
      c.lineWidth = 2.8;
      c.beginPath(); c.moveTo(-11, -8); c.lineTo(10, -8); c.stroke();
      c.restore();
    }

    // 4. Платье и фигура
    const dress = c.createLinearGradient(0, -136, 0, -34);
    dress.addColorStop(0, '#251332');
    dress.addColorStop(0.55, '#170B22');
    dress.addColorStop(1, '#0F0718');
    c.fillStyle = dress;
    c.beginPath();
    c.moveTo(-29, -116);
    c.quadraticCurveTo(-40, -86, -50, -42);
    c.quadraticCurveTo(0, -27, 50, -42);
    c.quadraticCurveTo(40, -86, 29, -116);
    c.closePath();
    c.fill();
    c.strokeStyle = 'rgba(199,165,234,.4)';
    c.lineWidth = 2.2;
    c.beginPath();
    c.moveTo(-48, -44);
    c.quadraticCurveTo(0, -30, 48, -44);
    c.stroke();

    // открытые плечи и шея
    const skin = c.createLinearGradient(0, -150, 0, -100);
    skin.addColorStop(0, '#FFE9DB');
    skin.addColorStop(1, '#F8CDB8');
    c.fillStyle = skin;
    c.beginPath();
    c.moveTo(-36, -130);
    c.quadraticCurveTo(-36, -140, -26, -140);
    c.lineTo(26, -140);
    c.quadraticCurveTo(36, -140, 36, -130);
    c.quadraticCurveTo(34, -112, 22, -108);
    c.lineTo(-22, -108);
    c.quadraticCurveTo(-34, -112, -36, -130);
    c.closePath();
    c.fill();
    // шея
    c.fillStyle = '#F9D2BE';
    c.beginPath();
    c.roundRect ? c.roundRect(-7.5, -154, 15, 26, 6) : c.rect(-7.5, -154, 15, 26);
    c.fill();

    // верх платья с вырезом-сердечком
    c.fillStyle = dress;
    c.beginPath();
    c.moveTo(-32, -113);
    c.quadraticCurveTo(-17, -121, 0, -108);
    c.quadraticCurveTo(17, -121, 32, -113);
    c.lineTo(24, -76);
    c.lineTo(-24, -76);
    c.closePath();
    c.fill();
    // розовый пояс и звезда
    fillRR(c, -25, -84, 50, 9, 4.5, '#FF3D6E');
    starShape(c, 0, -79.5, 7.2, 2.5, '#FFD166');

    // жемчужное ожерелье
    c.fillStyle = '#FFF7F0';
    c.strokeStyle = 'rgba(110,60,70,.28)';
    c.lineWidth = 0.8;
    for (let i = 0; i < 11; i++) {
      const u = i / 10;
      const px = lerp(-19, 19, u);
      const py = -133 + Math.sin(u * Math.PI) * 10.5;
      c.beginPath();
      c.arc(px, py, 2.5, 0, TAU);
      c.fill();
      c.stroke();
    }

    // борта плаща спереди (видны по бокам платья)
    c.fillStyle = '#1C0D29';
    c.beginPath();
    c.moveTo(-40, -132);
    c.quadraticCurveTo(-48, -96, -45, -48);
    c.quadraticCurveTo(-37, -48, -33, -54);
    c.quadraticCurveTo(-36, -94, -30, -128);
    c.closePath();
    c.fill();
    c.beginPath();
    c.moveTo(40, -132);
    c.quadraticCurveTo(48, -96, 45, -48);
    c.quadraticCurveTo(37, -48, 33, -54);
    c.quadraticCurveTo(36, -94, 30, -128);
    c.closePath();
    c.fill();
    c.strokeStyle = 'rgba(199,165,234,.55)';
    c.lineWidth = 2.2;
    c.lineCap = 'round';
    c.beginPath(); c.moveTo(-41, -128); c.quadraticCurveTo(-49, -95, -45.5, -50); c.stroke();
    c.beginPath(); c.moveTo(41, -128); c.quadraticCurveTo(49, -95, 45.5, -50); c.stroke();

    // 5. Голова, лицо, волосы
    const headY = -165;
    // объём волос вокруг головы
    c.fillStyle = '#EE5C98';
    c.beginPath();
    c.ellipse(0, headY - 3, 33, 33.5, 0, 0, TAU);
    c.fill();

    // лицо — мягкий овал
    const face = c.createLinearGradient(0, headY - 26, 0, headY + 28);
    face.addColorStop(0, '#FFEBDD');
    face.addColorStop(1, '#F6C9B5');
    c.fillStyle = face;
    c.beginPath();
    c.ellipse(0, headY, 26, 28.5, 0, 0, TAU);
    c.fill();

    // румянец
    c.fillStyle = 'rgba(255,110,140,.36)';
    c.beginPath(); c.ellipse(-17.5, headY + 8, 6, 3.6, 0, 0, TAU); c.fill();
    c.beginPath(); c.ellipse(17.5, headY + 8, 6, 3.6, 0, 0, TAU); c.fill();

    // глаза: зелёные, с ресницами
    const drawEye = (cx, dir) => {
      const cy = headY - 2.5;
      if (pose.blink) {
        c.strokeStyle = '#3A1626';
        c.lineWidth = 2.2;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(cx - 6.4, cy);
        c.quadraticCurveTo(cx, cy + 3, cx + 6.4, cy);
        c.stroke();
        return;
      }
      c.fillStyle = '#FFFFFF';
      c.beginPath();
      c.ellipse(cx, cy, 6.6, 5.4, 0, 0, TAU);
      c.fill();
      c.fillStyle = '#3D7C5C';
      c.beginPath();
      c.arc(cx + dir * 0.4, cy + 0.2, 4, 0, TAU);
      c.fill();
      c.fillStyle = '#1D2B22';
      c.beginPath();
      c.arc(cx + dir * 0.4, cy + 0.2, 2.2, 0, TAU);
      c.fill();
      c.fillStyle = '#FFFFFF';
      c.beginPath();
      c.arc(cx - 1.4 + dir * 0.4, cy - 1.8, 1.35, 0, TAU);
      c.fill();
      // верхнее веко и ресницы
      c.strokeStyle = '#3A1626';
      c.lineWidth = 2.4;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(cx - 6.8, cy - 1.4);
      c.quadraticCurveTo(cx, cy - 7.6, cx + 6.8, cy - 1.4);
      c.stroke();
      c.lineWidth = 1.8;
      c.beginPath();
      c.moveTo(cx + dir * 6.4, cy - 1.8);
      c.lineTo(cx + dir * 9.6, cy - 4);
      c.stroke();
      c.beginPath();
      c.moveTo(cx + dir * 4.4, cy - 4.2);
      c.lineTo(cx + dir * 6.2, cy - 6.8);
      c.stroke();
    };
    drawEye(-10.8, -1);
    drawEye(10.8, 1);

    // брови
    c.strokeStyle = '#C2477C';
    c.lineWidth = 1.9;
    c.lineCap = 'round';
    c.beginPath(); c.moveTo(-16, headY - 12.5); c.quadraticCurveTo(-11, headY - 15.5, -6, headY - 13.5); c.stroke();
    c.beginPath(); c.moveTo(6, headY - 13.5); c.quadraticCurveTo(11, headY - 15.5, 16, headY - 12.5); c.stroke();

    // носик
    c.strokeStyle = 'rgba(170,90,85,.6)';
    c.lineWidth = 1.6;
    c.beginPath();
    c.moveTo(-1.4, headY + 2);
    c.quadraticCurveTo(-0.4, headY + 6.2, 3, headY + 4.8);
    c.stroke();

    // губы: пухлые, розовые, с улыбкой
    c.fillStyle = '#D63B62';
    c.beginPath();
    c.moveTo(-8.6, headY + 13);
    c.quadraticCurveTo(-4, headY + 10.2, 0, headY + 12);
    c.quadraticCurveTo(4, headY + 10.2, 8.6, headY + 13);
    c.quadraticCurveTo(0, headY + 21.5, -8.6, headY + 13);
    c.closePath();
    c.fill();
    c.fillStyle = '#FF7E99';
    c.beginPath();
    c.ellipse(0, headY + 16.2, 4.2, 1.8, 0, 0, TAU);
    c.fill();
    c.strokeStyle = 'rgba(110,20,40,.35)';
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(-8, headY + 13);
    c.quadraticCurveTo(0, headY + 14.8, 8, headY + 13);
    c.stroke();

    // жемчужные серёжки
    c.fillStyle = '#FFF7F0';
    c.beginPath(); c.arc(-26.5, headY + 9, 2.8, 0, TAU); c.fill();
    c.beginPath(); c.arc(26.5, headY + 9, 2.8, 0, TAU); c.fill();

    // длинные рыжие локоны спереди, волнами
    const lockGrad = c.createLinearGradient(-45, -190, -30, -85);
    lockGrad.addColorStop(0, '#FFB4D4');
    lockGrad.addColorStop(0.55, '#FF74AE');
    lockGrad.addColorStop(1, '#DE3F88');
    c.fillStyle = lockGrad;
    // левый локон
    c.beginPath();
    c.moveTo(-27, -186);
    c.bezierCurveTo(-46 - hair * 4, -162, -40 + hair * 4, -134, -47 + hair * 7, -108);
    c.quadraticCurveTo(-42 + hair * 8, -86, -30 + hair * 6, -92);
    c.quadraticCurveTo(-24, -106, -26, -126);
    c.bezierCurveTo(-24, -146, -22, -168, -20, -184);
    c.closePath();
    c.fill();
    // правый локон
    c.beginPath();
    c.moveTo(27, -186);
    c.bezierCurveTo(46 + hair * 4, -162, 40 - hair * 4, -134, 47 - hair * 7, -108);
    c.quadraticCurveTo(42 - hair * 8, -86, 30 - hair * 6, -92);
    c.quadraticCurveTo(24, -106, 26, -126);
    c.bezierCurveTo(24, -146, 22, -168, 20, -184);
    c.closePath();
    c.fill();
    // блики на волосах
    c.strokeStyle = 'rgba(255,238,247,.72)';
    c.lineWidth = 2.4;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(-37 - hair * 2, -160);
    c.quadraticCurveTo(-35 + hair * 3, -138, -40 + hair * 5, -116);
    c.stroke();
    c.beginPath();
    c.moveTo(37 + hair * 2, -160);
    c.quadraticCurveTo(35 - hair * 3, -138, 40 - hair * 5, -116);
    c.stroke();

    // чёлка: косой пробор, пряди из-под шляпы
    c.fillStyle = '#FF86BA';
    c.beginPath();
    c.moveTo(-29, -183);
    c.quadraticCurveTo(-16, -196, 4, -195);
    c.quadraticCurveTo(22, -192, 29, -180);
    c.quadraticCurveTo(16, -187, 2, -181);
    c.quadraticCurveTo(-12, -176, -29, -183);
    c.closePath();
    c.fill();
    c.strokeStyle = 'rgba(255,240,249,.72)';
    c.lineWidth = 2.2;
    c.beginPath();
    c.moveTo(-18, -189);
    c.quadraticCurveTo(-6, -193, 6, -190);
    c.stroke();

    // 6. Чёрная шляпа с жёстким изогнутым колпаком (не болтается)
    const hatGrad = c.createLinearGradient(-32, -200, 30, -270);
    hatGrad.addColorStop(0, '#301843');
    hatGrad.addColorStop(0.6, '#1D0D29');
    hatGrad.addColorStop(1, '#110718');
    c.fillStyle = hatGrad;
    c.beginPath();
    c.moveTo(-33, -193);
    c.bezierCurveTo(-28, -222, -20, -248, -6, -266);
    c.quadraticCurveTo(8, -279, 42, -254);
    c.quadraticCurveTo(19, -252, 14, -236);
    c.bezierCurveTo(14, -220, 22, -204, 33, -193);
    c.closePath();
    c.fill();
    c.strokeStyle = 'rgba(199,165,234,.5)';
    c.lineWidth = 2.2;
    c.lineJoin = 'round';
    c.stroke();
    // розовая лента
    c.fillStyle = '#FF3D6E';
    c.beginPath();
    c.moveTo(-29.5, -203.5);
    c.quadraticCurveTo(0, -196.5, 29.5, -203.5);
    c.lineTo(25.5, -216.5);
    c.quadraticCurveTo(0, -209.5, -25.5, -216.5);
    c.closePath();
    c.fill();
    starShape(c, 0, -208, 7.6, 2.7, '#FFD166');
    // широкие поля
    const brim = c.createLinearGradient(-60, -198, 60, -182);
    brim.addColorStop(0, '#2D163F');
    brim.addColorStop(0.5, '#1D0D29');
    brim.addColorStop(1, '#150A1F');
    c.fillStyle = brim;
    c.beginPath();
    c.ellipse(0, -192.5, 58, 10.5, 0, 0, TAU);
    c.fill();
    c.strokeStyle = 'rgba(199,165,234,.55)';
    c.lineWidth = 2;
    c.beginPath();
    c.ellipse(0, -192.5, 58, 10.5, 0, 0, Math.PI);
    c.stroke();

    // 7. Поднятые руки с табличкой НАД головой
    const tilt = pose.cardTilt;
    const ct = Math.cos(tilt), st = Math.sin(tilt);
    const cardCX = pose.cardSway;
    const cardCY = -338 - pose.cardLift; // верх карточки ~ -394, низ ~ -282
    const handLocalX = 93, handLocalY = 34;
    const hL = { x: cardCX - handLocalX * ct - handLocalY * st, y: cardCY - handLocalX * st + handLocalY * ct };
    const hR = { x: cardCX + handLocalX * ct - handLocalY * st, y: cardCY + handLocalX * st + handLocalY * ct };

    // рукава плаща, поднятые вверх
    c.strokeStyle = '#271437';
    c.lineWidth = 17;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(-27, -126);
    c.quadraticCurveTo(-66, -196, hL.x, hL.y + 6);
    c.stroke();
    c.beginPath();
    c.moveTo(27, -126);
    c.quadraticCurveTo(66, -196, hR.x, hR.y + 6);
    c.stroke();
    c.strokeStyle = 'rgba(199,165,234,.38)';
    c.lineWidth = 2.2;
    c.beginPath();
    c.moveTo(-31, -131);
    c.quadraticCurveTo(-70, -198, hL.x - 2, hL.y + 2);
    c.stroke();
    c.beginPath();
    c.moveTo(31, -131);
    c.quadraticCurveTo(70, -198, hR.x + 2, hR.y + 2);
    c.stroke();
    // сиреневые манжеты у кистей
    c.strokeStyle = '#C7A5EA';
    c.lineWidth = 4.2;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(hL.x - 5, hL.y + 11);
    c.lineTo(hL.x + 4, hL.y + 2);
    c.stroke();
    c.beginPath();
    c.moveTo(hR.x + 5, hR.y + 11);
    c.lineTo(hR.x - 4, hR.y + 2);
    c.stroke();

    // карточка раунда
    c.save();
    c.translate(cardCX, cardCY);
    c.rotate(tilt);
    c.shadowColor = 'rgba(0,0,0,.45)';
    c.shadowBlur = 26;
    c.shadowOffsetY = 12;
    rr(c, -110, -56, 220, 112, 17);
    c.fillStyle = '#FFF6F1';
    c.fill();
    c.shadowColor = 'transparent';
    c.shadowBlur = 0;
    c.shadowOffsetY = 0;
    const cardGrad = c.createLinearGradient(0, -56, 0, 56);
    cardGrad.addColorStop(0, '#FFFBF7');
    cardGrad.addColorStop(1, '#FFE7DD');
    rr(c, -110, -56, 220, 112, 17);
    c.fillStyle = cardGrad;
    c.fill();
    c.strokeStyle = '#FF3D6E';
    c.lineWidth = 5.5;
    rr(c, -110, -56, 220, 112, 17);
    c.stroke();
    rr(c, -101, -47, 202, 94, 11);
    c.strokeStyle = 'rgba(36,7,17,.13)';
    c.lineWidth = 2;
    c.stroke();

    fillRR(c, -48, -43, 96, 24, 12, '#FF3D6E');
    c.fillStyle = '#240711';
    c.font = '800 13.5px "Inter Tight", "Inter", sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(`РАУНД ${roundIndex + 1}`, 0, -30.5);

    const name = PHASES[roundIndex].name;
    let fs = 36;
    c.font = `800 ${fs}px "Inter Tight", "Inter", sans-serif`;
    while (c.measureText(name).width > 192 && fs > 20) {
      fs -= 1;
      c.font = `800 ${fs}px "Inter Tight", "Inter", sans-serif`;
    }
    c.fillStyle = '#240711';
    c.fillText(name, 0, 7);

    const starCols = ['#FF3D6E', '#FFD166', '#C7A5EA'];
    for (let i = -1; i <= 1; i++) {
      starShape(c, i * 16, 37.5, i === 0 ? 6 : 4.2, i === 0 ? 2.1 : 1.5, starCols[i + 1]);
    }
    c.restore();

    // кисти рук поверх нижних углов карточки
    for (const h of [hL, hR]) {
      c.fillStyle = '#FFE4D4';
      c.beginPath();
      c.arc(h.x, h.y, 9.5, 0, TAU);
      c.fill();
      c.strokeStyle = 'rgba(90,30,45,.28)';
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(h.x, h.y, 9.5, 0, TAU);
      c.stroke();
    }

    c.restore();
  }

  function drawIntermission() {
    const im = state.intermission;
    if (!im) return;
    const dur = showDurations();
    const g = showGeometry();
    const cs = g.cs, groundY = g.groundY, center = g.center;
    const t = im.t;

    let x = center, mode = 'dance', walkPhase = 0, danceT = 0;
    if (state.reducedMotion) {
      mode = 'pose';
    } else if (t < dur.walkIn) {
      const p = clamp(t / dur.walkIn, 0, 1);
      const e = 1 - Math.pow(1 - p, 2.4);
      x = lerp(-190 * cs, center, e);
      mode = 'walk';
      walkPhase = p * 2.3;
    } else if (t < dur.walkIn + dur.dance) {
      mode = 'dance';
      danceT = t - dur.walkIn;
      x = center;
    } else {
      const p = clamp((t - dur.walkIn - dur.dance) / dur.walkOut, 0, 1);
      const e = p * p * (3 - 2 * p);
      x = lerp(center, W + 200 * cs, e);
      mode = 'walk';
      walkPhase = p * 2.4;
    }

    // свет софита
    const sg = ctx.createRadialGradient(center, groundY - 80 * cs, 12, center, groundY - 80 * cs, 310 * cs);
    sg.addColorStop(0, 'rgba(255,61,110,.18)');
    sg.addColorStop(0.5, 'rgba(199,165,234,.1)');
    sg.addColorStop(1, 'rgba(199,165,234,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, W, H);

    // подиум
    ctx.fillStyle = 'rgba(255,246,241,.055)';
    ctx.beginPath();
    ctx.ellipse(center, groundY + 8 * cs, 196 * cs, 29 * cs, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,143,174,.36)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(center, groundY + 8 * cs, 196 * cs, 29 * cs, 0, 0, TAU);
    ctx.stroke();

    // тень под ведьмочкой
    if (x > -50 * cs && x < W + 50 * cs) {
      ctx.fillStyle = 'rgba(0,0,0,.38)';
      ctx.beginPath();
      ctx.ellipse(clamp(x, 30, W - 30), groundY + 4 * cs, 78 * cs, 13 * cs, 0, 0, TAU);
      ctx.fill();
    }

    // искры вокруг во время танца
    if (!state.reducedMotion && mode === 'dance') {
      for (let i = 0; i < 3; i++) {
        const a = danceT * 2.1 + i * 2.1;
        const sx = center + Math.cos(a) * 190 * cs * (i === 1 ? 0.92 : 1.06);
        const sy = groundY - 270 * cs + Math.sin(a * 1.3) * 72 * cs - i * 18 * cs;
        const sc = 1 + Math.sin(a * 2 + i) * 0.25;
        ctx.save();
        ctx.globalAlpha = 0.62 + 0.3 * Math.sin(a * 2);
        ctx.translate(sx, sy);
        ctx.rotate(a * 0.6);
        starShape(ctx, 0, 0, 12 * cs * sc, 3.6 * cs * sc, i === 0 ? '#FFD166' : (i === 1 ? '#FF8FAE' : '#C7A5EA'));
        ctx.restore();
      }
    }

    const pose = getWitchPose(mode, walkPhase, danceT);
    drawWitch(ctx, x, groundY, cs, pose, im.nextPhase);
  }

  function render() {
    if (!ctx || !W || !H) return;

    // Шоу между раундами: своя сцена
    if (state.mode === 'intermission' && state.intermission) {
      ctx.clearRect(0, 0, W, H);
      drawIntermission();
      drawRings();
      drawParticles();
      drawFloaters();
      return;
    }

    ctx.clearRect(0, 0, W, H);

    const shaking = state.mode === 'playing' && state.shake > 0.15 && !state.reducedMotion;

    ctx.save();
    if (shaking) {
      ctx.translate((Math.random() - 0.5) * state.shake * 1.25, (Math.random() - 0.5) * state.shake);
    }

    // мягкое сияние под сайтом во время оффера
    if (state.mode !== 'menu' && state.offerTime > 0) {
      const c = state.catcher;
      const g = ctx.createRadialGradient(c.x, c.y + c.h * 0.4, 10, c.x, c.y + c.h * 0.4, c.w * 2.1);
      g.addColorStop(0, 'rgba(199,165,234,.2)');
      g.addColorStop(0.55, 'rgba(199,165,234,.06)');
      g.addColorStop(1, 'rgba(199,165,234,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, Math.max(0, c.y - c.h * 1.6), W, H - Math.max(0, c.y - c.h * 1.6));
    }

    for (const t of state.tokens) drawToken(t);
    drawCatcher();
    drawRings();
    drawParticles();
    drawFloaters();

    ctx.restore();

    // красная вспышка при сливе
    if (state.mode === 'playing' && state.flash > 0.01) {
      const g = ctx.createRadialGradient(W / 2, H * 0.55, Math.min(W, H) * 0.22, W / 2, H * 0.55, Math.max(W, H) * 0.72);
      g.addColorStop(0, 'rgba(255,70,50,0)');
      g.addColorStop(1, `rgba(255,70,50,${0.3 * state.flash})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
  }

  // ============================================================
  //  HUD И ЭФФЕКТЫ ИНТЕРФЕЙСА
  // ============================================================
  const ui = {
    score: '', leads: '', timer: '', phase: '', track: '', budget: -1, budgetPct: -1,
    mult: -1, offer: -1, offerOn: false, urgent: null, low: null, mid: null, bar: -1, barPhase: -1,
  };

  function syncHud(force = false) {
    const mult = comboMult();

    const sStr = fmt(state.score);
    if (force || ui.score !== sStr) { el.score.textContent = sStr; ui.score = sStr; }

    const lStr = fmt(state.leads);
    if (force || ui.leads !== lStr) { el.leads.textContent = lStr; ui.leads = lStr; }

    const sec = Math.max(0, Math.ceil(state.timeLeft - 1e-6));
    const tStr = fmtClock(sec);
    if (force || ui.timer !== tStr) { el.timer.textContent = tStr; ui.timer = tStr; }

    const urgent = state.mode === 'playing' && state.timeLeft <= 10.02 && state.timeLeft > 0;
    if (force || ui.urgent !== urgent) { el.timerBox.classList.toggle('is-urgent', urgent); ui.urgent = urgent; }

    const p = PHASES[state.phaseIndex] || PHASES[0];
    if (force || ui.phase !== p.name) { el.phaseName.textContent = p.name; ui.phase = p.name; }
    const track = TRACKS[clamp(state.phaseIndex, 0, TRACKS.length - 1)] || TRACKS[0];
    if (force || ui.track !== track.name) { el.trackName.textContent = track.name; ui.track = track.name; }

    if (force || ui.mult !== mult) {
      el.comboMult.textContent = '×' + mult;
      el.comboChipPips.forEach((pip, i) => pip.classList.toggle('is-on', i < mult));
      el.comboChip.classList.toggle('is-max', mult >= CONFIG.maxMult);
      el.comboChip.setAttribute('aria-label', `Множитель серии: ×${mult}`);
      ui.mult = mult;
    }

    const b = Math.max(0, Math.round(state.budget));
    if (force || ui.budget !== b) {
      el.budgetNum.textContent = b + '%';
      el.budgetBar.setAttribute('aria-valuenow', String(b));
      ui.budget = b;
    }
    const low = b <= 30 && b > 0;
    const mid = b > 30 && b <= 60;
    if (force || ui.low !== low) { el.budgetBox.classList.toggle('is-low', low); ui.low = low; }
    if (force || ui.mid !== mid) { el.budgetBox.classList.toggle('is-mid', mid); ui.mid = mid; }
    const pct = Math.round(clamp(state.budget, 0, 100) * 10) / 10;
    if (force || ui.budgetPct !== pct) {
      el.budgetFill.style.width = pct + '%';
      ui.budgetPct = pct;
    }

    // полоса фаз
    PHASES.forEach((ph, i) => {
      const inRound = state.mode === 'playing' || state.mode === 'paused' || state.mode === 'result' || state.mode === 'intermission';
      let prog = 0;
      if (inRound) prog = clamp((state.elapsed - ph.at) / (ph.end - ph.at), 0, 1);
      const q = Math.round(prog * 200) / 200;
      if (force || ui['bar' + i] !== q) {
        el.phaseFills[i].style.width = (q * 100).toFixed(1) + '%';
        ui['bar' + i] = q;
      }
    });
    if (force || ui.barPhase !== state.phaseIndex) {
      updatePhaseBarClasses(state.phaseIndex);
      ui.barPhase = state.phaseIndex;
    }

    const offerOn = state.mode === 'playing' && state.offerTime > 0;
    if (offerOn) {
      const oStr = state.offerTime.toFixed(1).replace('.', ',') + ' с';
      if (force || ui.offer !== oStr) { el.offerTime.textContent = oStr; ui.offer = oStr; }
    }
    if (force || ui.offerOn !== offerOn) {
      el.offerChip.classList.toggle('is-on', offerOn);
      arena.classList.toggle('is-offer', offerOn);
      ui.offerOn = offerOn;
    }
  }

  function pop(node, scale = 1.12) {
    if (!node || state.reducedMotion || typeof node.animate !== 'function') return;
    try {
      node.animate(
        [{ transform: 'scale(1)' }, { transform: `scale(${scale})` }, { transform: 'scale(1)' }],
        { duration: 230, easing: 'cubic-bezier(.2,.8,.2,1)' }
      );
    } catch (e) { /* без анимации */ }
  }

  let liveTimer = 0;
  function announce(text) {
    if (!el.live) return;
    clearTimeout(liveTimer);
    liveTimer = window.setTimeout(() => { el.live.textContent = text; }, 60);
  }

  function applySoundUi() {
    soundButtons.forEach((btn) => {
      btn.classList.toggle('is-muted', !state.soundOn);
      btn.setAttribute('aria-label', state.soundOn ? 'Выключить звук' : 'Включить звук');
      btn.title = state.soundOn ? 'Звук и музыка (M)' : 'Включить звук и музыку (M)';
    });
    app.classList.toggle('sound-off', !state.soundOn);
  }

  function toggleSound() {
    state.soundOn = !state.soundOn;
    writeStore(STORE_SOUND, state.soundOn ? '1' : '0');
    applySoundUi();
    Sound.setEnabled(state.soundOn);
    if (state.soundOn) {
      if (state.mode === 'playing') Music.start(state.phaseIndex);
      Sound.ui();
    } else {
      Music.stop(0.05);
    }
  }

  function updateBestLabels() {
    el.menuBest.textContent = state.best > 0 ? fmt(state.best) : '—';
  }

  // ============================================================
  //  СТАТИСТИКА ПОБЕД (отдельный раздел, localStorage)
  // ============================================================
  function emptyStats() {
    return {
      sessions: 0, wins: 0, winStreak: 0, bestWinStreak: 0,
      bestScore: 0, bestRank: 0,
      totalLeads: 0, totalClicks: 0, totalOffers: 0,
      history: [],
    };
  }
  let stats = emptyStats();

  function num(v) {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }

  function plural(n, forms) {
    const n10 = n % 10, n100 = n % 100;
    if (n10 === 1 && n100 !== 11) return forms[0];
    if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return forms[1];
    return forms[2];
  }

  function loadStats() {
    const s = emptyStats();
    let raw = null;
    try { raw = JSON.parse(readStore(STORE_STATS) || 'null'); } catch (e) { raw = null; }
    if (!raw || typeof raw !== 'object') return s;
    s.sessions = num(raw.sessions);
    s.wins = Math.min(s.sessions, num(raw.wins));
    s.winStreak = Math.min(s.wins, num(raw.winStreak));
    s.bestWinStreak = Math.min(s.wins, Math.max(s.winStreak, num(raw.bestWinStreak)));
    s.bestScore = num(raw.bestScore);
    s.bestRank = clamp(num(raw.bestRank), 0, RANKS.length - 1);
    s.totalLeads = num(raw.totalLeads);
    s.totalClicks = num(raw.totalClicks);
    s.totalOffers = num(raw.totalOffers);
    if (Array.isArray(raw.history)) {
      s.history = raw.history.slice(0, 8).map((h) => {
        if (!h || typeof h !== 'object') return null;
        const score = num(h.score);
        return {
          win: !!h.win,
          score,
          leads: num(h.leads),
          rank: typeof h.rank === 'string' && h.rank ? h.rank.slice(0, 60) : getRank(score).title,
          rankLevel: clamp(num(h.rankLevel), 0, RANKS.length - 1),
          reason: h.reason === 'budget' ? 'budget' : 'time',
          date: num(h.date),
        };
      }).filter(Boolean);
    }
    return s;
  }

  function saveStats() {
    try { writeStore(STORE_STATS, JSON.stringify(stats)); } catch (e) { /* ок */ }
  }

  function recordResult(result) {
    const win = result.reason === 'time';
    stats.sessions += 1;
    if (win) {
      stats.wins += 1;
      stats.winStreak += 1;
      if (stats.winStreak > stats.bestWinStreak) stats.bestWinStreak = stats.winStreak;
    } else {
      stats.winStreak = 0;
    }
    stats.bestScore = Math.max(stats.bestScore, result.score);
    stats.bestRank = Math.max(stats.bestRank, result.rank.level);
    stats.totalLeads += result.leads;
    stats.totalClicks += result.clicks;
    stats.totalOffers += num(result.offers);
    stats.history.unshift({
      win,
      score: result.score,
      leads: result.leads,
      rank: result.rank.title,
      rankLevel: result.rank.level,
      reason: result.reason,
      date: Date.now(),
    });
    if (stats.history.length > 8) stats.history.length = 8;
    saveStats();
    updateStatsUi();
  }

  function updateStatsUi() {
    el.statsBadge.textContent = String(stats.wins);
    const has = stats.sessions > 0;
    el.statsEmpty.hidden = has;
    el.statsData.hidden = !has;
    if (!has) return;

    const rate = Math.round((stats.wins / stats.sessions) * 100);
    el.statsWins.textContent = fmt(stats.wins);
    el.statsWinsSub.textContent = `из ${fmt(stats.sessions)} ${plural(stats.sessions, ['смены', 'смен', 'смен'])} · ${rate}% побед`;
    el.statsRateFill.style.width = rate + '%';
    el.statsStreak.textContent = `Серия побед: ${stats.winStreak} · лучшая: ${stats.bestWinStreak}`;
    el.statsSessions.textContent = fmt(stats.sessions);
    el.statsLeads.textContent = fmt(stats.totalLeads);
    el.statsClicks.textContent = fmt(stats.totalClicks);
    el.statsOffers.textContent = fmt(stats.totalOffers);

    const best = Math.max(stats.bestScore, state.best);
    el.statsBestScore.textContent = best > 0 ? fmt(best) : '—';
    const br = getRank(best);
    el.statsBestRank.textContent = br.title;
    el.statsBestRank.dataset.rank = String(br.level);

    const list = el.statsHistory;
    list.textContent = '';
    for (const h of stats.history.slice(0, 8)) {
      const li = document.createElement('li');
      li.className = 'stats__row' + (h.win ? ' is-win' : '');
      const tag = document.createElement('span');
      tag.className = 'stats__tag ' + (h.win ? 'stats__tag--win' : 'stats__tag--lose');
      tag.textContent = h.win ? 'Победа' : 'Досрочно';
      const main = document.createElement('span');
      main.className = 'stats__row-main';
      const rank = document.createElement('span');
      rank.className = 'stats__row-rank';
      rank.textContent = h.rank;
      const meta = document.createElement('span');
      meta.className = 'stats__row-meta';
      const d = new Date(h.date);
      const dateStr = h.date && !isNaN(d.getTime())
        ? d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' })
        : '';
      meta.textContent = `${fmt(h.leads)} ${plural(h.leads, ['заявка', 'заявки', 'заявок'])}${dateStr ? ' · ' + dateStr : ''}`;
      main.append(rank, meta);
      const score = document.createElement('b');
      score.className = 'stats__row-score';
      score.textContent = fmt(h.score);
      li.append(tag, main, score);
      list.appendChild(li);
    }
  }

  function openStats() {
    if (state.mode !== 'menu' || state.statsOpen) return;
    state.statsOpen = true;
    updateStatsUi();
    el.menuScreen.hidden = true;
    el.statsScreen.hidden = false;
    try { el.statsCloseBtn.focus({ preventScroll: true }); } catch (e) { /* ок */ }
    Sound.ui();
    announce(`Статистика побед: ${stats.wins} из ${stats.sessions} смен.`);
  }

  function closeStats() {
    if (!state.statsOpen) return;
    state.statsOpen = false;
    el.statsScreen.hidden = true;
    if (state.mode === 'menu') el.menuScreen.hidden = false;
    try { el.statsOpenBtn.focus({ preventScroll: true }); } catch (e) { /* ок */ }
    Sound.ui();
  }

  // ============================================================
  //  ЭКРАНЫ И СЦЕНАРИЙ СМЕНЫ
  // ============================================================
  function setOverlay(which) {
    el.menuScreen.hidden = which !== 'menu';
    el.pauseScreen.hidden = which !== 'pause';
    el.resultScreen.hidden = which !== 'result';
    el.statsScreen.hidden = true;
    if (which !== 'menu') state.statsOpen = false;
  }

  function cancelScoreAnim() {
    if (scoreAnimId) { cancelAnimationFrame(scoreAnimId); scoreAnimId = 0; }
  }

  function resetRoundData(duration) {
    const dur = Number.isFinite(duration) && duration > 0 ? Math.min(600, duration) : CONFIG.duration;
    state.duration = dur;
    state.timeLeft = dur;
    state.elapsed = 0;
    state.phaseIndex = 0;
    state.intermission = null;

    state.score = 0; state.leads = 0; state.clicks = 0; state.offers = 0; state.slivs = 0;
    state.missedLeads = 0; state.caught = 0;
    state.combo = 0; state.bestCombo = 0; state.maxMult = 1;
    state.budget = CONFIG.startBudget;
    state.offerTime = 0;

    state.tokens.length = 0;
    state.particles.length = 0;
    state.floaters.length = 0;
    state.rings.length = 0;

    state.spawnTimer = 0.95;
    state.forced = ['click', 'click'];
    state.shake = 0;
    state.flash = 0;
    state.lastTickSec = Math.ceil(dur);

    state.keys.left = false;
    state.keys.right = false;
    state.inputMode = 'pointer';
    state.pointerX = null;

    const c = state.catcher;
    const margin = c.w / 2 + 10;
    c.x = clamp(W / 2, margin, Math.max(margin, W - margin));
    c.targetX = c.x;
    c.squash = 0; c.glow = 0; c.hurt = 0;

    state.hintHidden = false;
    el.controlHint.classList.remove('is-hidden');
    el.offerChip.classList.remove('is-on');
    arena.classList.remove('is-offer');
    ui.offerOn = false;
    ui.score = ''; ui.leads = ''; ui.timer = ''; ui.phase = ''; ui.budget = -1;
    ui.budgetPct = -1; ui.mult = -1; ui.offer = -1; ui.urgent = null; ui.low = null; ui.mid = null;
    ui.bar0 = -1; ui.bar1 = -1; ui.bar2 = -1; ui.barPhase = -1; ui.track = '';
  }

  function startRound(opts) {
    const duration = opts && Number.isFinite(Number(opts.duration)) && Number(opts.duration) > 0
      ? Number(opts.duration)
      : CONFIG.duration;
    Sound.ensure();
    state.roundId++;
    cancelScoreAnim();
    hideBanner();
    setOverlay(null);
    resetRoundData(duration);
    app.dataset.phase = '0';
    // Смена открывается выходом ведьмочки с карточкой «Раунд 1 · Разогрев»
    beginIntermission(0);
  }

  function pauseGame() {
    if (state.mode !== 'playing') return;
    state.mode = 'paused';
    state.keys.left = false;
    state.keys.right = false;
    hideBanner();
    Music.stop(0.15);
    app.dataset.mode = 'paused';
    setOverlay('pause');
    announce('Пауза. Таймер остановлен.');
    try { el.resumeBtn.focus({ preventScroll: true }); } catch (e) { /* ок */ }
  }

  function resumeGame() {
    if (state.mode !== 'paused') return;
    setOverlay(null);
    state.mode = 'playing';
    state.keys.left = false;
    state.keys.right = false;
    state.inputMode = 'pointer';
    app.dataset.mode = 'playing';
    lastTs = performance.now();
    arena.focus({ preventScroll: true });
    Music.start(state.phaseIndex);
    Sound.ui();
    announce('Продолжаем.');
  }

  function finishRound(reason) {
    if (state.mode !== 'playing') return;
    state.mode = 'result';
    state.keys.left = false;
    state.keys.right = false;
    hideBanner();
    hideHint();
    Music.stop(0.3);
    el.offerChip.classList.remove('is-on');
    arena.classList.remove('is-offer');

    const finalScore = Math.max(0, Math.round(state.score));
    state.score = finalScore;
    const prevBest = state.best;
    const isRecord = finalScore > prevBest;
    if (isRecord) {
      state.best = finalScore;
      writeStore(STORE_BEST, String(finalScore));
      updateBestLabels();
    }

    const rank = getRank(finalScore);
    const result = {
      reason,
      score: finalScore,
      leads: state.leads,
      clicks: state.clicks,
      offers: state.offers,
      maxMult: state.maxMult,
      slivs: state.slivs,
      budget: Math.max(0, Math.round(state.budget)),
      rank, isRecord, prevBest,
    };

    recordResult(result);

    el.resultKicker.textContent = reason === 'budget'
      ? `Досрочный финиш · ${fmtClock(state.elapsed)}`
      : `Победа · Смена ${fmtClock(state.duration)}`;
    el.resultRank.textContent = rank.title;
    el.resultRank.dataset.rank = String(rank.level);
    el.resultPhrase.textContent = reason === 'budget'
      ? `${rank.phrase} В следующий раз просто обходите «−₽» стороной.`
      : rank.phrase;
    el.statLeads.textContent = fmt(result.leads);
    el.statClicks.textContent = fmt(result.clicks);
    el.statMult.textContent = '×' + result.maxMult;
    el.statSlivs.textContent = fmt(result.slivs);
    el.statBudget.textContent = result.budget + '%';

    el.newRecord.hidden = !isRecord;
    const showOldBest = !isRecord && prevBest > 0;
    el.resultBest.hidden = !showOldBest;
    if (showOldBest) el.resultBest.textContent = `Рекорд: ${fmt(prevBest)}`;

    cancelScoreAnim();
    if (state.reducedMotion || finalScore === 0) {
      el.resultScore.textContent = fmt(finalScore);
    } else {
      const started = performance.now();
      el.resultScore.textContent = '0';
      const durationMs = 850;
      const tick = (now) => {
        const t = clamp((now - started) / durationMs, 0, 1);
        const eased = 1 - Math.pow(1 - t, 3);
        el.resultScore.textContent = fmt(finalScore * eased);
        if (t < 1) scoreAnimId = requestAnimationFrame(tick);
        else { el.resultScore.textContent = fmt(finalScore); scoreAnimId = 0; }
      };
      scoreAnimId = requestAnimationFrame(tick);
    }

    app.dataset.mode = 'result';
    setOverlay('result');
    syncHud(true);
    Sound.finish(reason, isRecord);
    announce(`Смена завершена. ${fmt(finalScore)} баллов. ${rank.title}.`);
    try { el.againBtn.focus({ preventScroll: true }); } catch (e) { /* ок */ }
  }

  function resetToMenu(focusStart = false) {
    state.roundId++;
    cancelScoreAnim();
    hideBanner();
    Music.stop(0.18);
    state.mode = 'menu';
    state.intermission = null;
    state.statsOpen = false;
    app.dataset.mode = 'menu';
    app.dataset.phase = '0';
    resetRoundData(CONFIG.duration);
    state.attractT = 0;
    state.spawnTimer = 0.4;
    state.hintHidden = true;
    el.controlHint.classList.add('is-hidden');
    const c = state.catcher;
    c.x = c.targetX = clamp(W / 2, c.w / 2 + 10, Math.max(c.w / 2 + 10, W - c.w / 2 - 10));
    c.glow = 0; c.hurt = 0; c.squash = 0;
    setOverlay('menu');
    updatePhaseBarClasses(0);
    syncHud(true);
    if (focusStart) {
      try { el.startBtn.focus({ preventScroll: true }); } catch (e) { /* ок */ }
    }
  }

  function goToMenu() {
    if (state.mode === 'playing') return;
    resetToMenu(true);
    Sound.ui();
    announce('Главное меню.');
  }

  // ============================================================
  //  ВВОД
  // ============================================================
  function isButtonFocused() {
    const a = document.activeElement;
    return !!(a && a !== document.body && a.closest && a.closest('button'));
  }

  function setPointerFromEvent(e) {
    if (state.mode !== 'playing') return;
    const rect = canvas.getBoundingClientRect();
    const c = state.catcher;
    const margin = c.w / 2 + 10;
    const x = clamp(e.clientX - rect.left, margin, Math.max(margin, W - margin));
    state.inputMode = 'pointer';
    state.pointerX = x;
    c.targetX = x;
    hideHint();
  }

  function setMoveKey(side, down) {
    if (state.mode !== 'playing') { state.keys[side] = false; return; }
    const c = state.catcher;
    if (down) {
      if (state.inputMode !== 'keys') {
        state.inputMode = 'keys';
        c.targetX = c.x;
      }
      state.keys[side] = true;
      hideHint();
    } else {
      state.keys[side] = false;
    }
  }

  function onKeyDown(e) {
    const code = e.code;

    if (code === 'KeyM' && !e.repeat) {
      toggleSound();
      return;
    }

    if (state.statsOpen) {
      if (code === 'Escape') {
        e.preventDefault();
        if (!e.repeat) closeStats();
      }
      return;
    }

    if (state.mode === 'intermission') {
      if (code === 'Escape') {
        e.preventDefault();
        if (!e.repeat) skipIntermission();
        return;
      }
      if (code === 'Space' || code === 'Enter') {
        if (isButtonFocused()) return;
        e.preventDefault();
        if (!e.repeat) skipIntermission();
      }
      return;
    }

    if (state.mode === 'playing') {
      if (code === 'ArrowLeft' || code === 'KeyA') {
        e.preventDefault();
        setMoveKey('left', true);
        return;
      }
      if (code === 'ArrowRight' || code === 'KeyD') {
        e.preventDefault();
        setMoveKey('right', true);
        return;
      }
      if (code === 'Space' && isButtonFocused()) return; // не мешаем кнопке звука/паузы
      if (code === 'Space' || code === 'Escape' || code === 'KeyP') {
        e.preventDefault();
        if (!e.repeat) pauseGame();
        return;
      }
      return;
    }

    if (state.mode === 'paused') {
      if (code === 'Escape' || code === 'KeyP') {
        e.preventDefault();
        if (!e.repeat) resumeGame();
        return;
      }
      if ((code === 'Space' || code === 'Enter') && !isButtonFocused()) {
        e.preventDefault();
        if (!e.repeat) resumeGame();
      }
      return;
    }

    if (state.mode === 'menu') {
      if ((code === 'Enter' || code === 'Space') && !isButtonFocused()) {
        e.preventDefault();
        if (!e.repeat) startRound();
      }
      return;
    }

    if (state.mode === 'result') {
      if (code === 'Escape') {
        e.preventDefault();
        if (!e.repeat) goToMenu();
        return;
      }
      if ((code === 'Enter' || code === 'Space') && !isButtonFocused()) {
        e.preventDefault();
        if (!e.repeat) startRound();
      }
    }
  }

  function onKeyUp(e) {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') state.keys.left = false;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') state.keys.right = false;
  }

  function bindEvents() {
    el.startBtn.addEventListener('click', () => startRound());
    el.pauseBtn.addEventListener('click', pauseGame);
    el.resumeBtn.addEventListener('click', resumeGame);
    el.restartBtn.addEventListener('click', () => startRound());
    el.pauseMenuBtn.addEventListener('click', goToMenu);
    el.againBtn.addEventListener('click', () => startRound());
    el.menuBtn.addEventListener('click', goToMenu);
    el.skipShowBtn.addEventListener('click', () => { if (state.mode === 'intermission') skipIntermission(); });
    el.statsOpenBtn.addEventListener('click', openStats);
    el.statsCloseBtn.addEventListener('click', closeStats);
    el.statsBackBtn.addEventListener('click', closeStats);
    el.statsPlayBtn.addEventListener('click', () => startRound());
    soundButtons.forEach((btn) => btn.addEventListener('click', (e) => {
      toggleSound();
      // после клика мышью снимаем фокус, чтобы Пробел снова управлял игрой
      if (e.detail > 0) { try { btn.blur(); } catch (err) { /* ок */ } }
    }));

    arena.addEventListener('pointermove', setPointerFromEvent);
    arena.addEventListener('pointerdown', (e) => {
      if (state.mode === 'intermission') {
        e.preventDefault();
        skipIntermission();
        return;
      }
      if (state.mode !== 'playing') return;
      e.preventDefault();
      setPointerFromEvent(e);
      Sound.ensure();
    });

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const autoPause = () => {
      state.keys.left = false;
      state.keys.right = false;
      if (state.mode === 'playing') pauseGame();
      else if (state.mode === 'intermission') {
        finishIntermission();
        pauseGame();
      }
    };
    window.addEventListener('blur', autoPause);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) autoPause();
    });

    window.addEventListener('resize', resizeCanvas);
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => resizeCanvas());
      ro.observe(arena);
    }
    if (rmQuery) {
      const onChange = (ev) => { state.reducedMotion = ev.matches; };
      if (rmQuery.addEventListener) rmQuery.addEventListener('change', onChange);
      else if (rmQuery.addListener) rmQuery.addListener(onChange);
    }
  }

  // ============================================================
  //  ГЛАВНЫЙ ЦИКЛ
  // ============================================================
  function updatePlaying(dt) {
    updateTimers(dt);
    if (state.mode !== 'playing') return;

    updateSpawning(dt);
    updateTokens(dt, false);
    if (state.mode !== 'playing') return;

    updateCatcher(dt);
    updateEffects(dt);

    if (!state.hintHidden && state.elapsed > 8) hideHint();
    syncHud();
  }

  function loop(ts) {
    requestAnimationFrame(loop);
    if (!lastTs) lastTs = ts;
    const dt = clamp((ts - lastTs) / 1000, 0, 0.033);
    lastTs = ts;

    if (state.mode === 'playing') {
      if (dt > 0) updatePlaying(dt);
    } else if (state.mode === 'intermission') {
      if (dt > 0) updateIntermission(dt);
    } else if (state.mode === 'menu') {
      if (dt > 0) updateAttract(dt);
    }
    render();
  }

  // ============================================================
  //  СТАРТ
  // ============================================================
  function init() {
    const savedBest = parseInt(readStore(STORE_BEST), 10);
    state.best = Number.isFinite(savedBest) && savedBest > 0 ? savedBest : 0;
    state.soundOn = readStore(STORE_SOUND) !== '0';

    stats = loadStats();
    if (state.best > stats.bestScore) stats.bestScore = state.best;
    stats.bestRank = Math.max(stats.bestRank, getRank(Math.max(stats.bestScore, state.best)).level);
    if (stats.bestScore > state.best) {
      state.best = stats.bestScore;
      writeStore(STORE_BEST, String(state.best));
    }
    applySoundUi();
    updateBestLabels();
    updateStatsUi();

    // размеры до первого сброса
    resizeCanvas();
    buildSprites();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => { buildSprites(); }).catch(() => {});
    }

    bindEvents();
    setOverlay('menu');
    resetToMenu(false);
    lastTs = performance.now();
    requestAnimationFrame(loop);

    if (DEBUG) {
      window.__vedma = {
        state, config: CONFIG, phases: PHASES, ranks: RANKS, tracks: TRACKS, music: Music,
        startRound, pauseGame, resumeGame, finishRound, goToMenu, skipIntermission, openStats, closeStats,
        get stats() { return stats; },
        spawn: (type, x, y, vy) => spawnToken(type, { x, y, vy }),
        advance: (seconds) => {
          let left = clamp(Number(seconds) || 0, 0, 30);
          while (left > 1e-6 && (state.mode === 'playing' || state.mode === 'intermission')) {
            const d = Math.min(1 / 60, left);
            if (state.mode === 'playing') updatePlaying(d);
            else updateIntermission(d);
            left -= d;
          }
        },
        skipShow: () => { if (state.mode === 'intermission') finishIntermission(); },
        comboMult,
        get dims() { return { W, H, SCALE, TOKEN_SCALE, DPR }; },
      };
    }
  }

  init();
})();
