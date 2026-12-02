/** AI에 보낼 사진. 화면에 그릴 때도 같은 사진을 써서 버튼 좌표가 정확히 겹치게 한다. */
export type Frame = { dataUrl: string; base64: string; width: number; height: number };

// Ollama는 Qwen2.5-VL에 넣기 전에 사진을 약 100만 픽셀로 키우거나 줄이고, 모델은 그 크기 기준으로
// 좌표를 낸다. 그래서 1024×576(59만 픽셀)을 보내면 좌표가 1.2배쯤 크게 나와 상자가 오른쪽 아래로 밀렸다.
// 처음부터 28의 배수이면서 약 98만 픽셀인 크기로 보내면 Ollama가 크기를 바꾸지 않아 좌표가 그대로 맞는다.
// (실측: 840×1176, 1176×840, 728×1288에서 오차 3픽셀 이내)
const TARGET_PIXELS = 980_000; // Ollama 상한 28×28×1280 = 1,003,520보다 조금 작게
const PATCH = 28;

function fitSize(width: number, height: number) {
  const scale = Math.sqrt(TARGET_PIXELS / (width * height));
  const floor = (n: number) => Math.max(PATCH, Math.floor((n * scale) / PATCH) * PATCH);
  return { width: floor(width), height: floor(height) };
}

function draw(source: CanvasImageSource, srcWidth: number, srcHeight: number): Frame {
  const { width, height } = fitSize(srcWidth, srcHeight);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")!.drawImage(source, 0, 0, width, height);
  const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
  return { dataUrl, base64: dataUrl.slice(dataUrl.indexOf(",") + 1), width, height };
}

export function captureFrame(video: HTMLVideoElement): Frame {
  return draw(video, video.videoWidth, video.videoHeight);
}

/**
 * 휴대폰으로 찍거나 갤러리에서 고른 사진을 실시간 캡처와 같은 크기(28의 배수, 약 98만 픽셀)로 맞춘다.
 * createImageBitmap은 사진의 회전 정보(EXIF)를 반영해서, 세로로 찍은 사진이 눕지 않는다.
 */
export async function frameFromFile(file: File): Promise<Frame> {
  const bitmap = await createImageBitmap(file);
  try {
    return draw(bitmap, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

// 화면 변화 감지용 축소 흑백 이미지. 매번 AI에 보내지 않고 이것끼리 비교해서 바뀐 장면만 보낸다.
const SIG_WIDTH = 32;
const SIG_HEIGHT = 18;
let sigCanvas: HTMLCanvasElement | undefined;

export function signature(video: HTMLVideoElement): Uint8Array | null {
  if (video.videoWidth === 0) return null;
  sigCanvas ??= document.createElement("canvas");
  sigCanvas.width = SIG_WIDTH;
  sigCanvas.height = SIG_HEIGHT;
  const ctx = sigCanvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(video, 0, 0, SIG_WIDTH, SIG_HEIGHT);
  const { data } = ctx.getImageData(0, 0, SIG_WIDTH, SIG_HEIGHT);
  const gray = new Uint8Array(SIG_WIDTH * SIG_HEIGHT);
  for (let i = 0; i < gray.length; i++) {
    gray[i] = (data[i * 4] * 77 + data[i * 4 + 1] * 150 + data[i * 4 + 2] * 29) >> 8;
  }
  return gray;
}

const PIXEL_CHANGED = 24; // 한 칸의 밝기가 이만큼(0~255) 넘게 달라지면 바뀐 칸으로 센다. 카메라 잡음은 이보다 작다.

/** 두 축소 이미지에서 바뀐 칸의 비율(0~1). 손가락이 한쪽 끝에 들어오는 정도는 작게 나온다. */
export function changedRatio(a: Uint8Array, b: Uint8Array): number {
  let changed = 0;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > PIXEL_CHANGED) changed++;
  return changed / a.length;
}

/** 두 축소 이미지의 평균 밝기 차이(0~255). 클수록 많이 달라진 것이다. */
export function difference(a: Uint8Array, b: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / a.length;
}
