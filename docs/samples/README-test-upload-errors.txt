ไฟล์เทส error สำหรับอัปโหลด
================================
ไฟล์: test-upload-errors.csv

วิธีใช้
1. เปิดระบบ → สิทธิ์ฝ่ายวิชาการ
2. อัปโหลดไฟล์นี้ที่หน้า Import
3. ดูแถวสีแดง/เหลืองใน "ตัวอย่างข้อมูลก่อนประมวลผล" — ใต้แต่ละแถวที่มีปัญหาจะมีข้อความไทยอธิบายชัดเจน
4. ลองกด Auto-Fix / Auto-Fix & Generate

ประเภทข้อความที่แสดง (ตามโจทย์ §3)
- ข้อมูลซ้ำ            : รหัสซ้ำ (Duplicate ID) ไฮไลต์สีแดง
- ข้อมูลไม่สมบูรณ์     : ช่องจำเป็นว่าง (Missing Required Fields)
- รูปแบบไม่ถูกต้อง     : เช่น เวลา HH:MM-HH:MM / MON_P1 / ประเภทห้อง / ตัวเลข
- ความจุห้องไม่พอ      : studentCount > capacity ห้อง (คำเตือนสีเหลือง ไม่บล็อกการสร้างตาราง)
- ภาระงานผู้สอนเกิน    : คาบที่มอบหมายรวม > maxHoursPerWeek ของครู (บล็อกจนกว่าจะแก้/Auto-Fix)

Error ที่ฝังไว้
- teacher T01: ชื่อว่าง + รหัสซ้ำ
- teacher T02: maxHoursPerWeek เป็นตัวอักษร (abc)
- teacher T03: unavailableSlots ผิดรูปแบบ (BAD_SLOT)
- teacher T05: ภาระงานเกิน (ได้ 4 คาบ แต่รับได้ 2) + วิชา S05
- room R01: ชื่อว่าง
- room R02: type ผิด (WRONGTYPE)
- room R03: capacity = 0
- classGroup G01: groupName ว่าง
- classGroup G02: studentCount ติดลบ (-5)
- classGroup G04: นักเรียน 60 คน > ห้อง THEORY ใหญ่สุด 40 (คำเตือน) + วิชา S06
- subject S01: ไม่มี assignedTeacherId
- subject S02: ชื่อวิชาว่าง
- subject S03: periodsPerWeek = 0 + รหัสซ้ำ
- timeSlot: endTime = badtime

แถวที่ถูก (สำหรับเทียบ)
- teacher T04, room R04, classGroup G03, subject S04
- timeSlot MON P1 / MON P2
