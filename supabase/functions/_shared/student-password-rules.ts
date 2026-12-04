// Shared with sign-up/reset UI; strength recommendations are not enforced gates.
export const PASSWORD_MINIMUM = 6;
export const PASSWORD_MAXIMUM = 128;
export const PATHFORGE_PASSWORD_RULES = [
  { id: 'length', label: '12 characters or more', test: (v: string) => v.length >= 12 },
  { id: 'case', label: 'Upper and lower case', test: (v: string) => /[a-z]/.test(v) && /[A-Z]/.test(v) },
  { id: 'digit', label: 'A number', test: (v: string) => /\d/.test(v) },
  { id: 'symbol', label: 'A symbol', test: (v: string) => /[!-/:-@[-`{-~]/.test(v) },
] as const;
export const validStudentPassword = (v: string) => v.length >= PASSWORD_MINIMUM && v.length <= PASSWORD_MAXIMUM;