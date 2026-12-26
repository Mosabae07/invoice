import { guard, decode, processPdf } from './_lib.js';
// Used by n8n, Make and the Gmail script: PDF in, checked fields out.
export default guard(b => processPdf(decode(b.file)));
