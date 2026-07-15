// =============================================================================
// Typing Personality Analyzer
// keystroke timing is surprisingly unique per person - it's actually used in
// biometric authentication. we're using the same underlying metrics but mapping
// them to "personality" traits for fun.
// =============================================================================

(function () {
    'use strict';

    // =========================================================================
    // Prompts - things that get people typing naturally
    // =========================================================================
    const PROMPTS = [
        "Describe your perfect morning from the moment you wake up.",
        "Write about something you're genuinely excited about right now.",
        "Explain your favorite hobby to someone who's never heard of it.",
        "Describe a place that makes you feel completely at peace.",
        "Write about a skill you wish you had and why.",
        "Tell the story of the best meal you've ever had.",
        "Describe what your ideal weekend looks like.",
        "Write about a conversation that changed how you think about something.",
        "Explain why your favorite movie or book matters to you.",
        "Describe the view from your window right now, real or imagined.",
        "Write about a small moment from today that you noticed.",
        "Explain something complicated in the simplest way you can.",
        "Describe how you'd spend a surprise day off with no obligations.",
        "Write about a person who influenced you without realizing it.",
        "Tell the story of how you got into your current line of work.",
        "Describe your relationship with technology - love, hate, or complicated?",
        "Write about a fear you've overcome or are working on overcoming.",
        "Explain what 'home' means to you beyond just a physical place.",
    ];

    // =========================================================================
    // "Average" typist benchmarks (rough population medians from typing studies)
    // these are ballpark numbers - actual research shows huge variance
    // =========================================================================
    const AVERAGE_TYPIST = {
        wpm: 42,
        keystrokeInterval: 180, // ms between keys
        backspaceRate: 0.07, // 7% of keystrokes are backspace
        pauseFrequency: 0.15, // 15% of intervals are "pauses" (>500ms)
        burstLength: 8, // keys before a pause
        rhythmConsistency: 0.6, // coefficient of variation inverse (higher = more consistent)
    };

    // =========================================================================
    // State
    // =========================================================================
    let state = {
        isTyping: false,
        startTime: null,
        keystrokes: [], // { key, timestamp, interval }
        backspaceCount: 0,
        totalKeystrokes: 0,
        shiftCount: 0,
        punctuationCount: 0,
        capsLockPresses: 0,
        wordCount: 0,
        // intervals between keystrokes in ms
        intervals: [],
        // pauses > 500ms
        pauses: [],
        // "bursts" - sequences of keys with <200ms intervals
        bursts: [],
        currentBurst: 0,
        sessions: JSON.parse(localStorage.getItem('typing-sessions') || '[]'),
    };

    // =========================================================================
    // DOM Elements
    // =========================================================================
    const els = {
        promptText: document.getElementById('prompt-text'),
        newPromptBtn: document.getElementById('new-prompt-btn'),
        typingArea: document.getElementById('typing-area'),
        analyzeBtn: document.getElementById('analyze-btn'),
        liveWpm: document.getElementById('live-wpm'),
        liveWords: document.getElementById('live-words'),
        liveCorrections: document.getElementById('live-corrections'),
        liveTime: document.getElementById('live-time'),
        rhythmCanvas: document.getElementById('rhythm-canvas'),
        resultsSection: document.getElementById('results-section'),
        resultsTagline: document.getElementById('results-tagline'),
        traitsGrid: document.getElementById('traits-grid'),
        radarCanvas: document.getElementById('radar-canvas'),
        heatmapCanvas: document.getElementById('heatmap-canvas'),
        signatureCanvas: document.getElementById('signature-canvas'),
        comparisonBars: document.getElementById('comparison-bars'),
        historyList: document.getElementById('history-list'),
        retakeBtn: document.getElementById('retake-btn'),
        shareBtn: document.getElementById('share-btn'),
        typingSection: document.getElementById('typing-section'),
        promptSection: document.getElementById('prompt-section'),
        visualizerSection: document.getElementById('visualizer-section'),
    };

    // =========================================================================
    // Initialize
    // =========================================================================
    function init() {
        setRandomPrompt();
        setupEventListeners();
        setupRhythmCanvas();
        renderHistory();
    }

    function setRandomPrompt() {
        const prompt = PROMPTS[Math.floor(Math.random() * PROMPTS.length)];
        els.promptText.textContent = prompt;
    }

    function setupEventListeners() {
        els.newPromptBtn.addEventListener('click', setRandomPrompt);
        els.typingArea.addEventListener('keydown', handleKeyDown);
        els.typingArea.addEventListener('input', handleInput);
        els.analyzeBtn.addEventListener('click', runAnalysis);
        els.retakeBtn.addEventListener('click', resetForRetake);
        els.shareBtn.addEventListener('click', copyResults);
    }

    // =========================================================================
    // Keystroke Tracking
    // the core of this whole thing - capturing the temporal fingerprint of typing
    // =========================================================================

    function handleKeyDown(e) {
        const now = performance.now();

        // start tracking on first keystroke
        if (!state.isTyping) {
            state.isTyping = true;
            state.startTime = now;
            startTimer();
        }

        state.totalKeystrokes++;

        // track backspaces - correction frequency is a strong personality signal
        if (e.key === 'Backspace' || e.key === 'Delete') {
            state.backspaceCount++;
            updateLiveCorrections();
        }

        // shift usage - expressiveness indicator
        if (e.key === 'Shift') {
            state.shiftCount++;
        }

        // caps lock - rare but telling
        if (e.key === 'CapsLock') {
            state.capsLockPresses++;
        }

        // punctuation habits
        if (/[.,!?;:'"()\-\[\]{}]/.test(e.key)) {
            state.punctuationCount++;
        }

        // calculate interval from previous keystroke
        const lastKeystroke = state.keystrokes[state.keystrokes.length - 1];
        const interval = lastKeystroke ? now - lastKeystroke.timestamp : 0;

        const keystroke = {
            key: e.key,
            timestamp: now,
            interval: interval,
        };

        state.keystrokes.push(keystroke);

        if (interval > 0) {
            state.intervals.push(interval);

            // pause detection - 500ms+ gap means you stopped to think
            // this threshold comes from typing research, not arbitrary
            if (interval > 500) {
                state.pauses.push(interval);
                // end current burst
                if (state.currentBurst > 0) {
                    state.bursts.push(state.currentBurst);
                    state.currentBurst = 0;
                }
            } else {
                state.currentBurst++;
            }
        }

        // update the live rhythm visualizer
        drawRhythmBar(interval);
    }

    function handleInput() {
        const text = els.typingArea.value;
        const words = text.trim().split(/\s+/).filter(w => w.length > 0);
        state.wordCount = words.length;

        els.liveWords.textContent = state.wordCount;
        updateLiveWpm();

        // enable analyze button after 50 words
        els.analyzeBtn.disabled = state.wordCount < 50;
    }

    // =========================================================================
    // Live Stats
    // =========================================================================

    let timerInterval = null;

    function startTimer() {
        timerInterval = setInterval(() => {
            const elapsed = (performance.now() - state.startTime) / 1000;
            const mins = Math.floor(elapsed / 60);
            const secs = Math.floor(elapsed % 60);
            els.liveTime.textContent = `${mins}:${secs.toString().padStart(2, '0')}`;
            updateLiveWpm();
        }, 1000);
    }

    function updateLiveWpm() {
        if (!state.startTime) return;
        const elapsedMin = (performance.now() - state.startTime) / 60000;
        if (elapsedMin < 0.05) return; // don't calculate for first 3 seconds
        const wpm = Math.round(state.wordCount / elapsedMin);
        els.liveWpm.textContent = wpm;
    }

    function updateLiveCorrections() {
        els.liveCorrections.textContent = state.backspaceCount;
    }

    // =========================================================================
    // Rhythm Canvas - real-time bar visualization of keystroke intervals
    // each bar represents the time gap between two successive keystrokes
    // =========================================================================

    let rhythmCtx = null;
    let rhythmBars = [];
    const MAX_RHYTHM_BARS = 100;

    function setupRhythmCanvas() {
        const canvas = els.rhythmCanvas;
        const dpr = window.devicePixelRatio || 1;
        const rect = canvas.getBoundingClientRect();
        canvas.width = rect.width * dpr;
        canvas.height = rect.height * dpr;
        rhythmCtx = canvas.getContext('2d');
        rhythmCtx.scale(dpr, dpr);
    }

    function drawRhythmBar(interval) {
        if (!rhythmCtx) return;

        // normalize interval to a height (0-1), capping at 1000ms
        const normalized = Math.min(interval / 1000, 1);
        rhythmBars.push(normalized);
        if (rhythmBars.length > MAX_RHYTHM_BARS) {
            rhythmBars.shift();
        }

        const canvas = els.rhythmCanvas;
        const rect = canvas.getBoundingClientRect();
        const width = rect.width;
        const height = rect.height;
        const barWidth = width / MAX_RHYTHM_BARS;

        rhythmCtx.clearRect(0, 0, width, height);

        rhythmBars.forEach((bar, i) => {
            const barHeight = bar * (height - 10);
            const x = i * barWidth;
            const y = height - barHeight;

            // color based on speed - fast=cyan, slow=magenta
            const hue = (1 - bar) * 180; // 180=cyan, 0=red-ish
            rhythmCtx.fillStyle = `hsl(${hue}, 100%, 60%)`;
            rhythmCtx.globalAlpha = 0.4 + (i / rhythmBars.length) * 0.6; // fade older bars
            rhythmCtx.fillRect(x + 1, y, barWidth - 2, barHeight);
        });

        rhythmCtx.globalAlpha = 1;
    }

    // =========================================================================
    // Analysis Engine
    // the "personality" mapping is mostly for fun but the underlying metrics
    // are real - they're used in keystroke dynamics research
    // =========================================================================

    function runAnalysis() {
        // end current burst if active
        if (state.currentBurst > 0) {
            state.bursts.push(state.currentBurst);
        }

        const metrics = computeMetrics();
        const personality = computePersonality(metrics);
        const tagline = generateTagline(personality);

        // save session
        const session = {
            date: new Date().toISOString(),
            wordCount: state.wordCount,
            wpm: metrics.wpm,
            personality: personality,
            tagline: tagline,
            metrics: metrics,
        };
        state.sessions.push(session);
        localStorage.setItem('typing-sessions', JSON.stringify(state.sessions));

        // render results
        renderResults(metrics, personality, tagline);
    }

    function computeMetrics() {
        const elapsedMin = (performance.now() - state.startTime) / 60000;
        const wpm = Math.round(state.wordCount / elapsedMin);

        // basic stats
        const avgInterval = mean(state.intervals);
        const intervalStdDev = stddev(state.intervals);
        // coefficient of variation - lower = more rhythmic
        const rhythmCV = intervalStdDev / avgInterval;

        // backspace rate: what percentage of all keystrokes were corrections
        const backspaceRate = state.backspaceCount / state.totalKeystrokes;

        // pause metrics
        const pauseFrequency = state.pauses.length / state.intervals.length;
        const avgPauseDuration = state.pauses.length > 0 ? mean(state.pauses) : 0;

        // burst metrics - how many keys you type between pauses
        const avgBurstLength = state.bursts.length > 0 ? mean(state.bursts) : 0;
        const burstVariation = state.bursts.length > 1 ? stddev(state.bursts) / mean(state.bursts) : 0;

        // expressiveness: punctuation + shift usage relative to total
        const punctuationRate = state.punctuationCount / state.totalKeystrokes;
        const shiftRate = state.shiftCount / state.totalKeystrokes;

        // speed consistency: split intervals into chunks and compare chunk averages
        const chunkSize = Math.max(10, Math.floor(state.intervals.length / 10));
        const chunks = [];
        for (let i = 0; i < state.intervals.length; i += chunkSize) {
            const chunk = state.intervals.slice(i, i + chunkSize);
            if (chunk.length >= 5) chunks.push(mean(chunk));
        }
        const speedVariation = chunks.length > 1 ? stddev(chunks) / mean(chunks) : 0;

        return {
            wpm,
            avgInterval,
            intervalStdDev,
            rhythmCV,
            backspaceRate,
            pauseFrequency,
            avgPauseDuration,
            avgBurstLength,
            burstVariation,
            punctuationRate,
            shiftRate,
            speedVariation,
            totalKeystrokes: state.totalKeystrokes,
            elapsedMin,
        };
    }

    function computePersonality(m) {
        // each trait is a 0-1 scale between two poles
        // the mapping functions are tuned based on typical typing behavior ranges

        // Impulsive (1) vs Deliberate (0)
        // fast typing + lots of corrections = impulsive
        // slow typing + few corrections = deliberate
        const impulsiveScore = clamp(
            (normalize(m.wpm, 20, 80) * 0.5) +
            (normalize(m.backspaceRate, 0, 0.15) * 0.5),
            0, 1
        );

        // Confident (1) vs Perfectionist (0)
        // few corrections + steady pace = confident
        // many corrections + pauses after corrections = perfectionist
        const confidentScore = clamp(
            1 - normalize(m.backspaceRate, 0, 0.12),
            0, 1
        );

        // Rhythmic (1) vs Erratic (0)
        // low coefficient of variation = rhythmic
        // the CV of keystroke intervals is the purest measure of typing rhythm
        const rhythmicScore = clamp(
            1 - normalize(m.rhythmCV, 0.3, 1.5),
            0, 1
        );

        // Expressive (1) vs Minimal (0)
        // punctuation, shift usage, varied sentence structure
        const expressiveScore = clamp(
            (normalize(m.punctuationRate, 0.01, 0.08) * 0.6) +
            (normalize(m.shiftRate, 0.02, 0.12) * 0.4),
            0, 1
        );

        // Steady (1) vs Bursty (0)
        // steady = consistent speed throughout
        // bursty = type fast then long pause, repeat
        const steadyScore = clamp(
            1 - normalize(m.burstVariation, 0.2, 1.2),
            0, 1
        );

        // Contemplative (1) vs Reactive (0)
        // long pauses before typing = contemplative
        // short/no pauses = reactive stream of consciousness
        const contemplativeScore = clamp(
            normalize(m.pauseFrequency, 0.05, 0.3),
            0, 1
        );

        return {
            impulsive: impulsiveScore,
            confident: confidentScore,
            rhythmic: rhythmicScore,
            expressive: expressiveScore,
            steady: steadyScore,
            contemplative: contemplativeScore,
        };
    }

    function generateTagline(p) {
        // pick the most dominant traits and combine them into a fun label
        const dominantTraits = [];

        if (p.impulsive > 0.65) dominantTraits.push('The Fast Thinker');
        else if (p.impulsive < 0.35) dominantTraits.push('The Careful Crafter');

        if (p.confident > 0.7) dominantTraits.push('Bold & Certain');
        else if (p.confident < 0.3) dominantTraits.push('The Polisher');

        if (p.rhythmic > 0.7) dominantTraits.push('Metronomic');
        else if (p.rhythmic < 0.3) dominantTraits.push('Jazz Hands');

        if (p.expressive > 0.7) dominantTraits.push('Punctuation Poet');
        else if (p.expressive < 0.3) dominantTraits.push('Minimalist');

        if (p.steady > 0.7) dominantTraits.push('The Marathon Runner');
        else if (p.steady < 0.3) dominantTraits.push('Sprint & Rest');

        if (p.contemplative > 0.7) dominantTraits.push('The Deep Thinker');
        else if (p.contemplative < 0.3) dominantTraits.push('Stream of Consciousness');

        if (dominantTraits.length === 0) {
            return 'The Balanced Typist - a little of everything';
        }

        return dominantTraits.slice(0, 3).join(' / ');
    }

    // =========================================================================
    // Rendering Results
    // =========================================================================

    function renderResults(metrics, personality, tagline) {
        // hide typing section, show results
        els.typingSection.style.display = 'none';
        els.promptSection.style.display = 'none';
        els.visualizerSection.style.display = 'none';
        els.resultsSection.classList.remove('hidden');
        els.resultsTagline.textContent = tagline;

        renderTraits(personality);
        renderRadarChart(personality);
        renderHeatmap();
        renderSignature();
        renderComparison(metrics);
        renderHistory();

        // scroll to results
        els.resultsSection.scrollIntoView({ behavior: 'smooth' });
    }

    function renderTraits(personality) {
        const traitDefs = [
            {
                key: 'impulsive',
                leftLabel: 'Deliberate',
                rightLabel: 'Impulsive',
                color: '--accent-cyan',
                descriptions: {
                    low: 'You think before each keystroke. Measured, intentional, precise.',
                    mid: 'A balanced approach - sometimes quick, sometimes considered.',
                    high: 'You type first, edit later. Fast fingers, racing thoughts.',
                },
            },
            {
                key: 'confident',
                leftLabel: 'Perfectionist',
                rightLabel: 'Confident',
                color: '--accent-green',
                descriptions: {
                    low: 'You refine as you go. Every word must earn its place.',
                    mid: 'You correct when needed but don\'t obsess.',
                    high: 'Rarely second-guess yourself. First draft energy.',
                },
            },
            {
                key: 'rhythmic',
                leftLabel: 'Erratic',
                rightLabel: 'Rhythmic',
                color: '--accent-purple',
                descriptions: {
                    low: 'Your typing is unpredictable - fast bursts then sudden stops.',
                    mid: 'Mostly steady with occasional tempo changes.',
                    high: 'Like a metronome. Consistent, reliable, hypnotic.',
                },
            },
            {
                key: 'expressive',
                leftLabel: 'Minimal',
                rightLabel: 'Expressive',
                color: '--accent-magenta',
                descriptions: {
                    low: 'Clean and stripped down. You let words speak for themselves.',
                    mid: 'Moderate use of punctuation and emphasis.',
                    high: 'You paint with punctuation! Caps, dashes, exclamations - the full palette.',
                },
            },
            {
                key: 'steady',
                leftLabel: 'Bursty',
                rightLabel: 'Steady',
                color: '--accent-orange',
                descriptions: {
                    low: 'Sprint then rest. Your typing comes in waves.',
                    mid: 'Mix of sustained typing and brief pauses.',
                    high: 'Marathon pace. You maintain speed throughout.',
                },
            },
            {
                key: 'contemplative',
                leftLabel: 'Reactive',
                rightLabel: 'Contemplative',
                color: '--accent-yellow',
                descriptions: {
                    low: 'Stream of consciousness - thoughts flow straight to keys.',
                    mid: 'Brief thinking pauses between ideas.',
                    high: 'You pause to compose thoughts before committing them.',
                },
            },
        ];

        els.traitsGrid.innerHTML = '';

        traitDefs.forEach((def, i) => {
            const value = personality[def.key];
            const description = value < 0.35 ? def.descriptions.low :
                value > 0.65 ? def.descriptions.high : def.descriptions.mid;

            const card = document.createElement('div');
            card.className = 'trait-card';
            card.style.animationDelay = `${i * 0.1}s`;

            card.innerHTML = `
                <div class="trait-labels">
                    <span class="trait-label-left">${def.leftLabel}</span>
                    <span class="trait-label-right">${def.rightLabel}</span>
                </div>
                <div class="trait-bar-container">
                    <div class="trait-bar" style="width: 0%; background: linear-gradient(90deg, var(${def.color}), var(--accent-magenta));"></div>
                    <div class="trait-indicator" style="left: 0%;"></div>
                </div>
                <p class="trait-description">${description}</p>
            `;

            els.traitsGrid.appendChild(card);

            // animate after a frame
            requestAnimationFrame(() => {
                setTimeout(() => {
                    const bar = card.querySelector('.trait-bar');
                    const indicator = card.querySelector('.trait-indicator');
                    bar.style.width = `${value * 100}%`;
                    indicator.style.left = `${value * 100}%`;
                }, 100 + i * 150);
            });
        });
    }

    // =========================================================================
    // Radar Chart - drawn on canvas because it's more fun that way
    // =========================================================================

    function renderRadarChart(personality) {
        const canvas = els.radarCanvas;
        const dpr = window.devicePixelRatio || 1;
        const rect = canvas.getBoundingClientRect();
        canvas.width = rect.width * dpr;
        canvas.height = rect.height * dpr;
        const ctx = canvas.getContext('2d');
        ctx.scale(dpr, dpr);

        const width = rect.width;
        const height = rect.height;
        const centerX = width / 2;
        const centerY = height / 2;
        const radius = Math.min(width, height) * 0.35;

        const traits = [
            { label: 'Impulsive', value: personality.impulsive },
            { label: 'Confident', value: personality.confident },
            { label: 'Rhythmic', value: personality.rhythmic },
            { label: 'Expressive', value: personality.expressive },
            { label: 'Steady', value: personality.steady },
            { label: 'Contemplative', value: personality.contemplative },
        ];

        const numAxes = traits.length;
        const angleStep = (Math.PI * 2) / numAxes;

        // draw grid rings
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
        ctx.lineWidth = 1;
        for (let ring = 1; ring <= 4; ring++) {
            const r = (ring / 4) * radius;
            ctx.beginPath();
            for (let i = 0; i <= numAxes; i++) {
                const angle = i * angleStep - Math.PI / 2;
                const x = centerX + Math.cos(angle) * r;
                const y = centerY + Math.sin(angle) * r;
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
            ctx.stroke();
        }

        // draw axis lines
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
        for (let i = 0; i < numAxes; i++) {
            const angle = i * angleStep - Math.PI / 2;
            ctx.beginPath();
            ctx.moveTo(centerX, centerY);
            ctx.lineTo(
                centerX + Math.cos(angle) * radius,
                centerY + Math.sin(angle) * radius
            );
            ctx.stroke();
        }

        // animate the data polygon
        animateRadar(ctx, traits, centerX, centerY, radius, angleStep, numAxes);
    }

    function animateRadar(ctx, traits, centerX, centerY, radius, angleStep, numAxes) {
        let progress = 0;
        const duration = 1500;
        const startTime = performance.now();

        function frame() {
            const elapsed = performance.now() - startTime;
            progress = Math.min(elapsed / duration, 1);
            const eased = easeOutCubic(progress);

            // clear only the data area (redraw is cheap)
            const canvas = els.radarCanvas;
            const rect = canvas.getBoundingClientRect();

            // redraw grid (we cleared it)
            // actually let's just layer on top - canvas composite

            // draw filled polygon
            ctx.beginPath();
            for (let i = 0; i <= numAxes; i++) {
                const idx = i % numAxes;
                const angle = idx * angleStep - Math.PI / 2;
                const r = traits[idx].value * radius * eased;
                const x = centerX + Math.cos(angle) * r;
                const y = centerY + Math.sin(angle) * r;
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
            ctx.fillStyle = 'rgba(0, 240, 255, 0.15)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(0, 240, 255, 0.8)';
            ctx.lineWidth = 2;
            ctx.stroke();

            // draw data points
            for (let i = 0; i < numAxes; i++) {
                const angle = i * angleStep - Math.PI / 2;
                const r = traits[i].value * radius * eased;
                const x = centerX + Math.cos(angle) * r;
                const y = centerY + Math.sin(angle) * r;

                ctx.beginPath();
                ctx.arc(x, y, 4, 0, Math.PI * 2);
                ctx.fillStyle = '#00f0ff';
                ctx.fill();
                ctx.strokeStyle = 'rgba(0, 240, 255, 0.5)';
                ctx.lineWidth = 6;
                ctx.stroke();
                ctx.lineWidth = 2;
            }

            // draw labels
            ctx.font = '12px Inter, sans-serif';
            ctx.fillStyle = 'rgba(232, 232, 240, 0.8)';
            ctx.textAlign = 'center';
            for (let i = 0; i < numAxes; i++) {
                const angle = i * angleStep - Math.PI / 2;
                const labelRadius = radius + 24;
                const x = centerX + Math.cos(angle) * labelRadius;
                const y = centerY + Math.sin(angle) * labelRadius;
                ctx.fillText(traits[i].label, x, y + 4);
            }

            if (progress < 1) {
                requestAnimationFrame(frame);
            }
        }

        frame();
    }

    // =========================================================================
    // Heatmap - speed over time, split into segments
    // lighter/brighter = faster typing in that segment
    // =========================================================================

    function renderHeatmap() {
        const canvas = els.heatmapCanvas;
        const dpr = window.devicePixelRatio || 1;
        const rect = canvas.getBoundingClientRect();
        canvas.width = rect.width * dpr;
        canvas.height = rect.height * dpr;
        const ctx = canvas.getContext('2d');
        ctx.scale(dpr, dpr);

        const width = rect.width;
        const height = rect.height;

        // split intervals into ~50 segments
        const numSegments = Math.min(50, Math.floor(state.intervals.length / 5));
        if (numSegments < 2) return;

        const segmentSize = Math.floor(state.intervals.length / numSegments);
        const segmentAvgs = [];

        for (let i = 0; i < numSegments; i++) {
            const start = i * segmentSize;
            const segment = state.intervals.slice(start, start + segmentSize);
            segmentAvgs.push(mean(segment));
        }

        const maxAvg = Math.max(...segmentAvgs);
        const minAvg = Math.min(...segmentAvgs);

        const cellWidth = width / numSegments;

        segmentAvgs.forEach((avg, i) => {
            // normalize: fast (low interval) = bright cyan, slow = dark purple
            const normalized = 1 - (avg - minAvg) / (maxAvg - minAvg || 1);
            const hue = 180 + (1 - normalized) * 100; // cyan to purple
            const lightness = 20 + normalized * 40;
            const saturation = 60 + normalized * 40;

            ctx.fillStyle = `hsl(${hue}, ${saturation}%, ${lightness}%)`;
            ctx.fillRect(i * cellWidth, 0, cellWidth + 1, height);
        });

        // add time labels
        ctx.font = '10px JetBrains Mono, monospace';
        ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
        ctx.textAlign = 'left';
        ctx.fillText('start', 4, height - 4);
        ctx.textAlign = 'right';
        ctx.fillText('end', width - 4, height - 4);
    }

    // =========================================================================
    // Typing Signature - unique waveform from keystroke rhythms
    // this is purely aesthetic but makes for a cool "fingerprint" visual
    // =========================================================================

    function renderSignature() {
        const canvas = els.signatureCanvas;
        const dpr = window.devicePixelRatio || 1;
        const rect = canvas.getBoundingClientRect();
        canvas.width = rect.width * dpr;
        canvas.height = rect.height * dpr;
        const ctx = canvas.getContext('2d');
        ctx.scale(dpr, dpr);

        const width = rect.width;
        const height = rect.height;
        const centerY = height / 2;

        // downsample intervals to ~200 points
        const targetPoints = Math.min(200, state.intervals.length);
        const step = Math.max(1, Math.floor(state.intervals.length / targetPoints));
        const samples = [];
        for (let i = 0; i < state.intervals.length; i += step) {
            samples.push(state.intervals[i]);
        }

        if (samples.length < 3) return;

        // normalize samples to -1..1
        const maxVal = Math.max(...samples);
        const normalized = samples.map(s => (s / maxVal) * 2 - 1);

        // animate drawing
        let drawProgress = 0;
        const pointsPerFrame = 3;

        function drawFrame() {
            ctx.clearRect(0, 0, width, height);

            // draw center line
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(0, centerY);
            ctx.lineTo(width, centerY);
            ctx.stroke();

            // draw waveform
            const pointsToDraw = Math.min(drawProgress, normalized.length);
            const xStep = width / normalized.length;

            // glow layer
            ctx.strokeStyle = 'rgba(0, 240, 255, 0.3)';
            ctx.lineWidth = 6;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            for (let i = 0; i < pointsToDraw; i++) {
                const x = i * xStep;
                const y = centerY + normalized[i] * (height * 0.35);
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
            ctx.stroke();

            // main line
            ctx.strokeStyle = '#00f0ff';
            ctx.lineWidth = 2;
            ctx.beginPath();
            for (let i = 0; i < pointsToDraw; i++) {
                const x = i * xStep;
                const y = centerY + normalized[i] * (height * 0.35);
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
            ctx.stroke();

            // secondary harmonic (half frequency, subtle)
            ctx.strokeStyle = 'rgba(136, 68, 255, 0.4)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            for (let i = 0; i < pointsToDraw; i += 2) {
                const x = i * xStep;
                const y = centerY + normalized[i] * (height * 0.2) * Math.sin(i * 0.1);
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
            ctx.stroke();

            drawProgress += pointsPerFrame;
            if (drawProgress < normalized.length + pointsPerFrame) {
                requestAnimationFrame(drawFrame);
            }
        }

        drawFrame();
    }

    // =========================================================================
    // Comparison Bars
    // =========================================================================

    function renderComparison(metrics) {
        const comparisons = [
            {
                label: 'Speed (WPM)',
                you: metrics.wpm,
                avg: AVERAGE_TYPIST.wpm,
                max: 120,
            },
            {
                label: 'Key Interval',
                you: metrics.avgInterval,
                avg: AVERAGE_TYPIST.keystrokeInterval,
                max: 400,
                invert: true, // lower is "better"/faster
            },
            {
                label: 'Corrections',
                you: metrics.backspaceRate * 100,
                avg: AVERAGE_TYPIST.backspaceRate * 100,
                max: 20,
            },
            {
                label: 'Pause Rate',
                you: metrics.pauseFrequency * 100,
                avg: AVERAGE_TYPIST.pauseFrequency * 100,
                max: 40,
            },
            {
                label: 'Burst Length',
                you: metrics.avgBurstLength,
                avg: AVERAGE_TYPIST.burstLength,
                max: 20,
            },
        ];

        els.comparisonBars.innerHTML = '';

        comparisons.forEach((comp, i) => {
            const youPct = Math.min((comp.you / comp.max) * 100, 100);
            const avgPct = Math.min((comp.avg / comp.max) * 100, 100);

            const item = document.createElement('div');
            item.className = 'comparison-item';
            item.innerHTML = `
                <span class="comparison-label">${comp.label}</span>
                <div class="comparison-bar-track">
                    <div class="comparison-bar-fill you" style="width: 0%;"></div>
                    <div class="comparison-bar-avg-marker" style="left: 0%;" title="Average: ${comp.avg.toFixed(1)}"></div>
                </div>
                <span class="comparison-value">${comp.you.toFixed(1)}</span>
            `;

            els.comparisonBars.appendChild(item);

            // animate
            setTimeout(() => {
                const bar = item.querySelector('.comparison-bar-fill.you');
                const marker = item.querySelector('.comparison-bar-avg-marker');
                bar.style.width = `${youPct}%`;
                marker.style.left = `${avgPct}%`;
            }, 200 + i * 100);
        });
    }

    // =========================================================================
    // Session History
    // =========================================================================

    function renderHistory() {
        if (state.sessions.length === 0) {
            const container = document.getElementById('history-container');
            if (container) container.style.display = 'none';
            return;
        }

        const container = document.getElementById('history-container');
        if (container) container.style.display = 'block';

        els.historyList.innerHTML = '';
        // show last 5 sessions
        const recentSessions = state.sessions.slice(-5).reverse();

        recentSessions.forEach((session, i) => {
            const date = new Date(session.date);
            const dateStr = date.toLocaleDateString(undefined, {
                month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
            });

            const item = document.createElement('div');
            item.className = 'history-item';
            item.style.animationDelay = `${i * 0.1}s`;
            item.innerHTML = `
                <span class="history-item-label">${dateStr}</span>
                <span class="history-item-type">${session.tagline}</span>
                <span class="history-item-wpm">${session.wpm} wpm</span>
            `;
            els.historyList.appendChild(item);
        });
    }

    // =========================================================================
    // Actions
    // =========================================================================

    function resetForRetake() {
        // reset state but keep sessions
        const sessions = state.sessions;
        state = {
            isTyping: false,
            startTime: null,
            keystrokes: [],
            backspaceCount: 0,
            totalKeystrokes: 0,
            shiftCount: 0,
            punctuationCount: 0,
            capsLockPresses: 0,
            wordCount: 0,
            intervals: [],
            pauses: [],
            bursts: [],
            currentBurst: 0,
            sessions: sessions,
        };

        // clear timer
        if (timerInterval) {
            clearInterval(timerInterval);
            timerInterval = null;
        }

        // reset UI
        els.typingArea.value = '';
        els.liveWpm.textContent = '0';
        els.liveWords.textContent = '0';
        els.liveCorrections.textContent = '0';
        els.liveTime.textContent = '0:00';
        els.analyzeBtn.disabled = true;
        rhythmBars = [];

        // show typing, hide results
        els.typingSection.style.display = '';
        els.promptSection.style.display = '';
        els.visualizerSection.style.display = '';
        els.resultsSection.classList.add('hidden');

        // new prompt for variety
        setRandomPrompt();
        setupRhythmCanvas();

        // scroll back up
        window.scrollTo({ top: 0, behavior: 'smooth' });
        els.typingArea.focus();
    }

    function copyResults() {
        const session = state.sessions[state.sessions.length - 1];
        if (!session) return;

        const text = [
            '--- My Typing Personality ---',
            `Type: ${session.tagline}`,
            `Speed: ${session.wpm} WPM`,
            `Words: ${session.wordCount}`,
            '',
            'Traits:',
            `  Impulsive/Deliberate: ${(session.personality.impulsive * 100).toFixed(0)}%`,
            `  Confident/Perfectionist: ${(session.personality.confident * 100).toFixed(0)}%`,
            `  Rhythmic/Erratic: ${(session.personality.rhythmic * 100).toFixed(0)}%`,
            `  Expressive/Minimal: ${(session.personality.expressive * 100).toFixed(0)}%`,
            `  Steady/Bursty: ${(session.personality.steady * 100).toFixed(0)}%`,
            `  Contemplative/Reactive: ${(session.personality.contemplative * 100).toFixed(0)}%`,
            '',
            'Try it: [Typing Personality Analyzer]',
        ].join('\n');

        navigator.clipboard.writeText(text).then(() => {
            els.shareBtn.textContent = 'Copied!';
            setTimeout(() => {
                els.shareBtn.textContent = 'Copy Results';
            }, 2000);
        });
    }

    // =========================================================================
    // Utility Functions
    // =========================================================================

    function mean(arr) {
        if (arr.length === 0) return 0;
        return arr.reduce((sum, v) => sum + v, 0) / arr.length;
    }

    function stddev(arr) {
        if (arr.length < 2) return 0;
        const m = mean(arr);
        const variance = arr.reduce((sum, v) => sum + Math.pow(v - m, 2), 0) / arr.length;
        return Math.sqrt(variance);
    }

    function normalize(value, min, max) {
        return (value - min) / (max - min);
    }

    function clamp(value, min, max) {
        return Math.max(min, Math.min(max, value));
    }

    function easeOutCubic(t) {
        return 1 - Math.pow(1 - t, 3);
    }

    // =========================================================================
    // Handle window resize for canvases
    // =========================================================================
    let resizeTimeout;
    window.addEventListener('resize', () => {
        clearTimeout(resizeTimeout);
        resizeTimeout = setTimeout(() => {
            setupRhythmCanvas();
        }, 200);
    });

    // =========================================================================
    // Boot
    // =========================================================================
    init();
})();
