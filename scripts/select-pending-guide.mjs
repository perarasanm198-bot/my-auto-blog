import { selectNextPendingGuide } from './pending-guides.mjs';
const slug = await selectNextPendingGuide();
if (slug) console.log(slug);