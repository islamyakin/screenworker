export function voiceMeterMain(duckLevel) {
  const THRESHOLD = 0.015;
  const HOLD_SECONDS = 1;
  registerProcessor(
    'voice-meter',
    class extends AudioWorkletProcessor {
      constructor() {
        super();
        this.power = 0;
        this.hold = 0;
        this.level = 1;
        this.talking = false;
        this.down = 1 / (0.08 * sampleRate);
        this.up = 1 / (0.4 * sampleRate);
      }
      process([[voice]], [[out]]) {
        let sum = 0;
        if (voice) {
          for (const sample of voice) {
            sum += sample * sample;
          }
        }
        this.power += (sum / out.length - this.power) * 0.05;
        this.hold =
          this.power > THRESHOLD * THRESHOLD
            ? HOLD_SECONDS * sampleRate
            : Math.max(0, this.hold - out.length);
        const talking = this.hold > 0;
        if (talking !== this.talking) {
          this.talking = talking;
          this.port.postMessage(talking);
        }
        const target = talking ? duckLevel : 1;
        const speed = talking ? this.down : this.up;
        for (let i = 0; i < out.length; i++) {
          this.level += (target - this.level) * speed;
          out[i] = this.level;
        }
        return true;
      }
    },
  );
}
