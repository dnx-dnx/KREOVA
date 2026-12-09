/* KREOVA Audio Engine 1.7.0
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
      this.version = '1.7.0';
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

    createTrackEffects(context, settings = {}) {
      const defaults = { reverb:false, reverbMix:25, delay:false, delayMix:20, delayTime:280, chorus:false, chorusMix:18, distortion:false, distortionMix:12, drive:18 };
      const state = { ...defaults, ...(settings || {}) };
      const input = context.createGain();
      let current = input;
      const nodes = {};
      const makeStage = (key, processor, enabled, mix) => {
        const dry = context.createGain(), wet = context.createGain(), sum = context.createGain();
        current.connect(dry); dry.connect(sum); current.connect(wet); wet.connect(processor); processor.connect(sum);
        dry.gain.value = enabled ? 1 - mix : 1;
        wet.gain.value = enabled ? mix : 0;
        nodes[key] = { dry, wet, processor };
        current = sum;
      };
      const curve = (amount) => { const n=2048, c=new Float32Array(n), k=Math.max(1,amount); for(let i=0;i<n;i++){const x=i*2/n-1;c[i]=(1+k)*x/(1+k*Math.abs(x));}return c; };
      const distortion = context.createWaveShaper(); distortion.curve=curve(state.drive); distortion.oversample='4x';
      makeStage('distortion',distortion,state.distortion,Math.max(0,Math.min(1,state.distortionMix/100)));
      const delay = context.createDelay(2); delay.delayTime.value=Math.max(.02,Math.min(1.5,state.delayTime/1000));
      const feedback=context.createGain(); feedback.gain.value=.24; delay.connect(feedback).connect(delay);
      makeStage('delay',delay,state.delay,Math.max(0,Math.min(.65,state.delayMix/100)));
      const convolver=context.createConvolver(); const impulseLength=Math.floor(context.sampleRate*1.35), impulse=context.createBuffer(2,impulseLength,context.sampleRate);
      for(let ch=0;ch<2;ch++){const data=impulse.getChannelData(ch);for(let i=0;i<impulseLength;i++)data[i]=(Math.random()*2-1)*Math.pow(1-i/impulseLength,2.7);}
      convolver.buffer=impulse; makeStage('reverb',convolver,state.reverb,Math.max(0,Math.min(.8,state.reverbMix/100)));
      const chorusDelay=context.createDelay(.08); chorusDelay.delayTime.value=.022;
      const lfo=context.createOscillator(),lfoGain=context.createGain(); lfo.frequency.value=.8; lfoGain.gain.value=.008; lfo.connect(lfoGain).connect(chorusDelay.delayTime); lfo.start();
      makeStage('chorus',chorusDelay,state.chorus,Math.max(0,Math.min(.7,state.chorusMix/100)));
      const output=current;
      const set = (key, enabled, mix, value) => { const stage=nodes[key]; if(!stage)return; const m=Math.max(0,Math.min(.85,Number(mix)/100));stage.dry.gain.setTargetAtTime(enabled?1-m:1,context.currentTime,.02);stage.wet.gain.setTargetAtTime(enabled?m:0,context.currentTime,.02); if(key==='delay' && Number.isFinite(Number(value))) delay.delayTime.setTargetAtTime(Math.max(.02,Math.min(1.5,Number(value)/1000)),context.currentTime,.03); if(key==='distortion' && Number.isFinite(Number(value))) distortion.curve=curve(Number(value)); };
      return { input, output, nodes, lfo, set, dispose(){try{lfo.stop();}catch(_){} } };
    }

    connectTrackEQ(source, panNode, destination, context, track, withEffects = true) {
      if (!source || !panNode || !destination) throw new TypeError('Faltan nodos para conectar la pista.');
      const filters = this.createTrackEQ(context, track);
      panNode.connect(filters[0]);
      if (withEffects) { const fx=this.createTrackEffects(context,track?.effects); filters[filters.length-1].connect(fx.input); fx.output.connect(destination); return { filters, fx }; }
      filters[filters.length - 1].connect(destination);
      return { filters, fx:null };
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
