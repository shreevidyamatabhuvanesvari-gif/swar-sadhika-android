/* Swar-Sadhika — Female Voice Profile Analyzer (Part 2)
 * Model-free, offline analysis of a consented local voice recording.
 * Extracts conservative source and resonance descriptors for the local
 * source-filter synthesizer. This is acoustic profiling, not voice cloning.
 * No network, model, server, file upload, or external dependency.
 */

export const FEMALE_VOICE_PROFILE_ANALYZER_VERSION = "0.1.0";
export const FEMALE_VOICE_PROFILE_ANALYZER_ID = "SWR-FEMALE-VOICE-PROFILE-ANALYZER-P2-01";

const DEFAULT_SAMPLE_RATE = 16000;
const FRAME_SIZE = 512;
const HOP_SIZE = 256;
const MAX_ANALYSIS_SECONDS = 12;
const FORMANT_BANDS = Object.freeze([
  Object.freeze([250, 1100]),
  Object.freeze([850, 2800]),
  Object.freeze([1600, 3800]),
  Object.freeze([2800, 5000])
]);
const REFERENCE_RESONANCES = Object.freeze([700, 1600, 2800, 3900]);

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function finite(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function median(values) {
  if (!values.length) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

function percentile(values, fraction) {
  if (!values.length) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  const position = clamp(fraction, 0, 1) * (sorted.length - 1);
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  const ratio = position - lower;
  return sorted[lower] * (1 - ratio) + sorted[upper] * ratio;
}

function readInput(source, options = {}) {
  if (!source) throw new TypeError("स्थानीय आवाज़ रिकॉर्डिंग उपलब्ध कराएँ।");
  let sampleRate = finite(source.sampleRate, finite(options.sampleRate, 0));
  let channelCount = Math.max(1, Math.floor(finite(source.numberOfChannels, 1)));
  const isAudioBuffer = typeof source.getChannelData === "function" &&
    Number.isFinite(source.length) && sampleRate > 0;

  if (!isAudioBuffer) {
    const samples = source.samples || source.channelData || source.data || source;
    if (!(samples instanceof Float32Array) &&
        !(samples instanceof Float64Array) &&
        !(samples instanceof Int16Array) &&
        !(samples instanceof Int32Array)) {
      throw new TypeError("Analyzer को AudioBuffer या typed-array ऑडियो चाहिए।");
    }
    sampleRate = finite(source.sampleRate, finite(options.sampleRate, 0));
    if (!(sampleRate >= 8000 && sampleRate <= 192000)) {
      throw new RangeError("ऑडियो की sample rate 8–192 kHz के बीच होनी चाहिए।");
    }
    channelCount = 1;
    const start = Math.max(0, Math.floor(finite(options.startSeconds, 0) * sampleRate));
    const requestedEnd = finite(options.endSeconds, samples.length / sampleRate) * sampleRate;
    const end = Math.min(samples.length, Math.max(start, Math.floor(requestedEnd)));
    return { channels: [samples.subarray ? samples.subarray(start, end) : samples.slice(start, end)], sampleRate };
  }

  if (!(sampleRate >= 8000 && sampleRate <= 192000)) {
    throw new RangeError("ऑडियो की sample rate 8–192 kHz के बीच होनी चाहिए।");
  }
  const startFrame = Math.max(0, Math.floor(finite(options.startSeconds, 0) * sampleRate));
  const requestedEndFrame = Math.floor(finite(options.endSeconds, source.length / sampleRate) * sampleRate);
  const endFrame = Math.min(source.length, Math.max(startFrame, requestedEndFrame));
  const channels = [];
  for (let channel = 0; channel < channelCount; channel += 1) {
    channels.push(source.getChannelData(channel).subarray(startFrame, endFrame));
  }
  return { channels, sampleRate };
}

function makeMonoAnalysisSignal(input, options = {}) {
  const channels = input.channels;
  if (!channels.length || !channels[0].length) {
    throw new RangeError("विश्लेषण के लिए रिकॉर्डिंग में ऑडियो अवधि उपलब्ध नहीं है।");
  }
  const sourceLength = Math.min(...channels.map(channel => channel.length));
  const decimation = Math.max(1, Math.ceil(input.sampleRate / DEFAULT_SAMPLE_RATE));
  const analysisRate = input.sampleRate / decimation;
  const maxSamples = Math.floor(MAX_ANALYSIS_SECONDS * analysisRate);
  const availableSamples = Math.ceil(sourceLength / decimation);
  const targetLength = Math.min(availableSamples, maxSamples);
  const mono = new Float32Array(targetLength);
  let peak = 0;
  let squareSum = 0;

  for (let outputIndex = 0; outputIndex < targetLength; outputIndex += 1) {
    const sourceStart = outputIndex * decimation;
    const sourceEnd = Math.min(sourceLength, sourceStart + decimation);
    let value = 0;
    let count = 0;
    for (let frame = sourceStart; frame < sourceEnd; frame += 1) {
      let sample = 0;
      for (let channel = 0; channel < channels.length; channel += 1) {
        sample += finite(channels[channel][frame], 0);
      }
      value += sample / channels.length;
      count += 1;
    }
    value /= Math.max(1, count);
    mono[outputIndex] = value;
    peak = Math.max(peak, Math.abs(value));
    squareSum += value * value;
  }

  const rms = Math.sqrt(squareSum / Math.max(1, targetLength));
  if (targetLength < FRAME_SIZE || peak < 0.0001 || rms < 0.00005) {
    throw new RangeError("रिकॉर्डिंग बहुत शांत या छोटी है; स्पष्ट आवाज़ वाला अंश चुनें।");
  }
  return Object.freeze({
    samples: mono,
    sampleRate: analysisRate,
    durationSeconds: targetLength / analysisRate,
    peak,
    rms
  });
}

function analyzePitchFrame(samples, offset, sampleRate) {
  let mean = 0;
  for (let i = 0; i < FRAME_SIZE; i += 1) mean += samples[offset + i];
  mean /= FRAME_SIZE;

  const frame = new Float32Array(FRAME_SIZE);
  let energy = 0;
  for (let i = 0; i < FRAME_SIZE; i += 1) {
    const window = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (FRAME_SIZE - 1));
    const value = (samples[offset + i] - mean) * window;
    frame[i] = value;
    energy += value * value;
  }
  const rms = Math.sqrt(energy / FRAME_SIZE);
  if (rms < 0.002) return null;

  const minimumLag = Math.max(2, Math.floor(sampleRate / 700));
  const maximumLag = Math.min(FRAME_SIZE - 3, Math.ceil(sampleRate / 85));
  let bestLag = -1;
  let bestCorrelation = 0;
  const correlations = new Float32Array(maximumLag + 1);

  for (let lag = minimumLag; lag <= maximumLag; lag += 1) {
    let cross = 0;
    let leftEnergy = 0;
    let rightEnergy = 0;
    const limit = FRAME_SIZE - lag;
    for (let i = 0; i < limit; i += 1) {
      const left = frame[i];
      const right = frame[i + lag];
      cross += left * right;
      leftEnergy += left * left;
      rightEnergy += right * right;
    }
    const denominator = Math.sqrt(leftEnergy * rightEnergy);
    const correlation = denominator > 1e-12 ? cross / denominator : 0;
    correlations[lag] = correlation;
    if (correlation > bestCorrelation) {
      bestCorrelation = correlation;
      bestLag = lag;
    }
  }

  if (bestLag < 0 || bestCorrelation < 0.34) return null;
  // Prefer a strong longer-period candidate when it is almost as periodic;
  // this reduces octave errors on vowels with a prominent second harmonic.
  const doubledLag = bestLag * 2;
  if (doubledLag <= maximumLag && correlations[doubledLag] >= bestCorrelation * 0.92) {
    bestLag = doubledLag;
    bestCorrelation = correlations[doubledLag];
  }

  let refinedLag = bestLag;
  if (bestLag > minimumLag && bestLag < maximumLag) {
    const left = correlations[bestLag - 1];
    const center = correlations[bestLag];
    const right = correlations[bestLag + 1];
    const denominator = left - 2 * center + right;
    if (Math.abs(denominator) > 1e-8) {
      refinedLag += clamp(0.5 * (left - right) / denominator, -0.5, 0.5);
    }
  }
  return Object.freeze({
    frequencyHz: sampleRate / refinedLag,
    confidence: clamp(bestCorrelation, 0, 1),
    rms
  });
}

function fft(real, imaginary) {
  const size = real.length;
  let j = 0;
  for (let i = 1; i < size; i += 1) {
    let bit = size >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      const realValue = real[i];
      real[i] = real[j];
      real[j] = realValue;
      const imaginaryValue = imaginary[i];
      imaginary[i] = imaginary[j];
      imaginary[j] = imaginaryValue;
    }
  }

  for (let length = 2; length <= size; length <<= 1) {
    const angle = -2 * Math.PI / length;
    const stepReal = Math.cos(angle);
    const stepImaginary = Math.sin(angle);
    const half = length >> 1;
    for (let start = 0; start < size; start += length) {
      let twiddleReal = 1;
      let twiddleImaginary = 0;
      for (let offset = 0; offset < half; offset += 1) {
        const evenIndex = start + offset;
        const oddIndex = evenIndex + half;
        const oddReal = real[oddIndex] * twiddleReal - imaginary[oddIndex] * twiddleImaginary;
        const oddImaginary = real[oddIndex] * twiddleImaginary + imaginary[oddIndex] * twiddleReal;
        real[oddIndex] = real[evenIndex] - oddReal;
        imaginary[oddIndex] = imaginary[evenIndex] - oddImaginary;
        real[evenIndex] += oddReal;
        imaginary[evenIndex] += oddImaginary;
        const nextReal = twiddleReal * stepReal - twiddleImaginary * stepImaginary;
        twiddleImaginary = twiddleReal * stepImaginary + twiddleImaginary * stepReal;
        twiddleReal = nextReal;
      }
    }
  }
}

function analyzeSpectrum(samples, sampleRate, frameOffsets) {
  const fftSize = 1024;
  const magnitude = new Float64Array(fftSize / 2 + 1);
  const usedFrames = frameOffsets.slice(0, 48);
  for (const offset of usedFrames) {
    const real = new Float64Array(fftSize);
    const imaginary = new Float64Array(fftSize);
    let mean = 0;
    for (let i = 0; i < fftSize; i += 1) mean += samples[offset + i] || 0;
    mean /= fftSize;
    for (let i = 0; i < fftSize; i += 1) {
      const value = (samples[offset + i] || 0) - mean;
      real[i] = value * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (fftSize - 1)));
    }
    fft(real, imaginary);
    for (let bin = 0; bin < magnitude.length; bin += 1) {
      magnitude[bin] += Math.hypot(real[bin], imaginary[bin]) / fftSize;
    }
  }
  if (!usedFrames.length) throw new RangeError("स्पेक्ट्रल विश्लेषण के लिए स्पष्ट voiced frame उपलब्ध नहीं है।");
  for (let bin = 0; bin < magnitude.length; bin += 1) magnitude[bin] /= usedFrames.length;

  const smoothed = new Float64Array(magnitude.length);
  for (let bin = 0; bin < magnitude.length; bin += 1) {
    let total = 0;
    let count = 0;
    for (let neighbour = Math.max(0, bin - 2); neighbour <= Math.min(magnitude.length - 1, bin + 2); neighbour += 1) {
      total += magnitude[neighbour];
      count += 1;
    }
    smoothed[bin] = total / Math.max(1, count);
  }

  const binWidth = sampleRate / fftSize;
  const bands = FORMANT_BANDS.map(([minimumHz, maximumHz]) => {
    const first = Math.max(1, Math.ceil(minimumHz / binWidth));
    const last = Math.min(smoothed.length - 1, Math.floor(maximumHz / binWidth));
    let sum = 0;
    let count = 0;
    let peakBin = first;
    for (let bin = first; bin <= last; bin += 1) {
      sum += smoothed[bin];
      count += 1;
      if (smoothed[bin] > smoothed[peakBin]) peakBin = bin;
    }
    return Object.freeze({
      meanMagnitude: sum / Math.max(1, count),
      peakHz: peakBin * binWidth
    });
  });

  const logarithmicPoints = [];
  let totalMagnitude = 0;
  let weightedFrequency = 0;
  for (let bin = Math.max(1, Math.ceil(250 / binWidth)); bin < smoothed.length; bin += 1) {
    const frequency = bin * binWidth;
    if (frequency > 5000) break;
    const value = smoothed[bin];
    totalMagnitude += value;
    weightedFrequency += value * frequency;
    if (frequency >= 350) {
      logarithmicPoints.push({
        x: Math.log2(frequency),
        y: 20 * Math.log10(Math.max(1e-8, value))
      });
    }
  }

  let meanX = 0;
  let meanY = 0;
  logarithmicPoints.forEach(point => { meanX += point.x; meanY += point.y; });
  meanX /= Math.max(1, logarithmicPoints.length);
  meanY /= Math.max(1, logarithmicPoints.length);
  let numerator = 0;
  let denominator = 0;
  logarithmicPoints.forEach(point => {
    numerator += (point.x - meanX) * (point.y - meanY);
    denominator += (point.x - meanX) * (point.x - meanX);
  });
  const spectralSlopeDbPerOctave = denominator > 1e-8 ? numerator / denominator : -6;
  const centroidHz = totalMagnitude > 1e-8 ? weightedFrequency / totalMagnitude : 0;
  const bandMean = bands.map(item => item.meanMagnitude);
  const referenceLevel = Math.max(1e-8, median(bandMean));
  const formantGainScale = bandMean.map(value =>
    clamp(1 + 0.018 * (20 * Math.log10(Math.max(1e-8, value) / referenceLevel)), 0.82, 1.18));
  const resonanceScale = bands.map((item, index) =>
    clamp(item.peakHz / REFERENCE_RESONANCES[index], 0.92, 1.08));

  return Object.freeze({
    centroidHz,
    spectralSlopeDbPerOctave,
    resonancePeaksHz: Object.freeze(bands.map(item => item.peakHz)),
    resonanceScale: Object.freeze(resonanceScale),
    formantGainScale: Object.freeze(formantGainScale)
  });
}

export function normalizeFemaleVoiceProfile(profile) {
  if (!profile || profile.analyzerId !== FEMALE_VOICE_PROFILE_ANALYZER_ID) return null;
  const medianF0Hz = finite(profile.medianF0Hz, 0);
  const periodicity = finite(profile.periodicity, 0);
  const spectralSlopeDbPerOctave = finite(profile.spectralSlopeDbPerOctave, -6);
  const resonanceScale = Array.isArray(profile.resonanceScale)
    ? profile.resonanceScale.slice(0, 4).map(value => clamp(finite(value, 1), 0.92, 1.08))
    : [];
  const formantGainScale = Array.isArray(profile.formantGainScale)
    ? profile.formantGainScale.slice(0, 4).map(value => clamp(finite(value, 1), 0.82, 1.18))
    : [];
  if (!(medianF0Hz >= 85 && medianF0Hz <= 700) ||
      resonanceScale.length !== 4 || formantGainScale.length !== 4) return null;

  return Object.freeze({
    analyzerId: FEMALE_VOICE_PROFILE_ANALYZER_ID,
    analyzerVersion: FEMALE_VOICE_PROFILE_ANALYZER_VERSION,
    medianF0Hz: clamp(medianF0Hz, 85, 700),
    lowF0Hz: clamp(finite(profile.lowF0Hz, medianF0Hz), 85, 700),
    highF0Hz: clamp(finite(profile.highF0Hz, medianF0Hz), 85, 700),
    voicedFrameRatio: clamp(finite(profile.voicedFrameRatio, 0), 0, 1),
    periodicity: clamp(periodicity, 0, 1),
    pitchVariationCents: clamp(finite(profile.pitchVariationCents, 0), 0, 1200),
    spectralCentroidHz: clamp(finite(profile.spectralCentroidHz, 0), 0, 8000),
    spectralSlopeDbPerOctave: clamp(spectralSlopeDbPerOctave, -48, 12),
    resonancePeaksHz: Object.freeze((Array.isArray(profile.resonancePeaksHz) ? profile.resonancePeaksHz : REFERENCE_RESONANCES)
      .slice(0, 4).map(value => clamp(finite(value, 1000), 150, 8000))),
    resonanceScale: Object.freeze(resonanceScale),
    formantGainScale: Object.freeze(formantGainScale),
    sourceSettings: Object.freeze({
      spectralTilt: clamp(1.12 + (-spectralSlopeDbPerOctave - 6) * 0.012, 0.9, 1.45),
      breathiness: clamp(0.025 + (1 - periodicity) * 0.11, 0.02, 0.16),
      humanizeCents: clamp(finite(profile.pitchVariationCents, 15) * 0.12, 0.8, 5)
    }),
    localOnly: true,
    modelLoaded: false,
    externalNetworkRequests: 0
  });
}

export function analyzeFemaleVoiceProfile(source, options = {}) {
  const input = readInput(source, options);
  const mono = makeMonoAnalysisSignal(input, options);
  const samples = mono.samples;
  const pitchFrames = [];
  const spectralOffsets = [];
  let frameCount = 0;

  for (let offset = 0; offset + FRAME_SIZE <= samples.length; offset += HOP_SIZE) {
    const frame = analyzePitchFrame(samples, offset, mono.sampleRate);
    frameCount += 1;
    if (frame && frame.frequencyHz >= 85 && frame.frequencyHz <= 700) {
      pitchFrames.push(frame);
      if (spectralOffsets.length < 48 && frame.rms > 0.005) spectralOffsets.push(offset);
    }
  }

  if (pitchFrames.length < 4) {
    throw new RangeError("रिकॉर्डिंग में पर्याप्त स्पष्ट स्वर नहीं मिला; सहेली की लगातार गाई हुई ध्वनि चुनें।");
  }

  const pitches = pitchFrames.map(frame => frame.frequencyHz);
  const medianF0Hz = median(pitches);
  const pitchVariationCents = median(pitches.map(value =>
    Math.abs(1200 * Math.log2(value / Math.max(1, medianF0Hz)))) ) * 1.4826;
  const periodicity = median(pitchFrames.map(frame => frame.confidence));
  const spectrum = analyzeSpectrum(samples, mono.sampleRate, spectralOffsets);
  const profile = {
    analyzerId: FEMALE_VOICE_PROFILE_ANALYZER_ID,
    analyzerVersion: FEMALE_VOICE_PROFILE_ANALYZER_VERSION,
    medianF0Hz,
    lowF0Hz: percentile(pitches, 0.10),
    highF0Hz: percentile(pitches, 0.90),
    voicedFrameRatio: pitchFrames.length / Math.max(1, frameCount),
    periodicity,
    pitchVariationCents,
    spectralCentroidHz: spectrum.centroidHz,
    spectralSlopeDbPerOctave: spectrum.spectralSlopeDbPerOctave,
    resonancePeaksHz: spectrum.resonancePeaksHz,
    resonanceScale: spectrum.resonanceScale,
    formantGainScale: spectrum.formantGainScale,
    analyzedDurationSeconds: mono.durationSeconds,
    sourceSampleRate: input.sampleRate,
    analysisSampleRate: mono.sampleRate,
    localOnly: true,
    modelLoaded: false,
    externalNetworkRequests: 0
  };
  const normalized = normalizeFemaleVoiceProfile(profile);
  if (!normalized) throw new Error("रिकॉर्डिंग से विश्वसनीय Voice Profile तैयार नहीं हो सका।");
  return Object.freeze({
    ...normalized,
    analyzedDurationSeconds: mono.durationSeconds,
    sourceSampleRate: input.sampleRate,
    analysisSampleRate: mono.sampleRate
  });
}

export function selfTest() {
  const checks = [];
  const add = (name, passed) => checks.push(Object.freeze({ name, passed: Boolean(passed) }));
  const sampleRate = 16000;
  const duration = 1.6;
  const samples = new Float32Array(Math.floor(sampleRate * duration));
  for (let index = 0; index < samples.length; index += 1) {
    const time = index / sampleRate;
    const envelope = 0.5 + 0.5 * Math.sin(Math.PI * Math.min(1, time / duration));
    samples[index] = envelope * (
      0.24 * Math.sin(2 * Math.PI * 220 * time) +
      0.09 * Math.sin(2 * Math.PI * 440 * time) +
      0.035 * Math.sin(2 * Math.PI * 660 * time)
    );
  }

  let profile = null;
  try { profile = analyzeFemaleVoiceProfile({ samples, sampleRate }); }
  catch (_) {}
  add("local-recording-profile-created", Boolean(profile));
  add("fundamental-frequency-estimated-near-220-hz",
    Boolean(profile && Math.abs(profile.medianF0Hz - 220) < 18));
  add("four-resonance-bands-returned",
    Boolean(profile && profile.resonancePeaksHz.length === 4 && profile.formantGainScale.length === 4));
  add("profile-normalizer-preserves-valid-profile",
    Boolean(profile && normalizeFemaleVoiceProfile(profile)));
  add("model-free-and-network-free-contract",
    Boolean(profile && profile.localOnly && profile.modelLoaded === false && profile.externalNetworkRequests === 0));

  let silenceRejected = false;
  try {
    analyzeFemaleVoiceProfile({ samples: new Float32Array(sampleRate), sampleRate });
  } catch (_) { silenceRejected = true; }
  add("silence-rejected-without-fabricated-profile", silenceRejected);

  return Object.freeze({
    module: "female-voice-profile-analyzer-part2",
    version: FEMALE_VOICE_PROFILE_ANALYZER_VERSION,
    status: checks.every(item => item.passed) ? "PASSED" : "FAILED",
    total: checks.length,
    passed: checks.filter(item => item.passed).length,
    failed: checks.filter(item => !item.passed).length,
    checks: Object.freeze(checks)
  });
}
