(function () {
  'use strict';
  // No token, story, or character asset is published in GitHub Pages.
  // The token exists only in this tab's JS memory and is never persisted.
  const API = 'https://api.github.com/repos/NattapongPrachan/IllustratorAnimation';
  const BRANCH = 'main';
  const DATA_PATH = 'story-data/StoryStudio-projects.json';
  const $ = id => document.getElementById(id);
  const ui = {
    open: $('cloudOpen'), mini: $('cloudMini'), dlg: $('cloudDialog'),
    token: $('cloudToken'), connect: $('cloudConnect'), disconnect: $('cloudDisconnect'),
    pull: $('cloudPull'), push: $('cloudPush'), auto: $('cloudAuto'),
    detail: $('cloudDetail'), close: $('cloudClose')
  };
  if (!ui.open || !ui.dlg) return;

  let token = '', connected = false, ready = false, knownBlob = null;
  let busy = false, timer = null, auto = true, dirty = false;
  function note(s, bad) {
    ui.detail.textContent = s;
    ui.detail.style.color = bad ? '#b53a36' : '#236c5d';
    ui.mini.textContent = s.length > 44 ? s.slice(0, 41) + '…' : s;
    ui.mini.style.color = bad ? '#b53a36' : '';
  }
  function refresh() {
    ui.connect.disabled = busy;
    ui.disconnect.disabled = busy || !connected;
    ui.pull.disabled = busy || !connected;
    ui.push.disabled = busy || !connected;
    ui.auto.disabled = busy || !connected;
    ui.token.disabled = busy;
  }
  async function request(path, method, payload) {
    if (!token) throw Error('กรุณาเชื่อม GitHub ก่อน');
    const response = await fetch(API + path, {
      method: method || 'GET',
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      headers: {
        'Authorization': 'Bearer ' + token,
        'Accept': 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(payload === undefined ? {} : {'Content-Type':'application/json'})
      },
      body: payload === undefined ? undefined : JSON.stringify(payload)
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      if (response.status === 401 || response.status === 403) throw Error('GitHub ปฏิเสธสิทธิ์ กรุณาตรวจ Token และ Contents: Read and write');
      if (response.status === 404) throw Error('หารีโปส่วนตัวไม่พบ กรุณาตรวจสิทธิ์ Token ต่อ IllustratorAnimation');
      if (response.status === 409 || response.status === 422) throw Error('ข้อมูลบน GitHub เปลี่ยนแล้ว หยุดซิงก์เพื่อป้องกันข้อมูลทับกัน กรุณาโหลดฉบับล่าสุดและตรวจสอบ');
      throw Error('GitHub HTTP ' + response.status + ': ' + String(error.message || 'ไม่สำเร็จ').slice(0,140));
    }
    return response.json();
  }
  function toBase64(value) {
    const a = new TextEncoder().encode(value);
    let s = '';
    for (let i = 0; i < a.length; i += 16384)
      s += String.fromCharCode.apply(null, a.subarray(i,i+16384));
    return btoa(s);
  }
  function fromBase64(value) {
    const raw = atob(String(value).replace(/\s/g,''));
    const bytes = new Uint8Array(raw.length);
    for (let i=0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  }
  async function remoteState() {
    const ref = await request('/git/ref/heads/' + BRANCH);
    const head = ref.object.sha;
    const commit = await request('/git/commits/' + head);
    const tree = commit.tree.sha;
    const top = await request('/git/trees/' + tree);
    const folder = top.tree.find(x => x.path === 'story-data' && x.type === 'tree');
    let blob = null;
    if (folder) {
      const sub = await request('/git/trees/' + folder.sha);
      blob = sub.tree.find(x => x.path === 'StoryStudio-projects.json' && x.type === 'blob') || null;
    }
    return {head, tree, blob: blob && blob.sha};
  }
  async function run(label, task) {
    if (busy) return;
    busy = true; refresh(); note(label, false);
    try { await task(); }
    catch (e) {
      note('⚠ ' + (e && e.message || 'ซิงก์ไม่สำเร็จ'), true);
      if (/เปลี่ยนแล้ว|ทับกัน/.test(String(e && e.message))) { ready = false; dirty = true; }
    }
    finally {
      busy = false; refresh();
      if (dirty && ready && connected && auto) queue();
    }
  }
  function queue() {
    if (!ready || !connected || !auto) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      if (busy) { dirty = true; return; }
      dirty = false;
      run('กำลังบันทึก GitHub อัตโนมัติ…', save);
    }, 20000);
    note('บันทึกในเครื่องแล้ว · รอซิงก์ GitHub',false);
  }
  async function save() {
    if (!connected) return;
    if (!window.StoryStudioCloudAPI) throw Error('ระบบจัดเก็บในเครื่องยังไม่พร้อม กรุณาลองอีกครั้ง');
    const snapshot = await window.StoryStudioCloudAPI.snapshot();
    if (!snapshot.projects.length && !ready) {
      note('ยังไม่มีเรื่องให้บันทึกบน GitHub',true);return;
    }
    const now = await remoteState();
    if (now.blob !== knownBlob) {
      ready = false;
      throw Error('ข้อมูลบน GitHub เปลี่ยนแล้ว หยุดซิงก์เพื่อป้องกันข้อมูลทับกัน กรุณาโหลดฉบับล่าสุดและตรวจสอบ');
    }
    if (!ready && now.blob && !confirm('รีโปมีข้อมูล StoryStudio อยู่แล้ว\nการบันทึกนี้จะแทนที่ฉบับ GitHub ด้วยข้อมูลในเบราว์เซอร์นี้\nต้องการดำเนินการหรือไม่?')) {
      note('ยกเลิกการบันทึก GitHub',false);return;
    }
    const body = JSON.stringify(snapshot);
    const size = new TextEncoder().encode(body).length;
    if (size > 40*1024*1024) throw Error('ข้อมูลเกิน 40 MB กรุณาใช้ปุ่มสำรองทุกเรื่องก่อน และลดขนาดรูป');
    const blob = await request('/git/blobs', 'POST', {content:toBase64(body),encoding:'base64'});
    const tree = await request('/git/trees', 'POST', {base_tree:now.tree,tree:[{
      path:DATA_PATH,mode:'100644',type:'blob',sha:blob.sha
    }]});
    const commit = await request('/git/commits', 'POST', {
      message:'Save private StoryStudio projects from web',
      tree:tree.sha,parents:[now.head]
    });
    await request('/git/refs/heads/' + BRANCH, 'PATCH', {sha:commit.sha,force:false});
    knownBlob = blob.sha; ready = true; dirty = false;
    note('✓ ขึ้น GitHub แล้ว (' + snapshot.projects.length + ' เรื่อง)',false);
  }
  async function load() {
    const now = await remoteState();
    if (!now.blob) { note('ยังไม่มีข้อมูล StoryStudio บน GitHub',true);return; }
    const blob = await request('/git/blobs/' + now.blob);
    if (blob.encoding !== 'base64') throw Error('GitHub ไม่ส่งข้อมูลแบบ base64');
    const parsed = JSON.parse(fromBase64(blob.content));
    // The bridge validates the backup, saves the old local data first, then
    // replaces the local snapshot atomically after explicit user confirmation.
    if (!window.StoryStudioCloudAPI) throw Error('ระบบจัดเก็บในเครื่องยังไม่พร้อม กรุณาลองอีกครั้ง');
    const ok = await window.StoryStudioCloudAPI.restore(parsed);
    if (!ok) { note('ยกเลิกการโหลดจาก GitHub',false);return; }
    knownBlob = now.blob; ready = true; dirty = false;
    note('✓ โหลดจาก GitHub แล้ว (' + parsed.projects.length + ' เรื่อง)',false);
  }
  ui.open.onclick = () => { ui.dlg.showModal(); refresh(); };
  ui.close.onclick = () => ui.dlg.close();
  ui.dlg.addEventListener('click', e => {
    if (e.target === ui.dlg) ui.dlg.close();
  });
  ui.connect.onclick = () => run('กำลังตรวจสอบ GitHub…',async () => {
    token = ui.token.value.trim();
    if (token.length < 12) throw Error('กรุณาใส่ Fine-grained GitHub Token');
    // Verify authorization to the private repository before enabling writes.
    await request('');
    const now = await remoteState();
    knownBlob = now.blob; connected = true; ready = false;
    ui.token.value = '';
    note(now.blob ? 'เชื่อมแล้ว · พบข้อมูลออนไลน์ กดโหลดหรือบันทึกเพื่อเริ่มซิงก์' :
      'เชื่อมแล้ว · ยังไม่มีข้อมูลออนไลน์ กดบันทึกขึ้น GitHub',false);
  });
  ui.pull.onclick = () => run('กำลังโหลดข้อมูลจาก GitHub…',load);
  ui.push.onclick = () => run('กำลังบันทึกขึ้น GitHub…',save);
  ui.disconnect.onclick = () => {
    clearTimeout(timer); timer=null; token=''; connected=false; ready=false; knownBlob=null;dirty=false;
    ui.token.value='';note('ไม่ได้เชื่อม GitHub · บันทึกในเครื่องเท่านั้น',false);refresh();
  };
  ui.auto.onchange = () => { auto = ui.auto.checked; if (auto && ready && dirty) queue(); };
  window.StoryStudioCloudSync = {
    localChanged() { if (!connected || !ready) return; dirty = true; queue(); }
  };
  note('ไม่ได้เชื่อม GitHub · บันทึกในเครื่องเท่านั้น',false);
  refresh();
})();