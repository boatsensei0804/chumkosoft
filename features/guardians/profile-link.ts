export function studentGuardiansHref(studentId: string): string {
  return `/dashboard/students/${encodeURIComponent(studentId)}?section=guardians#student-guardians`;
}
