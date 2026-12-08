/* KREOVA Audio Engine 1.0.0
 * Context-injected, UI-independent Web Audio graph primitives.
 * Design follows the modular AudioNode graph model used by Web Audio API,
 * with graph construction separated from application/UI orchestration.
 */
(function (root) {
  'use strict';

  const DEFAULT_EQ_BANDS = Object.freeze([
    { key: 'low', type: 'lowshelf', frequency: 120, q: 0.707 },
    { key: 'lowMid', type: 'peaking', frequency: 400, q: 0.85 },
    { key: 'mid', type: 'peaking', frequency: 1000, q: 0.85 },
    { key: 'highMid', type: 'peaking', frequency: 4000, q: 0.85 },
    { key: 'high', type: 'highshelf', frequency: 10000, q: 0.707 }
  ]);

  class AudioEngine {
    constructor(options = {}) {
      this.eqBands = options.eqBands || DEFAULT_EQ_BANDS;
      this.version = '1.0.0';
    }

    createTrackEQ(context, track) {
      if (!context || typeof context.createBiquadFilter !== 'function') throw new TypeError('AudioContext inválido.');
      const filters = this.eqBands.map(band => {
        const filter = context.createBiquadFilter();
        filter.type = band.type;
        filter.frequency.value = Math.min(band.frequency, context.sampleRate * 0.45);
        filter.Q.value = band.q;
        filter.gain.value = Number(track?.eq?.[band.key] || 0);
        return filter;
      });
      filters.forEach((filter, index) => {
        if (index < filters.length - 1) filter.connect(filters[index + 1]);
      });
      return filters;
    }

    connectTrackEQ(source, panNode, destination, context, track) {
      if (!source || !panNode || !destination) throw new TypeError('Faltan nodos para conectar la pista.');
      const filters = this.createTrackEQ(context, track);
      panNode.connect(filters[0]);
      filters[filters.length - 1].connect(destination);
      return filters;
    }

    createMasterChain(context, settings, options = {}) {
      if (!context || typeof context.createGain !== 'function') throw new TypeError('AudioContext inválido.');
      const gain = context.createGain();
      const compressor = context.createDynamicsCompressor();
      gain.gain.value = settings.volume;
      compressor.threshold.value = -1;
      compressor.knee.value = 0;
      compressor.ratio.value = 20;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.12;
      const analyser = options.withMeter ? context.createAnalyser() : null;
      if (analyser) {
        analyser.fftSize = 2048;
        analyser.smoothingTimeConstant = 0.72;
        if (settings.limiter) {
          gain.connect(compressor);
          compressor.connect(analyser);
        } else gain.connect(analyser);
        analyser.connect(context.destination);
      } else if (settings.limiter) {
        gain.connect(compressor);
        compressor.connect(context.destination);
      } else gain.connect(context.destination);
      return { input: gain, compressor, analyser };
    }

    connectClip(source, gain, panner, trackDestination) {
      source.connect(gain);
      gain.connect(panner);
      panner.connect(trackDestination);
      return { source, gain, panner };
    }

    getDiagnostics() {
      return Object.freeze({ engine: 'KREOVA Audio Engine', version: this.version, backend: 'Web Audio API', modularGraph: true });
    }
  }

  root.KREOVAAudioEngine = new AudioEngine();
})(typeof window !== 'undefined' ? window : globalThis);
