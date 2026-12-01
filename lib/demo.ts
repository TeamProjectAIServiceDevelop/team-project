import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import type { Guide, GuideRequest } from "@/lib/guide";

/**
 * 발표 시연용 데모 모드(KIOSK_DEMO=1).
 * demo/ 폴더에 "사진 + 같은 이름의 .json(정답 안내)"을 넣어 두면, 들어온 사진이 그중 하나와 비슷할 때
 * 모델을 부르지 않고 저장된 안내를 돌려준다. 웹에서 사진을 다시 압축해 보내므로 파일 해시가 아니라
 * 사진 모양(dHash)으로 비교한다.
 *
 * demo/xxx.json 형식: { "goal": "아이스 아메리카노", "guide": { ...Guide } }
 *   goal을 쓰면 목표가 맞을 때만 쓴다(같은 화면에서 목표가 다를 수 있다). 비우면 목표와 상관없이 쓴다.
 *
 * 저장된 사진과 맞는 게 없으면 모델이 답하고, 그 사진과 답을 demo/_new/에 남긴다.
 * 답이 맞으면 그 두 파일을 demo/로 옮기고, 틀렸으면 json을 고쳐서 옮기면 된다.
 */
const DEMO_DIR = path.join(process.cwd(), "demo");
const NEW_DIR = path.join(DEMO_DIR, "_new");
const IMAGE_EXT = [".jpg", ".jpeg", ".png", ".webp"];
// 64비트 dHash 기준. 같은 사진을 다시 압축하면 0~4 정도, 다른 화면이면 보통 15 이상이다.
const MAX_DISTANCE = 10;

type DemoCase = { file: string; hash: string; goal: string; guide: Guide };

export const DEMO = process.env.KIOSK_DEMO === "1";

/** 들어온 사진과 비슷한 데모 사진의 안내. 없으면 null. */
export async function findDemoGuide(req: GuideRequest): Promise<Guide | null> {
  const cases = await loadCases();
  if (cases.length === 0) return null;
  const hash = await dHash(Buffer.from(req.image, "base64"));

  let best: { c: DemoCase; d: number } | null = null;
  for (const c of cases) {
    if (c.goal && !sameGoal(c.goal, req.goal)) continue;
    const d = distance(hash, c.hash);
    if (!best || d < best.d) best = { c, d };
  }
  if (!best || best.d > MAX_DISTANCE) return null;
  console.log(`[demo] ${best.c.file} (거리 ${best.d})`);
  return best.c.guide;
}

/** 모델이 답한 사진과 안내를 demo/_new/에 남긴다. 실패해도 안내에는 영향이 없다. */
export async function recordDemoCase(req: GuideRequest, guide: Guide): Promise<void> {
  try {
    await mkdir(NEW_DIR, { recursive: true });
    const name = `${new Date().toISOString().replace(/[:.]/g, "-")}`;
    await writeFile(path.join(NEW_DIR, `${name}.jpg`), Buffer.from(req.image, "base64"));
    await writeFile(
      path.join(NEW_DIR, `${name}.json`),
      JSON.stringify({ goal: req.goal, history: req.history, guide }, null, 2),
    );
  } catch (e) {
    console.error("[demo] 기록 실패", e);
  }
}

// 사진을 바꿔 가며 준비할 수 있도록 매번 폴더를 다시 읽는다. 해시는 파일 이름+수정 시각으로 캐시한다.
const hashCache = new Map<string, string>();

async function loadCases(): Promise<DemoCase[]> {
  let names: string[];
  try {
    names = await readdir(DEMO_DIR);
  } catch {
    return [];
  }
  const cases: DemoCase[] = [];
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    const base = name.slice(0, -5);
    const image = names.find((n) => IMAGE_EXT.some((ext) => n.toLowerCase() === (base + ext).toLowerCase()));
    if (!image) continue;
    try {
      const data = JSON.parse(await readFile(path.join(DEMO_DIR, name), "utf8"));
      if (!data?.guide) continue;
      const imagePath = path.join(DEMO_DIR, image);
      const buf = await readFile(imagePath);
      const key = `${image}:${buf.length}`;
      let hash = hashCache.get(key);
      if (hash === undefined) {
        hash = await dHash(buf);
        hashCache.set(key, hash);
      }
      cases.push({ file: image, hash, goal: typeof data.goal === "string" ? data.goal : "", guide: data.guide });
    } catch (e) {
      console.error(`[demo] ${name} 읽기 실패`, e);
    }
  }
  return cases;
}

/** 9x8 흑백으로 줄이고 옆 칸보다 밝은지로 64비트("0101…" 문자열)를 만든다. EXIF 회전도 반영한다. */
async function dHash(buf: Buffer): Promise<string> {
  const px = await sharp(buf).rotate().grayscale().resize(9, 8, { fit: "fill" }).raw().toBuffer();
  let bits = "";
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) bits += px[y * 9 + x] > px[y * 9 + x + 1] ? "1" : "0";
  }
  return bits;
}

function distance(a: string, b: string): number {
  let n = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++;
  return n;
}

function sameGoal(a: string, b: string): boolean {
  const norm = (s: string) => s.replace(/\s+/g, "").toLowerCase();
  const x = norm(a);
  const y = norm(b);
  return x.includes(y) || y.includes(x);
}
