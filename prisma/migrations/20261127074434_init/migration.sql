-- CreateEnum
CREATE TYPE "DayOfWeek" AS ENUM ('MON', 'TUE', 'WED', 'THU', 'FRI');

-- CreateEnum
CREATE TYPE "RoomType" AS ENUM ('THEORY', 'LAB', 'SPECIFIC');

-- CreateEnum
CREATE TYPE "ConstraintSeverity" AS ENUM ('HARD', 'SOFT');

-- CreateTable
CREATE TABLE "Teacher" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "maxHoursPerDay" INTEGER NOT NULL DEFAULT 6,
    "maxHoursPerWeek" INTEGER NOT NULL,
    "unavailableSlots" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Teacher_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Subject" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "periodsPerWeek" INTEGER NOT NULL,
    "requiredRoomType" "RoomType" NOT NULL,
    "assignedTeacherId" TEXT NOT NULL,
    "classGroupId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Subject_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Room" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "RoomType" NOT NULL,
    "capacity" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Room_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassGroup" (
    "id" TEXT NOT NULL,
    "groupName" TEXT NOT NULL,
    "studentCount" INTEGER NOT NULL,
    "department" TEXT NOT NULL,
    "parallelGroupIds" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClassGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TimeSlot" (
    "id" TEXT NOT NULL,
    "day" "DayOfWeek" NOT NULL,
    "period" INTEGER NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,

    CONSTRAINT "TimeSlot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScheduleRun" (
    "id" TEXT NOT NULL,
    "seed" INTEGER NOT NULL,
    "hardConflictCount" INTEGER NOT NULL DEFAULT 0,
    "softPenaltyTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "fitnessScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "elapsedMs" INTEGER NOT NULL DEFAULT 0,
    "completionRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "isPartial" BOOLEAN NOT NULL DEFAULT false,
    "roomUtilizationPercent" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "teacherWorkloadBalance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScheduleRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScheduleAssignment" (
    "id" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "roomId" TEXT NOT NULL,
    "classGroupId" TEXT NOT NULL,
    "timeSlotId" TEXT NOT NULL,
    "scheduleRunId" TEXT,

    CONSTRAINT "ScheduleAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ConflictReport" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "severity" "ConstraintSeverity" NOT NULL,
    "message" TEXT NOT NULL,
    "assignmentIds" JSONB NOT NULL DEFAULT '[]',
    "entityIds" JSONB,
    "penalty" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "scheduleRunId" TEXT,

    CONSTRAINT "ConflictReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Subject_assignedTeacherId_idx" ON "Subject"("assignedTeacherId");

-- CreateIndex
CREATE INDEX "Subject_classGroupId_idx" ON "Subject"("classGroupId");

-- CreateIndex
CREATE INDEX "Subject_code_idx" ON "Subject"("code");

-- CreateIndex
CREATE INDEX "TimeSlot_day_idx" ON "TimeSlot"("day");

-- CreateIndex
CREATE UNIQUE INDEX "TimeSlot_day_period_key" ON "TimeSlot"("day", "period");

-- CreateIndex
CREATE INDEX "ScheduleAssignment_teacherId_timeSlotId_idx" ON "ScheduleAssignment"("teacherId", "timeSlotId");

-- CreateIndex
CREATE INDEX "ScheduleAssignment_roomId_timeSlotId_idx" ON "ScheduleAssignment"("roomId", "timeSlotId");

-- CreateIndex
CREATE INDEX "ScheduleAssignment_classGroupId_timeSlotId_idx" ON "ScheduleAssignment"("classGroupId", "timeSlotId");

-- CreateIndex
CREATE INDEX "ScheduleAssignment_scheduleRunId_idx" ON "ScheduleAssignment"("scheduleRunId");

-- CreateIndex
CREATE INDEX "ConflictReport_scheduleRunId_idx" ON "ConflictReport"("scheduleRunId");

-- CreateIndex
CREATE INDEX "ConflictReport_severity_code_idx" ON "ConflictReport"("severity", "code");

-- AddForeignKey
ALTER TABLE "Subject" ADD CONSTRAINT "Subject_assignedTeacherId_fkey" FOREIGN KEY ("assignedTeacherId") REFERENCES "Teacher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Subject" ADD CONSTRAINT "Subject_classGroupId_fkey" FOREIGN KEY ("classGroupId") REFERENCES "ClassGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduleAssignment" ADD CONSTRAINT "ScheduleAssignment_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduleAssignment" ADD CONSTRAINT "ScheduleAssignment_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "Teacher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduleAssignment" ADD CONSTRAINT "ScheduleAssignment_roomId_fkey" FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduleAssignment" ADD CONSTRAINT "ScheduleAssignment_classGroupId_fkey" FOREIGN KEY ("classGroupId") REFERENCES "ClassGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduleAssignment" ADD CONSTRAINT "ScheduleAssignment_timeSlotId_fkey" FOREIGN KEY ("timeSlotId") REFERENCES "TimeSlot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduleAssignment" ADD CONSTRAINT "ScheduleAssignment_scheduleRunId_fkey" FOREIGN KEY ("scheduleRunId") REFERENCES "ScheduleRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ConflictReport" ADD CONSTRAINT "ConflictReport_scheduleRunId_fkey" FOREIGN KEY ("scheduleRunId") REFERENCES "ScheduleRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;
