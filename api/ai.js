import { guard, decode, readWithAi } from './_lib.js';
export default guard(b => readWithAi(decode(b.file), b.type));
