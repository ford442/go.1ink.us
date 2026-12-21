// Single Node test entrypoint so CI reports individual cases rather than one
// subprocess result per test file.
import './test-audio-notes.mjs';
import './test-capabilities.mjs';
import './test-catalog-images.mjs';
import './test-command-registry.mjs';
import './test-constellation-gpu.mjs';
import './test-ground-station.mjs';
import './test-loadout-codec.mjs';
import './test-loadout-share.mjs';
import './test-mission-control.mjs';
import './test-orbit-core-wasm.mjs';
import './test-orbital-ops.mjs';
import './test-platform.mjs';
import './test-performance-mode.mjs';
import './test-project-health.mjs';
import './test-project-pages.mjs';
import './test-project-schema.mjs';
import './test-project-browser.mjs';
import './test-search.mjs';
import './test-search-suggest.mjs';
import './test-terminal-parser.mjs';
import './test-transmissions.mjs';
import './test-visual-core-wasm.mjs';
import './test-visual-engines.mjs';
import './test-visual-gpu.mjs';
import './test-visual-worker-protocol.mjs';
