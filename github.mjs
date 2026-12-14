const REPO = "NattapongPrachan/AnimationStudio";
export const BRANCH = "development/roblox3d";
const FOLDER = "projects/RobloxStudio/BaanNa/workflow/episodes/JoshuaBasketBell01";
const PATHS = ["story-notebook.json", "episode.json"].map(name => FOLDER + "/" + name);
const REF = "/git/ref/heads/" + BRANCH;

export function githubClient(token, request = fetch) {
  if (!/^github_pat_[A-Za-z0-9_]+$/.test(token)) {
    throw new Error("ใช้ Fine-grained token ที่สร้างจาก GitHub");
  }
  return async (path, method = "GET", data) => {
    const response = await request("https://api.github.com/repos/" + REPO + path, {
      method, cache: "no-store", credentials: "omit", redirect: "error",
      headers: {
        "Accept": "application/vnd.github+json",
        "Authorization": "Bearer " + token,
        "X-GitHub-Api-Version": "2022-11-28",
        ...(data ? { "Content-Type": "application/json" } : {})
      },
      body: data ? JSON.stringify(data) : undefined
    });
    if (!response.ok) {
      if ([401, 403, 404].includes(response.status)) {
        throw new Error("GitHub ปฏิเสธคำขอ ตรวจวันหมดอายุและสิทธิ์ Contents ของ AnimationStudio");
      }
      if ([409, 422].includes(response.status)) {
        throw new Error("GitHub บันทึกไม่ได้ สาขาอาจเปลี่ยนหรือมีกฎจำกัดการเขียน งานแก้ยังอยู่บนหน้านี้");
      }
      throw new Error("GitHub ตอบกลับ " + response.status);
    }
    return response.json();
  };
}

function decode(file) {
  if (file.type !== "file" || file.encoding !== "base64") {
    throw new Error("GitHub ไม่ได้ส่งไฟล์ JSON แบบปกติ");
  }
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(file.content), c => c.charCodeAt(0))));
}

export async function readEpisode(api) {
  const head = (await api(REF)).object.sha;
  const files = await Promise.all(PATHS.map(path => api("/contents/" + path + "?ref=" + head)));
  const [notebook, plan] = files.map(decode);
  if (notebook.format !== "story-notebook/1" || plan.id !== "JoshuaBasketBell01" || plan.timing !== "provisional") {
    throw new Error("ตอนนี้รองรับ notebook และแผนร่างของกระดิ่งย้อนตะกร้า");
  }
  const shots = notebook.scenes.flatMap(scene => scene.shots);
  if (shots.length !== plan.shots.length) throw new Error("จำนวนช็อตสองไฟล์ไม่ตรงกัน");
  for (const [i, shot] of shots.entries()) {
    const paired = plan.shots[i];
    if (paired.start_ms !== Math.round(shot.startSec * 1000) ||
        paired.end_ms !== Math.round((shot.startSec + shot.durSec) * 1000) ||
        paired.visual !== shot.desc || paired.dialogue.length !== 1 ||
        paired.dialogue[0].text !== shot.narration) {
      throw new Error("ข้อมูลคู่กันไม่ตรงที่ช็อต " + (i + 1));
    }
  }
  return { notebook, plan, hashes: files.map(file => file.sha), head };
}

export function changeShot(snapshot, sceneIndex, shotIndex, description, dialogue) {
  const desc = description.trim();
  const narration = dialogue.trim();
  if (!desc || !narration || narration.length > 180 ||
      /[\r\n]/.test(narration) ||
      (/[\u0e00-\u0e7f]/.test(narration) && /[0-9๐-๙ๆ]/.test(narration))) {
    throw new Error("กรอกคำอธิบายและบทพูดหนึ่งบรรทัด ไม่เกิน 180 ตัวอักษร บทไทยให้สะกดตัวเลขและคำซ้ำ");
  }
  const { notebook, plan } = snapshot;
  const scene = notebook.scenes[sceneIndex];
  const shot = scene.shots[shotIndex];
  const offset = notebook.scenes.slice(0, sceneIndex).reduce((sum, item) => sum + item.shots.length, 0);
  const paired = plan.shots[offset + shotIndex];
  if (shot.desc === desc && shot.narration === narration) return false;
  shot.desc = desc;
  shot.narration = narration;
  paired.visual = desc;
  paired.dialogue[0].text = narration;
  scene.narration = scene.shots.map(item => item.narration).join("\n");
  return true;
}

export async function commitEpisode(api, snapshot) {
  const latest = await readEpisode(api);
  if (latest.hashes.some((hash, i) => hash !== snapshot.hashes[i])) {
    throw new Error("ตอนนี้มีฉบับใหม่ใน Git งานแก้ของคุณยังอยู่บนหน้านี้ เปิดฉบับใหม่ก่อนบันทึกทับ");
  }
  const parent = await api("/git/commits/" + latest.head);
  const docs = [snapshot.notebook, snapshot.plan];
  const tree = await api("/git/trees", "POST", {
    base_tree: parent.tree.sha,
    tree: PATHS.map((path, i) => ({
      path, type: "blob", mode: "100644", content: JSON.stringify(docs[i], null, 2) + "\n"
    }))
  });
  const commit = await api("/git/commits", "POST", {
    message: "Revise Joshua Basket Bell in StoryStudio", parents: [latest.head], tree: tree.sha
  });
  const ref = await api("/git/refs/heads/" + BRANCH, "PATCH", { sha: commit.sha, force: false });
  if (ref.object.sha !== commit.sha) throw new Error("ยืนยัน commit บนสาขาไม่ได้");
  return commit.sha;
}
