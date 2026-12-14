# StoryStudio

หน้าเปิดบทและ Storyboard บน GitHub Pages ใช้ไฟล์ story-notebook/1 จากเครื่อง ไฟล์ที่เปิดจะถูกอ่านในเบราว์เซอร์ ใช้ปุ่มดูตัวอย่างเพื่อทดลองหน้าเว็บ

## เปิดและแก้ตอนจาก GitHub

สร้าง Fine-grained personal access token ที่ GitHub เลือก repo AnimationStudio เพียงรายการเดียว ให้ Contents เป็น Read and write และกำหนดวันหมดอายุ ใส่ในช่องเชื่อมต่อบนเว็บ เว็บเก็บสิทธิ์ในหน่วยความจำของแท็บและเรียกเฉพาะ api.github.com หากปิดหรือรีโหลดหน้าให้เชื่อมใหม่

เลือกฉาก กดแก้ช็อต แล้วแก้คำอธิบายภาพและบทพูด กดใช้การแก้ไขก่อนบันทึกกลับ GitHub รองรับตอน JoshuaBasketBell01 ที่เวลาเป็น provisional การแก้จะตรงกันใน story-notebook.json และ episode.json ชื่อผู้พูดและเวลาช็อตใช้ค่าเดิม เมื่อไฟล์เปลี่ยนจากที่เปิดไว้ ระบบจะแจ้งเตือนและเก็บงานแก้ปัจจุบันในแท็บ

บทของ BLOXVARIA อยู่ใน Git ส่วนตัว สาขา development/roblox3d โฟลเดอร์ projects/RobloxStudio/BaanNa/workflow/episodes เปิด story-notebook.json จากตอนที่ต้องการ

แก้ตัวเว็บผ่าน index.html, studio.css และ studio.mjs จากนั้น Push ไป main GitHub Pages ใช้ไฟล์ในรากของสาขา
