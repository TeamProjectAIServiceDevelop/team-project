"use client";

import { useEffect, useRef, useState, type ChangeEvent, type ReactNode, type RefObject } from "react";
import type { Guide, Lang, Menu, MenuItem, Step } from "@/lib/guide";
import { captureFrame, frameFromFile, type Frame } from "./frame";
import { useLiveCamera } from "./live-camera";
import { speak, stopSpeaking, useSpeechRecognition } from "./speech";

// goal: 목표 입력(필수). menu: 메뉴 화면을 찍어 목표 고르기.
// live: 실시간 카메라로 안내. photo: 사진을 한 장씩 찍어서(또는 갤러리에서 골라) 안내.
type Phase = "goal" | "menu" | "live" | "photo";
type Mode = "live" | "photo";

const RETRY_MS = 3000; // 실시간 분석이 실패하면 이만큼 쉬었다가 다시 본다
const HOLD_MS = 5000; // 실시간 안내가 나오면 이만큼은 휴대폰이 흔들려도 그대로 보여 주고 새 사진을 보내지 않는다

const TEXT = {
  ko: {
    goalTitle: "무엇을 주문할까요?",
    goalHint: "마이크를 누르고 말하거나, 아래 칸에 적어 주세요.",
    menuOpen: "📋 메뉴판 찍어서 고르기",
    menuPoint: "키오스크 메뉴 화면이 테두리 안에 들어오게 비추고 찍기를 누르세요.",
    shoot: "📷 찍기",
    menuReading: "메뉴를 읽고 있어요. 잠시만 기다려 주세요.",
    menuRetake: "다시 찍기",
    menuBack: "돌아가기",
    menuChosen: "목표로 정했어요. 이제 아래 버튼 중 하나를 누르세요.",
    menuFailed: "메뉴를 읽지 못했어요. 다시 찍어 주세요.",
    goalPlaceholder: "예: 아이스 아메리카노 한 잔",
    goalNeeded: "먼저 주문할 메뉴를 말하거나 적어 주세요.",
    micStart: "눌러서 말하기",
    micStop: "■ 그만 듣기",
    micUnsupported: "주문할 메뉴를 아래 칸에 적어 주세요.",
    startLive: "📹 카메라로 비추기",
    startLiveSub: "비추기만 하면 바로 알려 드려요",
    startPhoto: "📷 사진으로 보기",
    startPhotoSub: "찍거나 앨범에서 골라서 한 장씩",
    livePoint: "키오스크 화면을 비춰 주세요. 화면을 보고 바로 알려 드려요.",
    holdStill: "휴대폰을 잠시 멈춰 주세요.",
    cameraError: "카메라를 열 수 없어요. 카메라 사용을 허용한 뒤 다시 시도해 주세요.",
    retryCamera: "다시 시도",
    thinking: "화면을 보고 있어요. 잠시만 기다려 주세요.",
    photoPoint: "키오스크 화면을 찍거나, 앨범에서 사진을 골라 주세요.",
    photoTake: "📷 사진 찍기",
    photoAlbum: "🖼️ 앨범에서 고르기",
    photoNext: "📷 다음 화면 찍기",
    photoRetake: "📷 다시 찍기",
    photoThinking: "사진을 보고 있어요. 잠시만 기다려 주세요.",
    photoNextHint: "누른 뒤 바뀐 화면을 다시 찍어 주세요.",
    photoUnreadable: "사진을 열 수 없어요. 다시 찍어 주세요.",
    pressHere: "여기를 누르세요",
    snapshot: "분석한 화면",
    order: "누를 순서",
    replay: "🔊 다시 듣기",
    done: "주문 완료!",
    restart: "처음으로",
    goal: "주문",
    failed: "안내를 받지 못했어요. 잠시 후 다시 볼게요.",
    photoFailed: "안내를 받지 못했어요. 다시 찍어 주세요.",
    failedShort: "다시 볼게요",
    feedbackAsk: "안내가 맞았나요?",
    feedbackGood: "👍 맞았어요",
    feedbackBad: "👎 틀렸어요",
    feedbackThanks: "알려 주셔서 고마워요!",
  },
  en: {
    goalTitle: "What would you like to order?",
    goalHint: "Tap the mic and speak, or type below.",
    menuOpen: "📋 Choose from a menu photo",
    menuPoint: "Fit the kiosk menu screen inside the frame and tap Shoot.",
    shoot: "📷 Shoot",
    menuReading: "Reading the menu. One moment, please.",
    menuRetake: "Retake",
    menuBack: "Back",
    menuChosen: "set as your order. Now tap one of the buttons below.",
    menuFailed: "Couldn't read the menu. Please take the photo again.",
    goalPlaceholder: "e.g. One iced americano",
    goalNeeded: "First say or type what you'd like to order.",
    micStart: "Tap to speak",
    micStop: "■ Stop",
    micUnsupported: "Please type what you'd like to order below.",
    startLive: "📹 Point the camera",
    startLiveSub: "Just point and I'll guide you",
    startPhoto: "📷 Use a photo",
    startPhotoSub: "Take one or pick from your album",
    livePoint: "Point at the kiosk screen. I'll guide you as soon as I see it.",
    holdStill: "Please hold your phone still.",
    cameraError: "Can't open the camera. Allow camera access and try again.",
    retryCamera: "Try again",
    thinking: "Looking at the screen. One moment, please.",
    photoPoint: "Take a photo of the kiosk screen, or pick one from your album.",
    photoTake: "📷 Take a photo",
    photoAlbum: "🖼️ Choose from album",
    photoNext: "📷 Photo of next screen",
    photoRetake: "📷 Retake",
    photoThinking: "Looking at the photo. One moment, please.",
    photoNextHint: "After pressing, take a photo of the new screen.",
    photoUnreadable: "Couldn't open the photo. Please take it again.",
    pressHere: "Press here",
    snapshot: "Analyzed photo",
    order: "Press in order",
    replay: "🔊 Replay",
    done: "Order complete!",
    restart: "Start over",
    goal: "Order",
    failed: "Couldn't get guidance. I'll look again shortly.",
    photoFailed: "Couldn't get guidance. Please take the photo again.",
    failedShort: "Trying again",
    feedbackAsk: "Was this right?",
    feedbackGood: "👍 Yes",
    feedbackBad: "👎 No",
    feedbackThanks: "Thanks for letting us know!",
  },
} satisfies Record<Lang, Record<string, string>>;

type Text = (typeof TEXT)[Lang];

export function KioskGuide() {
  const [lang, setLang] = useState<Lang>("ko");
  const [phase, setPhase] = useState<Phase>("goal");
  const [goal, setGoal] = useState("");
  const [goalWarn, setGoalWarn] = useState(false);
  const [history, setHistory] = useState<string[]>([]);
  const [cameraError, setCameraError] = useState(false);
  const [cameraTry, setCameraTry] = useState(0);
  // 실시간·사진 모드가 함께 쓰는 안내 상태.
  const [guide, setGuide] = useState<Guide | null>(null);
  // 안내를 받은 그 사진. 상자를 실시간 영상이 아니라 이 사진 위에 그려야 좌표가 정확히 겹친다.
  const [shot, setShot] = useState<Frame | null>(null);
  // 사진 모드에서 지금 분석 중인 사진. 결과가 오기 전까지 이 사진을 보여 준다.
  const [pending, setPending] = useState<Frame | null>(null);
  const [busy, setBusy] = useState(false);
  // 실시간 안내를 막 받아서 HOLD_MS 동안 붙잡아 두는 중. 고령자가 읽고 버튼을 찾을 시간을 준다.
  const [holding, setHolding] = useState(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<Menu | null>(null);
  const [menuBusy, setMenuBusy] = useState(false);
  const [menuError, setMenuError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const albumRef = useRef<HTMLInputElement>(null);
  // 영상 가로/세로 비율. 영상이 열리기 전에는 세로로 든 휴대폰 비율로 둔다.
  const [videoAspect, setVideoAspect] = useState(3 / 4);
  const lastSpoken = useRef("");
  const mic = useSpeechRecognition(lang);
  const live = useLiveCamera(videoRef, {
    enabled: phase === "live" && !cameraError && !guide?.done,
    busy: busy || holding,
    onScene: askLive,
  });
  const t = TEXT[lang];
  const hasGoal = goal.trim() !== "";

  const say = (text: string) => speak(text, lang);

  // 실시간 화면이 계속 같은 안내를 내도 한 번만 읽어 준다.
  function sayOnce(text: string) {
    if (text === lastSpoken.current) return;
    lastSpoken.current = text;
    say(text);
  }

  // 실시간 안내와 메뉴 찍기 단계에서만 후면 카메라를 켜고, 벗어나면 끈다. 사진 모드는 휴대폰 카메라 앱을 쓴다.
  const cameraOn = (phase === "live" && !guide?.done) || (phase === "menu" && !menu);
  useEffect(() => {
    if (!cameraOn) return;
    let stream: MediaStream | undefined;
    let cancelled = false;
    navigator.mediaDevices
      ?.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      })
      .then((s) => {
        if (cancelled) {
          s.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = s;
        if (videoRef.current) videoRef.current.srcObject = s;
      })
      .catch(() => setCameraError(true));
    return () => {
      cancelled = true;
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [cameraOn, cameraTry]);

  async function requestGuide(next: Frame): Promise<Guide> {
    const res = await fetch("/api/guide", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        image: next.base64,
        width: next.width,
        height: next.height,
        goal,
        history,
        lang,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? t.failed);
    return data as Guide;
  }

  /** 새 안내를 받았을 때. 다른 버튼을 안내받았으면 앞에서 안내한 버튼은 누른 것으로 본다. */
  function acceptGuide(next: Guide, scene: Frame) {
    if (guide?.button && next.button !== guide.button) {
      const pressedButton = guide.button;
      setHistory((h) => [...h, pressedButton]);
    }
    setGuide(next);
    setShot(scene);
    sayOnce(next.message);
  }

  /** 목표가 없으면 시작하지 않고 무엇이 필요한지 말해 준다. 흐린(비활성) 버튼은 고령자가 이유를 알기 어렵다. */
  function needGoal() {
    if (hasGoal) return false;
    setGoalWarn(true);
    say(t.goalNeeded);
    return true;
  }

  function resetGuide() {
    mic.stop();
    clearTimeout(holdTimer.current);
    setHolding(false);
    setCameraError(false);
    setGuide(null);
    setShot(null);
    setPending(null);
    setError(null);
    setBusy(false);
    lastSpoken.current = "";
  }

  function startLive() {
    if (needGoal()) return;
    resetGuide();
    live.rescan();
    setPhase("live");
    sayOnce(t.livePoint);
  }

  function startPhoto() {
    if (needGoal()) return;
    resetGuide();
    setPhase("photo");
    sayOnce(t.photoPoint);
  }

  function openMenu() {
    mic.stop();
    setCameraError(false);
    setMenu(null);
    setMenuError(null);
    setPhase("menu");
    say(t.menuPoint);
  }

  async function shootMenu() {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || menuBusy) return;
    const menuShot = captureFrame(video);
    setMenuBusy(true);
    setMenuError(null);
    say(t.menuReading);
    try {
      const res = await fetch("/api/menu", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ image: menuShot.base64, lang }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t.menuFailed);
      const read = data as Menu;
      if (read.items.length === 0) {
        setMenuError(read.message);
        say(read.message);
        return;
      }
      setMenu(read);
      say(read.message);
    } catch (e) {
      const message = e instanceof Error && e.message ? e.message : t.menuFailed;
      setMenuError(message);
      say(message);
    } finally {
      setMenuBusy(false);
    }
  }

  // 메뉴를 고르지 않고 돌아가면 먼저 적어 둔 목표는 그대로 둔다.
  function closeMenu() {
    setMenu(null);
    setMenuError(null);
    setPhase("goal");
  }

  function pickMenu(item: MenuItem) {
    setGoal(item.name);
    setGoalWarn(false);
    setMenu(null);
    setPhase("goal");
    say(`${item.name}, ${t.menuChosen}`);
  }

  function retryCamera() {
    setCameraError(false);
    setCameraTry((n) => n + 1);
  }

  async function askLive(scene: Frame) {
    setBusy(true);
    setError(null);
    try {
      acceptGuide(await requestGuide(scene), scene);
      setBusy(false);
      setHolding(true);
      clearTimeout(holdTimer.current);
      holdTimer.current = setTimeout(() => setHolding(false), HOLD_MS);
    } catch (e) {
      const message = e instanceof Error && e.message ? e.message : t.failed;
      setError(message);
      sayOnce(message);
      setTimeout(() => {
        setBusy(false);
        live.rescan();
      }, RETRY_MS);
    }
  }

  // 사진 모드: 카메라로 바로 찍거나, 앨범에서 이미 있는 사진을 고른다.
  function takePhoto(from: "camera" | "album") {
    if (busy) return;
    stopSpeaking();
    (from === "camera" ? cameraRef : albumRef).current?.click();
  }

  function pickFile(e: ChangeEvent<HTMLInputElement>) {
    void onPhoto(e.target.files?.[0]);
    // 같은 사진을 다시 골라도 onChange가 오도록 비운다.
    e.target.value = "";
  }

  async function onPhoto(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    let scene: Frame;
    try {
      scene = await frameFromFile(file);
    } catch {
      setBusy(false);
      setError(t.photoUnreadable);
      say(t.photoUnreadable);
      return;
    }
    setPending(scene);
    say(t.photoThinking);
    try {
      // 같은 안내가 다시 나와도 사진마다 읽어 준다(사용자가 직접 찍었으니 답을 기다린다).
      lastSpoken.current = "";
      acceptGuide(await requestGuide(scene), scene);
    } catch (e) {
      const message = e instanceof Error && e.message ? e.message : t.photoFailed;
      setError(message);
      say(message);
    } finally {
      setPending(null);
      setBusy(false);
    }
  }

  // 실시간 자막 한 줄. 지금 무엇을 해야 하는지를 하나만 고른다.
  function liveCaption() {
    if (cameraError) return t.cameraError;
    if (live.moving && !holding) return t.holdStill;
    if (busy && !error) return t.thinking;
    if (error) return error;
    if (guide) return guide.message;
    return t.livePoint;
  }

  function photoCaption() {
    if (busy) return t.photoThinking;
    if (error) return error;
    if (guide) return guide.message;
    return t.photoPoint;
  }

  function toggleMic() {
    if (mic.listening) {
      mic.stop();
      return;
    }
    setGoalWarn(false);
    mic.start(setGoal);
  }

  function restart() {
    stopSpeaking();
    resetGuide();
    setGoal("");
    setGoalWarn(false);
    setHistory([]);
    setMenu(null);
    setMenuError(null);
    setPhase("goal");
  }

  // 안내가 끝났으면(done) 카메라를 끄고 완료 화면을 보여 준다.
  if ((phase === "live" || phase === "photo") && guide?.done) {
    return (
      <div className="mx-auto flex h-dvh w-full max-w-md flex-col bg-green-700 px-5 pb-6 pt-10 text-white">
        <div className="text-center text-7xl">✅</div>
        <h1 className="mt-3 text-center text-4xl font-black">{t.done}</h1>
        <p className="mt-2 text-center text-2xl text-green-100">{goal}</p>
        <ol className="mt-6 flex flex-1 flex-col gap-2 overflow-y-auto rounded-3xl bg-white/15 p-4 text-2xl">
          {history.map((h, i) => (
            <li key={`${i}-${h}`} className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white text-lg font-black text-green-700">
                {i + 1}
              </span>
              {h}
            </li>
          ))}
          <li className="mt-auto pt-2 text-xl text-green-100">{guide.message}</li>
        </ol>
        <div className="mt-4">
          <Feedback key={guide.message} guide={guide} goal={goal} lang={lang} mode={phase} t={t} />
        </div>
        <button
          type="button"
          onClick={restart}
          className="mt-3 h-20 rounded-2xl bg-white text-3xl font-black text-green-800"
        >
          {t.restart}
        </button>
      </div>
    );
  }

  if (phase === "goal") {
    return (
      // 세로가 짧은 휴대폰(Safari 주소창·도구막대 포함)에서는 칸을 찌그러뜨리지 않고 스크롤한다. 찌그러뜨리면 입력 칸과 버튼이 겹쳤다.
      <div className="mx-auto flex h-dvh w-full max-w-md flex-col overflow-y-auto bg-zinc-950 px-5 pb-6 pt-6 text-white">
        <div className="flex justify-end">
          <div className="flex overflow-hidden rounded-full border border-white/30 text-base">
            {(["ko", "en"] as const).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setLang(l)}
                className={`px-4 py-2 ${lang === l ? "bg-white font-bold text-zinc-900" : ""}`}
              >
                {l === "ko" ? "한국어" : "EN"}
              </button>
            ))}
          </div>
        </div>
        <h1 className="mt-3 text-4xl font-black leading-tight">{t.goalTitle}</h1>
        <p className="mt-2 text-xl text-zinc-300">{mic.supported ? t.goalHint : t.micUnsupported}</p>
        <div className="flex flex-1 flex-col items-center justify-center gap-5 py-4 [@media(max-height:720px)]:gap-3 [@media(max-height:720px)]:py-3">
          {mic.supported && (
            <button
              type="button"
              onClick={toggleMic}
              className={`flex h-40 w-40 shrink-0 flex-col items-center justify-center rounded-full text-6xl [@media(max-height:720px)]:h-32 [@media(max-height:720px)]:w-32 [@media(max-height:720px)]:text-4xl ${
                mic.listening
                  ? "animate-pulse bg-red-600 shadow-[0_0_0_14px_rgba(220,38,38,0.3)]"
                  : "bg-blue-600 shadow-[0_0_0_14px_rgba(37,99,235,0.25)]"
              }`}
            >
              🎤<span className="mt-1 text-xl font-bold [@media(max-height:720px)]:text-base">{mic.listening ? t.micStop : t.micStart}</span>
            </button>
          )}
          <textarea
            value={goal}
            onChange={(e) => {
              setGoal(e.target.value);
              setGoalWarn(false);
            }}
            placeholder={t.goalPlaceholder}
            aria-label={t.goal}
            rows={2}
            maxLength={200}
            className={`w-full shrink-0 resize-none rounded-2xl bg-white px-5 py-4 text-center text-3xl font-bold text-zinc-900 placeholder:text-zinc-400 ${
              goalWarn ? "ring-4 ring-yellow-400" : ""
            }`}
          />
          <button
            type="button"
            onClick={openMenu}
            className="h-14 w-full shrink-0 rounded-2xl border-2 border-white/40 text-xl font-bold text-zinc-100"
          >
            {t.menuOpen}
          </button>
        </div>
        {goalWarn && (
          <p role="alert" className="mb-3 text-center text-2xl font-bold text-yellow-300">
            {t.goalNeeded}
          </p>
        )}
        <div className="flex shrink-0 flex-col gap-3">
          <BigButton onClick={startLive} label={t.startLive} sub={t.startLiveSub} tone="bg-yellow-400 text-zinc-900" />
          <BigButton onClick={startPhoto} label={t.startPhoto} sub={t.startPhotoSub} tone="bg-white text-zinc-900" />
        </div>
      </div>
    );
  }

  if (phase === "menu") {
    return (
      <div className="relative mx-auto flex h-dvh w-full max-w-md flex-col overflow-hidden bg-black text-white">
        <TopBar onClose={closeMenu} closeLabel={t.menuBack}>
          {t.menuOpen}
        </TopBar>
        {menu ? (
          <div className="flex flex-1 flex-col gap-3 overflow-y-auto px-4 pb-6 pt-20">
            <p className="text-[1.75rem] font-black leading-snug text-yellow-300">{menu.message}</p>
            <ul className="flex flex-col gap-3">
              {menu.items.map((item, i) => (
                <li key={`${i}-${item.name}`}>
                  <button
                    type="button"
                    onClick={() => pickMenu(item)}
                    className="flex min-h-16 w-full items-center justify-between gap-3 rounded-2xl bg-white/15 px-5 py-3 text-left text-2xl font-bold"
                  >
                    <span>{item.name}</span>
                    {item.price && <span className="shrink-0 text-xl text-zinc-300">{item.price}</span>}
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" onClick={openMenu} className="mt-2 h-16 rounded-2xl bg-white/15 text-xl font-bold">
              {t.menuRetake}
            </button>
          </div>
        ) : (
          <>
            <CameraBox videoRef={videoRef} aspect={videoAspect} onAspect={setVideoAspect}>
              {menuBusy ? (
                <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-2xl font-bold">
                  <span className="animate-pulse">{t.menuReading}</span>
                </div>
              ) : (
                <FrameCorners />
              )}
            </CameraBox>
            <BottomPanel>
              <p
                role={menuError || cameraError ? "alert" : undefined}
                aria-live="polite"
                className="text-[1.75rem] font-black leading-snug"
              >
                {cameraError ? t.cameraError : (menuError ?? (menuBusy ? t.menuReading : t.menuPoint))}
              </p>
              <button
                type="button"
                onClick={cameraError ? retryCamera : shootMenu}
                disabled={menuBusy}
                className="mt-4 h-20 w-full rounded-2xl bg-blue-600 text-2xl font-bold disabled:opacity-50"
              >
                {cameraError ? t.retryCamera : t.shoot}
              </button>
            </BottomPanel>
          </>
        )}
      </div>
    );
  }

  if (phase === "photo") {
    const shown = pending ?? shot;
    const guiding = !!guide && !busy && !error;
    const showMarks = guiding && !!shot && guide.steps.some((s) => s.box);
    return (
      <div className="relative mx-auto flex h-dvh w-full max-w-md flex-col overflow-hidden bg-black text-white">
        <TopBar onClose={restart} closeLabel={t.restart}>
          {goal}
        </TopBar>
        {shown ? (
          <PhotoBox shot={shown}>
            {showMarks ? (
              <AnnotatedShot shot={shot!} steps={guide.steps} t={t} badge={false} />
            ) : (
              busy && (
                <div className="scan-bar pointer-events-none absolute inset-x-0 h-24 bg-gradient-to-b from-transparent via-sky-400/40 to-transparent" />
              )
            )}
          </PhotoBox>
        ) : (
          // 처음에는 두 가지 방법만 크게 보여 준다: 지금 찍기, 앨범에서 고르기(미리 찍어 둔 사진·받은 사진).
          <div className="mx-4 mt-20 flex min-h-0 flex-1 flex-col gap-4">
            <button
              type="button"
              onClick={() => takePhoto("camera")}
              className="flex flex-1 flex-col items-center justify-center gap-2 rounded-3xl bg-yellow-400 text-3xl font-black text-zinc-900"
            >
              <span className="text-7xl">📷</span>
              {t.photoTake.replace("📷 ", "")}
            </button>
            <button
              type="button"
              onClick={() => takePhoto("album")}
              className="flex flex-1 flex-col items-center justify-center gap-2 rounded-3xl bg-white text-3xl font-black text-zinc-900"
            >
              <span className="text-7xl">🖼️</span>
              {t.photoAlbum.replace("🖼️ ", "")}
            </button>
          </div>
        )}
        <BottomPanel>
          {guiding && <StepOrder steps={guide.steps} t={t} />}
          <p
            role={error ? "alert" : undefined}
            aria-live="polite"
            className={`break-keep text-[1.75rem] font-black leading-snug ${guiding ? "text-yellow-300" : "text-white"}`}
          >
            {photoCaption()}
          </p>
          {guiding && !guide.done && <p className="mt-1 break-keep text-xl text-zinc-300">{t.photoNextHint}</p>}
          {guiding && (
            <div className="mt-3">
              <Feedback key={guide.message} guide={guide} goal={goal} lang={lang} mode="photo" t={t} />
            </div>
          )}
          {/* 처음 화면은 위의 두 큰 버튼으로 고르므로, 사진을 한 장 보낸 뒤부터 아래 버튼을 보여 준다. */}
          {shown && (
            <div className="mt-4 flex flex-col gap-3">
              <button
                type="button"
                onClick={() => takePhoto("camera")}
                disabled={busy}
                className="h-20 rounded-2xl bg-yellow-400 text-3xl font-black text-zinc-900 disabled:opacity-50"
              >
                {guide ? t.photoNext : error ? t.photoRetake : t.photoTake}
              </button>
              <div className={`grid gap-3 ${guiding ? "grid-cols-2" : "grid-cols-1"}`}>
                <button
                  type="button"
                  onClick={() => takePhoto("album")}
                  disabled={busy}
                  className="h-16 break-keep rounded-2xl bg-white/15 px-2 text-xl font-bold leading-tight disabled:opacity-50"
                >
                  {t.photoAlbum}
                </button>
                {guiding && (
                  <button
                    type="button"
                    onClick={() => say(guide.message)}
                    className="h-16 rounded-2xl bg-white/15 text-xl font-bold"
                  >
                    {t.replay}
                  </button>
                )}
              </div>
            </div>
          )}
        </BottomPanel>
        {/* capture가 있으면 카메라가 바로 열리고, 없으면 휴대폰 앨범(사진 보관함)이 열린다. PC에서는 둘 다 파일 선택 창이다. */}
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={pickFile} />
        <input ref={albumRef} type="file" accept="image/*" className="hidden" onChange={pickFile} />
      </div>
    );
  }

  // 실시간 안내: 카메라가 화면을 채우고, 안내문은 아래에 자막처럼 겹친다.
  // 휴대폰이 움직이면 사진을 걷어 내고 실시간 영상을 보여 준다. 멈추면 바뀐 화면을 다시 분석한다.
  const guiding = !!guide && !busy && (holding || !live.moving) && !error;
  const showMarks = guiding && !!shot && guide.steps.some((s) => s.box);
  return (
    <div className="relative mx-auto flex h-dvh w-full max-w-md flex-col overflow-hidden bg-black text-white">
      <TopBar onClose={restart} closeLabel={t.restart}>
        <span className="mr-2 text-red-500">●</span>
        {goal}
      </TopBar>
      <CameraBox videoRef={videoRef} aspect={videoAspect} onAspect={setVideoAspect}>
        {showMarks ? (
          <AnnotatedShot shot={shot!} steps={guide.steps} t={t} badge />
        ) : (
          <>
            <FrameCorners />
            {busy && !error && (
              <div className="scan-bar pointer-events-none absolute inset-x-0 h-24 bg-gradient-to-b from-transparent via-sky-400/40 to-transparent" />
            )}
          </>
        )}
      </CameraBox>
      {live.moving && !holding && !cameraError && <CenterBadge icon="✋" text={t.holdStill} tone="bg-orange-500" />}
      {error && <CenterBadge icon="⚠️" text={t.failedShort} tone="bg-red-600" />}
      <BottomPanel>
        {guiding && <StepOrder steps={guide.steps} t={t} />}
        <p
          role={error || cameraError ? "alert" : undefined}
          aria-live="polite"
          className={`break-keep text-[1.75rem] font-black leading-snug ${guiding ? "text-yellow-300" : "text-white"}`}
        >
          {liveCaption()}
        </p>
        {guiding && (
          <div className="mt-3">
            <Feedback key={guide.message} guide={guide} goal={goal} lang={lang} mode="live" t={t} />
          </div>
        )}
        {cameraError ? (
          <div className="mt-4 flex flex-col gap-3">
            {/* 카메라 권한이 막혀도 휴대폰 카메라 앱이나 갤러리 사진으로는 쓸 수 있다. */}
            <button
              type="button"
              onClick={startPhoto}
              className="h-20 rounded-2xl bg-yellow-400 text-3xl font-black text-zinc-900"
            >
              {t.startPhoto}
            </button>
            <button
              type="button"
              onClick={retryCamera}
              className="h-16 rounded-2xl bg-white/15 text-2xl font-bold"
            >
              {t.retryCamera}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => say(guide?.message ?? t.livePoint)}
            className="mt-4 h-20 w-full rounded-2xl bg-white/15 text-2xl font-bold"
          >
            {t.replay}
          </button>
        )}
      </BottomPanel>
    </div>
  );
}

/** 첫 화면의 큰 선택 버튼. 무엇이 다른지 한 줄 설명을 함께 적는다. */
function BigButton({ onClick, label, sub, tone }: { onClick: () => void; label: string; sub: string; tone: string }) {
  return (
    <button type="button" onClick={onClick} className={`flex flex-col items-center justify-center rounded-3xl py-4 ${tone}`}>
      <span className="text-3xl font-black">{label}</span>
      <span className="mt-1 text-lg opacity-80">{sub}</span>
    </button>
  );
}

/** 위쪽 막대: 왼쪽에 목표, 오른쪽에 글자로 된 닫기 버튼(✕만 있으면 무엇인지 알기 어렵다). 카메라 위에 겹친다. */
function TopBar({ children, onClose, closeLabel }: { children: ReactNode; onClose: () => void; closeLabel: string }) {
  return (
    <div className="absolute inset-x-0 top-0 z-10 flex items-center gap-2 bg-gradient-to-b from-black/80 to-transparent p-3">
      <span className="flex-1 truncate rounded-full bg-black/60 px-4 py-2.5 text-lg font-bold">{children}</span>
      <button
        type="button"
        onClick={onClose}
        className="h-12 shrink-0 rounded-full bg-white px-4 text-lg font-bold text-zinc-900"
      >
        {closeLabel}
      </button>
    </div>
  );
}

/** 아래쪽 자막 영역. 카메라 아래 끝에 살짝 겹쳐 그라데이션으로 이어진다. */
function BottomPanel({ children }: { children: ReactNode }) {
  return (
    <div className="relative z-10 -mt-10 bg-gradient-to-t from-black via-black/95 to-transparent px-4 pb-6 pt-10">
      {children}
    </div>
  );
}

/**
 * 누를 버튼이 여러 개인데 사진에 상자를 못 그린 버튼이 있으면, 순서를 1 → 2 → 3 글자로 보여 준다.
 * 상자가 다 그려졌으면 사진 위 번호와 겹치므로 보여 주지 않는다(고령자에게 같은 정보를 두 번 주지 않는다).
 */
function StepOrder({ steps, t }: { steps: Step[]; t: Text }) {
  if (steps.length < 2 || steps.every((s) => s.box)) return null;
  return (
    <ol className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xl" aria-label={t.order}>
      {steps.map((step, i) => (
        <li key={i} className="flex items-center gap-1.5">
          {i > 0 && <span className="text-zinc-500">→</span>}
          <span
            className="flex h-8 w-8 items-center justify-center rounded-full text-base font-black"
            style={{ backgroundColor: STEP_COLORS[i] ?? STEP_COLORS[STEP_COLORS.length - 1] }}
          >
            {i + 1}
          </span>
          <span className={i ? "text-zinc-400" : "font-bold"}>{step.button}</span>
        </li>
      ))}
    </ol>
  );
}

/**
 * 카메라 영상을 남는 공간 안에 비율을 지켜(잘리지 않게) 놓는다.
 * 상자 좌표(0~1)는 영상·사진과 같은 상자 기준이어야 하므로, 겹쳐 그릴 것은 children으로 이 상자 안에 넣는다.
 */
function CameraBox({
  videoRef,
  aspect,
  onAspect,
  children,
}: {
  videoRef: RefObject<HTMLVideoElement | null>;
  aspect: number;
  onAspect: (a: number) => void;
  children: ReactNode;
}) {
  return (
    <FitBox aspect={aspect}>
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          if (v.videoWidth && v.videoHeight) onAspect(v.videoWidth / v.videoHeight);
        }}
        className="absolute inset-0 h-full w-full bg-zinc-900"
      />
      {children}
    </FitBox>
  );
}

/** 사진 모드: 찍은 사진을 비율을 지켜 놓고, 상자는 children으로 같은 상자 안에 겹친다. */
function PhotoBox({ shot, children }: { shot: Frame; children: ReactNode }) {
  return (
    <FitBox aspect={shot.width / shot.height}>
      {/* eslint-disable-next-line @next/next/no-img-element -- 방금 찍은 data URL이라 최적화할 것이 없다 */}
      <img src={shot.dataUrl} alt="" className="absolute inset-0 h-full w-full" />
      {children}
    </FitBox>
  );
}

function FitBox({ aspect, children }: { aspect: number; children: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center pt-16" style={{ containerType: "size" }}>
      <div className="relative" style={{ aspectRatio: aspect, width: `min(100cqw, calc(100cqh * ${aspect}))` }}>
        {children}
      </div>
    </div>
  );
}

function FrameCorners() {
  const c = "absolute h-12 w-12 border-white";
  return (
    <div className="pointer-events-none absolute inset-3">
      <div className={`${c} left-0 top-0 rounded-tl-2xl border-l-[6px] border-t-[6px]`} />
      <div className={`${c} right-0 top-0 rounded-tr-2xl border-r-[6px] border-t-[6px]`} />
      <div className={`${c} bottom-0 left-0 rounded-bl-2xl border-b-[6px] border-l-[6px]`} />
      <div className={`${c} bottom-0 right-0 rounded-br-2xl border-b-[6px] border-r-[6px]`} />
    </div>
  );
}

function CenterBadge({ icon, text, tone }: { icon: string; text: string; tone: string }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-1/3 z-10 flex justify-center px-4">
      <span className={`flex items-center gap-2 rounded-full px-6 py-3 text-2xl font-black shadow-2xl ${tone}`}>
        {icon} {text}
      </span>
    </div>
  );
}

/** 안내가 맞았는지 묻고 저장한다. 저장이 안 돼도 사용자에게는 고맙다고만 한다. */
function Feedback({ guide, goal, lang, mode, t }: { guide: Guide; goal: string; lang: Lang; mode: Mode; t: Text }) {
  const [sent, setSent] = useState(false);

  function send(correct: boolean) {
    setSent(true);
    void fetch("/api/feedback", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        goal,
        stage: guide.stage,
        button: guide.button,
        message: guide.message,
        correct,
        mode,
        lang,
      }),
    }).catch(() => {});
  }

  if (sent) return <p className="text-center text-xl opacity-80">{t.feedbackThanks}</p>;
  return (
    // 좁은 휴대폰에서는 질문이 한 줄을 쓰고 두 버튼이 아래 줄로 내려간다. 한 줄에 억지로 넣으면 버튼이 화면 밖으로 밀렸다.
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
      <span className="shrink-0 text-lg opacity-80">{t.feedbackAsk}</span>
      <div className="flex min-w-60 flex-1 gap-2">
        <button
          type="button"
          onClick={() => send(true)}
          className="h-12 flex-1 whitespace-nowrap rounded-xl bg-white/15 text-lg font-bold"
        >
          {t.feedbackGood}
        </button>
        <button
          type="button"
          onClick={() => send(false)}
          className="h-12 flex-1 whitespace-nowrap rounded-xl bg-white/15 text-lg font-bold"
        >
          {t.feedbackBad}
        </button>
      </div>
    </div>
  );
}

// 1번(지금 누를 버튼)은 빨강, 2·3번은 다음 순서라 덜 눈에 띄는 주황·하늘색으로 그린다.
const STEP_COLORS = ["#dc2626", "#f59e0b", "#0ea5e9"];

/**
 * 안내를 받은 사진을 그 위에 덮고, 누를 버튼을 1, 2, 3 번호 상자로 그린다.
 * 사진과 좌표가 같은 장면이라 휴대폰이 조금 흔들려도 상자가 버튼에서 벗어나지 않는다.
 * 사진은 영상과 같은 비율로 늘려 그리므로, 비율(0~1) 좌표가 사진 속 버튼에 그대로 겹친다.
 * badge: 실시간 모드에서 지금 보이는 것이 영상이 아니라 분석한 사진임을 알린다.
 */
function AnnotatedShot({ shot, steps, t, badge }: { shot: Frame; steps: Step[]; t: Text; badge: boolean }) {
  return (
    <div className="pointer-events-none absolute inset-0">
      {/* eslint-disable-next-line @next/next/no-img-element -- 방금 찍은 data URL이라 최적화할 것이 없다 */}
      <img src={shot.dataUrl} alt="" className="absolute inset-0 h-full w-full" />
      <div className="absolute inset-0 bg-black/30" />
      {badge && (
        <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2.5 py-0.5 text-sm text-white">
          📷 {t.snapshot}
        </span>
      )}
      {/* 1번이 맨 위에 오도록 거꾸로 그린다. */}
      {steps
        .map((step, i) => ({ step, i }))
        .reverse()
        .map(({ step, i }) => step.box && <StepMark key={i} box={step.box} n={i + 1} label={i === 0 ? t.pressHere : ""} />)}
    </div>
  );
}

function StepMark({ box, n, label }: { box: NonNullable<Step["box"]>; n: number; label: string }) {
  const color = STEP_COLORS[n - 1] ?? STEP_COLORS[STEP_COLORS.length - 1];
  const first = n === 1;
  // 상자가 사진 위쪽 끝에 붙어 있으면 번호와 글자를 상자 안쪽·아래로 옮겨 잘리지 않게 한다.
  const nearTop = box.top < 0.08;
  return (
    <div
      className="absolute"
      style={{
        left: `${box.left * 100}%`,
        top: `${box.top * 100}%`,
        width: `${box.width * 100}%`,
        height: `${box.height * 100}%`,
      }}
    >
      {first && (
        <div className="absolute -inset-1 animate-ping rounded-lg border-4 opacity-60" style={{ borderColor: color }} />
      )}
      <div
        className={`absolute -inset-1 rounded-lg ${first ? "border-4 bg-white/10" : "border-[3px] border-dashed"}`}
        style={{ borderColor: color }}
      />
      <span
        className={`absolute flex items-center justify-center rounded-full font-black text-white shadow-lg ring-2 ring-white ${
          first ? "h-10 w-10 text-2xl" : "h-8 w-8 text-lg"
        } ${nearTop ? "-left-2 top-1" : "-left-3 -top-4"}`}
        style={{ backgroundColor: color }}
      >
        {n}
      </span>
      {label && (
        <span
          className={`absolute left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-3 py-1 text-lg font-bold text-white ${
            nearTop ? "top-full mt-2" : "bottom-full mb-2"
          }`}
          style={{ backgroundColor: color }}
        >
          {nearTop ? "▲" : "▼"} {label}
        </span>
      )}
    </div>
  );
}
