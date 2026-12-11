// The prefixes Excel stores before a name in a formula: `_xlfn.XLOOKUP`, `_xlfn._xlws.SORT`, a LAMBDA parameter
// `_xlpm.x`, a function passed by name `_xleta.SUM`.

export const STORED_PREFIXES = /^(?:_xlfn\.|_xlws\.|_xlpm\.|_xleta\.)+/i;
