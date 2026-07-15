# Typing Personality Analyzer

Measures **how** you type — not what you type — and builds a psychological personality profile from your keystroke patterns.

## What it tracks

- **Words per minute** (rolling average)
- **Keystroke intervals** (time between each key press)
- **Pause patterns** (how long and how often you stop to think)
- **Backspace frequency** (correction rate as a personality signal)
- **Burst patterns** (fast typing runs vs steady pace)
- **Shift/punctuation usage** (expressiveness indicators)

## Personality dimensions

| Dimension | Low end | High end |
|-----------|---------|----------|
| Impulsive/Deliberate | Thinks before typing | Types first, edits later |
| Confident/Perfectionist | Never second-guesses | Polishes every word |
| Rhythmic/Erratic | Jazz-like tempo changes | Metronome consistency |
| Expressive/Minimal | Clean and sparse | Punctuation maximalist |
| Steady/Bursty | Sprint-and-rest cycles | Marathon pace |
| Contemplative/Reactive | Stream of consciousness | Pauses to compose thoughts |

## Visualizations

- **Live keystroke rhythm** — real-time bar chart of intervals as you type
- **Personality radar chart** — your six dimensions at a glance
- **Speed heatmap** — how your pace changed over the session
- **Typing signature** — a unique waveform generated from your rhythms
- **Comparison bars** — your metrics vs the average typist

## Running it

Open `index.html` in a browser. No build step, no dependencies, no backend.

```bash
open index.html
# or
python3 -m http.server 8000
# then visit http://localhost:8000
```

## Technical notes

The keystroke dynamics metrics used here are real — they form the basis of keystroke biometric authentication systems. The personality mapping on top is entertainment, but the underlying data (interval distributions, burst patterns, correction rates) genuinely varies between individuals in consistent, measurable ways.

Session data is stored in `localStorage` so you can compare multiple sessions over time.

## Stack

- Vanilla HTML/CSS/JS
- Canvas API for visualizations
- No frameworks, no build tools, no external dependencies (except Google Fonts)
