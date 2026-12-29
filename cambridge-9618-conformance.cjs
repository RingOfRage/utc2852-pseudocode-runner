const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
if (!scriptMatch) throw new Error('No script found in index.html');

const noop = () => {};
const el = () => ({
  value: '', innerHTML: '', textContent: '', hidden: false, className: '',
  classList: { toggle: noop, add: noop, remove: noop, contains: () => false },
  addEventListener: noop, querySelector: () => el(), setAttribute: noop,
  focus: noop, select: noop, click: noop, remove: noop, close: noop, showModal: noop
});
const context = {
  console, setTimeout, clearTimeout, Date, Math, Number, String, Boolean, Array, Object, Set, Map, JSON, Proxy, Reflect, RegExp, Error, TypeError,
  document: { querySelector: () => el(), addEventListener: noop, createElement: () => el(), body: el(), fullscreenElement: null },
  window: { setTimeout },
  localStorage: { getItem: () => null, setItem: noop },
  Blob: class {}, URL: { createObjectURL: () => '', revokeObjectURL: noop },
  Event: class {}
};
vm.createContext(context);
vm.runInContext(scriptMatch[1], context);

function run(code) {
  const state = context.createValidatedState9618(code);
  while (!state.done && !state.pendingInput) context.executeInstruction(state);
  return state;
}

// 1. Case-insensitive identifiers
{
  const s = run(`DECLARE Countdown : INTEGER\ncountdown <- 5\nOUTPUT Countdown`);
  assert.strictEqual(s.error, null);
  assert.strictEqual(s.output.join('\n'), '5');
}

// 2. DATE declarations, constants, and chronological comparisons
{
  const s = run(`CONSTANT StartDate = 01/01/2026\nDECLARE D1, D2 : DATE\nD1 <- 01/12/2005\nD2 <- 02/01/2004\nOUTPUT StartDate, "|", D1 < D2, "|", D1 > D2`);
  assert.strictEqual(s.error, null);
  assert.strictEqual(s.output.join('\n'), '01/01/2026|FALSE|TRUE');
}

// 3. Enumerated types & pointer arithmetic (§4.2)
{
  const s = run(`TYPE Season = (Spring, Summer, Autumn, Winter)\nTYPE TPtr = ^Season\nDECLARE ThisSeason, NextSeason : Season\nDECLARE P : TPtr\nThisSeason <- Spring\nP <- ^ThisSeason\nNextSeason <- P^ + 1\nOUTPUT NextSeason`);
  assert.strictEqual(s.error, null);
  assert.strictEqual(s.output.join('\n'), 'Summer');
}

// 4. Records, shared field names across records, and record arrays
{
  const s = run(`TYPE R1\n  DECLARE Name : STRING\n  DECLARE Scores : ARRAY[1:2] OF INTEGER\nENDTYPE\nTYPE R2\n  DECLARE Name : STRING\nENDTYPE\nDECLARE A, B : R1\nA.Name <- "Ali"\nA.Scores[1] <- 88\nB <- A\nOUTPUT B.Name, ":", B.Scores[1]`);
  assert.strictEqual(s.error, null);
  assert.strictEqual(s.output.join('\n'), 'Ali:88');
}

// 5. Sets (§4.1)
{
  const s = run(`TYPE LetterSet = SET OF CHAR\nDEFINE Vowels ('A','E','I','O','U'): LetterSet\nOUTPUT Vowels`);
  assert.strictEqual(s.error, null);
  assert.strictEqual(s.output.join('\n'), '{A, E, I, O, U}');
}

// 6. Multi-declare arrays, nested array indexing on LHS, and scalar overwrite guard
{
  const s = run(`DECLARE A, B : ARRAY[1:4] OF INTEGER\nB[1] <- 3\nA[B[1]] <- 99\nOUTPUT A[3]`);
  assert.strictEqual(s.error, null);
  assert.strictEqual(s.output.join('\n'), '99');

  const sErr = run(`DECLARE A : ARRAY[1:3] OF INTEGER\nA <- 42`);
  assert.ok(sErr.error && /non-array/i.test(sErr.error));
}

// 7. RIGHT(s, 0) & BOOLEAN operand enforcement
{
  const s = run(`OUTPUT "|", RIGHT("ABCDEFGH", 0), "|"`);
  assert.strictEqual(s.error, null);
  assert.strictEqual(s.output.join('\n'), '||');

  const sBool = run(`OUTPUT 5 AND 0`);
  assert.ok(sBool.error && /BOOLEAN/i.test(sBool.error));
}

// 8. Nested CASE & CHAR arms in subprograms
{
  const s = run(`DECLARE X, Y : INTEGER\nX <- 1\nY <- 2\nCASE OF X\n  1 : CASE OF Y\n        2 : OUTPUT "nested"\n      ENDCASE\nENDCASE`);
  assert.strictEqual(s.error, null);
  assert.strictEqual(s.output.join('\n'), 'nested');

  const s2 = run(`PROCEDURE Move(M : CHAR)\n  CASE OF M\n    'W' : OUTPUT "UP"\n    'S' : OUTPUT "DOWN"\n    OTHERWISE : OUTPUT "OTHER"\n  ENDCASE\nENDPROCEDURE\nCALL Move('S')`);
  assert.strictEqual(s2.error, null);
  assert.strictEqual(s2.output.join('\n'), 'DOWN');
}

// 9. Subprogram FUNCTION RETURN check, CALL vs FUNCTION, and BYREF rejection on FUNCTION
{
  const sNoRet = run(`FUNCTION Bad() RETURNS INTEGER\n  DECLARE X : INTEGER\n  X <- 5\nENDFUNCTION\nOUTPUT Bad()`);
  assert.ok(sNoRet.error && /did not RETURN/i.test(sNoRet.error));

  assert.throws(() => context.createValidatedState9618(`FUNCTION F() RETURNS INTEGER\n  RETURN 7\nENDFUNCTION\nCALL F()`), /cannot be called with CALL/i);
  assert.throws(() => context.createValidatedState9618(`FUNCTION Inc(BYREF X : INTEGER) RETURNS INTEGER\n  RETURN X + 1\nENDFUNCTION`), /BYREF/i);
}

// 10. OOP: field RHS in method, ARRAY field, SUPER in expression, external PRIVATE isolation, NEW into array
{
  const s1 = run(`CLASS Bag\n  PRIVATE Items : ARRAY[1:3] OF INTEGER\n  PUBLIC PROCEDURE NEW()\n    Items[1] <- 42\n  ENDPROCEDURE\n  PUBLIC FUNCTION First() RETURNS INTEGER\n    DECLARE Copy : INTEGER\n    Copy <- Items[1]\n    RETURN Copy\n  ENDFUNCTION\nENDCLASS\nDECLARE B : Bag\nB <- NEW Bag()\nOUTPUT B.First()`);
  assert.strictEqual(s1.error, null);
  assert.strictEqual(s1.output.join('\n'), '42');

  const s2 = run(`CLASS A\n  PUBLIC FUNCTION Val() RETURNS INTEGER\n    RETURN 10\n  ENDFUNCTION\nENDCLASS\nCLASS B INHERITS A\n  PUBLIC FUNCTION Val() RETURNS INTEGER\n    RETURN SUPER.Val() + 5\n  ENDFUNCTION\nENDCLASS\nDECLARE X : B\nX <- NEW B()\nOUTPUT X.Val()`);
  assert.strictEqual(s2.error, null);
  assert.strictEqual(s2.output.join('\n'), '15');

  const sPriv = run(`CLASS A\n  PRIVATE Secret : INTEGER\n  PUBLIC PROCEDURE NEW()\n    Secret <- 99\n  ENDPROCEDURE\nENDCLASS\nDECLARE X : A\nX <- NEW A()\nOUTPUT X.Secret`);
  assert.ok(sPriv.error && /Private field Secret cannot be accessed/i.test(sPriv.error));

  const sArrNew = run(`CLASS Node\n  PUBLIC V : INTEGER\n  PUBLIC PROCEDURE NEW(N : INTEGER)\n    V <- N\n  ENDPROCEDURE\nENDCLASS\nDECLARE Arr : ARRAY[1:2] OF Node\nArr[1] <- NEW Node(7)\nOUTPUT Arr[1].V`);
  assert.strictEqual(sArrNew.error, null);
  assert.strictEqual(sArrNew.output.join('\n'), '7');
}

console.log('ALL CAMBRIDGE 9618 CONFORMANCE TESTS PASS');
