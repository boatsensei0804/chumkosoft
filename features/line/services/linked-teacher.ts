import "server-only";

import prisma from "@/lib/prisma";

export async function linkedTeacher(lineUserId: string) {
  const teachers = await prisma.user.findMany({
    where: { role: "TEACHER", isActive: true, isDeleted: false, staff: { is: { lineUserId, isDeleted: false } } },
    select: { id: true, role: true, staffId: true },
    take: 2,
  });
  const teacher = teachers.length === 1 ? teachers[0] : null;
  return teacher?.staffId ? { ...teacher, staffId: teacher.staffId } : null;
}
