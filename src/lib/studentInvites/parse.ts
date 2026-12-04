export interface InviteStudent { name: string; grade: string; email: string }
export function parseStudentCsv(text: string): { students: InviteStudent[]; errors: string[]; duplicates: number } {
  const records: string[][] = [];
  let row: string[] = []; let cell = ''; let quoted = false;
  const source = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === '"') { if (quoted && source[i + 1] === '"') { cell += '"'; i++; } else quoted = !quoted; }
    else if (!quoted && (ch === ',' || ch === '\t')) { row.push(cell.trim()); cell = ''; }
    else if (!quoted && (ch === '\n' || ch === '\r')) {
      if (ch === '\r' && source[i + 1] === '\n') i++;
      row.push(cell.trim()); if (row.some(Boolean)) records.push(row); row = []; cell = '';
    } else cell += ch;
  }
  row.push(cell.trim()); if (row.some(Boolean)) records.push(row);
  const errors: string[] = quoted ? ['Unclosed quote in CSV.'] : [];
  let columns = { name: 0, grade: 1, email: 2 };
  if (records[0]?.some(v => v.toLowerCase() === 'email')) {
    const header = records.shift()?.map(v => v.toLowerCase()) ?? [];
    columns = { name: header.indexOf('name'), grade: header.indexOf('grade'), email: header.indexOf('email') };
    if (Object.values(columns).some(v => v < 0)) errors.push('CSV headers must include Name, Grade, Email.');
  }
  const students: InviteStudent[] = []; const seen = new Set<string>(); let duplicates = 0;
  records.forEach((values, index) => {
    const email = values[columns.email]?.trim().toLowerCase() ?? '';
    const name = values[columns.name] ?? ''; const grade = values[columns.grade] ?? '';
    if (!/^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/.test(email) || email.length > 254) { errors.push(`Row ${index + 1}: invalid email.`); return; }
    if (name.length > 200 || grade.length > 40) { errors.push(`Row ${index + 1}: name or grade too long.`); return; }
    if (seen.has(email)) { duplicates++; return; }
    seen.add(email); students.push({ email, name, grade });
  });
  return { students, errors, duplicates };
}
