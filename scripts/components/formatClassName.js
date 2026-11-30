export function formatClassName(group, date = new Date()) {
  const rawGroup = String(group || "").trim();
  const match = rawGroup.match(/^(\d{4})\s*-?\s*([A-ZА-ЯІЇЄҐ])$/iu);
  if (!match) return rawGroup;

  const enrollmentYear = Number(match[1]);
  const academicYear =
    date.getMonth() >= 8 ? date.getFullYear() : date.getFullYear() - 1;
  const grade = academicYear - enrollmentYear + 10;
  const letter = match[2].toLocaleUpperCase("uk-UA");
  const cohort = `${match[1]}${letter}`;

  return `${grade}-${letter} (${cohort})`;
}

export function formatClassGroup(group, subgroup = "", date = new Date()) {
  return [formatClassName(group, date), String(subgroup || "").trim()]
    .filter(Boolean)
    .join(" ");
}
