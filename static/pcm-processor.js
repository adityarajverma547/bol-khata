class Pcm16Processor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buffer = new Int16Array(1024);
    this._offset = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0]) return true;
    const channel = input[0];

    let sumSq = 0;
    for (let i = 0; i < channel.length; i++) {
      const s = Math.max(-1, Math.min(1, channel[i]));
      sumSq += s * s;
      this._buffer[this._offset++] = s < 0 ? s * 0x8000 : s * 0x7fff;

      if (this._offset >= this._buffer.length) {
        const rms = Math.sqrt(sumSq / channel.length);
        const copy = this._buffer.slice(0);
        this.port.postMessage({ pcm: copy.buffer, rms }, [copy.buffer]);
        this._offset = 0;
      }
    }
    return true;
  }
}

registerProcessor("pcm-processor", Pcm16Processor);
