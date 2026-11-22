// Lightweight constants split out of GlobalOptions.tsx so that importing just
// these enums (e.g. from UserProfile) does not pull the heavy CodeMirror editor
// bundle into the eager initial-load chunk.
export enum SEPARATORS_CSV {
  SEMICOLON = ';',
  COMMA = ',',
  COLON = ':',
  PIPE = '|'
}

export enum SEPARATORS_DECIMAL {
  COMMA = ',',
  DOT = '.'
}
