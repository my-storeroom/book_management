/** カメラでバーコード（EAN-13）を連続して読み取る */

interface BarcodeDetectorLike {
  detect(source: HTMLVideoElement): Promise<{ rawValue: string }[]>;
}
declare const BarcodeDetector: { new (opts: { formats: string[] }): BarcodeDetectorLike } | undefined;

export interface ScannerHandle {
  pause(): void;
  resume(): void;
  stop(): void;
}

export class ScannerError extends Error {
  readonly code: 'denied' | 'no-camera' | 'unknown';
  constructor(code: 'denied' | 'no-camera' | 'unknown', message: string) {
    super(message);
    this.code = code;
  }
}

export async function startScanner(
  video: HTMLVideoElement,
  onCode: (text: string) => void,
): Promise<ScannerHandle> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new ScannerError('no-camera', 'この環境ではカメラを使えません（HTTPSで開いているか確認してください）。');
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
  } catch (e) {
    const name = e instanceof DOMException ? e.name : '';
    if (name === 'NotAllowedError') throw new ScannerError('denied', 'カメラの使用が許可されていません。ブラウザの設定で許可してください。');
    if (name === 'NotFoundError') throw new ScannerError('no-camera', 'カメラが見つかりません。');
    throw new ScannerError('unknown', 'カメラを起動できませんでした。');
  }

  video.srcObject = stream;
  video.muted = true;
  await video.play().catch(() => undefined);

  let paused = false;
  const stopTracks = () => stream.getTracks().forEach((t) => t.stop());
  const emit = (text: string) => { if (!paused) onCode(text); };

  // 1. ブラウザ標準の BarcodeDetector（Android の Chrome など）
  if (typeof BarcodeDetector !== 'undefined') {
    const detector = new BarcodeDetector({ formats: ['ean_13'] });
    let busy = false;
    const timer = window.setInterval(async () => {
      if (paused || busy || video.readyState < 2) return;
      busy = true;
      try {
        const codes = await detector.detect(video);
        for (const c of codes) emit(c.rawValue);
      } catch { /* 読み取れないフレームは無視 */ } finally { busy = false; }
    }, 200);
    return {
      pause: () => { paused = true; },
      resume: () => { paused = false; },
      stop: () => { window.clearInterval(timer); stopTracks(); video.srcObject = null; },
    };
  }

  // 2. 非対応のブラウザでは ZXing を使う（必要になったときだけ読み込む）
  const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
    import('@zxing/browser'),
    import('@zxing/library'),
  ]);
  const hints = new Map();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13]);
  const reader = new BrowserMultiFormatReader(hints);
  const controls = await reader.decodeFromStream(stream, video, (result) => {
    if (result) emit(result.getText());
  });
  return {
    pause: () => { paused = true; },
    resume: () => { paused = false; },
    stop: () => { controls.stop(); stopTracks(); video.srcObject = null; },
  };
}
