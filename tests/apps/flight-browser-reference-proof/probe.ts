import { startProof } from "./proof";

const proof = await startProof();
console.log(proof.url.href);
process.once("SIGINT", () => void proof.stop());
