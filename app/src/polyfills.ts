// web3.js and Anchor expect Node's Buffer in the browser
import { Buffer } from "buffer";

globalThis.Buffer = globalThis.Buffer ?? Buffer;
