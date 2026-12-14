import { changeShot, commitEpisode, githubClient, readEpisode } from "./github.mjs";

export function parseNotebook(raw) {
  const book = JSON.parse(raw.replace(/^\uFEFF/, ""));
  if (book?.format !== "story-notebook/1" || typeof book.project?.title !== "string" ||
      !Array.isArray(book.scenes) || !book.scenes.length) {
    throw new Error("เลือก JSON รูปแบบ story-notebook/1 ที่มีชื่อเรื่องและฉาก");
  }
  const finite = value => typeof value === "number" && Number.isFinite(value) && value >= 0;
  for (const scene of book.scenes) {
    if (!scene || typeof scene.title !== "string" || !finite(scene.startSec) ||
        !finite(scene.endSec) || scene.endSec <= scene.startSec ||
        !Array.isArray(scene.shots) || !scene.shots.length) {
      throw new Error("ข้อมูลฉากหรือเวลาไม่สมบูรณ์");
    }
    for (const shot of scene.shots) {
      if (!shot || !finite(shot.startSec) || !finite(shot.durSec) || shot.durSec <= 0 ||
          typeof shot.desc !== "string") {
        throw new Error("ข้อมูลช็อตหรือเวลาไม่สมบูรณ์");
      }
    }
  }
  return book;
}

const sample = {
  format: "story-notebook/1",
  project: { title: "ตัวอย่าง · โคมไฟก่อนฝน", logline: "เด็กเฝ้าร้านเห็นแสงสีฟ้าจากโคมดับแล้วกลับมาติดก่อนฝนลง" },
  scenes: [{ title: "หน้าร้านริมทาง", startSec: 0, endSec: 12, shots: [
    { no: 1, startSec: 0, durSec: 4, size: "cu", move: "static", desc: "โคมกะพริบเป็นสีฟ้าตอนเม็ดฝนแรกตกใส่ขอบหน้าต่าง", narration: "เมื่อกี้ไฟเป็นสีฟ้าหรือเปล่า" },
    { no: 2, startSec: 4, durSec: 4, size: "med", move: "pan", desc: "เด็กหันไปเห็นถาดตากเมล็ดอยู่กลางลาน จึงรีบยกเข้าร่ม" },
    { no: 3, startSec: 8, durSec: 4, size: "wide", move: "static", desc: "ฝนลงพอดี เด็กยืนมองถาดจากในร้าน", narration: "เข้าร่มทันด้วย" }
  ]}]
};

if (typeof document !== "undefined") {
  const get = id => document.getElementById(id);
  let notebook;
  let original;
  let filename;
  let api;
  let snapshot;
  let pending = false;
  let busy = false;
  let refreshing = false;
  let activeScene = 0;
  window.addEventListener("beforeunload", event => {
    if (pending) event.preventDefault();
  });
  const say = (message, error = false) => {
    get("status").textContent = message;
    get("status").classList.toggle("error", error);
  };
  const clock = value => {
    const units = Math.round(value * 100);
    return String(Math.floor(units / 6000)).padStart(2, "0") + ":" +
      String(Math.floor(units / 100) % 60).padStart(2, "0") +
      (units % 100 ? "." + String(units % 100).padStart(2, "0") : "");
  };
  function element(tag, text) {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  }
  function sceneView(index) {
    activeScene = index;
    const scene = notebook.scenes[index];
    for (const [i, button] of Array.from(get("scenes").children).entries()) {
      button.setAttribute("aria-pressed", String(i === index));
    }
    get("list").replaceChildren(element("h3", scene.title));
    for (const [i, shot] of scene.shots.entries()) {
      const article = document.createElement("article");
      const time = document.createElement("div");
      time.append(element("h3", "ช็อต " + (shot.no ?? i + 1)),
        element("small", clock(shot.startSec) + " – " + clock(shot.startSec + shot.durSec)));
      const description = document.createElement("div");
      description.append(element("p", shot.desc));
      if (shot.size || shot.move) description.append(element("small", [shot.size, shot.move].filter(Boolean).join(" / ")));
      if (shot.narration) description.append(element("blockquote", shot.narration));
      if (snapshot) {
        const edit = element("button", "แก้ช็อต");
        edit.disabled = busy;
        edit.onclick = () => {
          const form = document.createElement("form");
          form.className = "shot-form";
          const field = (label, value) => {
            const area = document.createElement("textarea");
            area.value = value;
            area.required = true;
            const wrapper = element("label", label);
            wrapper.append(area);
            form.append(wrapper);
            return area;
          };
          const visual = field("ภาพที่เห็น", shot.desc);
          const spoken = field("บทพูด", shot.narration);
          spoken.maxLength = 180;
          const apply = element("button", "ใช้การแก้ไข");
          const cancel = element("button", "ยกเลิก");
          cancel.type = "button";
          cancel.onclick = () => sceneView(index);
          const result = element("p", "");
          result.setAttribute("role", "status");
          form.append(apply, cancel, result);
          form.onsubmit = event => {
            event.preventDefault();
            if (busy) return;
            try {
              pending = changeShot(snapshot, index, i, visual.value, spoken.value) || pending;
              get("save").disabled = !pending || refreshing;
              get("save-status").textContent = pending ? "มีรายการแก้ไขรอบันทึก" : "";
              sceneView(index);
            } catch (error) { result.textContent = error.message; }
          };
          edit.replaceWith(form);
          visual.focus();
        };
        description.append(edit);
      }
      article.append(time, description);
      get("list").append(article);
    }
  }
  function open(raw, name, isExample = false, fromGit = null) {
    const validated = parseNotebook(raw);
    snapshot = fromGit;
    notebook = fromGit ? fromGit.notebook : validated;
    pending = false;
    refreshing = false;
    original = raw;
    filename = name;
    get("title").textContent = notebook.project.title;
    get("summary").textContent = notebook.project.logline ?? "";
    const scenes = notebook.scenes;
    const shots = scenes.reduce((sum, scene) => sum + scene.shots.length, 0);
    get("metrics").textContent = [scenes.length + " ฉาก", shots + " ช็อต", clock(scenes.at(-1).endSec)].join("   /   ");
    get("scenes").replaceChildren(...scenes.map((scene, i) => {
      const button = element("button", scene.title);
      button.onclick = () => sceneView(i);
      return button;
    }));
    sceneView(0);
    get("download").hidden = isExample;
    get("copy").hidden = isExample;
    get("save").hidden = !snapshot;
    get("save").disabled = true;
    get("save-status").textContent = "";
    get("workspace").hidden = false;
    say(isExample ? "กำลังดูข้อมูลตัวอย่าง" : "เปิดไฟล์ " + name + " แล้ว");
    get("workspace").scrollIntoView({ block: "start" });
  }
  const confirmDiscard = () => !pending || confirm("ละทิ้งงานแก้ที่ยังไม่ได้บันทึกหรือไม่?");
  function lock(value) {
    busy = value;
    for (const id of ["connect", "disconnect", "demo", "file", "token"]) get(id).disabled = value;
    get("save").disabled = value || !pending || refreshing;
  }
  get("connect-form").onsubmit = async event => {
    event.preventDefault();
    if (busy || !confirmDiscard()) return;
    const tokenInput = get("token");
    lock(true);
    say("กำลังเปิดตอนจาก GitHub");
    try {
      const connection = githubClient(tokenInput.value.trim());
      tokenInput.value = "";
      const current = await readEpisode(connection);
      api = connection;
      get("disconnect").hidden = false;
      open(JSON.stringify(current.notebook), "story-notebook.json", false, current);
      say("เชื่อม GitHub แล้ว");
    } catch (error) { say(error.message, true); }
    finally { lock(false); if (notebook) sceneView(activeScene); }
  };
  get("disconnect").onclick = () => {
    if (busy || !confirmDiscard()) return;
    api = snapshot = notebook = original = null;
    pending = refreshing = false;
    get("token").value = "";
    get("workspace").hidden = true;
    get("disconnect").hidden = true;
    get("list").replaceChildren();
    get("scenes").replaceChildren();
    get("title").textContent = get("summary").textContent = get("save-status").textContent = "";
    say("ตัดการเชื่อมต่อแล้ว");
  };
  get("save").onclick = async () => {
    if (busy || !pending || !snapshot || !api) return;
    lock(true);
    sceneView(activeScene);
    get("save-status").textContent = "กำลังบันทึกไปยัง GitHub";
    try {
      const sha = await commitEpisode(api, snapshot);
      pending = false;
      refreshing = true;
      original = JSON.stringify(snapshot.notebook, null, 2) + "\n";
      const link = element("a", "บันทึกแล้ว · " + sha.slice(0, 7));
      link.href = "https://github.com/NattapongPrachan/AnimationStudio/commit/" + encodeURIComponent(sha);
      get("save-status").replaceChildren(link);
      try {
        snapshot = await readEpisode(api);
        notebook = snapshot.notebook;
        refreshing = false;
      } catch {
        get("save-status").append(" · เปิดตอนจาก GitHub อีกครั้งก่อนแก้ต่อ");
      }
    } catch (error) { get("save-status").textContent = error.message; }
    finally { lock(false); sceneView(activeScene); }
  };
  get("file").addEventListener("change", async event => {
    const file = event.target.files[0];
    if (!file || busy || !confirmDiscard()) { event.target.value = ""; return; }
    try { open(await file.text(), file.name); }
    catch (error) { say(error instanceof SyntaxError ? "ไฟล์นี้อ่านเป็น JSON ไม่ได้" : error.message, true); }
    finally { event.target.value = ""; }
  });
  get("demo").onclick = () => {
    if (!busy && confirmDiscard()) open(JSON.stringify(sample), "example.json", true);
  };
  get("download").onclick = () => {
    const source = snapshot ? JSON.stringify(snapshot.notebook, null, 2) + "\n" : original;
    const url = URL.createObjectURL(new Blob([source], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  get("copy").onclick = async () => {
    try {
      await navigator.clipboard.writeText("อ่านไฟล์ " + filename + " ที่แนบมา ซึ่งเป็น story-notebook/1 ของ StoryStudio สรุป Hook กับ Breakdown แยกฉากและช็อต โดยใช้ข้อมูลจากไฟล์ก่อน");
      get("copy").textContent = "คัดลอกแล้ว";
      setTimeout(() => { get("copy").textContent = "คัดลอกคำสั่งสำหรับ ChatGPT"; }, 1800);
    } catch { say("เบราว์เซอร์ไม่อนุญาตให้คัดลอกคำสั่ง", true); }
  };
}
