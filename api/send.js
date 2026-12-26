import { guard, sendRows } from './_lib.js';
export default guard(b => sendRows(b.rows));
