import {comparePair} from './condition.js?v=5';

self.onmessage=({data})=>self.postMessage(comparePair(data.before,data.after));
