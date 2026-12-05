# คู่มือการทดสอบระบบจัดตารางสอนอัตโนมัติ (Judge Demo Manual)

## 1. การเข้าใช้งานระบบสด (Live Cloud URL)
* **URL:** https://team-bru-seven.vercel.app (หรือ URL หลักของโครงการ)
* **Login + Role:** เปิดเว็บแล้วเข้าสู่ระบบด้วยบทบาทที่ต้องการ (รหัสผ่านทุกบัญชี: `demo1234`)
  1. `admin_demo` — ฝ่ายวิชาการ: อัปโหลด / รัน CSP / Agent / ส่งออก
  2. `teacher_demo` — อาจารย์: ดูตารางรายบุคคล + อัปเดตคาบไม่ว่าง + ส่งออก
  3. `student_demo` — นักเรียน: ดูตารางเรียนรายกลุ่ม/รายบุคคล + ส่งออก
* สลับบทบาทได้จากแถบบนสุดหลังเข้าสู่ระบบ หรือกด **ออกจากระบบ** เพื่อกลับหน้า Login
* ตารางบนหน้าจอจัดแบบ **แนวนอน** (แถว = วัน, คอลัมน์ = คาบ) ให้ตรงกับรูปแบบส่งออก Excel/PDF ของวิทยาลัย

## 2. ขั้นตอนการทดสอบฟีเจอร์ไฮไลท์ (Core Features Showcase)
1. **การคำนวณ Zero Conflicts 100% (CSP Engine):**
   - กดปุ่ม "จัดตารางอัตโนมัติ" ระบบจะประมวลผลผ่าน CSP Engine ร่วมกับระบบ Early-Stop Optimization
   - สังเกตแท็กสถานะ **"Zero Conflicts (0)"** และค่า **Completion Rate (100%)**
2. **การสั่งงานภาษาธรรมชาติ (Agent Bar):**
   - พิมพ์สั่งในช่อง Agent Bar เช่น `"ครูสมชายลากิจคาบ 6"` หรือกดปุ่มทางลัด (Suggestion Chips)
   - ระบบจะประมวลผลแบบ **Plan → Act → Check** พร้อม Sandbox Draft State และ Auto-Rollback หากติดข้อขัดแย้ง
3. **การเปรียบเทียบประสิทธิภาพ (Algorithm Benchmark):**
   - ดูบล็อกเปรียบเทียบระหว่าง **CSP Engine vs Naive Greedy Algorithm** แสดงตัวเลขจริงของระยะเวลาประมวลผล (ms) และจำนวนข้อขัดแย้ง (Conflicts)
4. **การส่งออกเอกสาร (Native PDF):**
   - กดปุ่ม "ดาวน์โหลด PDF" เพื่อรับไฟล์ `Timetable_Schedule_2026.pdf` พร้อมหัวเอกสารทางการ
5. **ฐานข้อมูล PostgreSQL (Prisma 7):**
   - กดปุ่ม "บันทึกลงฐานข้อมูล" ในหน้าแดชบอร์ด ระบบจะบันทึกการรันตาราง คาบที่จัดได้ และข้อขัดแย้งลงฐานข้อมูล
   - เปิดหน้า `/db` (เช่น https://team-bru-seven.vercel.app/db หรือ http://localhost:3000/db) เพื่อดูสถานะการเชื่อมต่อ จำนวนแถวในแต่ละตาราง และการรันล่าสุด 10 รายการ
   - ดูตารางแบบละเอียดได้ด้วย `npm run db:studio` แล้วเปิด http://localhost:5555

### วิธีรันฐานข้อมูลบนเครื่องตนเอง (ต้องมี Docker Desktop)
```bash
npm install
docker compose up -d db        # เริ่ม PostgreSQL 16 ที่พอร์ต 5432
copy .env.example .env         # ค่า DATABASE_URL ใช้ได้เลย (macOS/Linux: cp)
npm run db:migrate             # สร้างตารางตาม prisma/migrations
npm run dev                    # เปิด http://localhost:3000
```
หมายเหตุ: หากเปิดเว็บ Live บน Vercel ฐานข้อมูลจะแสดงสถานะ "ยังไม่ตั้งค่า DATABASE_URL" จนกว่าทีมจะเชื่อมฐานข้อมูลบนคลาวด์